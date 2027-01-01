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
 * The camera's fall. It only moves for a landing harder than `soft` (metres a second), wholly from `full` up. It hangs
 * back `hang` metres for each one you fall, never more than `most`, and lands on a spring at `hit` times your speed.
 */
const FALL = { soft: 4, full: 6.5, hang: 2.6, most: 1.08, stiff: 484, damp: 0.42, hit: 2, hardest: 17, letGo: 3, steady: 0.5 };
/**
 * The camera as you come down: it hangs back while you fall, so you drop through the picture, then comes down after
 * you, dips under its place with your springs and settles. A small bump doesn't move it, and it holds still for a
 * player who's shooting, or has just been, so what they're aiming at doesn't jump.
 */
export class Landing {
  /** How far over its place the camera is (metres; below 0 in the dip), and how fast that's changing. */
  readonly up: Spring = { x: 0, v: 0 };
  private fell = 0;
  private steady = 0;

  /** `vy` is how fast you're going up, `lands` how fast you'll come down, `down` whether you have. Returns how far over its place the camera is. */
  step(dt: number, vy: number, lands: number, down: boolean, shooting: boolean): number {
    const { up } = this;
    this.steady = shooting ? FALL.steady : Math.max(0, this.steady - dt);
    if (this.steady > 0) {
      up.x = Math.abs(up.x) > 0.001 ? up.x * Math.exp(-FALL.letGo * dt) : 0;
      up.v = this.fell = 0;
      return up.x;
    }
    const t = Math.min(1, Math.max(0, (lands - FALL.soft) / (FALL.full - FALL.soft)));
    if (!down && vy < 0 && t > 0) {
      const hard = t * t * (3 - 2 * t);
      this.fell = hard * lands;
      up.v = -vy * hard * FALL.hang * (1 - up.x / FALL.most);
      up.x = Math.min(FALL.most, up.x + up.v * dt);
      return up.x;
    }
    // (Landed: it comes down after you, and under.)
    if (this.fell > 0 && down) up.v = -Math.min(FALL.hardest, this.fell * FALL.hit);
    this.fell = 0;
    springTo(up, 0, dt, FALL.stiff, FALL.damp);
    return up.x;
  }

  reset(): void {
    this.up.x = this.up.v = this.fell = this.steady = 0;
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

/**
 * Props the camera comes right up against fade out (dithered, see dither.ts),
 * so a turn that swings the camera past a tree never fills the view with a
 * slab of it cut by the lens. A prop is taken as an upright capsule round its
 * trunk: from `y0` to `y1` up its middle, `r` round. `lensGap` is how far the
 * lens is from the outside of it, in metres (below 0 inside it).
 */
export function lensGap(ex: number, ey: number, ez: number, x: number, z: number, y0: number, y1: number, r: number): number {
  const dy = ey < y0 ? y0 - ey : ey > y1 ? ey - y1 : 0;
  return Math.hypot(ex - x, dy, ez - z) - r;
}
/** Wholly gone this close to the lens (metres); solid again from LENS_CLEAR. Both scale with the prop's `reach`. */
export const LENS_GONE = 0.8;
export const LENS_CLEAR = 3;
/** How faded a prop `gap` metres from the lens is: 1 gone, 0 solid. A big prop (`reach` over 1) starts fading further out. */
export function lensFade(gap: number, reach = 1): number {
  const t = Math.min(1, Math.max(0, (gap - LENS_GONE * reach) / ((LENS_CLEAR - LENS_GONE) * reach)));
  return 1 - t * t * (3 - 2 * t);
}
/** The same two sums for shaders (`foot` is the bottom of the trunk; y0 and y1 are up from it). */
export const LENS_GLSL = `
float lensGap(vec3 eye, vec3 foot, float y0, float y1, float r) {
  float dy = max(max(foot.y + y0 - eye.y, eye.y - foot.y - y1), 0.0);
  return length(vec3(eye.x - foot.x, dy, eye.z - foot.z)) - r;
}
float lensFade(float gap, float reach) { return 1.0 - smoothstep(${LENS_GONE.toFixed(2)} * reach, ${LENS_CLEAR.toFixed(2)} * reach, gap); }
`;

/**
 * A tree that comes between the camera and you ducks down out of the way, so nothing is ever over you. What has to stay
 * clear is the lane you're seen down: nothing wide at the lens, and SIGHT_WIDE each side of you at your end. `d` is how
 * far the trunk is from the line from the camera to you, `k` how far along that line (0 the camera, 1 you), `r` how far
 * out its crown reaches, and `back` how far behind you the camera is (m): 1 gone, 0 full size. It starts to shrink
 * SIGHT_EDGE out from the lane, and a meter or so ahead of you: one you're up against stands.
 */
export function sightFade(d: number, k: number, r: number, back: number): number {
  const ease = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  const lane = r + SIGHT_WIDE * Math.min(1, Math.max(0, k));
  return (1 - ease((d - lane) / SIGHT_EDGE)) * ease((k + 0.08) / 0.16) * (1 - ease(((k - 1) * back - 0.5) / 0.7));
}
export const SIGHT_WIDE = 1.1;
export const SIGHT_EDGE = 0.9;
/** The same sum for shaders. */
export const SIGHT_GLSL = `
float sightFade(float d, float k, float r, float back) {
  float lane = r + ${SIGHT_WIDE.toFixed(2)} * clamp(k, 0.0, 1.0);
  return (1.0 - smoothstep(lane, lane + ${SIGHT_EDGE.toFixed(2)}, d)) * smoothstep(-0.08, 0.08, k) * (1.0 - smoothstep(0.5, 1.2, (k - 1.0) * back));
}
`;

/**
 * How far the chase camera has settled into its driving view: 0 standing still or up in the air, 1 flat out along the
 * ground or the water. Driving, it drops in low and close and looks well up the road, so you sit in the lower third
 * of the view with the ground rushing past; standing or flying, it hangs back for a look round.
 */
export function chaseRun(speed: number, air: number): number {
  const ease = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  return ease((speed - 2) / 10) * (1 - ease((air - 3) / 5));
}
/** The view standing (at rest) and flat out: metres back, up, further ahead it looks, and how high it looks. */
export const CHASE_REST = { back: 9.5, up: 4.2, ahead: 0, look: 1.6 };
export const CHASE_FAST = { back: 6.9, up: 3.3, ahead: 6, look: 2 };
/**
 * How hard you're turning, 0 to 1, from how far your heading has swung ahead of the camera (radians). In a hard turn
 * the camera rises and hangs back by CHASE_TURN metres, so the whole curve you've carved stays in view.
 */
export function chaseTurn(lag: number): number {
  const t = Math.min(1, Math.max(0, (Math.abs(lag) - 0.15) / 0.65));
  return t * t * (3 - 2 * t);
}
export const CHASE_TURN = { back: 2.2, up: 1.9 };
/**
 * The camera's kick as Turbo starts: the view bursts open while the camera comes in, so the world rushes away at the
 * edges and you stay as big, then it settles a little wider than usual until Turbo ends. `s` is the kick's spring (0 none, about 1 at its height); returns it.
 */
export const SURGE = { back: -1.7, up: -0.45, fov: 17 };
export function surgeStep(s: Spring, dt: number, turbo: boolean, starting: boolean): number {
  if (starting) s.v = Math.max(s.v, 10);
  springTo(s, turbo ? 0.25 : 0, dt, 42, 0.62);
  return (s.x = Math.max(0, s.x));
}
/** Metres the camera slides toward the inside of a hard turn, so you swing out wide in the view. */
export const CHASE_SWING = 2.2;
/** Degrees the view widens flat out: a rush at the edges, while the camera coming in closer keeps you as big. */
export const CHASE_FOV = 12;
/** Streaks of air past the camera, 0 to 1: from three quarters of `top` speed up, and stronger on Turbo (kept faint: close to the lens they are wide). */
export function groundRush(speed: number, top: number, turbo: boolean): number {
  const t = Math.min(1, Math.max(0, (speed / Math.max(1, top) - 0.7) / 0.3));
  return t * (turbo ? 0.4 : 0.18);
}

/** The furthest a ride rocks back on its wheels as it pulls away, or dips its nose braking (radians). */
export const LEAN_MAX = 0.24;
/** How much dust the back wheels raise, 0 to 1: a haze at speed, thick pulling away hard or in a tight turn. */
export function wheelDust(speed: number, accel: number, turn: number): number {
  const run = Math.min(1, Math.max(0, (speed - 2) / 10));
  const work = Math.max(Math.min(1, Math.max(0, accel) / 18), Math.min(1, Math.abs(turn) / 2.6) * run);
  return Math.min(1, run * 0.45 + work * 0.55);
}

/** A hit freezes the animals in it for this long (seconds): seen, not simulated. */
export const HIT_FREEZE = 0.06;
/** Offline, your hits and knockouts hold the whole match this long. */
export const HIT_STOP = 0.045;
export const HIT_STOP_BIG = 0.075;
