/**
 * The Dash Panther's race motorcycle. The sim (sim.ts) drives it like any other land ride and hands it over to this
 * file for what it does that no other ride can.
 *
 * - Over water its wheels fold flat and it hovers (`AnimalDef.hover`), so it keeps up with the swimmers.
 * - PISTOLS (FIRE held). Riding, the cat leans out and fires one pistol at the rival it can reach, ahead or to either
 *   side. Standing still it draws the second and fires both at whoever is round it, all the way round, each pistol at
 *   a rival of its own when there are two. Each holds MOTO.clip rounds and both load again in MOTO.reload seconds.
 * - STICKY BOMB (the special button held). It works like a lock: it picks the rival right beside the bike, and staying
 *   close to them for MOTO.stickTime seconds slaps the bomb on. It goes off MOTO.stickFuse seconds later, on them
 *   alone, for MOTO.stickDamage hearts and a MOTO.stickStun second stun.
 *
 * The lock rides on the same fields as the other lock-ons (Player.lockTarget, lockT, lockHoldT), so the sights and the
 * snapshots carry it. A bomb that's on somebody is theirs to carry (Player.stickyT, stickyBy).
 */
import { FLEET, keelGap } from "./carrier";
import { sheltered } from "./lift";
import { hidden } from "./stealth";
import { type Firecracker, type Match, type Player, type Skill, STEP, botAim, pop, protectedFrom, queryPlayers, tune, wrapAngle } from "./sim";

/** The motorcycle's knobs, the way `tune` holds everyone else's. Meters, seconds, hearts and radians. */
export const MOTO = {
  /** Rounds in each pistol, seconds to load both, and how long the trigger is let go before a part-used clip is topped up. */
  clip: 10,
  reload: 1,
  topUp: 1.8,
  /** Slower than this (m/s) on the ground or the water it's standing still, and both pistols come out. */
  still: 1.4,
  /** A round: its damage, speed and how far it's scattered. Shots lead a moving rival by `lead` of the way they'll go. */
  damage: 0.5,
  speed: 46,
  spread: 0.03,
  lead: 0.8,
  /** Riding: seconds between rounds, how far it reaches, and how far round from straight ahead it can lean to shoot. */
  rideGap: 0.34,
  rideRange: 20,
  rideArc: 2.2,
  /** Standing still: seconds between rounds (the two pistols take turns) and how far round it reaches. */
  dualGap: 0.2,
  dualRange: 17,
  /** How far above or below the bike a rival can be for the pistols to go for them. */
  tall: 10,
  /**
   * The sticky bomb: how near the bike has to be to a rival to start on them and to keep at it, how far above or below
   * they can be, and seconds beside them to land it. Falling behind, what's built up runs down as fast as it built.
   */
  stickRange: 5.5,
  stickKeep: 6.5,
  stickTall: 3.4,
  stickTime: 1.5,
  stickFuse: 0.7,
  stickDamage: 1.5,
  stickStun: 2,
  stickCooldown: 8,
  /** How far out from a point a CPU starts to ease off for its teammates, and how far back they can be (see cpuConvoy). */
  convoy: 45,
  mates: 90,
} as const;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Whether this ride is the motorcycle. */
export const isMoto = (p: Player): boolean => p.def.weapon === "pistols";

/** Standing still, so both pistols are out. */
export function dualWielding(p: { onSurface: boolean; speed: number }): boolean {
  return p.onSurface && Math.abs(p.speed) < MOTO.still;
}

/** Rounds ready to fire the way it's going now: the riding pistol's, or both when it stands still. */
export function roundsLeft(p: Player): number {
  return dualWielding(p) ? p.clipA + p.clipB : p.clipA;
}

/** Full pistols and no bomb on it, as it starts and as it comes back. */
export function freshMoto(p: Player): void {
  p.clipA = p.clipB = MOTO.clip;
  p.reloadT = p.gunIdle = 0;
  p.stickyT = 0;
  p.stickyBy = -1;
}

/**
 * The rivals in reach of the pistols, best first: whoever has a flag, then the nearest, and those a bullet can't hurt
 * just now (stunned or shielded) left out. `arc` is how far round from straight ahead counts.
 */
export function pistolTargets(m: Match, p: Player, dual = dualWielding(p)): Player[] {
  const range = dual ? MOTO.dualRange : MOTO.rideRange;
  const arc = dual ? Math.PI : MOTO.rideArc;
  const out: Array<{ o: Player; score: number }> = [];
  for (const o of queryPlayers(m, p.x, p.z, range + 2)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || o.stun > 0.3 || protectedFrom(o) || Math.abs(o.y - p.y) > MOTO.tall) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > range || hidden(m, o)) continue;
    const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
    // (Right on top of it there's no telling which way they are.)
    if (off > arc && d > 1.5) continue;
    out.push({ o, score: d * (o.carrying >= 0 ? 0.55 : 1) * (dual ? 1 : 1 + off * 0.35) * (o.id === p.closeTarget ? 0.8 : 1) });
  }
  return out.sort((a, b) => a.score - b.score || a.o.id - b.o.id).map((e) => e.o);
}

/** Where a pistol's muzzle is, held out along `yaw`: `hand` 1 the left, -1 the right. Sat up with both out, it's higher (`dual`). */
export function pistolMuzzle(p: { x: number; y: number; z: number; heading: number }, hand: number, yaw: number, dual = false): [number, number, number] {
  // The rig's +x is the rider's left.
  const side = hand * 0.3;
  return [p.x + Math.cos(p.heading) * side + Math.sin(yaw) * 0.95, p.y + (dual ? 1.85 : 1.55), p.z - Math.sin(p.heading) * side + Math.cos(yaw) * 0.95];
}

/** One round from the pistol in `hand`, at `o`, or straight along `yaw` with nobody to shoot at. */
function shoot(m: Match, p: Player, hand: number, o: Player | undefined, yaw: number, sk: Skill | undefined, dual: boolean): void {
  let pitch = -0.03;
  if (o) {
    const d = Math.max(1, Math.hypot(o.x - p.x, o.z - p.z));
    const t = (d / MOTO.speed) * MOTO.lead;
    const [ax, az] = [o.x + (o.sx + o.kx) * t, o.z + (o.sz + o.kz) * t];
    // A CPU aims as well as it can; for a person the cat does the aiming, and a rival who jinks can still slip it.
    yaw = p.cpu && sk ? botAim(p, o, sk)[0] : Math.atan2(ax - p.x, az - p.z);
    const [, my] = pistolMuzzle(p, hand, yaw, dual);
    pitch = clamp(Math.atan2(o.y + 0.9 - my, Math.max(1, d - 1)), -0.7, 1.1);
  }
  yaw += (m.rng() - 0.5) * 2 * MOTO.spread;
  pitch += (m.rng() - 0.5) * MOTO.spread;
  const [x, y, z] = pistolMuzzle(p, hand, yaw, dual);
  const range = dual ? MOTO.dualRange : MOTO.rideRange;
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x,
    y,
    z,
    vx: Math.sin(yaw) * Math.cos(pitch) * MOTO.speed,
    vy: Math.sin(pitch) * MOTO.speed,
    vz: Math.cos(yaw) * Math.cos(pitch) * MOTO.speed,
    skidding: false,
    life: (range + 2) / MOTO.speed,
    bomb: false,
    confetti: true,
    damage: MOTO.damage,
    style: "tracer",
  };
  m.fires.push(f);
  m.events.push({ kind: "pistol", x, y, z, player: p.id, hand, yaw, dual });
}

function startReload(m: Match, p: Player): void {
  p.reloadT = MOTO.reload;
  m.events.push({ kind: "reload", x: p.x, y: p.y + 1.3, z: p.z, player: p.id });
}

/** The pistols, each step. `held` is FIRE. */
function stepPistols(m: Match, p: Player, held: boolean, stunned: boolean, sk: Skill | undefined): void {
  if (p.reloadT > 0) {
    p.reloadT -= STEP;
    if (p.reloadT <= 1e-9) {
      p.reloadT = 0;
      p.clipA = p.clipB = MOTO.clip;
    }
    return;
  }
  const dual = dualWielding(p);
  if (!held || stunned) {
    p.gunIdle += STEP;
    // Let go for a moment with some of it spent, it loads again by itself, ready for the next fight.
    if (!stunned && p.gunIdle >= MOTO.topUp && (p.clipA < MOTO.clip || p.clipB < MOTO.clip)) startReload(m, p);
    return;
  }
  p.gunIdle = 0;
  if (roundsLeft(p) <= 0) return startReload(m, p);
  if (p.throwCd > 1e-9) return;
  const targets = pistolTargets(m, p, dual);
  p.closeTarget = targets.length ? targets[0].id : -1;
  if (!targets.length && m.stryker?.active && m.stryker.team !== p.team && shootStryker(m, p, dual)) return;
  // Whichever pistol has more left, so the two empty together.
  const second = dual && p.clipB > p.clipA;
  const side = (o: Player) => (wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading) > 0 ? 1 : -1);
  let hand: number;
  let o: Player | undefined = targets[0];
  if (dual) {
    // The two pistols take turns, on one rival or on the nearest two: then each takes the one further round to its side.
    hand = second ? 1 : -1;
    if (targets.length > 1) {
      const [a, b] = targets;
      const left = wrapAngle(Math.atan2(a.x - p.x, a.z - p.z) - p.heading) > wrapAngle(Math.atan2(b.x - p.x, b.z - p.z) - p.heading) ? a : b;
      o = hand > 0 ? left : left === a ? b : a;
    }
  } else {
    // Riding, it leans out to the side they're on, and shoots with that hand.
    hand = o ? side(o) : -1;
  }
  // The hand with the bomb in it (the one on that rival's side: see motopose.ts) has none to shoot with.
  if (p.lockTarget >= 0) hand = -side(m.players[p.lockTarget]);
  shoot(m, p, hand, o, p.heading + (dual && !o ? hand * 0.12 : 0), sk, dual);
  spend(p, second, dual, sk);
}

function spend(p: Player, second: boolean, dual: boolean, sk: Skill | undefined): void {
  if (second) p.clipB--;
  else p.clipA--;
  // CPUs take their time between shots, the less skilled the more.
  const ease = p.cpu && sk ? 1.25 + (1 - sk.tactics) * 1.1 : 1;
  p.throwCd = (dual ? MOTO.dualGap : MOTO.rideGap) * ease * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
}

/** With no rival about, the pistols go for the other team's armored boss truck if it's in reach. */
function shootStryker(m: Match, p: Player, dual: boolean): boolean {
  const s = m.stryker!;
  const d = Math.hypot(s.x - p.x, s.z - p.z);
  const yaw = Math.atan2(s.x - p.x, s.z - p.z);
  const off = wrapAngle(yaw - p.heading);
  if (d > (dual ? MOTO.dualRange : MOTO.rideRange) || (!dual && Math.abs(off) > MOTO.rideArc)) return false;
  const second = dual && p.clipB > p.clipA;
  shoot(m, p, dual ? (second ? 1 : -1) : off > 0 ? 1 : -1, undefined, yaw, undefined, dual);
  spend(p, second, dual, p.skill);
  return true;
}

/** Whether `p` could be putting a sticky bomb on `o` from where it is, within `reach` meters. */
export function canStick(m: Match, p: Player, o: Player, reach: number = MOTO.stickRange): boolean {
  if (o.team === p.team || o.out > 0 || sheltered(o) || o.stickyT > 0 || o.rollT > 0 || o.loopT > 0 || (o.craft > 0 && o.launchT > 0) || protectedFrom(o)) return false;
  if (Math.abs(o.y - p.y) > MOTO.stickTall || hidden(m, o)) return false;
  // A ship is long: what counts is how far off its side is.
  const d = o.def.ship ? keelGap(o, p.x, p.z) : Math.hypot(o.x - p.x, o.z - p.z);
  return d <= reach;
}

/** The rival the sticky bomb would go for: the nearest it could put one on, a flag carrier first. */
export function stickCandidate(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, MOTO.stickRange + FLEET.hullHalf + 2)) {
    if (!canStick(m, p, o)) continue;
    const score = Math.hypot(o.x - p.x, o.z - p.z) * (o.carrying >= 0 ? 0.5 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/** The sticky bomb, each step. `held` is its button. */
function stepStick(m: Match, p: Player, held: boolean, stunned: boolean): void {
  if (!held || p.specialCd > 0) {
    p.lockTarget = -1;
    p.lockT = p.lockHoldT = 0;
    return;
  }
  p.lockHoldT += STEP;
  const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
  if (cur && !stunned && canStick(m, p, cur, MOTO.stickKeep)) p.lockT += STEP;
  else {
    p.lockT = Math.max(0, p.lockT - STEP);
    if (cur && (cur.out > 0 || cur.stickyT > 0)) p.lockT = 0;
    if (p.lockT <= 0) {
      const next = stunned ? undefined : stickCandidate(m, p);
      p.lockTarget = next ? next.id : -1;
    }
    return;
  }
  if (p.lockT < MOTO.stickTime - 1e-6) return;
  // On it goes.
  cur.stickyT = MOTO.stickFuse;
  cur.stickyBy = p.id;
  p.specialCd = MOTO.stickCooldown;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
  m.events.push({ kind: "stick", x: cur.x, y: cur.y + 0.9, z: cur.z, player: cur.id, by: p.id });
}

/** The motorcycle's guns and bomb, each step it's on the field. `sk` is a CPU's skill. */
export function stepMoto(m: Match, p: Player, fire: boolean, bomb: boolean, stunned: boolean, sk: Skill | undefined): void {
  stepPistols(m, p, fire, stunned, sk);
  stepStick(m, p, bomb, stunned);
}

/** A sticky bomb on `p` burns down, whatever they're doing, and goes off. */
export function stepStuck(m: Match, p: Player): void {
  if (p.stickyT <= 0) return;
  if (p.out > 0) {
    p.stickyT = 0;
    p.stickyBy = -1;
    return;
  }
  p.stickyT -= STEP;
  if (p.stickyT > 1e-9) return;
  const by = m.players[p.stickyBy];
  p.stickyT = 0;
  p.stickyBy = -1;
  m.events.push({ kind: "stickBoom", x: p.x, y: p.y + 0.9, z: p.z, player: p.id, by: by ? by.id : -1 });
  if (!pop(m, p, by ? by.id : -1, by ? p.x - by.x || 1 : 1, by ? p.z - by.z : 0, 1, MOTO.stickDamage) || p.out > 0) return;
  // Still standing: out of it for a while. (A ship takes no notice.)
  if (p.def.ship) return;
  p.stun = Math.max(p.stun, MOTO.stickStun);
  p.speed = p.sx = p.sz = 0;
}

/**
 * How a CPU rides at the rival it's fighting: with a bomb ready it runs in alongside and stays there to land it;
 * without one it circles, and now and then stops to let them have it with both pistols. Which way to push, and how hard.
 */
export function cpuRide(m: Match, p: Player, foe: Player, sk: Skill): { dx: number; dz: number; throttle: number } {
  const fx = foe.x - p.x;
  const fz = foe.z - p.z;
  const d = Math.hypot(fx, fz) || 1;
  const side = p.mind.strafeBias >= 0 ? 1 : -1;
  const low = Math.abs(foe.y - p.y) < MOTO.stickTall;
  if (p.specialCd <= 0 && low && !foe.def.ship && p.hp > 1) {
    // Beside them: a spot off their flank, run ahead of them by how long it takes to get there.
    const t = Math.min(0.8, d / 16);
    const [hx, hz] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    const tx = foe.x + (foe.sx + foe.kx) * t + hz * side * 2.4 - p.x;
    const tz = foe.z + (foe.sz + foe.kz) * t - hx * side * 2.4 - p.z;
    const l = Math.hypot(tx, tz) || 1;
    return { dx: tx / l, dz: tz / l, throttle: Math.min(sk.pace, Math.max(l / 4, Math.min(1, Math.abs(foe.speed) / p.def.landSpeed))) };
  }
  // Each to its own beat: a couple of seconds stopped with both pistols out, then a few on the move again.
  const beat = Math.sin(m.time * 0.9 + p.id * 1.9 + p.mind.wanderAngle);
  if (beat > 0.35 && d < MOTO.dualRange * 0.75 && d > 3.5 && p.hp > 1.5) return { dx: fx / d, dz: fz / d, throttle: 0 };
  const keep = d < 6 ? -0.7 : d < 8.5 ? -0.2 : d > 13 ? 1.1 : d > 10.5 ? 0.45 : 0.1;
  const dx = (fz / d) * side + (fx / d) * keep;
  const dz = (-fx / d) * side + (fz / d) * keep;
  const l = Math.hypot(dx, dz) || 1;
  return { dx: dx / l, dz: dz / l, throttle: 0.9 * sk.pace };
}

/**
 * How hard a CPU rides on its way to take a point, 1 flat out. Straight over the water it gets there well ahead of
 * everyone going round, and one on its own is soon knocked out: near the point, with a teammate not far behind going for
 * the same one, it eases off till they're up with it, and they go in together.
 */
export function cpuConvoy(m: Match, p: Player): number {
  if (p.foe >= 0 || p.carrying >= 0) return 1;
  const cf = m.controlFlags.find((c) => p.goalTag.endsWith(`_${c.id}`));
  if (!cf || cf.owner === p.team || p.goalTag.startsWith("defend") || p.goalTag.startsWith("stage")) return 1;
  const d = Math.hypot(p.x - cf.x, p.z - cf.z);
  if (d < cf.capRadius || d > cf.capRadius + MOTO.convoy) return 1;
  let behind = false;
  for (const o of queryPlayers(m, p.x, p.z, MOTO.mates)) {
    if (o === p || o.team !== p.team || o.out > 0) continue;
    const gap = Math.hypot(o.x - p.x, o.z - p.z);
    if (gap < 12) return 1;
    if (gap > MOTO.mates) continue;
    if (o.goalTag === p.goalTag || o.goalTag.endsWith(`_${cf.id}`)) behind ||= Math.hypot(o.x - cf.x, o.z - cf.z) > d;
  }
  return behind ? 0.35 : 1;
}

/** Whether a CPU has the trigger down: a rival it's after, or one close enough to notice, is in reach. */
export function cpuPistols(m: Match, p: Player): boolean {
  if (p.reloadT > 0) return false;
  const [t] = pistolTargets(m, p);
  return !!t && (t.id === p.foe || t.carrying >= 0 || Math.hypot(t.x - p.x, t.z - p.z) < 12);
}

/** Whether a CPU has its hand on the bomb: somebody is close enough to put it on. */
export function cpuSticks(m: Match, p: Player, sk: Skill): boolean {
  if (p.specialCd > 0 || p.stun > 0) return false;
  if (p.lockTarget >= 0) return true;
  // The less sharp take a moment to think of it.
  return m.rng() < 0.03 + sk.tactics * 0.12 && !!stickCandidate(m, p);
}
