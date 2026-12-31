/**
 * The Sled Penguin's snowmobile: the team's support. The sim (sim.ts) drives it like any other land ride and hands it
 * over to this file for what it does that no other ride can.
 *
 * - Its skis carry it over water (`AnimalDef.skims`), a little slower than over land.
 * - GUNS (FIRE held): two guns pop up out of the hood, side by side, and go back inside once they've been let alone for
 *   SLED.gunStay seconds. Confetti rounds, SLED.stings of them to a heart.
 * - After SLED.calm seconds out of any fight (it hasn't fired, nobody has hit it) the penguin tucks down over the bars
 *   and the snowmobile runs a bit faster, throwing up snow (`hunched`).
 * - SNOWFLAKES fall out of that snow as it rides, more of them while it's tucked down. One heals half a heart for a hurt
 *   teammate who takes it. A rival who takes one is frosted: SLED.chillPace as fast for SLED.chillTime seconds.
 * - SNOWBALL (its special): it lobs one ahead, and where it comes down it leaves a patch of ice (IcePatch). Over it the
 *   snowmobile and every teammate on the ground or the water go SLED.rush times as fast for SLED.rushTime seconds. A
 *   rival slips on it: a shove to one side, and their ride answers late for as long as they're on it.
 */
import { flies } from "./animals";
import { mindRand } from "./botbrain";
import { sheltered } from "./lift";
import { hidden } from "./stealth";
import {
  type Firecracker,
  type Input,
  type Match,
  type Player,
  type Skill,
  type Team,
  STEP,
  botAim,
  protectedFrom,
  queryPlayers,
  tune,
  wallLocal,
  wrapAngle,
} from "./sim";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";

/** The snowmobile's knobs, the way `tune` holds everyone else's. Meters, seconds, hearts and radians. */
export const SLED = {
  /**
   * The two guns: seconds to pop out, seconds they stay out after the trigger's let go, pairs of rounds a second, how
   * fast and how long a round flies, how far it strays and how far off the nose they pull onto a rival. They overheat
   * after gunHeat seconds of holding FIRE and take gunCool to cool. (A round is a confetti sting: tune.confettiStings
   * of them make a heart.)
   */
  gunPop: 0.16,
  gunStay: 2,
  gunRate: 3.6,
  gunSpeed: 40,
  gunLife: 0.5,
  gunSpread: 0.028,
  gunCone: 0.3,
  gunHeat: 4.5,
  gunCool: 2.4,
  /** Where their muzzles are when they're out: ahead of the snowmobile's middle, out to each side, and up. */
  gunAhead: 1.5,
  gunSide: 0.36,
  gunUp: 1.02,
  /** Seconds out of any fight before the penguin tucks down, and how much faster it runs then. */
  calm: 5,
  cruise: 1.1,
  /**
   * Snowflakes: about how many seconds of riding tucked down between them (twice that otherwise), how fast it has to be
   * going (a share of its top speed), how far behind it they land, how long they lie there, and how many of one
   * penguin's can at once. How near a teammate or a rival has to come, and how long after it falls one can be taken.
   */
  flakeEvery: 4,
  flakePace: 0.5,
  flakeBack: 2.6,
  flakeLife: 15,
  flakeMost: 4,
  flakeReach: 2.4,
  flakeGrab: 1.9,
  flakeLand: 0.4,
  flakeHeal: 0.5,
  /** What taking one does to a rival: this share of their speed, for this long. */
  chillPace: 0.9,
  chillTime: 2,
  /** The snowball: seconds between them, how far ahead it lands beyond where the snowmobile will be, and how far off it goes for a rival. */
  ballCooldown: 15,
  ballAhead: 6.5,
  ballRange: 17,
  ballFlight: 0.6,
  /** Over lava it only melts, and the next one is ready this soon. */
  ballMelt: 3,
  /** The ice it leaves: how wide (from its middle), and how long it lasts. */
  iceRadius: 5,
  iceLife: 10,
  /** What it does for the penguin's own team, and for how long after they were last on it. */
  rush: 1.25,
  rushTime: 7,
  /**
   * What it does to a rival: how hard it shoves them sideways as they come onto it (m/s), how well they hold the ice
   * (Frost Floe's own is 1.6), how much slower they turn on it, and how they get their grip back once they're off it.
   */
  slipShove: 4,
  slipGrip: 2.8,
  slipTurn: 0.7,
  slipBack: 9,
  slipTail: 0.35,
} as const;

/** A patch of ice left by a snowball. It's gone at `until` (match time). */
export interface IcePatch {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  until: number;
}

/** A healing snowflake lying where a snowmobile has been. It melts at `until` (match time). */
export interface Flake {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  until: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Whether this ride is the snowmobile. */
export const isSled = (p: Player): boolean => p.def.weapon === "sledguns";

/** Tucked down over the bars: it has been out of any fight for long enough. */
export const hunched = (p: Player): boolean => isSled(p) && p.quietT >= SLED.calm - 1e-6 && p.out <= 0;

/** How much faster or slower than usual anyone goes: over a teammate's ice, frosted by a snowflake, or tucked down on the snowmobile. */
export const snowPace = (p: Player): number => (p.rushT > 0 ? SLED.rush : 1) * (p.chillT > 0 ? SLED.chillPace : 1) * (hunched(p) ? SLED.cruise : 1);

/** Nothing under way, as a rider starts and as they come back. */
export function freshSnow(p: Player): void {
  p.rushT = p.chillT = p.slipT = 0;
  p.icy = 0;
  p.gunsT = 0;
  p.gunsTap = false;
  p.flakeT = SLED.flakeEvery;
}

/** The snow's clocks, for anyone. */
export function stepSnowClocks(p: Player): void {
  p.rushT = Math.max(0, p.rushT - STEP);
  p.chillT = Math.max(0, p.chillT - STEP);
  p.slipT = Math.max(0, p.slipT - STEP);
}

// ---- Tucking down ----------------------------------------------------------------------------------------------------

/** It has been in a fight just now: up it sits. */
export function rouse(p: Player): void {
  if (isSled(p)) p.quietT = 0;
}

/** One step of tucking down, before it moves. A guest runs this for its own snowmobile too, so it speeds up on time. */
export function stepCruise(m: Match, p: Player, input: Input, stunned: boolean): void {
  if (stunned || ((!!input.fire || input.throwPressed) && p.overheat <= 0)) {
    p.quietT = 0;
    return;
  }
  if (p.quietT >= SLED.calm - 1e-6) return;
  p.quietT += STEP;
  if (p.quietT < SLED.calm - 1e-6) return;
  p.quietT = SLED.calm;
  m.events.push({ kind: "sledTuck", x: p.x, y: p.y, z: p.z, player: p.id });
}

// ---- The snowmobile's own step ---------------------------------------------------------------------------------------

/** The snowmobile's guns and the snowflakes it sheds, each step it's on the field. */
export function stepSled(m: Match, p: Player, input: Input, stunned: boolean): void {
  stepGuns(m, p, !stunned && (!!input.fire || input.throwPressed));
  stepShedding(m, p);
}

function stepGuns(m: Match, p: Player, trigger: boolean): void {
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / SLED.gunCool;
    trigger = false;
  }
  if (trigger) {
    if (p.gunsT <= 0) {
      // Up out of the hood: the first pair goes the moment they're out, however short the press.
      p.gunCd = SLED.gunPop;
      p.gunsTap = true;
      m.events.push({ kind: "sledOut", x: p.x, y: p.y + SLED.gunUp, z: p.z, player: p.id });
    }
    p.gunsT = SLED.gunStay;
  } else p.gunsT = Math.max(0, p.gunsT - STEP);
  if (p.overheat > 0) return;
  if (!trigger && !p.gunsTap) {
    p.heat = Math.max(0, p.heat - STEP / SLED.gunCool);
    return;
  }
  const quick = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  if (trigger) p.heat += (STEP / SLED.gunHeat) * quick;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = SLED.gunCool;
    p.gunsTap = false;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  p.gunsTap = false;
  p.gunCd += (1 / SLED.gunRate) * quick;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const aim = gunAim(m, p);
  const y0 = p.y + SLED.gunUp;
  for (const side of [-1, 1] as const) {
    const x0 = p.x + fx * SLED.gunAhead + fz * side * SLED.gunSide;
    const z0 = p.z + fz * SLED.gunAhead - fx * side * SLED.gunSide;
    let yaw = p.heading;
    let pitch: number;
    if (aim) {
      yaw += clamp(wrapAngle(Math.atan2(aim[0] - x0, aim[2] - z0) - p.heading), -SLED.gunCone, SLED.gunCone);
      pitch = clamp(Math.atan2(aim[1] - y0, Math.max(1, Math.hypot(aim[0] - x0, aim[2] - z0))), -0.5, 0.6);
    } else {
      // With nobody ahead they rake along the ground, up a hill or down it.
      const look = 13;
      pitch = clamp(Math.atan2(m.field.surfaceAt(p.x + fx * look, p.z + fz * look) + 0.9 - y0, look), -0.4, 0.4);
    }
    yaw += (m.rng() - 0.5) * 2 * SLED.gunSpread;
    pitch += (m.rng() - 0.5) * 2 * SLED.gunSpread;
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x: x0,
      y: y0,
      z: z0,
      vx: Math.sin(yaw) * Math.cos(pitch) * SLED.gunSpeed + p.sx * 0.5,
      vy: Math.sin(pitch) * SLED.gunSpeed,
      vz: Math.cos(yaw) * Math.cos(pitch) * SLED.gunSpeed + p.sz * 0.5,
      skidding: false,
      life: SLED.gunLife,
      bomb: false,
      confetti: true,
      style: "tracer",
    });
  }
  m.events.push({ kind: "sledGun", x: p.x + fx * SLED.gunAhead, y: y0, z: p.z + fz * SLED.gunAhead, player: p.id });
}

/** The chest of the rival the guns pull onto, led as they move: whoever is nearest to straight ahead. */
function gunAim(m: Match, p: Player): [number, number, number] | null {
  const reach = SLED.gunSpeed * SLED.gunLife;
  let best: [number, number, number] | null = null;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach + 2)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 1 || o.y > p.y + 9) continue;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    if (off > SLED.gunCone) continue;
    const score = off + d / reach;
    if (score >= bestScore) continue;
    bestScore = score;
    const t = d / SLED.gunSpeed;
    best = [o.x + (o.sx + o.kx) * t, o.y + 0.9, o.z + (o.sz + o.kz) * t];
  }
  const s = m.stryker;
  if (!best && s && s.active && s.team !== p.team) {
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d <= reach && d >= 1.5 && Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading)) <= SLED.gunCone) best = [s.x, s.y + 1.8, s.z];
  }
  return best;
}

// ---- Snowflakes ------------------------------------------------------------------------------------------------------

/** Riding along, it sheds a snowflake every so often: they lie behind it for a teammate, or for whoever's chasing. */
function stepShedding(m: Match, p: Player): void {
  if (Math.abs(p.speed) < p.def.landSpeed * SLED.flakePace) return;
  p.flakeT -= STEP * (hunched(p) ? 1 : 0.5);
  if (p.flakeT > 0) return;
  const x = p.x - Math.sin(p.heading) * SLED.flakeBack;
  const z = p.z - Math.cos(p.heading) * SLED.flakeBack;
  if (Math.abs(x) > WORLD_HALF_X - 1 || Math.abs(z) > WORLD_HALF_Z - 1 || (m.field.lava && m.field.isWater(x, z))) {
    p.flakeT = 0.4;
    return;
  }
  p.flakeT = SLED.flakeEvery * (0.75 + m.rng() * 0.5);
  const mine = m.flakes.filter((f) => f.owner === p.id);
  if (mine.length >= SLED.flakeMost) m.flakes.splice(m.flakes.indexOf(mine[0]), 1);
  m.flakes.push({ id: m.nextSnowId++, owner: p.id, team: p.team, x, y: m.field.surfaceAt(x, z), z, until: m.time + SLED.flakeLife });
}

/** The snowflakes lying about, each step: who takes one, and what it does for them. */
export function stepFlakes(m: Match): void {
  for (let i = m.flakes.length - 1; i >= 0; i--) {
    const f = m.flakes[i];
    if (f.until <= m.time) {
      m.flakes.splice(i, 1);
      continue;
    }
    // One left on a sandbar comes up with the tide.
    if (m.field.tide) f.y = m.field.surfaceAt(f.x, f.z);
    if (f.until - m.time > SLED.flakeLife - SLED.flakeLand) continue;
    for (const o of queryPlayers(m, f.x, f.z, SLED.flakeReach + 1)) {
      if (o.out > 0 || o.id === f.owner || sheltered(o)) continue;
      const friend = o.team === f.team;
      // (One who isn't hurt leaves it for somebody who is.)
      if (friend ? o.hp >= o.maxHp : protectedFrom(o)) continue;
      if (Math.hypot(o.x - f.x, o.z - f.z) > (friend ? SLED.flakeReach : SLED.flakeGrab) || Math.abs(o.y - f.y) > (friend ? 4.5 : 3)) continue;
      if (friend) o.hp = Math.min(o.maxHp, Math.round((o.hp + SLED.flakeHeal) * 2) / 2);
      else o.chillT = SLED.chillTime;
      m.flakes.splice(i, 1);
      m.events.push({ kind: "flake", x: f.x, y: f.y + 0.5, z: f.z, player: o.id, by: f.owner, heals: friend });
      break;
    }
  }
}

// ---- The snowball and its ice ----------------------------------------------------------------------------------------

/**
 * Where a snowball would come down now: on the nearest rival ahead in range (where they're headed), or else just ahead
 * of where the snowmobile will be by then, so it rides straight onto the ice. `own` leaves rivals out of it.
 */
export function snowballAim(m: Match, p: Player, own = false): [x: number, y: number, z: number] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  let best: Player | undefined;
  let bestD: number = SLED.ballRange;
  if (!own) {
    for (const o of queryPlayers(m, p.x, p.z, SLED.ballRange + 1)) {
      if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o) || o.y - m.field.surfaceAt(o.x, o.z) > 1.5) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > bestD || d < 2.5 || (dx * fx + dz * fz) / d < 0.8) continue;
      [best, bestD] = [o, d];
    }
  }
  let x: number;
  let z: number;
  if (best) {
    x = best.x + (best.sx + best.kx) * SLED.ballFlight * 0.85;
    z = best.z + (best.sz + best.kz) * SLED.ballFlight * 0.85;
  } else {
    const ahead = SLED.ballAhead + Math.max(0, p.speed) * SLED.ballFlight;
    x = p.x + fx * ahead;
    z = p.z + fz * ahead;
  }
  x = clamp(x, 2 - WORLD_HALF_X, WORLD_HALF_X - 2);
  z = clamp(z, 2 - WORLD_HALF_Z, WORLD_HALF_Z - 2);
  return [x, m.field.surfaceAt(x, z), z];
}

/** SNOWBALL: thrown overarm from the penguin's flipper. */
export function throwSnowball(m: Match, p: Player, own = false): void {
  p.specialCd = SLED.ballCooldown;
  const [tx, ty, tz] = snowballAim(m, p, own);
  const x = p.x - Math.cos(p.heading) * 0.5;
  const y = p.y + 2.1;
  const z = p.z + Math.sin(p.heading) * 0.5;
  const t = SLED.ballFlight;
  m.fires.push({
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x,
    y,
    z,
    vx: (tx - x) / t,
    vy: (ty + 0.2 - y) / t + (tune.gravity * t) / 2,
    vz: (tz - z) / t,
    skidding: false,
    life: 4,
    bomb: true,
    style: "snowball",
  });
  m.events.push({ kind: "snowball", x, y, z, player: p.id });
}

/** A snowball's step; false once it has burst: on the ground, the water, a rival, or a rival's raised blade. */
export function stepSnowball(m: Match, f: Firecracker): boolean {
  const [x0, z0] = [f.x, f.z];
  f.vy -= tune.gravity * STEP;
  f.x += f.vx * STEP;
  f.y += f.vy * STEP;
  f.z += f.vz * STEP;
  const surf = m.field.surfaceAt(f.x, f.z);
  if (f.y <= surf + 0.2) {
    burstSnowball(m, f, f.x, f.z);
    return false;
  }
  for (const o of queryPlayers(m, f.x, f.z, 4)) {
    if (o.team === f.team || o.out > 0 || sheltered(o)) continue;
    if (o.bladeOn && f.y < o.y + tune.bladeTall + 0.2) {
      const was = wallLocal(o, x0, z0)[0] - tune.bladeAhead;
      const [now, side] = wallLocal(o, f.x, f.z);
      if (was > 0 !== now - tune.bladeAhead > 0 && Math.abs(side) < tune.bladeWide / 2) {
        burstSnowball(m, f, x0, z0);
        return false;
      }
    }
    if (Math.hypot(o.x - f.x, o.z - f.z) < 1 && f.y > o.y - 0.2 && f.y < o.y + 1.9) {
      burstSnowball(m, f, f.x, f.z);
      return false;
    }
  }
  return f.life > 0 && Math.abs(f.x) < WORLD_HALF_X && Math.abs(f.z) < WORLD_HALF_Z;
}

function burstSnowball(m: Match, f: Firecracker, x: number, z: number): void {
  const y = m.field.surfaceAt(x, z);
  if (m.field.lava && m.field.isWater(x, z)) {
    // Gone in a hiss of steam: the next one comes sooner.
    const by = m.players[f.owner];
    if (by && isSled(by)) by.specialCd = Math.min(by.specialCd, SLED.ballMelt);
    m.events.push({ kind: "iceMelt", x, y, z, player: f.owner });
    return;
  }
  m.ices.push({ id: m.nextSnowId++, owner: f.owner, team: f.team, x, y, z, until: m.time + SLED.iceLife });
  if (m.ices.length > 40) m.ices.shift();
  m.events.push({ kind: "ice", x, y, z, player: f.owner });
}

/** The patches that have melted away. */
export function stepIces(m: Match): void {
  if (m.ices.length && m.ices.some((c) => c.until <= m.time)) m.ices = m.ices.filter((c) => c.until > m.time);
}

/** Whose ice `p` is standing on: 1 its own team's, 2 a rival's, 0 none. Its own team's counts for more. */
function underfoot(m: Match, p: Player): { whose: 0 | 1 | 2; patch?: IcePatch } {
  let theirs: IcePatch | undefined;
  for (const c of m.ices) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    if (dx * dx + dz * dz > SLED.iceRadius * SLED.iceRadius || c.until <= m.time) continue;
    if (c.team === p.team) return { whose: 1, patch: c };
    theirs = c;
  }
  return theirs ? { whose: 2, patch: theirs } : { whose: 0 };
}

/**
 * What the ice under `p` does to it, before it moves. A guest works this out for its own rider too, so it's off without
 * waiting to hear from the host. Only what's on the ground or the water: flyers and ships take no notice.
 */
export function stepOnIce(m: Match, p: Player): void {
  if (!p.onSurface || p.diving || flies(p.def) || p.def.ship) {
    p.icy = 0;
    return;
  }
  const { whose, patch } = m.ices.length ? underfoot(m, p) : { whose: 0 as const, patch: undefined };
  if (whose === 1) {
    if (p.icy !== 1 && p.rushT < SLED.rushTime - 1) m.events.push({ kind: "iceRush", x: p.x, y: p.y, z: p.z, player: p.id });
    p.rushT = SLED.rushTime;
  } else if (whose === 2) {
    if (p.icy !== 2) {
      // Coming onto it, their ride steps out to one side.
      const side = (p.id + patch!.id) % 2 ? 1 : -1;
      const k = SLED.slipShove * Math.min(1, Math.abs(p.speed) / 8) * side;
      p.kx += Math.cos(p.heading) * k;
      p.kz -= Math.sin(p.heading) * k;
      m.events.push({ kind: "iceSlip", x: p.x, y: p.y, z: p.z, player: p.id });
    }
    p.slipT = SLED.slipTail;
  }
  p.icy = whose;
}

/** How well a ride that's slipping holds the ground, or null if it isn't. */
export function slipGrip(p: Player): number | null {
  if (p.slipT <= 0 || !p.onSurface) return null;
  // (Ones made for ice hold it a bit better.)
  return p.icy === 2 ? Math.max(SLED.slipGrip, (p.def.iceGrip ?? 0) * 0.7) : SLED.slipBack;
}

// ---- A CPU penguin, and CPUs round one -------------------------------------------------------------------------------

/** What a CPU does with the snowmobile's buttons. `own`: the snowball is for its own team to ride over, not for a rival. */
export function cpuSled(m: Match, p: Player, sk: Skill): { fire: boolean; special: boolean; own: boolean } {
  const reach = SLED.gunSpeed * SLED.gunLife - 2;
  let keen = 0;
  /** Teammates who'd ride over ice laid ahead of it now, and rivals it would come down on. */
  let mates = 0;
  let foes = 0;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  for (const o of queryPlayers(m, p.x, p.z, reach + 1)) {
    if (o.id === p.id || o.out > 0) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const ahead = (dx * fx + dz * fz) / d;
    if (o.team === p.team) {
      if (flies(o.def) || o.def.ship || o.rushT > 1.5 || o.liftBy >= 0) continue;
      // Riding the same way close by, or about to.
      const along = Math.cos(wrapAngle(o.heading - p.heading));
      if (d < 13 && along > 0.55 && Math.abs(o.speed) > 5) mates += o.carrying >= 0 ? 3 : 1;
      continue;
    }
    if (o.diving || hidden(m, o)) continue;
    if (d < SLED.ballRange && d > 4 && ahead > 0.85 && o.y - p.y < 1.5 && !flies(o.def) && !o.def.ship) foes += o.carrying >= 0 ? 3 : 1;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    if (o.stun > 0 || d > reach || o.y > p.y + 9) continue;
    if (off < sk.aimTol * (p.firing ? 2.6 : 1.5)) keen = Math.max(keen, o.carrying >= 0 ? 2.2 : o.hp <= 1 ? 1.4 : 1);
  }
  let fire = false;
  if (keen > 0 && p.overheat <= 0 && !(sk.itemSmart && p.heat > 0.85) && !(sk.itemSmart && !p.firing && p.heat > 0.35)) {
    fire = p.firing || mindRand(p.mind) < sk.throwRate * keen * Math.max(0.35, m.aggro) * 1.8 * p.mind.triggerHappy;
  }
  const s = m.stryker;
  if (!fire && s && s.active && s.team !== p.team && s.phase !== "flipping" && p.overheat <= 0 && Math.hypot(s.x - p.x, s.z - p.z) < reach) {
    fire = Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading)) < 0.4;
  }
  p.firing = fire;
  if (p.specialCd > 0 || p.stun > 0) return { fire, special: false, own: false };
  // Running a flag home, the ice is for itself as much as anyone.
  if (p.carrying >= 0) mates += 3;
  // Not into lava, which it would only melt in.
  const lands = (own: boolean): boolean => {
    if (!m.field.lava) return true;
    const [x, , z] = snowballAim(m, p, own);
    return !m.field.isWater(x, z);
  };
  const wit = 0.4 + sk.tactics * 0.6;
  if (mates > 0 && p.speed > p.def.landSpeed * 0.5 && mindRand(p.mind) < 0.012 * mates * wit && lands(true)) return { fire, special: true, own: true };
  // A rival or two in the way of a fight its team is in: under their wheels.
  if (foes > 0 && mindRand(p.mind) < 0.006 * foes * wit && lands(false)) return { fire, special: true, own: false };
  return { fire, special: false, own: false };
}

/**
 * How a CPU rides at the rival it's fighting: it comes at them nose on with the guns going, breaks away to one side
 * before it's on top of them, and swings round for another pass. Which way to push, and how hard.
 */
export function cpuSledRun(p: Player, foe: Player, sk: Skill): { dx: number; dz: number; throttle: number } {
  const fx = foe.x - p.x;
  const fz = foe.z - p.z;
  const d = Math.hypot(fx, fz);
  // (Right on top of them, straight on is as good a way as any.)
  const [ux, uz] = d > 0 ? [fx / d, fz / d] : [Math.sin(p.heading), Math.cos(p.heading)];
  const on = Math.sin(p.heading) * ux + Math.cos(p.heading) * uz;
  if (d < 6 || (on < 0.35 && d < 12.5)) {
    const side = p.mind.strafeBias >= 0 ? 1 : -1;
    const [ax, az] = [uz * side - ux * 0.75, -ux * side - uz * 0.75];
    const l = Math.hypot(ax, az);
    return { dx: ax / l, dz: az / l, throttle: sk.pace };
  }
  const [aim] = botAim(p, foe, sk);
  // Ease off on the way in, so there's time for the guns to do something.
  return { dx: Math.sin(aim), dz: Math.cos(aim), throttle: (d > 15 ? 1 : 0.62) * sk.pace };
}

/** The hurt teammate a CPU penguin should look after: near, hurt badly or with a flag first, and not one with a snowflake by them already. */
export function sledPatient(m: Match, p: Player, reach: number): Player | undefined {
  let best: Player | undefined;
  let bestScore = -Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach)) {
    if (o === p || o.team !== p.team || o.out > 0 || o.hp >= o.maxHp || o.def.ship || o.liftBy >= 0) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > reach || (flies(o.def) && o.y - m.field.surfaceAt(o.x, o.z) > 5)) continue;
    let score = (o.maxHp - o.hp) * 4 + (o.hp <= 1 ? 5 : 0) + (o.carrying >= 0 ? 5 : 0) - d * 0.3 + (o.id === p.mind.patient ? 3 : 0);
    if (m.flakes.some((f) => f.team === p.team && Math.hypot(f.x - o.x, f.z - o.z) < 7)) score -= 6;
    // Somebody else's patient already.
    for (const q of m.players) if (q !== p && q.team === p.team && isSled(q) && q.cpu && q.out <= 0 && q.mind.patient === o.id) score -= 8;
    if (score > bestScore) [best, bestScore] = [o, score];
  }
  p.mind.patient = best ? best.id : -1;
  return best;
}

/** Round and round a patient, a few meters out, where they'll be in a moment: so the snowflakes it sheds fall beside them. */
export function sledRounds(p: Player, o: Player): [number, number] {
  const cx = o.x + o.sx * 0.7;
  const cz = o.z + o.sz * 0.7;
  const r = 4.5;
  if (Math.hypot(p.x - cx, p.z - cz) > r + 7) return [cx, cz];
  const a = Math.atan2(p.x - cx, p.z - cz) + (p.mind.flankSide >= 0 ? 1 : -1) * 1.1;
  return [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
}

/** With nobody hurt: a teammate on their way somewhere, whom it rides ahead of and to one side, to lay ice and snowflakes in front of. */
export function sledConvoy(m: Match, p: Player, reach: number): [x: number, z: number, flag: boolean] | null {
  let best: Player | undefined;
  let bestScore = -Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach)) {
    if (o === p || o.team !== p.team || o.out > 0 || flies(o.def) || o.def.ship || isSled(o) || o.liftBy >= 0) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > reach || Math.abs(o.speed) < 4) continue;
    const score = (o.carrying >= 0 ? 14 : 0) + (o.cpu ? 0 : 5) + (o.goalTag === "steal" || o.goalTag.startsWith("cap_") ? 5 : 0) - d * 0.35;
    if (score > bestScore) [best, bestScore] = [o, score];
  }
  if (!best) return null;
  const side = p.mind.flankSide >= 0 ? 3 : -3;
  const ahead = 4 + best.speed * 0.6;
  const [fx, fz] = [Math.sin(best.heading), Math.cos(best.heading)];
  return [best.x + fx * ahead + fz * side, best.z + fz * ahead - fx * side, best.carrying >= 0];
}

/**
 * Where any CPU turns aside to on its way: a snowflake close by if it's hurt, or its own team's ice if that's about on
 * its way and it has far to go. Null when there's nothing worth it. (Badly hurt, it breaks off a fight for a snowflake.)
 */
export function cpuSnowStop(m: Match, p: Player, sk: Skill, gx: number, gz: number): [number, number] | null {
  if ((!m.flakes.length && !m.ices.length) || p.def.ship || p.liftBy >= 0 || sk.tactics < 0.1) return null;
  const dry = p.def.cls === "land" && !p.def.hover && !p.def.skims;
  const gd = Math.hypot(gx - p.x, gz - p.z) || 1;
  const ux = (gx - p.x) / gd;
  const uz = (gz - p.z) / gd;
  if (p.hp < p.maxHp) {
    // With a flag, only one that's nearly in its way; with a fight on, only if it's close or the hurt is bad.
    const far = p.carrying >= 0 ? 7 : p.foe >= 0 ? (p.hp <= p.maxHp / 2 ? 10 : 5) : 14;
    let best: Flake | undefined;
    let bestD = far;
    for (const f of m.flakes) {
      if (f.team !== p.team || f.owner === p.id) continue;
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (d >= bestD || (dry && m.field.isWater(f.x, f.z)) || (p.carrying >= 0 && ((f.x - p.x) * ux + (f.z - p.z) * uz) / (d || 1) < 0.2)) continue;
      [best, bestD] = [f, d];
    }
    if (best) return [best.x, best.z];
  }
  if (flies(p.def) || p.rushT > 2 || gd < 18 || p.foe >= 0) return null;
  for (const c of m.ices) {
    if (c.team !== p.team || c.until - m.time < 1) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d > 15 || d < 1 || ((c.x - p.x) * ux + (c.z - p.z) * uz) / d < 0.6 || (dry && m.field.isWater(c.x, c.z))) continue;
    return [c.x, c.z];
  }
  return null;
}
