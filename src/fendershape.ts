/**
 * A kart's fender: a sheet swept back over the wheel, in three faces. It climbs from the body to a crease along its crown,
 * falls away to a shoulder, and turns down there into a side wall. A rolled edge of bare metal runs round its three open
 * sides, with the bolts that hold it on. Each face takes the way it looks from its own side, so the light breaks at the
 * crease and the shoulder in two clean lines.
 */
import * as THREE from "three";
import { type Spot, cord, knit, pad, span } from "./skinshape";
import { Mesher } from "./wheelshape";

export interface FenderShapes {
  /** The painted sheet, and a dark liner under it. */
  shell: THREE.BufferGeometry;
  liner: THREE.BufferGeometry;
  /** Bare metal: the rolled edge, and the heads of its bolts. */
  lip: THREE.BufferGeometry;
  bolts: THREE.BufferGeometry;
  /** Three dark slots let into the crown, on the side toward the body. */
  vents: THREE.BufferGeometry;
  /** A plainer one, for its outline and for the crowd. */
  plain: THREE.BufferGeometry;
}

const made = new Map<string, FenderShapes>();

/** Where the crease runs, as a share of the way out from the body: further out toward the back. */
const crease = (u: number) => 0.36 + 0.2 * u;
/** Where the top turns down into the side. */
const SHOULDER = 0.91;

/**
 * The shapes of a fender over a wheel whose middle is the origin, `r` from there to its underside, reaching `w` out to
 * `side` (1 or -1). It goes round from the angle `from` to `to`: 0 is straight ahead, a quarter turn up.
 */
export function fenderShapes(r: number, w: number, side: number, from: number, to: number): FenderShapes {
  const key = `${r}|${w}|${side}|${from}|${to}`;
  let s = made.get(key);
  if (s) return s;
  const { smoothstep } = THREE.MathUtils;
  /** The place `u` of the way from front to back and `v` of the way out from the body. */
  const point = (u: number, v: number): THREE.Vector3 => {
    // Its outer corner is cut away at the front and drawn out to a point at the back.
    const a = from + (to - from) * u + v * v * (0.34 * (1 - u) ** 3 + 0.16 * u ** 3);
    const reach = w * (0.66 + 0.34 * smoothstep(u, 0, 0.42));
    const c = crease(u);
    const crown = 0.05 + 0.095 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.8));
    const turn = 0.012 + 0.36 * crown;
    const t = (v - c) / (SHOULDER - c);
    const up = v < c ? 0.018 + (crown - 0.018) * (v / c) : v < SHOULDER ? crown - (crown - turn) * t * (0.4 + 0.6 * t) : turn - (turn + 0.024) * ((v - SHOULDER) / (1 - SHOULDER));
    const out = r + up + 0.045 * smoothstep(u, 0.72, 1) * v;
    return new THREE.Vector3(side * v * reach, Math.sin(a) * out, Math.cos(a) * out);
  };
  /** The same, and the way the face it's on looks: the inner one, the top or the side wall. */
  const at = (u: number, v: number, face: 0 | 1 | 2, lift = 0): Spot => {
    const d = 0.02;
    const c = crease(u);
    const [lo, hi] = [[0, c], [c, SHOULDER], [SHOULDER, 1]][face];
    const on = THREE.MathUtils.clamp(v, lo, hi);
    const back = point(Math.min(1, u + d), v).sub(point(Math.max(0, u - d), v));
    const across = point(u, Math.min(hi, on + d)).sub(point(u, Math.max(lo, on - d)));
    const n = across.cross(back).multiplyScalar(side).normalize();
    return { p: point(u, v).addScaledVector(n, lift), n };
  };
  // Close together at its ends, where its corners turn.
  const rows = [0, 0.04, 0.1, 0.19, 0.3, 0.42, 0.54, 0.66, 0.77, 0.86, 0.94, 1];

  // Both hard edges are bevelled: a strip this wide to each side of one, facing halfway between its two faces, catches a
  // line of light.
  const bevel = 0.011 / w;
  const shell = new Mesher();
  const faces: ReadonlyArray<(c: number) => number[]> = [
    (c) => [0, 0.07, c - bevel],
    (c) => [0, 0.45, 1].map((t) => c + bevel + (SHOULDER - c - 2 * bevel) * t),
    () => [SHOULDER + bevel, 1],
  ];
  faces.forEach((across, face) => knit(shell, rows.map((u) => across(crease(u)).map((v) => {
    const spot = at(u, v, face as 0 | 1 | 2);
    // Dark where it runs into the body, and a little down by the wheel.
    return shell.corner(spot.p, spot.n, v === 0 ? 0.25 : v === 1 ? 0.65 : 1);
  }))));
  for (const [face, edge] of [[0, crease], [1, () => SHOULDER]] as const) {
    knit(shell, rows.map((u) => {
      const [a, b] = [at(u, edge(u) - bevel, face), at(u, edge(u) + bevel, (face + 1) as 1 | 2)];
      const n = a.n.clone().add(b.n).normalize();
      return [shell.corner(a.p, n, 1), shell.corner(b.p, n, 1)];
    }));
  }

  const liner = new Mesher();
  knit(liner, span(0, 1, 6).map((u) => ([[0, 0], [crease(u), 0], [1, 1]] as const).map(([v, face]) => {
    const { p, n } = at(u, v, face, -0.02);
    return liner.corner(p, n.clone().negate(), v === 1 ? 0.55 : 0.2);
  })));

  // Out along its front, back along its side and in again, round two soft corners.
  const edge: Array<[number, number]> = [[0, 0.02], [0, 0.34], [0, 0.66], [0, 0.88], [0.012, 0.97], ...rows.slice(2, -2).map((u): [number, number] => [u, 1]), [0.95, 1], [0.99, 0.98], [1, 0.9], [1, 0.66], [1, 0.34], [1, 0.02]];
  const path = edge.map(([u, v]) => at(u, v, v > SHOULDER ? 2 : v > crease(u) ? 1 : 0, -0.006));

  const bolts = new Mesher();
  for (const u of [0.13, 0.38, 0.63, 0.88]) {
    const { p, n } = at(u, (1 + SHOULDER) / 2 - 0.006, 2);
    const [ax, ay] = [new THREE.Vector3(1, 0, 0).cross(n).normalize(), new THREE.Vector3()];
    ay.crossVectors(n, ax);
    const ring = (size: number, lift: number) => span(0, Math.PI * 2, 6).slice(0, 6).map((f) => p.clone().addScaledVector(ax, Math.cos(f) * size).addScaledVector(ay, Math.sin(f) * size).addScaledVector(n, lift));
    const [foot, top] = [ring(0.019, 0), ring(0.016, 0.013)];
    for (let i = 0; i < 6; i++) bolts.face([foot[i], foot[(i + 1) % 6], top[(i + 1) % 6], top[i]], [0.4, 0.4, 1, 1], foot[i].clone().add(foot[(i + 1) % 6]).multiplyScalar(0.5).sub(p));
    bolts.face([top[0], top[1], top[2], top[3]], [1, 1, 1, 1], n);
    bolts.face([top[3], top[4], top[5], top[0]], [1, 1, 1, 1], n);
  }

  const vents = [0.48, 0.555, 0.63].map((u) => pad((across, along) => {
    const v = crease(u) * (0.5 + across * 0.34);
    return at(u + along * 0.022 - v * 0.05, v, 0, 0.006);
  }, 2.4, 16, 1, 0.08, 0.6));
  const plain = new Mesher();
  knit(plain, span(0, 1, 6).map((u) => ([[0, 0], [crease(u), 0], [SHOULDER, 1], [1, 2]] as const).map(([v, face]) => {
    const { p, n } = at(u, v, face);
    return plain.corner(p, n, 1);
  })));
  s = { shell: shell.build(), liner: liner.build(), lip: cord(path, 0.027, 6), bolts: bolts.build(), vents: merge(vents), plain: plain.build() };
  made.set(key, s);
  return s;
}

/** Shapes with the same attributes as one. */
function merge(shapes: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "open"]) {
    const parts = shapes.map((s) => s.attributes[name] as THREE.BufferAttribute);
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(parts.flatMap((a) => Array.from(a.array))), parts[0].itemSize));
  }
  let from = 0;
  g.setIndex(shapes.flatMap((s) => {
    const index = Array.from(s.index!.array, (i) => i + from);
    from += s.attributes.position.count;
    return index;
  }));
  return g;
}
