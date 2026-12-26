/**
 * The Big Rig Duck: a war semi, with a duck at the wheel. The sim (sim.ts) hands it over to this file for everything
 * that isn't like the other land animals.
 *
 * - FIRE, held: the two machine guns on its front bumper, side by side (the light attack).
 * - BASH (its special): it lunges and slams the bash grill into whoever is ahead. A hard hit that stuns for
 *   RIG.bashStun seconds and shoves them on ahead of the truck, tipped over onto their side (the heavy attack).
 * - ROCKET (the Dive slot): a rocket goes straight up off the trailer, a bit past the highest anyone can fly, and comes
 *   back down where it was fired from, coming apart on the way into a cluster of bomblets.
 * - HORN (the Loop slot): the truck and every teammate within RIG.hornRadius meters hit harder for RIG.hornTime seconds.
 */
import {
  type Firecracker,
  type Input,
  type Match,
  type Player,
  type Skill,
  STEP,
  damageBuildingsAt,
  damageStrykerAt,
  damageTowersAt,
  hitHealFlag,
  hitMiniFish,
  inFront,
  pop,
  queryPlayers,
  strikeThings,
  tune,
  wrapAngle,
} from "./sim";
import { mindRand } from "./botbrain";
import { hitHull } from "./carrier";
import { sheltered } from "./lift";
import { hidden } from "./stealth";

/** The truck's knobs, the way `tune` holds everyone else's. Meters and seconds. */
export const RIG = {
  /**
   * The two machine guns: pairs of rounds a second, how fast and how long a round flies, how far it strays (radians),
   * and how far off the nose they pull onto a rival. They overheat after gunHeat seconds of holding FIRE and take
   * gunCool to cool. A round stings like all confetti: tune.confettiStings of them make a heart.
   */
  gunRate: 5,
  gunSpeed: 38,
  gunLife: 0.6,
  gunSpread: 0.03,
  gunCone: 0.24,
  gunHeat: 4,
  gunCool: 2.6,
  /** Where their muzzles are: ahead of the truck's middle, out to each side, and up. */
  gunAhead: 2.3,
  gunSide: 0.7,
  gunUp: 1.27,
  /**
   * The bash: seconds between them, how hard the truck lunges (m/s) and for how long at most, how far ahead of its
   * middle the grill reaches, and how long it shows after it lands. What it does: hearts, seconds of stun, and how
   * fast it sends them off ahead of the truck (heavy riders less).
   */
  bashCooldown: 4,
  bashRush: 13,
  bashTime: 0.38,
  bashTail: 0.22,
  bashReach: 3.6,
  bashCone: 0.35,
  bashDamage: 1.5,
  bashStun: 2,
  bashShove: 24,
  /**
   * The rocket: seconds to load the next, how high over the ground it goes (the highest flyer tops out at 18), and how
   * high up the trailer it starts. A rival flyer right over the truck takes rocketHit hearts as it goes by.
   */
  rocketReload: 30,
  rocketTop: 21,
  rocketUp: 2.05,
  rocketBack: 1.5,
  rocketHit: 2,
  rocketGraze: 1.5,
  /**
   * The cluster: how high it comes apart on its way down, how many bomblets land in a ring round the one in the
   * middle and how far out, how wide each one hits, and for how many hearts. A rival takes one hit from the lot.
   */
  splitUp: 8.5,
  ring: 7,
  ringOut: 4.2,
  bombletRadius: 3,
  bombletDamage: 1,
  coreDamage: 2,
  /** The horn: seconds between blasts, how far it reaches, and how long everyone it lifts hits harder (tune.roarBuffMult times). */
  hornCooldown: 15,
  hornRadius: 5,
  hornTime: 5,
} as const;

/** How far from where it was fired the cluster hits, at the most. */
export const CLUSTER_REACH = RIG.ringOut + RIG.bombletRadius;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Each step the truck can act: its loading and cooling, and what its buttons ask for. */
export function stepRig(m: Match, p: Player, input: Input, stunned: boolean): void {
  const loading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (loading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  p.hornCd = Math.max(0, p.hornCd - STEP);
  stepGuns(m, p, !stunned && !p.diving && (!!input.fire || input.throwPressed));
  stepBash(m, p, stunned);
  if (stunned || p.diving) return;
  if (input.bomb && p.bombCd <= 0) fireRocket(m, p);
  if (input.loop && p.hornCd <= 0) soundHorn(m, p);
}

// ---- The guns --------------------------------------------------------------------------------------------------------

function stepGuns(m: Match, p: Player, trigger: boolean): void {
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / RIG.gunCool;
    return;
  }
  // They stop for the bash.
  if (!trigger || p.bashT > 0) {
    p.heat = Math.max(0, p.heat - STEP / RIG.gunCool);
    return;
  }
  const quick = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.heat += (STEP / RIG.gunHeat) * quick;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = RIG.gunCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  p.gunCd += (1 / RIG.gunRate) * quick;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const aim = gunAim(m, p);
  const y0 = p.y + RIG.gunUp;
  for (const side of [-1, 1] as const) {
    const x0 = p.x + fx * RIG.gunAhead + fz * side * RIG.gunSide;
    const z0 = p.z + fz * RIG.gunAhead - fx * side * RIG.gunSide;
    let yaw = p.heading;
    let pitch: number;
    if (aim) {
      yaw += clamp(wrapAngle(Math.atan2(aim[0] - x0, aim[2] - z0) - p.heading), -RIG.gunCone, RIG.gunCone);
      pitch = clamp(Math.atan2(aim[1] - y0, Math.max(1, Math.hypot(aim[0] - x0, aim[2] - z0))), -0.5, 0.55);
    } else {
      // With nobody ahead they rake along the ground, up a hill or down it.
      const look = 14;
      pitch = clamp(Math.atan2(m.field.surfaceAt(p.x + fx * look, p.z + fz * look) + 0.9 - y0, look), -0.4, 0.4);
    }
    yaw += (m.rng() - 0.5) * 2 * RIG.gunSpread;
    pitch += (m.rng() - 0.5) * 2 * RIG.gunSpread;
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x: x0,
      y: y0,
      z: z0,
      vx: Math.sin(yaw) * Math.cos(pitch) * RIG.gunSpeed + p.sx * 0.5,
      vy: Math.sin(pitch) * RIG.gunSpeed,
      vz: Math.cos(yaw) * Math.cos(pitch) * RIG.gunSpeed + p.sz * 0.5,
      skidding: false,
      life: RIG.gunLife,
      bomb: false,
      confetti: true,
      style: "tracer",
    });
  }
  m.events.push({ kind: "rigGun", x: p.x + fx * RIG.gunAhead, y: y0, z: p.z + fz * RIG.gunAhead, player: p.id });
}

/** The chest of the rival the guns pull onto, led as they move: whoever is nearest to straight ahead. */
function gunAim(m: Match, p: Player): [number, number, number] | null {
  const reach = RIG.gunSpeed * RIG.gunLife;
  let best: [number, number, number] | null = null;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach + 2)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 1 || o.y > p.y + 9) continue;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    if (off > RIG.gunCone) continue;
    const score = off + d / reach;
    if (score >= bestScore) continue;
    bestScore = score;
    const t = d / RIG.gunSpeed;
    best = [o.x + (o.sx + o.kx) * t, o.y + 0.9, o.z + (o.sz + o.kz) * t];
  }
  if (!best && m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const s = m.stryker;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d <= reach && d >= 1.5 && Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading)) <= RIG.gunCone) best = [s.x, s.y + 1.8, s.z];
  }
  return best;
}

// ---- The bash --------------------------------------------------------------------------------------------------------

/** BASH: the truck lunges, grill first. */
export function startRigBash(m: Match, p: Player): void {
  p.specialCd = RIG.bashCooldown;
  p.bashT = RIG.bashTime + RIG.bashTail;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  p.kx += fx * RIG.bashRush;
  p.kz += fz * RIG.bashRush;
  m.events.push({ kind: "ram", x: p.x + fx * 1.6, y: p.y + 0.9, z: p.z + fz * 1.6, player: p.id });
}

/** The lunge runs till the grill meets somebody, or it's spent. */
function stepBash(m: Match, p: Player, stunned: boolean): void {
  if (stunned) {
    p.bashT = 0;
    return;
  }
  if (p.bashT <= RIG.bashTail || p.diving) return;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const hit = inFront(m, p, RIG.bashReach, RIG.bashCone);
  const last = p.bashT - STEP <= RIG.bashTail;
  if (!hit.length && !last) return;
  for (const o of hit) {
    // Down already, they aren't kept down: another bash hurts and shoves them, but they get up when they would have.
    const down = o.tipT;
    if (!pop(m, o, p.id, fx, fz, 2, RIG.bashDamage) || o.out > 0 || o.def.ship) continue;
    o.tipT = down > 0 ? down : RIG.bashStun;
    o.stun = Math.max(o.stun, o.tipT);
    const shove = RIG.bashShove * (0.6 + 0.4 * o.def.toughness);
    o.kx = fx * shove;
    o.kz = fz * shove;
    o.speed = 0;
    m.events.push({ kind: "tip", x: o.x, y: o.y + 0.7, z: o.z, player: o.id, by: p.id });
  }
  // Towers, buildings, ships and the boss take it once too, where the lunge ends.
  strikeThings(m, p, p.x + fx * 1.8, p.z + fz * 1.8, RIG.bashReach - 1.2, RIG.bashDamage);
  if (hit.length) {
    // What it hit goes flying; the truck stops short behind it.
    p.kx *= 0.2;
    p.kz *= 0.2;
    p.speed *= 0.6;
  }
  p.bashT = RIG.bashTail;
}

// ---- The rocket ------------------------------------------------------------------------------------------------------

/** Where the rocket stands on the trailer. */
export function rocketTube(p: { x: number; y: number; z: number; heading: number }): [number, number, number] {
  return [p.x - Math.sin(p.heading) * RIG.rocketBack, p.y + RIG.rocketUp, p.z - Math.cos(p.heading) * RIG.rocketBack];
}

/** ROCKET: straight up off the trailer. */
function fireRocket(m: Match, p: Player): void {
  p.bombCd = RIG.rocketReload;
  const [x, y, z] = rocketTube(p);
  const climb = Math.max(1, m.field.surfaceAt(x, z) + RIG.rocketTop - y);
  const id = m.nextFireId++;
  m.fires.push({
    id,
    owner: p.id,
    team: p.team,
    x,
    y,
    z,
    vx: 0,
    vy: Math.sqrt(2 * tune.gravity * climb),
    vz: 0,
    skidding: false,
    life: 8,
    bomb: true,
    style: "rigrocket",
    volley: id,
  });
  m.events.push({ kind: "rigRocket", x, y, z, player: p.id });
}

/** A rocket's step, up and back down; false once it has come apart. */
export function stepRigRocket(m: Match, f: Firecracker): boolean {
  const volley = f.volley ?? f.id;
  f.vy -= tune.gravity * STEP;
  f.y += f.vy * STEP;
  // A flyer right in its way is hit as it goes by, and the rocket carries on.
  for (const o of queryPlayers(m, f.x, f.z, RIG.rocketGraze + 1)) {
    if (o.team === f.team || o.out > 0 || sheltered(o) || o.grenadeHitBy === volley || o.onSurface) continue;
    if (Math.hypot(o.x - f.x, o.z - f.z) > RIG.rocketGraze || f.y < o.y - 0.8 || f.y > o.y + 2.2) continue;
    if (pop(m, o, f.owner, o.x - f.x || 1, o.z - f.z, 2, RIG.rocketHit)) o.grenadeHitBy = volley;
  }
  if (f.life <= 0) return false;
  if (f.vy < 0 && f.y <= m.field.surfaceAt(f.x, f.z) + RIG.splitUp) {
    split(m, f);
    return false;
  }
  return true;
}

/** It comes apart: one bomblet carries straight on down, and the rest are thrown out to land in a ring round it. */
function split(m: Match, f: Firecracker): void {
  m.events.push({ kind: "cluster", x: f.x, y: f.y, z: f.z, player: f.owner });
  for (let i = 0; i <= RIG.ring; i++) {
    const a = (i / RIG.ring) * Math.PI * 2 + f.id;
    const out = i === 0 ? 0 : RIG.ringOut;
    const x = f.x + Math.sin(a) * out;
    const z = f.z + Math.cos(a) * out;
    const y = m.field.surfaceAt(x, z);
    // A touch apart in time, so they go off one after another like a string of crackers.
    const t = i === 0 ? 0.42 : 0.5 + ((i * 3) % RIG.ring) * 0.035;
    m.fires.push({
      id: m.nextFireId++,
      owner: f.owner,
      team: f.team,
      x: f.x,
      y: f.y,
      z: f.z,
      vx: (x - f.x) / t,
      vy: (y + 0.3 - f.y) / t + (tune.gravity * t) / 2,
      vz: (z - f.z) / t,
      skidding: false,
      life: 4,
      bomb: true,
      style: "bomblet",
      volley: f.volley ?? f.id,
      damage: i === 0 ? RIG.coreDamage : RIG.bombletDamage,
    });
  }
}

/** A bomblet goes off. It hits even rivals who are down, but nobody more than once a rocket. */
export function burstBomblet(m: Match, f: Firecracker, surf: number): void {
  const r = RIG.bombletRadius;
  const dmg = f.damage ?? RIG.bombletDamage;
  m.events.push({ kind: "bomblet", x: f.x, y: surf, z: f.z, player: f.owner });
  for (const o of queryPlayers(m, f.x, f.z, r + 1)) {
    if (o.team === f.team || o.out > 0 || sheltered(o) || (f.volley !== undefined && o.grenadeHitBy === f.volley)) continue;
    const dx = o.x - f.x;
    const dz = o.z - f.z;
    if (dx * dx + dz * dz >= r * r || Math.abs(o.y - surf) > 3) continue;
    // Knocked over by the bash, they stay down for as long as they would have.
    const down = o.tipT;
    if (!pop(m, o, f.owner, dx || 1, dz, dmg >= 2 ? 2 : 1, dmg)) continue;
    if (f.volley !== undefined) o.grenadeHitBy = f.volley;
    if (down > 0 && o.out <= 0) o.stun = Math.max(o.stun, (o.tipT = down));
  }
  hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, r, dmg);
  hitHealFlag(m, f.x, f.z, f.team, r);
  damageBuildingsAt(m, f.x, f.z, r + 1, dmg);
  damageTowersAt(m, f.x, f.z, r, f.team, dmg);
  damageStrykerAt(m, f.x, f.z, r, f.team, dmg, f.owner);
  // (The one in the middle only: a ship is long enough for the whole ring to land on.)
  if (dmg >= RIG.coreDamage) hitHull(m, f.x, surf, f.z, r, f.team, dmg, f.owner, "blast");
}

// ---- The horn --------------------------------------------------------------------------------------------------------

/** HORN: the truck and every teammate close by hit harder for a while. */
function soundHorn(m: Match, p: Player): void {
  p.hornCd = RIG.hornCooldown;
  let n = 0;
  for (const o of queryPlayers(m, p.x, p.z, RIG.hornRadius + 1)) {
    if (o.team !== p.team || o.out > 0 || Math.hypot(o.x - p.x, o.z - p.z) > RIG.hornRadius) continue;
    o.buffT = Math.max(o.buffT, RIG.hornTime);
    n++;
  }
  m.events.push({ kind: "rigHorn", x: p.x, y: p.y + 1.4, z: p.z, player: p.id, n });
}

// ---- A CPU driver ----------------------------------------------------------------------------------------------------

/** Whether a CPU truck goes straight at the rival it's squaring up to, to bash them, rather than standing off to shoot. */
export function rigCharges(p: Player, foe: Player): boolean {
  return p.specialCd <= 0.4 && foe.stun <= 0 && Math.abs(foe.y - p.y) < 2.4 && Math.hypot(foe.x - p.x, foe.z - p.z) < 13;
}

/**
 * What a CPU does with the truck's buttons: guns on whoever is ahead, the bash once somebody is right in front, the
 * horn going into a fight with a friend alongside, and the rocket when there's a crowd round it (or somebody after a
 * flag, or right overhead), or it has had it loaded a while.
 */
export function cpuRig(m: Match, p: Player, sk: Skill): { fire: boolean; special: boolean; bomb: boolean; horn: boolean } {
  const reach = RIG.gunSpeed * RIG.gunLife - 3;
  const fast = Math.max(0.35, m.aggro);
  let keen = 0;
  let special = false;
  let close = 0;
  let thief = false;
  let foes = 0;
  let friends = 0;
  for (const o of queryPlayers(m, p.x, p.z, reach + 1)) {
    if (o.id === p.id || o.out > 0) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (o.team === p.team) {
      if (d < RIG.hornRadius - 0.3) friends++;
      continue;
    }
    if (o.diving || hidden(m, o)) continue;
    if (d < 16) foes++;
    if (d < CLUSTER_REACH - 0.7 && o.y - p.y < 3) {
      close++;
      if (o.carrying >= 0) thief = true;
    } else if (d < 1.6 && o.y - p.y < 17) close += 2;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    if (o.stun <= 0 && Math.abs(o.y - p.y) < 2.4 && d < RIG.bashReach + 2.6 && off < 0.32) special ||= p.specialCd <= 0 && mindRand(p.mind) < 0.16 + sk.tactics * 0.12;
    if (o.stun > 0 || d > reach || o.y > p.y + 9) continue;
    // Better ones lead a rival who's moving; all of them wander off a little at first (see botAim in sim.ts).
    if (off < sk.aimTol * (p.firing ? 2.8 : 1.6)) keen = Math.max(keen, o.carrying >= 0 ? 2.2 : o.hp <= 1 ? 1.4 : 1);
  }
  let fire = false;
  if (keen > 0 && p.overheat <= 0 && !(sk.itemSmart && p.heat > 0.85) && !(sk.itemSmart && !p.firing && p.heat > 0.35)) fire = p.firing || mindRand(p.mind) < sk.throwRate * keen * fast * 2 * p.mind.triggerHappy;
  p.firing = fire;
  const boss = m.stryker && m.stryker.active && m.stryker.team !== p.team && m.stryker.phase !== "flipping" ? Math.hypot(m.stryker.x - p.x, m.stryker.z - p.z) : Infinity;
  if (!fire && boss < reach && Math.abs(wrapAngle(Math.atan2(m.stryker!.x - p.x, m.stryker!.z - p.z) - p.heading)) < 0.4 && p.overheat <= 0) {
    fire = true;
    if (boss < 6 && p.specialCd <= 0 && mindRand(p.mind) < 0.1) special = true;
  }
  const waited = p.bombCd < -10;
  const want = close >= 2 ? 0.07 : thief || boss < CLUSTER_REACH ? 0.05 : close === 1 && waited ? 0.02 : 0;
  const bomb = p.bombCd <= 0 && want > 0 && mindRand(p.mind) < want * (0.4 + sk.tactics * 0.6);
  const horn = p.hornCd <= 0 && foes > 0 && mindRand(p.mind) < (friends > 0 ? 0.06 : 0.006) * (0.4 + sk.tactics * 0.6);
  return { fire, special, bomb, horn };
}
