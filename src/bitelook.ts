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

/** A bite on the screen: who it's for (-1 for nobody), seconds since the jaws opened and since they shut (below 0, they haven't), and where its ring holds. */
export interface BiteLook {
  to: number;
  t: number;
  shut: number;
  spot?: { x: number; z: number };
}

export interface BitePose {
  /** How wide the jaws are (see openJaws). */
  open: number;
  /** The bow up (radians), the whole ship up, and how far ahead of itself it is along its length (m). */
  pitch: number;
  lift: number;
  along: number;
}

/** A phone that never hears the jaws shut has them shut this long after they opened. */
const LOST = BITE.gape + BITE.surge / BITE.pace + 0.25;
/** How long the ship takes to settle once they have. */
const SETTLE = 0.95;

export const startBite = (to = -1): BiteLook => ({ to, t: 0, shut: -1 });

/** SNAP. */
export function shutJaws(b: BiteLook): void {
  if (b.shut < 0) b.shut = 0;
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
  if (b.shut < 0) return { open, pitch, lift, along };
  const s = b.shut;
  if (s >= SETTLE) return { open: 0, pitch: 0, lift: 0, along: 0 };
  // Shut in a blink, and everything it had up comes down: the bow slams in, and bobs up again.
  const bob = Math.exp(-5 * s) * Math.sin(11 * s);
  const calm = 1 - ease((s - 0.6) / (SETTLE - 0.62));
  return {
    open: Math.max(0, open * (1 - ease(s / 0.075)) + 0.1 * Math.sin(Math.PI * clamp((s - 0.08) / 0.16, 0, 1))),
    pitch: (pitch * (1 - ease(s / 0.13)) - 0.25 * bob) * calm,
    lift: (lift * (1 - ease(s / 0.13)) - 0.55 * bob) * calm,
    along: along * (1 - ease(s / 0.4)),
  };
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

/** The view of your own bite: how far back and up (m), how far round to the side of the bow it stands at the least and the most (radians), and where along the ship it looks. */
export const BITE_VIEW = { back: 10.5, up: 6.2, least: 0.66, most: 1.05, ahead: 5.6, look: 1.7 } as const;
/** Seconds to get there, to stay once the jaws are shut, and to get back; and how fast it may swing (radians a second). */
const VIEW_TIME = { there: 0.3, stay: 0.42, back: 0.6, swing: 2.6 } as const;

/**
 * From behind, a ship's jaws are on the far side of ten meters of ship. So for your own bite the picture slides round to
 * its side, lower and closer, and back once it's over. It stands on the side the bow turns away from, which makes the
 * fast swing of the bow something you see and not something that happens to the view. Only the picture moves: the way you
 * steer is never touched, and Reduce motion leaves it where it is.
 */
export class BiteCam {
  /** How far the view is the bite's, 0 to 1. */
  k = 0;
  private at = 0;
  private yaw = 0;
  private side = 0;
  private h = 0;
  private x = 0;
  private z = 0;

  reset(): void {
    this.k = this.at = 0;
  }

  /** Once a frame: your ship and its bite (if there's one), the way the view faces, which side there's room on (1 left, -1 right). */
  update(dt: number, bite: BiteLook | undefined, ship: { x: number; z: number; h: number }, camYaw: number, room: number, still: boolean): void {
    const on = !still && !!bite && bite.shut < VIEW_TIME.stay;
    if (still) this.at = 0;
    else if (on && this.at <= 0) {
      this.yaw = camYaw;
      this.side = 0;
      [this.x, this.z] = [ship.x, ship.z];
    }
    this.at = clamp(this.at + (on ? dt / VIEW_TIME.there : -dt / VIEW_TIME.back), 0, 1);
    this.k = ease(this.at);
    if (this.at <= 0) return;
    // (It trails the ship a little, so you see it lunge.)
    const near = Math.min(1, dt * 7);
    this.x += (ship.x - this.x) * near;
    this.z += (ship.z - this.z) * near;
    this.h = ship.h;
    const off = wrap(ship.h - this.yaw);
    if (!this.side && Math.abs(off) > 0.12) this.side = -Math.sign(off);
    if (!this.side && bite && bite.t > 0.08) this.side = room < 0 ? 1 : -1;
    if (!this.side) return;
    const goal = ship.h + this.side * clamp(-this.side * off, BITE_VIEW.least, BITE_VIEW.most);
    this.yaw = wrap(this.yaw + clamp(wrap(goal - this.yaw) * Math.min(1, dt * 9), -VIEW_TIME.swing * dt, VIEW_TIME.swing * dt));
  }

  /** Written into `eye`, which holds the usual view: `y` is how high the ship is, `zoom` how far back you like to be. */
  place(eye: DeckEye, y: number, zoom: number): void {
    if (this.k <= 0) return;
    const mix = (a: number, b: number) => a + (b - a) * this.k;
    eye.x = mix(eye.x, this.x - Math.sin(this.yaw) * BITE_VIEW.back * zoom);
    eye.y = mix(eye.y, y + BITE_VIEW.up * zoom);
    eye.z = mix(eye.z, this.z - Math.cos(this.yaw) * BITE_VIEW.back * zoom);
    eye.tx = mix(eye.tx, this.x + Math.sin(this.h) * BITE_VIEW.ahead);
    eye.ty = mix(eye.ty, y + BITE_VIEW.look);
    eye.tz = mix(eye.tz, this.z + Math.cos(this.h) * BITE_VIEW.ahead);
  }
}
