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
 * In the Night Bat's bomber your belly gun points down and level but never up, so CPU planes that know what they're
 * doing get up over it and come at you from there (see `overGun`).
 *
 * Only a person's fights work this way: CPU flyers fight each other as before.
 */
import { type AnimalDef, ceilingOf, flies, isHeli } from "./animals";
import { type Match, type Player, tune } from "./sim";
import { STEALTH, cloaked, dodgeWord, unseen } from "./stealth";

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
  /** In a plane after a plane (see tucksUnder), their wake pulls you along until they boost out of it: up to this much faster than you'd fly. */
  slip: 0.4,
  /** You sit this far under them (m), so they're clear above you in the picture, and your confetti gun points up at them as far as this (m). */
  preyUnder: 2.8,
  preyArc: 4,
  /** A ROLL or LOOP pressed as a hit makes you flinch waits for you this long (s): the flinch takes 0.35. */
  pressWait: 0.4,
  /** A CPU plane runs from a person this close on its tail (m; see chasedBy), for this long (s): the clumsiest pilot, down to the sharpest. */
  runReach: 24,
  runMax: 4,
  runMin: 2.6,
  /** With them closer than this it breaks at once (m), and then it fights them for this long before it would run again (s). */
  runNear: 5,
  runRest: 4,
  /** A pilot sharper than this also breaks when they hit it, this soon after (s): the flinch comes first. */
  runSharp: 0.5,
  hitBreak: 0.4,
  /**
   * It runs this low (m), just over the trees, so the ground rushes by, weaving this far off its line (rad), the clumsiest
   * pilot and the sharpest, for this long to each side (s). The line itself bends by up to `bend` (rad/s; see runLine).
   */
  deck: 8.6,
  weaveMin: 0.5,
  weaveMax: 1.1,
  weaveT: 1.2,
  bend: 1.3,
  /**
   * It lets them close in: to `runLead` by the end of its run, and `runClose` more for each second still to go (m). From
   * further back than that it eases off for them, down to this share of its throttle; closer, a sharp one boosts away,
   * though not in the last `boltTill` seconds.
   */
  runLead: 6,
  runClose: 2.4,
  runWait: 0.55,
  boltTill: 0.8,
  /**
   * The Stealth Eagle's rider aims by hand, with no wake to ride in on. So it never boosts away from one: it lets them in
   * to `handLead`, and `handClose` more for each second still to go, and keeps `handOver` above them, up to `handTop` (m),
   * so they see its wings, not only its edge.
   */
  handLead: 7.5,
  handClose: 0.5,
  handOver: 2,
  handTop: 13,
  /** A loop puts it behind them all at once, so on Easy and Medium it holds its missile for this long after one (s). */
  loopRest: 1,
  /** A CPU plane after a person flies by these rules within this many meters of them (see tailPace, duelAim, pilotTurn). */
  duelRange: 30,
  /** How far back it sits on their tail (m). */
  sit: 8,
  /** Not on their tail, it breaks past them once closer than passRange, this wide of them (m), and comes round behind. */
  passRange: 9,
  pass: 4.5,
  /** It turns at this share of what its ride can do: the clumsiest pilot, up to the sharpest. */
  turnMin: 0.4,
  turnMax: 0.8,
  /** After a person's bomber, it wants to be this much higher than their belly gun can point (m). */
  over: 1.5,
  /** With the bomber this much higher than it already (m), it dives under it instead, down at this height, and comes up behind. */
  outclimbed: 1,
  under: 4,
  /** Coming at the bomber, it keeps its nose on it till this long before they'd meet (s), then goes by this wide of it (m). */
  breakAt: 0.33,
  breakWide: 6,
  /** With only a confetti gun, which is slow, or the Stealth Eagle's, fixed along its nose, it eases off to this share of its throttle as it lines up, for longer to shoot. */
  ease: 0.5,
  /** Past the bomber, it flies on till it's this far off (m) before it comes round for another go (see justPast). */
  flyOn: 12,
  /** With its loop ready it needn't: this far off (m) it pulls up and over, straight back at them. */
  loopBack: 8,
  /** This near (m), with them coming after it, it brakes rather than turn, and lets them fly by (see letsYouBy). */
  brake: 18,
  /** It holds its fire in a loop till there's this little of it left (s), so they see it come over the top first. */
  loopHold: 0.3,
  /** Flying on, it leans in toward the middle of the map by this much of its heading, out at the edge. */
  lean: 0.8,
  /** It keeps this far in from the edge of the map, and a loop, which carries it on a way, takes this much more room (m). */
  edge: 4,
  edgeLoop: 12,
  /** It has its wits about it to do all that in spells this long (s), and never with tactics this low. */
  wits: 5,
  witless: 0.5,
  /** And it opens fire only once they've had it ahead of them, this far off their nose at most (rad), or been warned of it, for this long (s). */
  view: 0.75,
  fair: 0.2,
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
export function aimedAt(o: Player, p: Player): boolean {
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
  // The Stealth Eagle's laser rides a dodge out: only one at the right moment beats it (see stealth.ts).
  if (o.lockTarget === p.id && o.def.ability !== "laser") {
    o.lockTarget = -1;
    o.lockT = 0;
    o.lockHoldT = 0;
  }
}

/**
 * Whether person `p` is told they've lost `o`: not if it's cloaked, or they'd know it had been there, nor while its laser is
 * still locking on to them, which a dodge doesn't stop (what it does is said when it fires).
 */
function tells(o: Player, p: Player): boolean {
  return !cloaked(o) && !(o.def.ability === "laser" && o.lockTarget === p.id && o.lockHoldT > 0);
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
    if (tells(o, p)) n++;
  }
  if (n > 0) said(m, p, "stunt");
}

function said(m: Match, p: Player, how: ShakeHow): void {
  m.events.push({ kind: "shake", x: p.x, y: p.y, z: p.z, player: p.id, how });
}

/**
 * How fast CPU plane `p` goes after `o`, as a share of its top speed. On their tail it sits back and matches their
 * speed, so there's room to see the chase and to answer it; it used to fly on through whoever it was after and hang
 * there on top of them. Coming at them head on or crossing their path it doesn't ease off.
 */
export function tailPace(p: Player, o: Player): number {
  const dx = o.x - p.x;
  const dz = o.z - p.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d > DOGFIGHT.sit * 2.5) return 1;
  const behind = (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d;
  if (behind < 0.3 || Math.cos(wrap(o.heading - p.heading)) < 0.3) return 1;
  return Math.max(0, Math.min(1, (o.speed + (d - DOGFIGHT.sit) * 1.5) / p.def.airSpeed));
}

/**
 * Where CPU plane `p` points in a dogfight with `o`, given the way its job would have it go (a unit vector). On their
 * tail it goes after them, and with them ahead a way off it goes at them, trading shots; but up close it breaks past to
 * one side, then sweeps round for the spot behind them.
 */
export function duelAim(p: Player, o: Player, dx: number, dz: number): [number, number] {
  const rx = o.x - p.x;
  const rz = o.z - p.z;
  const d = Math.hypot(rx, rz) || 1;
  const fx = Math.sin(o.heading);
  const fz = Math.cos(o.heading);
  const behind = (rx * fx + rz * fz) / d;
  if (behind > 0.3) return [dx, dz];
  const to = Math.atan2(rx, rz);
  const off = wrap(p.heading - to);
  if (Math.abs(off) < 1.6) {
    return d > DOGFIGHT.passRange ? [dx, dz] : goBy(p, to, off, d, DOGFIGHT.pass);
  }
  // They're past: round after them, for the spot behind them.
  const bx = rx - fx * DOGFIGHT.sit;
  const bz = rz - fz * DOGFIGHT.sit;
  const l = Math.hypot(bx, bz) || 1;
  return [bx / l, bz / l];
}

/**
 * Which way CPU plane `p` turns to go by someone `wide` meters to one side of them: whichever side its nose is on. They're
 * `d` meters off, its nose is `off` them and they're `to` that way (rad).
 */
function goBy(p: Player, to: number, off: number, d: number, wide: number): [number, number] {
  const side = Math.abs(off) > 0.02 ? Math.sign(off) : p.id % 2 ? 1 : -1;
  const want = to + side * Math.asin(Math.min(1, wide / d));
  return [Math.sin(want), Math.cos(want)];
}

/**
 * Which way (rad) CPU plane `p` points next in a dogfight when it wants to head `want`. It hauls round less hard than its
 * ride could, by how good a pilot it is, so a fight is fought in wide sweeping turns you can follow, and turning tighter
 * than them is how you get round onto their tail.
 */
export function pilotTurn(p: Player, want: number, tactics: number, dt: number): number {
  const most = pilotRate(p, tactics) * dt;
  return p.heading + Math.max(-most, Math.min(most, wrap(want - p.heading)));
}

/** How fast it does that (rad/s). */
export function pilotRate(p: Player, tactics: number): number {
  return p.def.turnRate * (DOGFIGHT.turnMin + (DOGFIGHT.turnMax - DOGFIGHT.turnMin) * Math.max(0, Math.min(1, tactics)));
}

/**
 * Whether `p` chases `o` from just under them: both in planes, and neither in the Night Bat's bomber, whose gun points
 * down. That gun, and a helicopter's, fight as they always have.
 */
export function tucksUnder(p: Player, o: Player): boolean {
  const plane = (d: Player["def"]): boolean => flies(d) && !isHeli(d) && d.weapon !== "belly";
  return plane(p.def) && plane(o.def);
}

/**
 * Whether `o` is on CPU plane `p`'s tail: close behind it and pointed at it. Once it's `running` they have to lose it by a
 * good way. Nobody's on the tail of someone they can't see, nor would it know of someone it can't see.
 */
export function chasedBy(p: Player, o: Player, running: boolean): boolean {
  if (cloaked(p) || unseen(p, o)) return false;
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d > DOGFIGHT.runReach * (running ? 1.4 : 1)) return false;
  const ahead = (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d;
  const aimed = (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d;
  return ahead > (running ? -0.2 : 0.3) && aimed > (running ? 0.3 : 0.8);
}

/** The ways CPU plane `p` looks as it runs, off its line (rad), and how far ahead (m). */
const RUN_LOOKS = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1] as const;
const RUN_AHEAD = [10, 20, 30, 42] as const;

/**
 * The line (rad) CPU plane `p` runs along, a step after `line`: it bends to stay over land, so there's something to fly
 * past, and off the edge of the map. `dry` says whether a point is land, and nothing at all for one off the map.
 */
export function runLine(p: Player, line: number, dry: (x: number, z: number) => boolean | undefined, dt: number): number {
  let best = 0;
  let most = -Infinity;
  for (const off of RUN_LOOKS) {
    let score = -Math.abs(off) * 0.8;
    for (const far of RUN_AHEAD) {
      const land = dry(p.x + Math.sin(line + off) * far, p.z + Math.cos(line + off) * far);
      score += land === undefined ? -3 : land ? 1 : 0;
    }
    if (score > most) {
      most = score;
      best = off;
    }
  }
  const bend = DOGFIGHT.bend * dt;
  return wrap(line + Math.max(-bend, Math.min(bend, best)));
}

/** Whether `o` aims their plane by hand, as FIRE never flies the Stealth Eagle for you. */
const byHand = (o: Player): boolean => o.def.weapon === "gatling";

/** How high (m) CPU plane `p` runs from `o`: just over the trees, or a little above someone who aims by hand. */
export function runAlt(p: Player, o: Player): number {
  return byHand(o) ? Math.max(DOGFIGHT.deck, Math.min(DOGFIGHT.handTop, p.alt + o.y - p.y + DOGFIGHT.handOver)) : DOGFIGHT.deck;
}

/**
 * How CPU plane `p` runs from `o` along `line` with `left` seconds to go: the way it points (a unit vector), weaving, the
 * sharper the pilot the harder; its share of the throttle; and whether it boosts away.
 */
export function runFrom(p: Player, o: Player, line: number, tactics: number, time: number, left: number): { dir: [number, number]; pace: number; bolt: boolean } {
  const sharp = Math.max(0, Math.min(1, tactics));
  const weave = (DOGFIGHT.weaveMin + (DOGFIGHT.weaveMax - DOGFIGHT.weaveMin) * sharp) * Math.sin(Math.PI * (time / DOGFIGHT.weaveT + p.id * 0.37));
  const lead = byHand(o) ? DOGFIGHT.handLead + DOGFIGHT.handClose * left : DOGFIGHT.runLead + DOGFIGHT.runClose * left;
  const over = Math.hypot(p.x - o.x, p.z - o.z) - lead;
  return {
    dir: [Math.sin(line + weave), Math.cos(line + weave)],
    pace: Math.max(DOGFIGHT.runWait, Math.min(1, 1 - over * 0.12)),
    bolt: !byHand(o) && over < 0 && left > DOGFIGHT.boltTill && sharp > DOGFIGHT.runSharp,
  };
}

/** The rival flyer person `p` stays on while holding Fire: the one most nearly ahead, in reach. */
export function prey(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  m.spatial.forEachNear(m.players, p.x, p.z, DOGFIGHT.preyRange + 1, (o) => {
    if (o.team === p.team || o.out > 0 || !flies(o.def) || cloaked(o)) return;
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
        if (tells(o, p)) how = "stunt";
        continue;
      }
      if (!hunting(o, p) || p.engageT > 0 || d > DOGFIGHT.tailRange * 1.5) continue;
      // It runs back down by itself, a second a second (movePlayer).
      o.chaseT += dt * 2;
      const away = (p.x - o.x) * Math.sin(p.heading) + (p.z - o.z) * Math.cos(p.heading) > 0;
      const lost = jinked && d < DOGFIGHT.tailRange ? "stunt" : p.boostOn && away && d > DOGFIGHT.outrun ? "outrun" : o.chaseT > DOGFIGHT.tire && p.carrying < 0 ? "gaveup" : undefined;
      if (!lost) continue;
      lose(o, p, tacticsOf(m, o));
      if (tells(o, p)) how = lost;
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

/** Where the rival flyer the warning is about has you in its sights from (see threat). */
export const SIDE_WORDS: Record<Side, string> = { tail: "ON YOUR TAIL", left: "ON YOUR LEFT", right: "ON YOUR RIGHT", ahead: "HEAD ON" };

/** What to do about it, by the way out they have ready (see wayOut): short, so the warning is whole on every phone. */
const OUT_WORDS = { loop: "LOOP!", roll: "ROLL!", flares: "FLARES!", height: "CLIMB!", boost: "BOOST!", "": "" } as const;

/** And for flyer `p`: a helicopter with no room left to climb (a flag keeps it low) drops instead. */
export function outWord(p: Player): string {
  const out = wayOut(p);
  const top = p.carrying >= 0 ? tune.flyCarryCeiling : ceilingOf(p.def, tune.flyCeiling);
  return out === "height" && p.alt + DOGFIGHT.heliStep > top ? "DROP!" : OUT_WORDS[out];
}

/**
 * The warning about a Stealth Eagle's laser, `lock` seconds into locking on to `p` (`beaten`: they've dodged in time already).
 * Nothing helps until the last moment. Then what to do is all it says, so it can be big: there's half a second to read it.
 */
export function laserWords(p: Player, lock: number, beaten: boolean): { what: string; todo: string; now: boolean } {
  const now = lock >= STEALTH.laserLock - STEALTH.laserWindow;
  if (!now || beaten) return { what: "LASER LOCK", todo: now ? "" : "WAIT FOR IT...", now };
  const out = dodgeWord(p);
  return { what: "", todo: out ? `${out} NOW!` : "BRACE!", now };
}

/** What beats a laser at the last moment, by the word for it (see dodgeWord). */
const LASER_OUT: Record<string, ReturnType<typeof wayOut>> = { ROLL: "roll", LOOP: "loop", FLARES: "flares", CLIMB: "height" };

/**
 * The way out whose button lights up for flyer `p` now: with a rival `tailed` onto them, the one they have ready. But with a
 * laser `lock` seconds into locking on to them (0 for none), nothing till its last moments, or they'd waste it.
 */
export function lightUp(p: Player, tailed: boolean, lock: number): ReturnType<typeof wayOut> {
  if (lock <= 0) return tailed ? wayOut(p) : "";
  return lock < STEALTH.laserLock - STEALTH.laserWindow ? "" : (LASER_OUT[dodgeWord(p)] ?? "");
}

/** How far up a belly turret can point: this many meters for each meter off. */
const BELLY_UP = 0.12;

/** Whether a belly turret can point at something `up` meters above it and `flat` meters off: down and level, never up. */
export function bellyBears(up: number, flat: number): boolean {
  return up <= BELLY_UP * flat + 0.6;
}

/**
 * The height CPU plane `p` wants in a fight with bomber `o`: up over where its belly gun can point (m above the ground,
 * which is at `ground` under `p`: it's flown to, so it runs ahead of where `p` is while it climbs).
 */
export function overGun(p: Player, o: Player, ground: number): number {
  return o.y - ground + BELLY_UP * Math.hypot(o.x - p.x, o.z - p.z) + DOGFIGHT.over;
}

/**
 * Whether bomber `o` is too high over CPU plane `p`, which can fly up to `top`, to climb past: the way up is through its
 * gun. Then `p` dives right under it instead and out behind, where the gun can't point.
 */
export function outclimbed(p: Player, o: Player, ground: number, top: number): boolean {
  const up = o.y - p.y;
  if (up < -BELLY_UP * Math.hypot(o.x - p.x, o.z - p.z)) return false;
  return up > DOGFIGHT.outclimbed || overGun(p, o, ground) > top;
}

/**
 * Where CPU plane `p` points as it comes at bomber `o` with its gun, given the way that lines it up (a unit vector): there
 * till the last moment, then close by to one side, so the two of you flash past each other.
 */
export function strikeAim(p: Player, o: Player, dx: number, dz: number): [number, number] {
  const rx = o.x - p.x;
  const rz = o.z - p.z;
  const d = Math.hypot(rx, rz) || 1;
  const to = Math.atan2(rx, rz);
  const off = wrap(p.heading - to);
  const closing = ((p.sx - o.sx) * rx + (p.sz - o.sz) * rz) / d;
  return d > closing * DOGFIGHT.breakAt || Math.abs(off) > 1.6 ? [dx, dz] : goBy(p, to, off, d, DOGFIGHT.breakWide);
}

/**
 * Whether CPU plane `p` has only just gone past bomber `o`, so that turning back would leave it too close to line up. The
 * further round it has come already, the less room it needs: once it starts to come round it goes through with it,
 * however close behind they follow.
 */
export function justPast(p: Player, o: Player): boolean {
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dz) || 1;
  /** How much of its heading points straight away from them. */
  const away = (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d;
  return d < DOGFIGHT.flyOn * away;
}

/**
 * Whether CPU plane `p`, near bomber `o` with its nose well off them and them coming after it, brakes and holds its
 * line, so they fly by under it and it has them ahead again. Turning in on them instead, it would come round behind
 * them, out of their sight.
 */
export function letsYouBy(p: Player, o: Player): boolean {
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dz) || 1;
  const nose = -(dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d;
  const theirs = dx * Math.sin(o.heading) + dz * Math.cos(o.heading);
  return d < DOGFIGHT.brake && nose < 0.7 && theirs > 0;
}

/** Whether CPU plane `p`, flying on past bomber `o`, has the distance to loop straight back at it, and its loop ready. */
export function loopsBack(p: Player, o: Player): boolean {
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dz);
  return p.loopCd <= 0 && d > DOGFIGHT.loopBack && dx * Math.sin(p.heading) + dz * Math.cos(p.heading) > 0.7 * d;
}

/**
 * Which way CPU plane `p` flies on once past bomber `o` (a unit vector): straight away from it, leaning in toward the middle
 * of the map the further out it is, so the fight stays over the map. Its edge is `halfX` and `halfZ` from the middle.
 */
export function awayFrom(p: Player, o: Player, halfX: number, halfZ: number): [number, number] {
  const d = Math.hypot(p.x - o.x, p.z - o.z) || 1;
  const x = (p.x - o.x) / d - (DOGFIGHT.lean * p.x) / halfX;
  const z = (p.z - o.z) / d - (DOGFIGHT.lean * p.z) / halfZ;
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

/**
 * How far past the edge of the map (m) CPU plane `p` would go if it turned right round, `side` 1 for left or -1 for right,
 * no tighter than `radius`; below 0 it's clear of it. The edge is `halfX` and `halfZ` from the middle, less a margin.
 */
function overrun(p: Player, side: number, radius: number, halfX: number, halfZ: number): number {
  const x = p.x + Math.cos(p.heading) * side * radius;
  const z = p.z - Math.sin(p.heading) * side * radius;
  return Math.max(Math.abs(x) - halfX, Math.abs(z) - halfZ) + radius + DOGFIGHT.edge;
}

/**
 * Which way (rad) CPU plane `p` turns when it wants to head `want`, coming round no tighter than `radius` (m), so that it
 * never runs up against the edge of the map and hangs there. It always keeps the room to turn right round one way or the
 * other, and it doesn't go back the way it came by the side there's no room on.
 */
export function clearOfEdge(p: Player, want: number, radius: number, halfX: number, halfZ: number): number {
  const over = (side: number): number => overrun(p, side, radius, halfX, halfZ);
  const best = over(1) < over(-1) ? 1 : -1;
  const turn = wrap(want - p.heading);
  const wrongWay = Math.abs(turn) > Math.PI / 2 && turn * best < 0 && over(-best) > 0;
  return wrongWay || over(best) > -1 ? p.heading + (best * Math.PI) / 2 : want;
}

/** Whether CPU plane `p` has the room to loop, which carries it on a way, clear of the edge of the map. */
export function roomToLoop(p: Player, halfX: number, halfZ: number): boolean {
  return Math.min(halfX - Math.abs(p.x), halfZ - Math.abs(p.z)) > DOGFIGHT.edge + DOGFIGHT.edgeLoop;
}

/**
 * Whether CPU pilot `id` has its wits about it at `time`, to fly a fight the clever way: the clumsiest never has, the
 * sharpest always, and one in between has in spells, more of them the better it is. It goes by the clock rather than
 * the match's dice, so nothing else in the match comes out differently for it.
 */
export function hasWits(id: number, time: number, tactics: number): boolean {
  const share = Math.max(0, (tactics - DOGFIGHT.witless) / (1 - DOGFIGHT.witless)) ** 1.5;
  const spell = Math.floor(time / DOGFIGHT.wits + id * 0.37);
  let h = Math.imul(spell + 1, 0x9e3779b1) ^ Math.imul(id + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 2 ** 32 < share;
}

/** Which side of you a rival flyer has you in its sights from. */
export type Side = "tail" | "left" | "right" | "ahead";

/** Which side of `p` rival flyer `o` is on, if it's close by and pointed at them. */
function bearsDown(o: Player, p: Player): { side: Side; d: number } | undefined {
  if (o.team === p.team || o.out > 0 || o.stun > 0 || !flies(o.def) || cloaked(o) || lostTrack(o, p.id)) return undefined;
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dz);
  if (d >= DOGFIGHT.tailRange * 0.8 || d < 0.5) return undefined;
  if ((dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d <= 0.8) return undefined;
  // The Night Bat's belly turret sits .3 m up and aims for your chest; flying its straight
  // sniping run it only fires down out of its side.
  if (o.def.weapon === "belly" && (o.scopeT > 0 || (o.gunMode === 0 && !bellyBears(p.y + 0.9 - (o.y + 0.3), d)))) return undefined;
  if ((dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d > 0.3) return { side: "tail", d };
  const round = wrap(Math.atan2(-dx, -dz) - p.heading);
  return { side: Math.abs(round) < DOGFIGHT.view ? "ahead" : round > 0 ? "left" : "right", d };
}

/** The nearest rival flyer with `p` in its sights from any side that `counts`. */
function nearestThreat(m: Match, p: Player, counts: (side: Side) => boolean): { who: Player; side: Side } | undefined {
  if (!flies(p.def) || p.out > 0) return undefined;
  let best: { who: Player; side: Side } | undefined;
  let bestD = Infinity;
  for (const o of m.players) {
    const from = bearsDown(o, p);
    if (!from || from.d >= bestD || !counts(from.side)) continue;
    best = { who: o, side: from.side };
    bestD = from.d;
  }
  return best;
}

/**
 * The nearest rival flyer on `p`'s tail, for the warning. It goes by where they are and which way they point, as that's
 * all another phone knows of them online; where this phone runs the CPUs, one that has lost `p` doesn't count.
 */
export function onTail(m: Match, p: Player): Player | undefined {
  return nearestThreat(m, p, (side) => side === "tail")?.who;
}

/**
 * The rival flyer to warn `p` of, and where it is. For most flyers that's one on their tail. The Night Bat's bomber is
 * fought from every side, so there it's one on the left or right too; one ahead you can see for yourself, except down
 * the sniper's sights, which look out of the side.
 */
export function threat(m: Match, p: Player): { who: Player; side: Side } | undefined {
  const bomber = p.def.weapon === "belly";
  const sniping = p.scopeT > 0;
  return nearestThreat(m, p, (side) => side === "tail" || (bomber && (side !== "ahead" || sniping)));
}

/** Whether rival `o` is still where the warning about it said, `side`: not once it has cloaked, or crossed from your left to your right, say. */
export function stillThere(p: Player, o: Player, side: Side): boolean {
  if (cloaked(o)) return false;
  const round = wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.heading);
  return side === "left" ? round > 0 : side === "right" ? round < 0 : true;
}

/** Whether the person in bomber `o` can tell `p` is coming: it's ahead of them, in the picture, or the warning is about it. */
export function seesComing(m: Match, o: Player, p: Player): boolean {
  if (o.scopeT <= 0 && Math.abs(wrap(Math.atan2(p.x - o.x, p.z - o.z) - o.heading)) < DOGFIGHT.view) return true;
  return threat(m, o)?.who === p;
}

/**
 * Keeps a ROLL or LOOP that you press while a hit has you flinching, and lets it go the moment you can fly again. With
 * someone on your tail you're hit just when you reach for it, and the press used to be lost.
 */
export class StuntPress {
  private roll = 0;
  private loop = false;
  private left = 0;

  /** One step, with what was pressed in it. Returns the stunt to ask for now, if any. */
  step(dt: number, flinching: boolean, roll: number, loop: boolean): { roll: number; loop: boolean } {
    if (roll || loop) {
      this.roll = roll;
      this.loop = loop;
      this.left = DOGFIGHT.pressWait;
    } else if (this.left > 0) this.left -= dt;
    const ask = !flinching && this.left > 0;
    const out = { roll: ask ? this.roll : 0, loop: ask && this.loop };
    if (ask) this.left = 0;
    return out;
  }
}
