/**
 * Snapshot state sent from host to guests (~20 Hz) and applied directly in
 * canonical world coordinates (no View flipping). Presentation layers (world,
 * main, hud) render each player's own team as Blue and own homeland at the
 * bottom of the minimap purely in UI/camera space.
 */
import { ANIMAL_IDS, flies, isMedicAnimal } from "../animals";
import { craftDef, stowCraft } from "../carrier";
import { ITEMS, type ItemKind, type Match, type Player, type StrykerPhase, type Team, setAnimal, tune, wallHp, wrapAngle } from "../sim";
import { COP, isPatrol } from "../patrol";
import { SLED, hunched, isSled } from "../sled";
import { STEALTH, cloaked } from "../stealth";

export const STRYKER_PHASES: readonly StrykerPhase[] = ["moving", "deploying", "scanning", "firing", "packing", "flipping"];

export const ITEM_IDS = Object.keys(ITEMS) as ItemKind[];

/** Numbers per player in Snap.P. */
export const PN = 16;
/** Numbers per flag in Snap.F. */
export const FN = 9;
/** Numbers per shot in Snap.X. */
export const XN = 13;
/** Numbers per control flag in Snap.cf. */
export const CFN = 5;
/** Numbers per building in Snap.bl. */
export const BLN = 2;
/** Numbers per rocket tower in Snap.tw. */
export const TWN = 8;
/** Numbers per crater in Snap.cr. */
export const CRN = 6;
/** Numbers per mini fish escort in Snap.mf. */
export const MFN = 9;
/** Numbers per Shark Carrier out flying (see Snap.cv). */
export const CVN = 8;
/** Numbers per teammate in a Stealth Eagle's talons (see Snap.lf). */
export const LFN = 4;
/** Numbers per Axolotl healing flag in Snap.hf. */
export const HFN = 10;
/** Numbers per Axolotl heal pickup in Snap.hp. */
export const HPN = 7;
/** Numbers per patch of ice in Snap.ic, and per snowflake in Snap.fk. */
export const SNOWN = 6;
/** Numbers per rider on a grapple's line in Snap.hk, per one spinning out in Snap.su, per marked one in Snap.mk, and per strip of spikes in Snap.sk. */
export const HKN = 3;
export const SUN = 2;
export const MKN = 2;
export const SKN = 7;
/** Numbers per active heal beam pair in Snap.hb. */
export const HBN = 2;

export interface Snap {
  /** Host match time, seconds. */
  t: number;
  tl: number;
  sc: [number, number];
  pt: [number, number];
  ot: 0 | 1;
  ov: 0 | 1;
  w: [number, number];
  P: number[];
  F: number[];
  X: number[];
  R: number[];
  S: number[];
  K: number[];
  /** Scoreboard: [kos, outs, streak, assists] (4 per player) or legacy 3 per player. */
  B?: number[];
  /** Each player's ride, as an index into ANIMAL_IDS (-1 unknown). */
  rd?: number[];
  /** Conquest control flags: [owner, progress, contested, cap0, cap1] per flag. */
  cf?: number[];
  /** Destructible buildings: [hp, stateCode] per building. */
  bl?: number[];
  /** Conquest mini rocket towers: [id, owner, team, x, y, z, hp, yaw] per tower. */
  tw?: number[];
  /** Lightning craters: [id, x, y, z, r, itemIdx] per crater. */
  cr?: number[];
  /** Conquest dominance countdown: [team, timer, peakLead]. */
  dom?: [number, number, number];
  /** Horde wave state: [wave, maxWaves, teamSize, enemyCap, toSpawn, active, breakT, waveTotal, waveDefeated]. */
  ho?: number[];
  /** Kill-leader crown holder player id, or -1. */
  crown?: number;
  /** Glide Fish orbiting mini-fish escorts: [id, owner, team, slot, x, y, z, hp, life]. */
  mf?: number[];
  /** Axolotl healing flags: [id, owner, team, x, y, z, radius, life, shieldT, hitsLeft]. */
  hf?: number[];
  /** Axolotl heal pickups: [id, owner, team, x, y, z, life]. */
  hp?: number[];
  /** Active Axolotl heal beams: [healerId, targetId] pairs. */
  hb?: number[];
  /** Cow-Piloted Stryker Juggernaut Boss state array. */
  st?: number[];
  /** Hot Zone while warning or live: [active, sector, warnT, timer, x, z, flagIdx]. */
  hz?: number[];
  /** Shark Carriers out flying: [id, craft, shipX, shipZ, shipH, shipHp, shipMax, launchT] each. */
  cv?: number[];
  /** Teammates in a Stealth Eagle's talons: [id, the plane's id, liftSeat, liftT (up to a second)] each. */
  lf?: number[];
  /** The Sled Penguins' patches of ice, and their snowflakes: [id, owner, team, x, z, until (match time)] each. */
  ic?: number[];
  fk?: number[];
  /**
   * What the Patrol Pythons are up to: [id, by, seconds left] for each rider on one's line; [id, seconds left] for each
   * spinning out; [id, seconds left] for each marked (a phone is only told of those its own team has marked); and
   * [id, owner, team, x, z, yaw, until (match time)] for each strip of spikes.
   */
  hk?: number[];
  su?: number[];
  mk?: number[];
  sk?: number[];
  /** Binary delta sequence id (set by binary codec). */
  seq?: number;
  /** Last input sequence acknowledged by the host for this recipient. */
  a?: number;
  /** Recipient's own player state in full for client-side prediction reconciliation. */
  me?: Partial<Record<MeKey, unknown>>;
}

/** A stand-in for "held a moment", for an aiming flag sent as one bit. */
const STEP_SHOWN = 0.05;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function playerBits(p: Player): number {
  return (
    (p.onSurface ? 1 : 0) |
    (p.diving ? 2 : 0) |
    (p.medium === "water" ? 4 : 0) |
    (p.medium === "air" ? 8 : 0) |
    (p.medic ? 16 : 0) |
    (p.cpu ? 32 : 0) |
    (p.downed ? 64 : 0) |
    (p.celebrateT > 0 ? 128 : 0) |
    (p.buffT > 0 ? 256 : 0) |
    (p.reviveT > 0 ? 512 : 0) |
    (p.crownBuffT > 0 ? 1024 : 0) |
    // The Glide Fish's water dive; and a Patrol Python cruising.
    (p.glideDiveT > 0 || p.cruiseOn ? 2048 : 0) |
    // A plane boosting; and on the ground, where nothing does, sliding into cover with a teammate's wall taking its hits.
    (p.boostOn || (p.coverGoT > 0 && p.coverSafeT > 0) ? 4096 : 0) |
    // The Mammoth's blade or the Mech Frog's shield, up.
    (p.bladeOn || p.guardOn ? 8192 : 0) |
    // Aiming a cannon; and a Patrol Python with its grapple coming down.
    (p.scopeT > 0 || p.snipeQueued || (isPatrol(p) && p.pursuit && p.lockHoldT > 0) ? 16384 : 0) |
    (p.aaShots > 0 ? 32768 : 0) |
    (p.smokeT > 0 ? 65536 : 0) |
    (p.flareT > 0 ? 131072 : 0) |
    // The Mech Frog in its frog form; and on a Stealth Eagle, which has no such thing, its cloak, on a Sled Penguin its
    // tuck, and on a Patrol Python its camouflage.
    (p.leaping || cloaked(p) || hunched(p) ? 262144 : 0) |
    // The Night Bat's bomber: on its sniping gun, on a nuke run, tilted over its belly turret. (A Patrol Python: in pursuit.)
    (p.gunMode === 1 || p.pursuit ? 524288 : 0) |
    (p.nukeT > 0 ? 1048576 : 0) |
    (p.tiltT > 0 && p.gunMode === 0 ? 2097152 : 0) |
    // Its sniping gun is out of its right side.
    (p.gunMode === 1 && p.closeYaw < 0 ? 4194304 : 0) |
    // Knocked over onto its side by the Big Rig Duck's grill. (The last of the 24 bits these travel in: see codec.ts.)
    (p.tipT > 0 ? 8388608 : 0)
  );
}

export function encodeSnap(m: Match): Snap {
  const P: number[] = [];
  const B: number[] = [];
  const rd: number[] = [];
  for (const p of m.players) {
    B.push(p.kos, p.outs, p.streak, p.assists);
    rd.push(ANIMAL_IDS.indexOf(p.def.id));
    P.push(
      r2(p.x),
      r2(p.y),
      r2(p.z),
      r3(p.heading),
      r2(p.speed),
      r2(p.vy),
      playerBits(p),
      p.carrying,
      r1(p.stun),
      r1(p.out),
      r1(p.hp),
      p.item ? ITEM_IDS.indexOf(p.item) : -1,
      r1(p.shieldT),
      r1(p.starT),
      r1(p.turboT),
      p.score,
    );
  }
  const F: number[] = [];
  for (const f of m.flags) {
    F.push(f.state === "home" ? 0 : f.state === "carried" ? 1 : 2, r2(f.x), r2(f.y), r2(f.z), f.carrier, f.team, f.base, f.slot, r1(f.timer));
  }
  const X: number[] = [];
  for (const f of m.fires) {
    X.push(
      f.id,
      f.owner,
      f.team,
      r2(f.x),
      r2(f.y),
      r2(f.z),
      r2(f.vx),
      r2(f.vy),
      r2(f.vz),
      (f.bomb || f.style === "bigshot" ? 1 : 0) | (f.confetti ? 2 : 0) | (f.skidding || f.style === "snowball" ? 4 : 0) | (f.healCluster || f.style === "snowball" ? 8 : 0) | (f.style === "minirocket" || f.style === "sniper" || f.style === "grenade" || f.style === "net" || f.style === "groundmissile" || f.style === "bigshot" || f.style === "bomblet" || f.style === "rain" ? 16 : 0) | (f.style === "tracer" || f.style === "sniper" || f.style === "heavy" || f.style === "groundmissile" || f.style === "bigshot" || f.style === "mortar" || f.style === "rigrocket" || f.style === "rain" ? 32 : 0) | (f.style === "jetmissile" || f.style === "heavy" || f.style === "net" || f.style === "groundmissile" || f.style === "nuke" || f.style === "rigrocket" || f.style === "bomblet" || f.style === "rain" ? 64 : 0),
      f.homing ?? -1,
      f.seek ?? -1,
      r2(f.life),
    );
  }
  const R: number[] = [];
  for (const r of m.respawns) R.push(r.id, r.team, r.owner, r2(r.x), r2(r.z));
  const K: number[] = [];
  for (const s of m.strikes) K.push(r2(s.x), r2(s.z), r2(s.t));

  const snap: Snap = {
    t: r3(m.time),
    tl: r2(m.timeLeft),
    sc: [m.scores[0], m.scores[1]],
    pt: [r2(m.points[0]), r2(m.points[1])],
    ot: m.overtime ? 1 : 0,
    ov: m.over ? 1 : 0,
    w: [r2(m.wind[0]), r2(m.wind[1])],
    P,
    F,
    X,
    R,
    S: m.stations.map((s) => r1(s.cd)),
    K,
    B,
    rd,
    crown: m.crownHolder,
  };

  if (m.controlFlags.length) {
    const cf: number[] = [];
    for (const c of m.controlFlags) cf.push(c.owner, r3(c.progress), c.contested ? 1 : 0, c.capCount[0], c.capCount[1]);
    snap.cf = cf;
    snap.dom = [m.dominance.team, r2(m.dominance.timer), r2(m.dominance.peakLead)];
  }
  if (m.buildings.length) {
    const bl: number[] = [];
    for (const b of m.buildings) bl.push(r1(b.hp), b.state === "intact" ? 0 : b.state === "damaged" ? 1 : 2);
    snap.bl = bl;
  }
  if (m.towers.length) {
    const tw: number[] = [];
    for (const t of m.towers) tw.push(t.id, t.owner, t.team, r2(t.x), r2(t.y), r2(t.z), r1(t.hp), r3(t.yaw));
    snap.tw = tw;
  }
  if (m.craters.length) {
    const cr: number[] = [];
    for (const c of m.craters) cr.push(c.id, r2(c.x), r2(c.y), r2(c.z), r2(c.r), c.item ? ITEM_IDS.indexOf(c.item) : -1);
    snap.cr = cr;
  }
  if (m.horde) {
    const h = m.horde;
    snap.ho = [h.wave, h.maxWaves, h.teamSize, h.enemyCap, h.toSpawn, h.active, r2(h.breakT), h.waveTotal, h.waveDefeated];
  }
  if (m.miniFish.length) {
    const mf: number[] = [];
    for (const f of m.miniFish) mf.push(f.id, f.owner, f.team, f.slot, r2(f.x), r2(f.y), r2(f.z), r1(f.hp), r1(f.life));
    snap.mf = mf;
  }
  if (m.healFlags.length) {
    const hf: number[] = [];
    for (const f of m.healFlags) hf.push(f.id, f.owner, f.team, r2(f.x), r2(f.y), r2(f.z), r1(f.radius), r1(f.life), r2(f.shieldT), f.hitsLeft);
    snap.hf = hf;
  }
  if (m.healPickups.length) {
    const hp: number[] = [];
    for (const pk of m.healPickups) hp.push(pk.id, pk.owner, pk.team, r2(pk.x), r2(pk.y), r2(pk.z), r1(pk.life));
    snap.hp = hp;
  }
  const hb: number[] = [];
  for (const p of m.players) {
    if (p.healTarget >= 0 && p.out <= 0) hb.push(p.id, p.healTarget);
  }
  if (hb.length) snap.hb = hb;
  if (m.stryker && m.stryker.active) {
    const s = m.stryker;
    const phaseIdx = Math.max(0, STRYKER_PHASES.indexOf(s.phase));
    const nLocks = Math.min(3, s.lockIds.length);
    const stArr = [
      s.team,
      s.flips,
      r2(s.x),
      r2(s.y),
      r2(s.z),
      r3(s.heading),
      r2(s.speed),
      r1(s.hp),
      r1(s.maxHp),
      phaseIdx,
      r2(s.phaseT),
      r3(s.outriggerK),
      r3(s.launcherK),
      r3(s.scanYaw),
      r3(s.mgYaw),
      r3(s.mgPitch),
      s.goalFlag,
      r2(s.hitT),
      nLocks,
    ];
    for (let i = 0; i < nLocks; i++) stArr.push(s.lockIds[i]);
    for (let i = 0; i < nLocks; i++) stArr.push(r2(s.lockTs[i] ?? 0));
    snap.st = stArr;
  }
  const cv: number[] = [];
  for (const p of m.players) if (p.craft > 0) cv.push(p.id, p.craft, r2(p.shipX), r2(p.shipZ), r3(p.shipH), r1(p.shipHp), r1(p.shipMax), r2(p.launchT));
  if (cv.length) snap.cv = cv;
  const lf: number[] = [];
  for (const p of m.players) if (p.liftBy >= 0) lf.push(p.id, p.liftBy, p.liftSeat, r2(Math.min(1, p.liftT)));
  if (lf.length) snap.lf = lf;
  if (m.ices.length) snap.ic = m.ices.flatMap((c) => [c.id, c.owner, c.team, r2(c.x), r2(c.z), r1(c.until)]);
  if (m.flakes.length) snap.fk = m.flakes.flatMap((f) => [f.id, f.owner, f.team, r2(f.x), r2(f.z), r1(f.until)]);
  const cops = patrolLists(m);
  if (cops.hk.length) snap.hk = cops.hk;
  if (cops.su.length) snap.su = cops.su;
  if (cops.mk.length) snap.mk = cops.mk;
  if (m.spikes.length) snap.sk = m.spikes.flatMap((s) => [s.id, s.owner, s.team, r2(s.x), r2(s.z), r3(s.yaw), r1(s.until)]);
  return snap;
}

/** Who's on a line, spinning out or marked now. `team` leaves out those marked for the other team to see. */
export function patrolLists(m: Match, team?: Team): { hk: number[]; su: number[]; mk: number[] } {
  const hk: number[] = [];
  const su: number[] = [];
  const mk: number[] = [];
  for (const p of m.players) {
    if (p.out > 0) continue;
    if (p.hookBy >= 0) hk.push(p.id, p.hookBy, r2(p.hookT));
    if (p.spunT > 0) su.push(p.id, r2(p.spunT));
    if (p.markT > 0 && p.team !== team) mk.push(p.id, r1(p.markT));
  }
  return { hk, su, mk };
}

/** Your own player, sent whole so your client can predict ahead of the host cleanly. */
export const ME_KEYS = [
  "x",
  "y",
  "z",
  "heading",
  "speed",
  "vy",
  "kx",
  "kz",
  "onSurface",
  "medium",
  "floatLeft",
  "jumpWasHeld",
  "stun",
  "diving",
  "breath",
  "diveCd",
  "sx",
  "sz",
  "shieldT",
  "starT",
  "turboT",
  "out",
  "hp",
  "maxHp",
  "healCd",
  "item",
  "itemHeld",
  "throwCd",
  "grabCd",
  "medicCd",
  "bombCd",
  "streak",
  "bestStreak",
  "kos",
  "outs",
  "assists",
  "heat",
  "overheat",
  "gunCd",
  "stings",
  "stingT",
  "burnCd",
  "carrying",
  "score",
  "medic",
  "hopWindowT",
  "hopChain",
  "hopBoostT",
  "specialCd",
  "buffT",
  "bashT",
  "leaping",
  "morphT",
  "swings",
  "swingT",
  "smashT",
  "bladeHp",
  "bladeBroken",
  "bladeMendT",
  "smgBurst",
  "smgTick",
  "celebrateT",
  "towerCd",
  "downed",
  "reviveT",
  "reviver",
  "spawnTarget",
  "glideDiveT",
  "crownBuffT",
  "revengeBuffT",
  "healTarget",
  "healTick",
  "diveWasHeld",
  "lockTarget",
  "lockT",
  "lockHoldT",
  "scopeT",
  "snipeQueued",
  "aimPitch",
  "smokeT",
  "smokeX",
  "smokeZ",
  "flareT",
  "rocketShots",
  "aaShots",
  "aaUp",
  "aaGap",
  "gunMode",
  "snipeN",
  "tiltT",
  "nukeKills",
  "nukeT",
  "closeYaw",
  "closePitch",
  "craft",
  "launchT",
  "recallT",
  "shipX",
  "shipZ",
  "shipH",
  "shipHp",
  "shipMax",
  "hornCd",
  "tipT",
  "clipA",
  "clipB",
  "reloadT",
  "quietT",
  "showT",
  "liftBy",
  "liftSeat",
  "liftT",
  "liftCd",
  "rushT",
  "chillT",
  "slipT",
  "icy",
  "gunsT",
  "gunsTap",
  "pursuit",
  "cruiseOn",
  "stillT",
  "spikeCd",
  "hookOn",
  "draftT",
  "hookBy",
  "hookT",
  "spunT",
] as const satisfies ReadonlyArray<keyof Player>;
export type MeKey = (typeof ME_KEYS)[number];

export function encodeMe(p: Player): Partial<Record<MeKey, unknown>> {
  const out: Partial<Record<MeKey, unknown>> = {};
  for (const k of ME_KEYS) out[k] = p[k];
  return out;
}

/** Puts your authoritative player state directly into `local.players[local.localPlayerId]`. */
export function applyMe(local: Match, me: Partial<Record<MeKey, unknown>>): void {
  const p = local.players[local.localPlayerId];
  if (!p) return;
  for (const k of ME_KEYS) {
    const v = me[k];
    if (v === undefined) continue;
    if (typeof v === "number" && !Number.isFinite(v)) continue;
    (p as unknown as Record<string, unknown>)[k] = v;
  }
  if (p.def.id === "shark") p.def = craftDef(p.craft);
  // A whole blade or shield is sent as just that.
  if (me.bladeHp === undefined && me.bladeMendT === 0) p.bladeHp = wallHp(p.def);
  p.medic = isMedicAnimal(p.def.id);
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function lerpAngle(a: number, b: number, k: number): number {
  return a + wrapAngle(b - a) * k;
}

/**
 * Applies interpolated canonical snapshot state between `a` and `b` at factor `k` (0..1)
 * directly into `local`. `skip` leaves one player's predicted kinematics untouched.
 */
export function applySnap(local: Match, a: Snap, b: Snap, k: number, skip = -1): void {
  const n = local.players.length;
  if (b.P.length !== n * PN || a.P.length !== b.P.length) return;
  const out = new Map<number, number>();
  if (b.cv) for (let o = 0; o + CVN <= b.cv.length; o += CVN) out.set(b.cv[o], o);
  const up = new Map<number, number>();
  if (b.lf) for (let o = 0; o + LFN <= b.lf.length; o += LFN) up.set(b.lf[o], o);
  for (const p of local.players) {
    p.markT = 0;
    if (p.id === skip) continue;
    p.hookBy = p.hookOn = -1;
    p.hookT = p.spunT = 0;
  }
  if (b.mk) for (let o = 0; o + MKN <= b.mk.length; o += MKN) if (b.mk[o] < n) local.players[b.mk[o]].markT = b.mk[o + 1];
  if (b.su) for (let o = 0; o + SUN <= b.su.length; o += SUN) if (b.su[o] < n && b.su[o] !== skip) local.players[b.su[o]].spunT = b.su[o + 1];
  if (b.hk) {
    for (let o = 0; o + HKN <= b.hk.length; o += HKN) {
      const [id, by, left] = b.hk.slice(o, o + HKN);
      if (id >= n || by >= n) continue;
      if (id !== skip) {
        local.players[id].hookBy = by;
        local.players[id].hookT = left;
      }
      if (by !== skip) local.players[by].hookOn = id;
    }
  }
  const bStride = b.B ? (b.B.length === n * 4 ? 4 : b.B.length === n * 3 ? 3 : 0) : 0;
  for (let h = 0; h < n; h++) {
    const p = local.players[h];
    const o = h * PN;
    const B = b.P;
    const A = a.P;
    const bits = B[o + 6];
    p.cpu = (bits & 32) !== 0;
    // A rider who changed animal on the host (a bot's swap, or a "Change character" pick) changes here too.
    const ride = b.rd?.[h];
    if (ride !== undefined && ride >= 0 && ANIMAL_IDS[ride] && ANIMAL_IDS[ride] !== p.def.id) setAnimal(p, ANIMAL_IDS[ride]);
    p.medic = isMedicAnimal(p.def.id);
    p.score = B[o + 15];
    p.item = B[o + 11] >= 0 ? (ITEM_IDS[B[o + 11]] ?? null) : null;
    if (bStride > 0 && b.B) {
      p.kos = b.B[h * bStride];
      p.outs = b.B[h * bStride + 1];
      p.streak = b.B[h * bStride + 2];
      if (bStride === 4) p.assists = b.B[h * 4 + 3];
    }
    if (p.id === skip) continue;
    // A Shark Carrier: what it has out flying, and its ship at anchor (your own comes with your own state).
    if (p.def.id === "shark") {
      const at = out.get(h);
      if (at !== undefined && b.cv) {
        p.craft = b.cv[at + 1];
        p.shipX = b.cv[at + 2];
        p.shipZ = b.cv[at + 3];
        p.shipH = b.cv[at + 4];
        p.shipHp = b.cv[at + 5];
        p.shipMax = b.cv[at + 6];
        p.launchT = b.cv[at + 7];
        p.def = craftDef(p.craft);
        p.maxHp = p.def.hearts ?? p.shipMax;
      } else if (p.craft > 0) stowCraft(p);
    }
    // A jump across the island (a respawn) snaps instead of sliding.
    // (So does a Patrol Python coming out of hiding: till then a rival's phone had it far under the sea.)
    const far = Math.abs(A[o] - B[o]) + Math.abs(A[o + 2] - B[o + 2]) > 6 || (isPatrol(p) && Math.abs(A[o + 1] - B[o + 1]) > 20);
    const kk = far ? 1 : k;
    p.x = lerp(A[o], B[o], kk);
    p.y = lerp(A[o + 1], B[o + 1], kk);
    p.z = lerp(A[o + 2], B[o + 2], kk);
    p.heading = lerpAngle(A[o + 3], B[o + 3], kk);
    p.speed = lerp(A[o + 4], B[o + 4], kk);
    p.vy = B[o + 5];
    p.onSurface = (bits & 1) !== 0;
    p.diving = (bits & 2) !== 0;
    p.medium = bits & 8 ? "air" : bits & 4 ? "water" : "land";
    p.downed = (bits & 64) !== 0;
    p.celebrateT = (bits & 128) !== 0 ? Math.max(p.celebrateT, 0.35) : 0;
    p.buffT = (bits & 256) !== 0 ? Math.max(p.buffT, 0.3) : 0;
    p.reviveT = (bits & 512) !== 0 ? Math.max(p.reviveT, 0.25) : 0;
    p.crownBuffT = (bits & 1024) !== 0 ? Math.max(p.crownBuffT, 0.3) : 0;
    const cop = isPatrol(p);
    p.glideDiveT = (bits & 2048) !== 0 && !cop ? Math.max(p.glideDiveT, 0.3) : 0;
    p.cruiseOn = (bits & 2048) !== 0 && cop;
    p.boostOn = (bits & 4096) !== 0 && flies(p.def);
    p.coverSafeT = (bits & 4096) !== 0 && !flies(p.def) ? Math.max(p.coverSafeT, STEP_SHOWN) : 0;
    p.bladeOn = (bits & 8192) !== 0 && !p.def.leapForm;
    p.guardOn = (bits & 8192) !== 0 && !!p.def.leapForm;
    // Tank Turtle: aiming, turret up, and a smoke screen laid where it stood when it first showed.
    p.scopeT = (bits & 16384) !== 0 && !cop ? Math.max(p.scopeT, STEP_SHOWN) : 0;
    if (cop) p.lockHoldT = (bits & 16384) !== 0 ? Math.max(p.lockHoldT, STEP_SHOWN) : 0;
    p.aaShots = (bits & 32768) !== 0 ? Math.max(p.aaShots, 1) : 0;
    if ((bits & 65536) !== 0) {
      if (p.smokeT <= 0) {
        p.smokeX = p.x;
        p.smokeZ = p.z;
      }
      p.smokeT = Math.max(p.smokeT, 0.3);
    } else p.smokeT = 0;
    p.flareT = (bits & 131072) !== 0 ? Math.max(p.flareT, 0.3) : 0;
    p.leaping = (bits & 262144) !== 0 && !!p.def.leapForm;
    if (p.def.weapon === "gatling") p.quietT = (bits & 262144) !== 0 ? STEALTH.cloakAfter : 0;
    else if (isSled(p)) p.quietT = (bits & 262144) !== 0 ? SLED.calm : 0;
    p.stillT = (bits & 262144) !== 0 && cop ? Math.max(p.stillT, COP.still) : 0;
    p.pursuit = (bits & 524288) !== 0 && cop;
    p.gunMode = (bits & 524288) !== 0 && !cop ? 1 : 0;
    if (p.gunMode === 1) {
      // Which side it's sniping out of, and about where that gun points.
      p.closeYaw = (bits & 4194304) !== 0 ? -Math.PI / 2 : Math.PI / 2;
      p.aimPitch = -tune.snipeDown;
    }
    p.nukeT = (bits & 1048576) !== 0 ? Math.max(p.nukeT, 0.3) : 0;
    p.tiltT = (bits & 2097152) !== 0 ? Math.max(p.tiltT, 0.3) : 0;
    p.healTarget = -1;
    const held = up.get(h);
    p.liftBy = held !== undefined && b.lf && b.lf[held + 1] < n ? b.lf[held + 1] : -1;
    if (p.liftBy >= 0 && b.lf) {
      p.liftSeat = b.lf[held! + 2];
      p.liftT = b.lf[held! + 3];
    }
    p.carrying = B[o + 7];
    p.stun = B[o + 8];
    p.tipT = (bits & 8388608) !== 0 ? Math.max(p.stun, 0.1) : 0;
    p.out = B[o + 9];
    p.hp = B[o + 10];
    p.shieldT = B[o + 12];
    p.starT = B[o + 13];
    p.turboT = B[o + 14];
  }

  for (let h = 0; h < local.flags.length && (h + 1) * FN <= b.F.length; h++) {
    const f = local.flags[h];
    const o = h * FN;
    const B = b.F;
    const A = a.F.length === b.F.length ? a.F : b.F;
    const state = B[o];
    f.state = state === 0 ? "home" : state === 1 ? "carried" : "dropped";
    const kk = A[o] === state ? k : 1;
    f.x = lerp(A[o + 1], B[o + 1], kk);
    f.y = lerp(A[o + 2], B[o + 2], kk);
    f.z = lerp(A[o + 3], B[o + 3], kk);
    f.carrier = B[o + 4];
    f.team = B[o + 5] as Team;
    f.base = B[o + 6];
    f.slot = B[o + 7];
    f.timer = B[o + 8];
    // A carried flag rides its carrier wherever this client draws them.
    if (f.state === "carried" && f.carrier >= 0 && f.carrier < n) {
      const c = local.players[f.carrier];
      f.x = c.x;
      f.y = c.y;
      f.z = c.z;
    }
  }

  // Shots: interpolate matched ids between snapshots; new ones start at B.
  const before = new Map<number, number>();
  for (let o = 0; o + XN <= a.X.length; o += XN) before.set(a.X[o], o);
  local.fires.length = 0;
  for (let o = 0; o + XN <= b.X.length; o += XN) {
    const B = b.X;
    const ao = before.get(B[o]);
    const A = ao === undefined ? B : a.X;
    const at = ao === undefined ? o : ao;
    const bits = B[o + 9];
    local.fires.push({
      id: B[o],
      owner: B[o + 1],
      team: B[o + 2] as Team,
      x: lerp(A[at + 3], B[o + 3], k),
      y: lerp(A[at + 4], B[o + 4], k),
      z: lerp(A[at + 5], B[o + 5], k),
      vx: B[o + 6],
      vy: B[o + 7],
      vz: B[o + 8],
      bomb: (bits & 1) !== 0 && (bits & 113) !== 49,
      confetti: (bits & 2) !== 0,
      skidding: (bits & 12) === 4,
      healCluster: (bits & 12) === 8,
      // Paired bits distinguish special shots: groundmissile (16|32|64), sniper (16|32), heavy (32|64), helicopter net (16|64), grenade (1|16), the big shell (1|16|32), nuke (1|64), the Shark Carrier's shell (1|32), the Big Rig Duck's rocket (1|32|64) and its bomblets (1|16|64), the Stealth Eagle's little bombs (1|16|32|64), the Sled Penguin's snowball (4|8).
      style: (bits & 12) === 12 ? "snowball" : (bits & 8) !== 0 ? "healbomb" : (bits & 113) === 33 ? "mortar" : (bits & 113) === 49 ? "bigshot" : (bits & 113) === 65 ? "nuke" : (bits & 113) === 97 ? "rigrocket" : (bits & 113) === 81 ? "bomblet" : (bits & 113) === 113 ? "rain" : (bits & 17) === 17 ? "grenade" : (bits & 112) === 112 ? "groundmissile" : (bits & 112) === 80 ? "net" : (bits & 48) === 48 ? "sniper" : (bits & 96) === 96 ? "heavy" : (bits & 16) !== 0 ? "minirocket" : (bits & 32) !== 0 ? "tracer" : (bits & 64) !== 0 ? "jetmissile" : undefined,
      homing: B[o + 10] >= 0 ? B[o + 10] : -1,
      seek: B[o + 11] >= 0 ? B[o + 11] : undefined,
      life: B[o + 12],
    });
  }

  local.respawns.length = 0;
  for (let o = 0; o + 5 <= b.R.length; o += 5) {
    local.respawns.push({ id: b.R[o], team: b.R[o + 1] as Team, owner: b.R[o + 2], x: b.R[o + 3], z: b.R[o + 4] });
  }
  b.S.forEach((cd, h) => {
    const s = local.stations[h];
    if (s) s.cd = cd;
  });
  local.strikes.length = 0;
  for (let o = 0; o + 3 <= b.K.length; o += 3) local.strikes.push({ x: b.K[o], z: b.K[o + 1], t: b.K[o + 2] });

  if (b.cf && local.controlFlags.length) {
    const acf = a.cf && a.cf.length === b.cf.length ? a.cf : b.cf;
    for (let i = 0; i < local.controlFlags.length && (i + 1) * CFN <= b.cf.length; i++) {
      const cf = local.controlFlags[i];
      const o = i * CFN;
      cf.owner = b.cf[o] as Team | -1;
      cf.progress = lerp(acf[o + 1], b.cf[o + 1], k);
      cf.contested = b.cf[o + 2] !== 0;
      cf.capCount[0] = b.cf[o + 3];
      cf.capCount[1] = b.cf[o + 4];
    }
  }
  if (b.bl && local.buildings.length) {
    for (let i = 0; i < local.buildings.length && (i + 1) * BLN <= b.bl.length; i++) {
      const bl = local.buildings[i];
      const o = i * BLN;
      bl.hp = b.bl[o] >= 0 ? b.bl[o] : bl.maxHp;
      bl.state = b.bl[o + 1] === 0 ? "intact" : b.bl[o + 1] === 1 ? "damaged" : "destroyed";
    }
  }
  if (b.tw !== undefined) {
    local.towers.length = 0;
    for (let o = 0; o + TWN <= b.tw.length; o += TWN) {
      local.towers.push({
        id: b.tw[o],
        owner: b.tw[o + 1],
        team: b.tw[o + 2] as Team,
        x: b.tw[o + 3],
        y: b.tw[o + 4],
        z: b.tw[o + 5],
        hp: b.tw[o + 6],
        fireCd: 0,
        yaw: b.tw[o + 7],
      });
    }
  }
  if (b.cr !== undefined) {
    local.craters.length = 0;
    for (let o = 0; o + CRN <= b.cr.length; o += CRN) {
      const itemIdx = b.cr[o + 5];
      local.craters.push({
        id: b.cr[o],
        x: b.cr[o + 1],
        y: b.cr[o + 2],
        z: b.cr[o + 3],
        r: b.cr[o + 4],
        item: itemIdx >= 0 ? (ITEM_IDS[itemIdx] ?? null) : null,
      });
    }
  }
  if (b.dom) {
    local.dominance.team = b.dom[0] as Team | -1;
    local.dominance.timer = b.dom[1];
    local.dominance.peakLead = b.dom[2];
  }
  if (b.ho && b.ho.length >= 9 && local.horde) {
    local.horde.wave = b.ho[0];
    local.horde.maxWaves = b.ho[1];
    local.horde.teamSize = b.ho[2];
    local.horde.enemyCap = b.ho[3];
    local.horde.toSpawn = b.ho[4];
    local.horde.active = b.ho[5];
    local.horde.breakT = b.ho[6];
    local.horde.waveTotal = b.ho[7];
    local.horde.waveDefeated = b.ho[8];
  }
  if (typeof b.crown === "number") local.crownHolder = b.crown;

  // Mini fish escorts (interpolate matched ids between snapshots).
  local.miniFish.length = 0;
  if (b.mf && b.mf.length >= MFN) {
    const prevMf = new Map<number, number>();
    if (a.mf) for (let o = 0; o + MFN <= a.mf.length; o += MFN) prevMf.set(a.mf[o], o);
    for (let o = 0; o + MFN <= b.mf.length; o += MFN) {
      const id = b.mf[o];
      const ao = prevMf.get(id);
      const A = ao !== undefined && a.mf ? a.mf : b.mf;
      const at = ao !== undefined ? ao : o;
      local.miniFish.push({
        id,
        owner: b.mf[o + 1],
        team: b.mf[o + 2] as Team,
        slot: b.mf[o + 3],
        x: lerp(A[at + 4], b.mf[o + 4], k),
        y: lerp(A[at + 5], b.mf[o + 5], k),
        z: lerp(A[at + 6], b.mf[o + 6], k),
        hp: b.mf[o + 7],
        life: b.mf[o + 8],
        fireCd: 0,
        angle: 0,
      });
    }
  }
  // Axolotl healing flags.
  local.healFlags.length = 0;
  if (b.hf && b.hf.length >= HFN) {
    for (let o = 0; o + HFN <= b.hf.length; o += HFN) {
      local.healFlags.push({
        id: b.hf[o],
        owner: b.hf[o + 1],
        team: b.hf[o + 2] as Team,
        x: b.hf[o + 3],
        y: b.hf[o + 4],
        z: b.hf[o + 5],
        radius: b.hf[o + 6],
        life: b.hf[o + 7],
        shieldT: b.hf[o + 8],
        hitsLeft: b.hf[o + 9],
        healTick: 0,
      });
    }
  }
  // Axolotl heal pickups.
  local.healPickups.length = 0;
  if (b.hp && b.hp.length >= HPN) {
    for (let o = 0; o + HPN <= b.hp.length; o += HPN) {
      local.healPickups.push({
        id: b.hp[o],
        owner: b.hp[o + 1],
        team: b.hp[o + 2] as Team,
        x: b.hp[o + 3],
        y: b.hp[o + 4],
        z: b.hp[o + 5],
        life: b.hp[o + 6],
      });
    }
  }
  // The Sled Penguins' ice and snowflakes: they lie on the ground, so only where is sent.
  local.ices.length = 0;
  if (b.ic) {
    for (let o = 0; o + SNOWN <= b.ic.length; o += SNOWN) {
      const [id, owner, team, x, z, until] = b.ic.slice(o, o + SNOWN);
      if (owner < n) local.ices.push({ id, owner, team: team as Team, x, y: local.field.surfaceAt(x, z), z, until });
    }
  }
  local.flakes.length = 0;
  if (b.fk) {
    for (let o = 0; o + SNOWN <= b.fk.length; o += SNOWN) {
      const [id, owner, team, x, z, until] = b.fk.slice(o, o + SNOWN);
      if (owner < n) local.flakes.push({ id, owner, team: team as Team, x, y: local.field.surfaceAt(x, z), z, until });
    }
  }
  // The Patrol Pythons' spikes lie on the ground too.
  local.spikes.length = 0;
  if (b.sk) {
    for (let o = 0; o + SKN <= b.sk.length; o += SKN) {
      const [id, owner, team, x, z, yaw, until] = b.sk.slice(o, o + SKN);
      if (owner < n) local.spikes.push({ id, owner, team: team as Team, x, y: local.field.surfaceAt(x, z), z, yaw, until });
    }
  }
  // Active Axolotl heal beams (for remote Axolotls; local player keeps authoritative me.healTarget).
  if (b.hb && b.hb.length >= HBN) {
    for (let o = 0; o + HBN <= b.hb.length; o += HBN) {
      const hid = b.hb[o];
      const tid = b.hb[o + 1];
      if (hid >= 0 && hid < n && hid !== skip) local.players[hid].healTarget = tid;
    }
  }
  // Cow-Piloted Stryker Juggernaut Boss (interpolate position, heading, outriggers, launchers, & turret).
  if (b.st && b.st.length >= 19) {
    const B = b.st;
    const A = a.st && a.st.length >= 19 ? a.st : B;
    const far = Math.abs(A[2] - B[2]) + Math.abs(A[4] - B[4]) > 8;
    const kk = far ? 1 : k;
    const nLocks = Math.max(0, Math.min(3, B[18] | 0));
    const lockIds: number[] = [];
    const lockTs: number[] = [];
    for (let i = 0; i < nLocks && 19 + nLocks + i < B.length; i++) {
      lockIds.push(B[19 + i]);
      lockTs.push(B[19 + nLocks + i]);
    }
    const phase = STRYKER_PHASES[B[9]] ?? "moving";
    if (!local.stryker) {
      local.stryker = {
        active: true,
        team: (B[0] ? 1 : 0) as Team,
        flips: B[1],
        x: lerp(A[2], B[2], kk),
        y: lerp(A[3], B[3], kk),
        z: lerp(A[4], B[4], kk),
        heading: lerpAngle(A[5], B[5], kk),
        speed: lerp(A[6], B[6], kk),
        hp: B[7],
        maxHp: B[8],
        phase,
        phaseT: B[10],
        outriggerK: lerp(A[11], B[11], kk),
        launcherK: lerp(A[12], B[12], kk),
        scanYaw: lerpAngle(A[13], B[13], kk),
        mgYaw: lerpAngle(A[14], B[14], kk),
        mgPitch: lerp(A[15], B[15], kk),
        mgCd: 0,
        salvoCd: 0,
        lockIds,
        lockTs,
        fireQueue: [],
        fireGapT: 0,
        goalFlag: B[16],
        hitT: B[17],
        noEnemyT: 0,
        stuckT: 0,
        lastX: B[2],
        lastZ: B[4],
      };
    } else {
      const s = local.stryker;
      s.active = true;
      s.team = (B[0] ? 1 : 0) as Team;
      s.flips = B[1];
      s.x = lerp(A[2], B[2], kk);
      s.y = lerp(A[3], B[3], kk);
      s.z = lerp(A[4], B[4], kk);
      s.heading = lerpAngle(A[5], B[5], kk);
      s.speed = lerp(A[6], B[6], kk);
      s.hp = B[7];
      s.maxHp = B[8];
      s.phase = phase;
      s.phaseT = B[10];
      s.outriggerK = lerp(A[11], B[11], kk);
      s.launcherK = lerp(A[12], B[12], kk);
      s.scanYaw = lerpAngle(A[13], B[13], kk);
      s.mgYaw = lerpAngle(A[14], B[14], kk);
      s.mgPitch = lerp(A[15], B[15], kk);
      s.goalFlag = B[16];
      s.hitT = B[17];
      s.lockIds = lockIds;
      s.lockTs = lockTs;
    }
  } else {
    local.stryker = null;
  }

  // Hot Zone: only the host runs it, so guests take where it is and how long it has left from the host.
  const hz = local.hotZone;
  if (hz) {
    if (b.hz && b.hz.length >= 7) {
      hz.active = b.hz[0] === 1;
      hz.kind = b.hz[1] === 1 ? "sector" : "crate";
      hz.warnT = b.hz[2];
      hz.timer = b.hz[3];
      hz.x = b.hz[4];
      hz.z = b.hz[5];
      hz.flagIdx = b.hz[6];
    } else {
      hz.active = false;
      hz.warnT = 0;
    }
  }

  local.time = lerp(a.t, b.t, k);
  local.timeLeft = Math.max(0, lerp(a.tl, b.tl, k));
  local.scores[0] = b.sc[0];
  local.scores[1] = b.sc[1];
  local.points[0] = b.pt[0];
  local.points[1] = b.pt[1];
  local.overtime = b.ot === 1;
  local.over = b.ov === 1;
  local.wind[0] = b.w[0];
  local.wind[1] = b.w[1];
}
