/**
 * The Shark Carrier's jaws (see bite.ts for what they do). Shut, they aren't there: its bow is the one baked hull it
 * always was, with the grin painted round it. As they open, the bow is swapped for the same bow cut in two along that
 * grin, and the two halves swing apart about the grin's corners: the snout, with the front of the flight deck on its
 * back, and the jaw under it. So a ship with its mouth shut looks and costs just what it did. Inside are a pink palate
 * and tongue, rows of big toy teeth and a dark gullet. Plain geometry, in the ship's own space (bow at +z, water at 0).
 */
import * as THREE from "three";
import { hullAt, lips, mouthZ } from "./shipshape";
import { type Steps, drain } from "./slices";

/** Height of the line the jaws part along, `z` along the hull: between the grin's lips, where its two rows of teeth cross. */
export function seamAt(z: number): number {
  const u = THREE.MathUtils.clamp(Math.pow(Math.max(0, (5.6 - z) / 2.15), 0.8), 0, 1);
  const [lo, hi] = lips(u);
  return lo + (hi - lo) * 0.42;
}

const CUT = 3.5;
export const JAW = {
  /** Where the two halves hang, at the corners of the grin. Everything forward of it swings. */
  hinge: [0, seamAt(CUT), CUT] as const,
  /** How far each swings at the widest (radians). */
  up: 0.86,
  low: 0.44,
};

/** What the jaws are on a ship's model (see AnimalRig.jaws in critters.ts). */
export interface Jaws {
  /** The ship's hull, and its shape with its mouth shut and with the bow cut off it. */
  hull: THREE.Mesh;
  shut: THREE.BufferGeometry;
  open: THREE.BufferGeometry;
  /** The two halves of the bow, hung on JAW.hinge. Hidden while they're shut. */
  up: THREE.Object3D;
  low: THREE.Object3D;
}

/** Opens a ship's jaws: 0 is shut, 1 as wide as they go (a little more, for a stretch on the way there, is fine). */
export function openJaws(j: Jaws, open: number): void {
  const on = open > 0;
  j.hull.geometry = on ? j.open : j.shut;
  j.up.visible = j.low.visible = on;
  if (!on) return;
  j.up.rotation.x = -JAW.up * open;
  j.low.rotation.x = JAW.low * open;
}

/**
 * Cuts a shape in two along the surface where `side` is 0: what's over it (`side` above 0), and what's under. Triangles
 * across it are split, and everything their corners carry with them. (Straight across each triangle, so `side` should
 * bend little over one.)
 */
export function cutShape(geo: THREE.BufferGeometry, side: (x: number, y: number, z: number) => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  return drain(cutSteps(geo, side));
}

/** The same in steps: a ship's hull is thousands of triangles. */
export function* cutSteps(geo: THREE.BufferGeometry, side: (x: number, y: number, z: number) => number): Steps<[THREE.BufferGeometry, THREE.BufferGeometry]> {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const off = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) off[i] = side(pos.getX(i), pos.getY(i), pos.getZ(i));
  // Each half's triangles, and where every corner of them comes from: `t` of the way from the old corner `a` to `b`.
  const halves = [0, 1].map(() => ({ tri: [] as number[], a: [] as number[], b: [] as number[], t: [] as number[], had: new Int32Array(pos.count).fill(-1) }));
  type Half = (typeof halves)[number];
  const add = (h: Half, a: number, b: number, t: number): number => {
    h.a.push(a);
    h.b.push(b);
    return h.t.push(t) - 1;
  };
  const old = (h: Half, i: number): number => (h.had[i] < 0 ? (h.had[i] = add(h, i, i, 0)) : h.had[i]);
  /** A new corner where the edge from `i` to `j` crosses. */
  const split = (h: Half, i: number, j: number): number => {
    // (The same corner whichever way round the edge is taken.)
    const [a, b] = i < j ? [i, j] : [j, i];
    return add(h, a, b, off[a] / (off[a] - off[b]));
  };
  const count = geo.index ? geo.index.count : pos.count;
  const corner = (i: number): number => (geo.index ? geo.index.getX(i) : i);
  for (let f = 0; f < count; f += 3) {
    if (f % 9000 === 0) yield;
    const t = [corner(f), corner(f + 1), corner(f + 2)];
    for (const [which, sign] of [[0, 1], [1, -1]] as const) {
      const inside = t.map((i) => (sign > 0 ? off[i] >= 0 : off[i] < 0));
      const n = +inside[0] + +inside[1] + +inside[2];
      if (!n) continue;
      const h = halves[which];
      if (n === 3) {
        h.tri.push(old(h, t[0]), old(h, t[1]), old(h, t[2]));
        continue;
      }
      // Turned so the corner on its own comes first.
      const k = inside.indexOf(n === 1);
      const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
      if (n === 1) h.tri.push(old(h, a), split(h, a, b), split(h, a, c));
      else {
        const [ab, ac, kb, kc] = [split(h, a, b), split(h, a, c), old(h, b), old(h, c)];
        h.tri.push(ab, kb, kc, ab, kc, ac);
      }
    }
  }
  const cut: THREE.BufferGeometry[] = [];
  for (const h of halves) {
    const g = new THREE.BufferGeometry();
    for (const [name, at] of Object.entries(geo.attributes) as Array<[string, THREE.BufferAttribute]>) {
      yield;
      const from = at.array;
      const size = at.itemSize;
      const whole = !(from instanceof Float32Array);
      const out = new (from.constructor as new (n: number) => THREE.TypedArray)(h.a.length * size);
      for (let k = 0, n = 0; k < h.a.length; k++) {
        const [a, b, t] = [h.a[k] * size, h.b[k] * size, h.t[k]];
        for (let s = 0; s < size; s++, n++) {
          const v = from[a + s] + (from[b + s] - from[a + s]) * t;
          out[n] = whole ? Math.round(v) : v;
        }
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, size, at.normalized));
    }
    g.setIndex(h.tri);
    cut.push(g);
  }
  return cut as [THREE.BufferGeometry, THREE.BufferGeometry];
}

// ---- What's in them --------------------------------------------------------------------------------------------------

/** How far inside the hull's skin the lining sits, so none of it shows through. */
const LINING = 0.03;
/** The front of the lining. */
const TIP = 5.56;

function grid(rows: number, cols: number, at: (r: number, c: number) => [number, number, number], flip: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri: number[] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) pos.push(...at(r / rows, c / cols));
  const w = cols + 1;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const [a, b, d, e] = [r * w + c, r * w + c + 1, (r + 1) * w + c, (r + 1) * w + c + 1];
      if (flip) tri.push(a, d, b, b, d, e);
      else tri.push(a, b, d, b, e, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}

/** How deep the roof and the floor of the mouth are hollowed out, `z` along the hull. */
const hollow = (z: number): number => 0.42 * Math.pow(THREE.MathUtils.clamp((TIP - z) / (TIP - CUT), 0, 1), 0.6);

/** The lining of a half: the roof of the mouth with its ridges, or its floor. */
export function liningGeo(up: boolean): THREE.BufferGeometry {
  return grid(18, 12, (r, c) => {
    const z = CUT + (TIP - CUT) * r;
    const s = c * 2 - 1;
    const y = seamAt(z);
    const half = Math.max(0.02, hullAt(z, y).half - LINING);
    const ridge = up ? 0.035 * Math.cos(r * 18 * Math.PI) * (1 - s * s) : 0;
    return [half * s, y + (up ? 1 : -1) * (hollow(z) * Math.pow(1 - s * s, 0.6) + ridge), z];
  }, up);
}

/**
 * The big teeth inside, a ring of them along each half: curved back a little, broad at the root. They'd never fit in the
 * shut grin; they don't have to, since shut it's the painted one.
 */
export function fangsGeo(up: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const d = up ? -1 : 1;
  const N = up ? 13 : 12;
  for (let k = 0; k < N; k++) {
    const u = -0.86 + (1.72 * k) / (N - 1);
    const a = Math.abs(u);
    const s = Math.sign(u) || 1;
    const at = (v: number, inset: number): [number, number] => {
      const z = mouthZ(v);
      return [(Math.sign(v) || s) * Math.max(0, hullAt(z, seamAt(z)).half - inset), z - inset * (1 - a) * 1.2];
    };
    const long = (up ? 0.62 : 0.5) * (1 - 0.5 * a) * (k % 2 ? 0.86 : 1);
    const wide = 0.066 * (1 - 0.25 * a);
    const y = seamAt(mouthZ(u)) - d * 0.05;
    const [p0, p1] = [at(u - wide, 0.05), at(u + wide, 0.05)];
    const back = at(u, 0.24);
    const tip = at(u, 0.16);
    const A: number[] = [p0[0], y, p0[1]];
    const B: number[] = [p1[0], y, p1[1]];
    const C: number[] = [back[0], y, back[1]];
    const T: number[] = [tip[0], y + d * long, tip[1]];
    // Rounded out at the front, so it catches the light down its middle.
    const mid = at(u, 0.02);
    const F: number[] = [mid[0], y + d * long * 0.34, mid[1]];
    const face = (p: number[], q: number[], r: number[]) => void (up ? pos.push(...p, ...r, ...q) : pos.push(...p, ...q, ...r));
    face(A, F, T);
    face(F, B, T);
    face(A, B, F);
    face(B, C, T);
    face(C, A, T);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** What closes the hull where the bow came off it. */
export function gulletGeo(): THREE.BufferGeometry {
  const top = hullAt(CUT, 0).top;
  return grid(12, 2, (r, c) => {
    const y = -0.69 + (top + 0.66) * r;
    return [(hullAt(CUT, y).half - 0.01) * (c * 2 - 1), y, CUT - 0.02];
  }, false);
}

/** The corners of the mouth: a web of skin in from the hinge on each side, that shows between the halves as they part. */
export function cheeksGeo(reach = 0.8): THREE.BufferGeometry {
  const pos: number[] = [];
  const [, hy, hz] = JAW.hinge;
  const at = (s: number, a: number, r: number): [number, number, number] => {
    const [y, z] = [hy + Math.sin(a) * r, hz + Math.cos(a) * r];
    return [s * (hullAt(z, Math.min(y, 1.5)).half - 0.1 - 0.1 * (r / reach)), y, z];
  };
  const n = 10;
  const rings = 3;
  for (const s of [-1, 1])
    for (let k = 0; k < n; k++)
      for (let r = 0; r < rings; r++) {
        // From straight up round the front to straight down, seen from both sides.
        const [a0, a1] = [k, k + 1].map((i) => Math.PI * (0.42 - (0.75 * i) / n));
        const [r0, r1] = [(reach * r) / rings, (reach * (r + 1)) / rings];
        const [p, q, t, w] = [at(s, a0, r0), at(s, a1, r0), at(s, a1, r1), at(s, a0, r1)];
        pos.push(...p, ...q, ...t, ...p, ...t, ...w, ...p, ...t, ...q, ...p, ...w, ...t);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
