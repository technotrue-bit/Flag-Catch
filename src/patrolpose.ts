/**
 * How the Patrol Python drives its truck. PatrolBody keeps what it's in the middle of: its lights flashing, its guns out
 * of its sides, the grapple's frame coming down off the bumper, and the python itself, leaning into a chase, lounging
 * along at a cruise, flat and still when it's hidden, turning its head to whoever it's after and flicking its tongue.
 * patrolPose puts the rig's joints there. It only moves the rig's joints, head and body, so the tests can pose it (main.ts
 * calls it from animate()).
 */
import * as THREE from "three";
import type { AnimalRig } from "./critters";
import { type Spring, springTo } from "./feel";
import { PATROL } from "./patrolmodel";

/**
 * A whole round of the lights (s): two blinks of red, two of blue, slow enough that there are never more than three in any
 * second. And the slow one, for anyone who would rather not have them flash.
 */
export const FLASH = 1.4;
export const FLASH_CALM = 2.4;
/** How long its tongue is out for. */
const FLICK = 0.42;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface PatrolMoment {
  speed: number;
  /** Radians a second it's turning (+ to its left). */
  turn: number;
  /** Lights on and guns out. */
  pursuit: boolean;
  /** Its grapple's frame is wanted down: it's locking on, or has somebody. */
  reach: boolean;
  /** Somebody is on its line. */
  holding: boolean;
  cruise: boolean;
  /** Sat hidden. */
  hidden: boolean;
  /** Which way (radians off its nose, + to its left) whoever it's after is, if it's after anybody. */
  look: number | null;
  /** Out of it: stunned, spun out or knocked out. */
  limp: boolean;
  /** In the air. */
  air: boolean;
}

/** What it's in the middle of. */
export class PatrolBody {
  /** The guns: 0 in its sides, 1 out. */
  readonly out: Spring = { x: 0, v: 0 };
  /** The grapple's frame: 0 folded up on the bumper, 1 down and reaching out. */
  readonly arm: Spring = { x: 0, v: 0 };
  /** How far forward the python leans (0 sat up, 1 right over the light bar; below 0 lounging back), and over into a turn. */
  readonly lean: Spring = { x: 0, v: 0 };
  readonly hang: Spring = { x: 0, v: 0 };
  /** Where it's looking (radians off its nose), and how low it has got (0 to 1). */
  readonly gaze: Spring = { x: 0, v: 0 };
  readonly duck: Spring = { x: 0, v: 0 };
  /** Each gun's kick, left and right: 1 as it fires. */
  readonly kick = [0, 0];
  /** Where the lights are in their round (0 to 1), and whether they're on. */
  flash = 0;
  lit = false;
  /** Seconds into a flick of its tongue, or -1, and till the next. */
  flick = -1;
  flickIn = 1.5;
  /** Its celebration (see celebrate.ts): how tall it stretches (0 to 1), how far it sways (radians), its cap up off its head (m) and round (radians), and its lights going. */
  tall = 0;
  charm = 0;
  capUp = 0;
  capTurn = 0;
  beacon = 0;

  /** The gun on `side` fired (1 its left, -1 its right). */
  shot(side: number): void {
    this.kick[side > 0 ? 0 : 1] = 1;
    this.out.x = Math.max(this.out.x, 0.8);
  }

  step(m: PatrolMoment, dt: number, calm = false): this {
    const fast = clamp(Math.abs(m.speed) / 14, 0, 1);
    const up = !m.limp;
    springTo(this.out, m.pursuit ? 1 : 0, dt, m.pursuit ? 420 : 160, m.pursuit ? 0.55 : 0.85);
    springTo(this.arm, m.reach ? 1 : 0, dt, m.reach ? 190 : 70, m.reach ? 0.6 : 0.8);
    springTo(this.lean, !up ? -0.35 : m.holding ? -0.55 : m.pursuit ? 0.45 + 0.55 * fast : m.cruise ? -0.45 * fast : 0.15 * fast, dt, 60, 0.7);
    springTo(this.hang, clamp(m.turn * 0.3, -1, 1) * fast, dt, 60, 0.65);
    springTo(this.gaze, up && m.look !== null ? clamp(m.look, -1.9, 1.9) : 0, dt, 80, 0.75);
    springTo(this.duck, m.hidden ? 1 : 0, dt, 50, 0.9);
    this.kick[0] = Math.max(0, this.kick[0] - dt * 10);
    this.kick[1] = Math.max(0, this.kick[1] - dt * 10);
    this.lit = m.pursuit || this.beacon > 0.5;
    this.flash = this.lit ? (this.flash + dt / (calm ? FLASH_CALM : FLASH)) % 1 : 0;
    if (this.flick >= 0) {
      if ((this.flick += dt) >= FLICK) this.flick = -1;
    } else if ((this.flickIn -= dt) <= 0) {
      this.flick = up ? 0 : -1;
      // (The closer it is on somebody's heels the more it tastes the air.)
      this.flickIn = (m.look !== null ? 1.1 : 2.6) + ((this.flash * 7.3 + this.gaze.x * 3.1 + 10) % 1) * 1.6;
    }
    return this;
  }

  /** Which of the two lights is on now. Slow, each simply takes its turn. */
  beacons(calm = false): [red: boolean, blue: boolean] {
    if (!this.lit) return [false, false];
    const f = this.flash;
    if (calm) return [f < 0.5, f >= 0.5];
    const blink = (u: number) => u >= 0 && u < 0.5 && (u < 0.17 || (u > 0.25 && u < 0.42));
    return [blink(f), blink(f - 0.5)];
  }
}

const tip = new THREE.Vector3();

/** Pose `rig` (its body already leaned, pitched and placed for its ride by main.ts) as `b` has it, at time `t`. */
export function patrolPose(rig: AnimalRig, b: PatrolBody, t: number, calm = false): void {
  const j = rig.patrol;
  if (!j) return;
  const { head } = rig;
  const { high, gun, stow, fold } = PATROL;

  // The truck: lights, guns and grapple.
  const [red, blue] = b.beacons(calm);
  j.red.visible = red;
  j.blue.visible = blue;
  const out = clamp(b.out.x, 0, 1.12);
  for (const s of [1, -1] as const) {
    const g = s > 0 ? j.gunL : j.gunR;
    g.visible = out > 0.03;
    g.position.set(s * (gun[0] - stow * (1 - out)), gun[1], gun[2] - b.kick[s > 0 ? 0 : 1] * 0.15);
  }
  const arm = clamp(b.arm.x, 0, 1.1);
  j.grab.rotation.x = -fold * (1 - arm);

  // The python: over into the turn, forward in a chase, and never quite still.
  const duck = clamp(b.duck.x, 0, 1);
  const lively = 1 - duck * 0.85;
  const breathe = Math.sin(t * 1.9) * 0.035 * lively;
  const weave = Math.sin(t * 1.25) * 0.07 * lively + b.charm;
  const lean = b.lean.x;
  j.neck.rotation.set(lean * 0.34 + duck * 0.5 + breathe, b.gaze.x * 0.16, -b.hang.x * 0.2 - weave);
  j.crane.rotation.set(-lean * 0.1 - duck * 0.22 - breathe * 1.5, b.gaze.x * 0.2, -b.hang.x * 0.1 + weave * 1.5);
  const tall = 1 + b.tall * 0.62 - duck * 0.34;
  j.neck.scale.set(1 - b.tall * 0.08, tall, 1 - b.tall * 0.08);
  j.neck.updateMatrix();
  j.crane.updateMatrix();
  tip.set(high[0], high[1], high[2]).applyMatrix4(j.crane.matrix).applyMatrix4(j.neck.matrix);
  head.position.copy(tip);
  // It keeps its head level and its eyes on whoever it's after.
  head.rotation.x += lean * 0.08 + duck * 0.04 - b.tall * 0.06;
  head.rotation.y += b.gaze.x * 0.62;
  head.rotation.z += -b.hang.x * 0.12 - weave * 0.5;

  // Its cap, tipped the way it goes, or up in the air.
  const turnUp = b.capTurn;
  j.hat.position.set(0, 0.34 + b.capUp, -0.05);
  j.hat.rotation.set(-0.04 + Math.sin(turnUp) * 0.5 * Math.min(1, b.capUp * 3), turnUp, -0.09 - b.hang.x * 0.06);

  const f = b.flick >= 0 ? Math.sin((b.flick / FLICK) * Math.PI) : 0;
  j.tongue.visible = f > 0.05;
  j.tongue.scale.set(1, 1, 0.3 + f * 0.9);
  j.tongue.rotation.x = Math.sin(b.flick * 42) * 0.28 * f;

  // The tip of its tail sways, quicker in a chase, and lies down when it hides.
  const wag = b.lit ? 7.5 : 2.1;
  j.tail.rotation.set(duck * 0.25, Math.sin(t * wag) * (b.lit ? 0.24 : 0.2) * lively - b.hang.x * 0.3, Math.sin(t * wag * 0.5) * 0.1 * lively);
  j.tail.position.y = PATROL.tail[1];
}
