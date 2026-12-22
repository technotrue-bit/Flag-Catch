/**
 * The pile on a plush coat: small overlapping locks laid all over the
 * surface, so the fur shows from the front and not only on the outline.
 *
 * Where the locks sit is worked out once, into a little 3D texture that tiles
 * (pileTile): cells round jittered middles, each point knowing the way to
 * the middle of its own lock and how far it is from the parting with the
 * next. The fur shader (see furMat in critters.ts) looks its own place in
 * space up in it, so a coat needs no UVs and has no seams, and turns each
 * lock along the comb there. One lookup finds the lock; the same tile, drawn
 * out along the comb at a finer scale, gives the hairs that fray its end.
 *
 * Pure apart from pileTexture, so the tests can check the tile.
 */
import * as THREE from "three";

/** Locks along each side of the tile, and voxels along it. */
export const PILE_CELLS = 8;
export const PILE_SIZE = 40;
/** The widest distance from a parting the tile can hold, in cells. */
export const PILE_RIM = 0.5;

/** A repeatable random number in [0, 1) for lattice point (x, y, z), channel k. */
function jitter(x: number, y: number, z: number, k: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(k + 1, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The tile, four bytes a voxel: the way from the voxel to the middle of its
 * lock (r, g, b: -1 to 1 cells) and how far off the nearest parting is (a: 0
 * to PILE_RIM cells). It repeats every `cells` locks each way.
 */
export function pileTile(size = PILE_SIZE, cells = PILE_CELLS): Uint8Array {
  const out = new Uint8Array(size * size * size * 4);
  // Cells just past the tile's edge, wrapped back into it.
  const wrap = Int32Array.from({ length: cells + 2 }, (_, i) => (i + cells - 1) % cells);
  // Each lock's middle, kept off its cell's walls so locks stay about one size.
  const mids = new Float32Array(cells * cells * cells * 3);
  for (let z = 0; z < cells; z++)
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++) for (let k = 0; k < 3; k++) mids[(x + cells * (y + cells * z)) * 3 + k] = 0.5 + (jitter(x, y, z, k) - 0.5) * 0.8;
  const near = new Float32Array(27 * 3);
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let i = 0, at = 0; i < size * size * size; i++, at += 4) {
    const px = (((i % size) + 0.5) / size) * cells;
    const py = (((Math.floor(i / size) % size) + 0.5) / size) * cells;
    const pz = ((Math.floor(i / (size * size)) + 0.5) / size) * cells;
    const cx = Math.floor(px);
    const cy = Math.floor(py);
    const cz = Math.floor(pz);
    let best = 0;
    let bestD = Infinity;
    let n = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++, n++) {
          const m = (wrap[cx + dx + 1] + cells * (wrap[cy + dy + 1] + cells * wrap[cz + dz + 1])) * 3;
          const vx = cx + dx + mids[m] - px;
          const vy = cy + dy + mids[m + 1] - py;
          const vz = cz + dz + mids[m + 2] - pz;
          near[n * 3] = vx;
          near[n * 3 + 1] = vy;
          near[n * 3 + 2] = vz;
          const d = vx * vx + vy * vy + vz * vz;
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
    const bx = near[best * 3];
    const by = near[best * 3 + 1];
    const bz = near[best * 3 + 2];
    // The parting with each neighbor is the plane halfway between their middles.
    let rim = PILE_RIM;
    for (let k = 0; k < 27; k++) {
      if (k === best) continue;
      const ex = near[k * 3] - bx;
      const ey = near[k * 3 + 1] - by;
      const ez = near[k * 3 + 2] - bz;
      const len = Math.sqrt(ex * ex + ey * ey + ez * ez);
      const off = ((bx + near[k * 3]) * ex + (by + near[k * 3 + 1]) * ey + (bz + near[k * 3 + 2]) * ez) / (2 * len);
      if (off < rim) rim = off;
    }
    out[at] = byte(bx * 0.5 + 0.5);
    out[at + 1] = byte(by * 0.5 + 0.5);
    out[at + 2] = byte(bz * 0.5 + 0.5);
    out[at + 3] = byte(rim / PILE_RIM);
  }
  return out;
}

let tile: THREE.Data3DTexture | undefined;

/** The tile as a texture, made the first time a coat is drawn (only High draws one). */
export function pileTexture(): THREE.Data3DTexture {
  if (tile) return tile;
  tile = new THREE.Data3DTexture(pileTile(), PILE_SIZE, PILE_SIZE, PILE_SIZE);
  tile.format = THREE.RGBAFormat;
  tile.type = THREE.UnsignedByteType;
  tile.wrapS = tile.wrapT = tile.wrapR = THREE.RepeatWrapping;
  tile.minFilter = tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  return tile;
}
