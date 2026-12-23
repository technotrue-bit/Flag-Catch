/**
 * Dogfights with a choice in them. A CPU flyer that picked a person out used to stay on them until one was knocked
 * out: it flies as fast, turns as well and never loses sight of them. Now a person can leave the fight, and what they
 * do says which they want:
 *
 * - Break away: a barrel roll, a loop or flares shakes off every CPU flyer hunting you, and so does boosting clear of
 *   them (or, in a helicopter, which has no stunts, a quick climb or drop). One that has chased you a good while
 *   without you firing back gives up. A flyer that lost you leaves you alone for a few seconds and finds other work.
 * - Fight on: hold Fire with a rival flyer ahead and your flyer stays on them (see `prey`), and any that had lost you
 *   turns back to face you.
 *
 * Only a person's fights work this way: CPU flyers fight each other as before.
 */
import { type AnimalDef, flies, isHeli } from "./animals";
import type { Match, Player } from "./sim";

export const DOGFIGHT = {
  /** A CPU flyer after you within this many meters is on your tail, and close enough for a stunt to shake it. */
  tailRange: 36,
  /** Seconds one that lost you leaves you alone: this many for the clumsiest pilot, down to offMin for the sharpest. */
  offMax: 8,
  offMin: 5,
  /** Carrying a flag, you're lost for only this share of that: it's the flag they want. */
  offCarrier: 0.4,
  /** Boosting away, one is lost once this many meters behind. */
  outrun: 19,
  /** A chase gives up after this many seconds with no shots back from you. */
  tire: 9,
  /** Firing at a rival flyer keeps a fight on for this many seconds. */
  engageTime: 4,
  /** Helicopters: climbing or dropping this many meters within heliWindow seconds shakes a chaser. */
  heliStep: 4.5,
  heliWindow: 1.2,
  /** Hold Fire with a rival flyer within preyRange and preyCone radians of the nose to stay on them. */
  preyRange: 30,
  preyCone: 0.6,
  /** Staying on them, the share of its turn rate a flyer helps with, and the gap it settles at behind them (m). */
  preySteer: 0.45,
  preyGap: 7,
} as const;

export type ShakeHow = "stunt" | "outrun" | "gaveup";

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Whether CPU flyer `o` has lost track of player `id` for now. */
export function lostTrack(o: Player, id: number): boolean {
  return o.offT > 0 && o.offId === id;
}

/** Whether CPU flyer `o` is out hunting `p`. */
function hunting(o: Player, p: Player): boolean {
  return o.cpu && o.foe === p.id && o.team !== p.team && o.out <= 0 && flies(o.def);
}

/** Whether `o` points about at `p`. */
function aimedAt(o: Player, p: Player): boolean {
  return Math.abs(wrap(Math.atan2(p.x - o.x, p.z - o.z) - o.heading)) < 0.5;
}

/** CPU flyer `o` loses `p`: it lets go of its lock and its trigger, and thinks again at once. `tactics` is 0 to 1. */
function lose(o: Player, p: Player, tactics: number): void {
  const secs = DOGFIGHT.offMax + (DOGFIGHT.offMin - DOGFIGHT.offMax) * Math.min(1, Math.max(0, tactics));
  o.offId = p.id;
  o.offT = secs * (p.carrying >= 0 ? DOGFIGHT.offCarrier : 1);
  o.chaseT = 0;
  o.foe = -1;
  o.firing = false;
  o.thinkCd = 0;
  if (o.lockTarget === p.id) {
    o.lockTarget = -1;
    o.lockT = 0;
    o.lockHoldT = 0;
  }
}

const tacticsOf = (m: Match, o: Player): number => (o.skill ?? m.tierSkills[o.team][o.mind.tier]).tactics;

/** Person `p` shakes off every CPU flyer within reach that's hunting them or pointed at them, by a stunt or flares. */
export function shakeOff(m: Match, p: Player): void {
  if (p.cpu) return;
  let n = 0;
  for (const o of m.players) {
    if (!o.cpu || o.team === p.team || o.out > 0 || !flies(o.def)) continue;
    if (Math.hypot(o.x - p.x, o.z - p.z) > DOGFIGHT.tailRange || !(hunting(o, p) || lostTrack(o, p.id) || aimedAt(o, p))) continue;
    lose(o, p, tacticsOf(m, o));
    n++;
  }
  if (n > 0) said(m, p, "stunt");
}

function said(m: Match, p: Player, how: ShakeHow): void {
  m.events.push({ kind: "shake", x: p.x, y: p.y, z: p.z, player: p.id, how });
}

/** The rival flyer person `p` stays on while holding Fire: the one most nearly ahead, in reach. */
export function prey(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  m.spatial.forEachNear(m.players, p.x, p.z, DOGFIGHT.preyRange + 1, (o) => {
    if (o.team === p.team || o.out > 0 || !flies(o.def)) return;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > DOGFIGHT.preyRange || d < 0.5) return;
    const off = Math.abs(wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
    if (off > DOGFIGHT.preyCone) return;
    const score = off / DOGFIGHT.preyCone + d / DOGFIGHT.preyRange;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  });
  return best;
}

/** One step of every person's dogfights, after everyone has moved. `people` is everyone in the match who isn't a CPU. */
export function stepDogfights(m: Match, people: readonly Player[], dt: number): void {
  let flying = false;
  for (const p of people) if (flies(p.def) && p.out <= 0) flying = true;
  if (!flying) return;
  for (const p of people) {
    if (!flies(p.def) || p.out > 0) continue;
    p.engageT = Math.max(0, p.engageT - dt);
    // The height a helicopter's quick climb or drop is measured from catches up with it over heliWindow.
    const heli = isHeli(p.def);
    p.tailAlt += (p.alt - p.tailAlt) * Math.min(1, dt / DOGFIGHT.heliWindow);
    const jinked = heli && Math.abs(p.alt - p.tailAlt) > DOGFIGHT.heliStep * 0.6;
    let how: ShakeHow | undefined;
    for (const o of m.players) {
      if (!o.cpu || o.team === p.team || o.out > 0 || !flies(o.def)) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (lostTrack(o, p.id)) {
        // Shot at, it's back in the fight.
        if (p.engageT > 0 && p.engageId === o.id) {
          o.offT = 0;
          o.thinkCd = 0;
        }
        continue;
      }
      // A helicopter's jink shakes one pointed at it too, as a stunt does (see shakeOff).
      if (jinked && d < DOGFIGHT.tailRange && aimedAt(o, p)) {
        lose(o, p, tacticsOf(m, o));
        how = "stunt";
        continue;
      }
      if (!hunting(o, p) || p.engageT > 0 || d > DOGFIGHT.tailRange * 1.5) continue;
      // It runs back down by itself, a second a second (movePlayer).
      o.chaseT += dt * 2;
      const away = (p.x - o.x) * Math.sin(p.heading) + (p.z - o.z) * Math.cos(p.heading) > 0;
      if (jinked && d < DOGFIGHT.tailRange) how = "stunt";
      else if (p.boostOn && away && d > DOGFIGHT.outrun) how = "outrun";
      else if (o.chaseT > DOGFIGHT.tire && p.carrying < 0) how = "gaveup";
      else continue;
      lose(o, p, tacticsOf(m, o));
    }
    if (how) said(m, p, how);
  }
}

/** The way out a flyer has ready to shake a chaser, for the warning's words: a stunt first, then boost. */
export function wayOut(p: Player): "loop" | "roll" | "flares" | "height" | "boost" | "" {
  const def: AnimalDef = p.def;
  if (isHeli(def)) return def.ability === "flares" && p.specialCd <= 0 ? "flares" : "height";
  if (p.rollCd <= 0) return "roll";
  if (p.loopCd <= 0) return "loop";
  return p.boostFuel > 1 && !p.boostDry ? "boost" : "";
}

/**
 * The nearest rival flyer on `p`'s tail, for the warning. It goes by where they are and which way they point, as that's
 * all another phone knows of them online; where this phone runs the CPUs, one that has lost `p` doesn't count.
 */
export function onTail(m: Match, p: Player): Player | undefined {
  if (!flies(p.def) || p.out > 0) return undefined;
  let best: Player | undefined;
  let bestD: number = DOGFIGHT.tailRange * 0.8;
  for (const o of m.players) {
    if (o.team === p.team || o.out > 0 || o.stun > 0 || !flies(o.def) || lostTrack(o, p.id)) continue;
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= bestD || d < 0.5) continue;
    const behind = (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d > 0.3;
    const aimed = (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d > 0.8;
    if (!behind || !aimed) continue;
    best = o;
    bestD = d;
  }
  return best;
}
