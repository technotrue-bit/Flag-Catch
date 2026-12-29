/**
 * How the Stealth Eagle's wingtips answer the way it flies: like a plane's, never a bird's.
 *
 * Climbing, the back edge of each wingtip tips up, as a flying wing's flaps do to bring its nose up, and the tips bend
 * up under the load. Diving, the back edge tips down and the tips ease down with it, by less. Level, they settle.
 * Both ride springs, so they give a touch past where they're going and never jump. Only the look: how it flies is sim.ts.
 */
import { type Spring, springTo } from "./feel";

export interface WingFlex {
  /** How far the tips are bent up (radians; under 0, down). */
  bend: Spring;
  /** How far their back edge is tipped up (radians; under 0, down). */
  tilt: Spring;
}

export const newFlex = (): WingFlex => ({ bend: { x: 0, v: 0 }, tilt: { x: 0, v: 0 } });

export const FLEX = {
  /** Going up or down slower than this (m/s) is just riding the air over the ground: the tips hold still. */
  still: 1,
  /** Climbing and diving this fast (m/s) bends them all the way. */
  climb: 6.5,
  dive: 10,
  /** All the way (radians). */
  climbBend: 0.15,
  climbTilt: 0.3,
  diveBend: 0.13,
  diveTilt: 0.24,
  /** Set down, they droop this far. */
  rest: 0.15,
  /** The springs: about a third of a second to get there, with a little give. */
  stiff: 85,
  damp: 0.6,
} as const;

const ease = (a: number, b: number, v: number): number => {
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Where the tips are headed for a climb rate of `vy` m/s (under 0, a dive). */
export function flexFor(vy: number): { bend: number; tilt: number } {
  const up = ease(FLEX.still, FLEX.climb, vy);
  const down = ease(FLEX.still, FLEX.dive, -vy);
  return { bend: up * FLEX.climbBend - down * FLEX.diveBend, tilt: up * FLEX.climbTilt - down * FLEX.diveTilt };
}

/** Move `f` on by `dt` seconds toward how a climb rate of `vy` has the tips, or how they rest when it's `down`. */
export function stepFlex(f: WingFlex, vy: number, down: boolean, dt: number): void {
  const to = flexFor(down ? 0 : vy);
  springTo(f.bend, down ? -FLEX.rest : to.bend, dt, FLEX.stiff, FLEX.damp);
  springTo(f.tilt, to.tilt, dt, FLEX.stiff, FLEX.damp);
}
