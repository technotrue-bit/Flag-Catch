/**
 * The ground and the sea in tiles.
 *
 * Both used to be one big mesh each, drawn whole every frame, even the half
 * behind the camera: the ground alone was about 180 thousand triangles. Cut
 * into tiles, three.js skips the tiles out of view, tiles past the globe's
 * horizon (see globe.ts) aren't drawn, and far ground tiles use every second or
 * fourth point of the grid: the same land, with fewer triangles where it's
 * small on screen.
 *
 * Every tile is cut from the one full grid, so its heights, colors and
 * shading are the full grid's own and neighbors meet exactly. Where a fine
 * tile meets a coarse one the edges can part a little; each tile has a short
 * skirt hanging down from its edge that fills any gap.
 */
import * as THREE from "three";
import { overHorizon } from "./globe";

/** Grid lines from `a` to `b`, every `stride`th, always ending on `b`. */
export function tileLines(a: number, b: number, stride: number): number[] {
  const out: number[] = [];
  for (let i = a; i < b; i += stride) out.push(i);
  out.push(b);
  return out;
}

/**
 * The detail level for a tile `dist` meters away (0 is full detail), given the
 * distance each level reaches. It changes a few meters past each line, not on
 * it, so a tile right on the line doesn't flicker between levels.
 */
export function pickLevel(dist: number, current: number, reaches: readonly number[], margin = 4): number {
  let want = reaches.length;
  for (let i = 0; i < reaches.length; i++) {
    if (dist < reaches[i]) {
      want = i;
      break;
    }
  }
  if (want === current) return current;
  // Only move once clear of the line between this level and the next.
  const line = want > current ? reaches[want - 1] : reaches[current - 1];
  return Math.abs(dist - line) >= margin ? want : current;
}

/** Distance across the ground from (x, z) to the nearest point of a box. */
export function distToBox(x: number, z: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

/**
 * One tile of an indexed grid geometry (a PlaneGeometry, laid flat or not):
 * grid columns i0..i1 and rows j0..j1, every `stride`th point, plus a skirt
 * `skirt` meters deep round its edge (0 for none). Every attribute is copied.
 */
export function tileGeometry(src: THREE.BufferGeometry, cols: number, i0: number, i1: number, j0: number, j1: number, stride: number, skirt: number): THREE.BufferGeometry {
  const xs = tileLines(i0, i1, stride);
  const zs = tileLines(j0, j1, stride);
  const w = xs.length;
  const h = zs.length;
  const picks: number[] = [];
  for (const j of zs) for (const i of xs) picks.push(j * cols + i);
  // The edge, all the way round, for the skirt.
  const ring: number[] = [];
  if (skirt > 0) {
    for (let a = 0; a < w; a++) ring.push(a);
    for (let b = 1; b < h; b++) ring.push(b * w + w - 1);
    for (let a = w - 2; a >= 0; a--) ring.push((h - 1) * w + a);
    for (let b = h - 2; b >= 1; b--) ring.push(b * w);
  }
  const count = picks.length + ring.length;
  const geo = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const from = src.attributes[name] as THREE.BufferAttribute;
    const size = from.itemSize;
    const arr = new Float32Array(count * size);
    for (let k = 0; k < picks.length; k++) for (let c = 0; c < size; c++) arr[k * size + c] = from.array[picks[k] * size + c];
    for (let k = 0; k < ring.length; k++) {
      const v = picks.length + k;
      for (let c = 0; c < size; c++) arr[v * size + c] = from.array[picks[ring[k]] * size + c];
      // The skirt hangs straight down.
      if (name === "position") arr[v * size + 1] -= skirt;
    }
    geo.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const index: number[] = [];
  // The same corner order as the full grid, so the tile faces the same way.
  for (let b = 0; b < h - 1; b++) {
    for (let a = 0; a < w - 1; a++) {
      const p = a + w * b;
      const q = a + w * (b + 1);
      const r = a + 1 + w * (b + 1);
      const s = a + 1 + w * b;
      index.push(p, q, s, q, r, s);
    }
  }
  // The skirt, both faces, so it fills a gap seen from either side.
  for (let k = 0; k < ring.length; k++) {
    const top0 = ring[k];
    const top1 = ring[(k + 1) % ring.length];
    const low0 = picks.length + k;
    const low1 = picks.length + ((k + 1) % ring.length);
    index.push(top0, low0, top1, top1, low0, low1);
    index.push(top0, top1, low0, top1, low1, low0);
  }
  geo.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

interface Tile {
  /** One mesh per detail level. */
  levels: THREE.Mesh[];
  level: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** The tile's highest point, for the horizon check. */
  top: number;
}

export interface TileSet {
  group: THREE.Group;
  /** Choose each tile's detail and hide those past the horizon, seen from `cam`. */
  update(cam: THREE.Vector3): void;
  /** How many tiles there are, and how many are drawn (after the last update). */
  readonly count: number;
  readonly shown: number;
  dispose(): void;
}

export interface TileOptions {
  /** Grid squares along each side of a tile. */
  size: number;
  /** Every how many grid points each detail level uses: [1] for one level. */
  strides: number[];
  /** How far each detail level but the last reaches, in meters. */
  reaches: number[];
  /** Skirt depth in meters (0 for none). */
  skirt: number;
  /** The sea's height, for the horizon check. */
  sea: number;
  /** How far over its highest point a tile can be drawn (the sea's swell), for the horizon check. */
  lift: number;
  /** The material for a tile (all tiles share one unless this picks another). */
  material: (x0: number, z0: number, x1: number, z1: number) => THREE.Material;
  receiveShadow: boolean;
  /** Whether the tiles cast the sun's real-time shadows too (the ground's hills and cliffs on High). */
  castShadow?: boolean;
}

/**
 * Cut `src` (an indexed grid of `cols` x `rows` points, flat on the ground in
 * world space) into tiles. The positions are read from `src`; it can be
 * disposed afterwards.
 */
export function buildTiles(src: THREE.BufferGeometry, cols: number, rows: number, o: TileOptions): TileSet {
  const group = new THREE.Group();
  const tiles: Tile[] = [];
  const pos = src.attributes.position as THREE.BufferAttribute;
  for (let j0 = 0; j0 < rows - 1; j0 += o.size) {
    const j1 = Math.min(rows - 1, j0 + o.size);
    for (let i0 = 0; i0 < cols - 1; i0 += o.size) {
      const i1 = Math.min(cols - 1, i0 + o.size);
      let top = -Infinity;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) top = Math.max(top, pos.getY(j * cols + i));
      const ax = pos.getX(j0 * cols + i0);
      const az = pos.getZ(j0 * cols + i0);
      const bx = pos.getX(j1 * cols + i1);
      const bz = pos.getZ(j1 * cols + i1);
      const x0 = Math.min(ax, bx);
      const x1 = Math.max(ax, bx);
      const z0 = Math.min(az, bz);
      const z1 = Math.max(az, bz);
      const mat = o.material(x0, z0, x1, z1);
      const levels = o.strides.map((stride, k) => {
        const mesh = new THREE.Mesh(tileGeometry(src, cols, i0, i1, j0, j1, stride, o.skirt), mat);
        mesh.receiveShadow = o.receiveShadow;
        mesh.castShadow = o.castShadow ?? false;
        mesh.visible = k === 0;
        group.add(mesh);
        return mesh;
      });
      tiles.push({ levels, level: 0, x0, z0, x1, z1, top });
    }
  }
  let shown = tiles.length;
  return {
    group,
    get count() {
      return tiles.length;
    },
    get shown() {
      return shown;
    },
    update(cam) {
      // Positions are read in the group's frame: the sea's group bobs a few
      // centimeters, which is nothing to the horizon or the detail.
      const gy = group.position.y;
      shown = 0;
      for (const t of tiles) {
        const d = distToBox(cam.x, cam.z, t.x0, t.z0, t.x1, t.z1);
        const seen = !overHorizon(cam.y, d, t.top + gy + o.lift, o.sea);
        if (seen) t.level = pickLevel(d, t.level, o.reaches);
        for (let k = 0; k < t.levels.length; k++) t.levels[k].visible = seen && k === t.level;
        if (seen) shown++;
      }
    },
    dispose() {
      for (const t of tiles) for (const m of t.levels) m.geometry.dispose();
    },
  };
}
