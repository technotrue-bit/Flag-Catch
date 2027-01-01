/**
 * The Heli Axolotl's rescue helicopter: a round, glass-nosed cabin that flows back into a slim tail with a fan ducted in
 * it, an engine cowl behind the pilot's head, curved skids and four shaped blades on a hub that shows its works. A white
 * ambulance over a belly in the team's color, with a red cross on each door. The pilot rides in the open, behind a low
 * windscreen.
 *
 * Built of ride.ts's materials and smooth panels (see skinshape.ts), and baked with the rest of the animal.
 */
import * as THREE from "three";
import { DARK_STEEL, bakeProp, ball, block, cyl, farOnly, fine, finish, lamp, lit, part, pieces, rod } from "./critters";
import { LAMP, type P3, PAINT, RUBBER, STEEL, glass, loft } from "./ride";
import { type Place, type Quad, type Section, Skin, type Spot, cord, curve, edge, groove, knit, marks, pad, panel, seam, span, well } from "./skinshape";
import { Mesher, type Rung, turn } from "./wheelshape";

/** Where things are on it (m): +x its left, +z ahead. */
export const RESCUE = {
  /** The middle of the main rotor's hub, and how far out its blades reach. */
  rotor: [0, 2.2, -0.22],
  reach: 1.53,
  /** The middle of the fan in its tail, the duct round it, and the hole through that. */
  fan: [0, 1.37, -1.92],
  duct: 0.345,
  hole: 0.262,
  /** The middle of the cockpit's opening, and half its width and length. */
  cockpit: [0, 0.4],
  opening: [0.43, 0.5],
} as const;

const HELI = {
  shell: "#d6dbe4", white: "#eef1f6", trim: "#262b38", glass: "#132038", cross: "#d5202f", gold: "#ffbf1f",
  steel: "#a7aebc", blade: "#343a4a", tub: "#1c212d",
} as const;

const POD = new Skin([
  [1.13, 0, 0.8, 0.8, 0.8, 2, 2],
  [1.1, 0.18, 0.94, 0.79, 0.65, 2, 2],
  [0.99, 0.35, 1.04, 0.78, 0.54, 2.1, 2.1],
  [0.78, 0.5, 1.11, 0.79, 0.46, 2.2, 2.2],
  [0.48, 0.61, 1.16, 0.8, 0.41, 2.3, 2.4],
  [0.13, 0.66, 1.18, 0.82, 0.4, 2.3, 2.5],
  [-0.24, 0.65, 1.21, 0.86, 0.42, 2.3, 2.5],
  [-0.58, 0.56, 1.26, 0.94, 0.51, 2.2, 2.3],
  [-0.88, 0.4, 1.31, 1.04, 0.69, 2.1, 2.1],
  [-1.14, 0.26, 1.35, 1.14, 0.89, 2, 2],
  [-1.4, 0.18, 1.4, 1.22, 1.04, 2, 2],
  [-1.68, 0.14, 1.46, 1.32, 1.17, 2, 2],
] satisfies Section[]);

/** The cowl over the engine and the rotor's gearbox. */
const COWL = new Skin([
  [-0.03, 0, 1.42, 1.42, 1.42, 2, 2],
  [-0.06, 0.2, 1.62, 1.4, 1.16, 2.4, 2.4],
  [-0.15, 0.31, 1.71, 1.37, 1.08, 2.6, 2.4],
  [-0.36, 0.35, 1.74, 1.36, 1.05, 2.6, 2.4],
  [-0.62, 0.33, 1.69, 1.35, 1.03, 2.5, 2.4],
  [-0.88, 0.26, 1.6, 1.34, 1.06, 2.3, 2.2],
  [-1.12, 0.17, 1.5, 1.33, 1.14, 2.1, 2],
  [-1.36, 0.06, 1.41, 1.33, 1.24, 2, 2],
] satisfies Section[]);

/** An air scoop on the side of that, round its own middle. */
const SCOOP = new Skin([
  [-0.1, 0.115, 1.6, 1.47, 1.34, 2.2, 2.2],
  [-0.3, 0.12, 1.6, 1.47, 1.33, 2.2, 2.2],
  [-0.55, 0.08, 1.55, 1.44, 1.33, 2, 2],
  [-0.72, 0.03, 1.48, 1.42, 1.36, 2, 2],
] satisfies Section[]);

/** How far round the pod its team-colored belly starts, at `u` along it. */
const belly = (u: number): number => {
  const [, , , , , , below] = POD.section(u);
  return Math.acos(-(0.12 ** (below / 2)));
};
/** Half the width of the team's stripe down its back, as an angle. */
const spine = 0.36;

/** A blade from its root out: how far out, how wide, how far swept back, how high, its pitch and how thick. */
const BLADE: ReadonlyArray<readonly [out: number, chord: number, sweep: number, up: number, pitch: number, thick: number]> = [
  [0.34, 0.1, 0, 0, 0.3, 0.05],
  [0.46, 0.19, 0, 0.005, 0.27, 0.046],
  [0.85, 0.215, 0, 0.02, 0.2, 0.036],
  [1.25, 0.215, 0, 0.042, 0.14, 0.03],
  [1.43, 0.195, 0.02, 0.054, 0.11, 0.024],
  [RESCUE.reach, 0.115, 0.07, 0.062, 0.09, 0.014],
];

/** Part of a blade along +x, which turns toward -z: a round nose and a thin back edge. */
function bladeGeo(sections: typeof BLADE): THREE.BufferGeometry {
  const wing = [[0, 0], [0.07, 0.42], [0.34, 0.6], [1, 0.08], [1, -0.06], [0.34, -0.36], [0.07, -0.34]] as const;
  return loft(sections.map(([out, chord, sweep, up, pitch, thick]) => wing.map(([c, t]): P3 => {
    const back = (c - 0.3) * chord;
    return [out, up + t * thick - back * Math.tan(pitch), sweep + back];
  })), 0.9);
}

/** A thin wing or fin through `sections`: each a place, the way its chord runs back, how long that is and how thick. */
function finGeo(sections: ReadonlyArray<{ at: P3; chord: number; thick: number }>, flat: boolean): THREE.BufferGeometry {
  const foil = [[0, 0], [0.1, 0.4], [0.38, 0.5], [0.8, 0.24], [1, 0], [0.8, -0.24], [0.38, -0.5], [0.1, -0.4]] as const;
  return loft(sections.map(({ at: [x, y, z], chord, thick }) => foil.map(([c, t]): P3 => (flat ? [x, y + t * thick, z - c * chord] : [x + t * thick, y, z - c * chord]))), 0.75);
}

/** A shape turned round the upright, `r` across from its middle and `h` up and down. */
function turned(rungs: readonly Rung[], r: number, h: number, segments: number, color: string, soft: number, ink = false): THREE.Mesh {
  const m = new Mesher();
  turn(m, rungs, r, h, segments);
  const mesh = finish(part(m.build(), color, ink), soft);
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

/** The duct's wall, round and back to where it began: its inside, one lip, its outside and the other. */
const DUCT: readonly Rung[] = [
  [0, 0.76, 0.3], [-0.75, 0.77, 0.45], [-1, 0.82, 0.9], [-0.92, 0.92, 1], [-0.5, 0.985, 1], [0, 1, 1], [0.5, 0.985, 1], [0.92, 0.92, 1], [1, 0.82, 0.9], [0.75, 0.77, 0.45], [0, 0.76, 0.3],
];
/** An exhaust: a pipe with a rolled lip, dark inside. */
const PIPE: readonly Rung[] = [[-1, 0.84, 0.6], [0.6, 0.92, 1], [0.92, 1, 1], [1, 0.95, 1], [0.92, 0.84, 0.7], [0.1, 0.78, 0.08], [0.1, 0, 0.04]];

const bar = (x0: number, y0: number, x1: number, y1: number): Quad => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** RESCUE, letter by letter in strokes, one letter's height being 1. */
const LETTERS: ReadonlyArray<readonly Quad[]> = (() => {
  const stem = bar(0, 0, 0.18, 1);
  const [top, mid, low] = [bar(0.18, 0.82, 0.58, 1), bar(0.18, 0.41, 0.54, 0.59), bar(0.18, 0, 0.58, 0.18)];
  const E = [stem, top, mid, low];
  return [
    [stem, bar(0.18, 0.82, 0.5, 1), bar(0.18, 0.38, 0.5, 0.56), [[0.5, 0.38], [0.64, 0.5], [0.64, 0.9], [0.5, 1]], [[0.45, 0], [0.66, 0], [0.46, 0.38], [0.26, 0.38]]],
    E,
    [bar(0, 0.82, 0.6, 1), bar(0, 0.41, 0.18, 0.82), bar(0.18, 0.41, 0.6, 0.59), bar(0.42, 0.18, 0.6, 0.41), bar(0, 0, 0.6, 0.18)],
    [stem, top, low],
    [stem, bar(0.18, 0, 0.44, 0.18), bar(0.44, 0, 0.62, 1)],
    E,
  ];
})();

/** A cross of five squares, `r` from its middle to the end of an arm. */
const cross = (r: number): Quad[] => {
  const w = r * 0.34;
  return [bar(-w, -w, w, w), bar(-w, w, w, r), bar(-w, -r, w, -w), bar(w, -w, r, w), bar(-r, -w, -w, w)];
};

/** The helicopter for `team`: what's fixed goes on `body`; its rotor and its tail fan come back to be spun. */
export function buildRescueHeli(team: string, body: THREE.Group): { rotor: THREE.Group; fan: THREE.Group } {
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
    o.position.set(x, y, z);
    return o;
  };
  const painted = (geo: THREE.BufferGeometry, color: string, ink = false) => finish(part(geo, color, ink), PAINT);
  const near = (geo: THREE.BufferGeometry, color: string, soft: number) => fine(finish(part(geo, color, false), soft));
  /** A short straight rod from `a` to `b`. */
  const pin = (color: string, r: number, a: P3, b: P3) => finish(part(cord(curve([a, b], 1, [0.3, 0.9, 0.31]), r, 8), color, false), STEEL);

  // The pod: white over the team's color, one skin cut along a line that runs its whole length, and open on top where
  // the pilot sits. (The crowd's is plainer, and shut.)
  const end = POD.last;
  const under = (u: number) => Math.PI * 2 - belly(u);
  const cut = POD.along(-0.95);
  const [cabin, boom] = [span(0, cut, 8), span(cut, end, 3)];
  const plain = [
    painted(panel(POD, cabin, (u) => -belly(u), belly, 8), HELI.shell), painted(panel(POD, cabin, belly, under, 5), team),
    painted(panel(POD, boom, (u) => -belly(u), belly, 6), HELI.shell), painted(panel(POD, boom, belly, under, 4), team),
  ].map(farOnly);
  const [, tubZ] = RESCUE.cockpit;
  const [tubX, tubL] = RESCUE.opening;
  const [front, back] = [POD.along(tubZ + tubL), POD.along(tubZ - tubL)];
  // Rows of corners bunch up toward the two ends of the opening, where it's narrowing fastest.
  const rows = [...span(0, front, 7), ...span(0, Math.PI, 12).slice(1, -1).map((f) => front + ((back - front) * (1 - Math.cos(f))) / 2), ...span(back, end, 11)];
  /** How far round from the top the opening reaches. */
  const lip = (u: number): number => {
    const k = Math.abs(POD.section(u)[0] - tubZ) / tubL;
    return k >= 1 ? 0 : POD.round(u, tubX * (1 - k ** 2.4) ** (1 / 2.4));
  };
  const shell = [1, -1].map((s) => fine(painted(panel(POD, rows, (u) => s * lip(u), (u) => s * belly(u), 9), HELI.shell, s > 0)));
  shell[0].userData.outline = panel(POD, span(0, end, 16), () => 0, () => Math.PI * 2, 14);
  const pod: THREE.Mesh[] = [...shell, near(panel(POD, span(0, end, 22), belly, under, 10), team, PAINT)];
  const line = (path: Spot[], wide: number, color: string, closed = false, soft = 0) => pod.push(near(groove(path, wide, closed), color, soft));
  /** A seam cut along a path on the pod, in the color of the paint it runs through. */
  const cutIn = (path: readonly Spot[], wide = 0.024) => {
    const low = (i: number) => {
      const at = path[i].p.clone().add(path[i + 1].p).multiplyScalar(0.5);
      return at.y < POD.point(POD.along(at.z), belly(POD.along(at.z))).y;
    };
    for (let from = 0, to = 1; from + 1 < path.length; from = to++) {
      while (to + 1 < path.length && low(to) === low(from)) to++;
      pod.push(near(seam(path.slice(from, to + 1), wide), low(from) ? team : HELI.shell, PAINT));
    }
  };
  // The team's stripe down its back carries on from the cowl's.
  pod.push(near(panel(POD, span(POD.along(-1.2), end, 6), () => -spine * 1.4, () => spine * 1.4, 4, 0.004), team, PAINT));

  // The cockpit: a dark well the pilot sits down in, its edge padded all round.
  const coaming = edge((s, t) => POD.over(s * tubX, tubZ + t * tubL, 0.012), 2.4, 32);
  add(near(well(coaming, [0, -0.26, 0]), HELI.tub, 0), near(cord(coaming, 0.04, 6, true), HELI.trim, RUBBER));

  for (const s of [-1, 1]) {
    // The nose: two big dark windows either side of a center post, in a rubber seal.
    const pane = (lift: number): Place => (a, b) => POD.front(s * 0.195 + a * 0.17, 0.875 + b * 0.125 - a * s * 0.02, lift);
    pod.push(near(pad(pane(0.006), 3, 26, 2), HELI.glass, PAINT));
    plain.push(farOnly(painted(pad(pane(0.01), 3, 8, 1), HELI.glass)));
    line(edge(pane(0.008), 3, 26), 0.022, HELI.trim, true);
    // The line between white and team; the door; where the nose comes off; the fuel cap; and on the door its handle and
    // a red cross in a roundel.
    line(span(0.6, end, 24).map((u) => POD.spot(u, s * belly(u), 0.004)), 0.022, HELI.trim, false, PAINT);
    const door = edge((a, b) => POD.side(s, -0.12 + a * 0.4, 0.82 + b * 0.32, 0.006), 6, 28);
    cutIn([...door, door[0]], 0.028);
    cutIn(span(1.1, 2.6, 9).map((a) => POD.spot(POD.along(0.6), s * a, 0.006)));
    const cap = edge((a, b) => POD.side(s, -0.62 + a * 0.042, 0.83 + b * 0.042, 0.006), 2, 12);
    cutIn([...cap, cap[0]], 0.02);
    const roundel = (size: number, lift: number): Place => (a, b) => POD.side(s, -0.12 - s * a * size, 0.87 + b * size, lift);
    pod.push(near(pad(roundel(0.215, 0.006), 2, 28, 3), HELI.white, PAINT));
    line(edge(roundel(0.215, 0.008), 2, 28), 0.014, HELI.trim, true);
    pod.push(near(marks(cross(0.15), roundel(1, 0.011), 2, 3), HELI.cross, PAINT));
    plain.push(farOnly(painted(pad(roundel(0.215, 0.006), 2, 8, 1), HELI.white)), farOnly(painted(marks(cross(0.15), roundel(1, 0.014)), HELI.cross)));
    add(near(cord(span(0.13, 0.21, 2).map((z) => POD.side(s, z, 0.76, 0.022)), 0.014, 5), HELI.steel, STEEL));
    // What it's for, in letters that run back up the tail.
    const size = 0.13;
    LETTERS.forEach((strokes, k) => pod.push(near(marks(strokes, (x, y) => {
      // Read from front to back on its left, from back to front on its right.
      const run = k * 0.8 + x;
      const z = -0.6 - (s > 0 ? run : 4.62 - run) * size;
      return POD.side(s, z, POD.section(POD.along(z))[3] + 0.045 + (y - 0.3) * size, 0.007);
    }, 1, 2), HELI.trim, PAINT)));
  }
  add(...pieces(pod, plain), ...plain);
  add(...lamp("#fff3c4", 0.065, 0, 0.6, 1.035));

  // The cowl: a dark firewall behind the pilot's head, then white with the team's stripe over the top.
  const cowlFar = [farOnly(painted(panel(COWL, span(0, COWL.last, 6), () => -2.5, () => 2.5, 8), HELI.shell)), farOnly(painted(panel(COWL, span(1, COWL.last, 5), () => -spine, () => spine, 2, 0.01), team))];
  const cowl = [
    fine(painted(panel(COWL, span(1.5, COWL.last, 11), () => spine, () => 2.4, 7), HELI.shell)),
    fine(painted(panel(COWL, span(1.5, COWL.last, 11), () => -2.4, () => -spine, 7), HELI.shell)),
    fine(painted(panel(COWL, span(1.5, COWL.last, 11), () => -spine, () => spine, 3), team, true)),
    near(panel(COWL, span(0, 1.5, 4), () => -2.6, () => 2.6, 12), HELI.trim, 0),
  ];
  cowl[2].userData.outline = panel(COWL, span(0, COWL.last, 8), () => -2.6, () => 2.6, 10);
  for (const s of [-1, 1]) {
    for (const z of [-0.44, -0.8]) {
      const u = COWL.along(z);
      cowl.push(near(seam(span(spine, spine + 1.5, 7).map((a) => COWL.spot(u, s * a, 0.006)), 0.024), HELI.shell, PAINT), near(seam([0, spine / 2, spine].map((a) => COWL.spot(u, s * a, 0.006)), 0.024), team, PAINT));
    }
    for (let k = 0; k < 4; k++) cowl.push(near(groove([1.31, 1.38, 1.45].map((y) => COWL.side(s, -0.52 - k * 0.06, y, 0.005)), 0.028), HELI.tub, 0));
  }
  add(...pieces(cowl, cowlFar), ...cowlFar);
  for (const s of [-1, 1]) {
    // An air scoop on each side of it, its mouth ringed in steel.
    const x = s * 0.345;
    const mouth = edge((a, b) => ({ p: new THREE.Vector3(a * 0.105, 1.47 + b * 0.12, -0.1), n: new THREE.Vector3(a, b, 0).normalize() }), 2.1, 16);
    add(at(painted(panel(SCOOP, span(0, SCOOP.last, 5), () => 0, () => Math.PI * 2, 12), HELI.shell), x, 0, 0));
    add(at(fine(finish(part(cord(mouth, 0.02, 5, true), HELI.steel, false), STEEL)), x, 0, 0));
    add(at(near(well(mouth, [0, 0, -0.09], 0.9, [0.6, 0.12]), HELI.tub, 0), x, 0, 0));
    // An exhaust stack each side at the back, turned out.
    const pipe = new Mesher();
    turn(pipe, PIPE, 0.088, 0.16, 14);
    const stack = at(finish(part(pipe.build(), DARK_STEEL, true), STEEL), s * 0.27, 1.53, -0.86);
    stack.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(s * 0.45, 0.28, -0.85).normalize());
    add(stack);
  }

  // The tail: a fan's duct, a fin swept up over it with a white cross, and a small wing with an end plate each side.
  const [, fanY, fanZ] = RESCUE.fan;
  const duct = new Mesher();
  turn(duct, DUCT, RESCUE.duct, 0.095, 26);
  const drum = new Mesher();
  turn(drum, [[0, 0.76, 0.4], [-1, 0.8, 0.8], [0, 1, 1], [1, 0.8, 0.8], [0, 0.76, 0.4]], RESCUE.duct, 0.095, 12);
  const [ring, ringFar] = [fine(painted(duct.build(), team, true)), farOnly(painted(drum.build(), team))];
  ring.userData.outline = ringFar.geometry;
  // (Its blob would fill the hole, and shade the fan's own inside.)
  add(at(lit(ring), 0, fanY, fanZ), at(lit(ringFar), 0, fanY, fanZ));
  add(painted(finGeo([
    { at: [0, 1.62, -1.76], chord: 0.38, thick: 0.13 }, { at: [0, 1.7, -1.83], chord: 0.4, thick: 0.1 }, { at: [0, 1.86, -1.955], chord: 0.35, thick: 0.075 }, { at: [0, 2.07, -2.11], chord: 0.26, thick: 0.055 },
    { at: [0, 2.115, -2.16], chord: 0.16, thick: 0.025 },
  ], false), team, true));
  for (const s of [-1, 1]) add(lit(near(marks(cross(0.085), (x, y) => ({ p: new THREE.Vector3(s * 0.044, 1.835 + y, -2.075 - s * x), n: new THREE.Vector3(s, 0, 0) })), HELI.white, PAINT)));
  add(painted(finGeo([-0.46, 0, 0.46].map((x) => ({ at: [x, 1.27, x ? -1.36 : -1.3] as P3, chord: x ? 0.18 : 0.25, thick: x ? 0.035 : 0.05 })), true), HELI.shell, true));
  for (const s of [-1, 1]) {
    add(painted(finGeo([
      { at: [s * 0.47, 1.14, -1.4], chord: 0.13, thick: 0.02 }, { at: [s * 0.47, 1.2, -1.34], chord: 0.22, thick: 0.035 }, { at: [s * 0.47, 1.36, -1.37], chord: 0.2, thick: 0.035 }, { at: [s * 0.47, 1.42, -1.43], chord: 0.11, thick: 0.02 },
    ], false), team, true));
    // Red to port, green to starboard.
    add(fine(finish(ball(s > 0 ? "#ff2f3d" : "#2bff74", 0.05, 0.05, 0.1, s * 0.495, 1.28, -1.45, false), LAMP)));
  }
  add(finish(ball("#ff2f3d", 0.075, 0.09, 0.075, 0, 2.125, -2.23, false), LAMP));

  // Skids: steel tubes that curve up at the front, on two bows out from under the cabin.
  for (const s of [-1, 1]) {
    const skid = curve([[0.6, 0.09, -0.92], [0.6, 0.052, -0.7], [0.6, 0.05, 0], [0.6, 0.052, 0.56], [0.6, 0.11, 0.84], [0.585, 0.29, 1.04]].map(([x, y, z]) => [s * x, y, z] as const), 16);
    add(finish(part(cord(skid, 0.046, 8), HELI.steel), STEEL));
    for (const z of [0.42, -0.46]) {
      const bow = curve([[0.6, 0.06, z], [0.575, 0.18, z], [0.48, 0.34, z], [0.3, 0.46, z]].map(([x, y, w]) => [s * x, y, w] as const), 7, [0, 0, 1]);
      add(finish(part(cord(bow, 0.038, 6), HELI.trim), PAINT));
      add(fine(pin(DARK_STEEL, 0.062, [s * 0.6, 0.055, z - 0.06], [s * 0.6, 0.055, z + 0.06])));
    }
    add(block(HELI.trim, 0.12, 0.022, 0.34, s * 0.6, 0.104, 0.02));
  }

  // The mast, and the plate that tilts the blades.
  const [, hubY, hubZ] = RESCUE.rotor;
  add(at(turned([[-1, 1.5, 0.5], [-0.6, 1.1, 0.8], [1, 0.75, 1]], 0.13, 0.08, 14, HELI.trim, PAINT), 0, 1.78, hubZ));
  add(finish(cyl(DARK_STEEL, 0.05, 0.42, 0, 1.97, hubZ, 0, 0, 0, false), STEEL));
  add(at(fine(turned([[-1, 0.3, 0.4], [-1, 1, 0.8], [1, 1, 1], [1, 0.3, 0.5]], 0.15, 0.018, 16, HELI.steel, STEEL)), 0, 1.89, hubZ));

  const rotor = at(new THREE.Group(), 0, hubY, hubZ);
  const spun = (...m: THREE.Object3D[]) => rotor.add(...m.map(lit));
  spun(turned([[-1, 0, 0.5], [-1, 0.8, 0.6], [-0.6, 1, 1], [0.45, 1, 1], [0.75, 0.82, 1], [0.8, 0.5, 0.5]], 0.15, 0.085, 16, DARK_STEEL, STEEL, true));
  spun(at(turned([[-1, 1, 0.6], [-0.2, 0.96, 1], [0.5, 0.72, 1], [0.9, 0.34, 1], [1, 0, 1]], 0.115, 0.065, 16, team, PAINT), 0, 0.115, 0));
  spun(at(fine(turned([[-1, 0.3, 0.4], [-1, 1, 0.8], [1, 1, 1], [1, 0.3, 0.5]], 0.165, 0.016, 16, DARK_STEEL, STEEL)), 0, -0.265, 0));
  const [wing, tip] = [bladeGeo(BLADE.slice(0, 4)), bladeGeo(BLADE.slice(3))];
  for (let k = 0; k < 4; k++) {
    const way = (m: THREE.Mesh) => {
      m.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), (k * Math.PI) / 2);
      m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (k * Math.PI) / 2));
      return m;
    };
    spun(way(painted(wing, HELI.blade, true)), way(painted(tip, HELI.gold, true)));
    // The arm that holds it, two bolts through its root, and the link that pitches it.
    spun(way(pin(HELI.steel, 0.042, [0.08, 0, 0], [0.42, 0.004, 0])));
    for (const x of [0.33, 0.4]) spun(way(fine(finish(cyl(DARK_STEEL, 0.022, 0.1, x, 0.004, 0, 0, 0, 0, false), STEEL))));
    spun(way(fine(finish(rod(HELI.steel, 0.014, [0.15, -0.26, -0.03], [0.24, -0.01, -0.07]), STEEL))));
  }
  body.add(rotor);

  // The fan in the tail, and the three arms that hold its middle.
  const fan = at(new THREE.Group(), 0, fanY, fanZ);
  const hub = new Mesher();
  turn(hub, [[-1, 0, 1], [-0.8, 0.6, 1], [-0.2, 1, 0.9], [0.2, 1, 0.9], [0.8, 0.6, 1], [1, 0, 1]], 0.075, 0.075, 12);
  fan.add(lit(finish(part(hub.build(), HELI.steel, false), STEEL)));
  const vane = loft([[0.05, 0.05, 0.55], [RESCUE.hole - 0.012, 0.09, 0.9]].map(([out, wide, turnBy]): P3[] => {
    const [c, n] = [Math.cos(turnBy), Math.sin(turnBy)];
    return ([[-0.5, 0.012], [0.5, 0.004], [0.5, -0.004], [-0.5, -0.012]] as const).map(([w, t]) => [w * wide * c + t * n, out, w * wide * n - t * c] as P3);
  }), 0.6);
  for (let k = 0; k < 9; k++) {
    const m = lit(painted(vane, HELI.blade));
    m.rotation.x = (k / 9) * Math.PI * 2;
    fan.add(m);
  }
  body.add(fan);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    const [y, z] = [Math.cos(a) * RESCUE.hole, Math.sin(a) * RESCUE.hole];
    add(lit(fine(finish(rod(DARK_STEEL, 0.014, [-0.07, fanY, fanZ], [-0.06, fanY + y, fanZ + z]), STEEL))));
  }

  const screen = windscreen(coaming);
  add(screen.glass, near(cord(screen.top, 0.012, 4), HELI.steel, STEEL));
  return { rotor, fan };
}

const GLASS = glass("#cfeaf5");

/** A low windscreen standing on the front of the cockpit's edge, lower and lower toward its ends, and the rim along its top. */
function windscreen(coaming: readonly Spot[]): { glass: THREE.Mesh; top: Spot[] } {
  const [, tubZ] = RESCUE.cockpit;
  const base = new THREE.CatmullRomCurve3(coaming.map((s) => s.p), true);
  const m = new Mesher();
  // From its left round by the front, a quarter of the way along the edge, to its right.
  const cols = span(-0.5, 0.5, 20).map((f) => {
    const p = base.getPoint((1.25 + f * 0.52) % 1);
    const tall = 0.09 + 0.2 * Math.cos(Math.PI * f) ** 0.8;
    const out = new THREE.Vector3(p.x, 0, p.z - tubZ + 0.15).normalize();
    // It leans in as it rises, more toward the top.
    return span(0, 1, 4).map((up): Spot => ({
      p: p.clone().addScaledVector(out, -tall * (0.18 * up + 0.22 * up * up)).add(new THREE.Vector3(0, 0.02 + tall * up, 0)),
      n: out.clone().add(new THREE.Vector3(0, 0.18 + 0.44 * up, 0)).normalize(),
    }));
  });
  knit(m, cols.map((col) => col.map((s) => m.corner(s.p, s.n, 1))));
  const screen = new THREE.Mesh(m.build(), GLASS);
  screen.name = "windscreen";
  screen.userData.keep = true;
  // Not part of the crowd's shape: solid, it would hide the pilot.
  screen.userData.glass = true;
  return { glass: screen, top: cols.map((col) => col[4]) };
}

/** A cross raised off a face that looks along +z, from `z0` up to `z1`, its edges bevelled: `r` from its middle to the end of an arm. */
function raisedCross(r: number, z0: number, z1: number): THREE.BufferGeometry {
  const m = new Mesher();
  const w = r * 0.36;
  const bevel = 0.018;
  const outline = (r1: number, w1: number, z: number) =>
    ([[w1, r1], [-w1, r1], [-w1, w1], [-r1, w1], [-r1, -w1], [-w1, -w1], [-w1, -r1], [w1, -r1], [w1, -w1], [r1, -w1], [r1, w1], [w1, w1]] as const).map(([x, y]) => new THREE.Vector3(x, y, z));
  const [foot, top] = [outline(r, w, z0), outline(r - bevel, w - bevel, z1)];
  for (let i = 0; i < 12; i++) {
    const j = (i + 1) % 12;
    // Out of the shape: the outline runs round it to the left.
    const along = foot[j].clone().sub(foot[i]);
    m.face([foot[i], foot[j], top[j], top[i]], [0.7, 0.7, 1, 1], new THREE.Vector3(along.y, -along.x, 0));
  }
  const ahead = new THREE.Vector3(0, 0, 1);
  for (const [i, j, k, l] of [[0, 1, 6, 7], [2, 3, 4, 5], [11, 8, 9, 10]]) m.face([top[i], top[j], top[k], top[l]], [1, 1, 1, 1], ahead);
  return m.build();
}

let badge: THREE.Group | undefined;
/**
 * What a medic wears over its head: a red enamel badge in a pale rim, with a white cross raised on both its faces. Made
 * once: every animal has one, hidden until it's a medic, and they all share its shape. It turns to face whoever's
 * looking, whichever way its ride is going.
 */
export function buildMedicBadge(): THREE.Group {
  const own = (badge ??= medicBadge()).clone();
  for (const mesh of own.children) mesh.onBeforeRender = faceCamera;
  return own;
}

/** How far round from straight at you it faces, so you see it's a solid thing (radians). */
const ASKANCE = 0.3;
const size = new THREE.Vector3();
/** Just before it's drawn, stand a mesh upright and turn it to the camera that's drawing it. */
function faceCamera(this: THREE.Object3D, _renderer: unknown, _scene: unknown, camera: THREE.Camera): void {
  const [at, eye] = [this.matrixWorld.elements, camera.matrixWorld.elements];
  const [x, y, z] = [at[12], at[13], at[14]];
  size.setScalar(Math.hypot(at[0], at[1], at[2]));
  this.matrixWorld.makeRotationY(Math.atan2(eye[12] - x, eye[14] - z) + ASKANCE).scale(size).setPosition(x, y, z);
}

function medicBadge(): THREE.Group {
  const half = 0.055;
  const disc = (rungs: readonly Rung[], color: string): THREE.Mesh => {
    const m = new Mesher();
    turn(m, rungs, 0.42, half, 32);
    const mesh = finish(part(m.build(), color, false), PAINT);
    // Turned round an axle: stand it up to face ahead.
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  };
  const crosses = [0, Math.PI].map((way) => {
    const mesh = finish(part(raisedCross(0.27, half * 0.8, half * 1.75), HELI.white, false), PAINT);
    mesh.rotation.y = way;
    return mesh;
  });
  return bakeProp(...[
    disc([[-0.7, 0.84, 0.55], [-1.05, 0.88, 1], [-1, 0.96, 1], [-0.5, 1, 1], [0.5, 1, 1], [1, 0.96, 1], [1.05, 0.88, 1], [0.7, 0.84, 0.55]], HELI.shell),
    disc([[-1.02, 0, 1], [-0.95, 0.5, 1], [-0.75, 0.85, 0.6]], HELI.cross),
    disc([[0.75, 0.85, 0.6], [0.95, 0.5, 1], [1.02, 0, 1]], HELI.cross),
    ...crosses,
  ].map(lit));
}
