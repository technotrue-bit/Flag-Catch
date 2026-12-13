/**
 * Your stick and buttons, sent to the host 30 times a second in canonical world coordinates. Each message carries
 * the last few steps' inputs, so one lost on the way costs nothing. Edge-triggered buttons (Throw, Item, Flag,
 * Special, Tower) are counted presses rather than "pressed now", so a press is never lost or used twice.
 */
import { type Input, NO_INPUT } from "../sim";

/**
 * [step number, dirX, dirZ, held buttons (1 jump, 2 dive, 4 fire, 8 Jump physically held, 16 aim assist,
 * 32 "8 and 16 are sent", 64 reverse, 128 fly up, 256 fly down, 512 the last barrel roll went left, 1024 boost,
 * 2048 the last Special was a tap that fires one Mammoth grenade), throws,
 * items, flags planted, specials?, towers?, bombs?, barrel rolls?, loops?, Tank Turtle barrel tilt while aiming?].
 */
export type InputFrame = [number, number, number, number, number, number, number, number?, number?, number?, number?, number?, number?];

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Builds the frames on the phone that plays; a new one each match, so its counts start at 0 with the host's. */
export class InputSender {
  seq = 0;
  private throws = 0;
  private items = 0;
  private plants = 0;
  private specials = 0;
  private towers = 0;
  private bombs = 0;
  private rolls = 0;
  private loops = 0;
  private rollLeft = false;
  private specialOne = false;
  private recent: InputFrame[] = [];

  /** Counts this step's input and returns its step number. */
  add(input: Input): number {
    this.seq++;
    if (input.throwPressed) this.throws++;
    if (input.useItem) this.items++;
    if (input.plant) this.plants++;
    if (input.special) {
      this.specials++;
      this.specialOne = !!input.specialOne;
    }
    if (input.tower) this.towers++;
    if (input.bomb) this.bombs++;
    if (input.roll) {
      this.rolls++;
      this.rollLeft = input.roll < 0;
    }
    if (input.loop) this.loops++;
    const held =
      (input.jump ? 1 : 0) |
      (input.dive ? 2 : 0) |
      (input.fire ? 4 : 0) |
      (input.jumpHeld ? 8 : 0) |
      (input.aim ? 16 : 0) |
      (input.jumpHeld !== undefined ? 32 : 0) |
      (input.back ? 64 : 0) |
      ((input.climb ?? 0) > 0.3 ? 128 : 0) |
      ((input.climb ?? 0) < -0.3 ? 256 : 0) |
      (this.rollLeft ? 512 : 0) |
      (input.boost ? 1024 : 0) |
      (this.specialOne ? 2048 : 0);
    const frame: InputFrame = [
      this.seq,
      r3(input.dirX),
      r3(input.dirZ),
      held,
      this.throws,
      this.items,
      this.plants,
      this.specials,
      this.towers,
      this.bombs,
      this.rolls,
      this.loops,
    ];
    // Only a Tank Turtle aiming its cannon sends where its barrel points (so other frames stay as they were).
    if (input.aimPitch !== undefined) frame.push(r3(input.aimPitch));
    this.recent.push(frame);
    if (this.recent.length > 12) this.recent.shift();
    return this.seq;
  }

  /** What to send now: the last few steps, oldest first. */
  frames(): InputFrame[] {
    return this.recent.slice();
  }
}

/**
 * Hands the host one canonical input a step for a player on another phone. Steps arrive in bunches, so a few wait
 * in line; if the line runs dry the last stick and held buttons carry on, and if it grows long the oldest are
 * skipped so that player never lags far behind.
 */
export class InputQueue {
  /** The last step used, which goes back to that phone so it knows what the host has seen. */
  ack = 0;
  private line: InputFrame[] = [];
  private newest = 0;
  private last: InputFrame | null = null;
  private used: number[] = [0, 0, 0, 0, 0, 0, 0, 0];

  push(frames: readonly unknown[]): void {
    for (const raw of frames) {
      const f = toFrame(raw);
      if (!f || f[0] <= this.newest) continue;
      this.newest = f[0];
      this.line.push(f);
    }
    if (this.line.length > 8) this.line.splice(0, this.line.length - 3);
  }

  next(): Input {
    const f = this.line.shift();
    if (f) {
      this.ack = f[0];
      this.last = f;
    }
    const cur = this.last;
    if (!cur) return NO_INPUT;
    const counts = [cur[4], cur[5], cur[6], cur[7] ?? 0, cur[8] ?? 0, cur[9] ?? 0, cur[10] ?? 0, cur[11] ?? 0];
    // A pile of presses at once (a long gap) counts as one more, not a burst.
    for (let k = 0; k < counts.length; k++) if (counts[k] - this.used[k] > 2) this.used[k] = counts[k] - 1;
    const input: Input = {
      dirX: cur[1],
      dirZ: cur[2],
      jump: (cur[3] & 1) !== 0,
      dive: (cur[3] & 2) !== 0,
      fire: (cur[3] & 4) !== 0,
      // An older phone doesn't send these: its jumps are never cut and it gets no aim assist.
      jumpHeld: cur[3] & 32 ? (cur[3] & 8) !== 0 : undefined,
      aim: (cur[3] & 32) !== 0 && (cur[3] & 16) !== 0,
      throwPressed: counts[0] > this.used[0],
      useItem: counts[1] > this.used[1],
      plant: counts[2] > this.used[2],
      special: counts[3] > this.used[3],
      specialOne: (cur[3] & 2048) !== 0,
      tower: counts[4] > this.used[4],
      bomb: counts[5] > this.used[5],
      back: (cur[3] & 64) !== 0,
      climb: (cur[3] & 128 ? 1 : 0) - (cur[3] & 256 ? 1 : 0),
      roll: counts[6] > this.used[6] ? (cur[3] & 512 ? -1 : 1) : 0,
      loop: counts[7] > this.used[7],
      boost: (cur[3] & 1024) !== 0,
      aimPitch: cur[12],
    };
    // One press used per step; more waiting go on the next steps.
    if (input.throwPressed) this.used[0]++;
    if (input.useItem) this.used[1]++;
    if (input.plant) this.used[2]++;
    if (input.special) this.used[3]++;
    if (input.tower) this.used[4]++;
    if (input.bomb) this.used[5]++;
    if (input.roll) this.used[6]++;
    if (input.loop) this.used[7]++;
    return input;
  }
}

/**
 * Most presses of one button a frame may claim. A match is far shorter than this at one press a step; past 2^53 a
 * count stops going up by one (n + 1 === n), so one sent up there would read as a fresh press every step.
 */
const PRESS_MAX = 2 ** 30;
const presses = (v: number): number => Math.min(PRESS_MAX, Math.max(0, Math.floor(v)));

function toFrame(raw: unknown): InputFrame | null {
  if (!Array.isArray(raw) || (raw.length !== 7 && raw.length !== 9 && raw.length !== 10 && raw.length !== 12 && raw.length !== 13)) return null;
  if (!raw.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [seq, dx, dz, held, t, i, p, sp = 0, tw = 0, bm = 0, rl = 0, lp = 0, pitch] = raw as number[];
  const len = Math.hypot(dx, dz);
  const k = len > 1 ? 1 / len : 1;
  const frame: InputFrame = [
    Math.floor(seq),
    dx * k,
    dz * k,
    held & 4095,
    presses(t),
    presses(i),
    presses(p),
    presses(sp),
    presses(tw),
    presses(bm),
    presses(rl),
    presses(lp),
  ];
  if (pitch !== undefined) frame.push(Math.max(-1.6, Math.min(1.6, pitch)));
  return frame;
}
