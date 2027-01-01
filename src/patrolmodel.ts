/**
 * The Patrol Python's patrol truck, and the python in it: a big black and white truck of no real make, with a bar of red
 * and blue lights across its roof, a gun that slides out of each side, and a grapple frame folded up against its front
 * bumper. The python has the back half coiled round the hatch in the roof and the front half up out of it, in a little
 * peaked police cap with a star on it. Built out of critters.ts's toy box; patrolpose.ts moves its joints.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DARK_STEEL, GLOSSY, METAL, RUBBER, TIRE, ball, block, blush, cyl, eyes, fender, fine, finish, flat, grille, lamp, limb, lit, part, rbox, rod, wheel } from "./critters";
import { LAMP, type P3, PAINT, STEEL, type Slice, hull, loft, sliceAt } from "./ride";
import { bent, cord } from "./skinshape";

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
  gun: [1.2, 0.98, 0.3],
  stow: 0.5,
  /** The grapple frame's hinge on the bumper, how far out it reaches, and how far up it's folded (radians) when it's away. */
  hinge: [0, 0.37, 2.03],
  reach: 0.68,
  fold: 1.5,
  tail: [0.3, 1.66, -1.08],
  /** The light bar's middle. */
  bar: [0, 1.66, 0.02],
  wheel: [0.9, 0.39, 1.28, -1.32],
} as const;

const TRUCK = { black: "#1d2233", white: "#f1f4fa", under: "#2c3140", glass: "#22324d", steel: "#565d70", hazard: "#ffc12e", strap: "#ff8a1f", gold: "#ffc83d" } as const;
const SNAKE = { coat: "#cf8f3e", blotch: "#5e3420", edge: "#f7dc9c", belly: "#fbeecb", iris: "#4fae3b", tongue: "#e8304a" } as const;
const CAP = { cloth: "#25346b", dark: "#151a2b" } as const;

/** The body, nose to tail, up to the bottom of its windows. */
const TUB: readonly Slice[] = [
  { z: 1.95, belly: 0.56, wide: 0.72, deck: 0.6, low: 0.44, line: 0.7, top: 0.86, crown: 0.02 },
  { z: 1.83, belly: 0.72, wide: 0.85, deck: 0.71, low: 0.38, line: 0.74, top: 0.98, crown: 0.03 },
  { z: 1.2, belly: 0.76, wide: 0.9, deck: 0.76, low: 0.36, line: 0.78, top: 1.04, crown: 0.045 },
  { z: 0.68, belly: 0.76, wide: 0.92, deck: 0.8, low: 0.36, line: 0.8, top: 1.07, crown: 0.03 },
  { z: -1.7, belly: 0.76, wide: 0.92, deck: 0.82, low: 0.36, line: 0.8, top: 1.08, crown: 0.01 },
  { z: -1.98, belly: 0.72, wide: 0.88, deck: 0.79, low: 0.42, line: 0.8, top: 1.06, crown: 0.01 },
  { z: -2.06, belly: 0.64, wide: 0.81, deck: 0.73, low: 0.48, line: 0.8, top: 1.02, crown: 0.01 },
];
/** The cabin over it. */
const CAB: readonly Slice[] = [
  { z: 0.68, belly: 0.66, wide: 0.79, deck: 0.75, low: 0.94, line: 1.03, top: 1.08, crown: 0 },
  { z: 0.2, belly: 0.66, wide: 0.82, deck: 0.66, low: 0.94, line: 1.05, top: 1.51, crown: 0.02 },
  { z: 0.06, belly: 0.66, wide: 0.82, deck: 0.67, low: 0.94, line: 1.05, top: 1.56, crown: 0.03 },
  { z: -1.78, belly: 0.66, wide: 0.82, deck: 0.68, low: 0.94, line: 1.05, top: 1.57, crown: 0.03 },
  { z: -1.89, belly: 0.66, wide: 0.81, deck: 0.66, low: 0.94, line: 1.05, top: 1.52, crown: 0.02 },
  { z: -2.02, belly: 0.64, wide: 0.79, deck: 0.72, low: 0.94, line: 1.03, top: 1.1, crown: 0 },
];

/** Across the side of `s`, from its foot (0) up to its shoulder line (1) and in to the edge of its top (2). */
function sideOf(s: Slice, v: number): [number, number] {
  if (v <= 0.5) return [s.belly + (s.wide * 0.955 - s.belly) * v * 2, s.low + (s.line - s.low) * v];
  if (v <= 1) return [s.wide * (0.955 + 0.045 * (v - 0.5) * 2), s.low + (s.line - s.low) * v];
  return [s.wide + (s.deck - s.wide) * (v - 1), s.line + (s.top - s.line) * (v - 1)];
}

/** A panel standing `lift` out of the side (`s` 1 or -1) of a hull, from `z0` back to `z1` and from `v0` up to `v1` across it, its top raked in by `rake` meters at each end. */
function sidePanel(slices: readonly Slice[], s: number, z0: number, z1: number, v0: number, v1: number, lift = 0.014, rake: readonly [number, number] = [0, 0]): THREE.BufferGeometry {
  const ups = [v0, ...(v0 < 0.5 && v1 > 0.5 ? [0.5] : []), ...(v0 < 1 && v1 > 1 ? [1] : []), v1];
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

  // The truck: black bodywork and cabin, white doors and roof, and its team's color in a stripe down each side.
  add(finish(part(hull(TUB), TRUCK.black), PAINT), finish(part(hull(CAB), TRUCK.black), PAINT));
  add(finish(rbox(TRUCK.under, 1.36, 0.2, 3.5, 0, 0.36, -0.05, 0.06), 0));
  add(finish(part(loft([[0.04, 1.585], [-0.4, 1.602], [-1.4, 1.606], [-1.77, 1.598]].map(([z, y]) => [[-0.6, y - 0.04, z], [-0.58, y, z], [0.58, y, z], [0.6, y - 0.04, z]] as P3[]), 0.4), TRUCK.white), PAINT));
  for (const s of [-1, 1]) {
    add(finish(part(sidePanel(TUB, s, 0.72, -0.84, 0.08, 1.92), TRUCK.white, false), PAINT));
    add(finish(part(sidePanel(TUB, s, 1.7, -1.94, 1.06, 1.5, 0.026), team, false), PAINT));
    // The windows, raked at the front, and the seam between the doors.
    add(finish(part(sidePanel(CAB, s, 0.46, -0.1, 1.14, 1.84, 0.012, [0.28, 0]), TRUCK.glass, false), GLOSSY));
    add(finish(part(sidePanel(CAB, s, -0.18, -0.84, 1.14, 1.84, 0.012), TRUCK.glass, false), GLOSSY));
    add(finish(part(sidePanel(CAB, s, -0.92, -1.76, 1.14, 1.84, 0.012, [0, 0.08]), TRUCK.glass, false), GLOSSY));
    add(fine(finish(part(sidePanel(TUB, s, -0.11, -0.14, 0.14, 1.98, 0.02), TRUCK.under, false), 0)));
    for (const z of [0.0, -0.72]) add(fine(finish(rbox(METAL, 0.05, 0.035, 0.15, s * 0.9, 0.99, z, 0.015), STEEL)));
    // What it is, on its doors.
    add(lit(fine(put(turned(finish(part(policeGeo(0.2), CAP.cloth, false), PAINT), 0, (s * Math.PI) / 2, 0), s * 0.925, 0.64, -0.2))));
    add(fine(put(turned(finish(part(starGeo(0.13, 0.03), TRUCK.gold, false), STEEL), 0, (s * Math.PI) / 2, 0), s * 0.915, 0.65, 0.5)));
    // Running boards, mirrors and a dark arch behind each wheel.
    add(finish(rbox(TRUCK.steel, 0.2, 0.07, 1.56, s * 0.95, 0.31, -0.02, 0.03), STEEL));
    add(finish(rbox(TRUCK.black, 0.17, 0.14, 0.08, s * 0.95, 1.18, 0.5, 0.035), PAINT));
    for (const z of [wf, wb]) {
      add(finish(cyl("#0e1019", wr + 0.09, 0.06, s * 0.89, wr + 0.02, z, 0, 0, Math.PI / 2, false), 0));
      add(...fender(TRUCK.black, s * wx, wr, z, wr + 0.07, 0.86, 0.3, 0.5, 2.64));
      wheelAt(wheel(s * wx, wr, z, wr, 0.34, METAL));
    }
    add(...lamp("#fff6d8", 0.12, s * 0.56, 0.75, 1.92), ...lamp("#ff3b3b", 0.075, s * 0.68, 0.9, -2.05, true));
  }
  add(finish(part(screen([0.68, 1.105, 0.665], [0.6, 1.48, 0.235], 0.02), TRUCK.glass, false), GLOSSY));
  add(finish(part(screen([0.64, 1.14, -2.015], [0.59, 1.49, -1.9], 0.02), TRUCK.glass, false), GLOSSY));
  // The tailgate: its name again, in white, and a step under it.
  add(finish(part(loft([[-0.58, 0.62], [-0.58, 0.97], [0.58, 0.97], [0.58, 0.62]].map(([x, y]) => [[x, y, -2.04], [x, y, -2.085]] as P3[]).map((r) => [...r, [r[1][0] * 0.98, r[1][1], r[1][2]] as P3]), 0.3), TRUCK.black, false), PAINT));
  add(lit(fine(put(turned(finish(part(policeGeo(0.18), TRUCK.white, false), PAINT), 0, Math.PI, 0), 0, 0.73, -2.08))));
  add(finish(rbox(TRUCK.steel, 1.4, 0.15, 0.2, 0, 0.42, -2.06, 0.05), STEEL));
  add(block(team, 1.0, 0.055, 0.03, 0, 0.92, -2.075));

  // The nose: a grille between its lamps, and a push bar on a heavy steel bumper.
  add(...grille(0.34, 0.1, 0.72, 1.96, 1, 9));
  add(finish(rbox(TRUCK.steel, 1.6, 0.2, 0.24, 0, 0.42, 1.95, 0.07), STEEL));
  add(finish(part(cord(bent([[-0.38, 0.44, 2.02], [-0.38, 1.0, 2.05], [0.38, 1.0, 2.05], [0.38, 0.44, 2.02]], [0, 0, 1], 0.08), 0.045, 8), DARK_STEEL), STEEL));
  // The team's stripe up the hood.
  add(finish(part(loft([[1.78, 1.02], [1.2, 1.095], [0.7, 1.115]].map(([z, y]) => [[-0.2, y - 0.03, z], [-0.2, y, z], [0.2, y, z], [0.2, y - 0.03, z]] as P3[]), 0.4), team, false), PAINT));
  // A whip of an aerial.
  add(fine(finish(rod(DARK_STEEL, 0.012, [-0.5, 1.58, -1.55], [-0.56, 2.25, -1.78]), STEEL)));

  // The light bar, dark when it's off.
  add(finish(rbox(TRUCK.under, 1.16, 0.06, 0.26, bar[0], bar[1] - 0.06, bar[2], 0.03), 0));
  for (const s of [-1, 1]) add(finish(rbox(s > 0 ? "#8a1a2c" : "#1c3a86", 0.5, 0.11, 0.2, s * 0.3, bar[1] + 0.02, bar[2], 0.045), GLOSSY));
  add(finish(rbox("#dfe7f2", 0.1, 0.12, 0.21, 0, bar[1] + 0.02, bar[2], 0.04), GLOSSY));
  for (const [name, s] of [["red", 1], ["blue", -1]] as const) {
    const g = joint(name, body, [s * 0.3, bar[1] + 0.02, bar[2]]);
    const [bulb, halo] = beaconMats(BEACONS[name]);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.515, 0.125, 0.215), bulb);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8).scale(1.1, 0.62, 0.8), halo);
    lens.userData.keep = glow.userData.keep = true;
    glow.renderOrder = 4;
    g.add(lens, glow);
  }

  // The guns, one in each side: modeled out, where they fire from.
  for (const s of [1, -1]) {
    joint(
      s > 0 ? "gunL" : "gunR", body, [s * gun[0], gun[1], gun[2]],
      finish(rbox(TRUCK.steel, 0.17, 0.2, 0.6, 0, 0, 0, 0.05), PAINT),
      finish(rbox(team, 0.18, 0.05, 0.36, 0, 0.1, -0.06, 0.02), PAINT),
      finish(rbox(DARK_STEEL, 0.34, 0.1, 0.22, -s * 0.2, -0.02, -0.1, 0.03), STEEL),
      finish(cyl(METAL, 0.05, 0.62, 0, 0.01, 0.58, Math.PI / 2), STEEL),
      finish(cyl(DARK_STEEL, 0.075, 0.2, 0, 0.01, 0.46, Math.PI / 2, 0, 0, false), STEEL),
      finish(cyl(TRUCK.under, 0.072, 0.14, 0, 0.01, 0.88, Math.PI / 2), STEEL),
      fine(cyl("#0e1019", 0.045, 0.02, 0, 0.01, 0.955, Math.PI / 2, 0, 0, false)),
    );
  }

  // The grapple: a frame on a hinge, two arms with a hooked yellow tip each, and a strap strung between them. Modeled
  // lowered, reaching out ahead just over the ground.
  const grab = joint("grab", body, [hinge[0], hinge[1], hinge[2]]);
  grab.add(finish(cyl(DARK_STEEL, 0.06, 0.96, 0, 0, 0, 0, 0, Math.PI / 2), STEEL));
  for (const s of [-1, 1]) {
    grab.add(
      finish(limb(TRUCK.steel, 0.05, [s * 0.34, 0, 0.02], [s * 0.5, -0.02, reach - 0.14]), STEEL),
      finish(rbox(TRUCK.hazard, 0.11, 0.11, 0.24, s * 0.52, -0.02, reach - 0.06, 0.035), PAINT),
      finish(limb(TRUCK.hazard, 0.045, [s * 0.52, 0, reach + 0.04], [s * 0.4, 0.14, reach + 0.1]), PAINT),
    );
  }
  for (const y of [-0.045, 0.045]) grab.add(finish(rbox(TRUCK.strap, 1.0, 0.045, 0.05, 0, y, reach - 0.02, 0.015), 0));
  grab.add(finish(cyl(TRUCK.strap, 0.1, 0.2, 0, 0.02, 0.12, 0, 0, Math.PI / 2), RUBBER));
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
