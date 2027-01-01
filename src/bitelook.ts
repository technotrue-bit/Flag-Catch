/**
 * How the Shark Carrier's bite looks (see bite.ts for what it does), worked out from nothing but how long it has been
 * going: how wide the jaws are and how the ship rears, lunges and slams down with them; the ring on the water round
 * whoever it's for; and the view of your own, which slides round to the ship's side to see into its mouth. Plain
 * numbers, drawn by main.ts.
 */
import { BITE } from "./bite";
import type { DeckEye } from "./deckcam";

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** 0 to 1, easing in and out. */
const ease = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** A bite on the screen: who it's for (-1 for nobody), seconds since the jaws opened and since they shut (below 0, they haven't), whether on anybody, and where its ring holds. */
export interface BiteLook {
  to: number;
  t: number;
  shut: number;
  caught?: boolean;
  spot?: { x: number; z: number };
}

export interface BitePose {
  /** How wide the jaws are (see openJaws). */
  open: number;
  /** The bow up (radians), the whole ship up, and how far ahead of itself it is along its length (m). */
  pitch: number;
  lift: number;
  along: number;
  /** How far it heels over (radians). */
  roll: number;
}

/** A phone that never hears the jaws shut has them shut this long after they opened. */
const LOST = BITE.gape + BITE.surge / BITE.pace + 0.25;
/**
 * How long the jaws are seen shut before anything else happens (s): teeth on teeth, the bow still up. Only then does it slam
 * down, and the water and whoever was in them go up. (All at once, it's a muddle and nobody sees the bite.)
 */
export const CLAMP = 0.15;
/** How long the ship takes to settle once they have shut. */
const SETTLE = 0.95 + CLAMP;

export const startBite = (to = -1): BiteLook => ({ to, t: 0, shut: -1 });

/** SNAP, on somebody if it `caught` them. */
export function shutJaws(b: BiteLook, caught = false): void {
  if (b.shut >= 0) return;
  b.shut = 0;
  b.caught = caught;
}

/** One frame of it. Says false once it's over. */
export function stepBite(b: BiteLook, dt: number): boolean {
  b.t += dt;
  if (b.shut >= 0) b.shut += dt;
  else if (b.t > LOST) b.shut = 0;
  return b.shut < SETTLE;
}

export function bitePose(b: BiteLook): BitePose {
  const t = b.shut < 0 ? b.t : b.t - b.shut;
  // Open: up it rears, drawing back. Then it goes, leveling out and leaning into it.
  const go = Math.max(0, t - BITE.gape);
  const open = ease(t / 0.2) + 0.07 * Math.sin(Math.PI * clamp((t - 0.13) / 0.24, 0, 1)) + (t > 0.3 ? 0.018 * Math.sin(t * 46) : 0);
  const pitch = 0.27 * ease(t / 0.32) - 0.13 * ease(go / 0.3);
  const lift = 0.5 * ease(t / 0.32) - 0.2 * ease(go / 0.3);
  const along = -0.8 * ease(t / 0.36) + 1.3 * ease(go / 0.17);
  if (b.shut < 0) return { open, pitch, lift, along, roll: 0 };
  const s = b.shut;
  if (s >= SETTLE) return { open: 0, pitch: 0, lift: 0, along: 0, roll: 0 };
  // Shut in a blink, with a jerk of the head, and held so. Then everything it had up comes down: the bow slams in, and bobs
  // up again, and the ship rocks, and chews once.
  const d = Math.max(0, s - CLAMP);
  const bob = Math.exp(-5 * d) * Math.sin(11 * d);
  const down = 1 - ease(d / 0.13);
  const chew = Math.sin(Math.PI * clamp((d - 0.34) / 0.22, 0, 1));
  const calm = 1 - ease((s - 0.72) / (SETTLE - 0.74));
  return {
    open: Math.max(0, open * (1 - ease(s / 0.07)) + 0.1 * Math.sin(Math.PI * clamp((d - 0.05) / 0.16, 0, 1)) + 0.24 * chew),
    pitch: (pitch * down + 0.05 * Math.sin(Math.PI * clamp(s / CLAMP, 0, 1)) - 0.25 * bob + 0.04 * chew) * calm,
    lift: (lift * down - 0.55 * bob) * calm,
    along: along * (1 - ease(d / 0.4)),
    roll: 0.1 * Math.exp(-3.2 * d) * Math.sin(8.5 * d) * calm,
  };
}

/**
 * Whether what just happened at (x, z) is the doing of these jaws: they've only now shut, right there. `late`: you hear of it
 * from another phone. A guest's own ship bites at once, and the host says on whom a moment after.
 */
export const inJaws = (b: BiteLook | undefined, x: number, z: number, late = false): boolean =>
  !!b?.spot && b.shut >= 0 && b.shut < (late ? 0.5 : 0.05) && Math.hypot(x - b.spot.x, z - b.spot.z) < BITE.width + 2;

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** How fast somebody goes up out of the jaws (m/s), and is pulled down again (m/s²). */
const TOSS = { up: 16, down: 26 } as const;

/**
 * Where somebody knocked out in the jaws is drawn, `t` seconds after they shut, and how big (0 to 1): gulped down from where
 * they were (`from`) into the mouth (`jaws`), out of sight while you see it shut, then thrown up high as the bow slams, to
 * come down at `to`.
 */
export function tossed(t: number, from: Spot, jaws: Spot, to: Spot): Spot & { size: number; down: boolean } {
  if (t < CLAMP) {
    const in_ = ease(t / 0.06);
    return { x: from.x + (jaws.x - from.x) * in_, y: from.y + (jaws.y - from.y) * in_, z: from.z + (jaws.z - from.z) * in_, size: t < 0.06 ? 1 - 0.35 * in_ : 0, down: false };
  }
  const s = t - CLAMP;
  const far = (TOSS.up + Math.sqrt(Math.max(0, TOSS.up ** 2 + 2 * TOSS.down * (jaws.y - to.y)))) / TOSS.down;
  if (s >= far) return { x: to.x, y: to.y, z: to.z, size: 1, down: true };
  const k = s / far;
  return { x: jaws.x + (to.x - jaws.x) * k, y: jaws.y + TOSS.up * s - (TOSS.down / 2) * s * s, z: jaws.z + (to.z - jaws.z) * k, size: Math.min(1, 0.25 + s / 0.08), down: false };
}

/**
 * The ring that says who a bite is for, and where the jaws will shut: round them while the bow still follows, then fixed,
 * which is the moment to get out of it. Nothing once the jaws are shut.
 */
export function biteRing(b: BiteLook, ship: { x: number; z: number; h: number }, prey: { x: number; z: number } | null): { x: number; z: number; r: number } | null {
  if (b.shut >= 0) return null;
  const fx = Math.sin(ship.h);
  const fz = Math.cos(ship.h);
  const follow = b.t < BITE.mark;
  if (follow || !b.spot) {
    const far = clamp(prey ? (prey.x - ship.x) * fx + (prey.z - ship.z) * fz : 0, BITE.jaws + BITE.hop, BITE.jaws + BITE.surge);
    const spot = follow && prey ? { x: prey.x, z: prey.z } : { x: ship.x + fx * far, z: ship.z + fz * far };
    if (!follow) b.spot = spot;
    // It closes in on them as it comes.
    return { ...spot, r: BITE.width + 2.2 * (1 - ease(b.t / BITE.mark)) };
  }
  return { ...b.spot, r: BITE.width };
}

/**
 * The view of your own bite: how far off it stands at the least and the most and how far up (m), how far round from the
 * ship's stern to its side (radians; less on a narrow screen), how far over the water it looks, how far to the side of the
 * picture away from the thumb's buttons it all stands (a share of half its width), and how much nearer it gets as the jaws
 * shut on somebody (a share of how far off it is).
 */
export const BITE_VIEW = { near: 11, far: 22, up: 3.9, round: 1.32, narrow: 0.92, look: 2, aside: 0.2, punch: 0.34 } as const;
/** Seconds to get there, to stay once the jaws are shut (longer with somebody flying out of them), and to get back. */
const VIEW_TIME = { there: 0.42, stay: 0.62 + CLAMP, missed: 0.28, back: 0.6 } as const;

/**
 * The side of the ship to see its bite from, 1 its left and -1 its right: the one that turns the view the least (a ship
 * turning left shows you its left side), or the other when that's ashore and not much farther round. `toward` is how far to
 * the left of the view its prey is (radians), `left` and `right` how much sea there is on each side (m).
 */
export function viewSide(toward: number, left: number, right: number): number {
  const cost = (side: number, sea: number) => Math.abs(toward - side * BITE_VIEW.round) + (sea < 3 ? 0.8 : 0) - Math.min(20, sea) * 0.004;
  return cost(1, left) <= cost(-1, right) ? 1 : -1;
}

/**
 * From behind, a ship's jaws are on the far side of ten meters of deck. So for your own bite the picture goes round to its
 * side, low over the water, with the jaws and whoever they're for both in it. There it holds still while the ship goes, so
 * you see it cross the picture. As the jaws shut on somebody it punches in on them, and out again as the water goes up; and
 * then it goes back. Only the picture moves: the way you steer is never touched, and Reduce motion leaves it where it is.
 */
export class BiteCam {
  /** How far the view is the bite's, 0 to 1. */
  k = 0;
  private at = 0;
  private side = 1;
  /** What it takes in: the middle of it, how long it is (m) and which way it lies. */
  private x = 0;
  private z = 0;
  private long = 0;
  private yaw = 0;
  /** How far it has punched in on the jaws, 0 to 1. */
  private in_ = 0;

  reset(): void {
    this.k = this.at = this.in_ = 0;
  }

  /** Once a frame: your ship and its bite, if there's one; its ring (see biteRing); and the side to see it from (see viewSide). */
  update(dt: number, bite: BiteLook | undefined, ship: { x: number; z: number }, ring: { x: number; z: number } | null, side: number, still: boolean): void {
    if (still) this.at = 0;
    const on = !still && !!bite && bite.shut < (bite.caught ? VIEW_TIME.stay : VIEW_TIME.missed) && (this.at > 0 || !!ring);
    if (on && ring && bite.t < BITE.gape) {
      const yaw = Math.atan2(ring.x - ship.x, ring.z - ship.z);
      const far = clamp(Math.hypot(ring.x - ship.x, ring.z - ship.z), BITE.jaws + BITE.hop, BITE.jaws + BITE.surge);
      // (It follows them gently till the ship goes, and stands still from then on.)
      const near = this.at > 0 ? Math.min(1, dt * 16) : 1;
      if (this.at <= 0) this.side = side;
      this.yaw += wrap(yaw - this.yaw) * near;
      this.long += (far - BITE.jaws - this.long) * near;
      const mid = (far + BITE.jaws) / 2;
      this.x += (ship.x + Math.sin(yaw) * mid - this.x) * near;
      this.z += (ship.z + Math.cos(yaw) * mid - this.z) * near;
    }
    this.at = clamp(this.at + (on ? dt / VIEW_TIME.there : -dt / VIEW_TIME.back), 0, 1);
    this.k = ease(this.at);
    this.in_ = bite?.caught && bite.shut >= 0 ? ease(bite.shut / 0.11) * (1 - ease((bite.shut - CLAMP) / 0.36)) : 0;
  }

  /**
   * Written into `eye`, which holds the usual view: `y` is how high the ship is, `zoom` how far back you like to be, `wide`
   * half the width of the picture over how far off it is, `hand` the side the buttons are on (1 the right, -1 the left).
   */
  place(eye: DeckEye, y: number, zoom: number, wide: number, hand: number): void {
    if (this.k <= 0) return;
    const mix = (a: number, b: number) => a + (b - a) * this.k;
    const narrow = clamp((0.6 - wide) / 0.3, 0, 1);
    const round = BITE_VIEW.round + (BITE_VIEW.narrow - BITE_VIEW.round) * narrow;
    // Far enough off to have both ends of it in the picture, and on a wide one in the middle half, clear of the buttons.
    const half = this.long / 2 + 1.5;
    const off = clamp((half * Math.sin(round)) / Math.min(0.46, wide * 0.85) + half * Math.cos(round), BITE_VIEW.near, BITE_VIEW.far) * zoom * (1 - BITE_VIEW.punch * this.in_);
    // Round it on an arc, the short way, never through the ship. (Out to its left you look back to the right.)
    const from = Math.atan2(eye.tx - eye.x, eye.tz - eye.z);
    const yaw = from + wrap(this.yaw - this.side * round - from) * this.k;
    const away = mix(Math.hypot(eye.tx - eye.x, eye.tz - eye.z), off);
    // (On a narrow screen the buttons are all at the bottom.)
    const aside = hand * BITE_VIEW.aside * (1 - narrow) * wide * off * this.k;
    // (The jaws shut at the far end of it.)
    const on = this.long * 0.42 * this.in_;
    eye.tx = mix(eye.tx, this.x + Math.sin(this.yaw) * on) - Math.cos(yaw) * aside;
    eye.ty = mix(eye.ty, y + BITE_VIEW.look);
    eye.tz = mix(eye.tz, this.z + Math.cos(this.yaw) * on) + Math.sin(yaw) * aside;
    eye.x = eye.tx - Math.sin(yaw) * away;
    eye.y = mix(eye.y, y + BITE_VIEW.up * zoom);
    eye.z = eye.tz - Math.cos(yaw) * away;
  }
}
