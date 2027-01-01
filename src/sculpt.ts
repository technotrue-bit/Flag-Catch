/**
 * Sculpt: an animal's soft parts (its balls and capsules) blended into one
 * continuous plush surface, the way a toy is sewn from one skin rather than
 * glued together from balls.
 *
 * Each part is a shape with a signed distance: an ellipsoid for a ball, a
 * capsule for a limb, a capsule that narrows to a tip for a lock of mane.
 * They're joined by a smooth minimum, so where two parts
 * meet, the surface swells into a soft fillet instead of a hard crease. The
 * joined shape is meshed once per kind with surface nets on a grid of
 * SCULPT_CELL meters, with smooth normals from the distance's gradient, each
 * vertex colored like the parts it's nearest (blended across a seam, like
 * two fabrics sewn together), and shaded in its creases by how much of the
 * shape crowds round it.
 *
 * Pure: no materials, no scene. critters.ts decides which parts join.
 */
import * as THREE from "three";
import { type Steps, drain } from "./slices";

/** Grid spacing (m) the surface is meshed at. */
export const SCULPT_CELL = 0.06;
/** How wide (m) the fillet is where two parts of a body meet. */
export const SCULPT_BLEND = 0.09;
/** On a head, where clumps of mane and features should stay distinct, a tighter one. */
export const SCULPT_BLEND_HEAD = 0.045;
/** Thinner parts than this (smallest radius, m) can't be meshed at SCULPT_CELL and stay as they are. */
export const SCULPT_MIN_RADIUS = 0.085;

/** A part to join: an ellipsoid (radii) or a capsule (radius and length along its own y), placed by `matrix`. */
export interface SculptPart {
  /** Its place: position and turn only (any scale is in `radii`). */
  matrix: THREE.Matrix4;
  /** An ellipsoid's three radii, or for a capsule [r, length, r]. */
  radii: THREE.Vector3;
  capsule: boolean;
  /** A lock: a capsule that narrows from its root (radii.x, its -y end) to a tip this wide, in this color. */
  tip?: { radius: number; color: THREE.Color };
  color: THREE.Color;
  /** How soft (see plush.ts), carried to each vertex. */
  soft: number;
  /** How long its fur grows (1 the usual), carried to each vertex. */
  fur: number;
}

/** The joined surface: shared vertices, and triangles (three indices each) between them. */
export interface Sculpted {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  soft: Float32Array;
  fur: Float32Array;
  /** Which way the lock each vertex is on runs, root to tip (three numbers, all 0 away from any lock). */
  flow: Float32Array;
  /** How open each vertex is to the sky, from the shape crowding round it (1 open). */
  occ: Float32Array;
  index: Uint32Array;
  /** The same surface without the finer triangles at its locks' tips, for far off: its triangles use the first `corners` vertices only. */
  coarse: { index: Uint32Array; corners: number };
}

interface Shape {
  inv: THREE.Matrix4;
  r: THREE.Vector3;
  capsule: boolean;
  /** How wide a lock is at its tip, or null. */
  tip: number | null;
  /** A sphere round it, for a quick bound on its distance. */
  center: THREE.Vector3;
  reach: number;
}

function shapeOf(s: SculptPart): Shape {
  const reach = s.capsule ? s.radii.y / 2 + s.radii.x : Math.max(s.radii.x, s.radii.y, s.radii.z);
  return { inv: s.matrix.clone().invert(), r: s.radii.clone(), capsule: s.capsule, tip: s.tip?.radius ?? null, center: new THREE.Vector3().setFromMatrixPosition(s.matrix), reach };
}

const _q = new THREE.Vector3();

/** Signed distance (m, below 0 inside) from `p` to one shape. */
function shapeDistance(s: Shape, p: THREE.Vector3): number {
  _q.copy(p).applyMatrix4(s.inv);
  if (s.tip !== null) {
    // A cone between two balls, one at each end, meeting both without a corner.
    const slope = (s.r.x - s.tip) / s.r.y;
    const run = Math.sqrt(1 - slope * slope);
    const out = Math.hypot(_q.x, _q.z);
    const up = _q.y + s.r.y / 2;
    const k = up * run - out * slope;
    if (k < 0) return Math.hypot(out, up) - s.r.x;
    if (k > run * s.r.y) return Math.hypot(out, up - s.r.y) - s.tip;
    return out * run + up * slope - s.r.x;
  }
  if (s.capsule) {
    const half = s.r.y / 2;
    _q.y -= Math.max(-half, Math.min(half, _q.y));
    return _q.length() - s.r.x;
  }
  // An ellipsoid's distance, closely bounded (exact for a sphere).
  const k0 = Math.hypot(_q.x / s.r.x, _q.y / s.r.y, _q.z / s.r.z);
  const k1 = Math.hypot(_q.x / (s.r.x * s.r.x), _q.y / (s.r.y * s.r.y), _q.z / (s.r.z * s.r.z));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(s.r.x, s.r.y, s.r.z);
}

/** The smooth minimum of two distances: a fillet `k` wide where they meet. */
export function smoothMin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** The parts as distance shapes, and the joined distance at a point. */
export function sculptField(parts: readonly SculptPart[], blend = SCULPT_BLEND): (p: THREE.Vector3) => number {
  const shapes = parts.map(shapeOf);
  return (p) => {
    let d = Infinity;
    for (const s of shapes) {
      // A shape farther than the fillet beyond the nearest so far can't change it.
      if (d !== Infinity && p.distanceTo(s.center) - s.reach > d + blend) continue;
      d = d === Infinity ? shapeDistance(s, p) : smoothMin(d, shapeDistance(s, p), blend);
    }
    return d;
  };
}

/** Each corner of a grid cube, and the cube's twelve edges as pairs of corners. */
const CORNERS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
] as const;
const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
] as const;

/**
 * Split every triangle that's wholly near one of `spots` into four, and those
 * next to them in two, so the mesh stays closed. Adds to `verts` and `tris`.
 */
function splitNear(verts: number[], tris: number[], spots: ReadonlyArray<{ at: THREE.Vector3; reach: number }>): void {
  if (!spots.length) return;
  const n = verts.length / 3;
  const p = new THREE.Vector3();
  const near = Array.from({ length: n }, (_, i) => spots.some((s) => p.fromArray(verts, i * 3).distanceTo(s.at) < s.reach));
  const halves = new Map<number, number>();
  /** The new corner halfway along an edge, or -1 if the edge stays whole. */
  const half = (a: number, b: number): number => {
    if (!near[a] || !near[b]) return -1;
    const key = Math.min(a, b) * n + Math.max(a, b);
    let m = halves.get(key);
    if (m === undefined) {
      m = verts.length / 3;
      for (let k = 0; k < 3; k++) verts.push((verts[a * 3 + k] + verts[b * 3 + k]) / 2);
      halves.set(key, m);
    }
    return m;
  };
  const old = tris.splice(0);
  for (let t = 0; t < old.length; t += 3) {
    // Turned so that if only one edge is split, it's the first. (If two are, all three corners are near, so all are.)
    let [a, b, c] = [old[t], old[t + 1], old[t + 2]];
    if (near[b] && near[c] && !near[a]) [a, b, c] = [b, c, a];
    else if (near[c] && near[a] && !near[b]) [a, b, c] = [c, a, b];
    const ab = half(a, b);
    if (ab < 0) {
      tris.push(a, b, c);
      continue;
    }
    const bc = half(b, c);
    if (bc < 0) {
      tris.push(a, ab, c, ab, b, c);
      continue;
    }
    const ca = half(c, a);
    tris.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
}

/**
 * Join `parts` into one surface and mesh it (surface nets): one vertex in
 * every grid cube the surface passes through, at the mean of where it crosses
 * the cube's edges, pulled onto the surface; a quad across every grid edge
 * the surface crosses, joining the four cubes round it.
 */
export function sculpt(parts: readonly SculptPart[], cell = SCULPT_CELL, blend = SCULPT_BLEND): Sculpted {
  return drain(sculptSteps(parts, cell, blend));
}

/** The sculpting a row at a time (see slices.ts). */
export function* sculptSteps(parts: readonly SculptPart[], cell = SCULPT_CELL, blend = SCULPT_BLEND): Steps<Sculpted> {
  const field = sculptField(parts, blend);
  const shapes = parts.map(shapeOf);
  // The grid: round every part, a fillet and a cell to spare.
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  for (const s of parts) {
    const rx = s.radii.x;
    const ry = s.capsule ? s.radii.y / 2 + s.radii.x : s.radii.y;
    const rz = s.capsule ? s.radii.x : s.radii.z;
    for (const [cx, cy, cz] of CORNERS) box.expandByPoint(corner.set(cx ? rx : -rx, cy ? ry : -ry, cz ? rz : -rz).applyMatrix4(s.matrix));
  }
  box.expandByScalar(blend + cell * 1.5);
  const nx = Math.ceil((box.max.x - box.min.x) / cell) + 1;
  const ny = Math.ceil((box.max.y - box.min.y) / cell) + 1;
  const nz = Math.ceil((box.max.z - box.min.z) / cell) + 1;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const f = new Float32Array(nx * ny * nz);
  const p = new THREE.Vector3();
  for (let k = 0; k < nz; k++) {
    yield;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        f[at(i, j, k)] = field(p.set(box.min.x + i * cell, box.min.y + j * cell, box.min.z + k * cell));
      }
    }
  }
  // A vertex in each cube the surface crosses.
  const vertOf = new Int32Array(nx * ny * nz).fill(-1);
  const verts: number[] = [];
  const v = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k < nz - 1; k++) {
    yield;
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = f[at(i + CORNERS[c][0], j + CORNERS[c][1], k + CORNERS[c][2])];
          if (v[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGES) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += CORNERS[a][0] + (CORNERS[b][0] - CORNERS[a][0]) * t;
          sy += CORNERS[a][1] + (CORNERS[b][1] - CORNERS[a][1]) * t;
          sz += CORNERS[a][2] + (CORNERS[b][2] - CORNERS[a][2]) * t;
          n++;
        }
        vertOf[at(i, j, k)] = verts.length / 3;
        verts.push(box.min.x + (i + sx / n) * cell, box.min.y + (j + sy / n) * cell, box.min.z + (k + sz / n) * cell);
      }
    }
  }
  // A quad across every grid edge the surface crosses, wound to face out.
  const tris: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, out: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (out) tris.push(a, b, c, a, c, d);
    else tris.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const here = f[at(i, j, k)] < 0;
        if (here !== f[at(i + 1, j, k)] < 0) quad(vertOf[at(i, j - 1, k - 1)], vertOf[at(i, j, k - 1)], vertOf[at(i, j, k)], vertOf[at(i, j - 1, k)], here);
        if (here !== f[at(i, j + 1, k)] < 0) quad(vertOf[at(i - 1, j, k - 1)], vertOf[at(i - 1, j, k)], vertOf[at(i, j, k)], vertOf[at(i, j, k - 1)], here);
        if (here !== f[at(i, j, k + 1)] < 0) quad(vertOf[at(i - 1, j - 1, k)], vertOf[at(i, j - 1, k)], vertOf[at(i, j, k)], vertOf[at(i - 1, j, k)], here);
      }
    }
  }
  // A lock's tip can be as fine as the grid, which would leave it a flat-topped stump: finer triangles there. (A fat
  // one comes out round as it is.)
  const tips: Array<{ at: THREE.Vector3; reach: number }> = [];
  for (const { tip, matrix, radii } of parts) {
    if (!tip || tip.radius > cell * 1.25) continue;
    const end = new THREE.Vector3(0, radii.y / 2 + tip.radius, 0).applyMatrix4(matrix);
    // (Not one buried in the rest of the shape.)
    if (field(end) > -cell / 2) tips.push({ at: end, reach: tip.radius * 1.2 + cell });
  }
  yield;
  const whole = tris.slice();
  const corners = verts.length / 3;
  splitNear(verts, tris, tips);
  // Pull each vertex onto the surface along the gradient, and take its normal there.
  const nv = verts.length / 3;
  const pos = new Float32Array(verts);
  const nor = new Float32Array(nv * 3);
  const g = new THREE.Vector3();
  const e = cell * 0.35;
  const gradient = (q: THREE.Vector3, out: THREE.Vector3) => {
    const x = q.x;
    const y = q.y;
    const z = q.z;
    out.set(
      field(p.set(x + e, y, z)) - field(p.set(x - e, y, z)),
      field(p.set(x, y + e, z)) - field(p.set(x, y - e, z)),
      field(p.set(x, y, z + e)) - field(p.set(x, y, z - e)),
    );
    return out.lengthSq() > 1e-12 ? out.normalize() : out.set(0, 1, 0);
  };
  const q = new THREE.Vector3();
  for (let i = 0; i < nv; i++) {
    if (i % 32 === 31) yield;
    q.fromArray(pos, i * 3);
    for (let step = 0; step < 3; step++) {
      const d = field(p.copy(q));
      gradient(q, g);
      q.addScaledVector(g, -d);
    }
    q.toArray(pos, i * 3);
    gradient(q, g).toArray(nor, i * 3);
  }
  // Every triangle faces the way the surface does (a safeguard for the winding above).
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  for (const list of [tris, whole]) {
    for (let t = 0; t < list.length; t += 3) {
      pa.fromArray(pos, list[t] * 3);
      pb.fromArray(pos, list[t + 1] * 3);
      pc.fromArray(pos, list[t + 2] * 3);
      pb.sub(pa);
      pc.sub(pa);
      const face = pb.cross(pc);
      g.fromArray(nor, list[t] * 3).add(q.fromArray(nor, list[t + 1] * 3)).add(q.fromArray(nor, list[t + 2] * 3));
      if (face.dot(g) < 0) [list[t + 1], list[t + 2]] = [list[t + 2], list[t + 1]];
    }
  }
  // Per vertex: color and softness blended from the nearest parts, and the shade of the shape crowding round.
  const col = new Float32Array(nv * 3);
  const soft = new Float32Array(nv);
  const fur = new Float32Array(nv);
  const flow = new Float32Array(nv * 3);
  const occ = new Float32Array(nv);
  // Each lock's direction, and where along it (0 root, 1 tip) a point is.
  const runs = parts.map((s) => (s.tip ? new THREE.Vector3(0, 1, 0).transformDirection(s.matrix) : null));
  const along = (s: number, at: THREE.Vector3) => Math.min(1, Math.max(0, p.copy(at).applyMatrix4(shapes[s].inv).y / shapes[s].r.y + 0.5));
  const dist = new Float32Array(parts.length);
  const step = 0.06;
  for (let i = 0; i < nv; i++) {
    if (i % 32 === 31) yield;
    q.fromArray(pos, i * 3);
    let near = Infinity;
    for (let s = 0; s < shapes.length; s++) near = Math.min(near, (dist[s] = shapeDistance(shapes[s], q)));
    let wsum = 0;
    let r = 0;
    let gr = 0;
    let b = 0;
    let sf = 0;
    let fl = 0;
    for (let s = 0; s < shapes.length; s++) {
      const w = Math.exp(-(dist[s] - near) / 0.012);
      wsum += w;
      const { color, tip } = parts[s];
      const run = runs[s];
      const t = tip && w > 1e-3 ? along(s, q) : 0;
      r += (tip ? color.r + (tip.color.r - color.r) * t : color.r) * w;
      gr += (tip ? color.g + (tip.color.g - color.g) * t : color.g) * w;
      b += (tip ? color.b + (tip.color.b - color.b) * t : color.b) * w;
      if (run) {
        flow[i * 3] += run.x * w;
        flow[i * 3 + 1] += run.y * w;
        flow[i * 3 + 2] += run.z * w;
      }
      sf += parts[s].soft * w;
      fl += parts[s].fur * w;
    }
    col[i * 3] = r / wsum;
    col[i * 3 + 1] = gr / wsum;
    col[i * 3 + 2] = b / wsum;
    soft[i] = sf / wsum;
    fur[i] = fl / wsum;
    for (let k = 0; k < 3; k++) flow[i * 3 + k] /= wsum;
    // How far the shape keeps from points stepped out along the normal: closer than the step means a crease.
    g.fromArray(nor, i * 3);
    let hidden = 0;
    for (let s = 1; s <= 4; s++) hidden += Math.max(0, s * step - field(p.copy(q).addScaledVector(g, s * step))) / (s * step) / 2 ** s;
    occ[i] = Math.max(0.3, 1 - hidden * 2.4);
    // Baked into the color too, like a cavity map: each lobe's crown a touch lighter, its creases deeper.
    const cavity = 0.9 + 0.12 * occ[i];
    col[i * 3] *= cavity;
    col[i * 3 + 1] *= cavity;
    col[i * 3 + 2] *= cavity;
  }
  return { position: pos, normal: nor, color: col, soft, fur, flow, occ, index: new Uint32Array(tris), coarse: { index: new Uint32Array(whole), corners } };
}
