/**
 * How the Mech Frog moves: a robot with weight. MechBody is its springs: it twists into a turn head first and its hips
 * and sword arm come round after, its chest pitches as it pulls away and stops, and its knees take a landing.
 * mechPose puts its joints where those and the moment want them: striding, swinging, the spinning smash, charging
 * behind the shield, and folding the same parts up into a frog that kicks off with its haunches. Only moves the rig's
 * joints, head and body, so the tests can pose it (main.ts calls it from animate()).
 */
import * as THREE from "three";
import { type AnimalRig, MECH } from "./critters";
import { type Spring, springTo } from "./feel";
import type { RobotPose } from "./robotdance";

/** Seconds a sword swing takes to look at, and the bash's lunge and recovery (the sim's charge lasts a bit less). */
export const SLASH_TIME = 0.4;
export const BASH_LOOK = 0.62;
/** The third hit's spin and smash: seconds to look at, how far through it the sword lands, and how high it jumps (m). */
export const SMASH_LOOK = 0.86;
export const SMASH_AT = 0.5;
export const SMASH_RISE = 1.25;

export interface MechPose {
  /** 0 standing to fight, 1 folded down as a frog (it may spring a touch past). */
  frog: number;
  /** How far through its stride it is (radians), and how hard it's striding (0 still, 1 flat out). */
  walk: number;
  stride: number;
  /** How far through a sword swing (0 to 1, or -1 for none), and which way it sweeps (1 from its right, -1 back). */
  slash: number;
  side: number;
  /** How far through the third hit's spin and smash, 0 to 1, or -1 for none. */
  smash: number;
  /** How far through a shield bash, 0 to 1, or -1 for none. */
  bash: number;
  /** How far off the ground it is in spirit: 0 on its feet, 1 in the air (eased), and how fast it's rising (m/s). */
  air: number;
  vy: number;
  /** Its springs: twist into a turn (radians, + is its left), the hips behind it, chest pitch, knees and trailing arm. */
  twist: number;
  hips: number;
  surge: number;
  dip: number;
  trail: number;
  /** Its shield up: 0 not, 1 braced behind it with the sword leveled past it (it may spring a touch past). */
  guard: number;
  /** Clock for its idle breathing. */
  t: number;
  /** Its celebration (see robotdance.ts), over all of the above. */
  robot?: RobotPose;
}

/** A Mech Frog standing still. */
export const MECH_STILL: MechPose = { frog: 0, walk: 0, stride: 0, slash: -1, side: 1, smash: -1, bash: -1, air: 0, vy: 0, twist: 0, hips: 0, surge: 0, dip: 0, trail: 0, guard: 0, t: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const ease = (a: number, b: number, v: number) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The robot's weight: springs that lag behind what it's doing, overshoot and settle. */
export class MechBody {
  readonly fold: Spring = { x: 0, v: 0 };
  private readonly twist: Spring = { x: 0, v: 0 };
  private readonly hips: Spring = { x: 0, v: 0 };
  private readonly surge: Spring = { x: 0, v: 0 };
  private readonly dip: Spring = { x: 0, v: 0 };
  private readonly trail: Spring = { x: 0, v: 0 };
  private readonly guard: Spring = { x: 0, v: 0 };
  private air = 0;
  private vy = 0;
  private walk = 0;

  /**
   * Move on by `dt`: turning at `turn` rad/s (+ is left), going at `speed` and speeding up by `accel`, rising at `vy`
   * if it's off the ground. Fills in `out` (not its swings).
   */
  step(m: { turn: number; speed: number; accel: number; vy: number; ground: boolean; frog: boolean; guard?: boolean }, dt: number, out: MechPose): MechPose {
    // (A frame of no time at all has no rates: NaN there.)
    const [turn, accel] = [m.turn || 0, m.accel || 0];
    springTo(this.fold, m.frog ? 1 : 0, dt, 210, 0.62);
    springTo(this.guard, m.guard ? 1 : 0, dt, 260, 0.55);
    // Head and chest lead the turn; the hips hang back and then swing through it; the sword arm is flung wide.
    springTo(this.twist, clamp(turn * 0.15, -0.75, 0.75), dt, 95, 0.42);
    springTo(this.hips, clamp(-turn * 0.1, -0.5, 0.5), dt, 60, 0.38);
    springTo(this.trail, clamp(-turn * 0.16 - this.twist.v * 0.05, -0.9, 0.9), dt, 38, 0.32);
    springTo(this.surge, clamp(accel * 0.02, -0.42, 0.42) + Math.min(1, Math.abs(m.speed) / 11) * 0.16 * Math.sign(m.speed), dt, 58, 0.38);
    // It comes down on its knees: the harder it lands the deeper they give, then they push it back up.
    if (m.ground && this.vy < -2) this.dip.v += Math.min(11, -this.vy * 0.75);
    this.vy = m.ground ? 0 : m.vy;
    springTo(this.dip, 0, dt, 170, 0.36);
    this.air += ((m.ground ? 0 : 1) - this.air) * Math.min(1, dt * 16);
    // Long, heavy strides, about as long as its feet cover on the ground.
    this.walk = (this.walk + m.speed * dt * 1.35) % (Math.PI * 2);
    out.frog = this.fold.x;
    out.walk = this.walk;
    out.stride = Math.min(1, Math.abs(m.speed) / 9);
    out.air = this.air;
    out.vy = m.vy;
    out.twist = this.twist.x;
    out.hips = this.hips.x;
    out.surge = this.surge.x;
    out.dip = clamp(this.dip.x, -0.25, 1);
    out.trail = this.trail.x;
    out.guard = this.guard.x;
    return out;
  }
}

/** How far out a bash's lunge is: a beat back first, out fast, held, and drawn back in. */
export function bashReach(u: number): number {
  return u < 0 ? 0 : u < 0.22 ? ease(0.04, 0.22, u) : 1 - ease(0.62, 1, u);
}

/** The body's height (m) and turn (radians) through the spinning smash. */
export function smashPath(u: number): { up: number; spin: number } {
  if (u < 0) return { up: 0, spin: 0 };
  const h = clamp((u - 0.1) / (SMASH_AT - 0.1), 0, 1);
  // Up quickly, hangs, and drops hard; one whole turn on the way.
  const up = u >= SMASH_AT ? 0 : Math.sin(Math.PI * Math.pow(h, 0.8)) * SMASH_RISE;
  return { up, spin: ease(0.06, SMASH_AT - 0.03, u) * Math.PI * 2 };
}

const hand = new THREE.Vector3();
const neckAt = new THREE.Vector3();
const turnTo = new THREE.Euler(0, 0, 0, "YXZ");

/** How far below its hip the lowest corner of a foot is, with the thigh at `a` and the shin bent back by `b`. */
function reach(a: number, b: number): number {
  const [c, s] = [Math.cos(a + b), Math.sin(a + b)];
  // The heel, and the toes out in front of it.
  const heel = MECH.shin * c - 0.2 * s;
  const toe = MECH.shin * c + 0.42 * s;
  return MECH.thigh * Math.cos(a) + Math.max(heel, toe);
}

export function mechPose(r: AnimalRig, s: MechPose): void {
  const m = r.mech;
  if (!m) return;
  // Folding, the legs tuck first, then the chest goes over and the arms come down, and last the shield swings onto its
  // back. (The chest and the shield overshoot a touch and lock.)
  const k = clamp(s.frog, 0, 1);
  const over = clamp(s.frog, -0.1, 1.12);
  const tuck = ease(0, 0.7, k);
  const bow = k > 0 && k < 1 ? ease(0.1, 0.9, k) : over;
  const stow = ease(0.25, 1, k);
  /** Mid-change its plates spread apart, then close up again. */
  const spread = Math.sin(Math.PI * k);
  const stand = 1 - bow;

  const lunge = bashReach(s.bash) * (1 - k);
  const slam = s.smash >= 0 ? 1 - k : 0;
  const rise = slam * ease(0.06, 0.22, s.smash) * (1 - ease(SMASH_AT - 0.18, SMASH_AT, s.smash));
  const down = slam * ease(SMASH_AT - 0.18, SMASH_AT, s.smash) * (1 - ease(0.76, 1, s.smash));
  const crouch = slam * ease(0, 0.08, s.smash) * (1 - ease(0.1, 0.2, s.smash));
  const swing = s.slash >= 0 ? ease(0, 0.14, s.slash) * (1 - ease(0.7, 1, s.slash)) * (1 - k) : 0;
  /** The sweep of a swing: drawn back past its shoulder first, through fast, and on round. */
  const sweep = (s.slash < 0.2 ? mix(0, -1, ease(0, 0.2, s.slash)) : mix(-1, 1, ease(0.2, 0.56, s.slash))) * s.side;

  const busy = Math.max(lunge, slam);
  /** Braced behind the shield (a bash or a smash takes over from it). */
  const guard = clamp(s.guard, 0, 1.1) * (1 - k) * (1 - busy);
  const stride = s.stride * (1 - busy) * (1 - s.air);
  const sin = Math.sin(s.walk);
  const breathe = Math.sin(s.t * 2.1) * (1 - s.stride);
  const sway = Math.sin(s.t * 1.05) * (1 - s.stride) * (1 - busy);
  const dance = (s.robot?.k ?? 0) * (1 - k);
  const knees = (s.robot?.knee ?? 0) * dance + 0.16 + 0.05 * breathe + Math.max(-0.12, s.dip) * 0.75 + crouch * 0.6 + down * 0.65 + swing * 0.18 + lunge * 0.2 + guard * 0.24;

  // The legs. Standing, they stride from the hip with the knee folding as the foot comes through, planted a step apart
  // when it's still; as a frog the thigh folds up beside it with the shin under.
  const kick = s.air * clamp(0.5 + s.vy * 0.075, 0, 1);
  let low = 0;
  for (const side of [1, -1]) {
    const leg = side > 0 ? m.legL : m.legR;
    const shin = side > 0 ? m.shinL : m.shinR;
    const at = s.walk + (side > 0 ? 0 : Math.PI);
    const apart = side > 0 ? -0.16 : 0.2;
    let hip = -Math.sin(at) * 0.78 * stride + apart * (1 - stride) - knees * 0.8 - 0.1 * stride;
    let knee = knees * 1.6 + Math.max(0, Math.cos(at + 0.35)) * 1.3 * stride + 0.16 * stride;
    // A lunge steps right through, left foot first; the smash lands in a wide split.
    hip = mix(hip, side > 0 ? -0.95 : 0.55, Math.max(lunge, down * 0.9));
    knee = mix(knee, side > 0 ? 0.95 : 0.4, Math.max(lunge, down * 0.9));
    // Off the ground they trail, or tuck up in the smash's spin.
    const loose = s.air * (1 - lunge);
    hip = mix(hip, side > 0 ? -0.75 - s.vy * 0.02 : 0.2 - s.vy * 0.02, loose);
    knee = mix(knee, side > 0 ? 1.15 : 0.75, loose);
    hip = mix(hip, side > 0 ? -1.25 : -0.5, rise);
    knee = mix(knee, side > 0 ? 1.7 : 1.3, rise);
    // The frog's: folded, or kicked out straight behind it.
    const dip = clamp(s.dip, -0.2, 0.6) * 0.3;
    hip = mix(hip, mix(-1.98 - dip, 0.75, kick), tuck);
    knee = mix(knee, mix(1.98 + dip, 0.3, kick), tuck);
    leg.rotation.set(hip, s.hips * stand + side * mix(0.12, mix(0.72, 0.16, kick), tuck), side * (0.07 * stand + 0.08 * spread));
    leg.position.set(side * (MECH.hipX + 0.12 * tuck + 0.08 * spread), MECH.hipY, 0);
    shin.rotation.x = knee;
    low = Math.max(low, reach(hip, knee));
  }
  // Its hips ride at whatever height keeps the lower foot on the ground (in the air, the height it left at).
  const flying = MECH.thigh + MECH.shin - 0.05 - 0.48 * tuck;
  const hipUp = mix(low, flying, Math.max(s.air, rise));
  r.body.position.y += hipUp - MECH.hipY;
  r.body.position.z = 0.42 * lunge - 0.34 * bow * (1 - 0.4 * kick);
  r.body.position.x = sin * 0.05 * stride + sway * 0.035 * stand;
  r.body.rotation.z += (-sin * 0.05 * stride - sway * 0.02) * stand;

  // The chest: squared off behind its shield, turning against the hips as it strides, winding up and through a swing.
  let pitch = 0.05 + s.surge + 0.16 * stride + breathe * 0.015 + clamp(s.dip, -0.3, 0.8) * 0.4 + Math.sin(s.walk * 2 + 0.6) * 0.035 * stride;
  let yaw = -0.22 * (1 - stride * 0.6) + sin * 0.2 * stride + s.twist;
  let roll = -s.twist * 0.22;
  yaw = mix(yaw, sweep * 0.72, swing);
  pitch += swing * 0.16;
  yaw = mix(yaw, -0.12 + sin * 0.1 * stride + s.twist * 0.5, guard);
  pitch += guard * 0.1;
  yaw = mix(yaw, 0.34, lunge);
  pitch = mix(pitch, 0.34, lunge);
  pitch = mix(pitch, -0.28, rise);
  yaw = mix(yaw, 0, rise);
  pitch = mix(pitch, 0.85, down);
  yaw = mix(yaw, 0.12, down);
  pitch = mix(pitch, 1.12 - 0.5 * kick + clamp(s.dip, -0.3, 0.6) * 0.12, bow);
  yaw = mix(yaw, s.twist * 0.5, k);
  roll *= stand;
  if (s.robot) yaw = mix(yaw, s.robot.yaw, dance);
  const torso = m.torso;
  torso.position.set(0, MECH.waist + 0.06 * spread, 0);
  torso.rotation.set(pitch, yaw, roll);

  // The head rides on the collar but keeps its eyes level, looking into the turn; as a frog it's out in front.
  turnTo.set(pitch, yaw, roll, "YXZ");
  neckAt.set(0, MECH.neck - 0.1 * spread - 0.04 * bow, 0.04).applyEuler(turnTo);
  r.head.position.set(neckAt.x, torso.position.y + neckAt.y + 0.2 * bow, neckAt.z + 0.06 * bow);
  r.head.rotation.y += s.twist * 0.75 + (sweep * 0.25 * swing - yaw * 0.1) * stand;
  r.head.rotation.x += pitch * 0.18 * stand - rise * 0.1 + down * 0.25 - 0.3 * kick * k;
  r.head.rotation.z += -s.twist * 0.18;

  // The sword arm: held ready beside it, swinging against its stride and dragged out behind in a turn. Its blade's tip
  // is set by how far over it leans, whatever the arm's doing.
  let aX = 0.2 - sin * 0.5 * stride + breathe * 0.03 - s.surge * 0.5;
  let aY = -0.25 + s.trail * 0.5;
  let aZ = -0.18 - Math.abs(s.trail) * 0.5 - 0.1 * stride - 0.2 * spread;
  let eX = -1.25 - sin * 0.22 * stride + breathe * 0.04;
  let tip = 0.42 + breathe * 0.05 + 0.35 * stride + s.surge * 0.6;
  let tipY = s.trail * 0.5;
  if (swing > 0) {
    // The arm comes round with the chest, and the blade lags it a little and whips through.
    const whip = (s.slash < 0.2 ? -1 : mix(-1.5, 1.1, ease(0.26, 0.64, s.slash))) * s.side;
    aX = mix(aX, -1.35 + 0.25 * s.side * sweep, swing);
    aY = mix(aY, sweep * 0.7 + 0.15, swing);
    aZ = mix(aZ, 0, swing);
    eX = mix(eX, -0.3, swing);
    tip = mix(tip, 1.62, swing);
    tipY = mix(tipY, whip * 0.75, swing);
  }
  if (guard > 0) {
    // The sword leveled out in front, past the shield's edge, jabbing a little with each step.
    aX = mix(aX, -0.95 - Math.abs(sin) * 0.12 * stride, guard);
    aY = mix(aY, 0.05, guard);
    aZ = mix(aZ, -0.05, guard);
    eX = mix(eX, -0.62, guard);
    tip = mix(tip, 1.5 + breathe * 0.02, guard);
    tipY = mix(tipY, -yaw + 0.06, guard);
  }
  if (lunge > 0) {
    aX = mix(aX, -1.62, lunge);
    aY = mix(aY, 0.02, lunge);
    aZ = mix(aZ, 0, lunge);
    eX = mix(eX, -0.12, lunge);
    tip = mix(tip, 1.55, lunge);
    tipY = mix(tipY, -yaw, lunge);
  }
  if (slam > 0) {
    // Up over its head through the spin, then all the way down in front.
    aX = mix(mix(aX, -2.75, rise), -1.55, down);
    aY = mix(aY, 0.3, rise + down);
    aZ = mix(aZ, 0, rise + down);
    eX = mix(mix(eX, -0.5, rise), -0.08, down);
    tip = mix(mix(tip, -0.5, rise), 1.95, down);
    tipY = mix(tipY, 0, rise + down);
  }

  // The shield arm: across its front, pulled in tight to swing, punched out ahead in a bash.
  let lX = -0.62 + sin * 0.14 * stride + breathe * 0.03 + s.surge * 0.25;
  let lY = -0.4 - s.trail * 0.2;
  let lZ = 0.16 + 0.2 * spread;
  let fX = -0.95 + breathe * 0.04 + s.dip * 0.2;
  lX = mix(lX, -1.12, guard);
  lY = mix(lY, -0.62, guard);
  fX = mix(fX, -0.5, guard);
  lX = mix(lX, -0.2, swing * 0.7);
  lX = mix(mix(lX, -1.75, lunge), -0.4, rise + down * 0.8);
  lY = mix(lY, -0.75, lunge);
  fX = mix(fX, -0.2, lunge);

  if (s.robot && dance > 0) {
    const r = s.robot;
    aX = mix(aX, r.armR, dance);
    aY = mix(aY, 0, dance);
    aZ = mix(aZ, r.outR, dance);
    eX = mix(eX, r.elbowR, dance);
    tip = mix(tip, r.tip, dance);
    tipY = mix(tipY, 0, dance);
    lX = mix(lX, r.armL, dance);
    lY = mix(lY, 0, dance);
    lZ = mix(lZ, r.outL, dance);
    fX = mix(fX, r.elbowL, dance);
  }

  // As a frog, front legs: straight down off the shoulders whatever the chest does, elbows out; thrown forward to leap.
  const paw = -pitch + mix(0.42, -0.95, kick);
  const wrist = mix(-0.84, -0.2, kick);
  m.armR.rotation.set(mix(aX, paw, bow), mix(aY, 0.3, bow), mix(aZ, -0.24, bow));
  m.armL.rotation.set(mix(lX, paw, bow), mix(lY, -0.3, bow), mix(lZ, 0.24, bow));
  m.foreR.rotation.x = mix(eX, wrist, bow);
  m.foreL.rotation.x = mix(fX, wrist, bow);
  // The blade slides back down into its hilt, up inside the forearm.
  const out = 1 - ease(0.05, 0.5, k);
  const blade = m.blade;
  blade.visible = out > 0.03;
  blade.scale.set(1, Math.max(0.03, out), 1);
  blade.rotation.set(tip - pitch * stand - aX - eX, tipY, 0);

  // The shield's held off the left fist; folding, it swings round its left side and settles on its back as a shell.
  const shield = m.shield;
  m.armL.updateMatrix();
  m.foreL.updateMatrix();
  hand.set(0, -MECH.fore, 0).applyMatrix4(m.foreL.matrix).applyMatrix4(m.armL.matrix);
  const [hx, hy, hz] = [hand.x - 0.12 - 0.14 * lunge, hand.y - 0.1, hand.z + 0.2];
  const round = Math.sin(Math.PI * stow);
  shield.position.set(mix(hx, 0, stow) + round * 0.75, mix(hy, 0.42, stow) + round * 0.1, mix(hz, -0.66, stow));
  // Raised, its wings open out: bigger, and squarer to the front.
  shield.scale.set(1 + 0.32 * guard, 1 + 0.22 * guard, 1);
  // It faces ahead whatever the chest is doing under it.
  shield.rotation.set(mix(-pitch * 0.75 - 0.25 * lunge, 0.1, stow), mix(-yaw * 0.6, Math.PI, stow), mix(0.04, 0, stow));
}
