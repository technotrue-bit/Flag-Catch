/**
 * The Shark Carrier's bite. Its deck gun can't touch whoever is right by it, and takes too long over anyone near, so up
 * a channel it was sunk by swimmers it had no answer to (counted in docs/gauntlet/water.md). Its jaws are the answer.
 *
 * - With a rival in reach, ahead or to either side, FIRE is the bite. Tapped, the jaws gape, the bow swings onto them,
 *   the ship surges, and the jaws snap shut: a whole swimmer. Held, FIRE is the deck gun's as it always was. What the
 *   button showed as it went down (Input.bite) says which it is.
 * - A rival sees it coming. The jaws hang open for near half a second, and the bow stops following them well before the
 *   ship goes. Off its line by then, under water, or round behind it, they get away. Carrying straight on they don't.
 *
 * A bite is a step of the ship like any other (see sailShip): the shore and other ships stop it, and a guest's phone
 * works out its own ship's. So it keeps no state of its own. On a ship, and only there,
 *   Player.gunCd       FIRE went down on the bite: till this runs out, letting go bites, and the gun waits
 *   Player.bashT       the bite under way, counting down: the gape, the surge, then the tail of it
 *   Player.bombCd      how long the jaws still rest
 *   Player.lockTarget  who the jaws are after
 */
import { FLEET, hitHull, isCarrier, keelSpot, shipAt } from "./carrier";
import { sheltered } from "./lift";
import { HULL_ROOM, seaRoom } from "./searoom";
import { type Firecracker, type Input, type Match, type Player, STEP, pop, strikeLoose } from "./sim";
import { hidden } from "./stealth";

/** Meters and seconds. */
export const BITE = {
  /** Who's in reach: no farther than this from the ship's middle, no farther round from its bow (radians), and no higher over the water. */
  reach: 15,
  cone: 1.35,
  tall: 4.5,
  /** FIRE let go within this long was a tap. */
  tap: 0.25,
  /** How long the jaws gape before the ship goes, and for how much of that the bow still follows its prey. */
  gape: 0.45,
  mark: 0.25,
  /** How fast the bow comes round (radians a second), and how fast the ship's way comes off while it does (a share a second). */
  swing: 5.4,
  dig: 9,
  /** The surge: how fast, and how far at the least and at the most. */
  pace: 26,
  hop: 1.2,
  surge: 9.5,
  /** The middle of the jaws, this far ahead of the ship's, how far round it they take, and how near somebody has to be to it for them to shut there and then. */
  jaws: 4.9,
  width: 3,
  full: 1.3,
  /** Another ship, middle to middle, is as near as this at the end of a surge. */
  gap: 8,
  /** The way it has on as the jaws shut, and how long it takes to come out of it. */
  after: 4,
  tail: 0.4,
  /** From one bite to the next. */
  rest: 4,
  /** Hearts: a rider's (a whole swimmer's), and a ship's, which is as big as it is. */
  rider: 3,
  hull: 1.5,
} as const;

/** The longest surge, in seconds, and a whole bite as it starts (what Player.bashT stands at). */
const SURGE = BITE.surge / BITE.pace;
const WHOLE = BITE.gape + SURGE + BITE.tail;
/**
 * Two clocks this close are the same: they go over the wire in hundredths of a second. (Under half a step, and written
 * out: sim.ts and this file need each other, and as this is read its STEP may not be there yet.)
 */
const SAME = 0.0065;
/** Another phone saw its rivals a moment ago, so a press it made counts for a little more than the jaws reach. */
const SLACK = 2.5;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The middle of a ship's jaws. */
export function jawsAt(p: Player): [number, number] {
  return [p.x + Math.sin(p.heading) * BITE.jaws, p.z + Math.cos(p.heading) * BITE.jaws];
}

/** Whether FIRE is the bite: what its button shows. `far`: as if the jaws reached that much farther. */
export function fireBites(m: Match, p: Player, far = 0): boolean {
  return !!p.def.ship && p.out <= 0 && p.stun <= 0 && p.bombCd <= 0 && p.scopeT <= 0 && (p.gunCd > 0 || bitePrey(m, p, far) !== null);
}

/** Whether the jaws could close on `o` at all, as it is now: a ship's hull always, a rider not under water, hidden or high overhead. */
function takes(m: Match, o: Player): boolean {
  return isCarrier(o) || !(sheltered(o) || hidden(m, o) || o.y - m.field.level > BITE.tall);
}

/** Where a bite at `o` from (x, z) goes: at them, or at the nearest of a ship's length. */
function mark(o: Player, x: number, z: number): { x: number; z: number } {
  return isCarrier(o) ? keelSpot(o, x, z) : o;
}

/** Who a bite would go for now: the nearest to the bow of the rivals in reach. `far`: as if the jaws reached that much farther. */
export function bitePrey(m: Match, p: Player, far = 0): Player | null {
  const reach = BITE.reach + far;
  let best: Player | null = null;
  let least = Infinity;
  for (const o of m.players) {
    if (o.team === p.team || o.out > 0) continue;
    const at = mark(o, p.x, p.z);
    const dx = at.x - p.x;
    const dz = at.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > reach * reach || !takes(m, o)) continue;
    const d = Math.sqrt(d2);
    const off = Math.abs(wrap(Math.atan2(dx, dz) - p.heading));
    if (off > BITE.cone + far * 0.1) continue;
    const cost = d + off * 6;
    if (cost >= least) continue;
    // (With dry land or another ship in the way, it may not get near enough.)
    const go = d - BITE.jaws - BITE.width - (isCarrier(o) ? FLEET.hullBeam : 0) + 0.5 - far;
    if (go > 0 && runway(m, p, dx / d, dz / d, go) < go) continue;
    least = cost;
    best = o;
  }
  return best;
}

/** How far a ship can surge along (fx, fz), `want` meters at most, before the shallows or another ship's side. */
function runway(m: Match, p: Player, fx: number, fz: number, want: number): number {
  const sea = seaRoom(m.field);
  const room = sea.room(p.x, p.z);
  const ships = m.players.filter((o) => o !== p && o.out <= 0 && isCarrier(o)).map(shipAt).filter((s) => Math.hypot(s.x - p.x, s.z - p.z) < want + BITE.gap);
  for (let far = 0.5; far < want + 0.5; far += 0.5) {
    const x = p.x + fx * Math.min(far, want);
    const z = p.z + fz * Math.min(far, want);
    const left = sea.room(x, z);
    if (left < HULL_ROOM && left < room) return far - 0.5;
    if (ships.some((s) => Math.hypot(s.x - x, s.z - z) < Math.min(BITE.gap, Math.hypot(s.x - p.x, s.z - p.z)))) return far - 0.5;
  }
  return want;
}

/** What the jaws make of this step: FIRE is theirs for now ("press"), the ship is ("gape", "surge"), or neither. */
export type Jaws = "press" | "gape" | "surge" | null;

/**
 * The jaws, each step of a ship: whether FIRE is a bite, and if there's one under way, which way the ship points and how
 * fast it goes. `act` is false for a guest's own guess, which tells nobody.
 */
export function stepJaws(m: Match, p: Player, input: Input, act: boolean, stunned: boolean): Jaws {
  p.bombCd = Math.max(0, p.bombCd - STEP);
  if (stunned) {
    // Netted or struck by lightning, it lets go.
    if (p.bashT > BITE.tail || p.gunCd > 0) drop(p);
    return null;
  }
  if (p.bashT > BITE.tail + SAME) return p.bashT > BITE.tail + SURGE + SAME ? gape(m, p) : surge(p);
  if (p.gunCd > 0) {
    if (!input.fire) {
      open(m, p, act);
      return gape(m, p);
    }
    p.gunCd = Math.max(0, p.gunCd - STEP);
    if (p.gunCd > SAME) return "press";
    // Held: it's the gun's after all, as if FIRE had gone down now.
    drop(p);
    return null;
  }
  if (!input.fire || !input.bite || p.scopeT > 0 || p.bombCd > 0) return null;
  p.gunCd = BITE.tap;
  p.lockTarget = bitePrey(m, p, SLACK)?.id ?? -1;
  return "press";
}

/** Nothing in hand and nobody in mind. */
function drop(p: Player): void {
  p.gunCd = p.bashT = 0;
  p.lockTarget = -1;
}

/** FIRE let go: the jaws open for whoever is nearest the bow, or where they were if they've gone under since it went down. */
function open(m: Match, p: Player, act: boolean): void {
  p.gunCd = 0;
  p.bashT = WHOLE;
  p.bombCd = BITE.rest;
  p.lockTarget = bitePrey(m, p, SLACK)?.id ?? p.lockTarget;
  if (!act) return;
  const [x, z] = jawsAt(p);
  m.events.push({ kind: "bite", x, y: m.field.level + 1.2, z, player: p.id, target: p.lockTarget });
}

/** Where `o` will be as the jaws get there, `wait` seconds from now and then the surge, if it carries on as it's going. */
function meet(p: Player, o: Player, wait: number): [number, number] {
  const at = mark(o, p.x, p.z);
  const pace = o.craft > 0 ? 0 : o.speed;
  const vx = Math.sin(o.heading) * pace + o.kx;
  const vz = Math.cos(o.heading) * pace + o.kz;
  let t = wait;
  for (let i = 0; i < 3; i++) t = wait + clamp(Math.hypot(at.x + vx * t - p.x, at.z + vz * t - p.z) - BITE.jaws, 0, BITE.surge) / BITE.pace;
  return [at.x + vx * t, at.z + vz * t];
}

/** The jaws wide open: the ship digs in, and for the first of it the bow comes round onto its prey. */
function gape(m: Match, p: Player): Jaws {
  const wait = p.bashT - BITE.tail - SURGE;
  const o = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
  const ease = Math.exp(-BITE.dig * STEP);
  p.sx *= ease;
  p.sz *= ease;
  p.speed *= ease;
  if (o && wait > BITE.gape - BITE.mark + SAME) {
    const [x, z] = meet(p, o, wait);
    p.heading = wrap(p.heading + clamp(wrap(Math.atan2(x - p.x, z - p.z) - p.heading), -BITE.swing * STEP, BITE.swing * STEP));
  }
  if (wait <= STEP + SAME) {
    // Off it goes next step, as far as its prey, and no farther than there's water for.
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    let far = 3;
    if (o) {
      const [x, z] = meet(p, o, 0);
      far = (x - p.x) * fx + (z - p.z) * fz - BITE.jaws;
    }
    far = runway(m, p, fx, fz, clamp(far, BITE.hop, BITE.surge));
    p.bashT = BITE.tail + STEP * (1 + Math.max(1, Math.ceil(far / (BITE.pace * STEP) - 1e-6)));
  }
  return "gape";
}

/** Straight ahead, and nothing turns it now. */
function surge(p: Player): Jaws {
  p.speed = BITE.pace;
  p.sx = Math.sin(p.heading) * BITE.pace;
  p.sz = Math.cos(p.heading) * BITE.pace;
  return "surge";
}

/** The end of a surge's step, the ship moved: the jaws shut once they're on somebody, or where it was bound for. */
export function closeJaws(m: Match, p: Player, act: boolean): void {
  const [x, z] = jawsAt(p);
  if (p.bashT - STEP > BITE.tail + SAME && !mouthful(m, p, x, z, BITE.full).length) return;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  p.bashT = BITE.tail;
  p.lockTarget = -1;
  p.speed = BITE.after;
  p.sx = fx * BITE.after;
  p.sz = fz * BITE.after;
  if (!act) return;
  const y = m.field.level + 1.2;
  const shut = { kind: "chomp" as const, x, y, z, player: p.id, n: 0 };
  m.events.push(shut);
  for (const o of mouthful(m, p, x, z, BITE.width)) if (pop(m, o, p.id, fx, fz, 2, BITE.rider)) shut.n++;
  if (hitHull(m, x, y, z, BITE.width, p.team, BITE.hull, p.id)) shut.n++;
  strikeLoose(m, p, x, z, BITE.width, BITE.hull);
}

/** The riders `r` meters or less from (x, z), and no higher over the water than the jaws go. (Ships are hit as hulls are.) */
function mouthful(m: Match, p: Player, x: number, z: number, r: number): Player[] {
  return m.players.filter((o) => o.team !== p.team && o.out <= 0 && !o.def.ship && (o.x - x) ** 2 + (o.z - z) ** 2 <= r * r && !sheltered(o) && Math.abs(o.y - m.field.level - 1.6) < BITE.tall - 1);
}

// ---- What computer players see of it ---------------------------------------------------------------------------------

/** The ships with their jaws open, read once at the start of each step (see muster). */
let gaping: Player[] = [];

export function watchJaws(fleet: readonly Player[]): void {
  gaping = fleet.filter((p) => p.bashT > BITE.tail);
}

/**
 * Open jaws that `p` is in the way of, once it has had `react` seconds to take them in. They come as a shot would, for a
 * computer player to get out of their way as it does a shot's.
 */
export function jawsComing(p: Player, react: number): Firecracker | undefined {
  for (const s of gaping) {
    if (s.team === p.team || s.out > 0 || WHOLE - s.bashT < react) continue;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const along = (p.x - s.x) * fx + (p.z - s.z) * fz;
    const off = Math.abs((p.x - s.x) * fz - (p.z - s.z) * fx);
    if (along < 0 || along > BITE.reach + BITE.width || off > BITE.width + 1) continue;
    const [x, z] = jawsAt(s);
    return { id: -1, owner: s.id, team: s.team, x, y: p.y + 2, z, vx: fx * BITE.pace, vy: 0, vz: fz * BITE.pace, skidding: false, life: 1, bomb: false };
  }
  return undefined;
}
