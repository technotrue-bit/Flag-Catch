/**
 * The Sled Penguin's snowmobile, and the penguin on it: a chunky two-ski sled with a glossy cowl, a tinted screen, a
 * lit nose, a track with a roller that turns at the back, and two guns that sit inside the hood until they're wanted.
 * The penguin rides astride with a flipper on each grip, in a little Christmas hat and a scarf of its team's color.
 * Built out of critters.ts's toy box; sledpose.ts moves its joints.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type Rib, bladeGeo, flankGeo, shellGeo } from "./bikeshape";
import { DARK_STEEL, GLOSSY, KNIT, METAL, RUBBER, TIRE, WHITE, ball, block, blush, cone, cyl, eyes, fine, finish, flat, lamp, limb, lock, part, rbox, rod, scarfRoll } from "./critters";
import { LAMP, PAINT, STEEL } from "./ride";

/**
 * Its joints: the penguin from the hips up, its legs, its two flippers, the bottom of its beak, the tail of its scarf
 * and the tip of its hat; the pods its guns come up in and their barrels; its two skis; and the roller at the back of
 * its track.
 */
export const SLED_PARTS = ["rider", "legs", "armL", "armR", "jaw", "scarf", "hat", "guns", "barrels", "skiL", "skiR", "roller"] as const;
export type SledPart = (typeof SLED_PARTS)[number];

/** Where things are on it (m): +x its left, +z ahead. The rider's are from its hips. */
export const SNOWMO = {
  hip: [0, 0.98, -0.52],
  /** How far it leans on the bars at rest. */
  lean: 0.1,
  shoulder: [0.4, 0.78, 0.08],
  neck: [0, 1.2, 0.06],
  /** Shoulder to flipper tip. */
  reach: 0.76,
  grip: [0.5, 1.4, 0.3],
  /** A ski's pivot. */
  ski: [0.52, 0.06, 0.92],
  roller: [0, 0.3, -1.2],
  rollerR: 0.29,
  /** How far down in the hood the guns sit when they're put away, and how far back their barrels are drawn. */
  stow: 0.25,
  draw: 0.62,
} as const;

const SNOW = { shell: "#eef3fb", trim: "#27304d", frame: "#39415f", ice: "#7fe3ff", seat: "#3a2f4a", gun: "#4a5270" } as const;
const PENGUIN = { coat: "#23377e", under: "#3b53ab", belly: "#f4f1e8", gold: "#ffbe3d", beak: "#ff9f1c", beakLow: "#e8820f", mouth: "#8c2036", tongue: "#ff7f8e" } as const;
const HAT = { red: "#d92b3a", deep: "#b81f30" } as const;

/** The cowl, nose to bars. */
const COWL: readonly Rib[] = [
  [1.5, 0.1, 0.2, 0.12, 0.44, 0.52, 0.6, 0.64],
  [1.38, 0.22, 0.38, 0.25, 0.36, 0.53, 0.7, 0.75],
  [1.08, 0.32, 0.54, 0.38, 0.33, 0.58, 0.85, 0.92],
  [0.74, 0.36, 0.59, 0.4, 0.32, 0.62, 0.97, 1.06],
  [0.42, 0.36, 0.56, 0.32, 0.34, 0.65, 1.03, 1.14],
  [0.16, 0.3, 0.46, 0.24, 0.4, 0.68, 0.97, 1.05],
  [-0.06, 0.22, 0.34, 0.18, 0.5, 0.7, 0.86, 0.9],
];
/** The tunnel over the track, under the seat. */
const TUNNEL: readonly Rib[] = [
  [0.3, 0.32, 0.38, 0.28, 0.5, 0.62, 0.74, 0.76],
  [-0.4, 0.32, 0.38, 0.28, 0.51, 0.63, 0.76, 0.78],
  [-1.0, 0.32, 0.38, 0.28, 0.54, 0.65, 0.78, 0.8],
  [-1.42, 0.28, 0.34, 0.24, 0.6, 0.69, 0.79, 0.81],
  [-1.6, 0.2, 0.25, 0.17, 0.66, 0.71, 0.78, 0.79],
];

/** A snowflake, six arms with a little fork on each, laid flat on a side facing `s` along x. */
function snowflake(color: string, r: number, s: number, x: number, y: number, z: number, tilt = 0): THREE.Mesh[] {
  const parts: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const arm = block(color, 0.03, r * 0.2, r * 2, s * x, y, z);
    arm.rotation.set((k * Math.PI) / 3, 0, s * tilt);
    parts.push(finish(arm, LAMP));
  }
  return parts;
}

export function buildSled(team: string, body: THREE.Group, head: THREE.Group, wheelAt: (w: THREE.Group) => void): Record<SledPart, THREE.Group> {
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  const turn = <T extends THREE.Object3D>(o: T, rx: number, ry = 0, rz = 0): T => {
    o.rotation.set(rx, ry, rz);
    return o;
  };
  const joints = {} as Record<SledPart, THREE.Group>;
  const joint = (name: SledPart, on: THREE.Object3D, [x, y, z]: readonly [number, number, number], ...parts: THREE.Object3D[]): THREE.Group => {
    const g = new THREE.Group();
    g.name = `sled_${name}`;
    g.position.set(x, y, z);
    g.rotation.order = "YXZ";
    if (parts.length) g.add(...parts);
    on.add(g);
    return (joints[name] = g);
  };
  const { hip, shoulder, neck, grip, reach, ski, roller, rollerR } = SNOWMO;

  // The bodywork: a pearl cowl over a dark tunnel, the team's color in a broad band down each side of both.
  add(finish(part(shellGeo(COWL), SNOW.shell), PAINT), finish(part(shellGeo(TUNNEL), SNOW.trim), PAINT));
  for (const s of [-1, 1]) {
    add(finish(part(flankGeo(COWL.slice(1, 6), s, 0.06, 0.86), team, false), PAINT));
    add(finish(part(flankGeo(COWL.slice(1, 6), s, -0.62, -0.12), SNOW.trim, false), PAINT));
    add(finish(part(flankGeo(TUNNEL.slice(0, 4), s, -0.5, 0.6), team, false), PAINT));
    add(...snowflake(SNOW.shell, 0.12, s, 0.565, 0.78, 0.66, 0.42));
    // A running board to stand a boot on, and the bumper round the back.
    add(finish(rbox(SNOW.frame, 0.3, 0.07, 1.5, s * 0.48, 0.44, -0.36, 0.03), STEEL));
    add(fine(finish(limb(DARK_STEEL, 0.035, [s * 0.34, 0.6, -1.36], [s * 0.3, 0.6, -1.74], false), STEEL)));
    // What holds a ski out: a strut down to it, and two arms from the frame.
    const foot: [number, number, number] = [s * ski[0], ski[1] + 0.12, ski[2]];
    add(finish(limb(SNOW.frame, 0.055, foot, [s * 0.44, 0.62, 0.8]), STEEL));
    add(fine(finish(rod(METAL, 0.05, [s * 0.26, 0.42, 0.98], [foot[0], 0.3, foot[2]]), STEEL)), fine(finish(rod(METAL, 0.05, [s * 0.26, 0.42, 0.66], [foot[0], 0.3, foot[2]]), STEEL)));
    add(fine(finish(limb(SNOW.ice, 0.075, [s * 0.47, 0.34, 0.86], [s * 0.45, 0.56, 0.82], false), PAINT)));
    // Its lit eyes, slanted, and a lip of trim over each.
    const eye = finish(ball("#fff6cf", 0.25, 0.14, 0.12, s * 0.24, 0.68, 1.31, false), LAMP);
    add(turn(eye, -0.45, s * 0.55, s * 0.2));
    add(turn(rbox(SNOW.trim, 0.3, 0.05, 0.12, s * 0.24, 0.765, 1.27, 0.02), -0.45, s * 0.55, s * 0.2));
    add(...lamp("#ff3b5c", 0.06, s * 0.13, 0.735, -1.56, true));
    // The wheels the track runs on, showing under the running board.
    for (const z of [-0.78, -0.4, -0.02]) add(finish(cyl(SNOW.ice, 0.13, 0.04, s * 0.285, 0.17, z, 0, 0, Math.PI / 2, false), PAINT));
  }
  add(fine(finish(limb(DARK_STEEL, 0.035, [-0.3, 0.6, -1.74], [0.3, 0.6, -1.74], false), STEEL)));
  add(rbox(SNOW.trim, 0.34, 0.1, 0.16, 0, 0.5, 1.42, 0.04));

  // The track: a rubber loop with a roller at the back that turns, cleats and all, and a snow flap behind it.
  add(finish(rbox(TIRE, 0.54, 0.44, 1.62, 0, 0.24, -0.42, 0.2), RUBBER));
  const drum = joint("roller", body, roller, finish(cyl(TIRE, rollerR - 0.03, 0.52, 0, 0, 0, 0, 0, Math.PI / 2), RUBBER));
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const cleat = rbox("#454a5a", 0.56, 0.07, 0.07, 0, Math.sin(a) * (rollerR - 0.02), Math.cos(a) * (rollerR - 0.02), 0.02);
    cleat.rotation.x = -a;
    cleat.userData.ink = false;
    drum.add(finish(cleat, RUBBER));
  }
  add(turn(finish(rbox(SNOW.trim, 0.58, 0.26, 0.05, 0, 0.55, -1.63, 0.02), RUBBER), 0.35));

  // Where it meets the ground, for its tracks and spray: a ski each side, and the track.
  for (const [x, z, wide, r] of [[-ski[0], ski[2], 0.14, 0.05], [ski[0], ski[2], 0.14, 0.05], [0, -0.85, 0.5, 0.3]] as const) {
    const mark = new THREE.Group();
    mark.position.set(x, 0, z);
    mark.userData.radius = r;
    mark.userData.tread = wide;
    wheelAt(mark);
  }

  // The seat, stepped up behind, with the team's color on its back.
  add(rbox(SNOW.seat, 0.5, 0.18, 1.0, 0, 0.87, -0.62, 0.08));
  add(rbox(SNOW.seat, 0.46, 0.24, 0.3, 0, 0.98, -1.16, 0.09));
  add(rbox(team, 0.4, 0.15, 0.1, 0, 0.99, -1.3, 0.04));

  // The screen, tinted like ice, and the bars behind it.
  const screen = part(bladeGeo([[0, -0.1], [0, 0.12], [0.24, 0.04], [0.44, -0.12], [0.46, -0.2]], 0.92, 0.62), SNOW.ice);
  screen.position.set(0, 1.0, 0.62);
  add(finish(screen, GLOSSY));
  add(finish(limb(SNOW.frame, 0.06, [0, 1.0, 0.4], [0, 1.32, 0.3], false), STEEL));
  for (const s of [-1, 1]) {
    add(finish(limb(SNOW.frame, 0.045, [0, 1.32, 0.31], [s * (grip[0] - 0.12), grip[1], grip[2]], false), STEEL));
    add(finish(limb(TIRE, 0.06, [s * (grip[0] - 0.12), grip[1], grip[2]], [s * (grip[0] + 0.12), grip[1], grip[2] - 0.03]), RUBBER));
  }

  // A ski each side, wide and turned up at the tip.
  for (const s of [-1, 1]) {
    joint(
      s > 0 ? "skiL" : "skiR", body, [s * ski[0], ski[1], ski[2]],
      finish(rbox(team, 0.25, 0.07, 1.2, 0, 0, -0.02, 0.03), PAINT),
      finish(turn(rbox(team, 0.25, 0.07, 0.36, 0, 0.09, 0.7, 0.03), -0.55), PAINT),
      finish(limb(SNOW.trim, 0.035, [-0.1, 0.17, 0.83], [0.1, 0.17, 0.83], false), STEEL),
      finish(rbox(SNOW.shell, 0.07, 0.03, 1.1, 0, 0.045, 0, 0.01), PAINT),
      finish(rbox(SNOW.frame, 0.12, 0.14, 0.22, 0, 0.08, 0, 0.03), STEEL),
    );
  }

  // The guns: two pods flush with the hood, their lids in its color, a barrel inside each. Modeled where they are when
  // they're out.
  const guns = joint("guns", body, [0, 0, 0]);
  const barrels = joint("barrels", guns, [0, 0, 0]);
  for (const s of [-1, 1]) {
    const x = s * 0.36;
    guns.add(finish(rbox(SNOW.gun, 0.25, 0.3, 0.56, x, 0.97, 0.8, 0.05), PAINT), finish(rbox(team, 0.27, 0.07, 0.6, x, 1.13, 0.8, 0.03), PAINT));
    guns.add(fine(finish(cyl("#14121d", 0.085, 0.03, x, 1.0, 1.08, Math.PI / 2, 0, 0, false), GLOSSY)));
    barrels.add(finish(limb("#9aa5c0", 0.062, [x, 1.0, 0.86], [x, 1.0, 1.42]), STEEL), finish(cyl(SNOW.trim, 0.09, 0.16, x, 1.0, 1.42, Math.PI / 2), STEEL));
    barrels.add(fine(cyl("#14121d", 0.05, 0.02, x, 1.0, 1.51, Math.PI / 2, 0, 0, false)), fine(finish(cyl(SNOW.ice, 0.075, 0.05, x, 1.0, 1.24, Math.PI / 2, 0, 0, false), LAMP)));
  }

  // The penguin, from the hips up: a round belly, a scarf of its team's color, and a flipper to each grip.
  const rider = joint(
    "rider", body, hip,
    ball(PENGUIN.coat, 0.98, 1.24, 0.88, 0, 0.5, 0),
    ball(PENGUIN.belly, 0.74, 0.98, 0.5, 0, 0.45, 0.22),
    ...[-1, 1].map((s) => ball(PENGUIN.coat, 0.26, 0.3, 0.3, s * (shoulder[0] - 0.03), shoulder[1], shoulder[2] - 0.02)),
    ...scarfRoll(team, 0.98, 0.03, 0.8, 0.74),
  );
  // Its legs, astride, a broad orange foot flat on each board.
  joint(
    "legs", body, hip,
    ...[-1, 1].flatMap((s) => [
      limb(PENGUIN.coat, 0.17, [s * 0.24, 0.02, 0.06], [s * 0.42, -0.16, 0.4]),
      limb(PENGUIN.coat, 0.13, [s * 0.42, -0.18, 0.4], [s * 0.45, -0.36, 0.36], false),
      ball(PENGUIN.beak, 0.3, 0.13, 0.42, s * 0.47, -0.43, 0.46),
      ...[-1, 0, 1].map((f) => fine(ball(PENGUIN.beak, 0.11, 0.1, 0.14, s * 0.47 + f * 0.095, -0.435, 0.64, false))),
    ]),
  );
  for (const s of [-1, 1]) {
    // A flipper along +z, flat, its tip curled over the grip.
    joint(
      s > 0 ? "armL" : "armR", rider, [s * shoulder[0], shoulder[1], shoulder[2]],
      ball(PENGUIN.coat, 0.2, 0.3, 0.76, s * 0.02, 0, reach * 0.46),
      flat(PENGUIN.under, 0.17, 0.2, 0.66, s * 0.02, -0.065, reach * 0.48),
      ball(PENGUIN.coat, 0.27, 0.2, 0.26, 0, 0.02, reach),
    );
  }
  // The tail of its scarf, two strips that stream out behind.
  joint(
    "scarf", rider, [0.13, 0.96, -0.36],
    ...[[0, 0.02, 0.05], [0.13, -0.05, -0.12]].flatMap(([x, y, yaw], k) => {
      const long = k ? 0.62 : 0.8;
      const strip = turn(rbox(team, 0.2, 0.06, long, x + Math.sin(yaw) * -long * 0.5, y, -long / 2, 0.028), 0, yaw, 0);
      const fringe = turn(rbox(WHITE, 0.21, 0.065, 0.1, x + Math.sin(yaw) * -long * 0.9, y, -long * 0.93, 0.028), 0, yaw, 0);
      strip.userData.soft = fringe.userData.soft = KNIT;
      return [strip, fringe];
    }),
  );

  // Its head, up where it leans on the bars. (Turned about its upright first: celebrating, it goes right round.)
  head.rotation.order = "YXZ";
  rider.rotation.x = SNOWMO.lean;
  head.position.set(...neck).applyEuler(rider.rotation).add(rider.position);
  head.add(ball(PENGUIN.coat, 0.86, 0.8, 0.8));
  head.add(ball(PENGUIN.belly, 0.6, 0.5, 0.33, 0, -0.04, 0.275));
  for (const s of [-1, 1]) head.add(ball(PENGUIN.gold, 0.2, 0.36, 0.34, s * 0.365, -0.1, -0.03));
  // The top of its beak, broad enough to smile with; the bottom, with a mouth inside it, hangs from a joint.
  const beak = cone(PENGUIN.beak, 0.12, 0.3, 0, -0.085, 0.51, Math.PI / 2);
  beak.scale.x *= 1.65;
  beak.scale.z *= 0.8;
  head.add(beak);
  joint(
    "jaw", head, [0, -0.13, 0.37],
    ball(PENGUIN.beakLow, 0.32, 0.075, 0.32, 0, -0.02, 0.08),
    ball(PENGUIN.mouth, 0.27, 0.06, 0.25, 0, 0.012, 0.07, false),
    ball(PENGUIN.tongue, 0.15, 0.05, 0.15, 0, 0.03, 0.1, false),
  );
  eyes(head, 0.165, 0.085, 0.385, 0.125);
  blush(head, 0.28, -0.1, 0.365);
  // The little Christmas hat: a white band, a red cap, and a tip that flops over behind with a bobble on it.
  const fluff = (...m: THREE.Mesh[]): THREE.Mesh[] => m.map((x) => ((x.userData.soft = 1), x));
  head.add(...fluff(ball(WHITE, 0.8, 0.2, 0.78, 0, 0.27, -0.03)));
  const cap = ball(HAT.red, 0.68, 0.5, 0.66, 0, 0.36, -0.04);
  cap.userData.soft = KNIT;
  head.add(cap);
  joint(
    "hat", head, [0, 0.5, -0.08],
    ...[lock(HAT.red, HAT.red, 0.235, 0.15, [0, 0, 0], [0.07, 0.24, -0.13]), lock(HAT.red, HAT.deep, 0.15, 0.075, [0.07, 0.24, -0.13], [0.25, 0.22, -0.42])].map((m) => ((m.userData.soft = KNIT), m)),
    ...fluff(ball(WHITE, 0.21, 0.21, 0.21, 0.29, 0.17, -0.5)),
  );

  // At rest its flippers are on the grips.
  body.updateMatrixWorld(true);
  for (const s of [1, -1]) {
    const arm = s > 0 ? joints.armL : joints.armR;
    const to = rider.worldToLocal(body.localToWorld(new THREE.Vector3(s * grip[0], grip[1] + 0.07, grip[2]))).sub(arm.position);
    arm.rotation.set(-Math.atan2(to.y, Math.hypot(to.x, to.z)), Math.atan2(to.x, to.z), 0);
    arm.scale.z = to.length() / reach;
  }
  return joints;
}

/** What it leaves on the ground: a snowflake lying flat, a meter across, for whoever comes by. */
export function flakeGeo(): THREE.BufferGeometry {
  const shape: THREE.BufferGeometry[] = [];
  const bar = (long: number, wide: number, at: number, turnY: number, a: number) => {
    const g = new THREE.BoxGeometry(wide, 0.1, long);
    g.rotateY(turnY);
    g.translate(0, 0, at);
    g.rotateY(a);
    shape.push(g);
  };
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    bar(0.5, 0.09, 0.25, 0, a);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.07, 0.1, 0.2);
      g.translate(0, 0, 0.1);
      g.rotateY(s * 0.95);
      g.translate(0, 0, 0.28);
      g.rotateY(a);
      shape.push(g);
    }
  }
  return mergeGeometries(shape)!;
}
