/**
 * How the Sled Penguin rides its snowmobile. SledBody keeps what it's in the middle of: sat up and swaying to the
 * game's music (or with that off, to a beat of its own), tucked down over the bars at a run, its guns coming up out of the hood and going back in, the flipper it
 * throws up now and then for the joy of it, and the one it throws snowballs with. sledPose puts the rig's joints there.
 * It only moves the rig's joints, head and body, so the tests can pose it (main.ts calls it from animate()).
 */
import * as THREE from "three";
import type { AnimalRig } from "./critters";
import { type Spring, springTo } from "./feel";
import { SNOWMO } from "./sledmodel";

/** Beats a second it bobs to with no music on; seconds a flipper is up for when it can't help itself, and a throw takes. */
export const BEAT = 1.9;
const WAVE = 1.5;
const THROW = 0.42;
/** How far back it slides, and how far over the bars it leans, tucked down. */
const TUCK = { back: 0.17, down: 0.1, lean: 0.66 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface SledMoment {
  heading: number;
  speed: number;
  /** Radians a second it's turning (+ to its left). */
  turn: number;
  /** It has been out of any fight long enough to tuck down (see sled.ts hunched). */
  hunch: boolean;
  /** Its guns are wanted: out of the hood. */
  guns: boolean;
  /** In the air, off a jump. */
  air: boolean;
  /** In a fight, or with rivals on it: no time to wave. */
  busy: boolean;
  /** Out of it: stunned, or knocked out. */
  limp: boolean;
  /** How many beats in the music is (see audio.ts), if there's any to hear. */
  music?: number | null;
}

/** What it's in the middle of. */
export class SledBody {
  /** 0 sat up, 1 tucked right down over the bars. */
  readonly tuck: Spring = { x: 0, v: 0 };
  /** The guns: 0 inside the hood, 1 up and out. */
  readonly out: Spring = { x: 0, v: 0 };
  /** The skis, and the bars with them (radians, + to its left); and how far it hangs into a turn. */
  readonly steer: Spring = { x: 0, v: 0 };
  readonly hang: Spring = { x: 0, v: 0 };
  /** How far open its beak is: 0 shut, 1 the biggest smile it has. */
  readonly grin: Spring = { x: 0.4, v: 0 };
  /** The barrels' kick, 1 as they fire. */
  kick = 0;
  /** Where it is in the beat (radians, a whole turn to two beats), and how much it's feeling it. */
  beat = 0;
  groove = 0;
  /** Seconds into the wave it's giving, or -1; which flipper (1 left, -1 right); and seconds till the next. */
  wave = -1;
  waveHand = 1;
  waveIn = 3;
  /** Seconds since it threw a snowball, or -1. */
  thrown = -1;
  /** The track's roller (radians). */
  roll = 0;
  /** Its celebration (see celebrate.ts): how far up off the seat (m), how far round, flippers out (0 to 1) and together (0 to 1), and how wide it grins. */
  leap = 0;
  whirl = 0;
  arms = 0;
  clap = 0;
  joy = 0;

  /** Its guns fired. */
  shot(): void {
    this.kick = 1;
    this.out.x = Math.max(this.out.x, 0.75);
  }

  /** It threw a snowball. */
  toss(): void {
    this.thrown = 0;
    this.wave = -1;
  }

  step(m: SledMoment, dt: number): this {
    const fast = clamp(Math.abs(m.speed) / 15, 0, 1);
    springTo(this.tuck, m.hunch && !m.limp ? 0.55 + 0.45 * fast : 0, dt, m.hunch ? 70 : 160, 0.72);
    springTo(this.out, m.guns && !m.limp ? 1 : 0, dt, m.guns ? 700 : 170, m.guns ? 0.5 : 0.85);
    springTo(this.steer, clamp(m.turn * 0.16, -0.42, 0.42), dt, 140, 0.8);
    springTo(this.hang, clamp(m.turn * 0.3, -1, 1) * fast, dt, 60, 0.7);
    this.kick = Math.max(0, this.kick - dt * 11);
    // (It finds the music's beat, rather than jump to it.)
    const off = m.music == null ? 0 : m.music * Math.PI - this.beat;
    this.beat = (this.beat + dt * BEAT * Math.PI + Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 7) + Math.PI * 2) % (Math.PI * 2);
    // It sways hardest sat still or cruising, less in a fight, and only nods along tucked down.
    this.groove += ((m.limp ? 0 : m.hunch ? 0.3 : m.busy ? 0.35 : 1) - this.groove) * Math.min(1, dt * 4);
    const free = !m.limp && !m.hunch && !m.busy && !m.air && !m.guns;
    if (this.wave >= 0) {
      this.wave += dt;
      if (this.wave >= WAVE || m.limp || m.busy || m.guns) this.wave = -1;
    } else if (free) {
      this.waveIn -= dt;
      if (this.waveIn <= 0) {
        this.wave = 0;
        this.waveHand = -this.waveHand;
        this.waveIn = 5 + ((this.beat * 1.7) % 1) * 4;
      }
    }
    if (this.thrown >= 0 && (this.thrown += dt) >= THROW) this.thrown = -1;
    const smile = m.limp ? 0 : m.air || this.wave >= 0 ? 0.95 : m.hunch ? 0.75 : m.busy ? 0.35 : 0.5 + 0.12 * Math.sin(this.beat * 2);
    springTo(this.grin, Math.max(smile, this.joy), dt, 120, 0.7);
    this.roll = (this.roll + (m.speed / SNOWMO.rollerR) * dt) % (Math.PI * 2);
    return this;
  }
}

const way = new THREE.Vector3();
const spot = new THREE.Vector3();
const toRider = new THREE.Quaternion();
const grip = new THREE.Quaternion();
const held = new THREE.Quaternion();
const turn = new THREE.Euler();

/** Turn `q` to point a flipper (which lies along +z) the way `v` goes. */
const point = (q: THREE.Quaternion, v: THREE.Vector3): THREE.Quaternion => q.setFromEuler(turn.set(-Math.atan2(v.y, Math.hypot(v.x, v.z)), Math.atan2(v.x, v.z), 0, "YXZ"));

/** Pose `rig` (its body already leaned, pitched and placed for its ride by main.ts) as `b` has it, at time `t`. */
export function sledPose(rig: AnimalRig, b: SledBody, t: number): void {
  const j = rig.sled;
  if (!j) return;
  const { head } = rig;
  const { hip, shoulder, neck, reach, lean } = SNOWMO;
  const tuck = b.tuck.x;
  const steer = b.steer.x;
  const hang = b.hang.x;
  const off = b.arms;
  // The beat: down on it and up between, and over to one side and then the other every two.
  const bob = Math.abs(Math.sin(b.beat)) * b.groove * (1 - off);
  const sway = Math.sin(b.beat) * b.groove * (1 - off);

  // The machine: skis to the turn, the roller going round, the guns up and their barrels out.
  j.skiL.rotation.y = j.skiR.rotation.y = steer;
  j.roller.rotation.x = b.roll;
  const out = clamp(b.out.x, 0, 1.15);
  j.guns.position.y = -SNOWMO.stow * (1 - out);
  // The pods come up first, then the barrels run out.
  const run = clamp((out - 0.35) / 0.6, 0, 1.1);
  j.barrels.visible = run > 0.02;
  j.barrels.position.z = -SNOWMO.draw * (1 - run) - b.kick * 0.16;

  // The penguin, sat up and swaying, or right down over the bars.
  j.rider.position.set(hip[0] + hang * 0.1 + sway * 0.045, hip[1] - tuck * TUCK.down + bob * 0.05 + b.leap, hip[2] - tuck * TUCK.back);
  j.rider.rotation.set(lean * (1 - off) + tuck * TUCK.lean + bob * 0.05, b.whirl, -hang * 0.2 - sway * 0.075);
  j.legs.position.set(hip[0], hip[1] + b.leap, hip[2]);
  j.legs.rotation.y = b.whirl;
  // (Off its seat its feet swing in under it.)
  j.legs.rotation.x = off * 0.5 * Math.min(1, b.leap * 2);

  spot.set(neck[0], neck[1], neck[2]).applyEuler(j.rider.rotation).add(j.rider.position);
  head.position.copy(spot);
  // It keeps its eyes ahead however far over it is, and nods to the beat.
  head.rotation.x += (j.rider.rotation.x - lean) * 0.22 + (bob - 0.5 * b.groove) * 0.13 - off * 0.14;
  head.rotation.y += b.whirl + steer * 0.5;
  head.rotation.z += -hang * 0.1 + sway * 0.13;
  j.jaw.rotation.x = 0.1 + clamp(b.grin.x, 0, 1.1) * 0.62;

  // Its flippers: on the grips, which turn with the skis.
  toRider.setFromEuler(j.rider.rotation).invert();
  const throwing = b.thrown >= 0 ? b.thrown / THROW : -1;
  for (const s of [1, -1] as const) {
    const arm = s > 0 ? j.armL : j.armR;
    way.set(s * SNOWMO.grip[0], SNOWMO.grip[1] + 0.07, SNOWMO.grip[2] - s * Math.sin(steer) * 0.4).sub(j.rider.position).applyQuaternion(toRider);
    way.x -= s * shoulder[0];
    way.y -= shoulder[1];
    way.z -= shoulder[2];
    point(grip, way);
    let far = clamp(way.length() / reach, 0.6, 1.25);
    arm.quaternion.copy(grip);
    // One up in the air, pumping to the beat.
    const up = b.wave >= 0 && b.waveHand === s ? Math.sin(clamp(b.wave / WAVE, 0, 1) * Math.PI) ** 0.5 : 0;
    if (up > 0) {
      way.set(s * (0.42 + Math.sin(b.beat * 2) * 0.2), 1, 0.12).normalize();
      arm.quaternion.slerp(point(held, way), up);
      far += (1 - far) * up;
    }
    // Overarm, with its right.
    if (s < 0 && throwing >= 0) {
      const u = throwing < 0.35 ? throwing / 0.35 : 1 - (throwing - 0.35) / 0.65;
      const a = throwing < 0.35 ? 2.1 : 2.1 - 2.5 * Math.min(1, (throwing - 0.35) / 0.25);
      way.set(-0.25, Math.sin(a), Math.cos(a)).normalize();
      arm.quaternion.slerp(point(held, way), clamp(u * 1.6, 0, 1));
      far += (1.05 - far) * clamp(u * 1.6, 0, 1);
    }
    // Out wide, and together in front of it: a clap.
    if (off > 0) {
      const a = (1 - b.clap) * 1.25 - 0.1;
      way.set(s * Math.sin(a) - (b.clap * s * shoulder[0]) / reach, 0.35 + 0.35 * (1 - b.clap), Math.cos(a) * 0.9).normalize();
      arm.quaternion.slerp(point(held, way), off);
      far += (1 - far) * off;
    }
    arm.scale.z = far;
    arm.position.set(s * shoulder[0], shoulder[1], shoulder[2]);
  }

  // Its scarf streams straight out at speed and flutters; sat still it hangs. The tip of its hat goes with it.
  const wind = clamp(0.25 + tuck * 0.5 + Math.abs(hang) * 0.2 + off * 0.5, 0, 1);
  const flap = Math.sin(t * 17 + Math.sin(t * 5)) * (0.05 + 0.1 * wind);
  j.scarf.rotation.set(-0.62 * (1 - wind) - j.rider.rotation.x * 0.8 + flap, -hang * 0.35 + Math.sin(t * 6.1) * 0.12, flap * 0.8);
  j.hat.rotation.set(-0.1 - 0.4 * wind + flap * 0.8 - bob * 0.18, 0, sway * 0.3 - hang * 0.25 + Math.sin(b.beat - 0.7) * 0.12 * b.groove);
}

