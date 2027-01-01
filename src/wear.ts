/**
 * What the surface of a ride is like close up (see RIDE_SURFACE in ride.ts): paint chipped to the metal along its edges,
 * steel scraped the way it drives, cast iron that's rough to the touch, dirt packed into the corners.
 *
 * All of it comes out of one little tile of noise, looked up by where on the ride a pixel is, so nothing needs UVs, has
 * a seam or takes another draw. It holds two: blotches with ragged edges, and a fine grain. Both are spread evenly from
 * 0 to 1, so "below 0.3" is three tenths of the surface: a part says how much of its paint is gone, and that much goes.
 *
 * Pure apart from wearTexture, so the tests can check the tile.
 */
import * as THREE from "three";

/** Voxels along each side of the tile. */
export const WEAR_SIZE = 32;

/** Repeatable random numbers in [0, 1), one for each corner of a lattice `n` a side. */
function corners(n: number, salt: number): Float32Array {
  return Float32Array.from({ length: n * n * n }, (_, i) => {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(salt, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  });
}

/** Smooth noise over the tile with `n` bumps a side, `loud`, added onto `out`. It repeats. */
function bumps(out: Float32Array, size: number, n: number, salt: number, loud: number): void {
  // Where each voxel falls between two corners, along any side.
  const low = Int32Array.from({ length: size }, (_, i) => Math.floor(((i + 0.5) / size) * n));
  const part = Float32Array.from({ length: size }, (_, i) => {
    const t = ((i + 0.5) / size) * n - low[i];
    return t * t * (3 - 2 * t);
  });
  // Drawn out to full size along one side at a time. Each pass puts the side it did last, so the next one's comes first.
  let at = corners(n, salt);
  for (let pass = 0; pass < 3; pass++) {
    const rows = at.length / n;
    const wide = new Float32Array(rows * size);
    for (let i = 0; i < size; i++) {
      const [a, b, t] = [low[i], (low[i] + 1) % n, part[i]];
      for (let r = 0; r < rows; r++) wide[i * rows + r] = at[r * n + a] * (1 - t) + at[r * n + b] * t;
    }
    at = wide;
  }
  for (let i = 0; i < out.length; i++) out[i] += at[i] * loud;
}

/** Each value's place among all of them, 0 to 255, in every other byte of `out` from `first`: as many low as high, whatever the noise was like. */
function even(values: Float32Array, out: Uint8Array, first: number): void {
  const BINS = 4096;
  let [least, most] = [Infinity, -Infinity];
  for (let i = 0; i < values.length; i++) {
    if (values[i] < least) least = values[i];
    if (values[i] > most) most = values[i];
  }
  const per = BINS / (most - least);
  const bin = (v: number) => Math.min(BINS - 1, Math.floor((v - least) * per));
  const place = new Float32Array(BINS);
  for (let i = 0; i < values.length; i++) place[bin(values[i])]++;
  // How many are in each bin, to the middle of them in order.
  for (let b = 0, below = 0; b < BINS; b++) {
    const here = place[b];
    place[b] = (255 * (below + here / 2)) / values.length;
    below += here;
  }
  for (let i = 0; i < values.length; i++) out[i * 2 + first] = Math.round(place[bin(values[i])]);
}

/** The tile, two bytes a voxel: blotches in three sizes, and grain. */
export function wearTile(size = WEAR_SIZE): Uint8Array {
  const [chips, grain] = [new Float32Array(size ** 3), new Float32Array(size ** 3)];
  bumps(chips, size, 4, 1, 1);
  bumps(chips, size, 7, 2, 0.6);
  bumps(chips, size, 13, 3, 0.36);
  bumps(grain, size, 7, 4, 0.5);
  bumps(grain, size, 15, 5, 1);
  const out = new Uint8Array(size ** 3 * 2);
  even(chips, out, 0);
  even(grain, out, 1);
  return out;
}

/** Say how much of a painted shape's paint is gone (0 to 1) at each place on it: more toward the foot of a blade, say. */
export function scuffed(geo: THREE.BufferGeometry, gone: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const at = geo.attributes.position;
  const bare = Float32Array.from({ length: at.count }, (_, i) => THREE.MathUtils.clamp(gone(at.getX(i), at.getY(i), at.getZ(i)), 0, 1));
  return geo.setAttribute("bare", new THREE.BufferAttribute(bare, 1));
}

let tile: THREE.Data3DTexture | undefined;

/** The tile as a texture (75 KB on the graphics chip), made the first time a ride is drawn with it. */
export function wearTexture(): THREE.Data3DTexture {
  if (tile) return tile;
  tile = new THREE.Data3DTexture(wearTile(), WEAR_SIZE, WEAR_SIZE, WEAR_SIZE);
  tile.format = THREE.RGFormat;
  tile.type = THREE.UnsignedByteType;
  tile.wrapS = tile.wrapT = tile.wrapR = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  // Far off it fades to its middle, where nothing is chipped and nothing shimmers.
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
