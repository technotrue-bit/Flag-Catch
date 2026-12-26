/**
 * Immutable baked terrain heightfield + unified swimmable-water navigation grid.
 *
 * Keeps exact analytic bridge overlays (zero quantization artifacts at bridge
 * decks/walls) while turning every moving-agent height/water/lava lookup into
 * a fast bilinear Float32Array read (~14x-28x faster than analytic evaluation).
 * Cached by (worldId, mapSize) so rematches and test suites pay bake cost once.
 *
 * On a map with a tide a match has its own view of the field (matchField): the same ground, with the sea where the
 * match's clock puts it.
 */
import { type MapDef, WATER_Y, evalBaseHeight, evalBridgeHeight } from "./terrain";
import { type TideRange, tideLevel } from "./tide";
import type { WorldDef } from "./worlds";

const LAYOUT_HALF_X = 50;
const LAYOUT_HALF_Z = 114;
const LAYOUT_EDGE = 35;
const LAYOUT_BASE_Z = 84;
const WET_CELL = 3;
const NEAR_REACH = 36;

/** Open water on a coarse grid: 1 by a shore, 2 out in it, and the nearest cell of the second kind to each. */
export interface WetGrid {
  readonly cells: Uint8Array;
  readonly near: Int32Array;
}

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
  /** The sea's level now (m): WATER_Y, or on a map with a tide where the match's clock puts it. */
  readonly level: number;
  /** The tide's range, on a match's view of a map with one. */
  readonly tide: TideRange | null;

  /** Bilinear ground height at (x, z) with exact analytic bridge deck overlay. */
  heightAt(x: number, z: number): number;
  /** Where an animal rests: the ground, or the sea where that's higher. */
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
  /** The ground in the middle of the coarse grid's cell at (x, z); Infinity off the grid. */
  cellGround(x: number, z: number): number;
  /** The coarse grid with the sea at `level`, worked out the first time it's asked for. */
  wetGrid(level: number): WetGrid;
  /** `waterNear`, with the sea as `grid` has it. */
  nearOn(grid: WetGrid, x: number, z: number, r: number): [number, number] | null;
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
  const middleOf = (i: number, j: number): number => heightAt(wetOriginX + (i + 0.5) * WET_CELL, wetOriginZ + (j + 0.5) * WET_CELL);
  let grounds: Float64Array | null = null;
  /** The ground in the middle of each cell, kept for maps with a tide: they ask at any level. */
  const cellGrounds = (): Float64Array => {
    if (grounds) return grounds;
    const g = new Float64Array(wetNx * wetNz);
    for (let j = 0; j < wetNz; j++) for (let i = 0; i < wetNx; i++) g[j * wetNx + i] = middleOf(i, j);
    return (grounds = g);
  };

  const grids = new Map<number, WetGrid>();
  const wetGrid = (level: number): WetGrid => {
    const kept = grids.get(level);
    if (kept) return kept;
    const raw = new Uint8Array(wetNx * wetNz);
    if (hasWater) for (let j = 0; j < wetNz; j++) for (let i = 0; i < wetNx; i++) raw[j * wetNx + i] = (grounds ? grounds[j * wetNx + i] : middleOf(i, j)) <= level ? 1 : 0;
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
    if (world.tide) nearest(near, wetNx, wetNz);
    const grid: WetGrid = { cells, near };
    grids.set(level, grid);
    return grid;
  };

  const nearOn = ({ cells, near }: WetGrid, x: number, z: number, r: number): [number, number] | null => {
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
      return wetGrid(WATER_Y).cells;
    },
    get wetNear() {
      return wetGrid(WATER_Y).near;
    },
    wetReach,
    level: WATER_Y,
    tide: null,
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
      const { cells } = wetGrid(WATER_Y);
      const i = Math.floor((x - wetOriginX) / WET_CELL);
      const j = Math.floor((z - wetOriginZ) / WET_CELL);
      return i >= 0 && j >= 0 && i < wetNx && j < wetNz && cells[j * wetNx + i] > 0;
    },
    waterNear(x, z, r) {
      return hasWater ? nearOn(wetGrid(WATER_Y), x, z, r) : null;
    },
    cellGround(x, z) {
      const i = Math.floor((x - wetOriginX) / WET_CELL);
      const j = Math.floor((z - wetOriginZ) / WET_CELL);
      return i >= 0 && j >= 0 && i < wetNx && j < wetNz ? cellGrounds()[j * wetNx + i] : Infinity;
    },
    wetGrid,
    nearOn,
  };
}

/**
 * Makes `near` (each cell's open water: some of the nearest, favoring one corner of the map) the nearest there is, and
 * between two as near the one nearer the middle, so it's the same turned round the middle. With a tide the teams fight
 * from the water on either side, and neither may be sent farther for it.
 */
function nearest(near: Int32Array, nx: number, nz: number): void {
  const far = (c: number, i: number, j: number): number => ((c % nx) - i) ** 2 + (Math.floor(c / nx) - j) ** 2;
  const out = (c: number): number => Math.abs(2 * (c % nx) - nx + 1) + Math.abs(2 * Math.floor(c / nx) - nz + 1);
  for (let pass = 0; pass < 4; pass++) {
    const back = pass % 2 === 1;
    for (let k = 0; k < near.length; k++) {
      const c = back ? near.length - 1 - k : k;
      if (near[c] < 0) continue;
      const i = c % nx;
      const j = Math.floor(c / nx);
      let best = near[c];
      let d = far(best, i, j);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (i + di < 0 || i + di >= nx || j + dj < 0 || j + dj >= nz) continue;
          const o = near[c + dj * nx + di];
          if (o < 0 || o === best) continue;
          const e = far(o, i, j);
          if (e < d || (e === d && out(o) < out(best))) [best, d] = [o, e];
        }
      }
      near[c] = best;
    }
  }
}

/**
 * A match's own view of the field. With no tide on the map that's the shared field itself. With one, the ground is the
 * shared field's and the sea stands where the match's clock (`clock`, in seconds) puts it, so nothing has to be told
 * when it moves: not a step, a snapshot from the host, nor a match opened again.
 */
export function matchField(base: TerrainField, tide: TideRange | undefined, clock: () => number): TerrainField {
  if (!tide) return base;
  // Both tides' water, worked out now rather than as the sea gets there mid-match.
  base.wetGrid(tide.low);
  base.wetGrid(tide.high);
  let at = NaN;
  let stands: number = tide.low;
  const level = (): number => {
    const t = clock();
    if (t !== at) {
      at = t;
      stands = tideLevel(tide, t);
    }
    return stands;
  };
  // Low tide's open water is water at any tide; high tide's only while the sea stands there.
  const grid = (): WetGrid => base.wetGrid(level() >= tide.high - 0.02 ? tide.high : tide.low);
  return {
    key: base.key,
    worldId: base.worldId,
    mapSize: base.mapSize,
    sx: base.sx,
    sz: base.sz,
    halfX: base.halfX,
    halfZ: base.halfZ,
    zoneEdge: base.zoneEdge,
    baseZ: base.baseZ,
    bridges: base.bridges,
    bridgeWidth: base.bridgeWidth,
    lava: base.lava,
    hasWater: base.hasWater,
    cell: base.cell,
    cols: base.cols,
    rows: base.rows,
    get heights() {
      return base.heights;
    },
    wetNx: base.wetNx,
    wetNz: base.wetNz,
    get wetCells() {
      return grid().cells;
    },
    get wetNear() {
      return grid().near;
    },
    wetReach: base.wetReach,
    get level() {
      return level();
    },
    tide,
    heightAt: base.heightAt,
    surfaceAt(x, z) {
      const h = base.heightAt(x, z);
      const y = level();
      return h > y ? h : y;
    },
    isWater(x, z) {
      return base.heightAt(x, z) <= level();
    },
    isLava(x, z) {
      return base.lava && base.heightAt(x, z) <= level();
    },
    inWorld: base.inWorld,
    landOf: base.landOf,
    wet(x, z) {
      return base.hasWater && base.cellGround(x, z) <= level();
    },
    waterNear(x, z, r) {
      return base.hasWater ? base.nearOn(grid(), x, z, r) : null;
    },
    cellGround: base.cellGround,
    wetGrid: base.wetGrid,
    nearOn: base.nearOn,
  };
}
