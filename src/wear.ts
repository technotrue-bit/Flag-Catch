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
  const at = corners(n, salt);
  // Where each voxel falls between two corners, along any side.
  const low = Int32Array.from({ length: size }, (_, i) => Math.floor(((i + 0.5) / size) * n));
  const part = Float32Array.from({ length: size }, (_, i) => {
    const t = ((i + 0.5) / size) * n - low[i];
    return t * t * (3 - 2 * t);
  });
  for (let z = 0, i = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++, i++) {
        const along = (b: number, c: number) => {
          const row = n * ((b % n) + n * (c % n));
          return at[row + low[x]] * (1 - part[x]) + at[row + ((low[x] + 1) % n)] * part[x];
        };
        const near = along(low[y], low[z]) * (1 - part[y]) + along(low[y] + 1, low[z]) * part[y];
        const far = along(low[y], low[z] + 1) * (1 - part[y]) + along(low[y] + 1, low[z] + 1) * part[y];
        out[i] += (near * (1 - part[z]) + far * part[z]) * loud;
      }
}

/** Each value's place among all of them, 0 to 255: as many low as high, whatever the noise was like. */
function even(values: Float32Array): Uint8Array {
  const BINS = 4096;
  const [least, most] = values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const bin = (v: number) => Math.min(BINS - 1, Math.floor(((v - least) / (most - least)) * BINS));
  const below = new Uint32Array(BINS + 1);
  for (const v of values) below[bin(v) + 1]++;
  for (let b = 0; b < BINS; b++) below[b + 1] += below[b];
  return Uint8Array.from(values, (v) => Math.round((255 * (below[bin(v)] + below[bin(v) + 1])) / (2 * values.length)));
}

/** The tile, two bytes a voxel: blotches in three sizes, and grain. */
export function wearTile(size = WEAR_SIZE): Uint8Array {
  const [chips, grain] = [new Float32Array(size ** 3), new Float32Array(size ** 3)];
  bumps(chips, size, 4, 1, 1);
  bumps(chips, size, 7, 2, 0.6);
  bumps(chips, size, 13, 3, 0.36);
  bumps(grain, size, 7, 4, 0.5);
  bumps(grain, size, 15, 5, 1);
  const [r, g] = [even(chips), even(grain)];
  const out = new Uint8Array(size ** 3 * 2);
  for (let i = 0; i < r.length; i++) [out[i * 2], out[i * 2 + 1]] = [r[i], g[i]];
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
