/**
 * The Shark Carrier: an aircraft carrier that never leaves the water. The sim (sim.ts) hands it over to this file for
 * everything that isn't like the other animals.
 *
 * - The ship (`AnimalDef.ship`) sails on the open sea (see searoom.ts), slow and heavy, and never comes ashore. It
 *   starts and comes back on the water. Its deck gun is a mortar: hold FIRE to aim, let go and a heavy shell lobs over
 *   to the spot and bursts for everyone within FLEET.gunRadius meters. Then it loads for FLEET.gunReload seconds.
 * - With a rival right by it, a tap of FIRE bites instead (see bite.ts).
 * - JETS launches a flight of three little fighters, and the player flies them: they lead, and the others hold
 *   formation and fire with them. The flight has 1.5 hearts between it, half a heart a jet.
 * - HELI launches the mini helicopter: 2 hearts, and rockets off its left and right sides in turn, six and then a
 *   four second reload.
 * - Shot down, or flown home (hold SHIP), the player is back at the ship and chooses again.
 *
 * While its aircraft are out the ship lies at anchor where it was (Player.shipX, shipZ, shipH), and it can still be
 * hit there: its hearts are kept in Player.shipHp. If it sinks, its aircraft go with it. Shooting down an aircraft
 * isn't a knockout; sinking the ship is.
 *
 * On a map with a tide (see tide.ts) a ship can sail up the channels while the sea stands high. From the horn on, the
 * ebb carries it out as fast as it must to be back in deep water before they shut, at anchor or not.
 *
 * `Player.craft` says which one the player is at the controls of (0 the ship), and `Player.def` follows it, so the rest
 * of the sim flies the aircraft as it flies any plane or helicopter.
 */
import { ANIMALS, CRAFT, type AnimalDef } from "./animals";
import { BITE, closeJaws, fireBites, stepJaws, watchJaws } from "./bite";
import { channelMarks } from "./channels";
import { sheltered } from "./lift";
import { HULL_ROOM, lowRoom, seaRoom, untilShut } from "./searoom";
import { WATER_Y, WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
import { TIDE, nextTurn } from "./tide";
import {
  type ControlFlag,
  type Firecracker,
  type Input,
  type Match,
  type Player,
  type Skill,
  type Team,
  NO_INPUT,
  STEP,
  bumpCombo,
  dropFlag,
  pop,
  protectedFrom, stingHearts,
  tune,
  waterDepthFactor,
} from "./sim";

export const JETS = 1;
export const HELI = 2;

/** The carrier's knobs, the way `tune` holds everyone else's. Meters and seconds. */
export const FLEET = {
  /** How it gathers speed, slows, and backs up (share of its speed), and how much of its turn it has standing still. */
  accel: 5,
  brake: 6,
  reverse: 0.45,
  pivot: 0.45,
  /** How fast its way through the water follows its bow: low, so it slides a little wide through a turn. */
  grip: 2.6,
  /** A hit or a blast hardly moves it: this share of the shove anyone else gets. */
  shove: 0.12,
  /** Its hull, for hits: half its length along the keel, half its width, and how high its sides and tower stand. */
  hullHalf: 4.2,
  hullBeam: 1.7,
  hullTop: 3.6,
  /** Two ships keep this far apart, middle to middle. */
  berthGap: 10,
  /**
   * The ebb (see ride): how fast it carries a ship out from the far end of a channel, how much sooner the ones nearer
   * the mouth go than they'd have to (so they aren't all there at once), and how long before the channels shut the last
   * is out (m/s, share, s).
   */
  ebb: 9,
  ebbSpread: 0.5,
  ebbSpare: 1.5,
  /**
   * The deck gun: the nearest and farthest it lobs a shell, how wide it bursts, and what that does: gunCoreDamage
   * hearts within gunCore meters and gunDamage out to the edge. How long it takes to load the next, and how fast the
   * gun swings round (radians a second) and runs its aim in and out (meters a second).
   */
  gunMin: 9,
  gunMax: 60,
  gunRadius: 7,
  gunCore: 3,
  gunCoreDamage: 2,
  gunDamage: 1,
  gunReload: 5,
  gunSwing: 4,
  gunSlew: 70,
  /** A blast reaches this high over where it lands, so it catches flyers coming in low. */
  gunTall: 4.5,
  /** Seconds a shell is in the air: this many, and this many more for every meter it goes. */
  shellTime: 1.05,
  shellPerMeter: 0.014,
  /** Where the gun stands on the deck: this far ahead of the middle, to its right, and this high over the water. */
  gunAhead: 2.9,
  gunSide: 1,
  gunUp: 2.5,
  /** Seconds of the launch run, from the touch of the button to flying free. Nothing can hit an aircraft in it. */
  launchTime: 1.15,
  /** Seconds before the deck is ready to launch again after an aircraft is lost or lands. */
  launchGap: 1.2,
  /**
   * The launch: how high over the water it starts and how high the aircraft come out; where the lead jet stands on the
   * deck, along it and to its left, with the other two behind it; and the helicopter's pad.
   */
  deckUp: 1.5,
  launchAlt: 4.5,
  jetSpot: [-0.55, 0],
  heliSpot: [-3.4, 1.16],
  /** Hold SHIP this long to fly home. */
  recallTime: 0.55,
  /** The flight: rounds a second with one, two and three jets left, and where the wingmen fly (back, and to the side). */
  jetRate: [7, 11, 15],
  wingBack: 1.7,
  wingSide: 1.75,
  /** The mini helicopter: rockets a load, seconds between them, and seconds to load again. */
  rockets: 6,
  rocketGap: 0.34,
  rocketReload: 4,
} as const;

/** The spread between the gun's nearest and farthest, as `Player.aimPitch` holds it while the ship aims (0 to 1). */
const SPREAD = FLEET.gunMax - FLEET.gunMin;

/** The ships in this match that are afloat, read once at the start of each step (see muster). */
let fleet: Player[] = [];

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The start of a step: which players have a ship on the water. */
export function muster(m: Match): void {
  fleet = m.players.filter((p) => p.out <= 0 && (!!p.def.ship || p.craft > 0));
  watchJaws(fleet);
}

/** The def a carrier has with `craft` at the controls: its own aboard ship, its aircraft's when they're out. */
export function craftDef(craft: number): AnimalDef {
  return CRAFT[craft] ?? ANIMALS.shark;
}

/** Whether the player has a ship at all, aboard it or out flying from it. */
export function isCarrier(p: Player): boolean {
  return !!p.def.ship || p.craft > 0;
}

/** Jets left in a flight: half a heart is a jet. */
export function jetsLeft(p: Player): number {
  return p.craft === JETS ? clamp(Math.ceil(p.hp * 2 - 1e-6), 1, 3) : 0;
}

/** Where a player's ship is and which way it points, aboard or not. */
export function shipAt(p: Player): { x: number; z: number; h: number } {
  return p.craft > 0 ? { x: p.shipX, z: p.shipZ, h: p.shipH } : { x: p.x, z: p.z, h: p.heading };
}

/** A ship's hearts, aboard or not. */
export function shipHearts(p: Player): { hp: number; max: number } {
  return p.craft > 0 ? { hp: p.shipHp, max: p.shipMax } : { hp: p.hp, max: p.maxHp };
}

// ---- Getting on the water --------------------------------------------------------------------------------------------

/** Clear of every other ship by a ship's length. */
function clearOfShips(m: Match, p: Player, x: number, z: number, gap: number): boolean {
  for (const o of m.players) {
    if (o === p || o.out > 0 || !isCarrier(o)) continue;
    const s = shipAt(o);
    if ((s.x - x) ** 2 + (s.z - z) ** 2 < gap * gap) return false;
  }
  return true;
}

/** Put a ship on the open sea nearest to (x, z), with its bow along the shore and toward the other side. */
export function floatShip(m: Match, p: Player, x: number, z: number): void {
  const sea = seaRoom(m.field);
  const at = sea.berth(x, z, (bx, bz) => clearOfShips(m, p, bx, bz, FLEET.berthGap + 4));
  if (at) {
    p.x = at[0];
    p.z = at[1];
    const toFoe = m.mode === "horde" ? Math.atan2(-p.x, -p.z) : p.team === 0 ? Math.PI : 0;
    let best = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const run = Math.min(sea.room(p.x + Math.sin(a) * 7, p.z + Math.cos(a) * 7), sea.room(p.x + Math.sin(a) * 14, p.z + Math.cos(a) * 14));
      const score = Math.min(run, 9) + 2.5 * Math.cos(wrap(a - toFoe));
      if (score > best) {
        best = score;
        p.heading = wrap(a);
      }
    }
  }
  p.y = m.field.level;
  p.vy = 0;
  p.sx = p.sz = 0;
  p.kx = p.kz = 0;
  p.speed = 0;
  p.onSurface = true;
  p.medium = "water";
}

/**
 * Where a team's carrier comes on: off one flank of its own half, close enough up the coast to have the middle of the
 * island in range, rather than away behind its base. `side` is 1 or -1; the other team's is straight across.
 */
export function homeWaters(m: Match, team: Team, side: number): [number, number] {
  const own = m.bases.find((b) => b.team === team && b.main) ?? m.bases[team];
  const flip = team === 0 ? 1 : -1;
  if (m.mode === "horde") return [side * flip * WORLD_HALF_X * 0.5, WORLD_HALF_Z * 0.25 * flip];
  return [side * flip * WORLD_HALF_X * 0.92, own.z * 0.5];
}

/** A sunk ship's crew comes back on a new one, off whichever flank of home is nearer to where it went down. */
export function floatHome(m: Match, p: Player, sunkX: number, sunkZ: number): void {
  let to: [number, number] = homeWaters(m, p.team, 1);
  const other = homeWaters(m, p.team, -1);
  const foes = (x: number, z: number) => m.players.some((o) => o.team !== p.team && o.out <= 0 && (o.x - x) ** 2 + (o.z - z) ** 2 < 22 * 22);
  const d = (s: [number, number]) => Math.hypot(s[0] - sunkX, s[1] - sunkZ) + (foes(s[0], s[1]) ? 500 : 0);
  if (d(other) < d(to)) to = other;
  floatShip(m, p, to[0], to[1]);
}

// ---- Sailing ---------------------------------------------------------------------------------------------------------

/**
 * One step of a ship under way: the stick points it and sets its speed, it comes round slowly and slides a little wide,
 * and the shore stops it. While FIRE is held the stick is the deck gun's instead and the ship coasts to a stop. `act`
 * is false for a guest's own guess at its movement, which launches and fires nothing.
 */
export function sailShip(m: Match, p: Player, input: Input, act: boolean, stunned: boolean): void {
  const sea = seaRoom(m.field);
  // Ashore (it was just picked, or the match it came from had it elsewhere): straight to the water.
  if (sea.sailable && sea.room(p.x, p.z) < 0.5) floatShip(m, p, p.x, p.z);
  p.diving = p.leaping = false;
  p.reversing = false;
  // It can't have a flag aboard (a match picked up from a save may put it back on its ship with its aircraft's).
  if (act && p.carrying >= 0) dropFlag(m, p);

  // FIRE is the jaws' or the gun's; and while the jaws are open, so is the ship.
  const jaws = stepJaws(m, p, input, act, stunned);
  const biting = jaws === "gape" || jaws === "surge";
  const aiming = !stunned && !jaws && !!input.fire;
  if (!jaws) stepDeckGun(m, p, input, aiming, act, stunned);
  if (!biting) steer(m, p, input, stunned || aiming);

  const kDecay = Math.exp(-3.2 * STEP);
  p.kx *= kDecay;
  p.kz *= kDecay;
  let nx = p.x + (p.sx + p.kx * FLEET.shove) * STEP;
  let nz = p.z + (p.sz + p.kz * FLEET.shove) * STEP;

  [nx, nz] = apart(p, nx, nz);
  // (While its jaws are open it goes where they take it. Even biting all the way, it's out before the channels shut.)
  if (!biting) [nx, nz] = ride(m, p.x, p.z, nx, nz);
  if (sea.sailable) {
    const room = sea.room(nx, nz);
    if (room < HULL_ROOM) {
      // Up against the shallows: held off the shore and slid along it.
      const [ox, oz] = sea.offShore(nx, nz);
      const off = Math.min(HULL_ROOM - room, 0.35);
      nx += ox * off;
      nz += oz * off;
      const into = -(p.sx * ox + p.sz * oz);
      if (into > 0) p.speed *= 1 - Math.min(0.06, into * 0.012);
      // Nowhere to go but ashore: it stays where it was.
      if (sea.room(nx, nz) < Math.min(HULL_ROOM * 0.5, sea.room(p.x, p.z))) {
        nx = p.x + ox * 0.05;
        nz = p.z + oz * 0.05;
        p.speed *= 0.8;
      }
    }
  }
  p.x = clamp(nx, -WORLD_HALF_X, WORLD_HALF_X);
  p.z = clamp(nz, -WORLD_HALF_Z, WORLD_HALF_Z);
  p.y = m.field.level;
  p.vy = 0;
  p.onSurface = true;
  p.medium = "water";
  if (jaws === "surge") closeJaws(m, p, act);

  const jets = !stunned && input.jump && !p.jumpWasHeld;
  p.jumpWasHeld = !stunned && input.jump;
  if (!act || stunned || biting || p.specialCd > 0) return;
  if (jets) launch(m, p, JETS);
  else if (input.special) launch(m, p, HELI);
}

/** The wheel: which way the stick points a ship and how fast it goes, and its way through the water after that. `adrift`: nobody's at it. */
function steer(m: Match, p: Player, input: Input, adrift: boolean): void {
  const mag = adrift ? 0 : Math.min(1, Math.hypot(input.dirX, input.dirZ));
  const back = !adrift && !!input.back;
  p.reversing = back;
  const boost = (p.turboT > 0 ? tune.turboBoost : 1) * (p.starT > 0 ? tune.starBoost : 1) * (p.crownBuffT > 0 ? tune.crownSpeedBoost : 1);
  const top = p.def.waterSpeed * waterDepthFactor(Math.max(0, m.field.level - m.field.heightAt(p.x, p.z))) * boost;
  const way = Math.min(1, Math.abs(p.speed) / Math.max(1, top));
  let push = 0;
  if (mag > 0.05) {
    const want = wrap(Math.atan2(input.dirX, input.dirZ) + (back ? Math.PI : 0));
    const off = wrap(want - p.heading);
    const turn = p.def.turnRate * (FLEET.pivot + (1 - FLEET.pivot) * way) * (0.5 + 0.5 * mag) * STEP;
    p.heading = wrap(p.heading + clamp(off, -turn, turn));
    // Told to come about, it eases off and swings round rather than plowing on the wrong way.
    push = mag * Math.max(0.2, Math.cos(off));
  }
  const target = back ? -top * FLEET.reverse * (mag > 0.05 ? push : 1) : top * push;
  const rate = Math.abs(target) > Math.abs(p.speed) ? FLEET.accel : FLEET.brake;
  p.speed += clamp(target - p.speed, -rate * STEP, rate * STEP);
  if (Math.abs(p.speed) < 0.05 && target === 0) p.speed = 0;
  const grip = 1 - Math.exp(-FLEET.grip * STEP);
  p.sx += (Math.sin(p.heading) * p.speed - p.sx) * grip;
  p.sz += (Math.cos(p.heading) * p.speed - p.sz) * grip;
}

/** A ship at (nx, nz), eased off any other it's too close to. */
function apart(p: Player, nx: number, nz: number): [number, number] {
  for (const o of fleet) {
    if (o === p || o.out > 0) continue;
    const s = shipAt(o);
    const dx = nx - s.x;
    const dz = nz - s.z;
    const d = Math.hypot(dx, dz);
    if (d >= FLEET.berthGap) continue;
    const out = Math.min(FLEET.berthGap - d, 5 * STEP);
    nx += (d > 1e-3 ? dx / d : 1) * out;
    nz += (d > 1e-3 ? dz / d : 0) * out;
  }
  return [nx, nz];
}

/**
 * Riding the ebb: a ship at (x, z) up a channel that's about to shut, on its way to (nx, nz) this step, gets out to sea
 * at least as fast as it has to. Its own way out counts; any way it makes back in doesn't. Those far up go as the horn
 * sounds, those near the mouth a little later. Nothing else moves with it.
 */
function ride(m: Match, x: number, z: number, nx: number, nz: number): [number, number] {
  const tide = m.field.tide;
  if (!tide) return [nx, nz];
  const turn = nextTurn(m.time);
  const shut = untilShut(tide, m.time);
  if (shut > 0 && (turn.to !== "low" || turn.in > TIDE.warn)) return [nx, nz];
  const way = seaRoom(m.field).wayOut(x, z);
  if (!way) return [nx, nz];
  const left = Math.max(0.3, shut - FLEET.ebbSpare);
  // Everyone out by then at FLEET.ebb, the nearest first: the last to go are out only just in time. (The channels shut
  // about six tenths of the way into the ebb.)
  const farthest = (TIDE.warn + 0.6 * TIDE.move) * FLEET.ebb;
  const start = way.left / FLEET.ebb + (FLEET.ebbSpread * Math.max(0, farthest - way.left)) / FLEET.ebb;
  if (left > start) return [nx, nz];
  const pace = Math.min(20, Math.max(FLEET.ebb, way.left / left));
  const d = Math.hypot(way.x - x, way.z - z) || 1;
  const ux = (way.x - x) / d;
  const uz = (way.z - z) / d;
  const own = (nx - x) * ux + (nz - z) * uz;
  const carry = pace * STEP - own;
  return carry > 0 ? [nx + ux * carry, nz + uz * carry] : [nx, nz];
}

/** A ship at anchor with its crew away flying: with a tide, it makes room for the others and rides the ebb out too. */
export function lieAtAnchor(m: Match, p: Player): void {
  if (!m.field.tide) return;
  const [ax, az] = apart(p, p.shipX, p.shipZ);
  const [nx, nz] = ride(m, p.shipX, p.shipZ, ax, az);
  if (nx === p.shipX && nz === p.shipZ) return;
  const sea = seaRoom(m.field);
  const room = sea.room(nx, nz);
  const [ox, oz] = room < HULL_ROOM ? sea.offShore(nx, nz) : [0, 0];
  const off = Math.min(HULL_ROOM - room, 0.35);
  p.shipX = clamp(nx + ox * off, -WORLD_HALF_X, WORLD_HALF_X);
  p.shipZ = clamp(nz + oz * off, -WORLD_HALF_Z, WORLD_HALF_Z);
}

/** Swimmers and anyone wading go round a ship's hull, not through it. */
export function clearHulls(p: Player, nx: number, nz: number): [number, number] {
  if (fleet.length === 0 || p.y > FLEET.hullTop) return [nx, nz];
  for (const o of fleet) {
    if (o === p || o.out > 0) continue;
    const s = shipAt(o);
    const [cx, cz, d] = keelPoint(s, nx, nz);
    const gap = FLEET.hullBeam + 0.6;
    if (d >= gap) continue;
    const out = Math.min(gap - d, 0.3);
    if (d > 1e-3) {
      nx += ((nx - cx) / d) * out;
      nz += ((nz - cz) / d) * out;
    } else {
      nx += Math.cos(s.h) * out;
      nz -= Math.sin(s.h) * out;
    }
  }
  return [nx, nz];
}

/** The point on a ship's keel nearest to (x, z), and how far off it that is. */
function keelPoint(s: { x: number; z: number; h: number }, x: number, z: number): [number, number, number] {
  const fx = Math.sin(s.h);
  const fz = Math.cos(s.h);
  const along = clamp((x - s.x) * fx + (z - s.z) * fz, -FLEET.hullHalf, FLEET.hullHalf);
  const cx = s.x + fx * along;
  const cz = s.z + fz * along;
  return [cx, cz, Math.hypot(x - cx, z - cz)];
}

/** The spot along the keel of `p`'s ship nearest to (x, z). */
export function keelSpot(p: Player, x: number, z: number): { x: number; z: number } {
  const [cx, cz] = keelPoint(shipAt(p), x, z);
  return { x: cx, z: cz };
}

/** How far (x, z) is off `p`'s ship's side: 0 against it. */
export function keelGap(p: Player, x: number, z: number): number {
  return Math.max(0, keelPoint(shipAt(p), x, z)[2] - FLEET.hullBeam);
}

// ---- The deck gun ----------------------------------------------------------------------------------------------------

/** The range (m) `Player.aimPitch` stands for while a ship aims. */
export function gunRange(frac: number): number {
  return FLEET.gunMin + SPREAD * clamp(frac, 0, 1);
}

/** Where a ship's gun is aimed now: the spot its shell will come down on. */
export function gunSpot(m: Match, p: Player): { x: number; y: number; z: number } {
  const a = p.heading + p.closeYaw;
  const r = gunRange(p.aimPitch);
  const x = clamp(p.x + Math.sin(a) * r, -WORLD_HALF_X, WORLD_HALF_X);
  const z = clamp(p.z + Math.cos(a) * r, -WORLD_HALF_Z, WORLD_HALF_Z);
  return { x, y: m.field.surfaceAt(x, z), z };
}

/** The world bearing and range (0 to 1) that aim a ship's gun at (x, z). */
export function gunLay(p: Player, x: number, z: number): [number, number] {
  return [Math.atan2(x - p.x, z - p.z), clamp((Math.hypot(x - p.x, z - p.z) - FLEET.gunMin) / SPREAD, 0, 1)];
}

/** How long a shell takes to go `range` meters. */
export function shellTime(range: number): number {
  return FLEET.shellTime + FLEET.shellPerMeter * range;
}

/**
 * Where the gun looks as FIRE goes down: at the rival in range a shell would do best on (near the middle of others,
 * running a flag, or a ship), where they'll be when it lands. With nobody in range, out ahead. `finish`: sooner at one
 * a shell would knock out.
 */
export function gunStart(m: Match, p: Player, finish = false): { x: number; z: number; id: number } {
  let best: { x: number; z: number; id: number } | null = null;
  let bestScore = -Infinity;
  const reach = FLEET.gunMax + 3;
  for (const o of m.players) {
    if (o.team === p.team || o.out > 0) continue;
    const hull = isCarrier(o) ? shipAt(o) : null;
    if (!hull && (sheltered(o) || o.y - m.field.surfaceAt(o.x, o.z) > FLEET.gunTall - 1)) continue;
    const at = hull ?? o;
    const d = Math.hypot(at.x - p.x, at.z - p.z);
    if (d > reach || d < FLEET.gunMin - 3) continue;
    const t = shellTime(d) * 0.7;
    const x = hull && o.craft > 0 ? at.x : at.x + o.sx * t;
    const z = hull && o.craft > 0 ? at.z : at.z + o.sz * t;
    let near = 0;
    for (const q of m.players) if (q !== o && q.team === o.team && q.out <= 0 && (q.x - x) ** 2 + (q.z - z) ** 2 < 36) near++;
    const score = Math.min(3, near) * 0.5 + (o.carrying >= 0 ? 1 : 0) + (hull ? 0.8 : 0) + (finish && o.hp <= FLEET.gunDamage ? 1 : 0) - d / FLEET.gunMax;
    if (score > bestScore) {
      bestScore = score;
      best = { x, z, id: o.id };
    }
  }
  return best ?? { x: p.x + Math.sin(p.heading) * 28, z: p.z + Math.cos(p.heading) * 28, id: -1 };
}

/**
 * The deck gun, each step. Held, it swings and runs its aim to where the input points: the direction pushed is the
 * bearing and `aimPitch` the range (0 nearest to 1 farthest). Let go, it fires if it's loaded.
 */
function stepDeckGun(m: Match, p: Player, input: Input, aiming: boolean, act: boolean, stunned: boolean): void {
  if (stunned) return;
  const tap = !input.fire && input.throwPressed && p.scopeT <= 0;
  if (aiming || tap) {
    const pushed = Math.hypot(input.dirX, input.dirZ) > 0.01 && input.aimPitch !== undefined;
    if (p.scopeT <= 0) {
      const [yaw, far] = pushed ? [Math.atan2(input.dirX, input.dirZ), input.aimPitch!] : aimAt(p, gunStart(m, p));
      p.closeYaw = wrap(yaw - p.heading);
      p.aimPitch = clamp(far, 0, 1);
    } else if (pushed) {
      const off = wrap(Math.atan2(input.dirX, input.dirZ) - p.heading - p.closeYaw);
      p.closeYaw = wrap(p.closeYaw + clamp(off, -FLEET.gunSwing * STEP, FLEET.gunSwing * STEP));
      const slew = (FLEET.gunSlew / SPREAD) * STEP;
      p.aimPitch = clamp(p.aimPitch + clamp(input.aimPitch! - p.aimPitch, -slew, slew), 0, 1);
    }
    p.scopeT += STEP;
    if (!tap) return;
  }
  if (p.scopeT <= 0) return;
  p.scopeT = 0;
  if (act && p.throwCd <= 0) fireShell(m, p);
}

const aimAt = (p: Player, at: { x: number; z: number }): [number, number] => gunLay(p, at.x, at.z);

/**
 * A shell's way from `p`'s gun to `to`: where it leaves the muzzle, how fast, and the `t` seconds till it comes down
 * there (it falls as every bomb does: see stepFires).
 */
export function shellPath(p: { x: number; y: number; z: number; heading: number }, to: { x: number; y: number; z: number }): { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number } {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const x = p.x + fx * FLEET.gunAhead - fz * FLEET.gunSide;
  const z = p.z + fz * FLEET.gunAhead + fx * FLEET.gunSide;
  const y = p.y + FLEET.gunUp;
  const t = shellTime(Math.hypot(to.x - x, to.z - z));
  return { x, y, z, vx: (to.x - x) / t, vy: (to.y - y) / t + (tune.gravity * (t + STEP)) / 2, vz: (to.z - z) / t, t };
}

/** BOOM: a shell up and over to where the gun is aimed. */
function fireShell(m: Match, p: Player): void {
  p.throwCd = FLEET.gunReload * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  const to = gunSpot(m, p);
  const { x, y, z, vx, vy, vz, t } = shellPath(p, to);
  const shell: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    skidding: false,
    life: t + 1.5,
    bomb: true,
    style: "mortar",
  };
  m.fires.push(shell);
  // The kick of it: the ship is shoved back a touch.
  const l = Math.hypot(to.x - x, to.z - z) || 1;
  p.kx -= ((to.x - x) / l) * 9;
  p.kz -= ((to.z - z) / l) * 9;
  m.events.push({ kind: "mortar", x, y, z, player: p.id });
}

// ---- Launching and coming home ---------------------------------------------------------------------------------------

/** Off the deck: the player's at the controls of the aircraft now, and the ship drops anchor where it is. */
export function launch(m: Match, p: Player, craft: number): void {
  const def = CRAFT[craft];
  if (!def || !p.def.ship || p.out > 0) return;
  p.shipX = p.x;
  p.shipZ = p.z;
  p.shipH = p.heading;
  p.shipHp = p.hp;
  p.shipMax = p.maxHp;
  p.craft = craft;
  p.def = def;
  p.hp = p.maxHp = def.hearts!;
  p.launchT = FLEET.launchTime;
  p.recallT = 0;
  clearControls(p);
  p.rocketShots = craft === HELI ? FLEET.rockets : 0;
  p.alt = FLEET.launchAlt;
  p.boostFuel = tune.boostTime;
  p.boostDry = false;
  p.rollCd = p.loopCd = 0;
  // (A CPU stays out about this long.)
  p.helmT = p.cpu ? 16 + m.rng() * 14 : 0;
  p.jumpWasHeld = true;
  runDeck(m, p);
  m.events.push({ kind: "craft", x: p.x, y: p.y, z: p.z, player: p.id, by: -1, craft, how: "launch" });
}

/** What belongs to whichever the player was at the controls of, put away on the way to the other. */
function clearControls(p: Player): void {
  p.speed = 0;
  p.vy = 0;
  p.sx = p.sz = 0;
  p.kx = p.kz = 0;
  p.stun = p.netT = 0;
  p.scopeT = p.closeYaw = p.aimPitch = 0;
  p.heat = p.overheat = p.gunCd = p.bombCd = p.bashT = 0;
  p.firing = false;
  p.stings = p.stingT = 0;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
  p.rollT = p.loopT = p.swoopT = p.flareT = 0;
  p.boostOn = false;
  p.offT = p.chaseT = p.engageT = 0;
  p.offId = p.engageId = -1;
  p.foe = -1;
  p.dodgeT = p.unstickT = p.stuckT = 0;
  p.thinkCd = 0;
}

/** Along the deck and off the bow (the jets), or straight up off the pad (the helicopter). */
function runDeck(m: Match, p: Player): void {
  const u = 1 - p.launchT / FLEET.launchTime;
  const fx = Math.sin(p.shipH);
  const fz = Math.cos(p.shipH);
  let along: number;
  let up: number;
  const left = p.craft === HELI ? FLEET.heliSpot[1] : FLEET.jetSpot[1];
  if (p.craft === HELI) {
    along = FLEET.heliSpot[0] + u * u * 1.2;
    up = FLEET.deckUp + (FLEET.launchAlt - FLEET.deckUp) * u * u * (3 - 2 * u) * 0.9;
    p.speed = 0;
  } else {
    // Faster all the way down, up to flying speed at the end, and up over the bow.
    along = FLEET.jetSpot[0] + 0.5 * p.def.airSpeed * FLEET.launchTime * u * u;
    up = FLEET.deckUp + Math.max(0, u - 0.62) * 3.2;
    p.speed = p.def.airSpeed * u;
  }
  p.x = clamp(p.shipX + fx * along + fz * left, -WORLD_HALF_X, WORLD_HALF_X);
  p.z = clamp(p.shipZ + fz * along - fx * left, -WORLD_HALF_Z, WORLD_HALF_Z);
  p.y = m.field.level + up;
  p.sx = fx * p.speed;
  p.sz = fz * p.speed;
  p.heading = p.shipH;
  p.vy = 0;
  p.onSurface = false;
  p.medium = "air";
}

/** A step of the launch run, if there's one under way: the aircraft fly themselves till they're clear of the bow. */
export function stepLaunch(m: Match, p: Player): boolean {
  if (p.craft <= 0 || p.launchT <= 0) return false;
  p.launchT = Math.max(0, p.launchT - STEP);
  runDeck(m, p);
  p.jumpWasHeld = true;
  return true;
}

/** SHIP held: after a moment the aircraft turn for home and the player's back aboard. Not with a flag in tow. */
export function stepRecall(m: Match, p: Player, held: boolean): void {
  if (!held || p.carrying >= 0) {
    p.recallT = 0;
    return;
  }
  p.recallT += STEP;
  if (p.recallT >= FLEET.recallTime) board(m, p, "home");
}

/** Back at the wheel of the ship, wherever the aircraft were: they've landed, been lost, or gone down with it. */
export function board(m: Match, p: Player, how: "home" | "lost", by = -1): void {
  if (p.craft <= 0) return;
  const craft = p.craft;
  m.events.push({ kind: "craft", x: p.x, y: p.y, z: p.z, player: p.id, by, craft, how });
  stowCraft(p);
  p.y = m.field.level;
  p.specialCd = FLEET.launchGap;
}

/** The same with nothing said and nothing to wait for: the player's ship as it lies. */
export function stowCraft(p: Player): void {
  if (p.craft <= 0) return;
  p.craft = 0;
  p.def = ANIMALS.shark;
  p.maxHp = p.shipMax;
  p.hp = clamp(Math.ceil(p.shipHp * 2 - 1e-6) / 2, 0.5, p.maxHp);
  p.launchT = p.recallT = p.helmT = 0;
  clearControls(p);
  p.rocketShots = 0;
  p.x = p.shipX;
  p.z = p.shipZ;
  p.y = WATER_Y;
  p.heading = p.shipH;
  p.onSurface = true;
  p.medium = "water";
  p.jumpWasHeld = true;
}

/** `p` as it would be with its aircraft put away, for a saved match: they aren't kept, so it comes back aboard ship. */
export function atMoorings(p: Player): Player {
  if (p.craft <= 0) return p;
  const q = { ...p };
  stowCraft(q);
  return q;
}

/** An aircraft shot down (see pop): the flag it had drops where it was, whoever got it scores, and it's back to the ship. */
export function craftDown(m: Match, p: Player, owner: Player | undefined): void {
  if (owner && owner.team !== p.team) {
    owner.score += 4;
    bumpCombo(owner);
  }
  dropFlag(m, p);
  board(m, p, "lost", owner ? owner.id : -1);
}

/** A ship at anchor mends as its crew would aboard it (its aircraft don't, out there on their own). */
export function mendShip(m: Match, p: Player): void {
  if (p.shipHp >= p.shipMax) return;
  p.healCd -= STEP;
  if (p.healCd > 0) return;
  p.shipHp = Math.min(p.shipMax, p.shipHp + 1);
  p.healCd = m.mode === "horde" && p.team === 0 ? tune.healTime * tune.hordeHealSlow : tune.healTime;
}

// ---- Hits on the hull ------------------------------------------------------------------------------------------------

/**
 * Something of `team`'s at (x, y, z) that reaches `r` meters: whether it hits a rival's hull, and if so what it does,
 * `dmg` hearts. The rest of the sim hits a player by their middle, which for a ten meter ship is one spot amidships;
 * this is the rest of its length, and all of a ship at anchor. `sting` is one confetti round (tune.confettiStings of
 * them make a heart), `blast` something that also hits players around it, which has had the ship's middle already.
 */
export function hitHull(m: Match, x: number, y: number, z: number, r: number, team: Team | -1, dmg: number, by: number, kind: "shot" | "sting" | "blast" = "shot"): boolean {
  let hit = false;
  for (const p of fleet) {
    if (p.team === team || p.out > 0 || !isCarrier(p)) continue;
    const s = shipAt(p);
    const [cx, cz, d] = keelPoint(s, x, z);
    if (d > r + FLEET.hullBeam || y < m.field.level - 2 || y > m.field.level + FLEET.hullTop + (kind === "blast" ? r * 0.4 : 0)) continue;
    if (p.craft > 0) {
      hurtAnchored(m, p, by, kind === "sting" ? stingHearts(m, by) / tune.confettiStings : dmg, x, y, z);
      hit = true;
      continue;
    }
    if (kind === "blast" && (x - p.x) ** 2 + (z - p.z) ** 2 < r * r) continue;
    hit = true;
    if (protectedFrom(p)) {
      m.events.push({ kind: "block", x, y, z, player: p.id });
    } else if (kind === "sting") {
      p.stings++;
      p.stingT = 2;
      m.events.push({ kind: "sting", x, y, z, player: p.id, by });
      if (p.stings >= tune.confettiStings) {
        p.stings = 0;
        pop(m, p, by, cx - x, cz - z, 1, stingHearts(m, by));
      }
    } else pop(m, p, by, cx - x || 1, cz - z, 1, dmg);
  }
  return hit;
}

/** A ship at anchor with its crew away takes a hit. Its last heart gone, it sinks, and that knocks its captain out. */
function hurtAnchored(m: Match, p: Player, by: number, dmg: number, x: number, y: number, z: number): void {
  const owner = by >= 0 ? m.players[by] : undefined;
  if (owner) {
    if (m.mode === "horde" && owner.team === 0) dmg *= tune.hordeDamageMult;
    if (owner.buffT > 0) dmg *= tune.roarBuffMult;
  }
  const before = Math.ceil(p.shipHp * 2 - 1e-6);
  p.shipHp = Math.max(0, p.shipHp - dmg);
  p.healCd = m.mode === "horde" && p.team === 0 ? tune.healTime * tune.hordeHealSlow : tune.healTime;
  const s = shipAt(p);
  if (p.shipHp > 1e-6) {
    if (owner && owner.team !== p.team) {
      p.damageLog.push({ by: owner.id, at: m.time });
      if (p.damageLog.length > 10) p.damageLog.shift();
      if (dmg >= 0.5) {
        owner.score += 2;
        bumpCombo(owner);
      }
    }
    // Told once every half heart, so a stream of confetti isn't a stream of alarms.
    if (Math.ceil(p.shipHp * 2 - 1e-6) < before) m.events.push({ kind: "hull", x, y: Math.max(y, 0.6), z, player: p.id, by, hp: Math.ceil(p.shipHp * 2 - 1e-6) / 2 });
    return;
  }
  dropFlag(m, p);
  board(m, p, "lost", by);
  p.shieldT = p.starT = 0;
  p.hp = 0.5;
  pop(m, p, by, s.x - x || 1, s.z - z, 2, 1);
}

// ---- A CPU captain ---------------------------------------------------------------------------------------------------

/**
 * How a CPU sails a carrier. It takes up a station at sea with the fight in range of its gun (off the rivals' base, its
 * own, or wherever they are), lobs shells at whoever bunches up, and after a while on deck launches its jets or its
 * helicopter and flies them the way it would any plane. A ship being shot up at anchor calls them home.
 */
export function cpuShip(m: Match, p: Player, sk: Skill): Input {
  const sea = seaRoom(m.field);
  p.foe = -1;
  p.helmT -= STEP;
  // FIRE went down on a bite: let go of it, and leave the ship to its jaws.
  if (p.gunCd > 0 || p.bashT > BITE.tail) return NO_INPUT;
  // The horn's gone for high tide, the channels have just let it in, or they're about to shut the way it came by: a new
  // station, off a channel's mouth, up it, or out at sea.
  const due = floodDue(m);
  if (due ? !floodDue(m, STEP) : m.field.tide && (staysIn(m) ? !staysIn(m, STEP) : untilShut(m.field.tide, m.time) > 0 && !lowRoom(m.field).open(p.runX, p.runZ))) p.helmT = 0;
  // Half shot up in a channel, it pulls back to where the rivals are thinnest till it has mended.
  const hurt = !!m.field.tide && staysIn(m) && p.hp <= p.maxHp * 0.5;
  if (hurt && p.helmT > MEND) p.helmT = 0;
  if (p.helmT <= 0 && hurt) {
    p.helmT = MEND;
    [p.runX, p.runZ] = quietWater(m, p);
  } else if (p.helmT <= 0) {
    p.helmT = 9 + m.rng() * 7;
    // (Up a channel with rivals in range, it stays where it is.)
    if (!(m.field.tide && staysIn(m) && p.runOn && !lowRoom(m.field).open(p.runX, p.runZ) && Math.hypot(p.runX - p.x, p.runZ - p.z) < 12)) [p.runX, p.runZ] = pickStation(m, p);
  }
  p.thinkCd -= STEP;
  if (p.thinkCd <= 0) {
    p.thinkCd = sk.react * (0.8 + m.rng() * 0.4) + 0.2;
    // Somebody in reach of the jaws: it goes for them, if it's quick enough to see it.
    if (p.bombCd <= 0 && fireBites(m, p) && m.rng() < sk.tactics * BITES) return { ...NO_INPUT, fire: true, bite: true };
    const leg = sea.course(p.x, p.z, p.runX, p.runZ);
    if (leg) {
      p.goalX = leg.x;
      p.goalZ = leg.z;
    }
    const t = gunStart(m, p, !!m.field.tide);
    p.runOn = t.id >= 0;
    if (t.id >= 0) {
      // Its shells land about where it means them to: a few meters out for the clumsiest, more the farther off.
      const wide = (1.3 - sk.tactics) * 2.4 + Math.hypot(t.x - p.x, t.z - p.z) * 0.035;
      const a = m.rng() * Math.PI * 2;
      const r = Math.sqrt(m.rng()) * wide;
      p.run2X = t.x + Math.cos(a) * r;
      p.run2Z = t.z + Math.sin(a) * r;
    }
  }
  p.goalTag = p.runOn ? "shell" : "station";
  // Off to fly, once the gun has had its say (or there's nobody for it).
  // (With a tide, a ship on its way up a channel gets there first: it lies where it is while its crew's away.)
  const bound = !!m.field.tide && Math.hypot(p.runX - p.x, p.runZ - p.z) > 25;
  // (And up a channel with rivals in range it stays at the gun: that's what it came in for. Once they're alongside, too
  // near for the gun, it's up to its planes to see them off.)
  const inland = !!m.field.tide && !lowRoom(m.field).open(p.x, p.z);
  const keen = due ? 0 : (inland && boarded(m, p) ? 1.5 : bound ? 0.01 : inland && p.runOn ? 0.02 : p.throwCd > 0 || !p.runOn ? 0.12 : 0.03) * STEP;
  if (p.specialCd <= 0 && p.stun <= 0 && m.rng() < keen) {
    const jets = m.rng() < 0.65;
    return { ...NO_INPUT, jump: jets && !p.jumpWasHeld, special: !jets };
  }
  // (Under way up a channel it doesn't stop to lay the gun: the tide won't wait.)
  if (p.runOn && p.throwCd <= 0 && p.stun <= 0 && !(bound && staysIn(m))) {
    const [yaw, far] = gunLay(p, p.run2X, p.run2Z);
    const laid = Math.abs(wrap(yaw - p.heading - p.closeYaw)) < 0.03 && Math.abs(far - p.aimPitch) < 0.02;
    const hold = !laid || p.scopeT < 0.45 + (1 - sk.tactics) * 0.6;
    if (p.scopeT > 0 || m.rng() < sk.throwRate * Math.max(0.35, m.aggro)) {
      return { ...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), aimPitch: far, fire: hold || p.scopeT <= 0 };
    }
  }
  const dx = p.goalX - p.x;
  const dz = p.goalZ - p.z;
  const d = Math.hypot(dx, dz);
  const there = Math.hypot(p.runX - p.x, p.runZ - p.z) < 7;
  // On station it keeps way on, circling slowly, so it's never quite where the last shell came down.
  const throttle = there ? 0.35 : Math.min(1, d / 6) * Math.min(1, sk.pace);
  const useItem = p.item !== null && p.itemHeld > 3 + (p.id % 4) && (p.item === "turbo" ? !there : p.runOn || p.hp < p.maxHp);
  if (d < 0.5) return { ...NO_INPUT, dirX: Math.sin(p.heading + 0.6) * 0.35, dirZ: Math.cos(p.heading + 0.6) * 0.35, useItem };
  return { ...NO_INPUT, dirX: (dx / d) * throttle, dirZ: (dz / d) * throttle, useItem };
}

/**
 * Whether a CPU flying from its ship should go home: the ship's in trouble, the horn has gone for high tide and there's
 * a channel to sail up, or it's been out a good while with nothing on its hands; and it has no flag to bring in.
 */
export function cpuGoesHome(m: Match, p: Player): boolean {
  p.helmT = Math.max(0, p.helmT - STEP);
  if (p.carrying >= 0) return false;
  if (floodDue(m)) return true;
  return p.shipHp <= p.shipMax * 0.4 || (p.helmT <= 0 && p.foe < 0 && p.goalTag !== "steal" && p.goalTag !== "chase");
}

/** How often a captain with all its wits about it bites when it could, each time it looks. */
const BITES = 0.6;

/** Whether rivals are alongside, too near for the gun, and more than it can take: two of them, or one with the ship half shot up. */
function boarded(m: Match, p: Player): boolean {
  let n = 0;
  for (const o of m.players) if (o.team !== p.team && o.out <= 0 && !o.def.ship && Math.hypot(o.x - p.x, o.z - p.z) < FLEET.gunMin + 3) n++;
  return n >= (p.hp <= p.maxHp * 0.6 ? 1 : 2);
}

/** How long a captain keeps to the spot it pulled back to before looking again (s). */
const MEND = 5;

/** The water within a short sail with the fewest rivals round it, on this side of the map. */
function quietWater(m: Match, p: Player): [number, number] {
  let best: readonly [number, number] = [p.x, p.z];
  let least = Infinity;
  for (const s of seaRoom(m.field).spots(8)) {
    const sail = Math.hypot(s[0] - p.x, s[1] - p.z);
    if (sail > 130 || s[0] * p.x < 0) continue;
    let cost = sail * 0.12;
    for (const o of m.players) if (o.team !== p.team && o.out <= 0 && Math.abs(o.x - s[0]) < 30 && Math.abs(o.z - s[1]) < 30) cost += 4;
    if (cost < least) [least, best] = [cost, s];
  }
  return [best[0], best[1]];
}

/** Whether one of `team`'s ships lies within `r` meters of (x, z). */
export function shipNear(team: Team, x: number, z: number, r: number): boolean {
  return fleet.some((o) => o.team === team && o.out <= 0 && Math.hypot(shipAt(o).x - x, shipAt(o).z - z) < r);
}

/** Whether the channels stay open long enough to be worth sailing up: till about the horn. `ago` seconds back, if given. */
function staysIn(m: Match, ago = 0): boolean {
  return !m.field.tide || untilShut(m.field.tide, m.time - ago) > TIDE.warn + 13;
}

/** Whether the channels are about to open to ships (`ago` seconds back, if given): from the horn till they do. */
function floodDue(m: Match, ago = 0): boolean {
  if (!m.field.tide || m.mode !== "conquest") return false;
  const turn = nextTurn(m.time - ago);
  return turn.to === "high" && turn.in <= TIDE.warn && !staysIn(m, ago);
}

/** A spot at sea with the fight about in the middle of the gun's range, not too far off and with no rivals on top of it. */
function pickStation(m: Match, p: Player): [number, number] {
  // Off the nearer channel's mouth, on its own side of it, to go in as soon as the sea lets it.
  if (floodDue(m)) {
    const mid = channelMarks(m.field.sx, m.field.sz).lanes[p.x < 0 ? 0 : 1][0];
    const mouth = [mid[0], mid[1] + Math.sign(m.bases[p.team].z) * 25];
    const [x, z] = lowRoom(m.field).spots(4).reduce((b, s) => (Math.hypot(s[0] - mouth[0], s[1] - mouth[1]) < Math.hypot(b[0] - mouth[0], b[1] - mouth[1]) ? s : b));
    return [x, z];
  }
  const foes = m.players.filter((o) => o.team !== p.team && o.out <= 0);
  let ax = 0;
  let az = 0;
  const base = (team: Team) => m.bases.find((b) => b.team === team && b.main) ?? m.bases[0];
  const roll = m.rng();
  const flood = !!m.field.tide && staysIn(m);
  if (m.mode === "horde") {
    const own = base(0);
    [ax, az] = [own.x, own.z];
  } else if (flood && m.mode === "conquest" && m.controlFlags.length > 3) {
    // Up the channel it's by: the flank there, or the middle from the basin at its end, wherever the rivals are thicker.
    const [, middle, , west, east] = m.controlFlags;
    const flank = p.x < 0 ? west : east;
    const crowd = (cf: ControlFlag) => cf.capCount[1 - p.team] + (cf.owner === p.team && !cf.contested ? -4 : 0) + m.rng() * 4;
    [ax, az] = crowd(flank) > crowd(middle) ? [flank.x, flank.z] : [middle.x, middle.z];
  } else if (m.mode === "conquest" && m.controlFlags.length && roll < 0.75) {
    let best = Infinity;
    for (const cf of m.controlFlags) {
      const d = Math.hypot(cf.x - p.x, cf.z - p.z) + (cf.contested ? -60 : cf.owner === p.team ? 40 : 0) + m.rng() * 60;
      if (d < best) {
        best = d;
        [ax, az] = [cf.x, cf.z];
      }
    }
  } else if (m.mode !== "deathmatch" && m.mode !== "conquest" && roll < 0.65) {
    const b = base(p.role === "defend" || roll < 0.2 ? p.team : ((1 - p.team) as Team));
    [ax, az] = [b.x, b.z];
  } else if (foes.length) {
    // Among the rivals: one of them, drawn at random, so its shells go where they are thickest over time.
    const o = foes[Math.floor(m.rng() * foes.length)];
    [ax, az] = [o.x, o.z];
  }
  let best: readonly [number, number] = [p.x, p.z];
  let bestCost = Infinity;
  // (Up a channel, as far off as it still reaches: the banks are close.)
  const mid = flood ? FLEET.gunMax - 7 : FLEET.gunMin + SPREAD * 0.55;
  for (const s of (staysIn(m) ? seaRoom(m.field) : lowRoom(m.field)).spots(8)) {
    const d = Math.hypot(s[0] - ax, s[1] - az);
    let cost = Math.abs(d - mid) + Math.hypot(s[0] - p.x, s[1] - p.z) * 0.1;
    // Up a channel there's no lying clear of the swimmers: what counts is having the fight in range.
    // The other channel is a long sail round.
    if (flood) cost += (d > FLEET.gunMax - 5 ? 60 : 0) + (s[0] * p.x < 0 ? 100 : 0);
    if (cost >= bestCost) continue;
    for (const o of foes) if ((o.x - s[0]) ** 2 + (o.z - s[1]) ** 2 < 14 * 14) cost += flood ? 1.5 : 6;
    if (cost < bestCost) {
      bestCost = cost;
      best = s;
    }
  }
  return [best[0], best[1]];
}

// ---- Aiming by hand --------------------------------------------------------------------------------------------------

/** How fast a full push moves the aim over the ground (meters a second), round and in and out. */
export const DECK_AIM = { round: 26, reach: 30 } as const;

const fine = (v: number) => {
  const a = Math.min(1, Math.abs(v));
  return a < 0.1 ? 0 : Math.sign(v) * Math.pow((a - 0.1) / 0.9, 1.5);
};

/**
 * Aiming the deck gun from the stick. What you aim at is a place on the ground: it stays put while the stick is let go
 * (the ship coasts to a stop under you), and the stick moves it round the ship and in and out. It starts on the rival
 * a shell would do best on.
 */
export class DeckAim {
  on = false;
  x = 0;
  z = 0;

  stop(): void {
    this.on = false;
  }

  start(m: Match, p: Player): void {
    const at = gunStart(m, p);
    this.on = true;
    this.x = at.x;
    this.z = at.z;
  }

  /** One step of `dt` seconds with the stick at (sx, sy), right and up: the world bearing to lay the gun on, and its range (0 to 1). */
  step(p: Player, sx: number, sy: number, dt: number): [number, number] {
    let yaw = Math.atan2(this.x - p.x, this.z - p.z);
    let r = clamp(Math.hypot(this.x - p.x, this.z - p.z), FLEET.gunMin, FLEET.gunMax);
    yaw -= (fine(sx) * DECK_AIM.round * dt) / Math.max(14, r);
    r = clamp(r + fine(sy) * DECK_AIM.reach * dt, FLEET.gunMin, FLEET.gunMax);
    this.x = clamp(p.x + Math.sin(yaw) * r, -WORLD_HALF_X, WORLD_HALF_X);
    this.z = clamp(p.z + Math.cos(yaw) * r, -WORLD_HALF_Z, WORLD_HALF_Z);
    return gunLay(p, this.x, this.z);
  }
}
