/**
 * How things sit on uneven ground: how a ride on wheels or tracks lies on the slope it's on, and how far the ring round
 * it has to float to clear the bumps. Only for the eye: where anyone is, and what they can climb, is the sim's business.
 */

/** The height of the ground at (x, z). */
export type Ground = (x: number, z: number) => number;

export interface Footing {
  /** How far nose down it is, and how far its left side is up (radians): a body's rotation about x and about z. */
  pitch: number;
  roll: number;
  /** How far up it sits, where the ground is higher round it than in the middle (m). */
  lift: number;
}

/** The steepest ground counts for: past this it's the edge of something (a cliff, a bridge), not a slope (rise over run). */
const STEEPEST = 0.6;

const capped = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/** How a ride lies at (x, z), `long` from its middle to its front wheels and `wide` to the ones on its left, facing `heading`. */
export function footing(ground: Ground, x: number, z: number, heading: number, long: number, wide: number, out: Footing): Footing {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const here = ground(x, z);
  const from = (dx: number, dz: number, far: number) => capped(ground(x + dx, z + dz) - here, far * STEEPEST);
  const [front, back] = [from(s * long, c * long, long), from(-s * long, -c * long, long)];
  // (A ride's left is +x when it faces +z.)
  const [left, right] = [from(c * wide, -s * wide, wide), from(-c * wide, s * wide, wide)];
  out.pitch = Math.atan2(back - front, 2 * long);
  out.roll = Math.atan2(left - right, 2 * wide);
  // Across a dip it rests on its ends. On a crest it rests on its middle.
  out.lift = Math.max(0, (front + back) / 2, (left + right) / 2);
  return out;
}

/** Ease `now` toward how a ride lies, `k` of the way (0 to 1). */
export function settle(now: Footing, to: Footing, k: number): void {
  now.pitch += (to.pitch - now.pitch) * k;
  now.roll += (to.roll - now.roll) * k;
  now.lift += (to.lift - now.lift) * k;
}

/** A hair over the ground, for a ring to lie clear of it (m). */
const CLEAR = 0.025;
const RIM = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as const);

/**
 * How far a ring `r` across from its middle has to float, tilted to the slope (its way up is `up`), for none of the
 * ground under its rim to come up through it: `most` at the most. Any higher than it needs and it hides the foot of
 * every wheel and track that stands on it.
 */
export function ringLift(ground: Ground, x: number, z: number, up: { x: number; y: number; z: number }, r: number, most: number): number {
  const here = ground(x, z);
  let bump = 0;
  for (const [a, b] of RIM) {
    const flat = here - ((up.x * a + up.z * b) * r) / up.y;
    bump = Math.max(bump, ground(x + a * r, z + b * r) - flat);
  }
  return Math.min(most, bump + CLEAR);
}
