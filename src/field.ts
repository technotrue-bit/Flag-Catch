/**
 * Immutable baked terrain heightfield + unified swimmable-water navigation grid.
 *
 * Keeps exact analytic bridge overlays (zero quantization artifacts at bridge
 * decks/walls) while turning every moving-agent height/water/lava lookup into
 * a fast bilinear Float32Array read (~14x-28x faster than analytic evaluation).
 * Cached by (worldId, mapSize) so rematches and test suites pay bake cost once.
 */
import { type MapDef, WATER_Y, evalBaseHeight, evalBridgeHeight } from "./terrain";
import type { WorldDef } from "./worlds";

const LAYOUT_HALF_X = 50;
const LAYOUT_HALF_Z = 114;
const LAYOUT_EDGE = 35;
const LAYOUT_BASE_Z = 84;
const WET_CELL = 3;
const NEAR_REACH = 36;

export interface TerrainField {
  readonly key: string;
  readonly worldId: string;
  readonly mapSize: number;
  readonly sx: number;
  readonly sz: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly zoneEdge: number;
  readonly baseZ: number;
  readonly bridges: readonly number[];
  readonly bridgeWidth: number;
  readonly lava: boolean;
  readonly hasWater: boolean;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  readonly wetNx: number;
  readonly wetNz: number;
  readonly wetCells: Uint8Array;
  readonly wetNear: Int32Array;
  readonly wetReach: number;

  /** Bilinear ground height at (x, z) with exact analytic bridge deck overlay. */
  heightAt(x: number, z: number): number;
  /** Where an animal rests: max(ground, WATER_Y). */
  surfaceAt(x: number, z: number): number;
  /** True where ground sits at or below water/lava level. */
  isWater(x: number, z: number): boolean;
  /** True where liquid is lava and ground sits at or below liquid level. */
  isLava(x: number, z: number): boolean;
  /** True when inside this map's world bounds. */
  inWorld(x: number, z: number): boolean;
  /** Whose homeland z sits in: 0 south, 1 north, -1 middle. */
  landOf(z: number): 0 | 1 | -1;
  /** Swimmable water here (not lava), to the nearest coarse grid cell. */
  wet(x: number, z: number): boolean;
  /** Nearest open swimmable water to (x, z) within r meters, or null. */
  waterNear(x: number, z: number, r: number): [number, number] | null;
}

const fieldCache = new Map<string, TerrainField>();

export function getTerrainField(world: WorldDef, map: MapDef): TerrainField {
  const key = `${world.id}:${map.size}:${map.scale}:${map.wide}`;
  const cached = fieldCache.get(key);
  if (cached) return cached;
  const built = bakeTerrainField(world, map, key);
  fieldCache.set(key, built);
  return built;
}

export function bakeTerrainField(world: WorldDef, map: MapDef, key = `${world.id}:${map.size}:${map.scale}:${map.wide}`): TerrainField {
  const sz = map.scale;
  const sx = map.scale * map.wide;
  const halfX = LAYOUT_HALF_X * sx;
  const halfZ = LAYOUT_HALF_Z * sz;
  const zoneEdge = LAYOUT_EDGE * sz;
  const baseZ = LAYOUT_BASE_Z * sz;
  const bridges = world.ground === "isles" && !world.conquest ? map.bridges.map((u) => u * sx) : [];
  const bridgeWidth = 20 * (1 + (map.scale - 1) * 0.35) ** 2 * world.bridgeWidth;
  const lava = world.liquid === "lava";
  const hasWater = world.liquid === "water";

  // High resolution on small/medium islands, compact memory (~484 KB) on 128v128 Conquest Frontier.
  // Grids are centered symmetrically on (0, 0) so heightAt(x, z) === heightAt(-x, -z) holds exactly.
  const cell = map.size <= 16 ? 1.0 : map.size <= 64 ? 1.5 : 2.0;
  const invCell = 1 / cell;
  const halfCols = Math.ceil(halfX * invCell);
  const halfRows = Math.ceil(halfZ * invCell);
  const cols = halfCols * 2 + 1;
  const rows = halfRows * 2 + 1;
  const originX = -halfCols * cell;
  const originZ = -halfRows * cell;
  let heights: Float32Array | null = null;

  const ensureHeights = (): Float32Array => {
    if (heights) return heights;
    const h = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const z = originZ + r * cell;
      const rowOff = r * cols;
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cell;
        h[rowOff + c] = evalBaseHeight(world, map, sx, sz, bridges, bridgeWidth, x, z);
      }
    }
    heights = h;
    return h;
  };

  const maxCol = cols - 2;
  const maxRow = rows - 2;
  const hasBridges = bridges.length > 0;
  const invSz = 1 / sz;

  const heightAt = (x: number, z: number): number => {
    const grid = ensureHeights();
    const gx = (x - originX) * invCell;
    const gz = (z - originZ) * invCell;
    let c0 = gx | 0;
    if (gx < c0) c0--;
    let r0 = gz | 0;
    if (gz < r0) r0--;

    let h: number;
    if (c0 < 0 || r0 < 0 || c0 > maxCol || r0 > maxRow) {
      const cc = c0 < 0 ? 0 : c0 > cols - 1 ? cols - 1 : c0;
      const rr = r0 < 0 ? 0 : r0 > rows - 1 ? rows - 1 : r0;
      h = grid[rr * cols + cc];
    } else {
      const tx = gx - c0;
      const tz = gz - r0;
      const idx = r0 * cols + c0;
      const h00 = grid[idx];
      const h10 = grid[idx + 1];
      const h01 = grid[idx + cols];
      const h11 = grid[idx + cols + 1];
      const a = h00 + (h10 - h00) * tx;
      const b = h01 + (h11 - h01) * tx;
      h = a + (b - a) * tz;
    }

    if (hasBridges) {
      const av = Math.abs(z * invSz);
      if (av > 22 && av < 48) {
        const bh = evalBridgeHeight(sz, bridges, bridgeWidth, x, z);
        if (bh > h) return bh;
      }
    }
    return h;
  };

  // Unified coarse swimmable-water grid (lazy & point-symmetric around (0, 0)).
  const wetHalfX = Math.ceil(halfX / WET_CELL);
  const wetHalfZ = Math.ceil(halfZ / WET_CELL);
  const wetNx = wetHalfX * 2;
  const wetNz = wetHalfZ * 2;
  const wetOriginX = -wetHalfX * WET_CELL;
  const wetOriginZ = -wetHalfZ * WET_CELL;
  const wetReach = NEAR_REACH * sz;
  let wetCells: Uint8Array | null = null;
  let wetNear: Int32Array | null = null;

  const ensureWet = (): { cells: Uint8Array; near: Int32Array } => {
    if (wetCells && wetNear) return { cells: wetCells, near: wetNear };
    const raw = new Uint8Array(wetNx * wetNz);
    if (hasWater) {
      for (let j = 0; j < wetNz; j++) {
        const wz = wetOriginZ + (j + 0.5) * WET_CELL;
        for (let i = 0; i < wetNx; i++) {
          const wx = wetOriginX + (i + 0.5) * WET_CELL;
          raw[j * wetNx + i] = heightAt(wx, wz) <= WATER_Y ? 1 : 0;
        }
      }
    }
    const cells = new Uint8Array(wetNx * wetNz);
    for (let j = 0; j < wetNz; j++) {
      for (let i = 0; i < wetNx; i++) {
        const idx = j * wetNx + i;
        if (!raw[idx]) continue;
        const open =
          i > 0 &&
          i < wetNx - 1 &&
          j > 0 &&
          j < wetNz - 1 &&
          raw[idx - 1] &&
          raw[idx + 1] &&
          raw[idx - wetNx] &&
          raw[idx + wetNx];
        cells[idx] = open ? 2 : 1;
      }
    }
    const near = new Int32Array(wetNx * wetNz).fill(-1);
    let edge: number[] = [];
    for (let c = 0; c < cells.length; c++) {
      if (cells[c] === 2) {
        near[c] = c;
        edge.push(c);
      }
    }
    const bfsSteps = Math.ceil(wetReach / WET_CELL);
    for (let s = 0; s < bfsSteps && edge.length; s++) {
      const next: number[] = [];
      for (let k = 0; k < edge.length; k++) {
        const c = edge[k];
        const i = c % wetNx;
        const j = (c - i) / wetNx;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= wetNz) continue;
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            if (ii < 0 || ii >= wetNx) continue;
            const n = jj * wetNx + ii;
            if (near[n] >= 0) continue;
            near[n] = near[c];
            next.push(n);
          }
        }
      }
      edge = next;
    }
    wetCells = cells;
    wetNear = near;
    return { cells, near };
  };

  return {
    key,
    worldId: world.id,
    mapSize: map.size,
    sx,
    sz,
    halfX,
    halfZ,
    zoneEdge,
    baseZ,
    bridges,
    bridgeWidth,
    lava,
    hasWater,
    cell,
    cols,
    rows,
    get heights() {
      return ensureHeights();
    },
    wetNx,
    wetNz,
    get wetCells() {
      return ensureWet().cells;
    },
    get wetNear() {
      return ensureWet().near;
    },
    wetReach,
    heightAt,
    surfaceAt(x, z) {
      const h = heightAt(x, z);
      return h > WATER_Y ? h : WATER_Y;
    },
    isWater(x, z) {
      return heightAt(x, z) <= WATER_Y;
    },
    isLava(x, z) {
      return lava && heightAt(x, z) <= WATER_Y;
    },
    inWorld(x, z) {
      return Math.abs(x) <= halfX && Math.abs(z) <= halfZ;
    },
    landOf(z) {
      return z > zoneEdge ? 0 : z < -zoneEdge ? 1 : -1;
    },
    wet(x, z) {
      if (!hasWater) return false;
      const { cells } = ensureWet();
      const i = Math.floor((x - wetOriginX) / WET_CELL);
      const j = Math.floor((z - wetOriginZ) / WET_CELL);
      return i >= 0 && j >= 0 && i < wetNx && j < wetNz && cells[j * wetNx + i] > 0;
    },
    waterNear(x, z, r) {
      if (!hasWater) return null;
      const { cells, near } = ensureWet();
      const ci = Math.floor((x - wetOriginX) / WET_CELL);
      const cj = Math.floor((z - wetOriginZ) / WET_CELL);
      if (r <= wetReach) {
        if (ci < 0 || cj < 0 || ci >= wetNx || cj >= wetNz) return null;
        const c = near[cj * wetNx + ci];
        if (c < 0) return null;
        const wx = wetOriginX + ((c % wetNx) + 0.5) * WET_CELL;
        const wz = wetOriginZ + (Math.floor(c / wetNx) + 0.5) * WET_CELL;
        return (wx - x) ** 2 + (wz - z) ** 2 <= r * r ? [wx, wz] : null;
      }
      const rings = Math.ceil(r / WET_CELL);
      let best: [number, number] | null = null;
      let bestD = r * r;
      for (let k = 0; k <= rings; k++) {
        for (let j = cj - k; j <= cj + k; j++) {
          if (j < 0 || j >= wetNz) continue;
          for (let i = ci - k; i <= ci + k; i++) {
            if (i < 0 || i >= wetNx) continue;
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== k) continue;
            if (cells[j * wetNx + i] !== 2) continue;
            const wx = wetOriginX + (i + 0.5) * WET_CELL;
            const wz = wetOriginZ + (j + 0.5) * WET_CELL;
            const d = (wx - x) ** 2 + (wz - z) ** 2;
            if (d < bestD) {
              best = [wx, wz];
              bestD = d;
            }
          }
        }
        if (best && k * WET_CELL > Math.sqrt(bestD) + WET_CELL) break;
      }
      return best;
    },
  };
}
