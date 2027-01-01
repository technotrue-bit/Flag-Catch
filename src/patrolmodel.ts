/**
 * The Patrol Python's patrol truck, and the python in it: a long white police truck of no real make, its wheels tucked up
 * into its sides, with a black nose and a black band sweeping back along it, a slim bar of red and blue lights across its
 * roof, and a gun that slides out of each side. The push bar on its nose is the grapple: it folds down to reach ahead. The python has the back half coiled round the hatch in the roof and the front half up out of it, in a little
 * peaked police cap with a star on it. Built out of critters.ts's toy box; patrolpose.ts moves its joints.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DARK_STEEL, GLOSSY, METAL, RUBBER, ball, block, blush, cyl, eyes, fine, finish, flat, limb, lit, part, rbox, wheel } from "./critters";
import { IRON, LAMP, type P3, PAINT, STEEL, type Slice, hull, loft, sliceAt, worn } from "./ride";

/**
 * Its joints: the python's neck, in two halves, its cap, its tongue and the tip of its tail; the gun in each side; the
 * grapple's frame on the bumper; and the two halves of the light bar when they're lit.
 */
export const PATROL_PARTS = ["neck", "crane", "hat", "tongue", "tail", "gunL", "gunR", "grab", "red", "blue"] as const;
export type PatrolPart = (typeof PATROL_PARTS)[number];

/** Where things are on it (m): +x its left, +z ahead. */
export const PATROL = {
  /** Where the neck comes up out of the roof, its two halves, and where the head sits on the end of it. */
  neck: [0, 1.56, -0.62],
  low: [0, 0.4, -0.12],
  high: [0, 0.38, 0.26],
  /** A gun when it's out, and how far in it slides to be put away. */
  gun: [1.13, 0.94, 0.3],
  stow: 0.5,
  /** The push bar's hinge on the bumper, how far out it reaches, and how far up it's folded (radians) when it's away. */
  hinge: [0, 0.38, 2.19],
  reach: 0.68,
  fold: 1.52,
  tail: [0.3, 1.66, -1.08],
  /** The light bar's middle. */
  bar: [0, 1.67, 0.03],
  wheel: [0.79, 0.41, 1.3, -1.3],
} as const;

const TRUCK = { white: "#fbfcff", black: "#151821", trim: "#23262f", glass: "#141b29", under: "#1b1e27", rim: "#333743", steel: "#4d5363", silver: "#aeb6c5", gold: "#ffc83d" } as const;
/** Its bumpers have been driven into things: their paint is chipped at the edges. */
const KNOCKED = worn(0.07);
const SNAKE = { coat: "#cf8f3e", blotch: "#5e3420", edge: "#f7dc9c", belly: "#fbeecb", iris: "#4fae3b", tongue: "#e8304a" } as const;
const CAP = { cloth: "#25346b", dark: "#151a2b" } as const;

/** The body under its windows, nose to tail: half its width, the bottom of its side, its shoulder and the edge of its top, and how far the hood swells in the middle. */
interface Rib {
  z: number;
  wide: number;
  low: number;
  top: number;
  swell: number;
}
const RIBS: readonly Rib[] = [
  { z: 2.05, wide: 0.62, low: 0.34, top: 0.97, swell: 0 },
  { z: 2.0, wide: 0.83, low: 0.32, top: 1.0, swell: 0.012 },
  { z: 1.9, wide: 0.905, low: 0.31, top: 1.03, swell: 0.03 },
  { z: 1.7, wide: 0.935, low: 0.3, top: 1.055, swell: 0.042 },
  { z: 1.3, wide: 0.95, low: 0.3, top: 1.085, swell: 0.045 },
  { z: 0.74, wide: 0.95, low: 0.3, top: 1.115, swell: 0.03 },
  { z: -1.7, wide: 0.95, low: 0.3, top: 1.125, swell: 0 },
  { z: -1.98, wide: 0.925, low: 0.37, top: 1.12, swell: 0 },
  { z: -2.08, wide: 0.87, low: 0.41, top: 1.1, swell: 0 },
];
/** How far round a wheel the body is cut away. */
const ARCH = 0.475;
/** The cabin over it. */
const CAB: readonly Slice[] = [
  { z: 0.82, belly: 0.68, wide: 0.82, deck: 0.79, low: 0.98, line: 1.09, top: 1.12, crown: 0 },
  { z: 0.2, belly: 0.68, wide: 0.845, deck: 0.695, low: 0.98, line: 1.12, top: 1.53, crown: 0.025 },
  { z: 0.04, belly: 0.68, wide: 0.85, deck: 0.7, low: 0.98, line: 1.12, top: 1.57, crown: 0.035 },
  { z: -1.74, belly: 0.68, wide: 0.845, deck: 0.69, low: 0.98, line: 1.12, top: 1.56, crown: 0.035 },
  { z: -1.9, belly: 0.68, wide: 0.835, deck: 0.68, low: 0.98, line: 1.12, top: 1.52, crown: 0.025 },
  { z: -2.05, belly: 0.66, wide: 0.81, deck: 0.77, low: 0.98, line: 1.09, top: 1.13, crown: 0 },
];

function ribAt(z: number): Rib {
  const i = Math.max(1, RIBS.findIndex((r) => r.z <= z) === -1 ? RIBS.length - 1 : RIBS.findIndex((r) => r.z <= z));
  const [a, b] = [RIBS[i - 1], RIBS[i]];
  const t = THREE.MathUtils.clamp((a.z - z) / (a.z - b.z), 0, 1);
  const mix = (k: keyof Rib) => a[k] + (b[k] - a[k]) * t;
  return { z, wide: mix("wide"), low: mix("low"), top: mix("top"), swell: mix("swell") };
}
/** How high its shoulder is: the crease along its side. */
const shoulder = (r: Rib) => r.top - 0.17;
/** How far out its side is at height `y`. */
function outAt(r: Rib, y: number): number {
  const line = shoulder(r);
  const at: ReadonlyArray<readonly [number, number]> = [[r.low, 0.935], [r.low + 0.11, 0.972], [line - 0.02, 1], [line + 0.01, 0.996], [r.top, 0.905]];
  const k = Math.max(1, at.findIndex(([h]) => y <= h) === -1 ? at.length - 1 : at.findIndex(([h]) => y <= h));
  const [[h0, w0], [h1, w1]] = [at[k - 1], at[k]];
  return r.wide * (w0 + (w1 - w0) * THREE.MathUtils.clamp((y - h0) / (h1 - h0), 0, 1));
}
/** The bottom of its side at `z`: up over each wheel. */
function lowAt(z: number): number {
  const [, r, ...axles] = PATROL.wheel;
  return axles.reduce((low, a) => (Math.abs(z - a) < ARCH ? Math.max(low, r + Math.sqrt(ARCH ** 2 - (z - a) ** 2)) : low), ribAt(z).low);
}
/** Where to cut across it between `z0` and `z1` so that nothing of its shape is missed, its arches too if it has any there. */
function cuts(z0: number, z1: number, arches = true): number[] {
  const all = [z0, z1, ...RIBS.map((r) => r.z)];
  if (arches) for (const a of PATROL.wheel.slice(2)) for (let k = 0; k <= 10; k++) all.push(a + Math.cos((k / 10) * Math.PI) * ARCH * (k % 10 ? 1 : 1.002));
  return [...new Set(all)].filter((z) => z <= z0 && z >= z1).sort((a, b) => b - a);
}
function bodyGeo(): THREE.BufferGeometry {
  return loft(cuts(RIBS[0].z, RIBS[RIBS.length - 1].z).map((z) => {
    const r = ribAt(z);
    const low = lowAt(z);
    const line = shoulder(r);
    const side = [r.low, r.low + 0.11, line - 0.02, line + 0.01, r.top - 0.012].map((y): P3 => { const h = Math.max(y, low); return [outAt(r, h), h, z]; });
    const edge = r.wide * 0.905;
    const left: P3[] = [...side, [edge - 0.014, r.top, z], [r.wide * 0.7, r.top + 0.008, z], [r.wide * 0.62, r.top + 0.008 + r.swell, z]];
    return [...left, [0, r.top + 0.012 + r.swell * 1.25, z] as P3, ...left.map(([x, y, zz]) => [-x, y, zz] as P3).reverse()];
  }), 0.3);
}

/** A panel standing `lift` out of the body's side (`s` 1 or -1) from `z0` back to `z1`, between the heights `foot` and `head` give at each z, never over a wheel. */
function bodyPanel(s: number, z0: number, z1: number, foot: (z: number) => number, head: (z: number) => number, lift = 0.012): THREE.BufferGeometry {
  // (One that's all above them needs fewer cuts.)
  return loft(cuts(z0, z1, foot(z1) < PATROL.wheel[1] + ARCH).map((z) => {
    const r = ribAt(z);
    const h = head(z);
    const f = Math.min(h - 0.002, Math.max(foot(z), lowAt(z) + 0.004));
    const ups = [f, THREE.MathUtils.clamp(shoulder(r) - 0.02, f, h), THREE.MathUtils.clamp(shoulder(r) + 0.01, f, h), h];
    return [...ups.map((y): P3 => [s * (outAt(r, y) + lift), y, z]), ...[...ups].reverse().map((y): P3 => [s * (outAt(r, y) - 0.03), y, z])];
  }), 0.4);
}
/** A straight line through `at` (z, then how high), for the edge of a panel. */
const along = (...at: ReadonlyArray<readonly [number, number]>) => (z: number) => {
  const k = Math.max(1, at.findIndex(([a]) => a <= z) === -1 ? at.length - 1 : at.findIndex(([a]) => a <= z));
  const [[z0, y0], [z1, y1]] = [at[k - 1], at[k]];
  return y0 + (y1 - y0) * THREE.MathUtils.clamp((z0 - z) / (z0 - z1), 0, 1);
};

/**
 * A panel wrapped round its nose, `lift` out of it, from `a` to `b` and from `y0` up to `y1`. `a` and `b` count round
 * from the middle: 1 is the edge of its flat front, and each one on from that the next rib back (below 0: on its right).
 */
function nosePanel(a: number, b: number, y0: number, y1: number, lift = 0.012): THREE.BufferGeometry {
  const at = (t: number, y: number, out: number): P3 => {
    const [s, k] = [Math.sign(t) || 1, Math.abs(t)];
    if (k <= 1) return [s * k * outAt(RIBS[0], y), y, RIBS[0].z + out];
    const i = Math.min(RIBS.length - 2, Math.floor(k) - 1);
    const z = RIBS[i].z + (RIBS[i + 1].z - RIBS[i].z) * (k - 1 - i);
    const x = outAt(ribAt(z), y);
    // Out square to its side there.
    const n = new THREE.Vector2(RIBS[i].z - RIBS[i + 1].z, outAt(RIBS[i + 1], y) - outAt(RIBS[i], y)).normalize();
    return [s * (x + n.x * out), y, z + n.y * out];
  };
  const stops = [a, b];
  for (let t = Math.ceil(a); t <= Math.floor(b); t++) if (t !== 0) stops.push(t);
  return loft([...new Set(stops)].sort((p, q) => p - q).map((t) => [at(t, y0, lift), at(t, y1, lift), at(t, y1, -0.03), at(t, y0, -0.03)]), 0.5);
}

/** The dark lip round the inside of a wheel's arch. */
function lipGeo(s: number, z: number): THREE.BufferGeometry {
  const y = PATROL.wheel[1];
  return loft(Array.from({ length: 12 }, (_, k) => {
    const a = -0.14 + (k / 11) * (Math.PI + 0.28);
    const at = (r: number, out: number): P3 => {
      const [zz, yy] = [z + Math.cos(a) * r, y + Math.sin(a) * r];
      const rib = ribAt(zz);
      return [s * (out < 0 ? 0.5 : outAt(rib, Math.max(rib.low, yy)) + out), yy, zz];
    };
    return [at(ARCH - 0.028, -1), at(ARCH - 0.028, 0.012), at(ARCH + 0.014, 0.012), at(ARCH + 0.014, -1)];
  }), 0.5);
}

/** Across the side of `s`, from its foot (0) up to its shoulder line (1) and in to the edge of its top (2). */
function sideOf(s: Slice, v: number): [number, number] {
  if (v <= 1) return [s.wide * (0.955 + 0.045 * v), s.low + (s.line - s.low) * v];
  return [s.wide + (s.deck - s.wide) * (v - 1), s.line + (s.top - s.line) * (v - 1)];
}

/** A panel standing `lift` out of the side (`s` 1 or -1) of a hull, from `z0` back to `z1` and from `v0` up to `v1` across it, its top raked in by `rake` meters at each end. */
function sidePanel(slices: readonly Slice[], s: number, z0: number, z1: number, v0: number, v1: number, lift = 0.014, rake: readonly [number, number] = [0, 0]): THREE.BufferGeometry {
  const ups = [v0, v1];
  const zs = [z0, ...slices.map((c) => c.z).filter((z) => z < z0 - 0.04 && z > z1 + 0.04), z1];
  return loft(zs.map((z) => {
    const end = z === z0 ? -rake[0] : z === z1 ? rake[1] : 0;
    const at = (v: number, out: number): P3 => {
      const zz = z + (end * (v - v0)) / (v1 - v0);
      const [x, y] = sideOf(sliceAt(slices, zz), v);
      return [s * (x + out), y, zz];
    };
    return [...ups.map((v) => at(v, lift)), ...[...ups].reverse().map((v) => at(v, -0.03))];
  }), 0.5);
}

/** A flat panel from (±`a` wide, ya, za) up to (±`b` wide, yb, zb), `thick` deep: a windscreen or the back window. */
function screen([a, ya, za]: P3, [b, yb, zb]: P3, thick: number): THREE.BufferGeometry {
  const out = new THREE.Vector3(0, zb - za, -(yb - ya)).normalize().multiplyScalar(za < zb ? thick : -thick);
  const ring = (w: number, y: number, z: number): P3[] => [[-w, y, z], [w, y, z], [w, y + Math.abs(out.y), z + out.z], [-w, y + Math.abs(out.y), z + out.z]];
  return loft([ring(a, ya, za), ring(b, yb, zb)], 0.3);
}

const FONT: Record<string, readonly string[]> = {
  P: ["111", "101", "111", "100", "100"],
  O: ["111", "101", "101", "101", "111"],
  L: ["100", "100", "100", "100", "111"],
  I: ["1", "1", "1", "1", "1"],
  C: ["111", "100", "100", "100", "111"],
  E: ["111", "100", "110", "100", "111"],
};
/** POLICE in block letters `tall` meters high, facing +z, its middle at the origin. */
function policeGeo(tall: number): THREE.BufferGeometry {
  const cell = tall / 5;
  const boxes: THREE.BufferGeometry[] = [];
  let x = 0;
  const put = (x0: number, x1: number, y0: number, y1: number) => boxes.push(new THREE.BoxGeometry((x1 - x0) * cell, (y1 - y0) * cell, 0.02).translate(((x0 + x1) / 2) * cell, ((y0 + y1) / 2) * cell, 0));
  for (const c of "POLICE") {
    const rows = FONT[c];
    const wide = rows[0].length;
    for (let k = 0; k < wide; k++) {
      // Each column's runs, top to bottom.
      for (let r = 0; r < 5; r++) {
        if (rows[r][k] !== "1") continue;
        const from = r;
        while (r + 1 < 5 && rows[r + 1][k] === "1") r++;
        put(x + k, x + k + 1, 4 - r, 5 - from);
      }
    }
    x += wide + 0.7;
  }
  const g = mergeGeometries(boxes)!;
  return g.translate((-(x - 0.7) * cell) / 2, -tall / 2, 0);
}

/** A five pointed star `r` meters from middle to tip, `deep` thick, facing +z. */
export function starGeo(r: number, deep: number, points = 5): THREE.BufferGeometry {
  const ring = (z: number, k: number): P3[] => Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const d = (i % 2 ? 0.46 : 1) * r * k;
    return [Math.cos(a) * d, Math.sin(a) * d, z];
  });
  return loft([ring(-deep / 2, 1), ring(deep * 0.2, 1), ring(deep / 2, 0.72)], 0.2);
}

/** A shield `tall` meters high, `deep` thick, facing +z: a flat top with its corners up, drawn in to a point. */
function shieldGeo(tall: number, deep: number): THREE.BufferGeometry {
  const half: ReadonlyArray<readonly [number, number]> = [[0, 0.44], [0.22, 0.5], [0.4, 0.4], [0.4, 0.02], [0.28, -0.26], [0, -0.5]];
  const ring = (z: number, k: number): P3[] => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as const)].map(([x, y]) => [x * tall * k, y * tall * k, z]);
  return loft([ring(-deep / 2, 1), ring(deep * 0.2, 1), ring(deep / 2, 0.94)], 0.2);
}

const turned = <T extends THREE.Object3D>(o: T, rx: number, ry = 0, rz = 0): T => {
  o.rotation.set(rx, ry, rz);
  return o;
};
const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

/** What lights up on the roof: its color, flat and bright, with a soft halo round it. Shared by every truck. */
const glowing = new Map<string, [THREE.Material, THREE.Material]>();
export function beaconMats(color: string): [THREE.Material, THREE.Material] {
  let m = glowing.get(color);
  if (!m) {
    const halo = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending });
    glowing.set(color, (m = [new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.35) }), halo]));
  }
  return m;
}
/** Its two colors: the driver's left is red. */
export const BEACONS = { red: "#ff2140", blue: "#2a6bff" } as const;

export function buildPatrol(team: string, body: THREE.Group, head: THREE.Group, wheelAt: (w: THREE.Group) => void): Record<PatrolPart, THREE.Group> {
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  const joints = {} as Record<PatrolPart, THREE.Group>;
  const joint = (name: PatrolPart, on: THREE.Object3D, [x, y, z]: readonly [number, number, number], ...parts: THREE.Object3D[]): THREE.Group => {
    const g = new THREE.Group();
    g.name = `patrol_${name}`;
    g.position.set(x, y, z);
    g.rotation.order = "YXZ";
    if (parts.length) g.add(...parts);
    on.add(g);
    return (joints[name] = g);
  };
  const { neck, low, high, gun, hinge, reach, fold, tail, bar, wheel: [wx, wr, wf, wb] } = PATROL;

  // The truck: a white body and cabin over a dark frame, with black glass all round.
  add(finish(part(bodyGeo(), TRUCK.white), PAINT), finish(part(hull(CAB), TRUCK.white), PAINT));
  add(finish(rbox(TRUCK.under, 1.14, 0.56, 3.7, 0, 0.58, -0.02, 0.04), IRON));
  for (const s of [-1, 1]) {
    const aside = (m: THREE.Mesh, x: number, y: number, z: number) => lit(fine(put(turned(m, 0, (s * Math.PI) / 2, 0), s * x, y, z)));
    // One long run of dark windows, raked at each end, darker posts between them.
    add(finish(part(sidePanel(CAB, s, 0.6, -1.78, 1.07, 1.8, 0.01, [0.42, 0.2]), TRUCK.glass, false), GLOSSY));
    for (const z of [-0.14, -0.94]) add(lit(fine(finish(part(sidePanel(CAB, s, z, z - 0.07, 1.07, 1.8, 0.016), TRUCK.black, false), 0))));
    // A black band from a point over its front wheel, growing back along the doors, under a line in its team's color.
    const top = along([1.66, 0.885], [0.74, 0.925], [-2.0, 0.935]);
    add(finish(part(bodyPanel(s, 1.66, -2.0, along([1.66, 0.87], [0.9, 0.76], [0.5, 0.68], [-0.9, 0.65], [-2.0, 0.7]), (z) => top(z) - 0.02), TRUCK.black, false), PAINT));
    add(lit(finish(part(bodyPanel(s, 1.72, -2.02, (z) => top(z) - 0.004, (z) => top(z) + 0.046, 0.016), team, false), PAINT)));
    // The doors' edges and handles.
    for (const z of [0.66, -0.16, -0.93]) add(lit(fine(finish(part(bodyPanel(s, z, z - 0.022, () => 0.42, () => 1.1, 0.015), TRUCK.trim, false), 0))));
    for (const z of [-0.03, -0.8]) add(fine(finish(rbox(TRUCK.white, 0.045, 0.035, 0.16, s * 0.935, 1.0, z, 0.015), PAINT)));
    // What it is, on the band, and its badge on the front door: a star on a shield.
    add(aside(finish(part(policeGeo(0.17), TRUCK.white, false), PAINT), 0.965, 0.785, -0.5));
    add(aside(finish(part(shieldGeo(0.44, 0.025), TRUCK.white, false), PAINT), 0.958, 0.8, 0.28), aside(finish(part(shieldGeo(0.38, 0.03), TRUCK.black, false), PAINT), 0.965, 0.8, 0.28));
    add(aside(finish(part(starGeo(0.125, 0.035), TRUCK.gold, false), STEEL), 0.98, 0.81, 0.28));
    // A black sill and step, its mirror and a spotlight by the windscreen.
    add(finish(part(bodyPanel(s, 0.8, -0.8, () => 0.3, () => 0.44, 0.014), TRUCK.black, false), PAINT));
    add(finish(rbox(TRUCK.trim, 0.16, 0.055, 1.5, s * 0.95, 0.32, 0, 0.025), 0));
    add(finish(rbox(TRUCK.black, 0.16, 0.05, 0.07, s * 0.9, 1.15, 0.5, 0.02), 0), finish(rbox(TRUCK.white, 0.17, 0.16, 0.1, s * 1.02, 1.2, 0.5, 0.045), PAINT));
    add(fine(finish(cyl(TRUCK.black, 0.075, 0.1, s * 0.83, 1.24, 0.7, Math.PI / 2, 0, 0, false), PAINT)), fine(finish(cyl("#8f9bb3", 0.06, 0.02, s * 0.83, 1.24, 0.757, Math.PI / 2, 0, 0, false), GLOSSY)));
    for (const z of [wf, wb]) {
      add(finish(part(lipGeo(s, z), TRUCK.trim, false), 0));
      wheelAt(wheel(s * wx, wr, z, wr, 0.3, TRUCK.rim, true));
    }
    // Its eyes: a bright line along the top of the nose, and a bracket of light round each dark lamp.
    const light = (a: number, b: number, y0: number, y1: number, color = "#f6f9ff", lift = 0.026) => add(lit(finish(part(s > 0 ? nosePanel(a, b, y0, y1, lift) : nosePanel(-b, -a, y0, y1, lift), color, false), LAMP)));
    light(0.98, 2.95, 0.872, 0.896);
    light(1.1, 1.24, 0.655, 0.82);
    light(1.24, 2.5, 0.796, 0.82);
    light(1.24, 2.2, 0.655, 0.679);
    light(1.55, 2.3, 0.71, 0.765, "#c9dcff", 0.02);
    light(3.3, 3.38, 0.6, 0.7, "#ff9a2e", 0.016);
    // Tall red lights down the back corners.
    add(finish(rbox("#ff3344", 0.11, 0.36, 0.09, s * 0.79, 0.88, -2.06, 0.035), LAMP));
  }
  add(finish(part(screen([0.72, 1.14, 0.805], [0.625, 1.515, 0.235], 0.018), TRUCK.glass, false), GLOSSY));
  add(finish(part(screen([0.66, 1.16, -2.035], [0.6, 1.5, -1.91], 0.018), TRUCK.glass, false), GLOSSY));
  // The back: the band goes on round it with its name on, over a black bumper, and a lip on the end of the roof.
  add(finish(rbox(TRUCK.black, 1.44, 0.24, 0.05, 0, 0.8, -2.085, 0.015), PAINT), block(team, 1.44, 0.045, 0.05, 0, 0.948, -2.085));
  add(lit(fine(put(turned(finish(part(policeGeo(0.16), TRUCK.white, false), PAINT), 0, Math.PI, 0), 0, 0.8, -2.118))));
  add(finish(rbox(TRUCK.black, 1.66, 0.2, 0.16, 0, 0.46, -2.07, 0.05), KNOCKED));
  add(finish(turned(rbox(TRUCK.white, 1.24, 0.045, 0.22, 0, 1.548, -1.9, 0.02), -0.1), PAINT));

  // The nose: black from lamp to lamp with a wide barred grille, white under that, and a dark mouth over a steel plate.
  add(finish(part(nosePanel(-3.15, 3.15, 0.615, 0.872), TRUCK.black, false), PAINT));
  for (let k = 0; k < 4; k++) add(lit(fine(finish(part(nosePanel(-0.88, 0.88, 0.648 + k * 0.056, 0.672 + k * 0.056, 0.028), TRUCK.steel, false), STEEL))));
  add(finish(part(nosePanel(-2.62, 2.62, 0.34, 0.49), TRUCK.black, false), PAINT));
  add(finish(part(nosePanel(-0.72, 0.72, 0.34, 0.41, 0.03), TRUCK.silver, false), STEEL));
  for (const s of [-1, 1]) add(finish(rbox(TRUCK.trim, 0.1, 0.12, 0.2, s * 0.34, 0.4, 2.11, 0.03), 0));

  // The light bar: slim, dark when it's off. The little lamps on its nose go with it.
  add(finish(rbox(TRUCK.black, 1.24, 0.045, 0.2, bar[0], bar[1] - 0.045, bar[2], 0.02), 0));
  for (const s of [-1, 1]) {
    add(finish(rbox(s > 0 ? "#8a1a2c" : "#1c3a86", 0.54, 0.075, 0.18, s * 0.335, bar[1] + 0.01, bar[2], 0.035), GLOSSY));
    add(finish(rbox(TRUCK.black, 0.05, 0.1, 0.14, s * 0.52, bar[1] - 0.08, bar[2], 0.02), 0));
  }
  add(finish(rbox("#dfe7f2", 0.13, 0.07, 0.17, 0, bar[1] + 0.01, bar[2], 0.03), GLOSSY));
  for (const [name, s] of [["red", 1], ["blue", -1]] as const) {
    const at = [s * 0.335, bar[1] + 0.01, bar[2]] as const;
    const g = joint(name, body, at);
    const [bulb, halo] = beaconMats(BEACONS[name]);
    const lamps = [[0.5, 0.84], [0.5, 0.645], [0.2, 0.84]] as const;
    for (const [x, y] of lamps) add(fine(finish(rbox(s > 0 ? "#8a1a2c" : "#1c3a86", 0.11, 0.035, 0.03, s * x, y, 2.085, 0.01), GLOSSY)));
    const lens = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.555, 0.088, 0.195), ...lamps.map(([x, y]) => new THREE.BoxGeometry(0.12, 0.045, 0.035).translate(s * x - at[0], y - at[1], 2.087 - at[2]))])!, bulb);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8).scale(1.1, 0.62, 0.8), halo);
    lens.userData.keep = glow.userData.keep = true;
    glow.renderOrder = 4;
    g.add(lens, glow);
  }

  // The guns, one in each side: modeled out, where they fire from.
  for (const s of [1, -1]) {
    joint(
      s > 0 ? "gunL" : "gunR", body, [s * gun[0], gun[1], gun[2]],
      finish(rbox(TRUCK.black, 0.16, 0.18, 0.6, 0, 0, 0, 0.045), PAINT),
      finish(rbox(team, 0.17, 0.045, 0.36, 0, 0.09, -0.06, 0.02), PAINT),
      finish(rbox(DARK_STEEL, 0.28, 0.1, 0.22, -s * 0.17, -0.02, -0.1, 0.03), STEEL),
      finish(cyl(METAL, 0.05, 0.62, 0, 0.01, 0.58, Math.PI / 2), STEEL),
      finish(cyl(DARK_STEEL, 0.075, 0.2, 0, 0.01, 0.46, Math.PI / 2, 0, 0, false), STEEL),
      finish(cyl(TRUCK.under, 0.072, 0.14, 0, 0.01, 0.88, Math.PI / 2), STEEL),
      fine(cyl("#0e1019", 0.045, 0.02, 0, 0.01, 0.955, Math.PI / 2, 0, 0, false)),
    );
  }

  // The grapple is its push bar: two tall black uprights with a hook on the end of each and tubes across between them.
  // Modeled lowered, reaching out ahead just over the ground; folded up, its back is to the nose.
  const grab = joint("grab", body, [hinge[0], hinge[1], hinge[2]]);
  grab.add(finish(cyl(TRUCK.trim, 0.05, 0.84, 0, 0, 0, 0, 0, Math.PI / 2), STEEL));
  for (const s of [-1, 1]) {
    grab.add(
      finish(rbox(TRUCK.black, 0.085, 0.12, reach + 0.1, s * 0.37, 0, reach / 2, 0.04), KNOCKED),
      finish(limb(TRUCK.black, 0.045, [s * 0.37, 0.02, reach], [s * 0.34, 0.13, reach + 0.03]), KNOCKED),
      fine(finish(rbox(team, 0.06, 0.02, 0.2, s * 0.37, -0.058, reach - 0.1, 0.008), PAINT)),
    );
  }
  for (const [z, r] of [[0.13, 0.032], [reach * 0.52, 0.032], [reach - 0.02, 0.038]]) grab.add(finish(cyl(TRUCK.black, r, 0.72, 0, 0, z, 0, 0, Math.PI / 2), KNOCKED));
  grab.rotation.x = -fold;

  // The python. Its back half lies round the hatch in a coil, dark blotches edged in cream along it.
  const coil = 0.37;
  const around = 9;
  const spot = (a: number, lift = 0): P3 => [Math.sin(a) * coil, neck[1] + 0.13 + lift, neck[2] + Math.cos(a) * coil];
  add(finish(cyl(TRUCK.under, 0.3, 0.05, neck[0], neck[1] + 0.02, neck[2], 0, 0, 0, false), 0));
  for (let k = 0; k < around; k++) {
    const [a, b] = [(k / around) * Math.PI * 2, ((k + 1) / around) * Math.PI * 2];
    add(limb(SNAKE.coat, 0.15, spot(a), spot(b)));
  }
  for (let k = 0; k < 6; k++) {
    const a = ((k + 0.35) / 6) * Math.PI * 2;
    const [x, y, z] = spot(a);
    const out: P3 = [x + Math.sin(a) * 0.055, y + 0.075, z + Math.cos(a) * 0.055];
    add(turned(flat(SNAKE.edge, 0.3, 0.2, 0.25, ...out), 0, a, 0), turned(flat(SNAKE.blotch, 0.22, 0.215, 0.27, ...out), 0, a, 0));
  }
  // The tip of its tail, over the back of the roof and up.
  joint(
    "tail", body, [tail[0], tail[1], tail[2]],
    limb(SNAKE.coat, 0.125, [0, 0, 0.1], [0.06, 0.03, -0.28]),
    limb(SNAKE.coat, 0.09, [0.06, 0.03, -0.28], [0.02, 0.1, -0.56]),
    limb(SNAKE.coat, 0.06, [0.02, 0.1, -0.56], [-0.04, 0.3, -0.72]),
    limb(SNAKE.blotch, 0.035, [-0.04, 0.3, -0.72], [-0.06, 0.45, -0.74]),
    flat(SNAKE.blotch, 0.15, 0.13, 0.17, 0.05, 0.09, -0.2),
    flat(SNAKE.blotch, 0.12, 0.1, 0.14, 0.02, 0.15, -0.5),
  );
  // Its neck, up out of the coil, cream down the front.
  joint(
    "neck", body, [neck[0], neck[1], neck[2]],
    limb(SNAKE.coat, 0.2, [0, 0, 0], [low[0], low[1], low[2]]),
    limb(SNAKE.belly, 0.135, [0, 0.02, 0.09], [low[0], low[1], low[2] + 0.085], false),
    flat(SNAKE.edge, 0.27, 0.25, 0.14, 0, 0.17, -0.2),
    flat(SNAKE.blotch, 0.2, 0.19, 0.16, 0, 0.17, -0.2),
  );
  joint(
    "crane", joints.neck, [low[0], low[1], low[2]],
    limb(SNAKE.coat, 0.185, [0, 0, 0], [high[0], high[1], high[2]]),
    limb(SNAKE.belly, 0.125, [0, -0.01, 0.085], [high[0], high[1] - 0.1, high[2] + 0.07], false),
    flat(SNAKE.edge, 0.26, 0.25, 0.16, 0, 0.14, -0.09),
    flat(SNAKE.blotch, 0.19, 0.19, 0.18, 0, 0.14, -0.09),
  );

  // Its head, broad and flat with a wide friendly mouth, a dark stripe back from each eye.
  head.rotation.order = "YXZ";
  head.position.set(neck[0] + low[0] + high[0], neck[1] + low[1] + high[1], neck[2] + low[2] + high[2]);
  head.add(ball(SNAKE.coat, 0.84, 0.56, 0.82, 0, 0.08, 0.02));
  head.add(ball(SNAKE.coat, 0.6, 0.32, 0.64, 0, 0.0, 0.36));
  head.add(ball(SNAKE.belly, 0.64, 0.24, 0.78, 0, -0.13, 0.22));
  for (const s of [-1, 1]) {
    head.add(ball(SNAKE.coat, 0.36, 0.36, 0.46, s * 0.27, 0.04, -0.02));
    head.add(turned(flat(SNAKE.blotch, 0.1, 0.13, 0.5, s * 0.41, 0.09, -0.02), 0, -s * 0.1, 0));
    head.add(flat("#7a4a2a", 0.05, 0.04, 0.05, s * 0.09, 0.07, 0.66));
  }
  eyes(head, 0.235, 0.16, 0.33, 0.135, SNAKE.iris, 0.16);
  blush(head, 0.3, -0.01, 0.42);
  // A forked tongue, for flicking.
  joint(
    "tongue", head, [0, -0.07, 0.6],
    finish(limb(SNAKE.tongue, 0.024, [0, 0, -0.06], [0, 0, 0.2], false), 0),
    ...[-1, 1].map((s) => finish(limb(SNAKE.tongue, 0.017, [0, 0, 0.2], [s * 0.055, 0.03, 0.31], false), 0)),
  );
  // The little cap: a band in its team's color, a crown that stands up in front, a shiny peak, and a gold star.
  const hat = joint("hat", head, [0, 0.34, -0.05]);
  const hard = <T extends THREE.Mesh>(m: T, soft = 0): T => finish(m, soft);
  hat.add(
    hard(cyl(team, 0.285, 0.13, 0, 0.03, 0, 0, 0, 0)),
    hard(turned(ball(CAP.cloth, 0.86, 0.24, 0.8, 0, 0.155, 0.01), -0.16), 0.3),
    hard(turned(ball(CAP.cloth, 0.6, 0.18, 0.3, 0, 0.23, 0.17), -0.3), 0.3),
    hard(turned(ball(CAP.dark, 0.58, 0.06, 0.42, 0, -0.005, 0.26), 0.3), GLOSSY),
    fine(hard(cyl(TRUCK.gold, 0.292, 0.03, 0, 0.1, 0, 0, 0, 0, false), STEEL)),
    put(turned(hard(part(starGeo(0.12, 0.05), TRUCK.gold), STEEL), -0.3), 0, 0.17, 0.385),
  );
  hat.rotation.set(-0.04, 0, -0.09);
  hat.scale.setScalar(0.9);
  return joints;
}

/** How many links a strip of spikes folds into. */
export const STRIP_LINKS = 7;

/** One link of a strip of spikes, `wide` meters along x: a dark mat, steel points on it and its team's color at the edges. */
export function stripGeo(wide: number, deep: number): { mat: THREE.BufferGeometry; spikes: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const spikes: THREE.BufferGeometry[] = [];
  const trim = [-1, 1].map((z) => new THREE.BoxGeometry(wide * 0.46, 0.075, 0.12).translate(z * wide * 0.2, 0.052, z * deep * 0.42));
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) spikes.push(new THREE.ConeGeometry(0.06, 0.3, 5).translate(((i - 1) * wide) / 3.1, 0.22, (j - 0.5) * deep * 0.42 + (i % 2) * 0.06));
  return { mat: new THREE.BoxGeometry(wide * 0.94, 0.07, deep * 0.9).translate(0, 0.05, 0), spikes: mergeGeometries(spikes)!, trim: mergeGeometries(trim)! };
}

/** The end of a grapple's strap when it has somebody: a loop round their wheel, `r` across, in the y-z plane. */
export function loopGeo(r: number): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, 0.055, 6, 18).rotateY(Math.PI / 2);
}
