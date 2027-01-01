/**
 * How a ride's body moves over its wheels: its nose dips as it brakes and lifts as it pulls away or Turbo kicks in, it
 * rolls to the outside of a turn, and a landing or a bump drops it onto its springs, to come back up past level and
 * settle. The driver goes along, head a beat behind. The wheels stay on the ground under it (see plant).
 *
 * It's all worked out from how a ride is seen to move, so every rider on every phone has it with nothing sent. Only for
 * the eye: where anyone is, and what hits them, is the sim's business.
 */
import type * as THREE from "three";
import { type Spring, springTo } from "./feel";

/** What a ride is like on its springs. */
export interface Build {
  /** From its middle out to its wheels, across and along, and how far its body can come down before a fender meets a tire (m). */
  wide: number;
  long: number;
  room: number;
  /** How far it leans, and how hard its springs pull, next to a light kart's. */
  lean: number;
  quick: number;
}
export const KART: Readonly<Build> = { wide: 0.86, long: 0.7, room: 0.09, lean: 1, quick: 1 };
/** A truck or a tank: it leans less and takes its time. */
export const HEAVY: Readonly<Build> = { wide: 0.8, long: 1, room: 0.08, lean: 0.55, quick: 0.5 };
/** A long patrol truck: soft springs for its weight, close arches. */
export const PATROLLER: Readonly<Build> = { wide: 0.8, long: 1.3, room: 0.06, lean: 0.8, quick: 0.6 };

/** `like` a kart or something heavy, standing on these wheels. */
export function buildOf(wheels: readonly THREE.Object3D[], like: Readonly<Build>): Build {
  const b = { ...like, wide: 0, long: 0 };
  for (const w of wheels) {
    b.wide = Math.max(b.wide, Math.abs(w.position.x));
    b.long = Math.max(b.long, Math.abs(w.position.z));
  }
  return b;
}

/** How a ride is seen to move this frame. */
export interface Motion {
  /** Along the ground (m/s, below 0 backing up), and turning (radians a second, above 0 to its left). */
  speed: number;
  turn: number;
  /** How high it is (m), how fast it's rising (m/s; 0 in the air if that isn't known), and how far nose down the ground has it (radians). */
  y: number;
  vy: number;
  slope: number;
  ground: boolean;
  turbo: boolean;
  /** Stunned or over on its side: the springs let go. */
  limp: boolean;
}

/** The furthest it noses down braking, lifts pulling away and rolls in a turn (radians), for a kart. */
const DIP = 0.19;
const SQUAT = 0.15;
const ROLL = 0.24;
/** Radians a m/s² of braking or pulling away, and of cornering. */
const PER_PUSH = 0.0058;
const PER_SIDE = 0.0045;
/** Turbo: how hard the nose is thrown up as it starts (radians a second), and how far up it stays. */
const KICK = 2.2;
const HIGH = 0.05;
/** How much of a drop, or of the ground coming up under it, its springs take (m/s for each m/s). */
const DROP = 0.42;
const BUMP = 0.3;
/** The furthest down it goes, and up (m), and how far its wheels hang in the air. */
const LOW = 0.17;
const TALL = 0.15;
const HANG = 0.07;
/** In the air the whole of it noses up as it rises and down as it falls. */
const PER_RISE = 0.024;
const NOSE = 0.24;

const clamp = (x: number, most: number) => (x > most ? most : x < -most ? -most : x);
/** Hold a spring to between `low` and `high`: there it has hit its stop. */
function stopAt(s: Spring, low: number, high: number): void {
  if (s.x > high) {
    s.x = high;
    if (s.v > 0) s.v = 0;
  } else if (s.x < low) {
    s.x = low;
    if (s.v < 0) s.v = 0;
  }
}

export class Suspension {
  /** The body over the wheels: how far nose down, and left side up (radians). */
  readonly pitch: Spring = { x: 0, v: 0 };
  readonly roll: Spring = { x: 0, v: 0 };
  /** And how far up off them (m). */
  up = 0;
  /** The driver's head: how far nodded forward, and tipped to its right. */
  readonly nod: Spring = { x: 0, v: 0 };
  readonly sway: Spring = { x: 0, v: 0 };
  /** Wheels and all, in the air: how far nose down. */
  air = 0;
  /** How far its front wheels are turned to its left (radians). */
  steer = 0;
  private readonly rise: Spring = { x: 0, v: 0 };
  /** Speeding up and cornering (m/s²), smoothed. */
  private push = 0;
  private side = 0;
  private was: Motion | null = null;
  private climb = 0;
  private tilting = 0;

  /** From rest, wherever it is next seen. */
  reset(): void {
    for (const s of [this.pitch, this.roll, this.nod, this.sway, this.rise]) s.x = s.v = 0;
    this.up = this.air = this.steer = this.push = this.side = this.climb = this.tilting = 0;
    this.was = null;
  }

  /** `still`: with Reduce motion it leans half as far, and settles without swinging. */
  step(m: Motion, b: Readonly<Build>, dt: number, still = false): void {
    if (!(dt > 0)) return;
    const was = (this.was ??= { ...m });
    // Put down somewhere else (a respawn, a new round): that's no bump.
    const jumped = Math.abs(m.y - was.y) > 2.5;
    // A replay knows where everybody was, not how fast they were falling.
    const vy = m.vy === 0 && !m.ground && !jumped ? (m.y - was.y) / dt : m.vy;
    const lean = b.lean * (still ? 0.5 : 1);
    const damp = still ? 1 : 0;
    const k = 1 - Math.exp(-dt * 13);
    this.push += ((m.limp ? 0 : clamp((m.speed - was.speed) / dt, 160)) - this.push) * k;
    const turn = m.limp ? 0 : clamp(m.turn, 6);
    this.side += (clamp(m.speed * turn, 80) - this.side) * k;

    // Springs feel how fast the ground under them starts to come up or fall away, not how high it is.
    const on = m.ground && was.ground && !jumped;
    const climb = on ? (m.y - was.y) / dt : 0;
    if (on) this.rise.v -= clamp(climb - this.climb, 5) * BUMP * lean;
    this.climb = climb;
    const tilting = on ? clamp((m.slope - was.slope) / dt, 4) : 0;
    if (on) this.pitch.v -= (tilting - this.tilting) * 0.4 * lean;
    this.tilting = tilting;
    if (m.ground && !was.ground && !jumped) {
      const fall = Math.min(14, Math.max(0, -was.vy));
      this.rise.v = Math.min(this.rise.v, 0) - fall * DROP * lean;
      // It comes down nose first, and its weight goes on over its front wheels.
      this.pitch.v += this.air * 7 * lean;
      this.nod.v += fall * 0.16 * lean;
    }
    const turbo = m.turbo && !m.limp;
    if (turbo && !was.turbo) {
      this.pitch.v -= KICK * lean;
      this.nod.v -= KICK * lean;
    }

    const pull = this.push * PER_PUSH;
    const pitchTo = (pull > SQUAT ? -SQUAT : pull < -DIP ? DIP : -pull) - (turbo ? HIGH : 0);
    const rollTo = clamp(this.side * PER_SIDE, ROLL);
    springTo(this.pitch, pitchTo * lean, dt, 88 * b.quick, damp || 0.36);
    springTo(this.roll, rollTo * lean, dt, 84 * b.quick, damp || 0.4);
    springTo(this.rise, m.ground ? 0 : HANG * lean, dt, 170 * b.quick, damp || 0.22);
    stopAt(this.pitch, -(SQUAT + HIGH + 0.06), DIP + 0.05);
    stopAt(this.roll, -ROLL - 0.05, ROLL + 0.05);
    stopAt(this.rise, -LOW, TALL);
    // Leaning, it comes up off the wheels on one side rather than down onto the tires on the other.
    this.up = this.rise.x + Math.max(0, Math.abs(this.roll.x) * b.wide + Math.abs(this.pitch.x) * b.long - b.room);

    // The driver's head stays up as the body rolls, and goes on when it stops.
    springTo(this.nod, pitchTo * 0.9 * lean, dt, 70, damp || 0.34);
    springTo(this.sway, -rollTo * 1.3 * lean, dt, 58, damp || 0.38);
    stopAt(this.nod, -0.3, 0.34);
    stopAt(this.sway, -0.36, 0.36);

    const nose = m.ground || m.limp ? 0 : clamp(-vy * PER_RISE, NOSE) * (still ? 0.5 : 1);
    this.air += (nose - this.air) * (1 - Math.exp(-dt * (m.ground ? 20 : 10)));
    // The front wheels point where a ride of its length has to steer to turn like that.
    const steer = turn === 0 ? 0 : clamp(Math.atan((2 * b.long * turn) / (Math.sign(m.speed || 1) * Math.max(3, Math.abs(m.speed)))), 0.42);
    this.steer += (steer - this.steer) * (1 - Math.exp(-dt * 15));

    was.speed = m.speed;
    was.y = m.y;
    was.vy = vy;
    was.slope = m.slope;
    was.ground = m.ground;
    was.turbo = m.turbo;
  }
}

/** Where a wheel (or an axle, or a track) belongs at rest, in the ride's own space. */
export const homeOf = (w: THREE.Object3D): THREE.Vector3 => (w.userData.home ??= w.position.clone()) as THREE.Vector3;

/**
 * Keep a wheel on the ground while the body it's part of is `pitch` nose down, `roll` left side up and `up` off its
 * wheels: it's put back where it was, standing straight, turned `steer` to the left. It goes on rolling (rotation.x).
 */
export function plant(w: THREE.Object3D, pitch: number, roll: number, up: number, steer: number): void {
  const home = homeOf(w);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const sr = Math.sin(roll);
  const cr = Math.cos(roll);
  // The body's own turn, undone: first its pitch, then its roll.
  const y0 = home.y - up;
  const y = y0 * cp + home.z * sp;
  w.position.set(home.x * cr + y * sr, y * cr - home.x * sr, home.z * cp - y0 * sp);
  w.rotation.order = "ZYX";
  w.rotation.y = steer;
  w.rotation.z = -roll;
}
