/**
 * The Stealth Eagle: a flying wing with an eagle's head, talons and feathers. The sim (sim.ts) hands it over to this
 * file for its three weapons.
 *
 * - FIRE is the mini gun. It marks the rival nearly ahead (gunMark) and shows where to put the sights, and with a mark
 *   its barrels settle to a tighter stream, but it never turns a round toward anybody: the rounds go where the plane's
 *   nose points, and hitting is up to whoever flies it.
 * - LASER, held, locks on to the rival most nearly ahead. After STEALTH.laserLock seconds of lock it fires by itself
 *   for laserHearts. The only way out is an evasive move (a roll, a loop, a jump, a dive under water, a helicopter's
 *   sudden climb or drop, flares, smoke) begun in the last laserWindow seconds: any earlier and the lock rides it out.
 *   Tapped, or let go with nobody to lock on to, it burns a straight line along the ground ahead: the beam runs down
 *   it, the line stands in flames for a few seconds, and a burnt streak stays behind.
 * - BOMB is "Brings the Rain": the plane climbs, holds dead straight and walks ten little fat bombs down a line, each
 *   with a wider burst than the last. Then it's a minute before the bay is full again.
 *
 * And it cloaks: after STEALTH.cloakAfter seconds in the air without fighting (firing, or being hit) it takes on the look
 * of whatever is behind it and flies a little faster. Rivals can't lock on to it, mark it or be helped to aim at it, and
 * CPU rivals only notice it right up close; what hits it still hurts. Reaching for a weapon drops the cloak, and for
 * STEALTH.cloakShow seconds it's there to be seen before anything fires. So does a hit, or picking up a flag.
 *
 * The run counts down on Player.nukeT, and the laser's lock rides on lockTarget, lockT and lockHoldT, so the online
 * messages, the sights and the warnings carry them as they do the other planes'.
 */
import { flies, isHeli } from "./animals";
import { inWorld } from "./terrain";
import { hitHull } from "./carrier";
import {
  type Firecracker,
  type Input,
  type Match,
  type Player,
  type Skill,
  type Team,
  STEP,
  damageBuildingsAt,
  damageStrykerAt,
  damageTowersAt,
  hitHealFlag,
  hitMiniFish,
  inSmoke,
  useItem,
  pop,
  tune,
  wrapAngle,
} from "./sim";
import { lostTrack } from "./dogfight";
import { lifting, sheltered } from "./lift";
import { mindRand } from "./botbrain";
import { camouflaged, isPatrol, spotRange } from "./patrol";

/** The Stealth Eagle's knobs, the way `tune` holds everyone else's. Meters, seconds and hearts. */
export const STEALTH = {
  /** Rounds a second, how fast they leave (the plane's own speed comes on top) and how long they fly. */
  gunRate: 20,
  gunSpeed: 52,
  gunLife: 0.62,
  /** What every five rounds that land cost (hearts). They don't make anyone flinch, so whoever they're on can still fly out of them. */
  gunHearts: 0.5,
  /**
   * A pass over a bomber only has time for a few of them to land. So on Medium and Hard, with a CPU flying the Eagle and a
   * person the Night Bat, this many cost a whole heart: as hard on the bomber as the old Eagle's confetti (see #201).
   */
  gunBomberRounds: 6,
  /** How far a round strays (radians): with nobody marked, and with a rival marked. */
  gunSpread: 0.03,
  gunSteady: 0.012,
  /** Flying low and level, the stream comes down to chest height this far ahead. */
  gunLevel: 28,
  /** Seconds of firing until it overheats, and to cool down. */
  gunHeat: 3.6,
  gunCool: 2.6,
  /** The mark: how far off the nose it takes a rival, and how far off it keeps one (radians). */
  markCone: 0.42,
  markKeep: 0.62,
  /** The lock: how long, and the last part of it in which a dodge works. */
  laserLock: 1.5,
  laserWindow: 0.5,
  laserHearts: 3,
  laserReload: 20,
  laserRange: 46,
  laserCone: 0.6,
  laserKeep: 1.2,
  /** Held for less than this it's a tap: a shot at the ground. */
  laserTap: 0.2,
  /** The line on the ground: where it starts ahead of the plane, how long it is, and how long the beam takes down it. */
  lineNear: 6,
  lineLength: 26,
  lineSweep: 0.5,
  /** What the beam does to anyone it crosses, how wide it is, and how high over the ground it still catches them. */
  lineHearts: 1,
  lineHalf: 1.5,
  lineTall: 2.6,
  /** The flames: how long they stand, half their width, and what they do every burnEvery seconds. */
  burnTime: 5,
  burnHalf: 1.2,
  burnHearts: 0.5,
  burnEvery: 1,
  /** How far a dodged shot burns on past where its target was. */
  missLength: 9,
  /** How long the burnt streak stays (only for show). */
  streakTime: 30,
  /** Brings the Rain: how many bombs, the doors opening, the gap between bombs, and the last of it as they close. */
  rainBombs: 10,
  rainDoors: 0.55,
  rainGap: 0.3,
  rainClose: 0.4,
  rainReload: 60,
  /** It flies this much faster on the run, and climbs to this height for it (staying low with a flag). */
  rainPace: 1.25,
  rainHeight: 9.5,
  rainClimb: 12,
  /** How wide the first bomb and the last one burst; those between grow evenly. */
  rainNear: 5,
  rainFar: 7,
  /** Hearts within rainCore meters, and out to the edge; and how high over the ground a burst reaches. */
  rainCore: 2.5,
  rainCoreDamage: 2,
  rainDamage: 1,
  rainTall: 4,
  /** The cloak: how long it has to fly without fighting, how much faster it is then, and how long it shows before it can fire. */
  cloakAfter: 10,
  cloakPace: 1.15,
  cloakShow: 1.2,
  /** A CPU rival notices a cloaked one only this close (meters). */
  cloakSpot: 9,
};

/** How long a run lasts from the doors opening to the doors shut. */
export const RAIN_TIME = STEALTH.rainDoors + STEALTH.rainGap * (STEALTH.rainBombs - 1) + STEALTH.rainClose;

/** A line the laser burnt along the ground: from (x0, z0) to (x1, z1), `age` seconds old. */
export interface BurnLine {
  owner: number;
  team: Team;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  age: number;
  /** Everyone the beam itself has already hit. */
  hit: number[];
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** How wide bomb `k` (from 0) of a run bursts. */
export function rainReach(k: number): number {
  const u = clamp(k / Math.max(1, STEALTH.rainBombs - 1), 0, 1);
  return Math.round((STEALTH.rainNear + (STEALTH.rainFar - STEALTH.rainNear) * u) * 2) / 2;
}

/** Whether it's on a bombing run: it holds its heading and its height by itself until the last bomb is away. */
export function raining(p: Player): boolean {
  return p.def.special === "rain" && p.nukeT > 0;
}

/* ------------------------------------------------- The cloak --------------------------------------------------- */

/** Whether it's cloaked now: a Stealth Eagle in peace, or a Patrol Python sitting hidden (see patrol.ts). */
export function cloaked(p: Player): boolean {
  return (p.quietT >= STEALTH.cloakAfter && p.out <= 0) || camouflaged(p);
}

/** Nothing can lock on to `o` or help anyone aim at it: it's in a smoke screen, cloaked, or in an eagle's talons (see lift.ts). */
export function hidden(m: Match, o: Player): boolean {
  return cloaked(o) || o.liftBy >= 0 || inSmoke(m, o);
}

/** Whether CPU `p` can't tell where rival `o` is: it lost it in a dogfight, or it's cloaked and not right by it. */
export function unseen(p: Player, o: Player): boolean {
  return lostTrack(p, o.id) || o.liftBy >= 0 || (cloaked(o) && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 > (isPatrol(o) ? spotRange(p) : STEALTH.cloakSpot) ** 2);
}

/** Reached for while it was cloaked, to go off once it has shown itself: LASER still held, LASER tapped, the rain, an item. */
const WANT = { hold: 1, line: 2, rain: 4, item: 8 };

/** Items that are an attack, so the cloak has to come off first. */
const attacks = (item: Player["item"]): boolean => item === "triple" || item === "missile" || item === "lightning" || item === "blast";

/** It's in a fight: the quiet starts over, and if it was cloaked it shows, with its weapons shut for cloakShow seconds. */
export function breakCloak(m: Match, p: Player): void {
  if (cloaked(p)) {
    p.showT = STEALTH.cloakShow;
    p.cloakWant = 0;
    m.events.push({ kind: "cloak", x: p.x, y: p.y, z: p.z, player: p.id, on: false });
  }
  p.quietT = 0;
}

/** The cloak comes on: every CPU rival that wasn't right by it loses it. */
function cloak(m: Match, p: Player): void {
  p.quietT = STEALTH.cloakAfter;
  p.spotT = -1e9;
  for (const o of m.players) {
    if (!o.cpu || o.team === p.team || !unseen(o, p)) continue;
    const i = o.mind.aware.indexOf(p.id);
    if (i >= 0) {
      o.mind.aware.splice(i, 1);
      o.mind.awareT.splice(i, 1);
    }
    if (o.foe === p.id) {
      o.foe = -1;
      o.firing = false;
      o.thinkCd = 0;
    }
  }
  m.events.push({ kind: "cloak", x: p.x, y: p.y, z: p.z, player: p.id, on: true });
}

/**
 * One step of the cloak, before it moves and before anything fires. A guest runs this for its own plane too, so it speeds
 * up and shows itself without waiting to hear from the host.
 */
export function stepCloak(m: Match, p: Player, input: Input, stunned: boolean): void {
  p.showT = Math.max(0, p.showT - STEP);
  if (p.showT < 1e-6) p.showT = 0;
  const reaches =
    !stunned &&
    (((!!input.fire || input.throwPressed) && p.overheat <= 0) ||
      (!!input.guard && p.specialCd <= 0) ||
      (input.jump && !p.jumpWasHeld && p.bombCd <= 0 && !lifting(m, p)) ||
      (input.useItem && attacks(p.item)));
  if (reaches || stunned || p.carrying >= 0 || p.lockHoldT > 0 || raining(p)) breakCloak(m, p);
  else if (!cloaked(p)) {
    p.quietT += STEP;
    if (p.quietT >= STEALTH.cloakAfter - 1e-6) cloak(m, p);
  }
}

/**
 * Its weapons, once a step (`act`, so never in a guest's own guess). While it's showing itself they're shut: what was
 * pressed is kept, and goes the moment they open.
 */
export function stepArms(m: Match, p: Player, input: Input, stunned: boolean, jumpEdge: boolean): void {
  const guard = !stunned && !!input.guard;
  if (p.showT > 0) {
    if (guard) p.cloakWant |= WANT.hold;
    else if (p.cloakWant & WANT.hold && !stunned) p.cloakWant = (p.cloakWant & ~WANT.hold) | WANT.line;
    if (jumpEdge) p.cloakWant |= WANT.rain;
    if (!stunned && input.useItem && attacks(p.item)) p.cloakWant |= WANT.item;
    stepRain(m, p);
    stepGatling(m, p, false);
    return;
  }
  if (stunned) {
    // A hit that stuns it holds the lock where it was, and whatever it was reaching for.
    stepRain(m, p);
    stepGatling(m, p, false);
    return;
  }
  const want = p.cloakWant;
  p.cloakWant = 0;
  if (jumpEdge || want & WANT.rain) startRain(m, p);
  stepRain(m, p);
  stepGatling(m, p, !!input.fire || input.throwPressed);
  // (Let go just as it finished showing, or before: that was a tap.)
  if (want & (WANT.line | WANT.hold) && !guard && p.specialCd <= 0 && !raining(p)) burnGround(m, p);
  else stepLaser(m, p, guard);
  if (want & WANT.item && attacks(p.item)) useItem(m, p);
}

/** Whether an item it's pressing for has to wait for it to show itself first. */
export function itemWaits(p: Player): boolean {
  return p.showT > 0 && attacks(p.item);
}

/* ------------------------------------------------ The mini gun ------------------------------------------------- */

/**
 * Where a round fired now would start and how fast it would go: along the nose, which tips with the plane as it climbs
 * and dives. Flying low and level the barrels hang a little, so the stream meets the ground ahead at chest height.
 */
export function gunLine(m: Match, p: Player): { x: number; y: number; z: number; vx: number; vy: number; vz: number } {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  // Where the barrels end on the model (see GATLING in stealthshape.ts).
  const x = p.x + fx * 1.9;
  const y = p.y + 0.72;
  const z = p.z + fz * 1.9;
  // The same tilt the plane is drawn with.
  let pitch = clamp(p.vy * 0.04, -0.4, 0.4);
  // How fast it's climbing or diving of its own accord, over what rising and falling ground does to its height.
  const slope = (m.field.surfaceAt(p.x + fx * 2, p.z + fz * 2) - m.field.surfaceAt(p.x - fx * 2, p.z - fz * 2)) / 4;
  const own = Math.abs(p.vy - slope * p.speed);
  if (p.alt < 4 && own < 5) {
    const d = STEALTH.gunLevel;
    const low = clamp(Math.atan2(m.field.surfaceAt(p.x + fx * d, p.z + fz * d) + 0.9 - y, d), -0.35, 0.25);
    pitch = low + (pitch - low) * clamp((own - 3) / 2, 0, 1);
  }
  const s = STEALTH.gunSpeed;
  return { x, y, z, vx: fx * Math.cos(pitch) * s + p.sx, vy: Math.sin(pitch) * s + p.vy * 0.5, vz: fz * Math.cos(pitch) * s + p.sz };
}

/** How far a round gets before it's spent. */
export function gunReach(p: Player): number {
  return (STEALTH.gunSpeed + Math.max(0, p.speed)) * STEALTH.gunLife;
}

/** The rival the mini gun has marked: the one most nearly ahead in its reach. It holds on to `kept` a little longer. */
export function gunMark(m: Match, p: Player, kept = -1): Player | undefined {
  const reach = gunReach(p) + 6;
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of m.players) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o) || lostTrack(p, o.id)) continue;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const d = Math.hypot(ox, oz);
    if (d > reach || d < 1) continue;
    const off = Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading));
    if (off > (o.id === kept ? STEALTH.markKeep : STEALTH.markCone)) continue;
    const score = (off / STEALTH.markCone + d / reach) * (o.id === kept ? 0.6 : 1) * (o.carrying >= 0 ? 0.8 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/**
 * The sights on a marked rival: `lead` is where they'll be when a round gets there, and `pip` is where a round fired
 * now would be by then. Fly the pip onto the lead and the stream hits; `on` says when it would.
 */
export function gunSights(m: Match, p: Player, o: Player): { lead: [number, number, number]; pip: [number, number, number]; on: boolean } {
  const g = gunLine(m, p);
  const v = Math.hypot(g.vx, g.vz) || 1;
  let t = Math.hypot(o.x - g.x, o.z - g.z) / v;
  // Twice round is plenty: the flight is a fraction of a second.
  for (let i = 0; i < 2; i++) t = Math.hypot(o.x + (o.sx + o.kx) * t - g.x, o.z + (o.sz + o.kz) * t - g.z) / v;
  t = Math.min(t, STEALTH.gunLife);
  const lead: [number, number, number] = [o.x + (o.sx + o.kx) * t, o.y + 0.8 + (flies(o.def) ? o.vy * t * 0.5 : 0), o.z + (o.sz + o.kz) * t];
  const pip: [number, number, number] = [g.x + g.vx * t, g.y + g.vy * t, g.z + g.vz * t];
  const flat = Math.hypot(pip[0] - lead[0], pip[2] - lead[2]);
  const up = pip[1] - (lead[1] - 0.8);
  return { lead, pip, on: flat < tune.confettiReach && up > -1 && up < 2.4 };
}

/** FIRE held: the barrels pour rounds out along the nose till they overheat. */
export function stepGatling(m: Match, p: Player, trigger: boolean): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / STEALTH.gunCool;
    return;
  }
  // The bay doors are open: the gun waits.
  if (!trigger || p.out > 0 || raining(p)) {
    p.heat = Math.max(0, p.heat - STEP / STEALTH.gunCool);
    return;
  }
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.heat += (STEP / STEALTH.gunHeat) * fireMult;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = STEALTH.gunCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  p.gunCd += (1 / STEALTH.gunRate) * fireMult;
  const g = gunLine(m, p);
  const spread = gunMark(m, p) ? STEALTH.gunSteady : STEALTH.gunSpread;
  const flat = Math.hypot(g.vx, g.vz);
  const yaw = Math.atan2(g.vx, g.vz) + (m.rng() - 0.5) * 2 * spread;
  const vy = g.vy + (m.rng() - 0.5) * 2 * spread * flat;
  // The barrels spin, so the rounds leave round a small ring.
  const ring = m.nextFireId * 2.1;
  const side = Math.cos(ring) * 0.14;
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: g.x + Math.cos(p.heading) * side,
    y: g.y + Math.sin(ring) * 0.1,
    z: g.z - Math.sin(p.heading) * side,
    vx: Math.sin(yaw) * flat,
    vy,
    vz: Math.cos(yaw) * flat,
    skidding: false,
    life: STEALTH.gunLife,
    bomb: false,
    confetti: true,
    style: "tracer",
  };
  m.fires.push(shot);
  m.events.push({ kind: "minigun", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/* -------------------------------------------------- The laser -------------------------------------------------- */

/** Every Stealth Eagle with a laser lock building this step, so the CPUs it's on needn't look for it. */
let lasing: Player[] = [];

export function gatherLasers(m: Match): void {
  lasing = m.players.filter((p) => p.def.ability === "laser" && p.lockHoldT > 0 && p.lockTarget >= 0 && p.out <= 0);
}

/** Whoever has a laser lock building on `p`: the one nearest to firing. */
export function laserOn(p: Player): Player | undefined {
  let best: Player | undefined;
  for (const o of lasing) if (o.lockTarget === p.id && o.team !== p.team && (!best || o.lockT > best.lockT)) best = o;
  return best;
}

/** What to do about a laser lock at the last moment, in a word: what this rider can do right now ("" for nothing). */
export function dodgeWord(p: Player): string {
  if (p.def.ship) return "";
  if (isHeli(p.def)) return p.def.ability === "flares" && p.specialCd <= 0 ? "FLARES" : "CLIMB";
  if (flies(p.def)) return p.rollCd <= 0 ? "ROLL" : p.loopCd <= 0 ? "LOOP" : "";
  return p.onSurface || p.coyoteT > 0 ? "JUMP" : "";
}

/** Whether the laser `by` has locking on to `p` will miss for a dodge `p` has begun already, once it fires. */
export function laserBeaten(m: Match, p: Player, by: Player): boolean {
  return m.time - p.evadeAt + Math.max(0, STEALTH.laserLock - by.lockT) <= STEALTH.laserWindow + 1e-6;
}

/** An evasive move begun now: what a laser lock in its last moments misses. */
export function markEvade(m: Match, p: Player): void {
  p.evadeAt = m.time;
}

/** A helicopter can't roll or jump: a hard climb or drop, begun afresh, is its evasive move. */
export function heliEvades(m: Match, p: Player, climb: number): void {
  const way = climb > 0.5 ? 1 : climb < -0.5 ? -1 : 0;
  if (way !== 0 && way !== p.climbWay && !p.onSurface) markEvade(m, p);
  p.climbWay = way;
}

function canLase(p: Player, o: Player, cone: number, range: number): boolean {
  if (o.team === p.team || o.out > 0 || o.liftBy >= 0 || (o.craft > 0 && o.launchT > 0)) return false;
  const ox = o.x - p.x;
  const oz = o.z - p.z;
  if (ox * ox + oz * oz > range * range) return false;
  return Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading)) <= cone;
}

/** The rival the laser would start on: the one most nearly ahead, flag carriers first. Not one it can't see. */
export function laserCandidate(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of m.players) {
    if (!canLase(p, o, STEALTH.laserCone, STEALTH.laserRange) || o.diving || hidden(m, o) || lostTrack(p, o.id)) continue;
    const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
    const score = (off / STEALTH.laserCone + Math.hypot(o.x - p.x, o.z - p.z) / STEALTH.laserRange) * (o.carrying >= 0 ? 0.6 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/** Its lock is gone, or let go. */
function dropLock(m: Match, p: Player): void {
  if (p.lockTarget >= 0) m.events.push({ kind: "laserDrop", player: p.id, target: p.lockTarget });
  p.lockTarget = -1;
  p.lockT = 0;
}

/** LASER: held it locks on and then fires by itself; tapped, or let go with nobody locked, it burns the ground. */
export function stepLaser(m: Match, p: Player, held: boolean): void {
  if (p.specialCd > 0 || raining(p)) {
    dropLock(m, p);
    p.lockHoldT = 0;
    return;
  }
  if (held) {
    p.lockHoldT += STEP;
    if (p.lockHoldT <= STEALTH.laserTap) return;
    const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
    if (cur && canLase(p, cur, STEALTH.laserKeep, STEALTH.laserRange * 1.2)) {
      p.lockT += STEP;
      if (p.lockT >= STEALTH.laserLock - 1e-6) fireLaser(m, p, cur);
      return;
    }
    dropLock(m, p);
    const next = laserCandidate(m, p);
    if (next) {
      p.lockTarget = next.id;
      m.events.push({ kind: "laserLock", player: p.id, target: next.id });
    }
    return;
  }
  if (p.lockHoldT > 0 && p.lockTarget < 0) burnGround(m, p);
  dropLock(m, p);
  p.lockHoldT = 0;
}

/** The lock is full: the shot goes, and hits unless its target began a dodge in the last moments of it. */
function fireLaser(m: Match, p: Player, o: Player): void {
  p.specialCd = STEALTH.laserReload;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
  const dodged = m.time - o.evadeAt <= STEALTH.laserWindow + 1e-6;
  const dx = o.x - p.x;
  const dz = o.z - p.z;
  const d = Math.hypot(dx, dz) || 1;
  if (dodged) {
    // It goes where they were a moment ago, and burns on along the ground behind them.
    const bx = clamp(o.x - o.sx * 0.25, o.x - 3, o.x + 3);
    const bz = clamp(o.z - o.sz * 0.25, o.z - 3, o.z + 3);
    m.events.push({ kind: "laser", x: bx, y: m.field.surfaceAt(bx, bz), z: bz, player: p.id, target: o.id, hit: false });
    // Clear of the spot they dodged from, so landing back on it is safe, and it can't hit them on its way by.
    lay(m, p, bx + (dx / d) * 1.8, bz + (dz / d) * 1.8, dx / d, dz / d, STEALTH.missLength, o.id);
    return;
  }
  m.events.push({ kind: "laser", x: o.x, y: o.y + 0.7, z: o.z, player: p.id, target: o.id, hit: true });
  // A roll begun too soon doesn't save it: the lock rode it out.
  const roll = o.rollT;
  o.rollT = 0;
  pop(m, o, p.id, dx, dz, 2, STEALTH.laserHearts);
  if (o.out <= 0) o.rollT = roll;
}

/** A shot at the ground: a straight line of it, ahead along the nose. */
function burnGround(m: Match, p: Player): void {
  p.specialCd = STEALTH.laserReload;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  lay(m, p, p.x + fx * STEALTH.lineNear, p.z + fz * STEALTH.lineNear, fx, fz, STEALTH.lineLength);
}

/** Lay a burning line from (x, z) along (fx, fz), stopping at the edge of the world. */
function lay(m: Match, p: Player, x: number, z: number, fx: number, fz: number, length: number, spare = -1): void {
  let far = 0;
  while (far + 1 <= length && inWorld(x + fx * (far + 1), z + fz * (far + 1))) far++;
  const line: BurnLine = { owner: p.id, team: p.team, x0: x, z0: z, x1: x + fx * far, z1: z + fz * far, age: 0, hit: spare >= 0 ? [spare] : [] };
  m.burns.push(line);
  if (m.burns.length > 24) m.burns.shift();
  m.events.push({ kind: "laserLine", x, z, tx: line.x1, tz: line.z1, player: p.id });
}

/** How long the beam takes to run down a line: short ones go quicker. */
export function sweepTime(length: number): number {
  return STEALTH.lineSweep * clamp(length / STEALTH.lineLength, 0.25, 1);
}

/** The burning lines: the beam runs down each one, then it stands in flames until it burns out. */
export function stepBurns(m: Match): void {
  if (m.burns.length === 0) return;
  for (const b of m.burns) {
    const lx = b.x1 - b.x0;
    const lz = b.z1 - b.z0;
    const length = Math.hypot(lx, lz);
    const sweep = sweepTime(length);
    const was = Math.min(1, b.age / sweep);
    b.age += STEP;
    const front = Math.min(1, b.age / sweep);
    const ux = length > 0.01 ? lx / length : 0;
    const uz = length > 0.01 ? lz / length : 1;
    for (const p of m.players) {
      if (p.team === b.team || p.out > 0 || sheltered(p)) continue;
      const rx = p.x - b.x0;
      const rz = p.z - b.z0;
      const along = rx * ux + rz * uz;
      if (along < -1.5 || along > length + 1.5) continue;
      const off = Math.abs(rx * uz - rz * ux);
      if (off > STEALTH.lineHalf) continue;
      const at = clamp(along / Math.max(0.01, length), 0, 1);
      if (at > front) continue;
      const high = p.y - m.field.surfaceAt(p.x, p.z);
      if (at >= was - 0.02 && was < 1 && high < STEALTH.lineTall && !b.hit.includes(p.id)) {
        // The beam itself, as it goes by.
        b.hit.push(p.id);
        p.burnCd = Math.max(p.burnCd, STEALTH.burnEvery);
        pop(m, p, b.owner, ux, uz, 1, STEALTH.lineHearts);
      } else if (along > -0.4 && along < length + 0.4 && off < STEALTH.burnHalf && high < 1.1 && p.burnCd <= 0 && !m.field.isWater(p.x, p.z)) {
        // Standing in the flames. It doesn't knock them about, so they can get out.
        p.burnCd = STEALTH.burnEvery;
        pop(m, p, b.owner, 0, 0, 0.2, STEALTH.burnHearts, false);
      }
    }
    // What stands on the line, every couple of meters as the beam reaches it.
    for (let k = Math.floor((was * length) / 2.5) + (was > 0 ? 1 : 0); was < 1 && k * 2.5 <= front * length; k++) {
      const x = b.x0 + ux * k * 2.5;
      const z = b.z0 + uz * k * 2.5;
      const y = m.field.surfaceAt(x, z);
      damageBuildingsAt(m, x, z, 1.6, 1);
      damageTowersAt(m, x, z, 1.4, b.team, 1);
      damageStrykerAt(m, x, z, 1.4, b.team, 1, b.owner);
      hitHealFlag(m, x, z, b.team, STEALTH.lineHalf);
      hitMiniFish(m, x, y + 1, z, b.team, STEALTH.lineHalf, 1);
      hitHull(m, x, y, z, 0.8, b.team, 0.5, b.owner, "blast");
    }
  }
  m.burns = m.burns.filter((b) => b.age < STEALTH.burnTime);
}

/** The way out of the flames for whoever's standing in a rival's: straight off to the nearer side. */
export function burnEscape(m: Match, p: Player): [number, number] | null {
  for (const b of m.burns) {
    if (b.team === p.team) continue;
    const lx = b.x1 - b.x0;
    const lz = b.z1 - b.z0;
    const length = Math.hypot(lx, lz) || 1;
    const rx = p.x - b.x0;
    const rz = p.z - b.z0;
    const along = (rx * lx + rz * lz) / length;
    const off = (rx * lz - rz * lx) / length;
    if (along < -1 || along > length + 1 || Math.abs(off) > STEALTH.burnHalf + 0.4) continue;
    const side = off >= 0 ? 1 : -1;
    return [(lz / length) * side, (-lx / length) * side];
  }
  return null;
}

/* ----------------------------------------------- Brings the Rain ----------------------------------------------- */

/** BOMB: the doors open and the run begins. */
export function startRain(m: Match, p: Player): void {
  // (Not with a teammate hanging under the doors: see lift.ts.)
  if (p.bombCd > 0 || p.nukeT > 0 || p.out > 0 || lifting(m, p)) return;
  p.bombCd = STEALTH.rainReload;
  p.nukeT = RAIN_TIME;
  // The wing goes level: no roll or loop carries on into it.
  p.rollT = p.loopT = 0;
  m.events.push({ kind: "rain", x: p.x, y: p.y, z: p.z, player: p.id, h: p.heading });
}

/** Let the next bomb go when it's due (nukeT, counting down, says how far into the run it is). */
export function stepRain(m: Match, p: Player): void {
  if (!raining(p)) return;
  for (let k = 0; k < STEALTH.rainBombs; k++) {
    const due = RAIN_TIME - STEALTH.rainDoors - k * STEALTH.rainGap;
    if (p.nukeT > due || p.nukeT + STEP <= due) continue;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    // Left and right bay in turn.
    const side = k % 2 === 0 ? 0.28 : -0.28;
    const v = Math.max(0, p.speed);
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x: p.x + fz * side,
      y: p.y - 0.5,
      z: p.z - fx * side,
      vx: fx * v * 0.8,
      vy: -2,
      vz: fz * v * 0.8,
      skidding: false,
      life: 5,
      bomb: true,
      style: "rain",
      reach: rainReach(k),
    });
    m.events.push({ kind: "rainDrop", x: p.x, y: p.y - 0.5, z: p.z, player: p.id, n: k + 1 });
  }
}

/** One of the little fat bombs comes down. Unlike a plain bomb it isn't put off by the flinch from the one before. */
export function rainBlast(m: Match, f: Firecracker, surf: number): void {
  const r = f.reach ?? (STEALTH.rainNear + STEALTH.rainFar) / 2;
  m.events.push({ kind: "boom", x: f.x, y: surf, z: f.z, player: f.owner, reach: r, mini: true });
  for (const p of [...m.players]) {
    if (p.team === f.team || p.out > 0 || sheltered(p)) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r || Math.abs(p.y - surf) > STEALTH.rainTall) continue;
    const core = d2 < STEALTH.rainCore * STEALTH.rainCore;
    pop(m, p, f.owner, dx || 1, dz, core ? 2 : 1, core ? STEALTH.rainCoreDamage : STEALTH.rainDamage);
  }
  hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, r, 1);
  hitHull(m, f.x, surf, f.z, r - 1.5, f.team, STEALTH.rainDamage, f.owner, "blast");
  hitHealFlag(m, f.x, f.z, f.team, r);
  damageBuildingsAt(m, f.x, f.z, r, 1.5);
  damageTowersAt(m, f.x, f.z, r, f.team, 1);
  damageStrykerAt(m, f.x, f.z, r, f.team, 1.5, f.owner);
}

/* ------------------------------------------------ The CPU pilots ----------------------------------------------- */

/** Rivals low over the strip ahead: from `near` to `far` meters along the nose and `half` either side of it. */
function along(m: Match, p: Player, near: number, far: number, half: number): Player[] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  return m.players.filter((o) => {
    if (o.team === p.team || o.out > 0 || sheltered(o) || o.y - m.field.surfaceAt(o.x, o.z) > 2.6) return false;
    const rx = o.x - p.x;
    const rz = o.z - p.z;
    const a = rx * fx + rz * fz;
    return a > near && a < far && Math.abs(rx * fz - rz * fx) < half;
  });
}

/** Whether a CPU pilot fires the mini gun: only once the stream would meet somebody, near enough to where it's led. */
export function cpuGatling(m: Match, p: Player, sk: Skill, early = false): boolean {
  if (p.overheat > 0 || (sk.itemSmart && p.heat > 0.8) || raining(p)) return (p.firing = false);
  if (sk.itemSmart && !p.firing && p.heat > 0.35) return false;
  // Cloaked, it has to show itself before it can fire: it does that on the way in, so it's ready as it comes into reach.
  if (cloaked(p)) {
    const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
    if (!foe || foe.team === p.team || foe.out > 0 || sheltered(foe) || unseen(p, foe) || hidden(m, foe)) return (p.firing = false);
    const off = Math.abs(wrapAngle(Math.atan2(foe.x - p.x, foe.z - p.z) - p.heading));
    return off < 0.5 && Math.hypot(foe.x - p.x, foe.z - p.z) < gunReach(p) + p.speed * STEALTH.cloakShow * 0.6;
  }
  const o = gunMark(m, p, p.foe);
  if (!o || o.stun > 0 || (early && !o.cpu && o.def.weapon === "belly")) return (p.firing = false);
  const s = gunSights(m, p, o);
  const d = Math.hypot(o.x - p.x, o.z - p.z);
  if (d > gunReach(p) - 6) return (p.firing = false);
  const up = s.pip[1] - (s.lead[1] - 0.8);
  if (up < -1.8 || up > 3.2) return (p.firing = false);
  // Better pilots wait for a truer line; anyone keeps firing through a small wander.
  const off = Math.hypot(s.pip[0] - s.lead[0], s.pip[2] - s.lead[2]) / Math.max(4, d);
  if (off > sk.aimTol * (p.firing ? 2.4 : 1.3)) return (p.firing = false);
  if (!p.firing) p.firing = m.rng() < sk.throwRate * (o.carrying >= 0 ? 2 : 1.2) * m.aggro * 2;
  return p.firing;
}

/**
 * Its guns are fixed along its nose, and its nose tips as it climbs or dives: how a CPU pilot climbs (1) or dives (-1) to
 * lay the stream on the flyer it has marked, or undefined with nobody to lay it on.
 */
export function cpuGunClimb(m: Match, p: Player): number | undefined {
  if (raining(p) || p.loopT > 0 || p.carrying >= 0) return undefined;
  const o = gunMark(m, p, p.foe);
  if (!o || !flies(o.def)) return undefined;
  const d = Math.hypot(o.x - p.x, o.z - p.z);
  if (d < 5 || d > gunReach(p) || Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) > 0.5) return undefined;
  const { lead, pip } = gunSights(m, p, o);
  // Each meter a second up or down moves the stream about a twentieth of a meter for every meter out.
  const vy = p.vy + (lead[1] - pip[1]) / (0.048 * d);
  // (Gently down: a hard dive would send it swooping on past.)
  return clamp(vy > 0 ? vy / tune.climbRate : vy / tune.diveRate, -0.5, 1);
}

/** Whether a CPU pilot holds LASER this step: down for a rival worth it, up again quickly for a row of them. */
export function cpuLaser(m: Match, p: Player, sk: Skill): boolean {
  if (p.specialCd > 0 || raining(p) || p.stun > 0) return false;
  // Showing itself, with LASER down: it keeps it down.
  if (p.cloakWant & WANT.hold) return true;
  if (p.lockHoldT > 0) {
    if (p.lockTarget >= 0) return true;
    if (p.lockHoldT <= STEALTH.laserTap) return along(m, p, STEALTH.lineNear, STEALTH.lineNear + STEALTH.lineLength, STEALTH.lineHalf + 0.6).length < 2;
    return p.lockHoldT < 4;
  }
  if (mindRand(p.mind) > 0.05 + sk.tactics * 0.08) return false;
  if (along(m, p, STEALTH.lineNear, STEALTH.lineNear + STEALTH.lineLength, STEALTH.lineHalf).length >= 2) return true;
  const o = laserCandidate(m, p);
  if (!o) return false;
  // Far enough off that it won't have flown past them before the lock is full.
  const d = Math.hypot(o.x - p.x, o.z - p.z);
  if (d < 17 && !flies(o.def)) return false;
  return !sk.itemSmart || o.carrying >= 0 || o.hp >= 2 || flies(o.def);
}

/** Whether a CPU pilot brings the rain now: several rivals down the strip ahead, or one with a flag when it's had it a while. */
export function cpuRain(m: Match, p: Player, sk: Skill): boolean {
  if (p.bombCd > 0 || p.stun > 0 || p.nukeT > 0 || lifting(m, p)) return false;
  // Cloaked, the doors only open once it has shown itself, that much further on.
  const on = cloaked(p) ? p.speed * STEALTH.cloakShow : 0;
  const under = along(m, p, 6 + on, 48 + on, 4.5);
  let worth = under.length;
  for (const o of under) if (o.carrying >= 0) worth += 1;
  if (m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const a = wrapAngle(Math.atan2(m.stryker.x - p.x, m.stryker.z - p.z) - p.heading);
    const d = Math.hypot(m.stryker.x - p.x, m.stryker.z - p.z);
    if (d > 8 && d < 40 && Math.abs(a) < 0.15) worth += 2;
  }
  if (worth < (p.bombCd < -20 ? 1 : p.bombCd < -8 || !sk.itemSmart ? 2 : 3)) return false;
  return mindRand(p.mind) < 0.12;
}

/**
 * Whether a CPU with a laser lock building on it makes its evasive move this step. The better it is at dodging, the
 * likelier it waits for the right moment; the rest never manage it. It decides once for each lock.
 */
export function cpuDodgesLaser(p: Player, sk: Skill): boolean {
  const by = laserOn(p);
  if (!by) {
    p.laserPlan = 0;
    return false;
  }
  if (p.laserPlan === 0) {
    const open = STEALTH.laserLock - STEALTH.laserWindow;
    p.laserPlan = mindRand(p.mind) < sk.dodge * 0.5 ? open + 0.06 + mindRand(p.mind) * (STEALTH.laserWindow - 0.16) : 99;
  }
  if (by.lockT < p.laserPlan) return false;
  p.laserPlan = 99;
  return true;
}

/** How a CPU gets out of the way: which way a helicopter jinks, up if it's low and down if it's high. */
export function jink(p: Player): number {
  return isHeli(p.def) && p.alt > 6 ? -1 : 1;
}
