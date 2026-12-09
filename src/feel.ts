/**
 * Game feel helpers, kept pure so the tests can drive them:
 * - Trauma shake: the camera shakes by trauma squared, driven by smooth noise,
 *   so a small knock is a nudge and a big one a jolt, and it never buzzes.
 * - A kick: a springy push of the camera away from a hit, that settles back.
 * - Springs, for motion that overshoots and settles (lean, bank, squash).
 * - The stick's response curve.
 */

/** Smooth value noise in -1..1, one stream per seed. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i, seed);
  const b = hash(i + 1, seed);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

function hash(i: number, seed: number): number {
  let h = Math.imul(i ^ (seed * 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/** Metres the camera can move at full trauma, and how far it can roll (radians). */
export const SHAKE_MOVE = 1.1;
export const SHAKE_ROLL = 0.05;
/** Trauma fades by this much a second. */
export const TRAUMA_DECAY = 1.6;
/** How fast the shake wobbles (noise steps a second). */
const SHAKE_FREQ = 16;

export interface ShakeOffset {
  x: number;
  y: number;
  roll: number;
}

/** The camera's shake at `trauma` (0..1, scaled by the player's setting) at time `t`. */
export function shakeAt(trauma: number, t: number, out: ShakeOffset = { x: 0, y: 0, roll: 0 }): ShakeOffset {
  const k = Math.min(1, Math.max(0, trauma));
  const s = k * k;
  const n = t * SHAKE_FREQ;
  out.x = noise1(n, 1) * s * SHAKE_MOVE;
  out.y = noise1(n, 2) * s * SHAKE_MOVE * 0.8;
  out.roll = noise1(n, 3) * s * SHAKE_ROLL;
  return out;
}

/** A damped spring in one value: it chases `target`, overshoots a little and settles. */
export interface Spring {
  x: number;
  v: number;
}

/**
 * Move a spring on by `dt`. `stiff` is how hard it pulls (higher is quicker)
 * and `damp` is 0..1 of critical damping (below 1 overshoots).
 */
export function springTo(s: Spring, target: number, dt: number, stiff: number, damp: number): void {
  const w = Math.sqrt(stiff);
  const c = 2 * w * damp;
  // Small steps keep it steady when a frame runs long.
  let left = Math.min(dt, 0.1);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120);
    s.v += (-(s.x - target) * stiff - s.v * c) * h;
    s.x += s.v * h;
    left -= h;
  }
}

/** The camera's kick: a push away from a hit in x, y and z that springs back. */
export class Kick {
  readonly x: Spring = { x: 0, v: 0 };
  readonly y: Spring = { x: 0, v: 0 };
  readonly z: Spring = { x: 0, v: 0 };

  /** Push along (dx, dy, dz) (any length) with `power` metres a second. */
  push(dx: number, dy: number, dz: number, power: number): void {
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return;
    this.x.v += (dx / l) * power;
    this.y.v += (dy / l) * power;
    this.z.v += (dz / l) * power;
  }

  update(dt: number): void {
    springTo(this.x, 0, dt, 160, 0.45);
    springTo(this.y, 0, dt, 160, 0.45);
    springTo(this.z, 0, dt, 160, 0.45);
  }

  reset(): void {
    for (const s of [this.x, this.y, this.z]) {
      s.x = 0;
      s.v = 0;
    }
  }
}

/**
 * The stick's response: past the dead zone, a gentle curve so a small push
 * gives a fine, slow touch and a full push is still full speed.
 */
export const STICK_CURVE = 1.3;
export function stickResponse(mag: number): number {
  const m = Math.min(1, Math.max(0, mag));
  return Math.pow(m, STICK_CURVE);
}

/** A hit freezes the animals in it for this long (seconds): seen, not simulated. */
export const HIT_FREEZE = 0.06;
/** Offline, your hits and knockouts hold the whole match this long. */
export const HIT_STOP = 0.045;
export const HIT_STOP_BIG = 0.075;
