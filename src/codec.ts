/**
 * Unified binary codec for Flag Pop:
 * 1. Compact binary delta snapshots with 105 m globe-horizon Area of Interest (AoI)
 *    for online multiplayer — keeps 128v128 Conquest delta frames well under 1.2 KB.
 * 2. Compact binary crash-recovery checkpoints saved on tab hide / page exit —
 *    replaces periodic 400+ KB JSON.stringify hitches with <25 KB binary buffers.
 */
import { ANIMALS, isMedicAnimal } from "./animals";
import { type BotIntent, type BotMood, assignUniqueHandles, createBotMind } from "./botbrain";
import type { MatchStats } from "./hud";
import { PLAN_IDS, type PlanId, type TeamBrain } from "./plans";
import {
  type Difficulty,
  type ItemKind,
  MODES,
  type Match,
  type Mode,
  type Player,
  STEP,
  type Team,
  tune,
} from "./sim";
import {
  BLN,
  CFN,
  CRN,
  FN,
  HBN,
  HFN,
  HKN,
  HPN,
  ITEM_IDS,
  MFN,
  MKN,
  type MeKey,
  PN,
  STRYKER_PHASES,
  SUN,
  type Snap,
  TWN,
  XN,
  patrolLists,
  playerBits,
} from "./net/snap";
import { atMoorings } from "./carrier";
import { COP, camouflaged, isPatrol } from "./patrol";
import { STEALTH } from "./stealth";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
import type { WeatherKind, WeatherState } from "./weather";
import { WORLDS } from "./worlds";

/** Matches globe.ts horizon curvature: players beyond 105 m are below the horizon. */
export const AOI_RADIUS = 105;
const AOI_R2 = AOI_RADIUS * AOI_RADIUS;
const FIRE_AOI_R2 = (AOI_RADIUS + 20) * (AOI_RADIUS + 20);
/**
 * How long after a rival's Patrol Python has hidden a phone still hears where it is (it's fading from view there), and
 * the height (m * 64, far under the sea) it's put at after that.
 */
const VEIL_LAG = 1.5;
const VEILED_Y = -40 * 64;
/**
 * A whole snapshot at least this often (in snapshots). Deltas are built on a snapshot the guest has said it holds
 * (PeerDeltaState.ack), so a lost or late one breaks nothing and whole ones are needed only now and then.
 */
const KEYFRAME_EVERY = 200;
/** Snapshots the host remembers per guest to build deltas on (a few seconds at 20 a second). */
export const DELTA_BASES = 48;

const SNAP_MAGIC = 0x4650; // "FP"
/** v2: v1.1 bigger maps (5 Conquest points, Horde center base); older peers reject cleanly. */
const SNAP_VER = 16;
const CKPT_MAGIC = 0x4643; // "FC"
/** v3: v1.1 bigger maps. A v2 save holds positions on the old islands, so it is refused (fresh match) rather than loaded. */
const CKPT_VER = 3;

const ANIMAL_IDS = Object.keys(ANIMALS);
const WORLD_IDS: readonly string[] = WORLDS.map((w) => w.id);
const DIFFS: readonly Difficulty[] = ["easy", "medium", "hard"];
const WEATHER_KINDS: readonly WeatherKind[] = ["clear", "rain", "storm", "snow"];
const MOODS: readonly BotMood[] = ["steady", "bold", "cautious", "vengeful", "sneaky"];
const INTENTS: readonly BotIntent[] = ["auto", "push", "flank", "defend", "hunt", "scavenge", "ambush", "roam"];
const JOBS = ["raid", "guard", "hunt", "escort", "save", "support"] as const;
const ROLES = ["attack", "defend", "medic"] as const;
const CONQUEST_ROLES = ["defender", "pusher", "flanker", "medic"] as const;
const FIRE_STYLES = ["", "smg", "pellet", "shotgun", "grenade", "tower", "minirocket", "healbomb", "tracer", "jetmissile", "sniper", "heavy", "net", "groundmissile", "bigshot", "nuke", "mortar", "rigrocket", "bomblet", "rain", "snowball"] as const;

const clampI16 = (v: number): number => (v < -32768 ? -32768 : v > 32767 ? 32767 : v | 0);
const clampU16 = (v: number): number => (v < 0 ? 0 : v > 65535 ? 65535 : v | 0);
const clampU8 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
const clampI8 = (v: number): number => (v < -128 ? -128 : v > 127 ? 127 : v | 0);

/** Growable little-endian binary writer. */
class BinWriter {
  private buf: Uint8Array;
  private dv: DataView;
  private pos = 0;

  constructor(initial = 1024) {
    this.buf = new Uint8Array(initial);
    this.dv = new DataView(this.buf.buffer);
  }

  private ensure(n: number): void {
    if (this.pos + n <= this.buf.length) return;
    let cap = this.buf.length;
    while (cap < this.pos + n) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf);
    this.buf = next;
    this.dv = new DataView(this.buf.buffer);
  }

  u8(v: number): void {
    this.ensure(1);
    this.buf[this.pos++] = v & 0xff;
  }
  i8(v: number): void {
    this.ensure(1);
    this.dv.setInt8(this.pos++, clampI8(v));
  }
  u16(v: number): void {
    this.ensure(2);
    this.dv.setUint16(this.pos, clampU16(v), true);
    this.pos += 2;
  }
  i16(v: number): void {
    this.ensure(2);
    this.dv.setInt16(this.pos, clampI16(v), true);
    this.pos += 2;
  }
  u32(v: number): void {
    this.ensure(4);
    this.dv.setUint32(this.pos, v >>> 0, true);
    this.pos += 4;
  }
  i32(v: number): void {
    this.ensure(4);
    this.dv.setInt32(this.pos, v | 0, true);
    this.pos += 4;
  }
  f32(v: number): void {
    this.ensure(4);
    this.dv.setFloat32(this.pos, Number.isFinite(v) ? v : 0, true);
    this.pos += 4;
  }
  f64(v: number): void {
    this.ensure(8);
    this.dv.setFloat64(this.pos, Number.isFinite(v) ? v : 0, true);
    this.pos += 8;
  }
  str(s: string): void {
    const bytes = new TextEncoder().encode(s);
    const len = Math.min(255, bytes.length);
    this.u8(len);
    this.ensure(len);
    this.buf.set(bytes.subarray(0, len), this.pos);
    this.pos += len;
  }
  finish(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

/** Bounds-checked little-endian binary reader. */
class BinReader {
  private dv: DataView;
  private pos = 0;
  private bad = false;

  constructor(private buf: Uint8Array) {
    this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  get failed(): boolean {
    return this.bad;
  }
  get left(): number {
    return this.buf.byteLength - this.pos;
  }

  private need(n: number): boolean {
    if (this.bad || this.pos + n > this.buf.byteLength) {
      this.bad = true;
      return false;
    }
    return true;
  }

  u8(): number {
    if (!this.need(1)) return 0;
    return this.buf[this.pos++];
  }
  i8(): number {
    if (!this.need(1)) return 0;
    return this.dv.getInt8(this.pos++);
  }
  u16(): number {
    if (!this.need(2)) return 0;
    const v = this.dv.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }
  i16(): number {
    if (!this.need(2)) return 0;
    const v = this.dv.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }
  u32(): number {
    if (!this.need(4)) return 0;
    const v = this.dv.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }
  i32(): number {
    if (!this.need(4)) return 0;
    const v = this.dv.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  f32(): number {
    if (!this.need(4)) return 0;
    const v = this.dv.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }
  f64(): number {
    if (!this.need(8)) return 0;
    const v = this.dv.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  }
  str(): string {
    const len = this.u8();
    if (!this.need(len)) return "";
    const s = new TextDecoder().decode(this.buf.subarray(this.pos, this.pos + len));
    this.pos += len;
    return s;
  }
}

/** Chunked Base64 encoding (safe for large Uint8Arrays without call-stack overflow). */
export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let bin = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    bin += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(bin);
}

/** Safe Base64 decoding; returns null on malformed input. */
export function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/* ============================================================================
 * 1. BINARY DELTA + 105 m GLOBE-HORIZON AOI SNAPSHOT CODEC
 * ========================================================================== */

const P_STATE_STRIDE = 10;

function fnvMix(h: number, v: number): number {
  return Math.imul(h ^ (v | 0), 0x01000193) >>> 0;
}

export class PeerDeltaState {
  seq = 0;
  lastFullSeq = 0;
  farSlice = 0;
  needKeyframe = true;
  /** Quantized last-sent player state for delta skipping. */
  lastP: Int32Array | null = null;
  /** Last-sent scoreboard [kos, outs, streak, assists] per player. */
  lastB: Int32Array | null = null;
  /** Last-sent quantized flag state. */
  lastF: Int32Array | null = null;
  /** Last-sent station cooldowns (tenths). */
  lastS: Int16Array | null = null;
  /** Last-sent building [hp10, state] per building. */
  lastBL: Int16Array | null = null;
  /** Last-sent ride (index in ANIMAL_IDS) per player. */
  lastRd: Int16Array | null = null;
  /** Reusable per-player quantization scratch buffer. */
  readonly curP = new Int32Array(P_STATE_STRIDE);
  /** Lightweight hash of last-sent towers, craters, heal flags, & pickups to skip unchanged lists on deltas. */
  lastTwHash = 0;
  lastCrHash = 0;
  lastHfHash = 0;
  lastHpHash = 0;
  lastSnowHash = 0;

  /** Newest snapshot this guest says it holds (from its input messages); deltas are built on it. */
  acked = 0;
  /** What was sent up to each recent snapshot, to build a delta on any one the guest holds. */
  private bases = new Map<number, DeltaBase>();

  requestKeyframe(): void {
    this.needKeyframe = true;
  }

  /** The guest holds snapshot `seq` (sent by the host, decoded there). */
  ack(seq: unknown): void {
    if (typeof seq === "number" && Number.isInteger(seq) && seq > this.acked && seq <= this.seq) this.acked = seq;
  }

  /** The snapshot to build the next delta on: the newest the guest holds, else the newest whole one sent (hoping). */
  baseFor(): number {
    if (this.acked && this.bases.has(this.acked)) return this.acked;
    if (this.lastFullSeq > this.acked && this.bases.has(this.lastFullSeq)) return this.lastFullSeq;
    return 0;
  }

  /** Puts back what had been sent as of snapshot `seq`. */
  restore(seq: number): void {
    const b = this.bases.get(seq);
    if (!b) return;
    this.lastP = b.P.slice();
    this.lastB = b.B.slice();
    this.lastF = b.F.slice();
    this.lastS = b.S.slice();
    this.lastBL = b.BL.slice();
    this.lastRd = b.Rd.slice();
    this.lastTwHash = b.tw;
    this.lastCrHash = b.cr;
    this.lastHfHash = b.hf;
    this.lastHpHash = b.hp;
    this.lastSnowHash = b.snow;
  }

  /** Remembers what has been sent as of snapshot `seq`. */
  save(seq: number): void {
    if (!this.lastP || !this.lastB || !this.lastF || !this.lastS || !this.lastBL || !this.lastRd) return;
    this.bases.set(seq, {
      P: this.lastP.slice(),
      B: this.lastB.slice(),
      F: this.lastF.slice(),
      S: this.lastS.slice(),
      BL: this.lastBL.slice(),
      Rd: this.lastRd.slice(),
      tw: this.lastTwHash,
      cr: this.lastCrHash,
      hf: this.lastHfHash,
      hp: this.lastHpHash,
      snow: this.lastSnowHash,
    });
    for (const k of this.bases.keys()) {
      if (k > seq - DELTA_BASES) break;
      this.bases.delete(k);
    }
  }

  reset(): void {
    this.seq = 0;
    this.lastFullSeq = 0;
    this.farSlice = 0;
    this.needKeyframe = true;
    this.lastP = null;
    this.lastB = null;
    this.lastF = null;
    this.lastS = null;
    this.lastBL = null;
    this.lastRd = null;
    this.lastTwHash = 0;
    this.lastCrHash = 0;
    this.lastHfHash = 0;
    this.lastHpHash = 0;
    this.lastSnowHash = 0;
    this.acked = 0;
    this.bases.clear();
  }
}

interface DeltaBase {
  P: Int32Array;
  B: Int32Array;
  F: Int32Array;
  S: Int16Array;
  BL: Int16Array;
  Rd: Int16Array;
  tw: number;
  cr: number;
  hf: number;
  hp: number;
  snow: number;
}

/** The snapshot a binary frame's delta is built on (0 for a whole one), or -1 if it isn't a snapshot frame. */
export function snapBase(buf: Uint8Array): number {
  if (buf.byteLength < 12) return -1;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint16(0, true) !== SNAP_MAGIC || dv.getUint8(2) !== SNAP_VER) return -1;
  return dv.getUint32(8, true);
}

function quantizePlayer(p: Player, out: Int32Array, off: number): void {
  const bits = playerBits(p);
  const carry = p.carrying;
  const itemIdx = p.item ? ITEM_IDS.indexOf(p.item) : -1;
  out[off] = clampI16(Math.round(p.x * 32));
  out[off + 1] = clampI16(Math.round(p.y * 64));
  out[off + 2] = clampI16(Math.round(p.z * 32));
  out[off + 3] = clampI16(Math.round(p.heading * 1000));
  out[off + 4] = clampI16(Math.round(p.speed * 64));
  out[off + 5] = clampI16(Math.round(p.vy * 64));
  out[off + 6] = bits;
  out[off + 7] = ((carry + 128) & 0xff) | (((itemIdx + 1) & 0xf) << 8) | ((clampU8(Math.round(p.hp * 10)) & 0xff) << 12);
  out[off + 8] =
    (clampU8(Math.round(p.stun * 10)) & 0xff) |
    ((clampU8(Math.round(Math.min(25, p.out) * 10)) & 0xff) << 8) |
    ((clampU8(Math.round(p.shieldT * 10)) & 0xff) << 16) |
    ((clampU8(Math.round(p.starT * 10)) & 0xff) << 24);
  out[off + 9] = (clampU8(Math.round(p.turboT * 10)) & 0xff) | ((clampU16(p.score) & 0xffff) << 8);
}

function writeMeRecord(w: BinWriter, p: Player): void {
  const mCode = p.medium === "water" ? 1 : p.medium === "air" ? 2 : 0;
  const flags =
    (p.onSurface ? 1 : 0) |
    (p.jumpWasHeld ? 2 : 0) |
    (p.diving ? 4 : 0) |
    (p.medic ? 8 : 0) |
    (p.downed ? 16 : 0) |
    (mCode << 5);
  w.u8(flags);
  w.f32(p.x);
  w.f32(p.y);
  w.f32(p.z);
  w.f32(p.heading);
  w.f32(p.speed);
  w.f32(p.vy);
  w.f32(p.kx);
  w.f32(p.kz);
  w.f32(p.sx);
  w.f32(p.sz);
  w.u16(Math.round(p.floatLeft * 100));
  w.u16(Math.round(p.stun * 100));
  w.u16(Math.round(p.breath * 100));
  w.u16(Math.round(p.diveCd * 100));
  w.u16(Math.round(p.shieldT * 100));
  w.u16(Math.round(p.starT * 100));
  w.u16(Math.round(p.turboT * 100));
  w.u16(Math.round(Math.min(600, p.out) * 100));
  w.u16(Math.round(p.hp * 100));
  w.u16(Math.round(p.maxHp * 100));
  w.u16(Math.round(p.healCd * 100));
  w.i8(p.item ? ITEM_IDS.indexOf(p.item) : -1);
  w.u16(Math.round(p.itemHeld * 100));
  w.u16(Math.round(p.throwCd * 100));
  w.u16(Math.round(p.grabCd * 100));
  w.u16(Math.round(p.medicCd * 100));
  w.i16(Math.round(Math.max(-60, Math.min(60, p.bombCd)) * 100));
  w.u16(p.streak);
  w.u16(p.bestStreak);
  w.u16(p.kos);
  w.u16(p.outs);
  w.u16(p.assists);
  w.u16(Math.round(p.heat * 1000));
  w.u16(Math.round(p.overheat * 100));
  w.u16(Math.round(Math.max(0, p.gunCd) * 100));
  w.u8(p.stings);
  w.u16(Math.round(p.stingT * 100));
  w.u16(Math.round(p.burnCd * 100));
  w.i16(p.carrying);
  w.u16(p.score);
  w.u16(Math.round(p.hopWindowT * 100));
  w.u8(p.hopChain);
  w.u16(Math.round(p.hopBoostT * 100));
  w.u16(Math.round(p.specialCd * 100));
  w.u16(Math.round(p.buffT * 100));
  w.u16(Math.round(p.bashT * 100));
  w.u8(p.smgBurst);
  w.u16(Math.round(p.smgTick * 100));
  w.u16(Math.round(p.celebrateT * 100));
  w.u16(Math.round(p.towerCd * 100));
  w.u16(Math.round(p.reviveT * 100));
  w.i16(p.reviver);
  w.i8(p.spawnTarget);
  w.u16(Math.round(p.glideDiveT * 100));
  w.u16(Math.round(p.crownBuffT * 100));
  w.i16(p.healTarget);
  w.u16(Math.round(p.healTick * 100));
  w.u8(p.diveWasHeld ? 1 : 0);
  // Missile locks (the Jet Raven's and the Tank Turtle turret's) and the rest of the Tank Turtle (v4).
  w.i16(p.lockTarget);
  w.u16(Math.round(Math.min(600, p.lockT) * 100));
  w.u16(Math.round(Math.min(600, p.lockHoldT) * 100));
  w.u16(Math.round(Math.min(600, p.scopeT) * 100));
  w.u8(p.snipeQueued ? 1 : 0);
  w.i16(Math.round(p.aimPitch * 1000));
  w.u16(Math.round(Math.min(600, p.smokeT) * 100));
  w.f32(p.smokeX);
  w.f32(p.smokeZ);
  w.u16(Math.round(Math.min(600, p.flareT) * 100));
  w.u8(p.rocketShots);
  w.u8(p.aaShots);
  w.u8(Math.round(p.aaUp * 100));
  w.u16(Math.round(Math.min(600, p.aaGap) * 100));
  // The Night Bat's bomber: which gun, its count, the nuke, and where the belly turret points (v6).
  w.u8(p.gunMode);
  w.u8(p.snipeN);
  w.u16(Math.round(p.tiltT * 100));
  w.u8(p.nukeKills);
  w.u16(Math.round(p.nukeT * 100));
  w.i16(Math.round(p.closeYaw * 1000));
  w.i16(Math.round(p.closePitch * 1000));
  // The Mech Frog, in two bytes (v7): its form, swings so far (3 while a smash is coming down) and its change of form in
  // steps; then the one clock that's running, the combo's or the smash's.
  w.u8((p.leaping ? 1 : 0) | ((p.smashT > 0 ? 3 : p.swings) << 1) | (Math.min(31, Math.round(p.morphT / STEP)) << 3));
  // (Top bit: its shield, or the Mammoth's blade, has been hit, and what's left of it follows (v8).)
  const hurt = p.bladeMendT > 0;
  w.u8(Math.min(127, Math.round((p.smashT > 0 ? p.smashT : p.swingT) / STEP)) | (hurt ? 128 : 0));
  if (hurt) {
    w.u8(Math.round(p.bladeHp * 2) | (p.bladeBroken ? 128 : 0));
    w.u16(Math.round(p.bladeMendT * 100));
  }
  // The Shark Carrier (v9): what it's flying (0 its ship, or not a carrier at all), and if that, its launch run, how
  // long it has held SHIP, and its ship at anchor.
  w.u8(p.craft);
  if (p.craft > 0) {
    w.u16(Math.round(p.launchT * 1000));
    w.u16(Math.round(Math.min(60, p.recallT) * 1000));
    w.f32(p.shipX);
    w.f32(p.shipZ);
    w.f32(p.shipH);
    w.u16(Math.round(p.shipHp * 100));
    w.u16(Math.round(p.shipMax * 100));
  }
  // The Big Rig Duck's horn, and lying on its side after one's grill (v10).
  w.u8(Math.round(Math.min(15.9, p.hornCd) * 16));
  w.u8(Math.round(Math.min(2.5, p.tipT) * 100));
  // The Dash Panther's pistols (v11): rounds in each, and how long till they're loaded, in steps.
  w.u8(p.clipA | (p.clipB << 4));
  w.u8(Math.round(p.reloadT / STEP));
  // The Stealth Eagle's cloak (v12): how long it has flown quietly (a full cloakAfter is cloaked), and how long it still shows itself.
  w.u16(Math.round(p.quietT / STEP));
  w.u8(Math.round(p.showT / STEP));
  // Its lift (v13): who has hold of you, by which talon and since when, and how long till yours can take hold again.
  w.i16(p.liftBy);
  if (p.liftBy >= 0) {
    w.u8(p.liftSeat);
    w.u8(Math.round(Math.min(2.5, p.liftT) * 100));
  }
  w.u16(Math.round(p.liftCd / STEP));
  // Snow (v14): whose ice you were on, the boost, chill and slip still on you, and a Sled Penguin's guns; each only while it lasts.
  w.u8(p.icy | (p.rushT > 0 ? 4 : 0) | (p.chillT > 0 ? 8 : 0) | (p.slipT > 0 ? 16 : 0) | (p.gunsT > 0 ? 32 : 0) | (p.gunsTap ? 64 : 0));
  if (p.rushT > 0) w.u16(Math.round(p.rushT / STEP));
  if (p.chillT > 0) w.u8(Math.round(p.chillT / STEP));
  if (p.slipT > 0) w.u8(Math.round(p.slipT / STEP));
  if (p.gunsT > 0) w.u8(Math.round(p.gunsT / STEP));
  // The Patrol Python (v16): its mode, its cruise, how long it has sat still, its spikes and whom it has hold of; and what
  // one does to you: whose line you're on, a slipstream, and spinning out. Each only while there is any.
  const spun = p.spunT > -COP.spinRest + 1e-6;
  w.u8((p.pursuit ? 1 : 0) | (p.cruiseOn ? 2 : 0) | (p.stillT > 0 ? 4 : 0) | (p.spikeCd > 0 ? 8 : 0) | (p.hookOn >= 0 ? 16 : 0) | (p.hookBy >= 0 ? 32 : 0) | (p.draftT > 0 ? 64 : 0) | (spun ? 128 : 0));
  if (p.stillT > 0) w.u16(Math.round(p.stillT / STEP));
  if (p.spikeCd > 0) w.u16(Math.round(p.spikeCd / STEP));
  if (p.hookOn >= 0) w.u16(p.hookOn);
  if (p.hookBy >= 0) {
    w.u16(p.hookBy);
    w.u16(Math.round(p.hookT / STEP));
  }
  if (p.draftT > 0) w.u8(Math.round(p.draftT / STEP));
  if (spun) w.i16(Math.round(p.spunT / STEP));
}

function readMeRecord(r: BinReader): Partial<Record<MeKey, unknown>> {
  const flags = r.u8();
  const mCode = (flags >> 5) & 3;
  const x = r.f32();
  const y = r.f32();
  const z = r.f32();
  const heading = r.f32();
  const speed = r.f32();
  const vy = r.f32();
  const kx = r.f32();
  const kz = r.f32();
  const sx = r.f32();
  const sz = r.f32();
  const floatLeft = r.u16() / 100;
  const stun = r.u16() / 100;
  const breath = r.u16() / 100;
  const diveCd = r.u16() / 100;
  const shieldT = r.u16() / 100;
  const starT = r.u16() / 100;
  const turboT = r.u16() / 100;
  const out = r.u16() / 100;
  const hp = r.u16() / 100;
  const maxHp = r.u16() / 100;
  const healCd = r.u16() / 100;
  const itemIdx = r.i8();
  const itemHeld = r.u16() / 100;
  const throwCd = r.u16() / 100;
  const grabCd = r.u16() / 100;
  const medicCd = r.u16() / 100;
  const bombCd = r.i16() / 100;
  const streak = r.u16();
  const bestStreak = r.u16();
  const kos = r.u16();
  const outs = r.u16();
  const assists = r.u16();
  const heat = r.u16() / 1000;
  const overheat = r.u16() / 100;
  const gunCd = r.u16() / 100;
  const stings = r.u8();
  const stingT = r.u16() / 100;
  const burnCd = r.u16() / 100;
  const carrying = r.i16();
  const score = r.u16();
  const hopWindowT = r.u16() / 100;
  const hopChain = r.u8();
  const hopBoostT = r.u16() / 100;
  const specialCd = r.u16() / 100;
  const buffT = r.u16() / 100;
  const bashT = r.u16() / 100;
  const smgBurst = r.u8();
  const smgTick = r.u16() / 100;
  const celebrateT = r.u16() / 100;
  const towerCd = r.u16() / 100;
  const reviveT = r.u16() / 100;
  const reviver = r.i16();
  const spawnTarget = r.i8();
  const glideDiveT = r.u16() / 100;
  const crownBuffT = r.u16() / 100;
  const healTarget = r.i16();
  const healTick = r.u16() / 100;
  const diveWasHeld = r.u8() !== 0;
  const lockTarget = r.i16();
  const lockT = r.u16() / 100;
  const lockHoldT = r.u16() / 100;
  const scopeT = r.u16() / 100;
  const snipeQueued = r.u8() !== 0;
  const aimPitch = r.i16() / 1000;
  const smokeT = r.u16() / 100;
  const smokeX = r.f32();
  const smokeZ = r.f32();
  const flareT = r.u16() / 100;
  const rocketShots = r.u8();
  const aaShots = r.u8();
  const aaUp = r.u8() / 100;
  const aaGap = r.u16() / 100;
  const gunMode = r.u8();
  const snipeN = r.u8();
  const tiltT = r.u16() / 100;
  const nukeKills = r.u8();
  const nukeT = r.u16() / 100;
  const closeYaw = r.i16() / 1000;
  const closePitch = r.i16() / 1000;
  const mech = r.u8();
  const clock = r.u8();
  const mechT = (clock & 127) * STEP;
  const wall = clock & 128 ? r.u8() : null;
  const bladeMendT = wall === null ? 0 : r.u16() / 100;
  const leaping = (mech & 1) !== 0;
  const smashing = ((mech >> 1) & 3) === 3;
  const swings = smashing ? 0 : (mech >> 1) & 3;
  const morphT = (mech >> 3) * STEP;
  const swingT = smashing ? 0 : mechT;
  const smashT = smashing ? mechT : 0;
  const craft = r.u8();
  const ship =
    craft > 0
      ? {
          launchT: r.u16() / 1000,
          recallT: r.u16() / 1000,
          shipX: r.f32(),
          shipZ: r.f32(),
          shipH: r.f32(),
          shipHp: r.u16() / 100,
          shipMax: r.u16() / 100,
        }
      : { launchT: 0, recallT: 0 };
  const hornCd = r.u8() / 16;
  const tipT = r.u8() / 100;
  const clips = r.u8();
  const reloadT = r.u8() * STEP;
  const quiet = r.u16();
  const quietT = quiet >= Math.round(STEALTH.cloakAfter / STEP) ? STEALTH.cloakAfter : quiet * STEP;
  const showT = r.u8() * STEP;
  const liftBy = r.i16();
  const liftSeat = liftBy >= 0 ? r.u8() : 0;
  const liftT = liftBy >= 0 ? r.u8() / 100 : 0;
  const liftCd = r.u16() * STEP;
  const snow = r.u8();
  const rushT = snow & 4 ? r.u16() * STEP : 0;
  const chillT = snow & 8 ? r.u8() * STEP : 0;
  const slipT = snow & 16 ? r.u8() * STEP : 0;
  const gunsT = snow & 32 ? r.u8() * STEP : 0;
  const beat = r.u8();
  const stillT = beat & 4 ? r.u16() * STEP : 0;
  const spikeCd = beat & 8 ? r.u16() * STEP : 0;
  const hookOn = beat & 16 ? r.u16() : -1;
  const hookBy = beat & 32 ? r.u16() : -1;
  const hookT = beat & 32 ? r.u16() * STEP : 0;
  const draftT = beat & 64 ? r.u8() * STEP : 0;
  const spunT = beat & 128 ? r.i16() * STEP : -COP.spinRest;
  return {
    x,
    y,
    z,
    heading,
    speed,
    vy,
    kx,
    kz,
    onSurface: (flags & 1) !== 0,
    medium: mCode === 2 ? "air" : mCode === 1 ? "water" : "land",
    floatLeft,
    jumpWasHeld: (flags & 2) !== 0,
    stun,
    diving: (flags & 4) !== 0,
    breath,
    diveCd,
    sx,
    sz,
    shieldT,
    starT,
    turboT,
    out,
    hp,
    maxHp,
    healCd,
    item: itemIdx >= 0 ? (ITEM_IDS[itemIdx] ?? null) : null,
    itemHeld,
    throwCd,
    grabCd,
    medicCd,
    bombCd,
    streak,
    bestStreak,
    kos,
    outs,
    assists,
    heat,
    overheat,
    gunCd,
    stings,
    stingT,
    burnCd,
    carrying,
    score,
    medic: (flags & 8) !== 0,
    hopWindowT,
    hopChain,
    hopBoostT,
    specialCd,
    buffT,
    bashT,
    smgBurst,
    smgTick,
    celebrateT,
    towerCd,
    downed: (flags & 16) !== 0,
    reviveT,
    reviver,
    spawnTarget,
    glideDiveT,
    crownBuffT,
    healTarget,
    healTick,
    diveWasHeld,
    lockTarget,
    lockT,
    lockHoldT,
    scopeT,
    snipeQueued,
    aimPitch,
    smokeT,
    smokeX,
    smokeZ,
    flareT,
    leaping,
    morphT,
    swings,
    swingT,
    smashT,
    // Left out while it's whole: how much that is depends on the ride (see applyMe).
    ...(wall === null ? {} : { bladeHp: (wall & 127) / 2 }),
    bladeBroken: wall !== null && (wall & 128) !== 0,
    bladeMendT,
    rocketShots,
    aaShots,
    aaUp,
    aaGap,
    gunMode,
    snipeN,
    tiltT,
    nukeKills,
    nukeT,
    closeYaw,
    closePitch,
    craft,
    ...ship,
    hornCd,
    tipT,
    clipA: clips & 15,
    clipB: clips >> 4,
    reloadT,
    quietT,
    showT,
    liftBy,
    liftSeat,
    liftT,
    liftCd,
    rushT,
    chillT,
    slipT,
    icy: snow & 3,
    gunsT,
    gunsTap: (snow & 64) !== 0,
    pursuit: (beat & 1) !== 0,
    cruiseOn: (beat & 2) !== 0,
    stillT,
    spikeCd,
    hookOn,
    hookBy,
    hookT,
    draftT,
    spunT,
  };
}

/**
 * Encodes a binary snapshot or delta for one recipient (`viewer`).
 * - Players within `AOI_RADIUS` (105 m) or carrying a flag get full quantized 16B updates (delta-skipped if unchanged).
 * - Players outside `AOI_RADIUS` get staggered 5 Hz (1/4 per tick) 7B minimap updates (delta-skipped if stationary).
 * - Periodic keyframes (every 20 ticks or on request/finish) ensure fast recovery from packet loss.
 */
export function encodeBinarySnap(
  m: Match,
  viewer: Player | undefined,
  state: PeerDeltaState,
  ack: number,
  forceFull = false,
): Uint8Array {
  const n = m.players.length;
  const seq = ++state.seq;
  // Built on a snapshot the guest holds, so one that goes missing or comes late costs nothing after it.
  const prevSeq = state.baseFor();
  const keyframe =
    forceFull ||
    state.needKeyframe ||
    prevSeq === 0 ||
    !state.lastP ||
    state.lastP.length !== n * P_STATE_STRIDE ||
    seq - state.lastFullSeq >= KEYFRAME_EVERY;
  if (!keyframe) state.restore(prevSeq);

  if (keyframe) {
    state.needKeyframe = false;
    state.lastFullSeq = seq;
    if (!state.lastP || state.lastP.length !== n * P_STATE_STRIDE) state.lastP = new Int32Array(n * P_STATE_STRIDE);
    if (!state.lastB || state.lastB.length !== n * 4) state.lastB = new Int32Array(n * 4);
    if (!state.lastF || state.lastF.length !== m.flags.length * 9) state.lastF = new Int32Array(m.flags.length * 9);
    if (!state.lastS || state.lastS.length !== m.stations.length) state.lastS = new Int16Array(m.stations.length);
    if (!state.lastBL || state.lastBL.length !== m.buildings.length * 2) state.lastBL = new Int16Array(m.buildings.length * 2);
    if (!state.lastRd || state.lastRd.length !== n) state.lastRd = new Int16Array(n);
  }

  const vx = viewer?.x ?? 0;
  const vz = viewer?.z ?? 0;
  const hasConquest = m.controlFlags.length > 0;
  const hasHorde = m.horde !== null;

  const w = new BinWriter(keyframe ? 4096 : 1024);
  w.u16(SNAP_MAGIC);
  w.u8(SNAP_VER);
  const flags =
    (keyframe ? 1 : 0) |
    (m.overtime ? 2 : 0) |
    (m.over ? 4 : 0) |
    (viewer ? 8 : 0) |
    (hasConquest ? 16 : 0) |
    (hasHorde ? 32 : 0);
  w.u8(flags);
  w.u32(seq);
  w.u32(keyframe ? 0 : prevSeq);
  w.u32(ack >>> 0);
  w.f32(m.time);
  w.f32(m.timeLeft);
  w.u16(m.scores[0]);
  w.u16(m.scores[1]);
  w.f32(m.points[0]);
  w.f32(m.points[1]);
  w.i16(Math.round(m.wind[0] * 100));
  w.i16(Math.round(m.wind[1] * 100));
  w.i16(m.crownHolder);
  w.u16(n);

  if (viewer) writeMeRecord(w, viewer);

  // Classify players into near (bitmask-compressed delta update) and far (minimap slice update).
  const cur = state.curP;
  const lastP = state.lastP!;
  const nearIds: number[] = [];
  const nearMasks: number[] = [];
  const nearRel: number[] = []; // dx, dz when bit 6 is set
  const nearData: number[] = [];
  const farIds: number[] = [];
  const farData: number[] = [];
  const slice = state.farSlice;
  state.farSlice = (state.farSlice + 1) & 3;

  for (let i = 0; i < n; i++) {
    const p = m.players[i];
    const off = i * P_STATE_STRIDE;
    quantizePlayer(p, cur, 0);
    // A rival's Patrol Python that has been hidden a moment: this phone isn't told where it is, only that it's hidden. And
    // that changes goes out at once, however far off it is, as what's sent of the far ones doesn't say so.
    const veiled = !!viewer && viewer.team !== p.team && camouflaged(p) && p.stillT > COP.still + VEIL_LAG;
    if (veiled) {
      cur[0] = cur[2] = cur[3] = cur[4] = cur[5] = 0;
      cur[1] = VEILED_Y;
    }
    const unveiling = !!viewer && isPatrol(p) && ((cur[6] ^ lastP[off + 6]) & 262144) !== 0;
    // Viewer already receives exact full state in writeMeRecord; skip duplicating on deltas.
    if (!keyframe && viewer && p.id === viewer.id) {
      for (let j = 0; j < P_STATE_STRIDE; j++) lastP[off + j] = cur[j];
      continue;
    }
    const dx = p.x - vx;
    const dz = p.z - vz;
    const inAoi = keyframe || !viewer || p.id === viewer.id || p.carrying >= 0 || veiled || unveiling || dx * dx + dz * dz <= AOI_R2;
    if (inAoi) {
      let mask = 0;
      let rdx = 0;
      let rdz = 0;
      if (keyframe) {
        mask = 1 | 2 | 4 | 8 | 16 | 32;
      } else {
        const dqx = cur[0] - lastP[off];
        const dqz = cur[2] - lastP[off + 2];
        // Bit 0 (full i16) or Bit 6 (compact i8 relative dx/dz): planar kinematics
        if (
          Math.abs(dqx) >= 3 ||
          Math.abs(dqz) >= 3 ||
          Math.abs(cur[3] - lastP[off + 3]) >= 25 ||
          Math.abs(cur[4] - lastP[off + 4]) >= 16
        ) {
          if (dqx >= -128 && dqx <= 127 && dqz >= -128 && dqz <= 127) {
            mask |= 64;
            rdx = dqx;
            rdz = dqz;
          } else {
            mask |= 1;
          }
        }
        // Bit 1: vertical (y, vy) — exact 4cm when airborne/jumping, 12cm on gentle ground slopes to cut redundant hillside delta bytes
        const yThresh = cur[5] !== 0 || lastP[off + 5] !== 0 ? 4 : 12;
        if (Math.abs(cur[1] - lastP[off + 1]) >= yThresh || Math.abs(cur[5] - lastP[off + 5]) >= 16) mask |= 2;
        // Bit 2: state bits
        if (cur[6] !== lastP[off + 6]) mask |= 4;
        // Bit 3: carrying / item / hp
        if (cur[7] !== lastP[off + 7]) mask |= 8;
        // Bit 4: timers (stun, out, shield, star, turbo)
        if (cur[8] !== lastP[off + 8] || (cur[9] & 0xff) !== (lastP[off + 9] & 0xff)) mask |= 16;
        // Bit 5: score
        if ((cur[9] >>> 8) !== (lastP[off + 9] >>> 8)) mask |= 32;
      }
      // Bit 7: the state bits run past 16 (the Tank Turtle's), so a third byte of them follows.
      if (mask & 4 && cur[6] > 0xffff) mask |= 128;
      if (mask !== 0) {
        // Every changed player in sight goes every time: deltas are built on a snapshot the guest holds, so one left
        // out here would show where it was back then, a step backwards, rather than where it last was.
        nearIds.push(i);
        nearMasks.push(mask);
        nearRel.push(rdx, rdz);
        if (mask & (1 | 64)) {
          lastP[off] = cur[0];
          lastP[off + 2] = cur[2];
          lastP[off + 3] = cur[3];
          lastP[off + 4] = cur[4];
        }
        if (mask & 2) {
          lastP[off + 1] = cur[1];
          lastP[off + 5] = cur[5];
        }
        if (mask & 4) lastP[off + 6] = cur[6];
        if (mask & 8) lastP[off + 7] = cur[7];
        if (mask & 16) {
          lastP[off + 8] = cur[8];
          lastP[off + 9] = (lastP[off + 9] & ~0xff) | (cur[9] & 0xff);
        }
        if (mask & 32) {
          lastP[off + 9] = (lastP[off + 9] & 0xff) | (cur[9] & ~0xff);
        }
        for (let j = 0; j < P_STATE_STRIDE; j++) nearData.push(cur[j]);
      }
    } else if ((i & 3) === slice) {
      // Outside 105 m horizon: staggered 5 Hz minimap update when moved > ~0.5 m or status changed.
      const qx = cur[0];
      const qz = cur[2];
      const moved = Math.abs(qx - lastP[off]) >= 16 || Math.abs(qz - lastP[off + 2]) >= 16;
      const outBit = p.out > 0 ? 1 : 0;
      const wasOut = ((lastP[off + 8] >>> 8) & 0xff) > 0 ? 1 : 0;
      const downBit = p.downed ? 2 : 0;
      const wasDown = (lastP[off + 6] & 64) !== 0 ? 2 : 0;
      if (moved || outBit !== wasOut || downBit !== wasDown) {
        lastP[off] = qx;
        lastP[off + 2] = qz;
        lastP[off + 6] = (lastP[off + 6] & ~64) | (p.downed ? 64 : 0);
        lastP[off + 8] = (lastP[off + 8] & ~0xff00) | ((outBit ? 10 : 0) << 8);
        farIds.push(i);
        farData.push(qx, qz, outBit | downBit | (p.carrying >= 0 ? 4 : 0));
      }
    }
  }

  // Write near player updates (bitmask-compressed: ~8 B for typical moving ground player).
  // (v11: a rider's number is one byte in matches of up to 256, some 100 bytes less a snapshot in 128v128.)
  const wideIds = n > 256;
  w.u16(nearIds.length);
  for (let idx = 0; idx < nearIds.length; idx++) {
    const o = idx * P_STATE_STRIDE;
    const mask = nearMasks[idx];
    if (wideIds) w.u16(nearIds[idx]);
    else w.u8(nearIds[idx]);
    w.u8(mask);
    if (mask & 1) {
      w.i16(nearData[o]); // x*32
      w.i16(nearData[o + 2]); // z*32
      w.i16(nearData[o + 3]); // heading*1000
      w.i8(Math.round(nearData[o + 4] / 16)); // speed*4
    } else if (mask & 64) {
      w.i8(nearRel[idx * 2]); // dx*32
      w.i8(nearRel[idx * 2 + 1]); // dz*32
      w.i16(nearData[o + 3]); // heading*1000
      w.i8(Math.round(nearData[o + 4] / 16)); // speed*4
    }
    if (mask & 2) {
      w.i16(nearData[o + 1]); // y*64
      w.i8(Math.round(nearData[o + 5] / 16)); // vy*4
    }
    if (mask & 4) w.u16(nearData[o + 6] & 0xffff); // bits
    if (mask & 128) w.u8(nearData[o + 6] >>> 16); // bits 16-23
    if (mask & 8) {
      const pack7 = nearData[o + 7];
      w.i8((pack7 & 0xff) - 128); // carrying (-1..127)
      w.i8(((pack7 >>> 8) & 0xf) - 1); // itemIdx (-1..14)
      w.u8((pack7 >>> 12) & 0xff); // hp*10
    }
    if (mask & 16) {
      const pack8 = nearData[o + 8];
      w.u8(pack8 & 0xff); // stun*10
      w.u8((pack8 >>> 8) & 0xff); // out*10
      w.u8((pack8 >>> 16) & 0xff); // shieldT*10
      w.u8((pack8 >>> 24) & 0xff); // starT*10
      w.u8(nearData[o + 9] & 0xff); // turboT*10
    }
    if (mask & 32) {
      w.u16((nearData[o + 9] >>> 8) & 0xffff); // score
    }
  }

  // Write far minimap player updates (6 bytes each, or 7 past 256 riders).
  w.u16(farIds.length);
  for (let idx = 0; idx < farIds.length; idx++) {
    if (wideIds) w.u16(farIds[idx]);
    else w.u8(farIds[idx]);
    w.i16(farData[idx * 3]);
    w.i16(farData[idx * 3 + 1]);
    w.u8(farData[idx * 3 + 2]);
  }

  // Scoreboard deltas: only players whose kos/outs/streak/assists changed (or all on keyframe).
  const lastB = state.lastB!;
  const boardChanged: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = m.players[i];
    const bo = i * 4;
    if (
      keyframe ||
      lastB[bo] !== p.kos ||
      lastB[bo + 1] !== p.outs ||
      lastB[bo + 2] !== p.streak ||
      lastB[bo + 3] !== p.assists
    ) {
      lastB[bo] = p.kos;
      lastB[bo + 1] = p.outs;
      lastB[bo + 2] = p.streak;
      lastB[bo + 3] = p.assists;
      if (!keyframe || p.kos || p.outs || p.streak || p.assists) boardChanged.push(i);
    }
  }
  w.u16(boardChanged.length);
  for (const id of boardChanged) {
    const p = m.players[id];
    w.u16(id);
    w.u16(p.kos);
    w.u16(p.outs);
    w.u8(p.streak);
    w.u16(p.assists);
  }

  // Rides: who changed animal (a bot's or a "Change character" swap on respawn), or everyone on a keyframe, so a
  // guest who missed the swap event, or joined late, still has every rider on the right animal.
  const lastRd = state.lastRd!;
  const rideChanged: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = Math.max(0, ANIMAL_IDS.indexOf(m.players[i].def.id));
    if (keyframe || lastRd[i] !== k) {
      lastRd[i] = k;
      if (!keyframe) rideChanged.push(i);
    }
  }
  if (keyframe) for (let i = 0; i < n; i++) w.u8(lastRd[i]);
  else {
    w.u16(rideChanged.length);
    for (const id of rideChanged) {
      w.u16(id);
      w.u8(lastRd[id]);
    }
  }

  // Flags (delta-skipped if unchanged).
  const lastF = state.lastF!;
  w.u16(m.flags.length);
  const changedFlags: number[] = [];
  for (let i = 0; i < m.flags.length; i++) {
    const f = m.flags[i];
    const fo = i * 9;
    const st = f.state === "home" ? 0 : f.state === "carried" ? 1 : 2;
    const fx = clampI16(Math.round(f.x * 32));
    const fy = clampI16(Math.round(f.y * 64));
    const fz = clampI16(Math.round(f.z * 32));
    const ft = clampU8(Math.round(f.timer * 10));
    if (
      keyframe ||
      lastF[fo] !== st ||
      lastF[fo + 1] !== fx ||
      lastF[fo + 2] !== fy ||
      lastF[fo + 3] !== fz ||
      lastF[fo + 4] !== f.carrier ||
      lastF[fo + 5] !== f.team ||
      lastF[fo + 6] !== f.base ||
      lastF[fo + 7] !== f.slot ||
      lastF[fo + 8] !== ft
    ) {
      lastF[fo] = st;
      lastF[fo + 1] = fx;
      lastF[fo + 2] = fy;
      lastF[fo + 3] = fz;
      lastF[fo + 4] = f.carrier;
      lastF[fo + 5] = f.team;
      lastF[fo + 6] = f.base;
      lastF[fo + 7] = f.slot;
      lastF[fo + 8] = ft;
      changedFlags.push(i);
    }
  }
  w.u16(changedFlags.length);
  for (const i of changedFlags) {
    const fo = i * 9;
    w.u16(i);
    w.u8(lastF[fo]);
    w.i16(lastF[fo + 1]);
    w.i16(lastF[fo + 2]);
    w.i16(lastF[fo + 3]);
    w.i16(lastF[fo + 4]);
    w.u8(lastF[fo + 5]);
    w.u8(lastF[fo + 6]);
    w.u8(lastF[fo + 7]);
    w.u8(lastF[fo + 8]);
  }

  // Fires (AoI-filtered within 125 m of viewer, always fresh list).
  const nearFires = viewer
    ? m.fires.filter((f) => {
        const dx = f.x - vx;
        const dz = f.z - vz;
        return dx * dx + dz * dz <= FIRE_AOI_R2 || f.homing === viewer.id;
      })
    : m.fires;
  w.u16(nearFires.length);
  for (const f of nearFires) {
    w.u32(f.id);
    w.i16(f.owner);
    w.u8(
      (f.team & 1) |
        (f.bomb || f.style === "bigshot" ? 2 : 0) |
        (f.confetti ? 4 : 0) |
        // (Skidding and a heal cluster at once is neither: it's the Sled Penguin's snowball.)
        (f.skidding || f.style === "snowball" ? 8 : 0) |
        (f.healCluster || f.style === "snowball" ? 16 : 0) |
        // Paired bits: sniper (32|64), heavy (64|128), helicopter net (32|128), groundmissile (32|64|128); and with
        // the bomb bit, the Night Bat's big shell (2|32|64) and nuke (2|128), the Shark Carrier's shell (2|64), and the
        // Big Rig Duck's rocket (2|64|128) its bomblets (2|32|128), and the Stealth Eagle's little bombs (2|32|64|128).
        (f.style === "minirocket" || f.style === "sniper" || f.style === "grenade" || f.style === "net" || f.style === "groundmissile" || f.style === "bigshot" || f.style === "bomblet" || f.style === "rain" ? 32 : 0) |
        (f.style === "tracer" || f.style === "sniper" || f.style === "heavy" || f.style === "groundmissile" || f.style === "bigshot" || f.style === "mortar" || f.style === "rigrocket" || f.style === "rain" ? 64 : 0) |
        (f.style === "jetmissile" || f.style === "heavy" || f.style === "net" || f.style === "groundmissile" || f.style === "nuke" || f.style === "rigrocket" || f.style === "bomblet" || f.style === "rain" ? 128 : 0),
    );
    w.i16(Math.round(f.x * 32));
    w.i16(Math.round(f.y * 64));
    w.i16(Math.round(f.z * 32));
    w.i16(Math.round(f.vx * 32));
    w.i16(Math.round(f.vy * 32));
    w.i16(Math.round(f.vz * 32));
    w.i16(f.homing ?? -1);
    w.i16(f.seek ?? -1);
    w.u16(Math.round(f.life * 100));
  }

  // Respawn flags (small list).
  w.u16(m.respawns.length);
  for (const r of m.respawns) {
    w.u16(r.id);
    w.u8(r.team);
    w.u16(r.owner);
    w.i16(Math.round(r.x * 32));
    w.i16(Math.round(r.z * 32));
  }

  // Stations (delta-skipped if unchanged).
  const lastS = state.lastS!;
  w.u8(m.stations.length);
  const changedStations: number[] = [];
  for (let i = 0; i < m.stations.length; i++) {
    const cd10 = clampU16(Math.round(m.stations[i].cd * 10));
    if (keyframe || lastS[i] !== cd10) {
      lastS[i] = cd10;
      if (!keyframe || cd10 > 0) changedStations.push(i);
    }
  }
  w.u8(changedStations.length);
  for (const i of changedStations) {
    w.u8(i);
    w.u16(lastS[i]);
  }

  // Lightning strikes.
  w.u8(m.strikes.length);
  for (const s of m.strikes) {
    w.i16(Math.round(s.x * 32));
    w.i16(Math.round(s.z * 32));
    w.u16(Math.round(s.t * 100));
  }

  // Buildings (delta-skipped if unchanged).
  const lastBL = state.lastBL!;
  w.u16(m.buildings.length);
  const changedBL: number[] = [];
  for (let i = 0; i < m.buildings.length; i++) {
    const b = m.buildings[i];
    const hp10 = clampU16(Math.round(b.hp * 10));
    const st = b.state === "intact" ? 0 : b.state === "damaged" ? 1 : 2;
    if (keyframe || lastBL[i * 2] !== hp10 || lastBL[i * 2 + 1] !== st) {
      lastBL[i * 2] = hp10;
      lastBL[i * 2 + 1] = st;
      if (!keyframe || st !== 0 || b.hp < b.maxHp) changedBL.push(i);
    }
  }
  w.u16(changedBL.length);
  for (const i of changedBL) {
    w.u16(i);
    w.u16(lastBL[i * 2]);
    w.u8(lastBL[i * 2 + 1]);
  }

  // Craters (delta-skipped if unchanged).
  let crHash = 0x811c9dc5;
  for (let i = 0; i < m.craters.length; i++) {
    const c = m.craters[i];
    crHash = fnvMix(crHash, c.id);
    crHash = fnvMix(crHash, c.item ? ITEM_IDS.indexOf(c.item) + 1 : 0);
  }
  const crChanged = keyframe || crHash !== state.lastCrHash;
  state.lastCrHash = crHash;
  w.u8(crChanged ? 1 : 0);
  if (crChanged) {
    w.u16(m.craters.length);
    for (const c of m.craters) {
      w.u16(c.id);
      w.i16(Math.round(c.x * 32));
      w.i16(Math.round(c.y * 64));
      w.i16(Math.round(c.z * 32));
      w.u8(Math.round(c.r * 10));
      w.i8(c.item ? ITEM_IDS.indexOf(c.item) : -1);
    }
  }

  // Conquest-only state.
  if (hasConquest) {
    w.u8(m.controlFlags.length);
    for (const c of m.controlFlags) {
      w.i8(c.owner);
      w.i16(Math.round(c.progress * 1000));
      w.u8(c.contested ? 1 : 0);
      w.u8(c.capCount[0]);
      w.u8(c.capCount[1]);
    }
    w.i8(m.dominance.team);
    w.u16(Math.round(m.dominance.timer * 100));
    w.u16(Math.round(m.dominance.peakLead * 10));
    // Towers (delta-skipped if unchanged).
    let twHash = 0x811c9dc5;
    for (let i = 0; i < m.towers.length; i++) {
      const t = m.towers[i];
      twHash = fnvMix(twHash, t.id);
      twHash = fnvMix(twHash, Math.round(t.hp * 10));
      twHash = fnvMix(twHash, Math.round(t.yaw * 10));
    }
    const twChanged = keyframe || twHash !== state.lastTwHash;
    state.lastTwHash = twHash;
    w.u8(twChanged ? 1 : 0);
    if (twChanged) {
      w.u16(m.towers.length);
      for (const t of m.towers) {
        w.u16(t.id);
        w.u16(t.owner);
        w.u8(t.team);
        w.i16(Math.round(t.x * 32));
        w.i16(Math.round(t.y * 64));
        w.i16(Math.round(t.z * 32));
        w.u8(Math.round(t.hp * 10));
        w.i16(Math.round(t.yaw * 1000));
      }
    }
  }

  // Horde-only state.
  if (hasHorde && m.horde) {
    const h = m.horde;
    w.u16(h.wave);
    w.u16(h.maxWaves);
    w.u16(h.teamSize);
    w.u16(h.enemyCap);
    w.u16(h.toSpawn);
    w.u16(h.active);
    w.u16(Math.round(h.breakT * 100));
    w.u16(h.waveTotal);
    w.u16(h.waveDefeated);
  }

  // v1.0 entities: MiniFish escorts (AoI-filtered), HealFlags (delta-skipped), HealPickups (delta-skipped), HealBeams.
  const nearMiniFish = viewer
    ? m.miniFish.filter((f) => {
        const dx = f.x - vx;
        const dz = f.z - vz;
        return dx * dx + dz * dz <= FIRE_AOI_R2 || f.owner === viewer.id;
      })
    : m.miniFish;
  w.u8(Math.min(255, nearMiniFish.length));
  for (let i = 0; i < Math.min(255, nearMiniFish.length); i++) {
    const f = nearMiniFish[i];
    w.u16(f.id);
    w.u16(f.owner);
    w.u8((f.team & 1) | ((f.slot & 7) << 1));
    w.i16(Math.round(f.x * 32));
    w.i16(Math.round(f.y * 64));
    w.i16(Math.round(f.z * 32));
    w.u8(Math.round(f.hp * 10));
    w.u16(Math.round(f.life * 10));
  }

  let hfHash = 0x811c9dc5;
  for (let i = 0; i < m.healFlags.length; i++) {
    const f = m.healFlags[i];
    hfHash = fnvMix(hfHash, f.id);
    hfHash = fnvMix(hfHash, f.hitsLeft);
    hfHash = fnvMix(hfHash, f.shieldT > 0 ? Math.ceil(f.shieldT * 4) : 0);
    hfHash = fnvMix(hfHash, Math.ceil(f.life));
  }
  const hfChanged = keyframe || hfHash !== state.lastHfHash;
  state.lastHfHash = hfHash;
  w.u8(hfChanged ? 1 : 0);
  if (hfChanged) {
    w.u8(Math.min(255, m.healFlags.length));
    for (let i = 0; i < Math.min(255, m.healFlags.length); i++) {
      const f = m.healFlags[i];
      w.u16(f.id);
      w.u16(f.owner);
      w.u8(f.team & 1);
      w.i16(Math.round(f.x * 32));
      w.i16(Math.round(f.y * 64));
      w.i16(Math.round(f.z * 32));
      w.u8(Math.round(f.radius * 4));
      w.u16(Math.round(f.life * 10));
      w.u16(Math.round(f.shieldT * 100));
      w.u8(f.hitsLeft);
    }
  }

  let hpHash = 0x811c9dc5;
  for (let i = 0; i < m.healPickups.length; i++) hpHash = fnvMix(hpHash, m.healPickups[i].id);
  const hpChanged = keyframe || hpHash !== state.lastHpHash;
  state.lastHpHash = hpHash;
  w.u8(hpChanged ? 1 : 0);
  if (hpChanged) {
    w.u8(Math.min(255, m.healPickups.length));
    for (let i = 0; i < Math.min(255, m.healPickups.length); i++) {
      const pk = m.healPickups[i];
      w.u16(pk.id);
      w.u16(pk.owner);
      w.u8(pk.team & 1);
      w.i16(Math.round(pk.x * 32));
      w.i16(Math.round(pk.y * 64));
      w.i16(Math.round(pk.z * 32));
      w.u16(Math.round(pk.life * 10));
    }
  }

  const beams: number[] = [];
  for (const p of m.players) {
    if (p.healTarget >= 0 && p.out <= 0) beams.push(p.id, p.healTarget);
  }
  const beamPairs = Math.min(255, beams.length >> 1);
  w.u8(beamPairs);
  for (let i = 0; i < beamPairs; i++) {
    w.u16(beams[i * 2]);
    w.u16(beams[i * 2 + 1]);
  }

  // Cow-Piloted Stryker Juggernaut Boss (global boss state, always sent when active).
  const st = m.stryker && m.stryker.active ? m.stryker : null;
  w.u8(st ? 1 : 0);
  if (st) {
    const phaseIdx = Math.max(0, STRYKER_PHASES.indexOf(st.phase));
    const nLocks = Math.min(3, st.lockIds.length);
    w.u8((st.team & 1) | ((phaseIdx & 7) << 1) | ((nLocks & 3) << 4));
    w.u8(Math.min(255, st.flips));
    w.i16(Math.round(st.x * 32));
    w.i16(Math.round(st.y * 64));
    w.i16(Math.round(st.z * 32));
    w.i16(Math.round(st.heading * 1000));
    w.i16(Math.round(st.speed * 64));
    w.u16(Math.round(st.hp * 10));
    w.u16(Math.round(st.maxHp * 10));
    w.u16(Math.round(Math.min(600, st.phaseT) * 100));
    w.u8(Math.round(st.outriggerK * 255));
    w.u8(Math.round(st.launcherK * 255));
    w.i16(Math.round(st.scanYaw * 1000));
    w.i16(Math.round(st.mgYaw * 1000));
    w.i16(Math.round(st.mgPitch * 1000));
    w.i8(st.goalFlag);
    w.u8(Math.round(Math.min(2.5, st.hitT) * 100));
    for (let i = 0; i < nLocks; i++) w.i16(st.lockIds[i]);
    for (let i = 0; i < nLocks; i++) w.u16(Math.round(Math.min(60, st.lockTs[i] ?? 0) * 100));
  }

  // Hot Zone (the golden crate or a doubled flag): always sent while it's warning or live, so guests see it too.
  const hz = m.hotZone;
  const hzOn = !!hz && (hz.active || hz.warnT > 0);
  w.u8(hzOn ? 1 : 0);
  if (hzOn) {
    w.u8((hz.active ? 1 : 0) | (hz.kind === "sector" ? 2 : 0));
    w.u8(Math.round(Math.min(25, Math.max(0, hz.warnT)) * 10));
    w.u16(Math.round(Math.min(600, Math.max(0, hz.timer)) * 10));
    w.i16(Math.round(hz.x * 32));
    w.i16(Math.round(hz.z * 32));
    w.i16(hz.flagIdx);
  }

  // Shark Carriers out flying (v9): which aircraft each has out, and its ship at anchor. All of them, near or far.
  const out = m.players.filter((p) => p.craft > 0);
  w.u8(Math.min(255, out.length));
  for (const p of out.slice(0, 255)) {
    w.u16(p.id);
    w.u8(p.craft);
    w.i16(Math.round(p.shipX * 32));
    w.i16(Math.round(p.shipZ * 32));
    w.i16(Math.round(p.shipH * 1000));
    w.u8(Math.round(p.shipHp * 10));
    w.u8(Math.round(p.shipMax * 10));
    w.u8(Math.round(p.launchT * 100));
  }

  // Teammates in a Stealth Eagle's talons (v13): who, by whom, which talon and since when. All of them, near or far.
  const held = m.players.filter((p) => p.liftBy >= 0);
  w.u8(Math.min(255, held.length));
  for (const p of held.slice(0, 255)) {
    w.u16(p.id);
    w.u16(p.liftBy);
    w.u8(p.liftSeat);
    w.u8(Math.round(Math.min(1, p.liftT) * 100));
  }

  // The Sled Penguins' ice and snowflakes (v14): the ones near enough to see, and only when those have changed.
  const near = <T extends { x: number; z: number }>(list: T[]): T[] =>
    (viewer ? list.filter((c) => (c.x - vx) * (c.x - vx) + (c.z - vz) * (c.z - vz) <= AOI_R2) : list).slice(-255);
  const snow = [near(m.ices), near(m.flakes)];
  const strips = near(m.spikes);
  let snowHash = 0x811c9dc5;
  for (const list of [...snow, strips]) {
    snowHash = fnvMix(snowHash, list.length);
    for (const c of list) snowHash = fnvMix(snowHash, c.id);
  }
  const snowChanged = keyframe || snowHash !== state.lastSnowHash;
  state.lastSnowHash = snowHash;
  w.u8(snowChanged ? 1 : 0);
  if (snowChanged) {
    for (const list of snow) {
      w.u8(list.length);
      for (const c of list) {
        w.u16(c.id & 0xffff);
        w.u16(c.owner | (c.team << 15));
        w.i16(Math.round(c.x * 32));
        w.i16(Math.round(c.z * 32));
        w.u16(Math.round(c.until * 10));
      }
    }
  }

  if (snowChanged) {
    w.u8(strips.length);
    for (const s of strips) {
      w.u16(s.id & 0xffff);
      w.u16(s.owner | (s.team << 15));
      w.i16(Math.round(s.x * 32));
      w.i16(Math.round(s.z * 32));
      w.i16(Math.round(s.yaw * 1000));
      w.u16(Math.round(s.until * 10));
    }
  }
  // Who's on a Patrol Python's line, who's spinning out, and whom this phone's own team has marked (v16).
  const cops = patrolLists(m, viewer?.team);
  w.u8(cops.hk.length / HKN);
  for (let o = 0; o < cops.hk.length; o += HKN) {
    w.u16(cops.hk[o]);
    w.u16(cops.hk[o + 1]);
    w.u8(Math.round(Math.min(5, cops.hk[o + 2]) * 50));
  }
  w.u8(cops.su.length / SUN);
  for (let o = 0; o < cops.su.length; o += SUN) {
    w.u16(cops.su[o]);
    w.u8(Math.round(Math.min(2.5, cops.su[o + 1]) * 100));
  }
  w.u8(cops.mk.length / MKN);
  for (let o = 0; o < cops.mk.length; o += MKN) {
    w.u16(cops.mk[o]);
    w.u8(Math.round(Math.min(25, cops.mk[o + 1]) * 10));
  }

  state.save(seq);
  return w.finish();
}

/**
 * Decodes a binary snapshot or delta frame into a standalone `Snap`.
 * Returns `null` if malformed or if a delta's `baseSeq` does not match `prev.seq`
 * (signaling the caller to request a fresh keyframe).
 */
export function decodeBinarySnap(buf: Uint8Array, prev: Snap | null): Snap | null {
  const r = new BinReader(buf);
  if (r.u16() !== SNAP_MAGIC) return null;
  if (r.u8() !== SNAP_VER) return null;
  const flags = r.u8();
  const keyframe = (flags & 1) !== 0;
  const ot: 0 | 1 = (flags & 2) !== 0 ? 1 : 0;
  const ov: 0 | 1 = (flags & 4) !== 0 ? 1 : 0;
  const hasMe = (flags & 8) !== 0;
  const hasConquest = (flags & 16) !== 0;
  const hasHorde = (flags & 32) !== 0;

  const seq = r.u32();
  const baseSeq = r.u32();
  const ack = r.u32();
  if (!keyframe && (!prev || prev.seq !== baseSeq)) return null;

  const t = r.f32();
  const tl = r.f32();
  const sc0 = r.u16();
  const sc1 = r.u16();
  const pt0 = r.f32();
  const pt1 = r.f32();
  const wx = r.i16() / 100;
  const wz = r.i16() / 100;
  const crown = r.i16();
  const n = r.u16();
  if (r.failed || n > 1024) return null;

  const me = hasMe ? readMeRecord(r) : undefined;
  if (r.failed) return null;

  const P = keyframe ? new Array<number>(n * PN).fill(0) : prev!.P.slice();
  if (P.length !== n * PN) return null;
  if (keyframe) {
    // Initialize defaults for carrying (-1) and item (-1) before patching near updates.
    for (let i = 0; i < n; i++) {
      P[i * PN + 7] = -1;
      P[i * PN + 11] = -1;
    }
  }

  // Near player updates (bitmask-compressed).
  const wideIds = n > 256;
  const nearCount = r.u16();
  for (let k = 0; k < nearCount; k++) {
    const id = wideIds ? r.u16() : r.u8();
    const mask = r.u8();
    const valid = id < n;
    const o = id * PN;
    if (mask & 1) {
      const x = r.i16() / 32;
      const z = r.i16() / 32;
      const heading = r.i16() / 1000;
      const speed = r.i8() / 4;
      if (valid) {
        P[o] = x;
        P[o + 2] = z;
        P[o + 3] = heading;
        P[o + 4] = speed;
      }
    } else if (mask & 64) {
      const dx = r.i8() / 32;
      const dz = r.i8() / 32;
      const heading = r.i16() / 1000;
      const speed = r.i8() / 4;
      if (valid) {
        P[o] += dx;
        P[o + 2] += dz;
        P[o + 3] = heading;
        P[o + 4] = speed;
      }
    }
    if (mask & 2) {
      const y = r.i16() / 64;
      const vy = r.i8() / 4;
      if (valid) {
        P[o + 1] = y;
        P[o + 5] = vy;
      }
    }
    if (mask & 4) {
      let bits = r.u16();
      if (mask & 128) bits |= r.u8() << 16;
      if (valid) P[o + 6] = bits;
    }
    if (mask & 8) {
      const carrying = r.i8();
      const itemIdx = r.i8();
      const hp = r.u8() / 10;
      if (valid) {
        P[o + 7] = carrying;
        P[o + 11] = itemIdx;
        P[o + 10] = hp;
      }
    }
    if (mask & 16) {
      const stun = r.u8() / 10;
      const out = r.u8() / 10;
      const shieldT = r.u8() / 10;
      const starT = r.u8() / 10;
      const turboT = r.u8() / 10;
      if (valid) {
        P[o + 8] = stun;
        P[o + 9] = out;
        P[o + 12] = shieldT;
        P[o + 13] = starT;
        P[o + 14] = turboT;
      }
    }
    if (mask & 32) {
      const score = r.u16();
      if (valid) P[o + 15] = score;
    }
    if (r.failed) return null;
  }

  // Far minimap updates.
  const farCount = r.u16();
  for (let k = 0; k < farCount; k++) {
    const id = wideIds ? r.u16() : r.u8();
    const x = r.i16() / 32;
    const z = r.i16() / 32;
    const fbits = r.u8();
    if (r.failed) return null;
    if (id < n) {
      const o = id * PN;
      P[o] = x;
      P[o + 2] = z;
      P[o + 9] = (fbits & 1) !== 0 ? Math.max(P[o + 9], 1) : 0;
      P[o + 6] = (fbits & 2) !== 0 ? P[o + 6] | 64 : P[o + 6] & ~64;
    }
  }

  // Scoreboard updates.
  const B = keyframe || !prev?.B || prev.B.length !== n * 4 ? new Array<number>(n * 4).fill(0) : prev.B.slice();
  const boardCount = r.u16();
  for (let k = 0; k < boardCount; k++) {
    const id = r.u16();
    const kos = r.u16();
    const outs = r.u16();
    const streak = r.u8();
    const assists = r.u16();
    if (r.failed) return null;
    if (id < n) {
      const bo = id * 4;
      B[bo] = kos;
      B[bo + 1] = outs;
      B[bo + 2] = streak;
      B[bo + 3] = assists;
    }
  }

  // Rides.
  const rd = keyframe || !prev?.rd || prev.rd.length !== n ? new Array<number>(n).fill(-1) : prev.rd.slice();
  if (keyframe) {
    for (let i = 0; i < n; i++) {
      const idx = r.u8();
      rd[i] = idx < ANIMAL_IDS.length ? idx : -1;
    }
    if (r.failed) return null;
  } else {
    const rideCount = r.u16();
    for (let k = 0; k < rideCount; k++) {
      const id = r.u16();
      const idx = r.u8();
      if (r.failed) return null;
      if (id < n && idx < ANIMAL_IDS.length) rd[id] = idx;
    }
  }

  // Flags.
  const flagTotal = r.u16();
  const F = keyframe || !prev || prev.F.length !== flagTotal * FN ? new Array<number>(flagTotal * FN).fill(0) : prev.F.slice();
  const flagDelta = r.u16();
  for (let k = 0; k < flagDelta; k++) {
    const i = r.u16();
    const st = r.u8();
    const fx = r.i16() / 32;
    const fy = r.i16() / 64;
    const fz = r.i16() / 32;
    const carrier = r.i16();
    const team = r.u8();
    const base = r.u8();
    const slot = r.u8();
    const timer = r.u8() / 10;
    if (r.failed) return null;
    if (i < flagTotal) {
      const o = i * FN;
      F[o] = st;
      F[o + 1] = fx;
      F[o + 2] = fy;
      F[o + 3] = fz;
      F[o + 4] = carrier;
      F[o + 5] = team;
      F[o + 6] = base;
      F[o + 7] = slot;
      F[o + 8] = timer;
    }
  }

  // Fires.
  const fireCount = r.u16();
  const X = new Array<number>(fireCount * XN);
  for (let k = 0; k < fireCount; k++) {
    const o = k * XN;
    const id = r.u32();
    const owner = r.i16();
    const fb = r.u8();
    const fx = r.i16() / 32;
    const fy = r.i16() / 64;
    const fz = r.i16() / 32;
    const fvx = r.i16() / 32;
    const fvy = r.i16() / 32;
    const fvz = r.i16() / 32;
    const homing = r.i16();
    const seek = r.i16();
    const life = r.u16() / 100;
    if (r.failed) return null;
    X[o] = id;
    X[o + 1] = owner;
    X[o + 2] = fb & 1;
    X[o + 3] = fx;
    X[o + 4] = fy;
    X[o + 5] = fz;
    X[o + 6] = fvx;
    X[o + 7] = fvy;
    X[o + 8] = fvz;
    X[o + 9] = (fb & 2 ? 1 : 0) | (fb & 4 ? 2 : 0) | (fb & 8 ? 4 : 0) | (fb & 16 ? 8 : 0) | (fb & 32 ? 16 : 0) | (fb & 64 ? 32 : 0) | (fb & 128 ? 64 : 0);
    X[o + 10] = homing;
    X[o + 11] = seek;
    X[o + 12] = life;
  }

  // Respawns.
  const respCount = r.u16();
  const R = new Array<number>(respCount * 5);
  for (let k = 0; k < respCount; k++) {
    const o = k * 5;
    R[o] = r.u16();
    R[o + 1] = r.u8();
    R[o + 2] = r.u16();
    R[o + 3] = r.i16() / 32;
    R[o + 4] = r.i16() / 32;
  }

  // Stations.
  const stTotal = r.u8();
  const S = keyframe || !prev || prev.S.length !== stTotal ? new Array<number>(stTotal).fill(0) : prev.S.slice();
  const stDelta = r.u8();
  for (let k = 0; k < stDelta; k++) {
    const i = r.u8();
    const cd = r.u16() / 10;
    if (i < stTotal) S[i] = cd;
  }

  // Strikes.
  const kCount = r.u8();
  const K = new Array<number>(kCount * 3);
  for (let k = 0; k < kCount; k++) {
    K[k * 3] = r.i16() / 32;
    K[k * 3 + 1] = r.i16() / 32;
    K[k * 3 + 2] = r.u16() / 100;
  }

  // Buildings.
  const blTotal = r.u16();
  let bl: number[] | undefined;
  if (blTotal > 0) {
    if (keyframe || !prev?.bl || prev.bl.length !== blTotal * BLN) {
      bl = new Array<number>(blTotal * BLN);
      for (let i = 0; i < blTotal; i++) {
        bl[i * 2] = -1;
        bl[i * 2 + 1] = 0;
      }
    } else {
      bl = prev.bl.slice();
    }
  }
  const blDelta = r.u16();
  for (let k = 0; k < blDelta; k++) {
    const i = r.u16();
    const hp = r.u16() / 10;
    const st = r.u8();
    if (bl && i < blTotal) {
      bl[i * 2] = hp;
      bl[i * 2 + 1] = st;
    }
  }

  // Craters (delta-skipped if unchanged).
  const crChanged = r.u8() !== 0;
  let cr: number[] | undefined;
  if (crChanged) {
    const crCount = r.u16();
    cr = new Array<number>(crCount * CRN);
    for (let k = 0; k < crCount; k++) {
      const o = k * CRN;
      cr[o] = r.u16();
      cr[o + 1] = r.i16() / 32;
      cr[o + 2] = r.i16() / 64;
      cr[o + 3] = r.i16() / 32;
      cr[o + 4] = r.u8() / 10;
      cr[o + 5] = r.i8();
    }
  } else {
    cr = prev?.cr ? prev.cr.slice() : [];
  }

  let cf: number[] | undefined;
  let dom: [number, number, number] | undefined;
  let tw: number[] | undefined;
  if (hasConquest) {
    const cfCount = r.u8();
    cf = new Array<number>(cfCount * CFN);
    for (let k = 0; k < cfCount; k++) {
      const o = k * CFN;
      cf[o] = r.i8();
      cf[o + 1] = r.i16() / 1000;
      cf[o + 2] = r.u8();
      cf[o + 3] = r.u8();
      cf[o + 4] = r.u8();
    }
    dom = [r.i8(), r.u16() / 100, r.u16() / 10];
    const twChanged = r.u8() !== 0;
    if (twChanged) {
      const twCount = r.u16();
      tw = new Array<number>(twCount * TWN);
      for (let k = 0; k < twCount; k++) {
        const o = k * TWN;
        tw[o] = r.u16();
        tw[o + 1] = r.u16();
        tw[o + 2] = r.u8();
        tw[o + 3] = r.i16() / 32;
        tw[o + 4] = r.i16() / 64;
        tw[o + 5] = r.i16() / 32;
        tw[o + 6] = r.u8() / 10;
        tw[o + 7] = r.i16() / 1000;
      }
    } else {
      tw = prev?.tw ? prev.tw.slice() : [];
    }
  }

  let ho: number[] | undefined;
  if (hasHorde) {
    ho = [r.u16(), r.u16(), r.u16(), r.u16(), r.u16(), r.u16(), r.u16() / 100, r.u16(), r.u16()];
  }

  // v1.0 entities (present in all v1.0 binary frames; guarded on r.left for safety).
  let mf: number[] | undefined;
  let hf: number[] | undefined;
  let hp: number[] | undefined;
  let hb: number[] | undefined;
  if (r.left > 0) {
    const mfCount = r.u8();
    if (mfCount > 0) {
      mf = new Array<number>(mfCount * MFN);
      for (let k = 0; k < mfCount; k++) {
        const o = k * MFN;
        const id = r.u16();
        const owner = r.u16();
        const mb = r.u8();
        mf[o] = id;
        mf[o + 1] = owner;
        mf[o + 2] = mb & 1;
        mf[o + 3] = (mb >> 1) & 7;
        mf[o + 4] = r.i16() / 32;
        mf[o + 5] = r.i16() / 64;
        mf[o + 6] = r.i16() / 32;
        mf[o + 7] = r.u8() / 10;
        mf[o + 8] = r.u16() / 10;
      }
    }
    const hfChanged = r.u8() !== 0;
    if (hfChanged) {
      const hfCount = r.u8();
      hf = new Array<number>(hfCount * HFN);
      for (let k = 0; k < hfCount; k++) {
        const o = k * HFN;
        hf[o] = r.u16();
        hf[o + 1] = r.u16();
        hf[o + 2] = r.u8() & 1;
        hf[o + 3] = r.i16() / 32;
        hf[o + 4] = r.i16() / 64;
        hf[o + 5] = r.i16() / 32;
        hf[o + 6] = r.u8() / 4;
        hf[o + 7] = r.u16() / 10;
        hf[o + 8] = r.u16() / 100;
        hf[o + 9] = r.u8();
      }
    } else {
      hf = prev?.hf ? prev.hf.slice() : undefined;
    }
    const hpChanged = r.u8() !== 0;
    if (hpChanged) {
      const hpCount = r.u8();
      hp = new Array<number>(hpCount * HPN);
      for (let k = 0; k < hpCount; k++) {
        const o = k * HPN;
        hp[o] = r.u16();
        hp[o + 1] = r.u16();
        hp[o + 2] = r.u8() & 1;
        hp[o + 3] = r.i16() / 32;
        hp[o + 4] = r.i16() / 64;
        hp[o + 5] = r.i16() / 32;
        hp[o + 6] = r.u16() / 10;
      }
    } else {
      hp = prev?.hp ? prev.hp.slice() : undefined;
    }
    const hbPairs = r.u8();
    if (hbPairs > 0) {
      hb = new Array<number>(hbPairs * HBN);
      for (let k = 0; k < hbPairs; k++) {
        hb[k * 2] = r.u16();
        hb[k * 2 + 1] = r.u16();
      }
    }
  }

  let st: number[] | undefined;
  if (r.left > 0) {
    const hasStryker = r.u8() !== 0;
    if (hasStryker) {
      const sb = r.u8();
      const team = sb & 1;
      const phaseIdx = (sb >> 1) & 7;
      const nLocks = (sb >> 4) & 3;
      const flips = r.u8();
      const sx = r.i16() / 32;
      const sy = r.i16() / 64;
      const sz = r.i16() / 32;
      const heading = r.i16() / 1000;
      const speed = r.i16() / 64;
      const stHp = r.u16() / 10;
      const stMaxHp = r.u16() / 10;
      const phaseT = r.u16() / 100;
      const outriggerK = r.u8() / 255;
      const launcherK = r.u8() / 255;
      const scanYaw = r.i16() / 1000;
      const mgYaw = r.i16() / 1000;
      const mgPitch = r.i16() / 1000;
      const goalFlag = r.i8();
      const hitT = r.u8() / 100;
      st = [team, flips, sx, sy, sz, heading, speed, stHp, stMaxHp, phaseIdx, phaseT, outriggerK, launcherK, scanYaw, mgYaw, mgPitch, goalFlag, hitT, nLocks];
      for (let i = 0; i < nLocks; i++) st.push(r.i16());
      for (let i = 0; i < nLocks; i++) st.push(r.u16() / 100);
    }
  }

  let hz: number[] | undefined;
  if (r.left > 0 && r.u8() !== 0) {
    const bits = r.u8();
    const warnT = r.u8() / 10;
    const timer = r.u16() / 10;
    const hx = r.i16() / 32;
    const hzz = r.i16() / 32;
    const flagIdx = r.i16();
    hz = [bits & 1, (bits >> 1) & 1, warnT, timer, hx, hzz, flagIdx];
  }
  const cv: number[] = [];
  const ships = r.left > 0 ? r.u8() : 0;
  for (let k = 0; k < ships; k++) {
    cv.push(r.u16(), r.u8(), r.i16() / 32, r.i16() / 32, r.i16() / 1000, r.u8() / 10, r.u8() / 10, r.u8() / 100);
  }
  const lf: number[] = [];
  const held = r.left > 0 ? r.u8() : 0;
  for (let k = 0; k < held; k++) lf.push(r.u16(), r.u16(), r.u8(), r.u8() / 100);
  let ic = prev?.ic;
  let fk = prev?.fk;
  let sk = prev?.sk;
  if (r.left > 0 && r.u8() !== 0) {
    const list = (): number[] => {
      const out: number[] = [];
      const count = r.u8();
      for (let k = 0; k < count; k++) {
        const id = r.u16();
        const who = r.u16();
        out.push(id, who & 0x7fff, who >> 15, r.i16() / 32, r.i16() / 32, r.u16() / 10);
      }
      return out;
    };
    ic = list();
    fk = list();
    sk = [];
    const count = r.u8();
    for (let k = 0; k < count; k++) {
      const id = r.u16();
      const who = r.u16();
      sk.push(id, who & 0x7fff, who >> 15, r.i16() / 32, r.i16() / 32, r.i16() / 1000, r.u16() / 10);
    }
  }
  const hk: number[] = [];
  const su: number[] = [];
  const mk: number[] = [];
  for (let k = r.left > 0 ? r.u8() : 0; k > 0; k--) hk.push(r.u16(), r.u16(), r.u8() / 50);
  for (let k = r.left > 0 ? r.u8() : 0; k > 0; k--) su.push(r.u16(), r.u8() / 100);
  for (let k = r.left > 0 ? r.u8() : 0; k > 0; k--) mk.push(r.u16(), r.u8() / 10);

  if (r.failed) return null;

  return {
    t,
    tl,
    sc: [sc0, sc1],
    pt: [pt0, pt1],
    ot,
    ov,
    w: [wx, wz],
    P,
    F,
    X,
    R,
    S,
    K,
    B,
    rd,
    cf,
    bl,
    tw,
    cr,
    dom,
    ho,
    crown,
    mf,
    hf,
    hp,
    hb,
    st,
    hz,
    cv,
    lf,
    ic,
    fk,
    sk,
    hk,
    su,
    mk,
    seq,
    a: ack,
    me,
  };
}

/* ============================================================================
 * 2. COMPACT BINARY CRASH-RECOVERY CHECKPOINT CODEC (<25 KB FOR 128v128)
 * ========================================================================== */

export interface CheckpointMeta {
  at: number;
  setup: {
    animal: string;
    per: number;
    mode: Mode;
    world: string;
    medic: boolean;
    difficulty: Difficulty;
    hordeWaves?: number;
    hordeTeamSize?: number;
    hordeMaxEnemies?: number;
  };
  daily?: string;
  stats: MatchStats;
  said: { thirty: boolean; ten: boolean; almost: boolean };
}

export interface DecodedCheckpoint extends CheckpointMeta {
  seed: number;
  rng: number;
  weather: WeatherState;
  apply: (m: Match) => boolean;
}

function writeBrain(w: BinWriter, b: TeamBrain): void {
  w.u8(Math.max(0, PLAN_IDS.indexOf(b.plan)));
  const hLen = Math.min(32, b.history.length);
  w.u8(hLen);
  for (let i = 0; i < hLen; i++) w.u8(Math.max(0, PLAN_IDS.indexOf(b.history[i])));
  w.f32(b.since);
  w.f32(b.until);
  w.u16(b.seen[0]);
  w.u16(b.seen[1]);
  w.i8(b.side);
  w.u8(b.wave === "go" ? 1 : 0);
  w.f32(b.waveT);
  w.f32(b.stageX);
  w.f32(b.stageZ);
  w.i8(b.patrolDir);
  w.f32(b.patrolPace);
  w.f32(b.wideJitter);
  w.f32(b.sweepPhase);
  w.f32(b.sweepRate);
  w.f32(b.sweepReach);
  w.f32(b.threatX);
}

function readBrain(r: BinReader): TeamBrain {
  const planIdx = r.u8();
  const plan: PlanId = PLAN_IDS[planIdx] ?? "balanced";
  const hLen = r.u8();
  const history: PlanId[] = [];
  for (let i = 0; i < hLen; i++) history.push(PLAN_IDS[r.u8()] ?? "balanced");
  const since = r.f32();
  const until = r.f32();
  const s0 = r.u16();
  const s1 = r.u16();
  const side = r.i8();
  const wave = r.u8() === 1 ? "go" : "gather";
  const waveT = r.f32();
  const stageX = r.f32();
  const stageZ = r.f32();
  const patrolDir = r.i8();
  const patrolPace = r.f32();
  const wideJitter = r.f32();
  const sweepPhase = r.f32();
  const sweepRate = r.f32();
  const sweepReach = r.f32();
  const threatX = r.f32();
  return {
    plan,
    history,
    since,
    until,
    seen: [s0, s1],
    side,
    wave,
    waveT,
    stageX,
    stageZ,
    patrolDir,
    patrolPace,
    wideJitter,
    sweepPhase,
    sweepRate,
    sweepReach,
    threatX,
  };
}

/**
 * Encodes an active match + session metadata into a compact binary checkpoint.
 * Typical size on 128v128 Conquest: ~18–22 KB raw (< 1 ms to encode).
 */
export function encodeCheckpoint(m: Match, meta: CheckpointMeta): Uint8Array {
  const w = new BinWriter(16384);
  w.u16(CKPT_MAGIC);
  w.u8(CKPT_VER);
  w.f64(meta.at);
  w.str(meta.daily ?? "");

  // Setup metadata
  w.u8(Math.max(0, ANIMAL_IDS.indexOf(meta.setup.animal)));
  w.u16(meta.setup.per);
  w.u8(Math.max(0, MODES.indexOf(meta.setup.mode)));
  w.u8(Math.max(0, WORLD_IDS.indexOf(meta.setup.world)));
  w.u8(meta.setup.medic ? 1 : 0);
  w.u8(Math.max(0, DIFFS.indexOf(meta.setup.difficulty)));
  w.u16(meta.setup.hordeWaves ?? 15);
  w.u16(meta.setup.hordeTeamSize ?? 8);
  w.u16(meta.setup.hordeMaxEnemies ?? 40);

  // Stats & callouts
  w.u32(meta.stats.steals);
  w.u32(meta.stats.banks);
  w.u32(meta.stats.hits);
  w.u32(meta.stats.knockouts);
  w.u32(meta.stats.bestStreak);
  w.u32(meta.stats.saves);
  w.u32(meta.stats.items);
  w.u8((meta.said.thirty ? 1 : 0) | (meta.said.ten ? 2 : 0) | (meta.said.almost ? 4 : 0));

  // Match core scalars
  w.u32(m.seed >>> 0);
  w.u32((m.rng.state?.a ?? 1) >>> 0);
  w.f64(m.time);
  w.f64(m.timeLeft);
  w.u32(m.scores[0]);
  w.u32(m.scores[1]);
  w.f64(m.points[0]);
  w.f64(m.points[1]);
  w.f32(m.wind[0]);
  w.f32(m.wind[1]);
  w.f32(m.nextStrike);
  w.u8(m.strikeTeam);
  w.u32(m.nextFireId);
  w.u32(m.nextRespawnId);
  w.u32(m.nextCraterId);
  w.u32(m.nextTowerId);
  w.u32(m.nextMiniFishId);
  w.u32(m.nextHealFlagId);
  w.u32(m.nextHealPickupId);
  w.f32(m.planCd[0]);
  w.f32(m.planCd[1]);
  w.u8((m.overtime ? 1 : 0) | (m.over ? 2 : 0));
  w.i32(m.crownHolder);

  // Weather
  w.u8(Math.max(0, WEATHER_KINDS.indexOf(m.weather.kind)));
  w.f32(m.weather.rain);
  w.f32(m.weather.windVisual);
  w.f32(m.weather.overcast);
  w.u8((m.weather.windPhysics ? 1 : 0) | (m.weather.lightning ? 2 : 0) | (m.weather.source === "external" ? 4 : 0));

  // Team brains
  writeBrain(w, m.brains[0]);
  writeBrain(w, m.brains[1]);

  // Dominance
  w.i8(m.dominance.team);
  w.f32(m.dominance.timer);
  w.f32(m.dominance.peakLead);

  // Horde
  if (m.horde) {
    const h = m.horde;
    w.u8(1);
    w.u16(h.wave);
    w.u16(h.maxWaves);
    w.u16(h.teamSize);
    w.u16(h.enemyCap);
    w.u16(h.toSpawn);
    w.u16(h.active);
    w.f32(h.spawnCd);
    w.f32(h.breakT);
    w.u16(h.waveTotal);
    w.u16(h.waveDefeated);
  } else {
    w.u8(0);
  }

  // Players: bitmask-compressed compact binary (~75–85 bytes/player on 128v128 Conquest).
  w.u16(m.players.length);
  for (const live of m.players) {
    // (A carrier's aircraft aren't kept: it comes back aboard its ship.)
    const p = atMoorings(live);
    w.u8(Math.max(0, ANIMAL_IDS.indexOf(p.def.id)));
    const mCode = p.medium === "water" ? 1 : p.medium === "air" ? 2 : 0;
    const rCode = Math.max(0, ROLES.indexOf(p.role));
    const cCode = Math.max(0, CONQUEST_ROLES.indexOf(p.conquestRole));
    const pFlags =
      (p.cpu ? 1 : 0) |
      (p.onSurface ? 2 : 0) |
      (p.jumpWasHeld ? 4 : 0) |
      (p.diving ? 8 : 0) |
      (p.medic ? 16 : 0) |
      (p.firing ? 32 : 0) |
      (p.decoy ? 64 : 0) |
      (p.downed ? 128 : 0) |
      (mCode << 8) |
      (rCode << 10) |
      (cCode << 12) |
      (p.team << 14);
    w.u16(pFlags);

    // Core kinematics (quantized 16-bit for CPUs far from 0? No, f32 x/y/z/h + i16 speed/vy = 20B!)
    w.f32(p.x);
    w.f32(p.y);
    w.f32(p.z);
    w.f32(p.heading);
    w.i16(Math.round(p.speed * 64));
    w.i16(Math.round(p.vy * 64));
    w.i8(p.carrying);
    w.u16(p.score);
    w.u8(Math.round(p.hp * 10));

    // Compact dynamic BotMind state (10 bytes)
    const moodIdx = Math.max(0, MOODS.indexOf(p.mind.mood));
    const intentIdx = Math.max(0, INTENTS.indexOf(p.mind.intent));
    w.u8((moodIdx & 7) | ((intentIdx & 7) << 3) | (p.mind.flankSide === 1 ? 64 : 0) | (p.mind.grudgeT > 0 ? 128 : 0));
    w.i16(p.mind.intentTarget);
    w.u16(Math.round(Math.max(0, p.mind.intentTimer) * 100));
    w.i8(Math.round(Math.max(-1, Math.min(1, p.mind.momentum)) * 127));
    w.u32(p.mind.seed >>> 0);
    if (p.mind.grudgeT > 0) {
      w.i16(p.mind.grudgeId);
      w.u16(Math.round(p.mind.grudgeT * 100));
    }

    // Optional sparse groups controlled by a 16-bit mask.
    const hasKnock = Math.abs(p.kx) > 1e-4 || Math.abs(p.kz) > 1e-4;
    const hasIce = Math.abs(p.sx) > 1e-4 || Math.abs(p.sz) > 1e-4;
    const hasTimers = p.stun > 0 || p.throwCd > 0 || p.grabCd > 0 || Math.abs(p.floatLeft - p.def.floatTime) > 0.01;
    const hasDive = p.breath < tune.diveBreath - 0.01 || p.diveCd > 0;
    const hasItems = p.item !== null || p.shieldT > 0 || p.starT > 0 || p.turboT > 0 || p.buffT > 0;
    const hasHealth = p.maxHp !== 3 || p.healCd > 0 || p.out > 0 || p.reviveT > 0 || p.reviver !== -1 || p.killedBy !== -1;
    const hasAbility = p.medicCd > 0 || p.towerCd > 0 || p.specialCd > 0 || p.bashT > 0 || p.celebrateT > 0;
    const hasGun = p.bombCd > 0 || p.heat > 0 || p.overheat > 0 || p.gunCd > 0 || p.stings > 0 || p.smgBurst > 0;
    const hasHopBurn = p.hopWindowT > 0 || p.hopChain > 0 || p.hopBoostT > 0 || p.burnCd > 0;
    const hasBoard = p.kos > 0 || p.outs > 0 || p.streak > 0 || p.bestStreak > 0 || p.assists > 0 || p.multi > 0;
    const hasAi = p.cpu;
    const hasSpawn = p.spawnTarget !== -1;
    const hasDmgLog = p.damageLog.length > 0;
    const hasV10 = p.glideDiveT > 0 || p.crownBuffT > 0 || p.healTarget >= 0 || p.healTick > 0 || p.diveWasHeld;
    // The Night Bat's gun and its count toward the nuke. Checkpoints from before the bomber have no such group.
    const hasBomber = p.gunMode > 0 || p.nukeKills > 0 || p.nukeT > 0;

    const mask =
      (hasKnock ? 1 : 0) |
      (hasIce ? 2 : 0) |
      (hasTimers ? 4 : 0) |
      (hasDive ? 8 : 0) |
      (hasItems ? 16 : 0) |
      (hasHealth ? 32 : 0) |
      (hasAbility ? 64 : 0) |
      (hasGun ? 128 : 0) |
      (hasHopBurn ? 256 : 0) |
      (hasBoard ? 512 : 0) |
      (hasAi ? 1024 : 0) |
      (hasSpawn ? 2048 : 0) |
      (hasDmgLog ? 4096 : 0) |
      (hasV10 ? 8192 : 0) |
      (hasBomber ? 32768 : 0) |
      // The Mech Frog in its frog form: the bit says it all.
      (p.leaping ? 16384 : 0);
    w.u16(mask);

    if (hasKnock) {
      w.i16(Math.round(p.kx * 64));
      w.i16(Math.round(p.kz * 64));
    }
    if (hasIce) {
      w.i16(Math.round(p.sx * 64));
      w.i16(Math.round(p.sz * 64));
    }
    if (hasTimers) {
      w.u16(Math.round(p.floatLeft * 100));
      w.u16(Math.round(p.stun * 100));
      w.u16(Math.round(p.throwCd * 100));
      w.u16(Math.round(p.grabCd * 100));
    }
    if (hasDive) {
      w.u16(Math.round(p.breath * 100));
      w.u16(Math.round(p.diveCd * 100));
    }
    if (hasItems) {
      w.i8(p.item ? ITEM_IDS.indexOf(p.item) : -1);
      w.u16(Math.round(p.shieldT * 100));
      w.u16(Math.round(p.starT * 100));
      w.u16(Math.round(p.turboT * 100));
      w.u16(Math.round(p.itemHeld * 100));
      w.u16(Math.round(p.buffT * 100));
    }
    if (hasHealth) {
      w.u8(Math.round(p.maxHp * 10));
      w.u16(Math.round(p.healCd * 100));
      w.f32(p.out);
      w.u16(Math.round(p.reviveT * 100));
      w.i16(p.reviver);
      w.i16(p.killedBy);
    }
    if (hasAbility) {
      w.u16(Math.round(p.medicCd * 100));
      w.u16(Math.round(p.towerCd * 100));
      w.u16(Math.round(p.specialCd * 100));
      w.u16(Math.round(p.bashT * 100));
      w.u16(Math.round(p.celebrateT * 100));
    }
    if (hasGun) {
      w.i16(Math.round(Math.max(-60, Math.min(60, p.bombCd)) * 100));
      w.u16(Math.round(p.heat * 1000));
      w.u16(Math.round(p.overheat * 100));
      w.u16(Math.round(Math.max(0, p.gunCd) * 100));
      w.u8(p.stings);
      w.u16(Math.round(p.stingT * 100));
      w.u8(p.smgBurst);
      w.u16(Math.round(p.smgTick * 100));
    }
    if (hasHopBurn) {
      w.u16(Math.round(p.hopWindowT * 100));
      w.u8(p.hopChain);
      w.u16(Math.round(p.hopBoostT * 100));
      w.u16(Math.round(p.burnCd * 100));
    }
    if (hasBoard) {
      w.u16(p.kos);
      w.u16(p.outs);
      w.u16(p.streak);
      w.u16(p.bestStreak);
      w.u16(p.assists);
      w.u8(p.multi);
      w.f32(p.multiT);
    }
    if (hasAi) {
      const jobIdx = Math.max(0, JOBS.indexOf(p.job));
      w.u8((jobIdx & 7) | ((p.lane + 1) << 3) | (p.pressed ? 64 : 0));
      w.i16(p.jobTarget);
      w.u16(Math.round(p.thinkCd * 100));
      w.i16(Math.round(p.goalX * 32));
      w.i16(Math.round(p.goalZ * 32));
      w.i16(p.foe);
      w.i16(Math.round(p.weave * 1000));
    }
    if (hasSpawn) w.i8(p.spawnTarget);
    if (hasDmgLog) {
      const cnt = Math.min(8, p.damageLog.length);
      w.u8(cnt);
      for (let i = 0; i < cnt; i++) {
        w.u16(p.damageLog[i].by);
        w.f32(p.damageLog[i].at);
      }
    }
    if (hasV10) {
      w.u16(Math.round(p.glideDiveT * 100));
      w.u16(Math.round(p.crownBuffT * 100));
      w.i16(p.healTarget);
      w.u16(Math.round(p.healTick * 100));
      w.u8(p.diveWasHeld ? 1 : 0);
    }
    if (hasBomber) {
      w.u8(p.gunMode);
      w.u8(p.nukeKills);
      w.u16(Math.round(p.nukeT * 100));
    }
  }

  // Flags
  w.u16(m.flags.length);
  for (const f of m.flags) {
    w.u8((f.state === "home" ? 0 : f.state === "carried" ? 1 : 2) | (f.owner << 2) | (f.team << 3));
    w.f32(f.x);
    w.f32(f.y);
    w.f32(f.z);
    w.i16(f.carrier);
    w.u8(f.base);
    w.u8(f.slot);
    w.f32(f.timer);
  }

  // Stations
  w.u8(m.stations.length);
  for (const s of m.stations) w.u16(Math.round(s.cd * 100));

  // Fires
  w.u16(m.fires.length);
  for (const f of m.fires) {
    w.u32(f.id);
    w.u16(f.owner);
    w.u8(
      (f.team & 1) |
        (f.bomb ? 2 : 0) |
        (f.confetti ? 4 : 0) |
        (f.skidding ? 8 : 0) |
        ((f.damage !== undefined ? 1 : 0) << 4) |
        (f.healCluster ? 32 : 0),
    );
    w.f32(f.x);
    w.f32(f.y);
    w.f32(f.z);
    w.f32(f.vx);
    w.f32(f.vy);
    w.f32(f.vz);
    w.f32(f.life);
    w.i16(f.homing ?? -1);
    w.i16(f.seek ?? -1);
    w.u8(Math.max(0, FIRE_STYLES.indexOf(f.style ?? "")));
    if (f.damage !== undefined) w.f32(f.damage);
  }

  // Respawns
  w.u16(m.respawns.length);
  for (const r of m.respawns) {
    w.u32(r.id);
    w.u8(r.team);
    w.u16(r.owner);
    w.f32(r.x);
    w.f32(r.z);
  }

  // Strikes
  w.u8(m.strikes.length);
  for (const s of m.strikes) {
    w.f32(s.x);
    w.f32(s.z);
    w.f32(s.t);
  }

  // Control flags
  w.u8(m.controlFlags.length);
  for (const c of m.controlFlags) {
    w.i8(c.owner);
    w.f32(c.progress);
    w.u8(c.contested ? 1 : 0);
    w.u8(c.capCount[0]);
    w.u8(c.capCount[1]);
  }

  // Buildings (only hp & state — geometry is deterministic from map/world)
  w.u16(m.buildings.length);
  for (const b of m.buildings) {
    w.u16(Math.round(b.hp * 10));
    w.u8(b.state === "intact" ? 0 : b.state === "damaged" ? 1 : 2);
  }

  // Towers
  w.u16(m.towers.length);
  for (const t of m.towers) {
    w.u32(t.id);
    w.u16(t.owner);
    w.u8(t.team);
    w.f32(t.x);
    w.f32(t.y);
    w.f32(t.z);
    w.f32(t.hp);
    w.f32(t.fireCd);
    w.f32(t.yaw);
  }

  // Craters
  w.u16(m.craters.length);
  for (const c of m.craters) {
    w.u32(c.id);
    w.f32(c.x);
    w.f32(c.y);
    w.f32(c.z);
    w.f32(c.r);
    w.i8(c.item ? ITEM_IDS.indexOf(c.item) : -1);
  }

  // MiniFish escorts
  w.u16(m.miniFish.length);
  for (const f of m.miniFish) {
    w.u32(f.id);
    w.u16(f.owner);
    w.u8(f.team);
    w.u8(f.slot);
    w.f32(f.hp);
    w.f32(f.life);
    w.f32(f.fireCd);
    w.f32(f.angle);
    w.f32(f.x);
    w.f32(f.y);
    w.f32(f.z);
  }

  // Axolotl Healing Flags
  w.u16(m.healFlags.length);
  for (const f of m.healFlags) {
    w.u32(f.id);
    w.u16(f.owner);
    w.u8(f.team);
    w.f32(f.x);
    w.f32(f.y);
    w.f32(f.z);
    w.f32(f.radius);
    w.f32(f.life);
    w.f32(f.shieldT);
    w.u8(f.hitsLeft);
    w.f32(f.healTick);
  }

  // Axolotl Heal Pickups
  w.u16(m.healPickups.length);
  for (const pk of m.healPickups) {
    w.u32(pk.id);
    w.u16(pk.owner);
    w.u8(pk.team);
    w.f32(pk.x);
    w.f32(pk.y);
    w.f32(pk.z);
    w.f32(pk.life);
  }

  return w.finish();
}

/**
 * Decodes and validates a binary checkpoint. Returns `null` if corrupt, truncated,
 * version-mismatched, or referencing an unknown animal/world/mode.
 */
export function decodeCheckpoint(buf: Uint8Array): DecodedCheckpoint | null {
  const r = new BinReader(buf);
  if (r.u16() !== CKPT_MAGIC) return null;
  if (r.u8() !== CKPT_VER) return null;
  const at = r.f64();
  const dailyStr = r.str();
  const animalId = ANIMAL_IDS[r.u8()];
  const per = r.u16();
  const modeVal = MODES[r.u8()];
  const worldId = WORLD_IDS[r.u8()];
  const medic = r.u8() !== 0;
  const difficulty = DIFFS[r.u8()];
  const hordeWaves = r.u16();
  const hordeTeamSize = r.u16();
  const hordeMaxEnemies = r.u16();

  if (r.failed || !animalId || !modeVal || !worldId || !difficulty || per < 1 || per > 128) return null;

  const stats: MatchStats = {
    steals: r.u32(),
    banks: r.u32(),
    hits: r.u32(),
    knockouts: r.u32(),
    bestStreak: r.u32(),
    saves: r.u32(),
    items: r.u32(),
  };
  const saidBits = r.u8();
  const said = {
    thirty: (saidBits & 1) !== 0,
    ten: (saidBits & 2) !== 0,
    almost: (saidBits & 4) !== 0,
  };

  const seed = r.u32();
  const rng = r.u32();
  const time = r.f64();
  const timeLeft = r.f64();
  const sc0 = r.u32();
  const sc1 = r.u32();
  const pt0 = r.f64();
  const pt1 = r.f64();
  const wx = r.f32();
  const wz = r.f32();
  const nextStrike = r.f32();
  const strikeTeam = (r.u8() & 1) as Team;
  const nextFireId = r.u32();
  const nextRespawnId = r.u32();
  const nextCraterId = r.u32();
  const nextTowerId = r.u32();
  const nextMiniFishId = r.u32();
  const nextHealFlagId = r.u32();
  const nextHealPickupId = r.u32();
  const planCd0 = r.f32();
  const planCd1 = r.f32();
  const mFlags = r.u8();
  const overtime = (mFlags & 1) !== 0;
  const over = (mFlags & 2) !== 0;
  const crownHolder = r.i32();
  if (r.failed || over || !Number.isFinite(timeLeft)) return null;

  const weatherKind = WEATHER_KINDS[r.u8()] ?? "clear";
  const weather: WeatherState = {
    kind: weatherKind,
    rain: r.f32(),
    windVisual: r.f32(),
    overcast: r.f32(),
    windPhysics: false,
    lightning: false,
    source: "local",
  };
  const wBits = r.u8();
  weather.windPhysics = (wBits & 1) !== 0;
  weather.lightning = (wBits & 2) !== 0;
  weather.source = (wBits & 4) !== 0 ? "external" : "local";

  const brains: [TeamBrain, TeamBrain] = [readBrain(r), readBrain(r)];
  const domTeam = r.i8() as Team | -1;
  const domTimer = r.f32();
  const domPeak = r.f32();

  const hasHorde = r.u8() !== 0;
  const horde = hasHorde
    ? {
        wave: r.u16(),
        maxWaves: r.u16(),
        teamSize: r.u16(),
        enemyCap: r.u16(),
        toSpawn: r.u16(),
        active: r.u16(),
        spawnCd: r.f32(),
        breakT: r.f32(),
        waveTotal: r.u16(),
        waveDefeated: r.u16(),
      }
    : null;

  const pCount = r.u16();
  if (r.failed || pCount > 1024) return null;

  interface SavedPlayer {
    defId: string;
    team: Team;
    cpu: boolean;
    onSurface: boolean;
    jumpWasHeld: boolean;
    diving: boolean;
    medic: boolean;
    firing: boolean;
    decoy: boolean;
    downed: boolean;
    medium: Player["medium"];
    role: Player["role"];
    conquestRole: Player["conquestRole"];
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    vy: number;
    carrying: number;
    score: number;
    hp: number;
    mindMood: BotMood;
    mindIntent: BotIntent;
    mindFlank: -1 | 1;
    mindTarget: number;
    mindTimer: number;
    mindMomentum: number;
    mindSeed: number;
    mindGrudgeId: number;
    mindGrudgeT: number;
    kx: number;
    kz: number;
    sx: number;
    sz: number;
    floatLeft: number;
    stun: number;
    throwCd: number;
    grabCd: number;
    breath: number;
    diveCd: number;
    item: ItemKind | null;
    shieldT: number;
    starT: number;
    turboT: number;
    itemHeld: number;
    buffT: number;
    maxHp: number;
    healCd: number;
    out: number;
    reviveT: number;
    reviver: number;
    killedBy: number;
    medicCd: number;
    towerCd: number;
    specialCd: number;
    bashT: number;
    celebrateT: number;
    bombCd: number;
    heat: number;
    overheat: number;
    gunCd: number;
    stings: number;
    stingT: number;
    smgBurst: number;
    smgTick: number;
    hopWindowT: number;
    hopChain: number;
    hopBoostT: number;
    burnCd: number;
    kos: number;
    outs: number;
    streak: number;
    bestStreak: number;
    assists: number;
    multi: number;
    multiT: number;
    job: Player["job"];
    lane: number;
    pressed: boolean;
    jobTarget: number;
    thinkCd: number;
    goalX: number;
    goalZ: number;
    foe: number;
    weave: number;
    spawnTarget: number;
    damageLog: Array<{ by: number; at: number }>;
    glideDiveT: number;
    crownBuffT: number;
    healTarget: number;
    healTick: number;
    diveWasHeld: boolean;
    leaping: boolean;
    gunMode: number;
    nukeKills: number;
    nukeT: number;
  }

  const players: SavedPlayer[] = [];
  for (let i = 0; i < pCount; i++) {
    const defId = ANIMAL_IDS[r.u8()];
    if (!defId) return null;
    const def = ANIMALS[defId];
    const pf = r.u16();
    const mCode = (pf >> 8) & 3;
    const rCode = (pf >> 10) & 3;
    const cCode = (pf >> 12) & 3;
    const team = ((pf >> 14) & 1) as Team;

    const x = r.f32();
    const y = r.f32();
    const z = r.f32();
    const heading = r.f32();
    const speed = r.i16() / 64;
    const vy = r.i16() / 64;
    const carrying = r.i8();
    const score = r.u16();
    const hp = r.u8() / 10;

    const mb = r.u8();
    const mindMood = MOODS[mb & 7] ?? "steady";
    const mindIntent = INTENTS[(mb >> 3) & 7] ?? "auto";
    const mindFlank: -1 | 1 = (mb & 64) !== 0 ? 1 : -1;
    const mindTarget = r.i16();
    const mindTimer = r.u16() / 100;
    const mindMomentum = r.i8() / 127;
    const mindSeed = r.u32();
    let mindGrudgeId = -1;
    let mindGrudgeT = 0;
    if ((mb & 128) !== 0) {
      mindGrudgeId = r.i16();
      mindGrudgeT = r.u16() / 100;
    }

    const mask = r.u16();
    let kx = 0,
      kz = 0,
      sx = 0,
      sz = 0;
    let floatLeft = def.floatTime,
      stun = 0,
      throwCd = 0,
      grabCd = 0;
    let breath = tune.diveBreath,
      diveCd = 0;
    let item: ItemKind | null = null,
      shieldT = 0,
      starT = 0,
      turboT = 0,
      itemHeld = 0,
      buffT = 0;
    let maxHp = 3,
      healCd = 0,
      out = 0,
      reviveT = 0,
      reviver = -1,
      killedBy = -1;
    let medicCd = 0,
      towerCd = 0,
      specialCd = 0,
      bashT = 0,
      celebrateT = 0;
    let bombCd = 0,
      heat = 0,
      overheat = 0,
      gunCd = 0,
      stings = 0,
      stingT = 0,
      smgBurst = 0,
      smgTick = 0;
    let hopWindowT = 0,
      hopChain = 0,
      hopBoostT = 0,
      burnCd = 0;
    let kos = 0,
      outs = 0,
      streak = 0,
      bestStreak = 0,
      assists = 0,
      multi = 0,
      multiT = -99;
    let job: Player["job"] = "support",
      lane = 0,
      pressed = false,
      jobTarget = -1,
      thinkCd = 0,
      goalX = x,
      goalZ = z,
      foe = -1,
      weave = 0;
    let spawnTarget = -1;
    const damageLog: Array<{ by: number; at: number }> = [];
    let glideDiveT = 0;
    let crownBuffT = 0;
    let healTarget = -1;
    let healTick = 0;
    let diveWasHeld = false;
    let gunMode = 0;
    let nukeKills = 0;
    let nukeT = 0;

    if (mask & 1) {
      kx = r.i16() / 64;
      kz = r.i16() / 64;
    }
    if (mask & 2) {
      sx = r.i16() / 64;
      sz = r.i16() / 64;
    }
    if (mask & 4) {
      floatLeft = r.u16() / 100;
      stun = r.u16() / 100;
      throwCd = r.u16() / 100;
      grabCd = r.u16() / 100;
    }
    if (mask & 8) {
      breath = r.u16() / 100;
      diveCd = r.u16() / 100;
    }
    if (mask & 16) {
      const idx = r.i8();
      item = idx >= 0 ? (ITEM_IDS[idx] ?? null) : null;
      shieldT = r.u16() / 100;
      starT = r.u16() / 100;
      turboT = r.u16() / 100;
      itemHeld = r.u16() / 100;
      buffT = r.u16() / 100;
    }
    if (mask & 32) {
      maxHp = r.u8() / 10;
      healCd = r.u16() / 100;
      out = r.f32();
      reviveT = r.u16() / 100;
      reviver = r.i16();
      killedBy = r.i16();
    }
    if (mask & 64) {
      medicCd = r.u16() / 100;
      towerCd = r.u16() / 100;
      specialCd = r.u16() / 100;
      bashT = r.u16() / 100;
      celebrateT = r.u16() / 100;
    }
    if (mask & 128) {
      bombCd = r.i16() / 100;
      heat = r.u16() / 1000;
      overheat = r.u16() / 100;
      gunCd = r.u16() / 100;
      stings = r.u8();
      stingT = r.u16() / 100;
      smgBurst = r.u8();
      smgTick = r.u16() / 100;
    }
    if (mask & 256) {
      hopWindowT = r.u16() / 100;
      hopChain = r.u8();
      hopBoostT = r.u16() / 100;
      burnCd = r.u16() / 100;
    }
    if (mask & 512) {
      kos = r.u16();
      outs = r.u16();
      streak = r.u16();
      bestStreak = r.u16();
      assists = r.u16();
      multi = r.u8();
      multiT = r.f32();
    }
    if (mask & 1024) {
      const ab = r.u8();
      job = JOBS[ab & 7] ?? "support";
      lane = ((ab >> 3) & 3) - 1;
      pressed = (ab & 64) !== 0;
      jobTarget = r.i16();
      thinkCd = r.u16() / 100;
      goalX = r.i16() / 32;
      goalZ = r.i16() / 32;
      foe = r.i16();
      weave = r.i16() / 1000;
    }
    if (mask & 2048) spawnTarget = r.i8();
    if (mask & 4096) {
      const cnt = r.u8();
      for (let j = 0; j < cnt; j++) damageLog.push({ by: r.u16(), at: r.f32() });
    }
    if (mask & 8192) {
      glideDiveT = r.u16() / 100;
      crownBuffT = r.u16() / 100;
      healTarget = r.i16();
      healTick = r.u16() / 100;
      diveWasHeld = r.u8() !== 0;
    }
    if (mask & 32768) {
      gunMode = r.u8() === 1 ? 1 : 0;
      nukeKills = r.u8();
      nukeT = r.u16() / 100;
    }
    if (r.failed) return null;

    players.push({
      defId,
      team,
      cpu: (pf & 1) !== 0,
      onSurface: (pf & 2) !== 0,
      jumpWasHeld: (pf & 4) !== 0,
      diving: (pf & 8) !== 0,
      medic: (pf & 16) !== 0,
      firing: (pf & 32) !== 0,
      decoy: (pf & 64) !== 0,
      downed: (pf & 128) !== 0,
      medium: mCode === 2 ? "air" : mCode === 1 ? "water" : "land",
      role: ROLES[rCode] ?? "attack",
      conquestRole: CONQUEST_ROLES[cCode] ?? "pusher",
      x,
      y,
      z,
      heading,
      speed,
      vy,
      carrying,
      score,
      hp,
      mindMood,
      mindIntent,
      mindFlank,
      mindTarget,
      mindTimer,
      mindMomentum,
      mindSeed,
      mindGrudgeId,
      mindGrudgeT,
      kx,
      kz,
      sx,
      sz,
      floatLeft,
      stun,
      throwCd,
      grabCd,
      breath,
      diveCd,
      item,
      shieldT,
      starT,
      turboT,
      itemHeld,
      buffT,
      maxHp,
      healCd,
      out,
      reviveT,
      reviver,
      killedBy,
      medicCd,
      towerCd,
      specialCd,
      bashT,
      celebrateT,
      bombCd,
      heat,
      overheat,
      gunCd,
      stings,
      stingT,
      smgBurst,
      smgTick,
      hopWindowT,
      hopChain,
      hopBoostT,
      burnCd,
      kos,
      outs,
      streak,
      bestStreak,
      assists,
      multi,
      multiT,
      job,
      lane,
      pressed,
      jobTarget,
      thinkCd,
      goalX,
      goalZ,
      foe,
      weave,
      spawnTarget,
      damageLog,
      glideDiveT,
      crownBuffT,
      healTarget,
      healTick,
      diveWasHeld,
      leaping: (mask & 16384) !== 0,
      gunMode,
      nukeKills,
      nukeT,
    });
  }

  // Flags
  const fCount = r.u16();
  const flags: Match["flags"] = [];
  for (let i = 0; i < fCount; i++) {
    const fb = r.u8();
    const st = fb & 3;
    flags.push({
      id: i,
      state: (st === 0 ? "home" : st === 1 ? "carried" : "dropped") as "home" | "carried" | "dropped",
      owner: ((fb >> 2) & 1) as Team,
      team: ((fb >> 3) & 1) as Team,
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
      carrier: r.i16(),
      base: r.u8(),
      slot: r.u8(),
      timer: r.f32(),
    });
  }

  // Stations
  const stCount = r.u8();
  const stationCds: number[] = [];
  for (let i = 0; i < stCount; i++) stationCds.push(r.u16() / 100);

  // Fires
  const xCount = r.u16();
  const fires: Match["fires"] = [];
  for (let i = 0; i < xCount; i++) {
    const id = r.u32();
    const owner = r.u16();
    const fb = r.u8();
    const x = r.f32();
    const y = r.f32();
    const z = r.f32();
    const vx = r.f32();
    const vy = r.f32();
    const vz = r.f32();
    const life = r.f32();
    const homing = r.i16();
    const seek = r.i16();
    const styleName = FIRE_STYLES[r.u8()] || undefined;
    const damage = (fb & 16) !== 0 ? r.f32() : undefined;
    fires.push({
      id,
      owner,
      team: (fb & 1) as Team,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      life,
      bomb: (fb & 2) !== 0,
      confetti: (fb & 4) !== 0,
      skidding: (fb & 8) !== 0,
      healCluster: (fb & 32) !== 0,
      homing: homing >= 0 ? homing : -1,
      seek: seek >= 0 ? seek : undefined,
      style: styleName ? (styleName as Match["fires"][number]["style"]) : undefined,
      damage,
    });
  }

  // Respawns
  const rCount = r.u16();
  const respawns: Match["respawns"] = [];
  for (let i = 0; i < rCount; i++) {
    respawns.push({ id: r.u32(), team: (r.u8() & 1) as Team, owner: r.u16(), x: r.f32(), z: r.f32() });
  }

  // Strikes
  const kCount = r.u8();
  const strikes: Match["strikes"] = [];
  for (let i = 0; i < kCount; i++) strikes.push({ x: r.f32(), z: r.f32(), t: r.f32() });

  // Control flags
  const cfCount = r.u8();
  const cfSaved: Array<{ owner: Team | -1; progress: number; contested: boolean; cap0: number; cap1: number }> = [];
  for (let i = 0; i < cfCount; i++) {
    cfSaved.push({ owner: r.i8() as Team | -1, progress: r.f32(), contested: r.u8() !== 0, cap0: r.u8(), cap1: r.u8() });
  }

  // Buildings
  const blCount = r.u16();
  const blSaved: Array<{ hp: number; state: "intact" | "damaged" | "destroyed" }> = [];
  for (let i = 0; i < blCount; i++) {
    const hp = r.u16() / 10;
    const st = r.u8();
    blSaved.push({ hp, state: st === 0 ? "intact" : st === 1 ? "damaged" : "destroyed" });
  }

  // Towers
  const twCount = r.u16();
  const towers: Match["towers"] = [];
  for (let i = 0; i < twCount; i++) {
    towers.push({
      id: r.u32(),
      owner: r.u16(),
      team: (r.u8() & 1) as Team,
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
      hp: r.f32(),
      fireCd: r.f32(),
      yaw: r.f32(),
    });
  }

  // Craters
  const crCount = r.u16();
  const craters: Match["craters"] = [];
  for (let i = 0; i < crCount; i++) {
    const id = r.u32();
    const x = r.f32();
    const y = r.f32();
    const z = r.f32();
    const radius = r.f32();
    const idx = r.i8();
    craters.push({ id, x, y, z, r: radius, item: idx >= 0 ? (ITEM_IDS[idx] ?? null) : null });
  }

  // MiniFish escorts
  const mfCount = r.u16();
  const miniFish: Match["miniFish"] = [];
  for (let i = 0; i < mfCount; i++) {
    miniFish.push({
      id: r.u32(),
      owner: r.u16(),
      team: (r.u8() & 1) as Team,
      slot: r.u8(),
      hp: r.f32(),
      life: r.f32(),
      fireCd: r.f32(),
      angle: r.f32(),
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
    });
  }

  // Axolotl Healing Flags
  const hfCount = r.u16();
  const healFlags: Match["healFlags"] = [];
  for (let i = 0; i < hfCount; i++) {
    healFlags.push({
      id: r.u32(),
      owner: r.u16(),
      team: (r.u8() & 1) as Team,
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
      radius: r.f32(),
      life: r.f32(),
      shieldT: r.f32(),
      hitsLeft: r.u8(),
      healTick: r.f32(),
    });
  }

  // Axolotl Heal Pickups
  const hpCount = r.u16();
  const healPickups: Match["healPickups"] = [];
  for (let i = 0; i < hpCount; i++) {
    healPickups.push({
      id: r.u32(),
      owner: r.u16(),
      team: (r.u8() & 1) as Team,
      x: r.f32(),
      y: r.f32(),
      z: r.f32(),
      life: r.f32(),
    });
  }

  if (r.failed || r.left !== 0) return null;

  /**
   * A kept match that doesn't add up (bytes spoiled in storage, or a save written differently by another build) is
   * let go rather than opened: a flag carried by nobody, or a shot from a player who isn't there, crashed the match a
   * moment after it opened, and the page kept the broken match again as it closed.
   */
  const consistent = (m: Match): boolean => {
    const n = players.length;
    const who = (v: number) => Number.isInteger(v) && v >= -1 && v < n;
    const finite = (...vs: number[]) => vs.every((v) => Number.isFinite(v));
    // Nobody ever stands off the island (the match holds everyone to it): the match's own map is set by now.
    const onIsland = (x: number, y: number, z: number) => Math.abs(x) <= WORLD_HALF_X + 10 && Math.abs(z) <= WORLD_HALF_Z + 10 && y > -200 && y < 1000;
    for (let i = 0; i < n; i++) {
      const s = players[i];
      if (!finite(s.x, s.y, s.z, s.heading, s.speed, s.vy, s.kx, s.kz, s.sx, s.sz, s.hp, s.maxHp, s.goalX, s.goalZ)) return false;
      if (!onIsland(s.x, s.y, s.z)) return false;
      if (!Number.isInteger(s.carrying) || s.carrying < -1 || s.carrying >= flags.length) return false;
      if (s.carrying >= 0 && (flags[s.carrying].state !== "carried" || flags[s.carrying].carrier !== i)) return false;
      if (![s.reviver, s.killedBy, s.healTarget, s.foe, s.mindGrudgeId].every(who)) return false;
      if (!s.damageLog.every((d) => who(d.by) && Number.isFinite(d.at))) return false;
    }
    for (let i = 0; i < flags.length; i++) {
      const f = flags[i];
      if (!finite(f.x, f.y, f.z, f.timer) || !onIsland(f.x, f.y, f.z) || !who(f.carrier) || f.base >= m.bases.length) return false;
      if (f.state === "carried" && (f.carrier < 0 || players[f.carrier].carrying !== i)) return false;
    }
    for (const f of fires) if (!finite(f.x, f.y, f.z, f.vx, f.vy, f.vz, f.life) || !who(f.owner)) return false;
    for (const list of [respawns, towers, miniFish, healFlags, healPickups] as Array<Array<{ owner: number; x: number; z: number }>>) {
      for (const o of list) if (!who(o.owner) || !finite(o.x, o.z)) return false;
    }
    return who(crownHolder);
  };

  return {
    at,
    daily: dailyStr || undefined,
    setup: {
      animal: animalId,
      per,
      mode: modeVal,
      world: worldId,
      medic: isMedicAnimal(animalId),
      difficulty,
      hordeWaves,
      hordeTeamSize,
      hordeMaxEnemies,
    },
    stats,
    said,
    seed,
    rng,
    weather,
    apply(m: Match): boolean {
      if (m.players.length !== players.length) return false;
      if (m.flags.length !== flags.length) return false;
      if (m.stations.length !== stationCds.length) return false;
      if (m.controlFlags.length !== cfSaved.length) return false;
      if (m.buildings.length !== blSaved.length) return false;
      if (!consistent(m)) return false;

      m.seed = seed;
      if (m.rng.state) m.rng.state.a = rng | 0;
      m.time = time;
      m.timeLeft = timeLeft;
      m.scores = [sc0, sc1];
      m.points = [pt0, pt1];
      m.wind = [wx, wz];
      m.nextStrike = nextStrike;
      m.strikeTeam = strikeTeam;
      m.nextFireId = nextFireId;
      m.nextRespawnId = nextRespawnId;
      m.nextCraterId = nextCraterId;
      m.nextTowerId = nextTowerId;
      m.nextMiniFishId = nextMiniFishId;
      m.nextHealFlagId = nextHealFlagId;
      m.nextHealPickupId = nextHealPickupId;
      m.planCd = [planCd0, planCd1];
      m.overtime = overtime;
      m.over = over;
      m.crownHolder = crownHolder;
      m.weather = weather;
      m.brains = brains;
      m.dominance = { team: domTeam, timer: domTimer, peakLead: domPeak };
      m.horde = horde;

      for (let i = 0; i < players.length; i++) {
        const p = m.players[i];
        const s = players[i];
        const def = ANIMALS[s.defId];
        if (!def || p.team !== s.team) return false;
        p.def = def;
        p.cpu = s.cpu;
        p.x = s.x;
        p.y = s.y;
        p.z = s.z;
        p.heading = s.heading;
        p.speed = s.speed;
        p.vy = s.vy;
        p.kx = s.kx;
        p.kz = s.kz;
        p.onSurface = s.onSurface;
        p.medium = s.medium;
        p.floatLeft = s.floatLeft;
        p.jumpWasHeld = s.jumpWasHeld;
        p.stun = s.stun;
        p.throwCd = s.throwCd;
        p.grabCd = s.grabCd;
        p.carrying = s.carrying;
        p.score = s.score;
        p.diving = s.diving;
        p.breath = s.breath;
        p.diveCd = s.diveCd;
        p.item = s.item;
        p.shieldT = s.shieldT;
        p.starT = s.starT;
        p.turboT = s.turboT;
        p.itemHeld = s.itemHeld;
        p.hp = s.hp;
        p.maxHp = s.maxHp;
        p.healCd = s.healCd;
        p.out = s.out;
        p.medic = isMedicAnimal(def.id);
        p.medicCd = s.medicCd;
        p.role = s.role;
        p.job = s.job;
        p.jobTarget = s.jobTarget;
        p.lane = s.lane;
        p.sx = s.sx;
        p.sz = s.sz;
        p.burnCd = s.burnCd;
        p.bombCd = s.bombCd;
        p.streak = s.streak;
        p.bestStreak = s.bestStreak;
        p.multi = s.multi;
        p.kos = s.kos;
        p.outs = s.outs;
        p.multiT = s.multiT;
        p.heat = s.heat;
        p.overheat = s.overheat;
        p.gunCd = s.gunCd;
        p.firing = s.firing;
        p.stings = s.stings;
        p.stingT = s.stingT;
        p.decoy = s.decoy;
        p.weave = s.weave;
        p.pressed = s.pressed;
        p.foe = s.foe;
        p.thinkCd = s.thinkCd;
        p.goalX = s.goalX;
        p.goalZ = s.goalZ;
        p.assists = s.assists;
        p.damageLog = s.damageLog;
        p.hopWindowT = s.hopWindowT;
        p.hopChain = s.hopChain;
        p.hopBoostT = s.hopBoostT;
        p.specialCd = s.specialCd;
        p.buffT = s.buffT;
        p.bashT = s.bashT;
        p.smgBurst = s.smgBurst;
        p.smgTick = s.smgTick;
        p.celebrateT = s.celebrateT;
        p.towerCd = s.towerCd;
        p.downed = s.downed;
        p.reviveT = s.reviveT;
        p.reviver = s.reviver;
        p.killedBy = s.killedBy;
        p.conquestRole = s.conquestRole;
        p.spawnTarget = s.spawnTarget;
        p.glideDiveT = s.glideDiveT;
        p.crownBuffT = s.crownBuffT;
        p.healTarget = s.healTarget;
        p.healTick = s.healTick;
        p.diveWasHeld = s.diveWasHeld;
        p.leaping = s.leaping;
        p.gunMode = s.gunMode;
        p.nukeKills = s.nukeKills;
        p.nukeT = s.nukeT;
        // Reconstruct stable personality traits deterministically from match seed, then overlay live state.
        const teamSlot = p.team === 0 ? p.id : Math.max(0, p.id - Math.floor(m.players.length / 2));
        const mind = createBotMind(seed, p.id, def.style, teamSlot, p.team);
        mind.mood = s.mindMood;
        mind.intent = s.mindIntent;
        mind.intentTarget = s.mindTarget;
        mind.intentTimer = s.mindTimer;
        mind.flankSide = s.mindFlank;
        mind.grudgeId = s.mindGrudgeId;
        mind.grudgeT = s.mindGrudgeT;
        mind.momentum = s.mindMomentum;
        mind.streak = s.streak;
        mind.seed = s.mindSeed;
        p.mind = mind;
      }
      assignUniqueHandles(seed, m.players);

      for (let i = 0; i < flags.length; i++) Object.assign(m.flags[i], flags[i]);
      for (let i = 0; i < stationCds.length; i++) m.stations[i].cd = stationCds[i];
      m.fires = fires;
      m.respawns = respawns;
      m.strikes = strikes;
      for (let i = 0; i < cfSaved.length; i++) {
        m.controlFlags[i].owner = cfSaved[i].owner;
        m.controlFlags[i].progress = cfSaved[i].progress;
        m.controlFlags[i].contested = cfSaved[i].contested;
        m.controlFlags[i].capCount[0] = cfSaved[i].cap0;
        m.controlFlags[i].capCount[1] = cfSaved[i].cap1;
      }
      for (let i = 0; i < blSaved.length; i++) {
        m.buildings[i].hp = blSaved[i].hp;
        m.buildings[i].state = blSaved[i].state;
      }
      m.towers = towers;
      m.craters = craters;
      m.miniFish = miniFish;
      m.healFlags = healFlags;
      m.healPickups = healPickups;
      m.turn = [];
      m.turnBack = [...m.players].reverse();
      m.events = [];
      return true;
    },
  };
}
