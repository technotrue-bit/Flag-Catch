/**
 * The shapes the Stealth Eagle is made of that neither the toy box in critters.ts nor the bomber's (bomber.ts) has:
 * a long pointed feather, and the eagle's hooked beak. Plain geometry with smooth normals, baked with the model.
 */
import * as THREE from "three";
import { type WingEnd, panelGeo } from "./bomber";

type P3 = readonly [number, number, number];

/** A feather's outline: [how far along it, how wide it is there] from quill to tip. */
const VANE: ReadonlyArray<readonly [number, number]> = [
  [0, 0.42], [0.18, 0.86], [0.45, 1], [0.72, 0.86], [0.9, 0.5], [1, 0.04],
];

/**
 * A feather from `root`, `len` long toward `dir`, `wide` across at its widest: flat, with a ridge down its back and a
 * point at its tip. It lies in the plane whose up is about `up`, and droops (or, under 0, curls up) by `droop` meters
 * at the tip.
 */
export function featherGeo(root: P3, dir: P3, len: number, wide: number, up: P3 = [0, 1, 0], droop = 0, thick = 0.05): THREE.BufferGeometry {
  const d = new THREE.Vector3(...dir).normalize();
  const n = new THREE.Vector3(...up);
  n.addScaledVector(d, -n.dot(d)).normalize();
  const side = new THREE.Vector3().crossVectors(n, d);
  const pos: number[] = [];
  const tri: number[] = [];
  const at = new THREE.Vector3();
  const put = (t: number, across: number, lift: number) => {
    at.set(...root).addScaledVector(d, t * len).addScaledVector(side, across).addScaledVector(n, lift - droop * t * t);
    pos.push(at.x, at.y, at.z);
  };
  for (const [t, w] of VANE) {
    const half = (w * wide) / 2;
    const h = thick * (0.35 + 0.65 * w);
    // Right round: one edge, the ridge on top, the other edge, the ridge underneath.
    put(t, half, 0);
    put(t, 0, h);
    put(t, -half, 0);
    put(t, 0, -h * 0.6);
  }
  const rows = VANE.length;
  for (let i = 0; i + 1 < rows; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k;
      const b = i * 4 + ((k + 1) % 4);
      tri.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  tri.push(0, 2, 1, 0, 3, 2);
  const e = (rows - 1) * 4;
  tri.push(e, e + 1, e + 2, e, e + 2, e + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}

/** The beak from its root forward along +z: deep at the face, then over and down into a sharp hook. */
export function beakGeo(size = 1): THREE.BufferGeometry {
  // The middle of each ring (y, z), its half width and half height, and how far it's turned over the hook.
  const rings: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.0, 0.0, 0.15, 0.15, 0], [0.01, 0.12, 0.145, 0.15, 0.1], [0.0, 0.25, 0.12, 0.135, 0.35], [-0.045, 0.36, 0.09, 0.105, 0.8], [-0.13, 0.425, 0.055, 0.07, 1.25], [-0.24, 0.43, 0.012, 0.016, 1.5],
  ];
  const around = 10;
  const pos: number[] = [];
  const tri: number[] = [];
  for (const [y, z, w, h, turn] of rings) {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      const u = Math.sin(a) * h;
      pos.push(Math.cos(a) * w * size, (y + u * Math.cos(turn)) * size, (z + u * Math.sin(turn)) * size);
    }
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < around; k++) {
      const a = i * around + k;
      const b = i * around + ((k + 1) % around);
      tri.push(a, b, a + around, b, b + around, a + around);
    }
  }
  const back = pos.length / 3;
  pos.push(0, 0, 0);
  for (let k = 0; k < around; k++) tri.push(back, (k + 1) % around, k);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}

/** A wing panel between two ends, its skin facing out. */
export function wingGeo(a: WingEnd, b: WingEnd): THREE.BufferGeometry {
  const g = panelGeo(a, b);
  const tri = g.index!.array;
  for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
  g.computeVertexNormals();
  return g;
}

/** Where the mini gun's barrels turn, and how far ahead of that their muzzles are, on the model (m). */
export const GATLING = { y: 0.74, z: 1.12, reach: 0.78 };
/** Where its eyes are, for the laser that comes out of them: either side of the middle, up and forward (m). */
export const LASER_EYE = { x: 0.17, y: 1.36, z: 1.56 };
/** Its hips, either side of the bay (m): each talon swings from one. */
export const TALON = { x: 0.46, y: 0.88, z: 0.34 };
/**
 * Taking hold, a talon reaches down this many times its size, and swings this far (radians): out to the side with a
 * teammate in each, or in to the middle with both on one.
 */
export const TALON_REACH = 1.9;
export const TALON_OUT = 0.7;
export const TALON_IN = -0.36;
/** Where they hold on then, on the plane (m): how far up, and how far forward. */
export const TALON_HOLD = { y: 0.3, z: 0.5 };
