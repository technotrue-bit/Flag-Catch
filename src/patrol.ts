/**
 * The Patrol Python: a police officer in a big patrol truck, and the team's other kind of tank. The sim (sim.ts) drives
 * it like any other land ride and hands it over to this file for what it does that no other ride can. It has two modes,
 * and its mode button (the Dive slot) changes over from one to the other.
 *
 * PURSUIT: the lights go on and two guns come out of its sides.
 * - SIDE GUNS (FIRE, tapped): a round a tap, out of one side and then the other. A round that lands takes a heart.
 * - GRAPPLE (the special held): a lock-on, up close. The arms come down off the front bumper as it locks; then the strap
 *   goes out, catches a wheel, and the rival is on a short line for COP.hold seconds. They can still shoot, but they
 *   can hardly move, and nothing keeps the python's team from hitting them. They tug loose sooner by mashing JUMP, and
 *   hits on the truck loosen it too.
 *
 * CRUISER: lights off, and it looks after the team.
 * - CRUISE (FIRE, tapped on and off): it picks up speed and leaves a slipstream behind it. A teammate on the ground who
 *   drives along in that goes COP.draft times as fast.
 * - Sat still for COP.still seconds it's camouflaged: its own team sees it, rivals don't, and CPU rivals only the sharp
 *   ones, or right up close. Driving off ends it. A hit doesn't: it hurts, and a ripple shows that something is there.
 * - Hidden, it scans: one rival after another in sight is locked on to and marked, lit up red for its team on the field
 *   and on the map for COP.mark seconds. Nobody tells them.
 * - SPIKES (its special): a strip across the road. A rival who drives over it spins out: no hearts lost, but no way to
 *   steer or shoot for COP.spin seconds, and every shot at them counts.
 */
import { flies, shunsWater } from "./animals";
import { mindRand } from "./botbrain";
import { sheltered } from "./lift";
import {
  type Firecracker,
  type Input,
  type Match,
  type Player,
  type Skill,
  type Team,
  STEP,
  botAim,
  bumpCombo,
  canSee,
  grabBlocked,
  protectedFrom,
  queryPlayers,
  tune,
  wallBetween,
  wrapAngle,
} from "./sim";
import { hidden, unseen } from "./stealth";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";

/** The patrol truck's knobs, the way `tune` holds everyone else's. Meters, seconds, hearts and radians. */
export const COP = {
  /** Changing over from one mode to the other: how long it takes (nothing fires meanwhile). */
  shift: 0.35,
  /**
   * The side guns: the quickest two taps can follow each other, a round's damage, speed and flight, how far it strays,
   * and how far off the nose they pull onto a rival: only a little, so landing one is up to the driver.
   */
  gunGap: 0.4,
  damage: 1,
  gunSpeed: 50,
  gunLife: 0.5,
  gunSpread: 0.012,
  gunCone: 0.15,
  /** Where their muzzles are: ahead of the truck's middle, out to each side, and up. */
  gunAhead: 1.3,
  gunSide: 1.2,
  gunUp: 1,
  /**
   * The grapple: how near a rival has to be for it to start locking on and to keep at it, how far round from straight
   * ahead and how far above or below they can be, how long the lock takes, and seconds between grabs.
   */
  grabRange: 8,
  grabKeep: 9.5,
  grabCone: 0.85,
  grabTall: 3.6,
  grabLock: 0.8,
  grabCooldown: 15,
  /** How long it holds them, how long the line is from the bumper, and how much of their speed they keep on it. */
  hold: 4,
  line: 3.4,
  heldPace: 0.3,
  /** What a tug (a tap of JUMP) takes off the hold, and what a heart's damage to the truck does. */
  tug: 0.2,
  knock: 1.25,
  /** How fast the truck goes with somebody on the line, and how low it pulls a flyer. */
  towPace: 0.6,
  heldAlt: 1.3,
  /** Where the line leaves the truck: this far ahead of its middle. */
  bumper: 2.1,
  /** Cruising: how much faster the truck goes. */
  cruise: 1.22,
  /**
   * The slipstream: how much faster a teammate goes in it, how far back it reaches, how wide it is right behind the
   * truck and how it opens out, how nearly the same way they have to be headed, and how long it carries them on after.
   */
  draft: 1.28,
  draftNear: 0.5,
  draftFar: 20,
  draftHalf: 2.7,
  draftOpen: 0.1,
  draftAlong: 0.35,
  draftTail: 0.7,
  /** Camouflage: how long it has to sit still, and how slow still is. */
  still: 3,
  creep: 0.35,
  /** How near a CPU rival has to come to make a hidden one out: most of them, and the sharpest (Hard). */
  spotNear: 3,
  spotSharp: 15,
  sharp: 0.94,
  /** The scan: how far it sees, how long it takes over a rival, how long till it starts on the next, and the mark. */
  scanRange: 32,
  scanTime: 1.2,
  scanGap: 2,
  mark: 10,
  /**
   * Spikes: seconds between strips, how many of one python's can lie at once and for how long. Half a strip's length,
   * half how deep it is, where it lands (behind the truck on the move, ahead of it sitting still), and how long till it bites.
   */
  spikeCooldown: 8,
  spikeMost: 3,
  spikeLife: 30,
  spikeHalf: 2.6,
  spikeDeep: 0.75,
  spikeBack: 3.4,
  spikeAhead: 5,
  spikeArm: 0.45,
  /** Spun out: how long, how they slide on, and how long after it no strip catches them again. */
  spin: 1.6,
  spinGrip: 1.9,
  spinRest: 1.5,
} as const;

/** A spike strip on the ground, lying across `yaw`. It's gone at `until` (match time), or once it has caught somebody. */
export interface SpikeStrip {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  yaw: number;
  until: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Whether this ride is the patrol truck. */
export const isPatrol = (p: Player): boolean => p.def.ability === "patrol";

/** Whether it's sitting hidden now. */
export const camouflaged = (p: Player): boolean => p.stillT >= COP.still - 1e-6 && p.out <= 0 && isPatrol(p);

/** Whether `p` is on the end of somebody's line. */
export const held = (p: Player): boolean => p.hookBy >= 0 && p.hookT > 0 && p.out <= 0;

/** Spinning out on a strip of spikes: no steering and no shooting, but not out of anybody's reach. */
export const spinning = (p: Player): boolean => p.spunT > 0 && p.out <= 0;

/** Whether its special is ready in the mode it's in: the grapple, or a strip of spikes. */
export const patrolReady = (p: Player): boolean => p.morphT <= 0 && (p.pursuit ? p.specialCd <= 0 && p.hookOn < 0 : p.spikeCd <= 0);

/** How much faster or slower than usual anyone goes for what patrol trucks do. */
export function patrolPace(p: Player): number {
  let k = p.draftT > 0 ? COP.draft : 1;
  if (held(p)) k *= COP.heldPace;
  if (isPatrol(p)) {
    if (p.hookOn >= 0) k *= COP.towPace;
    else if (p.cruiseOn) k *= COP.cruise;
  }
  return k;
}

/** Nothing under way, as a rider starts and as they come back. */
export function freshPatrol(p: Player): void {
  p.pursuit = p.cruiseOn = false;
  p.stillT = p.spikeCd = p.scanCd = p.draftT = p.hookT = p.markT = p.beatT = 0;
  p.spunT = -COP.spinRest;
  p.hookBy = p.hookOn = -1;
}

/** The clocks of what patrol trucks do to people, for anyone. */
export function stepPatrolClocks(p: Player): void {
  p.draftT = Math.max(0, p.draftT - STEP);
  p.markT = Math.max(0, p.markT - STEP);
  p.spikeCd = Math.max(0, p.spikeCd - STEP);
  p.scanCd = Math.max(0, p.scanCd - STEP);
  p.spunT = Math.max(-COP.spinRest, p.spunT - STEP);
  p.beatT = Math.min(60, p.beatT + STEP);
}

// ---- Changing over, cruising and sitting still -----------------------------------------------------------------------

/** The mode button: lights on and guns out, or all of it away again. */
export function shiftMode(m: Match, p: Player): void {
  p.pursuit = !p.pursuit;
  p.morphT = COP.shift;
  p.beatT = 0;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
  p.cruiseOn = false;
  if (p.hookOn >= 0) letGo(m, m.players[p.hookOn], false);
  p.hookOn = -1;
  show(m, p);
  p.stillT = 0;
  m.events.push({ kind: "patrolMode", x: p.x, y: p.y, z: p.z, player: p.id, pursuit: p.pursuit });
}

/** It comes out of hiding. */
function show(m: Match, p: Player): void {
  if (camouflaged(p)) m.events.push({ kind: "camo", x: p.x, y: p.y, z: p.z, player: p.id, on: false });
  p.stillT = 0;
  if (!p.pursuit) {
    p.lockTarget = -1;
    p.lockT = 0;
  }
}

/**
 * One step of cruising and of sitting still, before it moves. A guest runs this for its own truck too, so it picks up
 * speed and hides without waiting to hear from the host.
 */
export function stepBeat(m: Match, p: Player, input: Input, stunned: boolean): void {
  const pushes = Math.hypot(input.dirX, input.dirZ) > 0.05 || !!input.back;
  if (!p.pursuit && !stunned && input.throwPressed && p.throwCd <= 0 && p.morphT <= 0) {
    p.throwCd = 0.25;
    p.cruiseOn = !p.cruiseOn;
    m.events.push({ kind: "cruise", x: p.x, y: p.y, z: p.z, player: p.id, on: p.cruiseOn });
  }
  // A hit that stuns it knocks it out of its cruise, and so does water.
  if (p.cruiseOn && (stunned || p.medium === "water")) p.cruiseOn = false;
  const hiding = camouflaged(p);
  // Driving off or jumping ends it (and a flag can't be hidden). Being hit doesn't: it's pushed about where it sits.
  const moves = !stunned && (pushes || (input.jump && !p.jumpWasHeld));
  if (p.pursuit || p.carrying >= 0 || moves || p.medium === "water" || p.hookBy >= 0) return show(m, p);
  if (hiding) {
    // (It counts on, up to a minute, so there's no telling a phone for long where it went: see codec.ts.)
    p.stillT = Math.min(60, p.stillT + STEP);
    return;
  }
  if (stunned || Math.abs(p.speed) > COP.creep || !p.onSurface) {
    p.stillT = 0;
    return;
  }
  p.stillT += STEP;
  if (p.stillT < COP.still - 1e-6) return;
  p.stillT = COP.still;
  p.cruiseOn = false;
  p.scanCd = Math.max(p.scanCd, 0.5);
  // Every CPU rival that wasn't right by it loses it.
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
  m.events.push({ kind: "camo", x: p.x, y: p.y, z: p.z, player: p.id, on: true });
}

/** How near CPU `p` has to be to make out a hidden truck: the sharpest see it from some way off, the rest only right up close. */
export const spotRange = (p: Player): number => (p.wits >= COP.sharp ? COP.spotSharp : COP.spotNear);

/** It has been hit while it was hidden: still there, still hidden, but the air shakes. */
export function ripple(m: Match, p: Player): void {
  m.events.push({ kind: "ripple", x: p.x, y: p.y, z: p.z, player: p.id });
}

// ---- The slipstream --------------------------------------------------------------------------------------------------

/** Where `o` is in the slipstream behind `p`: meters back from it and meters to one side, or null if it's not in it. */
export function inSlipstream(p: Player, o: Player): [back: number, side: number] | null {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const dx = o.x - p.x;
  const dz = o.z - p.z;
  const back = -(dx * fx + dz * fz);
  if (back < COP.draftNear || back > COP.draftFar) return null;
  const side = dx * fz - dz * fx;
  return Math.abs(side) <= COP.draftHalf + back * COP.draftOpen ? [back, side] : null;
}

/** Whether `p`'s truck is leaving a slipstream now. */
export const streaming = (p: Player): boolean => p.cruiseOn && p.out <= 0 && p.onSurface && p.speed > p.def.landSpeed * 0.5;

/** Anyone driving along behind a teammate's cruising truck is swept along. A guest works this out for its own rider too. */
export function stepDraft(m: Match, p: Player, trucks: readonly Player[]): void {
  if (!trucks.length || flies(p.def) || p.def.ship || p.diving || p.speed < 3 || held(p)) return;
  for (const c of trucks) {
    if (c === p || c.team !== p.team || !streaming(c) || Math.abs(c.y - p.y) > 4) continue;
    if (Math.cos(wrapAngle(p.heading - c.heading)) < COP.draftAlong || !inSlipstream(c, p)) continue;
    if (p.draftT <= 0) m.events.push({ kind: "draft", x: p.x, y: p.y, z: p.z, player: p.id, by: c.id });
    p.draftT = COP.draftTail;
    return;
  }
}

// ---- The truck's own step --------------------------------------------------------------------------------------------

/** What the truck's buttons do, each step it's on the field. `sk` is a CPU's skill. */
export function stepPatrol(m: Match, p: Player, input: Input, stunned: boolean, sk: Skill | undefined): void {
  // Whoever was on its line may have got off it some other way.
  if (p.hookOn >= 0) {
    const o = m.players[p.hookOn];
    if (!o || o.hookBy !== p.id) p.hookOn = -1;
    else if (o.out > 0 || o.liftBy >= 0) letGo(m, o, true);
  }
  if (p.pursuit) {
    if (!stunned && p.morphT <= 0 && input.throwPressed && p.throwCd <= 0) shoot(m, p, sk);
    stepGrapple(m, p, !stunned && p.morphT <= 0 && !!input.guard, stunned);
    return;
  }
  if (!stunned && input.special && p.spikeCd <= 0 && p.morphT <= 0) layStrip(m, p);
  stepScan(m, p);
}

// ---- The side guns ---------------------------------------------------------------------------------------------------

/** The muzzle on `side` (1 the driver's left, -1 the right). */
export function sideMuzzle(p: { x: number; y: number; z: number; heading: number }, side: number): [number, number, number] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  return [p.x + fx * COP.gunAhead + fz * side * COP.gunSide, p.y + COP.gunUp, p.z + fz * COP.gunAhead - fx * side * COP.gunSide];
}

/** The rival most nearly ahead in reach of the side guns: who a round would pull onto. */
export function sideTarget(m: Match, p: Player, cone: number = COP.gunCone): Player | undefined {
  const reach = COP.gunSpeed * COP.gunLife;
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach + 2)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o) || o.y > p.y + 9) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 1) continue;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    // (A rider's width counts for more up close.)
    if (off > cone + 0.8 / d) continue;
    const score = off + d / reach;
    if (score < bestScore) [best, bestScore] = [o, score];
  }
  return best;
}

function shoot(m: Match, p: Player, sk: Skill | undefined): void {
  // CPUs take their time between shots, the less skilled the more.
  const ease = p.cpu && sk ? 1.3 + (1 - sk.tactics) * 1.2 : 1;
  p.throwCd = COP.gunGap * ease * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  p.snipeN = p.snipeN ? 0 : 1;
  const side = p.snipeN ? 1 : -1;
  const [x, y, z] = sideMuzzle(p, side);
  const o = sideTarget(m, p);
  let yaw = p.heading;
  let pitch: number;
  if (o) {
    const d = Math.max(1, Math.hypot(o.x - x, o.z - z));
    const t = d / COP.gunSpeed;
    // A CPU aims as well as it can. For a person the gun comes round a touch, onto where they'll be.
    const want = p.cpu && sk ? botAim(p, o, sk)[0] : Math.atan2(o.x + (o.sx + o.kx) * t - x, o.z + (o.sz + o.kz) * t - z);
    const most = COP.gunCone + 1.3 / d;
    yaw += clamp(wrapAngle(want - p.heading), -most, most);
    pitch = clamp(Math.atan2(o.y + 0.9 - y, d), -0.5, 0.55);
  } else if (m.stryker?.active && m.stryker.team !== p.team && Math.abs(wrapAngle(Math.atan2(m.stryker.x - p.x, m.stryker.z - p.z) - p.heading)) < 0.4) {
    const s = m.stryker;
    yaw = Math.atan2(s.x - x, s.z - z);
    pitch = Math.atan2(s.y + 1.8 - y, Math.max(1, Math.hypot(s.x - x, s.z - z)));
  } else {
    // With nobody ahead it goes along the ground, up a hill or down it.
    const look = 16;
    const [fx, fz] = [Math.sin(p.heading), Math.cos(p.heading)];
    pitch = clamp(Math.atan2(m.field.surfaceAt(p.x + fx * look, p.z + fz * look) + 0.9 - y, look), -0.4, 0.4);
  }
  yaw += (m.rng() - 0.5) * 2 * COP.gunSpread;
  pitch += (m.rng() - 0.5) * COP.gunSpread;
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x,
    y,
    z,
    vx: Math.sin(yaw) * Math.cos(pitch) * COP.gunSpeed + p.sx * 0.5,
    vy: Math.sin(pitch) * COP.gunSpeed,
    vz: Math.cos(yaw) * Math.cos(pitch) * COP.gunSpeed + p.sz * 0.5,
    skidding: false,
    life: COP.gunLife,
    bomb: false,
    confetti: true,
    damage: COP.damage,
    style: "tracer",
  };
  m.fires.push(f);
  m.events.push({ kind: "copShot", x, y, z, player: p.id, side });
}

// ---- The grapple -----------------------------------------------------------------------------------------------------

/** Whether the grapple could be getting hold of `o` from where the truck is, within `reach` meters. */
export function canGrab(m: Match, p: Player, o: Player, reach: number = COP.grabRange): boolean {
  if (o.team === p.team || o.out > 0 || sheltered(o) || o.def.ship || o.diving || o.hookBy >= 0 || o.rollT > 0 || o.loopT > 0) return false;
  if ((o.craft > 0 && o.launchT > 0) || protectedFrom(o) || Math.abs(o.y - p.y) > COP.grabTall || hidden(m, o)) return false;
  const dx = o.x - p.x;
  const dz = o.z - p.z;
  const d = Math.hypot(dx, dz);
  return d <= reach && (d < 2.2 || Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading)) <= COP.grabCone);
}

/** The rival the grapple would go for: a flag carrier first, then the nearest. */
export function grabCandidate(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, COP.grabRange + 1)) {
    if (!canGrab(m, p, o)) continue;
    const score = Math.hypot(o.x - p.x, o.z - p.z) * (o.carrying >= 0 ? 0.5 : 1);
    if (score < bestScore) [best, bestScore] = [o, score];
  }
  return best;
}

/** GRAPPLE held: the arms come down off the bumper as the lock builds, and then it's thrown. */
function stepGrapple(m: Match, p: Player, want: boolean, stunned: boolean): void {
  if (!want || p.specialCd > 0 || p.hookOn >= 0) {
    // (A hit that stuns it keeps the lock where it was.)
    if (stunned && p.lockHoldT > 0 && p.specialCd <= 0) return;
    p.lockTarget = -1;
    p.lockT = p.lockHoldT = 0;
    return;
  }
  if (p.lockHoldT <= 0) m.events.push({ kind: "grabReady", x: p.x, y: p.y, z: p.z, player: p.id });
  p.lockHoldT += STEP;
  const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
  if (cur && canGrab(m, p, cur, COP.grabKeep)) p.lockT += STEP;
  else {
    p.lockT = Math.max(0, p.lockT - STEP * 2);
    if (cur && (cur.out > 0 || cur.hookBy >= 0)) p.lockT = 0;
    if (p.lockT <= 0) p.lockTarget = grabCandidate(m, p)?.id ?? -1;
    return;
  }
  if (p.lockT < COP.grabLock - 1e-6) return;
  p.specialCd = COP.grabCooldown;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
  // A raised blade or shield in the way takes it instead.
  if (grabBlocked(m, cur, p)) return;
  cur.hookBy = p.id;
  cur.hookT = COP.hold;
  p.hookOn = cur.id;
  cur.carrierSprintT = cur.turboT = 0;
  cur.boostOn = false;
  cur.kx = cur.kz = 0;
  cur.damageLog.push({ by: p.id, at: m.time });
  if (cur.damageLog.length > 10) cur.damageLog.shift();
  p.score += 3;
  bumpCombo(p);
  m.events.push({ kind: "grapple", x: cur.x, y: cur.y, z: cur.z, player: cur.id, by: p.id });
}

/** `o` comes off the line: it broke loose (or was let go). */
function letGo(m: Match, o: Player | undefined, broke: boolean): void {
  if (!o || o.hookBy < 0) return;
  const by = o.hookBy;
  const car = m.players[by];
  if (car?.hookOn === o.id) car.hookOn = -1;
  o.hookBy = -1;
  o.hookT = 0;
  m.events.push({ kind: "grappleEnd", x: o.x, y: o.y, z: o.z, player: o.id, by, broke });
}

/** One step on the end of a line, before they move: it runs out, they tug at it, or something ends it. */
export function stepHeld(m: Match, o: Player, input: Input, stunned: boolean, act: boolean): void {
  if (o.hookBy < 0) return;
  const car = m.players[o.hookBy];
  o.hookT = Math.max(0, o.hookT - STEP);
  const tugs = !stunned && input.jump && !o.jumpWasHeld;
  if (tugs) {
    o.hookT = Math.max(0, o.hookT - COP.tug);
    if (act) m.events.push({ kind: "tug", x: o.x, y: o.y, z: o.z, player: o.id });
  }
  // (Only the host says when it's over: a guest's own guess just waits at the end of it.)
  if (!act) return;
  const gone =
    !car || car.out > 0 || !isPatrol(car) || !car.pursuit || car.hookOn !== o.id || car.tipT > 0 || car.netT > 0 || car.spunT > 0 || car.liftBy >= 0 || o.liftBy >= 0 || o.diving || Math.hypot(o.x - car.x, o.z - car.z) > COP.line + 14;
  if (gone || o.hookT <= 0 || protectedFrom(o)) letGo(m, o, tugs || protectedFrom(o));
}

/** Where the line leaves the truck. */
export const bumperOf = (p: { x: number; y: number; z: number; heading: number }): [number, number, number] => [p.x + Math.sin(p.heading) * COP.bumper, p.y + 0.45, p.z + Math.cos(p.heading) * COP.bumper];

/** The line goes taut: whoever is on it is kept within its length of the bumper, and a flyer is hauled down. */
export function tether(m: Match, o: Player): void {
  const car = m.players[o.hookBy];
  if (!car || !held(o)) return;
  const [bx, , bz] = bumperOf(car);
  const dx = o.x - bx;
  const dz = o.z - bz;
  const d = Math.hypot(dx, dz);
  if (flies(o.def)) o.alt = Math.max(Math.min(o.alt, COP.heldAlt), o.alt - 9 * STEP);
  if (d <= COP.line || d < 1e-3) return;
  // Reeled in over a few steps rather than snapped to it.
  const to = Math.max(COP.line, d - 16 * STEP);
  o.x = clamp(bx + (dx / d) * to, -WORLD_HALF_X, WORLD_HALF_X);
  o.z = clamp(bz + (dz / d) * to, -WORLD_HALF_Z, WORLD_HALF_Z);
}

/** The truck has taken `hearts` of damage: what it's holding on to slips. */
export function jolted(m: Match, p: Player, hearts: number): void {
  const o = p.hookOn >= 0 ? m.players[p.hookOn] : undefined;
  if (o && o.hookBy === p.id) o.hookT = Math.max(STEP, o.hookT - hearts * COP.knock);
}

// ---- The scan --------------------------------------------------------------------------------------------------------

/** Whether the truck's scanner could have `o` now. */
function scannable(m: Match, p: Player, o: Player): boolean {
  if (o.team === p.team || o.out > 0 || o.markT > 0 || sheltered(o) || hidden(m, o) || o.diving) return false;
  return (o.x - p.x) ** 2 + (o.z - p.z) ** 2 <= COP.scanRange ** 2 && canSee(m, p, o);
}

/** Hidden, it locks on to one rival after another and marks them for its team. */
function stepScan(m: Match, p: Player): void {
  if (!camouflaged(p)) return;
  p.lockHoldT = 0;
  const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
  if (!cur || !scannable(m, p, cur)) {
    p.lockTarget = -1;
    p.lockT = 0;
    if (p.scanCd > 0) return;
    let best: Player | undefined;
    let bestScore = Infinity;
    for (const o of queryPlayers(m, p.x, p.z, COP.scanRange + 1)) {
      if (!scannable(m, p, o)) continue;
      const score = Math.hypot(o.x - p.x, o.z - p.z) * (o.carrying >= 0 ? 0.4 : 1);
      if (score < bestScore) [best, bestScore] = [o, score];
    }
    // (Nobody about: another look in a moment.)
    if (!best) p.scanCd = 0.2;
    else p.lockTarget = best.id;
    return;
  }
  p.lockT += STEP;
  if (p.lockT < COP.scanTime - 1e-6) return;
  cur.markT = COP.mark;
  p.lockTarget = -1;
  p.lockT = 0;
  p.scanCd = COP.scanGap;
  p.score += 2;
  cur.damageLog.push({ by: p.id, at: m.time });
  if (cur.damageLog.length > 10) cur.damageLog.shift();
  m.events.push({ kind: "mark", x: cur.x, y: cur.y, z: cur.z, player: cur.id, by: p.id });
}

// ---- Spikes ----------------------------------------------------------------------------------------------------------

/** Where a strip put down now would lie: behind the truck on the move, or across the road ahead of it while it sits. */
export function stripSpot(p: Player): [x: number, z: number] {
  const moving = Math.abs(p.speed) > 2;
  const k = moving ? -Math.sign(p.speed) * COP.spikeBack : COP.spikeAhead;
  return [p.x + Math.sin(p.heading) * k, p.z + Math.cos(p.heading) * k];
}

/** Whether there's ground at (x, z) for a strip to lie on. */
export const stripFits = (m: Match, x: number, z: number): boolean => Math.abs(x) < WORLD_HALF_X - 1.5 && Math.abs(z) < WORLD_HALF_Z - 1.5 && !m.field.isWater(x, z);

/** SPIKES: a strip goes down. On the water there's nothing for it to lie on. */
function layStrip(m: Match, p: Player): void {
  const [x, z] = stripSpot(p);
  if (!stripFits(m, x, z)) {
    p.spikeCd = 0.6;
    m.events.push({ kind: "spikesNo", player: p.id });
    return;
  }
  p.spikeCd = COP.spikeCooldown;
  const mine = m.spikes.filter((s) => s.owner === p.id);
  if (mine.length >= COP.spikeMost) m.spikes.splice(m.spikes.indexOf(mine[0]), 1);
  m.spikes.push({ id: m.nextSnowId++, owner: p.id, team: p.team, x, y: m.field.surfaceAt(x, z), z, yaw: p.heading, until: m.time + COP.spikeLife });
  m.events.push({ kind: "spikes", x, y: m.field.surfaceAt(x, z), z, player: p.id });
}

/** Whether (x, z) is on strip `s`, `slack` meters round it. */
export function onStrip(s: SpikeStrip, x: number, z: number, slack = 0): boolean {
  const dx = x - s.x;
  const dz = z - s.z;
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  return Math.abs(dx * fx + dz * fz) <= COP.spikeDeep + slack && Math.abs(dx * fz - dz * fx) <= COP.spikeHalf + slack;
}

/** Whether a strip can catch `o` at all: it's on the road, and hasn't just been caught. */
const catches = (o: Player): boolean => o.out <= 0 && o.onSurface && !o.def.ship && !flies(o.def) && !o.diving && !sheltered(o) && o.spunT <= -COP.spinRest && !protectedFrom(o) && Math.abs(o.speed) > 1.5;

/** The strips lying about, each step: who drives over one. */
export function stepSpikes(m: Match): void {
  for (let i = m.spikes.length - 1; i >= 0; i--) {
    const s = m.spikes[i];
    // (One left on a sandbar is gone when the tide comes over it.)
    if (s.until <= m.time || (m.field.tide && m.field.isWater(s.x, s.z))) {
      m.spikes.splice(i, 1);
      continue;
    }
    if (s.until - m.time > COP.spikeLife - COP.spikeArm) continue;
    for (const o of queryPlayers(m, s.x, s.z, COP.spikeHalf + 1)) {
      if (o.team === s.team || !catches(o) || !onStrip(s, o.x, o.z, 0.35) || Math.abs(o.y - s.y) > 1.6) continue;
      o.spunT = COP.spin;
      o.turboT = o.carrierSprintT = 0;
      o.boostOn = false;
      o.cruiseOn = false;
      o.bladeOn = o.guardOn = false;
      o.damageLog.push({ by: s.owner, at: m.time });
      if (o.damageLog.length > 10) o.damageLog.shift();
      const by = m.players[s.owner];
      if (by) {
        by.score += 3;
        bumpCombo(by);
      }
      m.spikes.splice(i, 1);
      m.events.push({ kind: "spun", x: o.x, y: o.y, z: o.z, player: o.id, by: s.owner });
      break;
    }
  }
}

// ---- A CPU python, and CPUs round one --------------------------------------------------------------------------------

/** What a CPU does with the truck's buttons. */
export interface CpuCop {
  throwPressed: boolean;
  guard: boolean;
  special: boolean;
  dive: boolean;
}

/** A spot a CPU python can keep watch from: it's there to guard or hold the place, and nothing calls it away. */
const watches = (p: Player): boolean => p.carrying < 0 && (p.goalTag === "guard" || p.goalTag === "stage" || p.goalTag === "pocket" || p.goalTag === "support" || p.goalTag === "fight" || p.goalTag === "brawl" || p.goalTag.startsWith("defend"));

/** Whether a CPU python is minded to lie in wait just now: it takes a fresh view of it every eight seconds, and the sharper it is the more often it does. */
function ambushes(m: Match, p: Player): boolean {
  const turn = Math.floor((m.time + p.id * 3.7) / 8);
  return Math.abs(Math.sin(p.id * 12.9898 + turn * 78.233) * 43758.5453) % 1 < 0.3 + 0.35 * p.wits;
}

/**
 * Whether a CPU python sits tight this step, so it's hidden (or soon is): at the spot it's keeping with nobody close, or
 * where it is, with a rival it knows of on the way and far enough off; and once it's hidden, for as long as there's a
 * reason to. `d` is how far it is from where it's going.
 */
export function cpuLies(m: Match, p: Player, d: number): boolean {
  if (p.pursuit || p.hookOn >= 0 || p.stun > 0 || p.medium === "water" || !(watches(p) || p.goalTag === "escort" || p.goalTag === "help" || p.goalTag === "regroup")) return false;
  // Hidden: it lets them come. Close enough, it goes for them (see cpuPatrol); after a good while it moves on.
  if (camouflaged(p)) return p.stillT < 9 + (p.id % 4) * 1.5;
  let near = Infinity;
  for (const i of p.mind.aware) {
    const o = m.players[i];
    if (o && o.team !== p.team && o.out <= 0 && !unseen(p, o)) near = Math.min(near, Math.hypot(o.x - p.x, o.z - p.z));
  }
  const room = 11 + COP.still * 1.5 * (1 - Math.min(1, p.stillT / COP.still));
  if (near < room) return false;
  // (At a post it turns to face the way they'll come from before it settles.)
  const faces = !(p.mind.postFX || p.mind.postFZ) || Math.abs(wrapAngle(Math.atan2(p.mind.postFX, p.mind.postFZ) - p.heading)) < 0.35;
  return watches(p) && p.mind.posted && d < 1.7 ? faces : near < 36 && ambushes(m, p);
}

export function cpuPatrol(m: Match, p: Player, sk: Skill, d: number): CpuCop {
  const out: CpuCop = { throwPressed: false, guard: false, special: false, dive: false };
  if (p.stun > 0 || p.spunT > 0) return out;
  const wit = 0.35 + sk.tactics * 0.65;
  const roll = (rate: number): boolean => mindRand(p.mind) < rate * wit;
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  const on = foe && foe.out <= 0 && foe.team !== p.team ? foe : undefined;
  const fd = on ? Math.hypot(on.x - p.x, on.z - p.z) : Infinity;
  let near = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, 27)) if (o.team !== p.team && o.out <= 0 && !unseen(p, o)) near = Math.min(near, Math.hypot(o.x - p.x, o.z - p.z));
  if (p.pursuit) {
    // Lights off again once there has been nobody about for a while.
    if (p.hookOn < 0 && near > 24 && p.goalTag !== "hunt" && p.beatT > 3 && roll(0.05)) out.dive = true;
    out.guard = p.specialCd <= 0 && p.hookOn < 0 && (p.lockTarget >= 0 || (roll(0.12) && !!grabCandidate(m, p)));
    const reach = COP.gunSpeed * COP.gunLife - 4;
    for (const o of queryPlayers(m, p.x, p.z, reach + 1)) {
      if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o) || hidden(m, o) || unseen(p, o) || o.y > p.y + 8) continue;
      const od = Math.hypot(o.x - p.x, o.z - p.z);
      if (od > reach || od < 0.6 || Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) > 1.2) continue;
      const [aim, tol] = botAim(p, o, sk);
      if (Math.abs(wrapAngle(aim - p.heading)) > tol + COP.gunCone * 0.6) continue;
      const keen = (o.carrying >= 0 ? 2.4 : o.hp <= 1 || held(o) || o.spunT > 0 ? 1.6 : 1) * (o.id === p.foe ? 1.4 : 1);
      if (mindRand(p.mind) < sk.throwRate * 2.6 * keen * Math.max(0.3, m.aggro) * p.mind.triggerHappy) out.throwPressed = true;
      break;
    }
    const s = m.stryker;
    if (!out.throwPressed && s?.active && s.team !== p.team && s.phase !== "flipping" && Math.hypot(s.x - p.x, s.z - p.z) < reach && Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading)) < 0.35) out.throwPressed = roll(0.2);
    return out;
  }
  const hiding = camouflaged(p);
  // Out of hiding, or off the road: somebody has come close enough to go for, or there's a thief to run down.
  // (Somebody it's getting a mark on, it finishes that first, unless they're nearly on top of it.)
  const go = hiding && p.lockTarget >= 0 && near > 6 ? false : hiding ? (on?.carrying ?? -1) >= 0 || (p.specialCd <= 0 ? near < COP.grabRange + 2 : near < 7) : fd < 17 || (p.goalTag === "hunt" && fd < 28);
  if (go && p.beatT > 1.5 && p.carrying < 0 && roll(hiding ? 0.1 : 0.16)) {
    out.dive = true;
    return out;
  }
  // A long way to go: cruise there, with whoever wants to come along behind.
  const far = d > 20 && p.speed > p.def.landSpeed * 0.6 && p.medium === "land";
  if (p.throwCd <= 0 && (far && !p.cruiseOn ? roll(0.06) : p.cruiseOn && d < 7 && roll(0.2))) out.throwPressed = true;
  if (p.spikeCd <= 0) {
    const [x, z] = stripSpot(p);
    if (!stripFits(m, x, z) || m.spikes.some((s) => s.team === p.team && Math.hypot(s.x - x, s.z - z) < 4)) return out;
    if (hiding || (p.mind.posted && watches(p))) out.special = roll(hiding ? 0.03 : 0.012);
    else if (p.speed > 6) {
      // Somebody coming up behind it: that goes under their wheels.
      for (const o of queryPlayers(m, p.x, p.z, 17)) {
        if (o.team === p.team || o.out > 0 || flies(o.def) || o.def.ship || unseen(p, o) || o.speed < 5) continue;
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        const od = Math.hypot(dx, dz) || 1;
        const behind = -(dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / od;
        if (od < 16 && behind > 0.8 && Math.cos(wrapAngle(o.heading - p.heading)) > 0.6) out.special ||= roll(0.14);
      }
    }
  }
  return out;
}

/** Whether a CPU python goes straight at the rival it's squaring up to, to get the grapple on them. */
export const copCharges = (p: Player, foe: Player): boolean => p.pursuit && p.hookOn < 0 && p.specialCd <= 0.4 && !foe.def.ship && !foe.diving && foe.hookBy < 0 && Math.abs(foe.y - p.y) < COP.grabTall && Math.hypot(foe.x - p.x, foe.z - p.z) < 15;

/** Whether a CPU python turns its nose on the rival it's fighting, to shoot: a couple of seconds at a time, and then it gets moving again. */
export const copSquares = (m: Match, p: Player, foe: Player): boolean =>
  p.pursuit && p.hookOn < 0 && Math.hypot(foe.x - p.x, foe.z - p.z) < COP.gunSpeed * COP.gunLife - 3 && foe.y < p.y + 6 && !wallBetween(m, p.x, p.z, foe.x, foe.z) && (m.time + p.id * 0.77) % 3.2 < 2;

/** The teammate's slipstream a CPU on its way to (gx, gz) tucks into: where to drive to be in it, or null. */
export function cpuSlipStop(m: Match, p: Player, sk: Skill, gx: number, gz: number): [number, number] | null {
  if (flies(p.def) || p.def.ship || isPatrol(p) || p.carrying >= 0 || sk.tactics < 0.25) return null;
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  if (foe && Math.hypot(foe.x - p.x, foe.z - p.z) < 24) return null;
  const gd = Math.hypot(gx - p.x, gz - p.z);
  if (gd < 15) return null;
  const ux = (gx - p.x) / gd;
  const uz = (gz - p.z) / gd;
  for (const c of queryPlayers(m, p.x, p.z, 27)) {
    if (c === p || c.team !== p.team || !isPatrol(c) || !streaming(c)) continue;
    const fx = Math.sin(c.heading);
    const fz = Math.cos(c.heading);
    // It's going about their way, and it's ahead of them.
    if (fx * ux + fz * uz < 0.8) continue;
    const ahead = (c.x - p.x) * fx + (c.z - p.z) * fz;
    if (ahead < 2 || Math.hypot(c.x - p.x, c.z - p.z) > 26) continue;
    // In behind it first, and then along after it.
    const k = inSlipstream(c, p) ? 9 : -5;
    return shunsWater(p.def) && m.field.isWater(c.x - fx * 5, c.z - fz * 5) ? null : [c.x + fx * k, c.z + fz * k];
  }
  return null;
}

/** How much of its speed a CPU python cruising keeps: it holds back a little for a teammate behind it who's headed its way and hasn't caught its slipstream yet. */
export function cpuLeads(m: Match, p: Player): number {
  if (!p.cruiseOn || p.carrying >= 0 || p.medium === "water") return 1;
  for (const o of queryPlayers(m, p.x, p.z, 24)) {
    if (o === p || o.team !== p.team || o.out > 0 || flies(o.def) || o.def.ship || o.draftT > 0 || o.speed < 5 || Math.cos(wrapAngle(o.heading - p.heading)) < 0.7) continue;
    const back = -((o.x - p.x) * Math.sin(p.heading) + (o.z - p.z) * Math.cos(p.heading));
    if (back > 3 && back > Math.hypot(o.x - p.x, o.z - p.z) * 0.7) return 0.72;
  }
  return 1;
}

/** A rival CPU coming up on a strip of spikes it can see: which way round it, and whether to hop it instead. */
export function cpuMindsStrip(m: Match, p: Player, sk: Skill, dx: number, dz: number): { dx: number; dz: number; hop: boolean } | null {
  if (!m.spikes.length || flies(p.def) || p.def.ship || !p.onSurface || sk.tactics < 0.2) return null;
  for (const s of m.spikes) {
    if (s.team === p.team) continue;
    const rx = s.x - p.x;
    const rz = s.z - p.z;
    const ahead = rx * dx + rz * dz;
    if (ahead < 0 || ahead > 9 || Math.hypot(rx, rz) > 10) continue;
    const off = rx * dz - rz * dx;
    if (Math.abs(off) > COP.spikeHalf + 0.9) continue;
    // Each strip it comes to it sees or it doesn't: the sharper, the likelier.
    if (Math.abs(Math.sin(p.id * 12.9898 + s.id * 78.233) * 43758.5453) % 1 > sk.tactics * 1.3 - 0.75) continue;
    if (ahead < 3.2) return { dx, dz, hop: true };
    // Round the nearer end of it.
    const k = off > 0 ? -1 : 1;
    const [ax, az] = [dx + dz * k * 0.9, dz - dx * k * 0.9];
    const l = Math.hypot(ax, az) || 1;
    return { dx: ax / l, dz: az / l, hop: false };
  }
  return null;
}
