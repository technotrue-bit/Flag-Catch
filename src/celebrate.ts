/**
 * Every rider's own way of celebrating. A celebration is rare: it's kept for the big moments (see bigMoment in
 * main.ts), never closer together than PARTY_REST, and it waits till the coast is clear, or it's let go.
 * Each one here is a few seconds of moving the whole ride about a point on it, its head, its wings and whatever else
 * that ride has (a trailer, a blade, a pair of pistols), and the puffs and sparks that go with it. Only numbers and
 * rig joints, no scene, so the tests can play every one of them through and see that none goes into the ground.
 */
import * as THREE from "three";
import { RobotPose, robotAt } from "./robotdance";

/** The least time (s) between two celebrations of one rider in a match. */
export const PARTY_REST = 45;
/** How long (s) a big moment waits for the coast to be clear, and how long it must have been for. */
export const PARTY_WAIT = 8;
export const PARTY_CALM = 0.4;
/** How fast (s) a celebration is dropped when a fight starts. */
const PARTY_DROP = 0.16;

/** What goes off along the way; main.ts draws each (see partyCue). */
export type PartyCue = "dust" | "slam" | "splash" | "tires" | "gold" | "goldrain" | "moon" | "hearts" | "bubbles" | "confetti" | "stacks" | "salute" | "pistols" | "flareL" | "flareR" | "spark" | "horn" | "clap" | "snow" | "powder" | "siren";

/** Where a celebration has everything, on top of how the ride sits and drives anyway. */
export interface PartyPose {
  /** The whole ride: shifted (m, +x its left, +z ahead), and turned (radians: yaw, then pitch, then roll) about a point on it. */
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  px: number;
  py: number;
  pz: number;
  /** Its head: turned on top of its looking about, and how far up off its neck (the fish leaps out of its bowl). */
  hx: number;
  hy: number;
  hz: number;
  hup: number;
  /** Its wings, flippers or arms: how much the celebration has them (0 to 1), and how far each is bent (below 0 is up). */
  wings: number;
  left: number;
  right: number;
  /** Its wheels' own spin (radians a second). */
  spin: number;
  /** A trailer's or a ship's tail's wag (radians); a dozer's blade, up (radians); bay doors, open (0 to 1). */
  wag: number;
  blade: number;
  bay: number;
  /** The Shark Carrier's deck gun: how much the celebration has it (0 to 1), and how far round. */
  gun: number;
  gunYaw: number;
  /** The Dash Panther up off its seat with its pistols in the air (0 to 1), and how far round they've twirled. */
  arms: number;
  twirl: number;
  /**
   * The Sled Penguin off its seat: how far up (m) and how far round (radians), how much the celebration has its flippers
   * (0 to 1), how near together they are (0 out wide, 1 a clap), and how wide it's smiling (0 to 1).
   */
  leap: number;
  whirl: number;
  flippers: number;
  clap: number;
  grin: number;
  /**
   * The Patrol Python: how tall its neck stretches up out of the roof (0 to 1) and how far it sways (radians), its cap up
   * off its head (m) and round (radians), and its truck's lights going (0 or 1).
   */
  tall: number;
  charm: number;
  capUp: number;
  capTurn: number;
  beacon: number;
  /** A jet's burners lit (0 to 1). */
  burn: number;
  /** The Mech Frog's joints. */
  robot: RobotPose;
}

const ZERO = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, px: 0, py: 0, pz: 0, hx: 0, hy: 0, hz: 0, hup: 0, wings: 0, left: 0, right: 0, spin: 0, wag: 0, blade: 0, bay: 0, gun: 0, gunYaw: 0, arms: 0, twirl: 0, leap: 0, whirl: 0, flippers: 0, clap: 0, grin: 0, tall: 0, charm: 0, capUp: 0, capTurn: 0, beacon: 0, burn: 0 };
export function partyPose(): PartyPose {
  return { ...ZERO, robot: new RobotPose() };
}

export interface Celebration {
  /** What the pick screen calls it. */
  name: string;
  /** Seconds it takes. */
  time: number;
  /** What goes off, and when (s), in order. */
  cues: ReadonlyArray<readonly [number, PartyCue]>;
  /** Fill in `o` (all zeros) for `s` seconds into it. It starts and ends with the ride as it was. */
  pose(s: number, o: PartyPose): void;
}

const TAU = Math.PI * 2;
/** 0 before `a`, 1 after `b`, easing in and out between. */
const ease = (a: number, b: number, s: number): number => {
  const u = Math.max(0, Math.min(1, (s - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Up from `a` to `b`, held, and back down from `c` to `d`. */
const hold = (a: number, b: number, c: number, d: number, s: number): number => ease(a, b, s) * (1 - ease(c, d, s));
/** A jump's arc from `a` to `b`: 0, up to 1, and 0. */
const hop = (a: number, b: number, s: number): number => {
  const u = (s - a) / (b - a);
  return u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u);
};
/** `n` little bounces after `a`, each lower than the last, over `d` seconds. */
const settle = (a: number, d: number, n: number, s: number): number => {
  const u = (s - a) / d;
  return u <= 0 || u >= 1 ? 0 : Math.abs(Math.sin(u * Math.PI * n)) * (1 - u);
};
const about = (o: PartyPose, x: number, y: number, z: number): void => {
  o.px = x;
  o.py = y;
  o.pz = z;
};
const wings = (o: PartyPose, k: number, left: number, right = left): void => {
  o.wings = k;
  o.left = left;
  o.right = right;
};

/** When (s) the Sled Penguin's flippers come together. */
const CLAPS = [0.72, 1.02, 1.32, 1.62, 1.92, 2.42] as const;

/** Every rider's own, by model: the 18 on the pick screen, and the Shark Carrier's ship and what flies off it. */
export const CELEBRATIONS: Readonly<Record<string, Celebration>> = {
  // Up on its back wheels like the lion on a crest, and a roar at the sky.
  lion: {
    name: "Royal Roar",
    time: 2.6,
    cues: [[0.1, "dust"], [0.72, "gold"], [1.1, "gold"], [2.02, "slam"]],
    pose(s, o) {
      const up = hold(0.12, 0.5, 1.62, 2.02, s);
      about(o, 0, 0, -0.7);
      o.rx = 0.07 * hold(0, 0.12, 0.12, 0.3, s) - 0.78 * up;
      o.rz = Math.sin(s * 5.2) * 0.06 * up;
      const roar = hold(0.5, 0.72, 1.35, 1.6, s);
      o.hx = 0.35 * hold(0.3, 0.45, 0.5, 0.65, s) - 0.62 * roar;
      o.hz = Math.sin(s * 34) * 0.1 * roar;
      o.spin = 9 * up;
      o.y = 0.16 * settle(2.02, 0.5, 2, s);
    },
  },
  // Up off the seat of its snowmobile, twice round in the air, clapping, with the biggest smile it has, and back down on it.
  penguin: {
    name: "Clap and Spin",
    time: 3,
    cues: [[0.34, "powder"], ...CLAPS.slice(0, 5).map((at) => [at, "clap"] as const), [2.06, "snow"], [2.1, "confetti"], [CLAPS[5], "clap"]],
    pose(s, o) {
      // Down on its springs, and up; and down on them again as it lands.
      o.y = -0.05 * hold(0.02, 0.24, 0.28, 0.36, s) + 0.13 * hop(0.34, 0.9, s) + 0.2 * settle(2.06, 0.6, 2, s);
      o.rx = 0.06 * hold(0.05, 0.26, 0.3, 0.45, s) - 0.05 * hold(2.06, 2.14, 2.2, 2.5, s);
      about(o, 0, 0, -0.4);
      // (It hangs up there: it's having too good a time to come down.)
      o.leap = 0.92 * (s < 1.2 ? 1 - (1 - ease(0.3, 1.0, s)) ** 1.6 : 1 - ease(1.55, 2.06, s) ** 1.5);
      o.whirl = TAU * 2 * ease(0.42, 1.98, s);
      o.flippers = hold(0.22, 0.5, 2.3, 2.75, s);
      for (const at of CLAPS) o.clap = Math.max(o.clap, 1 - Math.min(1, Math.abs(s - at) / 0.13));
      o.grin = hold(0, 0.2, 2.6, 2.95, s);
      o.hz = Math.sin(s * 10) * 0.12 * hold(2.1, 2.25, 2.5, 2.8, s);
      o.hx = -0.12 * hold(0.4, 0.7, 1.7, 2.0, s);
    },
  },
  // A crocodile's death roll, up in the air: over and over along its length, then three snaps of its jaws.
  croc: {
    name: "Death Roll",
    time: 2.7,
    cues: [[0.28, "splash"], [1.42, "slam"], [2.3, "gold"]],
    pose(s, o) {
      about(o, 0, 0.95, 0);
      o.y = -0.05 * hold(0, 0.2, 0.22, 0.3, s) + 1.25 * hop(0.26, 1.42, s);
      o.rz = TAU * 2 * ease(0.26, 1.4, s);
      o.rx = -0.18 * hop(0.26, 1.42, s);
      wings(o, hold(0.1, 0.35, 2.3, 2.6, s), -0.35 - 0.7 * hold(1.45, 1.6, 2.2, 2.5, s));
      const snap = s > 1.55 && s < 2.45 ? Math.abs(Math.sin(((s - 1.55) / 0.3) * Math.PI)) : 0;
      o.hx = -0.6 * snap;
      o.hy = 0.25 * (Math.floor((s - 1.55) / 0.3) % 2 ? 1 : -1) * snap;
      o.y += 0.12 * snap;
    },
  },
  // The truck hops on its springs, front then back, and wags its trailer like a duck's tail, horn going, stacks smoking.
  bird: {
    name: "Tail-Feather Wag",
    time: 2.9,
    cues: [[0.15, "horn"], [0.2, "stacks"], [0.75, "stacks"], [1.3, "stacks"], [1.85, "stacks"], [2.45, "slam"]],
    pose(s, o) {
      const k = hold(0, 0.15, 1.95, 2.1, s);
      const beat = (s / 0.55) * Math.PI;
      const bounce = Math.sin(beat);
      // Up on one end, then the other.
      about(o, 0, 0, bounce > 0 ? -1.5 : 1.5);
      o.rx = -bounce * 0.2 * k;
      o.y = Math.abs(bounce) * 0.1 * k;
      o.wag = Math.sin(beat * 2) * 0.5 * hold(0.1, 0.3, 2.2, 2.6, s);
      o.hz = Math.sin(beat) * 0.35 * k;
      o.hx = -0.2 * k - 0.35 * hold(2.05, 2.2, 2.4, 2.6, s);
      o.y += 0.55 * hop(2.05, 2.45, s) + 0.14 * settle(2.45, 0.4, 2, s);
    },
  },
  // It rocks its wings like a pilot saluting, opens its bay, and rains gold instead of bombs.
  eagle: {
    name: "Golden Rain",
    time: 3,
    cues: [[1.35, "goldrain"], [1.6, "goldrain"], [1.85, "goldrain"], [2.1, "goldrain"]],
    pose(s, o) {
      about(o, 0, 0.9, 0);
      const rock = hold(0, 0.3, 0.9, 1.2, s);
      o.rz = Math.sin((s / 0.6) * TAU) * 0.55 * rock;
      const run = hold(1.05, 1.35, 2.3, 2.7, s);
      o.bay = run;
      o.rx = -0.3 * run;
      o.y = 0.7 * run;
      o.hx = -0.5 * run;
      wings(o, hold(0, 0.15, 2.5, 2.9, s), -0.3 * run + 0.12 * Math.sin(s * 9) * (1 - run));
    },
  },
  // Stomps on one track, then the other, and hoists its blade over its head with its trunk in the air.
  mammoth: {
    name: "Mammoth Stomp",
    time: 3,
    cues: [[0.5, "slam"], [1.0, "slam"], [1.5, "stacks"], [1.8, "stacks"], [2.42, "slam"]],
    pose(s, o) {
      const l = hop(0.05, 0.5, s);
      const r = hop(0.55, 1.0, s);
      const up = hold(1.12, 1.5, 2.2, 2.42, s);
      about(o, l > 0 ? -0.95 : r > 0 ? 0.95 : 0, 0, up > 0 ? -1.05 : 0);
      o.rz = 0.34 * l - 0.34 * r;
      o.rx = -0.32 * up;
      o.blade = 1.15 * up;
      o.hx = -0.1 * (l + r) - 0.5 * up;
      o.hz = -0.15 * l + 0.15 * r + Math.sin(s * 9) * 0.12 * up;
      o.y = 0.14 * settle(2.42, 0.45, 2, s);
    },
  },
  // Once round in its own tire smoke, then it sits up and howls at the moon.
  wolf: {
    name: "Moon Howl",
    time: 3,
    cues: [[0.15, "tires"], [0.35, "tires"], [0.55, "tires"], [0.75, "tires"], [1.45, "moon"], [1.8, "moon"], [2.15, "moon"]],
    pose(s, o) {
      const skid = hold(0, 0.15, 0.8, 1.0, s);
      const howl = hold(1.05, 1.4, 2.4, 2.75, s);
      about(o, 0, 0, s < 1.02 ? 0.8 : -0.8);
      o.ry = TAU * ease(0.02, 1.0, s);
      o.rz = -0.1 * skid;
      o.spin = 34 * skid;
      o.rx = -0.3 * howl;
      o.hx = -0.78 * howl + 0.2 * hold(1.0, 1.1, 1.1, 1.25, s);
      o.hz = Math.sin(s * 6.5) * 0.1 * howl;
      o.y = 0.08 * settle(2.7, 0.3, 1, s);
    },
  },
  // Its captain's salute: the bow comes up, the tail thrashes, and the deck gun fires three times into the air.
  sharkship: salute(),
  shark: salute(),
  // The whole flight rolls over as one.
  sharkjet: {
    name: "Flight Roll",
    time: 2.2,
    cues: [[1.35, "confetti"]],
    pose(s, o) {
      about(o, 0, 0.7, 0);
      o.rz = -0.35 * hold(0, 0.25, 0.25, 0.45, s) + TAU * ease(0.3, 1.3, s) + Math.sin((s - 1.35) * 11) * 0.3 * hold(1.35, 1.45, 1.7, 2.1, s);
      o.y = 0.5 * hop(0.3, 1.3, s);
    },
  },
  // Round on its rotor with its nose down, and a nod each side.
  sharkheli: {
    name: "Nod and Spin",
    time: 2.4,
    cues: [[1.4, "confetti"]],
    pose(s, o) {
      about(o, 0, 0.9, 0);
      o.ry = -TAU * ease(0.1, 1.3, s);
      o.rx = 0.3 * hold(0.05, 0.3, 1.1, 1.35, s) + Math.sin((s - 1.4) * 14) * 0.2 * hold(1.4, 1.5, 1.9, 2.2, s);
      o.y = 0.6 * hold(0.1, 0.7, 1.4, 2.2, s);
    },
  },
  // The bowl wobbles round like a coin about to fall, and the fish leaps out, over in the air and back in.
  goldfish: {
    name: "Fishbowl Leap",
    time: 2.8,
    cues: [[1.0, "splash"], [1.42, "bubbles"], [1.92, "splash"]],
    pose(s, o) {
      const wob = hold(0, 0.35, 0.8, 1.0, s) * 0.24 + hold(1.92, 2.0, 2.05, 2.7, s) * 0.16;
      o.rx = Math.cos(s * 9.5) * wob;
      o.rz = Math.sin(s * 9.5) * wob;
      o.hup = 1.95 * hop(1.0, 1.92, s);
      o.hx = -TAU * ease(1.08, 1.8, s);
      wings(o, hold(0.9, 1.0, 1.9, 2.1, s), Math.sin(s * 40) * 0.6);
      o.y = 0.1 * settle(1.92, 0.5, 2, s);
    },
  },
  // Round on its front wheel in tire smoke, then it stands on the pegs, twirls both pistols and shoots at the sky.
  panther: {
    name: "Pistol Twirl",
    time: 3,
    cues: [[0.15, "tires"], [0.4, "tires"], [0.65, "tires"], [0.9, "tires"], [2.0, "pistols"], [2.25, "pistols"]],
    pose(s, o) {
      const skid = hold(0, 0.15, 0.9, 1.1, s);
      about(o, 0, 0, 0.95);
      o.ry = -TAU * ease(0.02, 1.1, s);
      o.rz = 0.3 * skid;
      o.spin = 40 * skid;
      o.arms = hold(1.05, 1.35, 2.5, 2.85, s);
      o.twirl = TAU * 3 * ease(1.25, 1.95, s);
      o.hx = -0.4 * hold(1.8, 1.95, 2.35, 2.6, s);
      o.rx = -0.05 * (hop(2.0, 2.2, s) + hop(2.25, 2.45, s));
    },
  },
  // Two leaps like a dolphin's, nose up and nose down, its wings a blur.
  flyfish: {
    name: "Dolphin Leaps",
    time: 2.7,
    cues: [[0.4, "bubbles"], [0.85, "splash"], [1.35, "bubbles"], [1.75, "splash"]],
    pose(s, o) {
      about(o, 0, 1.05, 0);
      const leap = (a: number, b: number) => {
        const u = Math.max(0, Math.min(1, (s - a) / (b - a)));
        o.y += (1.15 + 0.35 * (a > 0.5 ? 1 : 0)) * hop(a, b, s);
        o.rx += u > 0 && u < 1 ? -0.95 * Math.cos(u * Math.PI) * Math.sin(Math.min(1, u * 5, (1 - u) * 5) * (Math.PI / 2)) : 0;
      };
      leap(0.05, 0.85);
      leap(0.9, 1.75);
      // The second one with a turn in it.
      o.ry = TAU * ease(0.98, 1.66, s) + Math.sin((s - 1.8) * 16) * 0.35 * hold(1.8, 1.9, 2.2, 2.6, s);
      wings(o, hold(0, 0.1, 2.3, 2.6, s), Math.sin(s * 42) * 0.55);
    },
  },
  // It rolls onto its back and hangs there, wings folded in, swinging, as a bat does; then lets go.
  bat: {
    name: "Hang Upside Down",
    time: 3.2,
    cues: [[2.65, "confetti"]],
    pose(s, o) {
      about(o, 0, 0.95, 0);
      const hang = hold(0.5, 0.8, 2.0, 2.3, s);
      o.rz = Math.PI * ease(0.05, 0.6, s) + Math.PI * ease(2.1, 2.65, s);
      o.rx = Math.sin((s - 0.6) * 4.4) * 0.24 * hang;
      o.y = 0.5 * hold(0, 0.6, 2.1, 2.8, s) - 0.12 * hang;
      o.hz = Math.sin((s - 0.6) * 4.4) * 0.3 * hang;
      wings(o, hold(0.3, 0.6, 2.75, 3.05, s), 1.25 * hang - 0.45 * hold(2.3, 2.5, 2.7, 2.95, s));
    },
  },
  // The robot, of course: snapping from one pose to the next on the beat, then its sword to the sky.
  frog: {
    name: "The Robot",
    time: 3.2,
    cues: [[2.45, "spark"], [2.6, "spark"]],
    pose(s, o) {
      robotAt(s, o.robot);
      o.y = 0.35 * hop(2.12, 2.42, s);
      o.hy = o.robot.look;
      o.hx = -0.25 * hold(2.3, 2.45, 2.8, 3.05, s);
    },
  },
  // Swaying side to side on its rotor, then a slow turn upward, all hearts.
  axolotl: {
    name: "Heart Twirl",
    time: 3,
    cues: [[0.35, "hearts"], [0.95, "hearts"], [1.6, "hearts"], [2.1, "hearts"], [2.5, "hearts"]],
    pose(s, o) {
      about(o, 0, 1.9, 0);
      const k = hold(0, 0.2, 1.1, 1.35, s);
      const way = Math.sin((s / 1.2) * TAU);
      o.x = way * 0.55 * k;
      o.rz = -Math.cos((s / 1.2) * TAU) * 0.3 * k;
      o.hz = -o.rz * 0.9 + Math.sin(s * 8) * 0.14 * hold(1.3, 1.5, 2.6, 2.9, s);
      o.ry = -TAU * ease(1.3, 2.6, s);
      o.y = 0.85 * hold(1.2, 1.9, 2.3, 2.95, s);
    },
  },
  // It stands on its tail with its burners lit, spins twice like a dancer, and tips back down.
  raven: {
    name: "Tail Stand",
    time: 3,
    cues: [[2.55, "confetti"]],
    pose(s, o) {
      about(o, 0, 0.9, -0.1);
      const up = hold(0.05, 0.6, 2.05, 2.5, s);
      o.rx = -(Math.PI / 2) * up + 0.22 * hold(2.35, 2.5, 2.5, 2.8, s);
      o.ry = TAU * 2 * ease(0.55, 2.1, s);
      o.y = 1.0 * up;
      o.burn = hold(0.05, 0.3, 2.0, 2.3, s);
      o.hx = 0.4 * up;
    },
  },
  // Lights going, it rises tall out of its roof, swaying as if to a flute, flips its cap spinning into the air and catches
  // it on its head; and the truck takes a bow on its springs.
  python: {
    name: "Hats Off",
    time: 3.2,
    cues: [[0.12, "siren"], [1.3, "gold"], [2.28, "confetti"], [2.3, "siren"]],
    pose(s, o) {
      o.beacon = s > 0.1 && s < 3.05 ? 1 : 0;
      o.tall = hold(0.15, 0.75, 2.35, 2.95, s) - 0.12 * hold(1.12, 1.26, 1.28, 1.42, s) - 0.25 * hold(2.2, 2.3, 2.34, 2.6, s);
      o.charm = Math.sin((s - 0.3) * 5.4) * 0.3 * hold(0.3, 0.7, 1.05, 1.3, s) + Math.sin((s - 2.4) * 9) * 0.16 * hold(2.35, 2.45, 2.7, 2.95, s);
      // A nod that throws it, and it's under it again as it comes down.
      o.hx = 0.34 * hold(1.1, 1.24, 1.26, 1.36, s) - 0.62 * hold(1.28, 1.42, 2.05, 2.28, s);
      o.capUp = 1.35 * hop(1.3, 2.28, s);
      o.capTurn = TAU * 3 * ease(1.3, 2.28, s);
      // The truck bounces as it stretches up, rocks from side to side with it, and dips its nose when the cap lands.
      about(o, 0, 0, -1.3);
      o.y = 0.2 * settle(0.15, 0.7, 2, s) + 0.24 * hop(2.32, 2.66, s) + 0.06 * settle(2.66, 0.4, 2, s);
      o.rx = 0.07 * hold(2.3, 2.45, 2.55, 2.85, s);
      o.rz = Math.sin((s - 0.3) * 5.4) * 0.1 * hold(0.3, 0.7, 1.05, 1.3, s);
      o.ry = Math.sin((s - 0.3) * 5.4 - 0.9) * 0.24 * hold(0.3, 0.7, 1.05, 1.3, s);
    },
  },
  // Over onto its helmet and round and round, a break-dancer in a tank.
  turtle: {
    name: "Headspin",
    time: 3.2,
    cues: [[0.1, "dust"], [0.62, "slam"], [0.95, "dust"], [1.35, "dust"], [1.75, "dust"], [2.72, "slam"]],
    pose(s, o) {
      about(o, 0, 0.75, 0);
      o.rz = Math.PI * ease(0.06, 0.6, s) + Math.PI * ease(2.15, 2.7, s);
      o.y = 1.2 * hop(0.06, 0.64, s) + 1.3 * hop(2.12, 2.72, s) + 0.16 * settle(2.72, 0.45, 2, s);
      o.ry = TAU * 3 * ease(0.5, 2.25, s);
      // It wobbles as it goes, the slower the more.
      o.rx = Math.sin(s * 7) * 0.09 * hold(0.7, 1.0, 1.9, 2.2, s);
    },
  },
  // Head banging to a beat of its own, a flare off one side and then the other.
  parrot: {
    name: "Headbanger",
    time: 2.9,
    cues: [[0.36, "flareL"], [0.72, "flareR"], [1.08, "flareL"], [1.44, "flareR"], [1.8, "flareL"], [2.16, "flareR"], [2.4, "flareL"], [2.4, "flareR"]],
    pose(s, o) {
      about(o, 0, 1.6, -0.2);
      const k = hold(0, 0.18, 2.2, 2.4, s);
      const beat = Math.sin((s / 0.36) * TAU - Math.PI / 2) * 0.5 + 0.5;
      o.rx = (0.42 * beat - 0.16) * k - 0.45 * hold(2.2, 2.4, 2.5, 2.85, s);
      o.y = 0.35 * (1 - beat) * k + 0.55 * hold(2.2, 2.45, 2.5, 2.85, s);
      o.hx = (0.95 * beat - 0.4) * k - 0.4 * hold(2.2, 2.4, 2.5, 2.8, s);
      o.rz = Math.sin((s / 1.44) * TAU) * 0.28 * k;
      o.hz = -o.rz * 0.8;
    },
  },
};

function salute(): Celebration {
  return {
    name: "Three-Gun Salute",
    time: 3.4,
    cues: [[0.1, "horn"], [0.8, "salute"], [1.5, "salute"], [2.2, "salute"], [2.75, "splash"]],
    pose(s, o) {
      const up = hold(0.1, 0.8, 2.2, 2.75, s);
      about(o, 0, 0, -1.5);
      o.rx = -0.19 * up + 0.07 * hold(2.6, 2.75, 2.75, 3.2, s);
      o.wag = Math.sin(s * 11) * 0.4 * hold(0.1, 0.4, 2.6, 3.1, s);
      o.gun = hold(0.1, 0.6, 2.5, 3.1, s);
      o.gunYaw = 0.7 * hold(0.9, 1.35, 1.6, 2.05, s) - 0.7 * hold(0, 0.4, 0.9, 1.35, s);
      // The captain takes it with their chin up.
      o.hx = -0.35 * up;
      wings(o, hold(0, 0.3, 2.7, 3.2, s), -0.45 + Math.sin(s * 11) * 0.3);
    },
  };
}

/** One under way: `t` seconds into it, or below 0 while it waits for a quiet moment. */
export interface Party {
  move: Celebration;
  t: number;
  /** Seconds it'll go on waiting, and how long it has been quiet for. */
  wait: number;
  quiet: number;
  /** How much of it shows: 1, running down to 0 if a fight cuts it short. */
  k: number;
  /** The next of its cues. */
  cue: number;
}

export function newParty(move: Celebration, now = false): Party {
  return { move, t: now ? 0 : -1, wait: PARTY_WAIT, quiet: 0, k: 1, cue: 0 };
}

/**
 * Move one on by `dt`. `calm` is whether its rider is out of any fight: it only starts once they are, and is cut short
 * if they aren't any more. Returns whether it goes on, and calls `cue` for whatever goes off.
 */
export function stepParty(p: Party, calm: boolean, dt: number, cue: (c: PartyCue) => void): boolean {
  if (p.t < 0) {
    p.quiet = calm ? p.quiet + dt : 0;
    p.wait -= dt;
    if (p.quiet >= PARTY_CALM) p.t = 0;
    return p.t === 0 || p.wait > 0;
  }
  p.t += dt;
  if (!calm || p.k < 1) p.k -= dt / PARTY_DROP;
  while (p.k >= 1 && p.cue < p.move.cues.length && p.move.cues[p.cue][0] <= p.t) cue(p.move.cues[p.cue++][1]);
  return p.k > 0 && p.t < p.move.time;
}

const half = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Where `p` has everything now, in `out`. */
export function poseOf(p: Party, out: PartyPose): PartyPose {
  Object.assign(out, ZERO);
  out.robot.clear();
  if (p.t < 0) return out;
  p.move.pose(Math.min(p.t, p.move.time), out);
  // Whole turns done are done: cut short, it goes back the short way.
  for (const a of ["rx", "ry", "rz", "hx", "whirl"] as const) out[a] = half(out[a]) * p.k;
  for (const a of ["x", "y", "z", "hy", "hz", "hup", "wings", "spin", "wag", "blade", "bay", "gun", "arms", "leap", "flippers", "clap", "grin", "burn"] as const) out[a] *= p.k;
  out.robot.k *= p.k;
  return out;
}

const turn = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const pivot = new THREE.Vector3();

/** Turn and shift `body`, already posed for its driving, as `o` says. */
export function moveBody(body: THREE.Object3D, o: PartyPose): void {
  turn.setFromEuler(euler.set(o.rx, o.ry, o.rz, "YXZ"));
  pivot.set(o.px, o.py, o.pz);
  body.position.sub(pivot).applyQuaternion(turn).add(pivot);
  body.position.x += o.x;
  body.position.y += o.y;
  body.position.z += o.z;
  body.quaternion.premultiply(turn);
}

/** The corners of a shape: the points of it that stick out the furthest, whichever way it's turned. */
const corners = new WeakMap<THREE.BufferGeometry, THREE.Vector3[]>();
const WAYS = 160;
export function cornersOf(geo: THREE.BufferGeometry): THREE.Vector3[] {
  let out = corners.get(geo);
  if (out) return out;
  const at = geo.getAttribute("position");
  const picked = new Set<number>();
  for (let w = 0; w < WAYS; w++) {
    // Spread evenly over a ball.
    const y = 1 - (2 * w + 1) / WAYS;
    const r = Math.sqrt(1 - y * y);
    const a = w * 2.399963;
    const [dx, dz] = [Math.cos(a) * r, Math.sin(a) * r];
    let best = -Infinity;
    let which = 0;
    for (let i = 0; i < at.count; i++) {
      const d = at.getX(i) * dx + at.getY(i) * y + at.getZ(i) * dz;
      if (d > best) {
        best = d;
        which = i;
      }
    }
    picked.add(which);
  }
  out = [...picked].map((i) => new THREE.Vector3().fromBufferAttribute(at, i));
  corners.set(geo, out);
  return out;
}

const corner = new THREE.Vector3();
const place = new THREE.Matrix4();
/** How far (m) the lowest of `points` is under the ground, with `body` posed as it is in `root` (which is in the world). Below 0, it's clear. */
export function under(points: readonly THREE.Vector3[], root: THREE.Object3D, body: THREE.Object3D, floor: (x: number, z: number) => number): number {
  root.updateMatrix();
  body.updateMatrix();
  place.multiplyMatrices(root.matrix, body.matrix);
  let most = -Infinity;
  for (const c of points) {
    corner.copy(c).applyMatrix4(place);
    most = Math.max(most, floor(corner.x, corner.z) - corner.y);
  }
  return most;
}

/**
 * Do the whole of it to a rig: `o` on top of the pose `body` is in, then up off the ground if any corner of it has gone
 * under. Standing on a slope a ride's far wheels are in it a little anyway, so that much is given back as the
 * celebration begins and ends (`t` of `time`), and on water, where they float in it, all the way through.
 */
export function celebrateBody(rig: { root: THREE.Object3D; body: THREE.Object3D; far: THREE.BufferGeometry }, o: PartyPose, t: number, time: number, afloat: boolean, floor: (x: number, z: number) => number): void {
  const points = cornersOf(rig.far);
  const was = Math.max(0, under(points, rig.root, rig.body, floor));
  moveBody(rig.body, o);
  const clear = afloat ? 0 : hold(0, 0.3, time - 0.35, time, t);
  const low = under(points, rig.root, rig.body, floor) - was * (1 - clear);
  if (low > 0) rig.body.position.y += low / Math.max(0.01, rig.root.scale.y);
}
