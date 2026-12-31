/**
 * The Stealth Eagle's lift: it swoops over teammates, takes hold of them in its talons, flies them where they're needed
 * and sets them down.
 *
 * GRAB takes the nearest teammate in reach, one to each talon: two of them, or one of the heavy ones (the Mammoth, the
 * Tank Turtle, the Big Rig Duck). Pressed a moment early, it takes hold as it comes over them. Never a rival, nobody
 * with a flag, nobody who can fly by themselves, and not a ship. Pressed again it sets everyone down, and then it's
 * LIFT.reload seconds before it can take hold again, however they came to be let go.
 *
 * Up there they're out of the fight: nothing reaches them, they can't shoot, take a flag or an item, or hold a point.
 * The plane is slower and has to keep high enough for their feet, its bomb bay is blocked, and it can't take a flag. A
 * person can let go with Jump. If the plane is knocked out they fall free, unhurt.
 *
 * `liftBy` on whoever is carried is the plane's id (-1 for nobody), and `liftSeat` which talon: 0 left, 1 right, 2 both.
 */
import { flies } from "./animals";
import { type Input, type Match, type Player, type Skill, STEP, tune, wrapAngle } from "./sim";
import { cloaked, raining } from "./stealth";
import { mindRand } from "./botbrain";

/** Meters and seconds. */
export const LIFT = {
  /** How near its path over the ground they have to be, and how far below the plane (or above it). */
  reach: 5,
  under: 9,
  over: 3,
  /** Pressed with nobody in reach, it takes hold of whoever it comes over in this long. */
  ask: 0.7,
  /** After letting go, how long till it can take hold again. */
  reload: 15,
  /** How fast it flies with someone in its talons, and how low. */
  pace: 0.88,
  low: 4.4,
  /** Where they hang: how far their feet are below the plane, how far to each side, and how long being pulled up takes. */
  hang: 1.75,
  side: 0.9,
  hoist: 0.35,
  /** How much of the plane's speed they keep as they're let go. */
  keep: 0.5,
  /** A person can't let go in the first moment, so a jump they were already making doesn't. */
  hold: 0.5,
  /** CPU pilots: how much farther than its reach they look for somebody, how far they must have to go to be worth it, how near they're set down, and the longest they're kept. */
  look: 14,
  trip: 45,
  near: 10,
  longest: 14,
};

/** Nothing reaches `p`: it's under water, or up in a Stealth Eagle's talons. */
export function sheltered(p: Player): boolean {
  return p.diving || p.liftBy >= 0;
}

/** Everyone in `p`'s talons. */
export function lifted(m: Match, p: Player): Player[] {
  return p.def.weapon === "gatling" ? m.players.filter((o) => o.liftBy === p.id) : [];
}

/** Whether `p` has anyone in its talons. */
export function lifting(m: Match, p: Player): boolean {
  return p.def.weapon === "gatling" && m.players.some((o) => o.liftBy === p.id);
}

/** Whether `o` is in the talons of a plane that's cloaked: whoever can't see the one can't see the other. */
export function underCloak(m: Pick<Match, "players">, o: Player): boolean {
  const p = o.liftBy >= 0 ? m.players[o.liftBy] : undefined;
  return !!p && cloaked(p);
}

/** How many talons it takes to hold them. */
const talons = (o: Player): number => ((o.def.armor ?? 0) > 0 ? LIFT_TALONS : 1);
const LIFT_TALONS = 2;

/** Whether the Stealth Eagle `p` could ever take hold of `o` as they both are now, wherever they are. */
export function canLift(p: Player, o: Player): boolean {
  return (
    o !== p &&
    o.team === p.team &&
    o.out <= 0 &&
    o.carrying < 0 &&
    !sheltered(o) &&
    !flies(o.def) &&
    !o.def.ship &&
    // A CPU pilot never picks a person up: nobody is flown off by surprise.
    (o.cpu || !p.cpu)
  );
}

/** Whether its talons are free to take hold of someone now. */
export function liftReady(m: Match, p: Player): boolean {
  return p.def.weapon === "gatling" && p.out <= 0 && p.liftCd <= 0 && p.carrying < 0 && !raining(p) && !lifting(m, p);
}

/** Who a GRAB would take from where the plane is now, nearest first; `far` looks that many meters farther out. */
export function liftable(m: Match, p: Player, far = 0): Player[] {
  const r = LIFT.reach + far;
  const near: Array<{ o: Player; d: number }> = [];
  for (const o of m.players) {
    if (!canLift(p, o)) continue;
    const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
    const below = p.y - o.y;
    if (d > r * r || below < -LIFT.over || below > LIFT.under + far) continue;
    near.push({ o, d });
  }
  near.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
  const picks: Player[] = [];
  let free = LIFT_TALONS;
  for (const { o } of near) {
    if (talons(o) > free || (p.cpu && picks.length > 0 && !sameWay(picks[0], o))) continue;
    picks.push(o);
    free -= talons(o);
    if (free === 0) break;
  }
  return picks;
}

/** One step of a Stealth Eagle's talons: GRAB pressed (`plant`) takes hold of teammates, and pressed again lets go. */
export function stepTalons(m: Match, p: Player, input: Input, stunned: boolean): void {
  p.liftAsk = Math.max(0, p.liftAsk - STEP);
  const press = !stunned && input.plant;
  const held = lifted(m, p);
  if (held.length > 0) {
    p.liftAsk = 0;
    if (press) for (const o of held) letGo(m, o, "down");
    return;
  }
  if (press && liftReady(m, p)) p.liftAsk = LIFT.ask;
  if (p.liftAsk <= 0 || stunned || !liftReady(m, p)) return;
  const picks = liftable(m, p);
  if (picks.length === 0) return;
  p.liftAsk = 0;
  picks.forEach((o, i) => take(m, p, o, picks.length === 1 ? 2 : i));
}

function take(m: Match, p: Player, o: Player, seat: number): void {
  o.liftBy = p.id;
  o.liftSeat = seat;
  o.liftT = 0;
  // Whatever they were in the middle of stops.
  o.bladeOn = o.guardOn = false;
  o.smgBurst = 0;
  o.swingT = o.smashT = o.bashT = 0;
  o.snipeQueued = false;
  o.scopeT = 0;
  o.lockTarget = -1;
  o.lockT = o.lockHoldT = 0;
  o.coverBy = -1;
  o.coverGoT = 0;
  o.kx = o.kz = 0;
  o.onSurface = false;
  o.hopWindowT = 0;
  m.events.push({ kind: "lift", x: o.x, y: o.y, z: o.z, player: p.id, target: o.id, how: "up" });
}

/** `o` leaves the talons: set `down`, let go by themselves (`off`), or `lost` with the plane knocked out. */
export function letGo(m: Match, o: Player, how: "down" | "off" | "lost"): void {
  const p = m.players[o.liftBy];
  o.liftBy = -1;
  o.liftT = 0;
  o.onSurface = false;
  o.medium = "air";
  o.jumpArc = o.jumpCut = false;
  o.coyoteT = 0;
  o.floatLeft = o.def.floatTime;
  o.vy = p ? Math.min(0, p.vy * 0.4) : 0;
  o.speed = p ? Math.max(0, Math.min(o.def.landSpeed, p.speed * LIFT.keep)) : 0;
  o.sx = Math.sin(o.heading) * o.speed;
  o.sz = Math.cos(o.heading) * o.speed;
  o.thinkCd = 0;
  o.stuckT = 0;
  if (p) p.liftCd = LIFT.reload;
  m.events.push({ kind: "lift", x: o.x, y: o.y, z: o.z, player: p ? p.id : -1, target: o.id, how });
}

/** Everyone in `p`'s talons falls free: it has been knocked out, or changed for another ride. */
export function dropAll(m: Match, p: Player): void {
  for (const o of m.players) if (o.liftBy === p.id) letGo(m, o, "lost");
}

/** Whether whoever has hold of `o` still can. */
function heldFast(m: Match, o: Player): boolean {
  const p = m.players[o.liftBy];
  return !!p && p.out <= 0 && p.team === o.team && p.def.weapon === "gatling";
}

/**
 * A step in the talons, in place of the rider's own (see movePlayer): its clocks have run already, and all it can do is
 * let go. A guest's own guess (not `act`) leaves that to the host, but hangs it under the plane as this phone has it.
 */
export function rideTalons(m: Match, o: Player, input: Input, act: boolean, stunned: boolean): void {
  const jump = !stunned && input.jump;
  const edge = jump && !o.jumpWasHeld;
  o.jumpWasHeld = jump;
  o.diveWasHeld = !stunned && !!input.dive;
  if (!heldFast(m, o)) {
    if (act) letGo(m, o, "lost");
    else o.liftBy = -1;
    return;
  }
  o.liftT += STEP;
  if (act && edge && !o.cpu && o.liftT > LIFT.hold) letGo(m, o, "off");
  else if (!act) hang(m, o);
}

/** Once everyone has moved: whoever is in a plane's talons goes where the plane has gone. */
export function stepLifts(m: Match): void {
  for (const o of m.players) if (o.liftBy >= 0 && o.out <= 0 && heldFast(m, o)) hang(m, o);
}

/**
 * Hang `o` under its plane. Being pulled up, it closes on its place there a little more each step, to be there on time;
 * a joining phone, which hears where everyone is and how long it has been up, says how much (`k`, 1 being right there).
 */
export function hang(m: Match, o: Player, k = LIFT.hoist - o.liftT <= STEP ? 1 : STEP / (LIFT.hoist - o.liftT)): void {
  const p = m.players[o.liftBy];
  if (!p) return;
  const side = o.liftSeat === 0 ? LIFT.side : o.liftSeat === 1 ? -LIFT.side : 0;
  const x = p.x + Math.cos(p.heading) * side;
  const z = p.z - Math.sin(p.heading) * side;
  const y = Math.max(m.field.surfaceAt(x, z), p.y - LIFT.hang);
  o.x += (x - o.x) * k;
  o.y += (y - o.y) * k;
  o.z += (z - o.z) * k;
  o.heading = wrapAngle(o.heading + wrapAngle(p.heading - o.heading) * k);
  o.speed = 0;
  o.sx = p.sx;
  o.sz = p.sz;
  o.vy = p.vy;
  o.kx = o.kz = 0;
  o.onSurface = false;
  o.medium = "air";
}

/* ------------------------------------------------ The CPU pilots ----------------------------------------------- */

const toGo = (o: Player, x: number, z: number): number => Math.hypot(o.goalX - x, o.goalZ - z);

/** Two CPUs bound for about the same place. */
function sameWay(a: Player, b: Player): boolean {
  return b.cpu && Math.hypot(a.goalX - b.goalX, a.goalZ - b.goalZ) < 25;
}

/** Someone worth flying where they're going: they have a long way to go, and aren't busy where they are. */
function worthIt(p: Player, o: Player): boolean {
  return o.cpu && o.foe < 0 && o.goalTag !== "guard" && !o.pressed && toGo(o, p.x, p.z) > LIFT.trip;
}

/** Whether a CPU pilot has a mind to give anyone a lift now: it's fit, nobody's after it, and it isn't on guard. */
function spare(m: Match, p: Player, sk: Skill): boolean {
  return sk.tactics >= 0.25 && p.foe < 0 && !p.pressed && p.hp >= p.maxHp * 0.6 && p.goalTag !== "guard" && liftReady(m, p);
}

/**
 * Where a CPU pilot's lift takes it: with somebody aboard, to where they were going; with nothing better to do, over to a
 * teammate close by who has a long way to go. Null when it should get on with what it was doing.
 */
export function cpuCourier(m: Match, p: Player, sk: Skill): [number, number] | null {
  if (p.def.weapon !== "gatling") return null;
  const held = lifted(m, p)[0];
  if (held) return [held.goalX, held.goalZ];
  if (!spare(m, p, sk)) return null;
  const o = liftable(m, p, LIFT.look)[0];
  return o && worthIt(p, o) ? [o.x + o.sx * 0.5, o.z + o.sz * 0.5] : null;
}

/** Whether a CPU pilot presses GRAB this step: over somebody worth a lift, and again by where they're headed (or before it's shot down). */
export function cpuLift(m: Match, p: Player, sk: Skill): boolean {
  if (p.def.weapon !== "gatling" || p.stun > 0) return false;
  const held = lifted(m, p);
  if (held.length > 0) {
    const o = held[0];
    if (o.liftT < 1.2) return false;
    if (o.liftT > LIFT.longest * 1.5) return true;
    // Not into lava, nor a land animal into the sea.
    const wet = m.field.isWater(p.x, p.z);
    if (wet && (m.field.lava || held.some((h) => h.def.cls !== "water"))) return false;
    return toGo(o, p.x, p.z) < LIFT.near || o.liftT > LIFT.longest || p.hp <= 1;
  }
  if (!spare(m, p, sk)) return false;
  const picks = liftable(m, p);
  return picks.length > 0 && worthIt(p, picks[0]) && mindRand(p.mind) < 0.2;
}

/** The lowest a Stealth Eagle can fly: higher with someone in its talons. */
export function flyFloor(m: Match, p: Player): number {
  return lifting(m, p) ? LIFT.low : tune.flyHeight;
}
