/**
 * The Tank Turtle's tank: a low wedge of a hull between two rolling tracks (see trackshape.ts), armored skirts hung over
 * them, and a turret that's a turtle's shell, scute by scute, round the hatch its driver looks out of. A long sniper
 * barrel comes out from under the front of the shell and a little close-in gun stands on a post at the corner. It carries
 * what a tank does: spare links across its nose, a bedroll, a tow rope, headlights behind guards.
 *
 * Built of ride.ts's materials, and baked with the rest of the animal.
 */
import * as THREE from "three";
import { DARK_STEEL, KNIT, METAL, TIRE, ball, block, cyl, farOnly, fine, finish, grille, lamp, lit, part, rod, tailpipe, turnedPart } from "./critters";
import { LAMP, type P3, PAINT, RUBBER, STEEL, type Slice, hull, loft } from "./ride";
import { type Place, type Quad, type Spot, bent, cord, curve, knit, marks, pad, seam, span } from "./skinshape";
import { beltRound, trackLoop, trackShapes, trackWheels } from "./trackshape";
import { Mesher, type Rung, turn } from "./wheelshape";

/** Where things are on it (m): +x its left, +z ahead. */
export const TANK = {
  /** The middle of each track, and how wide it is. */
  track: 0.8,
  wide: 0.42,
  /** Where the sniper barrel tilts about, and how far ahead of that it ends. */
  gun: [0, 1.1, 0.62],
  reach: 1.84,
  /** Where the close-in gun turns about: the top of its post (sim.ts closeGunMount is the same spot). */
  closeGun: [0.5, 1.14, 0.85],
  /** Where the anti-air pod comes up, through the back of the shell. */
  pod: [0, 1.0, -0.7],
} as const;

const COLOR = {
  hull: "#4f7d3a", dark: "#33512a", shell: "#a9bb4c", edge: "#8a9c3a", groove: "#2b3a20", gun: "#4a5148", steel: "#6d7480", cream: "#f3ead0", roll: "#c8a676", strap: "#5b4630",
} as const;

/** The belt: up front an idler, at the back the wheel that drives it, and four road wheels between. */
const BELT = beltRound([[1.1, 0.42, 9], [-1.12, 0.42, 10], [-0.66, 0.262, 7], [0.66, 0.262, 7]], 36, [[-0.22, 0.262, 7], [0.22, 0.262, 7]]);
const DRIVE = 1;

const near = (geo: THREE.BufferGeometry, color: string, soft: number) => fine(finish(part(geo, color, false), soft));
const painted = (geo: THREE.BufferGeometry, color: string, ink = true) => finish(part(geo, color, ink), PAINT);

/** One side's track, in three poses: as it stands, half a link on and a whole one (see `rolling`). */
export function tankTrack(side: number): { track: THREE.Group; poses: THREE.Group[]; pitch: number } {
  const [track, ...poses] = [0, 0.5, 1].map((phase) => {
    const g = new THREE.Group();
    const s = trackShapes(BELT, TANK.wide, side, DRIVE, phase);
    const links = lit(near(s.links, COLOR.steel, STEEL));
    links.userData.ink = true;
    links.userData.outline = trackLoop(BELT, TANK.wide, 36);
    g.add(links, ...[near(s.band, "#1d2028", RUBBER), near(s.pads, TIRE, RUBBER), near(s.teeth, "#9aa1ae", STEEL), near(s.holes, "#14171d", RUBBER)].map(lit));
    if (!phase) g.add(farOnly(lit(finish(part(trackLoop(BELT, TANK.wide, 16), TIRE, false), RUBBER))));
    g.position.x = side * TANK.track;
    g.userData.side = side;
    return g;
  });
  return { track, poses, pitch: BELT.pitch };
}

/** The hull, front to back: a wedge of a nose, and a tail that tucks under. */
const HULL: readonly Slice[] = [
  { z: 1.46, belly: 0.4, wide: 0.47, deck: 0.42, low: 0.45, line: 0.51, top: 0.56, crown: 0 },
  { z: 0.92, belly: 0.5, wide: 0.56, deck: 0.5, low: 0.22, line: 0.6, top: 0.93, crown: 0.01 },
  { z: -1.2, belly: 0.5, wide: 0.56, deck: 0.5, low: 0.22, line: 0.6, top: 0.95, crown: 0.01 },
  { z: -1.5, belly: 0.44, wide: 0.54, deck: 0.46, low: 0.42, line: 0.62, top: 0.86, crown: 0 },
];
/** A place on its sloped front plate: `x` across, `t` from its foot (0) to its top (1), `lift` off it. */
const glacis = (x: number, t: number, lift = 0): Spot => {
  const n = new THREE.Vector3(0, 0.54, 0.37).normalize();
  return { p: new THREE.Vector3(x, 0.56 + 0.37 * t, 1.46 - 0.54 * t).addScaledVector(n, lift), n };
};

/** The guard over a track and the skirt hung from it, front to back: how high it is and how low the skirt reaches. */
const SKIRT: ReadonlyArray<readonly [z: number, top: number, low: number]> = [
  [1.5, 0.61, 0.53], [1.41, 0.745, 0.6], [1.25, 0.84, 0.6], [1.12, 0.87, 0.535], [0.88, 0.87, 0.455], [-0.88, 0.87, 0.455], [-1.16, 0.87, 0.55], [-1.42, 0.84, 0.62], [-1.5, 0.8, 0.65],
];
/** A place on a skirt's outside. */
const onSkirt = (side: number, z: number, y: number, lift = 0): Spot => {
  const k = THREE.MathUtils.clamp((0.82 - y) / 0.365, 0, 1);
  return { p: new THREE.Vector3(side * (1.055 + 0.01 * k + lift), y, z), n: new THREE.Vector3(side, 0.03, 0).normalize() };
};

/** The shell: how far it reaches, how high it stands and how square it is (2 is round). */
const SHELL = { y: 0.99, z: -0.15, wide: 0.72, long: 0.82, high: 0.42, square: 2.3 };
/** A place on the shell, looked down on: its rim is a circle a unit across from the middle of its top; `u` toward its left, `v` ahead. */
const dome: Place = (u, v) => {
  const e = 2 / SHELL.square;
  const at = (a: number, b: number) => {
    const r = Math.min(1, Math.hypot(a, b));
    const k = r < 1e-6 ? 0 : Math.sin((r * Math.PI) / 2) ** e / r;
    return new THREE.Vector3(a * k * SHELL.wide, SHELL.y + Math.max(0, Math.cos((r * Math.PI) / 2)) ** e * SHELL.high, SHELL.z + b * k * SHELL.long);
  };
  const d = 0.01;
  // (Just inside its rim, where the way down is straight.)
  const r = Math.hypot(u, v);
  const k = r > 0.98 ? 0.98 / r : 1;
  const [a, b] = [u * k, v * k];
  const n = at(a, b + d).sub(at(a, b - d)).cross(at(a + d, b).sub(at(a - d, b))).normalize();
  return { p: at(u, v), n };
};
type Flat = readonly [number, number];
/** Its scutes: along the spine, one ahead of the hatch and two behind; and four down each side. */
const SPINE: ReadonlyArray<readonly Flat[]> = [
  [[-0.2, 0.8], [0.2, 0.8], [0.27, 0.6], [0.2, 0.43], [-0.2, 0.43], [-0.27, 0.6]],
  [[-0.21, -0.17], [0.21, -0.17], [0.29, -0.33], [0.2, -0.49], [-0.2, -0.49], [-0.29, -0.33]],
  [[-0.2, -0.53], [0.2, -0.53], [0.26, -0.68], [0.17, -0.8], [-0.17, -0.8], [-0.26, -0.68]],
];
const FLANK: ReadonlyArray<readonly Flat[]> = [
  [[0.245, 0.785], [0.47, 0.672], [0.646, 0.505], [0.39, 0.33], [0.25, 0.43], [0.315, 0.6]],
  [[0.672, 0.47], [0.775, 0.27], [0.819, 0.03], [0.345, 0.02], [0.335, 0.15], [0.41, 0.295]],
  [[0.819, -0.025], [0.775, -0.27], [0.672, -0.47], [0.345, -0.33], [0.26, -0.165], [0.34, -0.03]],
  [[0.646, -0.505], [0.47, -0.672], [0.245, -0.785], [0.31, -0.675], [0.245, -0.505], [0.335, -0.375]],
];
/** The flared rim round its foot: `a` round it from the front, `t` from where it leaves the shell (0) out to its edge (1). */
const brim = (a: number, t: number): Spot => {
  const at = (b: number, u: number) => {
    const k = 0.955 + 0.135 * u;
    return new THREE.Vector3(Math.sin(b) * SHELL.wide * k, SHELL.y + 0.11 * (1 - u) ** 1.6 - 0.012, SHELL.z + Math.cos(b) * SHELL.long * k);
  };
  const [lo, hi] = [Math.max(0, t - 0.05), Math.min(1, t + 0.05)];
  const n = at(a + 0.02, t).sub(at(a - 0.02, t)).cross(at(a, hi).sub(at(a, lo)));
  return { p: at(a, t), n: n.y < 0 ? n.negate().normalize() : n.normalize() };
};

/**
 * A plate standing `high` off a surface: `outline` is its shape on that, and its sides slope in by `slope` of its size.
 * `puff` rounds its top over. Its sides come separately, to be painted a shade of their own.
 */
function plateOn(place: Place, outlineAt: readonly Flat[], high: number, slope: number, cuts = 1, puff = 0): { top: THREE.BufferGeometry; sides: THREE.BufferGeometry } {
  const round = outlineAt.flatMap((a, i) => {
    const b = outlineAt[(i + 1) % outlineAt.length];
    return Array.from({ length: cuts }, (_, k): Flat => [a[0] + ((b[0] - a[0]) * k) / cuts, a[1] + ((b[1] - a[1]) * k) / cuts]);
  });
  const mid: Flat = [0, 1].map((k) => outlineAt.reduce((s, p) => s + p[k], 0) / outlineAt.length) as unknown as Flat;
  const middle = place(...mid);
  const [top, sides] = [new Mesher(), new Mesher()];
  const rows = round.map(([u, v]) => {
    const foot = place(u, v);
    const rim = place(u + (mid[0] - u) * slope, v + (mid[1] - v) * slope);
    const out = foot.p.clone().sub(middle.p);
    out.addScaledVector(foot.n, -out.dot(foot.n)).normalize();
    const lean = foot.n.clone().multiplyScalar(0.55).addScaledVector(out, 0.84);
    const up = rim.p.clone().addScaledVector(rim.n, high);
    return [sides.corner(foot.p, lean, 0.25), sides.corner(up, lean, 1), top.corner(up, rim.n.clone().addScaledVector(out, puff).normalize(), 1)];
  });
  const peak = top.corner(middle.p.clone().addScaledVector(middle.n, high * (1 + puff)), middle.n, 1);
  rows.forEach(([foot, rim, edgeAt], i) => {
    const [foot2, rim2, edge2] = rows[(i + 1) % rows.length];
    sides.tri(foot, rim, foot2);
    sides.tri(rim, rim2, foot2);
    top.tri(edgeAt, edge2, peak);
  });
  return { top: top.build(), sides: sides.build() };
}

/** Six-sided bolt heads, one at each of `spots`. */
function bolts(spots: readonly Spot[], r: number, high: number): THREE.BufferGeometry {
  const m = new Mesher();
  for (const { p, n } of spots) {
    const x = new THREE.Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
    const y = new THREE.Vector3().crossVectors(n, x);
    const ring = (size: number, lift: number) => Array.from({ length: 6 }, (_, k) => p.clone().addScaledVector(x, Math.cos((k * Math.PI) / 3) * size).addScaledVector(y, Math.sin((k * Math.PI) / 3) * size).addScaledVector(n, lift));
    const [foot, top] = [ring(r, 0), ring(r * 0.84, high)];
    for (let k = 0; k < 6; k++) {
      const j = (k + 1) % 6;
      m.face([foot[k], foot[j], top[j], top[k]], [0.4, 0.4, 1, 1], foot[k].clone().add(foot[j]).multiplyScalar(0.5).sub(p));
    }
    m.face([top[0], top[1], top[2], top[3]], [1, 1, 1, 1], n);
    m.face([top[3], top[4], top[5], top[0]], [1, 1, 1, 1], n);
  }
  return m.build();
}

/** A shape turned round the upright through (x, y, z), `r` across from its middle and `h` up and down. */
function upright(rungs: readonly Rung[], r: number, h: number, segments: number, color: string, soft: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new Mesher();
  turn(m, rungs, r, h, segments);
  const mesh = finish(part(m.build(), color, false), soft);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}

/** The tank's badge, a shell seen from above: a six-sided ring, a six-sided plate in it and the lines between. */
const BADGE: readonly Quad[] = (() => {
  const at = (r: number, k: number): Flat => [Math.sin((k * Math.PI) / 3) * r, Math.cos((k * Math.PI) / 3) * r];
  const out: Quad[] = [];
  for (let k = 0; k < 6; k++) {
    out.push([at(1, k), at(1, k + 1), at(0.84, k + 1), at(0.84, k)]);
    const [x, y] = at(1, k);
    const w = 0.07;
    out.push([[x * 0.84 - y * w, y * 0.84 + x * w], [x * 0.84 + y * w, y * 0.84 - x * w], [x * 0.5 + y * w, y * 0.5 - x * w], [x * 0.5 - y * w, y * 0.5 + x * w]]);
  }
  out.push([at(0.5, 0), at(0.5, 1), at(0.5, 2), at(0.5, 3)], [at(0.5, 3), at(0.5, 4), at(0.5, 5), at(0.5, 0)]);
  return out;
})();

/** The tank for `team`: what's fixed goes on `body`; the guns and the pod come back to be aimed. */
export function buildTank(team: string, body: THREE.Group): { gun: THREE.Group; closeGun: THREE.Group; pod: THREE.Group } {
  const add = (...m: THREE.Object3D[]) => body.add(...m);

  add(painted(hull(HULL), COLOR.hull));
  // Across its nose: spare links held down by a bar, two tow rings under them and the badge above.
  const link = (x: number): Place => (u, v) => glacis(x + u * 0.07, 0.2 + v * 0.115);
  const square: readonly Flat[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const plates: THREE.BufferGeometry[] = [];
  for (const x of [-0.34, -0.17, 0, 0.17, 0.34]) {
    const steel = plateOn(link(x), square, 0.032, 0.12);
    add(near(steel.top, COLOR.steel, STEEL), near(steel.sides, COLOR.steel, STEEL));
    for (const s of [-1, 1]) {
      const rubber = plateOn((u, v) => { const at = link(x)(s * 0.46 + u * 0.38, v * 0.62); return { p: at.p.addScaledVector(at.n, 0.032), n: at.n }; }, square, 0.022, 0.2);
      plates.push(rubber.top, rubber.sides);
    }
  }
  for (const g of plates) add(near(g, TIRE, RUBBER));
  add(near(cord([glacis(-0.45, 0.2, 0.045), glacis(0.45, 0.2, 0.045)], 0.016, 6), DARK_STEEL, STEEL));
  add(near(bolts([-0.43, 0.43].map((x) => glacis(x, 0.2, 0.05)), 0.026, 0.02), METAL, STEEL));
  add(near(marks(BADGE, (x, y) => glacis(x * 0.105, 0.68 + y * 0.16, 0.005)), COLOR.cream, PAINT));
  for (const s of [-1, 1]) {
    add(near(cord(bent([[s * 0.24, 0.4, 1.34], [s * 0.24, 0.38, 1.47], [s * 0.36, 0.38, 1.47], [s * 0.36, 0.4, 1.34]], [0, 1, 0], 0.05), 0.022, 6), METAL, STEEL));
  }

  for (const s of [-1, 1]) {
    // The guard over its track, with a skirt of three plates hung from it.
    add(painted(loft(SKIRT.map(([z, top, low]): P3[] => [[0.5, top + 0.01], [0.985, top], [1.055, top - 0.05], [1.065, low], [1.03, low], [1.02, top - 0.085], [0.5, top - 0.085]].map(([x, y]) => [s * x, y, z] as const)), 0.5), COLOR.hull));
    for (const z of [0.6, 0, -0.6]) {
      add(near(seam([onSkirt(s, z, 0.822, 0.006), onSkirt(s, z, 0.64, 0.006), onSkirt(s, z, 0.457, 0.006)]), COLOR.hull, PAINT));
      add(near(seam([0.56, 0.98].map((x) => ({ p: new THREE.Vector3(s * x, 0.879, z), n: new THREE.Vector3(0, 1, 0) }))), COLOR.hull, PAINT));
    }
    add(near(bolts([0.84, 0.68, 0.52, 0.08, -0.08, -0.52, -0.68, -0.84].map((z) => onSkirt(s, z, 0.775)), 0.019, 0.014), METAL, STEEL));
    // Its team's slashes, and the badge.
    const slash = (z0: number, z1: number): Quad => [[z0, 0.465], [z1, 0.465], [z1 + 0.14, 0.735], [z0 + 0.14, 0.735]];
    add(near(marks([slash(0.29, 0.38), slash(0.43, 0.47)], (z, y) => onSkirt(s, z, y, 0.004), 1, 2), team, PAINT));
    add(near(marks([slash(-0.57, -0.3)], (z, y) => onSkirt(s, z, y, 0.004), 1, 2), team, PAINT));
    add(near(marks(BADGE, (x, y) => onSkirt(s, s * -x * 0.105, 0.6 + y * 0.105, 0.005)), COLOR.cream, PAINT));
    // The wheels its track runs round.
    for (const { z, y, rubber, steel } of trackWheels(BELT, TANK.wide, s, DRIVE)) {
      const parts = rubber ? [near(rubber, TIRE, RUBBER), near(steel, COLOR.hull, PAINT)] : [near(steel, COLOR.steel, STEEL)];
      for (const m of parts) m.position.set(s * TANK.track, y, z);
      add(...parts);
    }
    // A headlight on each guard, behind a hoop of steel, and a tail light at the back.
    add(...lamp("#fff1c4", 0.085, s * 0.78, 0.965, 1.1));
    add(upright([[-1, 1.5, 0.5], [-0.4, 1, 0.8], [1, 0.9, 1]], 0.035, 0.04, 8, DARK_STEEL, STEEL, s * 0.78, 0.9, 1.1));
    add(near(cord(bent([[s * 0.63, 0.86, 1.2], [s * 0.63, 1.08, 1.23], [s * 0.93, 1.08, 1.23], [s * 0.93, 0.86, 1.2]], [0, -0.1, 1], 0.06), 0.017, 6), DARK_STEEL, STEEL));
    add(...lamp("#ff3b3b", 0.05, s * 0.8, 0.735, -1.505, true));
  }

  shell(team, add);

  // Under the front of the shell, the housing its barrel tilts in.
  const face = (w: number, h: number, z: number): P3[] => ([[1, 0.45], [0.6, 1], [-0.6, 1], [-1, 0.45], [-1, -0.6], [-0.7, -1], [0.7, -1], [1, -0.6]] as const).map(([a, b]) => [a * w, 1.1 + b * h, z] as const);
  add(painted(loft([face(0.27, 0.16, 0.34), face(0.26, 0.17, 0.6), face(0.21, 0.13, 0.71)], 0.5), COLOR.hull));
  add(near(bolts([-1, 1].flatMap((s) => [[0.05, 0.56], [-0.06, 0.56], [0.05, 0.44]].map(([y, z]): Spot => ({ p: new THREE.Vector3(s * 0.262, 1.1 + y, z), n: new THREE.Vector3(s, 0, 0) }))), 0.02, 0.014), METAL, STEEL));
  const gun = new THREE.Group();
  gun.position.set(...TANK.gun);
  barrel(team, gun);
  body.add(gun);

  gear(add);

  const closeGun = new THREE.Group();
  closeGun.position.set(...TANK.closeGun);
  closeGun.rotation.order = "YXZ";
  const [cx, cy, cz] = TANK.closeGun;
  add(upright([[-1, 1, 0.5], [-0.8, 1, 1], [-0.55, 0.62, 0.8], [0.7, 0.5, 1], [1, 0.62, 1]], 0.15, 0.12, 14, COLOR.dark, PAINT, cx, cy - 0.12, cz));
  sentry(team, closeGun);
  body.add(closeGun);

  const pod = new THREE.Group();
  pod.position.set(...TANK.pod);
  launcher(pod);
  body.add(pod);
  return { gun, closeGun, pod };
}

/** The turret: a shell of raised scutes with a flared rim of plates, on a ring in the team's color, and the hatch in its top. */
function shell(team: string, add: (...m: THREE.Object3D[]) => void): void {
  // What shows between the scutes, and the crowd's whole shell.
  const under = (rings: number, round: number) => {
    const m = new Mesher();
    knit(m, span(0.02, 1, rings).map((r) => Array.from({ length: round }, (_, k) => {
      const { p, n } = dome(Math.sin((k / round) * Math.PI * 2) * r, Math.cos((k / round) * Math.PI * 2) * r);
      return m.corner(p, n, 0.45);
    })), true);
    return m.build();
  };
  const plain = under(4, 12);
  const base = fine(finish(part(under(6, 24), COLOR.groove), 0));
  base.userData.outline = plain;
  add(base, farOnly(painted(plain, COLOR.shell, false)));
  const scutes = [...SPINE, ...FLANK, ...FLANK.map((s) => s.map(([u, v]): Flat => [-u, v]))].map((s) => plateOn(dome, s, 0.034, 0.13, 2, 0.35));
  // The plates of the rim, with a gap at the front for the gun.
  const from = 0.34;
  const step = (Math.PI * 2 - from * 2) / 15;
  for (let k = 0; k < 15; k++) {
    const [a, b] = [from + k * step + 0.018, from + (k + 1) * step - 0.018];
    scutes.push(plateOn((u, v) => brim((a + b) / 2 + (u * (b - a)) / 2, 0.5 + v * 0.5), [[-1, -1], [-0.34, -1], [0.34, -1], [1, -1], [1, 1], [0.34, 1], [-0.34, 1], [-1, 1]], 0.026, 0.12, 1, 0.25));
  }
  for (const s of scutes) add(near(s.top, COLOR.shell, PAINT), near(s.sides, COLOR.edge, PAINT));
  // The ring it turns on.
  const ring = (rungs: ReadonlyArray<readonly [out: number, y: number, open: number]>, round: number) => {
    const m = new Mesher();
    knit(m, rungs.map(([out, y, open], i) => Array.from({ length: round }, (_, k) => {
      const a = (k / round) * Math.PI * 2;
      const [p, q] = [rungs[Math.max(0, i - 1)], rungs[Math.min(rungs.length - 1, i + 1)]];
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      return m.corner(new THREE.Vector3(Math.sin(a) * SHELL.wide * out, y, SHELL.z + Math.cos(a) * SHELL.long * out), new THREE.Vector3(-dy * Math.sin(a), dx * 0.7, -dy * Math.cos(a)).normalize(), open);
    })), true);
    return m.build();
  };
  add(fine(painted(ring([[1.07, 0.985, 0.3], [1.03, 0.975, 0.5], [1.01, 0.93, 1], [0.97, 0.895, 1], [0.8, 0.885, 0.4]], 28), team, false)));
  add(farOnly(painted(ring([[1.08, 0.99, 1], [0.95, 0.89, 1]], 12), team, false)));
  // The hatch: a rolled rim of steel, dark inside.
  add(fine(upright([[-1, 1.02, 0.4], [0.2, 1, 1], [0.8, 0.97, 1], [1, 0.9, 1], [0.9, 0.81, 0.8], [0.2, 0.78, 0.3], [-0.6, 0.76, 0.08], [-0.6, 0, 0.04]], 0.37, 0.055, 22, COLOR.dark, PAINT, 0, 1.4, -0.02)));
  const facing = (k: number): Spot => {
    const a = (k / 8) * Math.PI * 2;
    return { p: new THREE.Vector3(Math.sin(a) * 0.335, 1.455, -0.02 + Math.cos(a) * 0.335), n: new THREE.Vector3(0, 1, 0) };
  };
  add(near(bolts([1, 2, 3, 4, 5, 6, 7].map(facing), 0.017, 0.012), METAL, STEEL));
}

/** The sniper barrel, along +z from where it tilts: a collar, a jacket with the team's band round it, and a long thin barrel with a swell halfway and a brake on its muzzle. */
function barrel(team: string, gun: THREE.Group): void {
  const steel = (rungs: readonly Rung[], r: number, from: number, to: number, segments: number, color = COLOR.gun as string, soft = STEEL) => fine(finish(turnedPart(rungs, r, (to - from) / 2, segments, color, 0, 0.01, (from + to) / 2), soft));
  gun.add(steel([[-1, 0.8, 0.4], [-0.6, 1, 1], [0.5, 1, 1], [1, 0.84, 1]], 0.148, 0.02, 0.17, 18, COLOR.hull, PAINT));
  gun.add(steel([[-1, 1, 0.4], [0.9, 0.9, 1], [1, 0.84, 1], [1, 0.5, 0.5]], 0.104, 0.15, 0.82, 16));
  for (const z of [0.3, 0.46]) gun.add(steel([[-1, 0.9, 0.4], [-0.8, 1, 1], [0.8, 1, 1], [1, 0.9, 0.4]], 0.115, z - 0.02, z + 0.02, 14, "#7d8596"));
  gun.add(steel([[-1, 0.88, 0.4], [-0.9, 1, 1], [0.9, 1, 1], [1, 0.88, 0.4]], 0.108, 0.62, 0.72, 16, team, PAINT));
  gun.add(steel([[-1, 1, 0.6], [1, 0.86, 1]], 0.058, 0.8, 1.56, 12));
  gun.add(steel([[-1, 0.66, 0.5], [-0.75, 1, 1], [0.75, 1, 1], [1, 0.66, 0.6]], 0.085, 1.0, 1.22, 14));
  // The brake: three rings with slots between, and a bore that goes in.
  gun.add(steel([[-1, 0.5, 0.4], [-1, 0.9, 0.8], [-0.9, 1, 1], [0.86, 1, 1], [1, 0.92, 1], [0.97, 0.56, 0.8], [0.8, 0.46, 0.4], [-0.3, 0.44, 0.05], [-0.3, 0, 0.03]], 0.108, 1.52, TANK.reach, 16));
  for (const s of [-1, 1]) {
    for (const z of [1.6, 1.69]) {
      const slot: Place = (u, v) => {
        const a = v * 0.62;
        const n = new THREE.Vector3(s * Math.cos(a), Math.sin(a), 0);
        return { p: n.clone().multiplyScalar(0.1095).add(new THREE.Vector3(0, 0.01, z + u * 0.022)), n };
      };
      gun.add(near(pad(slot, 4, 10, 2, 0.05, 0.4), "#14171d", RUBBER));
    }
  }
  gun.add(farOnly(finish(cyl(COLOR.gun, 0.085, 1.6, 0, 0.01, 0.9, Math.PI / 2, 0, 0), STEEL)), farOnly(finish(cyl(COLOR.gun, 0.115, 0.32, 0, 0.01, 1.68, Math.PI / 2, 0, 0), STEEL)));
}

/** What it carries: a scope, a box, a bedroll, a rope, exhausts and an aerial. */
function gear(add: (...m: THREE.Object3D[]) => void): void {
  // The sniper scope, clamped to the right of the hatch.
  const [x, y, z] = [-0.42, 1.455, 0.26];
  add(finish(turnedPart([[-1, 0, 0.5], [-1, 0.7, 0.9], [-0.96, 0.8, 1], [-0.62, 0.8, 1], [-0.5, 0.56, 0.9], [0.36, 0.56, 0.9], [0.6, 1, 1], [0.97, 1, 1], [1, 0.95, 1], [0.95, 0.84, 0.6], [0.85, 0.82, 0.3]], 0.088, 0.33, 16, COLOR.gun, x, y, z), STEEL));
  add(near(pad((u, v) => ({ p: new THREE.Vector3(x + u * 0.073, y + v * 0.073, z + 0.29 + 0.02 * (1 - u * u - v * v)), n: new THREE.Vector3(u * 0.7, v * 0.7, 1).normalize() }), 2, 14, 2, 1, 0.5), "#1fa9c4", PAINT));
  add(fine(upright([[-1, 1, 0.5], [0.7, 1, 1], [1, 0.85, 1], [1, 0, 1]], 0.032, 0.03, 10, COLOR.gun, STEEL, x, y + 0.07, z - 0.04)));
  for (const d of [-0.13, 0.1]) {
    add(fine(finish(turnedPart([[-1, 0.9, 0.5], [-0.7, 1, 1], [0.7, 1, 1], [1, 0.9, 0.5]], 0.062, 0.022, 12, "#7d8596", x, y, z + d), STEEL)));
    add(finish(rod("#7d8596", 0.022, [x, y - 0.04, z + d], [x + 0.03, y - 0.17, z + d]), STEEL));
  }
  // A stowage box on the left guard behind the shell's shoulder, latched, and a rope coiled along the right.
  const box = (k: number, low: number): P3[] => ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([a, b]) => [0.845 + a * 0.13 * k, low, -1.02 + b * 0.24 * k] as const);
  add(painted(loft([box(1, 0.86), box(1, 0.985), box(0.9, 1.01)], 0.5), COLOR.hull));
  for (const d of [-0.12, 0.12]) add(finish(block(METAL, 0.02, 0.06, 0.035, 0.978, 0.955, -1.02 + d), STEEL));
  add(near(seam([[0.978, 0.945, -0.78], [0.978, 0.945, -1.26]].map(([a, b, c]) => ({ p: new THREE.Vector3(a, b, c), n: new THREE.Vector3(1, 0, 0) })), 0.02), COLOR.hull, PAINT));
  add(finish(part(cord(curve([[-0.93, 0.9, 0.78], [-0.98, 0.895, 0.4], [-0.93, 0.895, 0], [-0.98, 0.895, -0.4], [-0.94, 0.9, -0.85], [-0.84, 0.9, -1.02], [-0.76, 0.9, -0.84]], 22), 0.026, 6), "#b59a6a", false), KNIT));
  for (const c of [0.62, -0.62]) add(finish(block(DARK_STEEL, 0.1, 0.03, 0.05, -0.955, 0.915, c), STEEL));
  // A bedroll strapped across its back, over the engine's grille and two exhausts.
  const roll = finish(part(new THREE.CylinderGeometry(0.115, 0.115, 0.78, 14, 1), COLOR.roll), KNIT);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 1.0, -1.3);
  add(roll);
  for (const s of [-1, 1]) {
    const strap = part(cord(Array.from({ length: 14 }, (_, k) => {
      const a = (k / 14) * Math.PI * 2;
      const n = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
      return { p: n.clone().multiplyScalar(0.116).add(new THREE.Vector3(s * 0.24, 1.0, -1.3)), n };
    }), 0.017, 4, true), COLOR.strap, false);
    add(fine(finish(strap, RUBBER)), tailpipe(s * 0.3, 0.7, -1.44, 0.062, 0.24));
    // The roll's end, wound round.
    add(near(pad((u, v) => ({ p: new THREE.Vector3(s * 0.392, 1.0 + v * 0.075, -1.3 + u * 0.075), n: new THREE.Vector3(s, 0, 0) }), 2, 12, 1, 0.75, 0.5), COLOR.roll, KNIT));
  }
  add(...grille(0.16, 0.06, 0.68, -1.507, -1, 3, true));
  // Its aerial, on a spring, leaning back.
  add(fine(upright([[-1, 1, 0.5], [-0.6, 0.7, 0.8], [0.4, 0.55, 1], [1, 0.3, 1]], 0.045, 0.06, 10, DARK_STEEL, STEEL, -0.62, 0.93, -1.2)));
  add(finish(rod(DARK_STEEL, 0.011, [-0.62, 0.97, -1.2], [-0.68, 2.05, -1.42]), STEEL), fine(finish(ball("#ff5a4a", 0.05, 0.05, 0.05, -0.68, 2.06, -1.422, false), PAINT)));
}

/** The close-in gun, about the top of its post: a short heavy barrel in a jacket behind a little shield, fed from a drum in the team's color. */
function sentry(team: string, gun: THREE.Group): void {
  const Y = 0.15;
  const box = (w: number, h: number, z: number): P3[] => ([[1, 0.6], [0.7, 1], [-0.7, 1], [-1, 0.6], [-1, -1], [1, -1]] as const).map(([a, b]) => [a * w, Y + b * h, z] as const);
  gun.add(fine(upright([[-1, 1, 0.5], [0.4, 1, 1], [1, 0.8, 1]], 0.13, 0.03, 14, DARK_STEEL, STEEL, 0, 0.02, 0)));
  gun.add(painted(loft([box(0.075, 0.075, -0.24), box(0.09, 0.09, -0.2), box(0.09, 0.09, 0.14)], 0.5), COLOR.dark));
  const shield = loft([[0.15, 0], [0.19, 0.02]].map(([z, tuck]): P3[] => ([[0.23, 0.02], [0.16, 0.17], [-0.16, 0.17], [-0.23, 0.02], [-0.2, -0.14], [0.2, -0.14]] as const).map(([a, b]) => [a * (1 - tuck), Y + b * (1 - tuck), z - Math.abs(a) * 0.25] as const)), 0.5);
  gun.add(painted(shield, COLOR.hull));
  const tube = (rungs: readonly Rung[], r: number, from: number, to: number, color: string) => fine(finish(turnedPart(rungs, r, (to - from) / 2, 14, color, 0, Y, (from + to) / 2), STEEL));
  gun.add(tube([[-1, 1.1, 0.4], [-0.8, 1, 1], [0.94, 1, 1], [1, 0.9, 0.8], [1, 0.6, 0.4]], 0.06, 0.16, 0.48, COLOR.gun));
  gun.add(tube([[-1, 0.7, 0.4], [-0.9, 0.95, 1], [-0.1, 1, 1], [0.9, 1, 1], [1, 0.9, 1], [0.95, 0.62, 0.7], [0.1, 0.55, 0.05], [0.1, 0, 0.03]], 0.066, 0.5, 0.71, COLOR.gun));
  gun.add(tube([[-1, 1, 0.5], [1, 1, 0.5]], 0.042, 0.46, 0.54, COLOR.gun));
  gun.add(farOnly(finish(cyl(COLOR.gun, 0.06, 0.55, 0, Y, 0.43, Math.PI / 2, 0, 0, false), STEEL)));
  const drum = finish(turnedPart([[-1, 0, 1], [-1, 0.84, 1], [-0.8, 1, 1], [0.8, 1, 1], [1, 0.84, 1], [1, 0, 1]], 0.105, 0.055, 16, team, 0.145, Y - 0.02, -0.04), PAINT);
  drum.rotation.y = 0;
  const cap = finish(turnedPart([[-1, 0.9, 0.6], [0.4, 1, 1], [1, 0.7, 1], [1, 0, 1]], 0.045, 0.014, 10, "#98a0b0", 0.21, Y - 0.02, -0.04), STEEL);
  cap.rotation.y = 0;
  gun.add(drum, fine(cap));
}

/** The anti-air pod, about the foot of its mast: three tubes, each with a red warhead showing, in a painted box with a radar dish. */
function launcher(pod: THREE.Group): void {
  pod.add(finish(cyl(DARK_STEEL, 0.1, 0.5, 0, 0.25, 0, 0, 0, 0), STEEL));
  const box = (w: number, y: number, d: number): P3[] => ([[1, 0.7], [0.7, 1], [-0.7, 1], [-1, 0.7], [-1, -0.7], [-0.7, -1], [0.7, -1], [1, -0.7]] as const).map(([a, b]) => [a * w, y, b * d] as const);
  pod.add(painted(loft([box(0.2, 0.44, 0.2), box(0.31, 0.5, 0.3), box(0.31, 0.72, 0.3), box(0.28, 0.78, 0.26)], 0.5), COLOR.hull));
  for (const x of [-0.18, 0, 0.18]) {
    const tube = finish(turnedPart([[-1, 0, 0.6], [-1, 0.9, 0.8], [-0.94, 1, 1], [0.94, 1, 1], [1, 0.94, 1], [0.95, 0.82, 0.6], [0.5, 0.8, 0.2]], 0.082, 0.32, 14, COLOR.gun, x, 0.88, 0.06), STEEL);
    tube.rotation.set(0, -Math.PI / 2, 0.5, "YXZ");
    const tip = finish(ball("#e8455b", 0.12, 0.12, 0.16, x, 1.0, 0.285, false), PAINT);
    tip.rotation.x = -0.5;
    pod.add(tube, tip);
  }
  const dish = new Mesher();
  turn(dish, [[-0.6, 0, 1], [-0.5, 0.5, 1], [0, 0.86, 1], [0.5, 1, 1], [0.6, 0.97, 1], [0.1, 0.82, 0.9], [-0.35, 0.45, 0.7], [-0.45, 0, 0.6]], 0.2, 0.1, 18);
  const radar = finish(part(dish.build(), "#d6dbe4", false), PAINT);
  radar.position.set(0.44, 0.9, -0.06);
  radar.rotation.set(0, -0.5, 0.35);
  pod.add(radar, finish(rod(DARK_STEEL, 0.025, [0.28, 0.7, -0.1], [0.42, 0.88, -0.07]), STEEL), fine(finish(ball("#ff5a4a", 0.06, 0.06, 0.06, 0.53, 0.97, -0.005, false), LAMP)));
}
