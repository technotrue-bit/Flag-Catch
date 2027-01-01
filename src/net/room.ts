/**
 * Online rooms. One phone makes a room (it is the host and runs the match); others join with its code, or Quick
 * Match finds an open room. Everyone in a room is a signed-in TrueAIGaming.com player, shown only by the username
 * on their ticket (ticket.ts). There is no chat: the only things a player sends are their animal, their role and,
 * in a match, their stick and buttons.
 *
 * Snapshots are sent per-peer as binary delta frames with 105 m globe-horizon AoI filtering (codec.ts).
 */
import { ANIMALS } from "../animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap, snapBase } from "../codec";
import type { Snap } from "./snap";
import type { InputFrame } from "./inputs";
import { InputQueue } from "./inputs";
import { type OnlineSetup, ONLINE_MAX, ONLINE_SIZES, SETUP_VERSION, type Seat, checkSetup } from "./match";
import { type Link, type PendingLink, openLink } from "./peer";
import { type Half, type Pair, half, mac, macOk } from "./seal";
import type { Signal, Topic } from "./signal";
import { type Who, vouched } from "./ticket";
import { type Difficulty, ITEMS, type Match, type Mode, type Player, type SimEvent, type Team, isMode } from "../sim";
import { WORLDS } from "../worlds";

/** Room codes: no vowels (so no words), no look-alikes (0 O 1 I L 5 S). */
const CODE_CHARS = "BCDFGHJKMNPQRTVWXZ2346789";
export const CODE_LENGTH = 4;
const LOBBY = "fc:lobby";
/** An open quick match room starts this long after its second player joins (sooner when full). */
export const AUTO_START_S = 20;
/** Knocks a host looks at in a second at most: each costs a ticket check and a key, and real phones knock slowly. */
export const KNOCKS_PER_S = 12;

/**
 * What a phone says about itself in a room, signed with its ticket's key (version 2 tickets, see ticket.ts): it is
 * coming into room `code` (or holds it) as `id`, with `ek` the public half of its key for the room's links. A copy of
 * the ticket is no use without the key, and what it signed only fits this room, this phone and this link key.
 */
export const statement = (role: "join" | "host", code: string, id: string, ek: string): string => `fc-${role}|${code}|${id}|${ek}`;
/** Names one link the same way on both phones, for working out its secrets (seal.ts). */
const linkSalt = (code: string, host: string, guest: string): string => `${code}|${host}|${guest}`;

export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/** A typed code, tidied: upper case, only code letters, or null when it can't be one. */
export function cleanCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === CODE_LENGTH && [...c].every((ch) => CODE_CHARS.includes(ch)) ? c : null;
}

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join("");
}

export interface Member {
  id: string;
  name: string;
  animal: string;
  medic: boolean;
  team: Team;
  slot: number;
  host: boolean;
  you: boolean;
}

/** What the host picked for the next match, shown to everyone in the room. */
export interface Rules {
  world: string;
  mode: Mode;
  difficulty: Difficulty;
  perTeam?: number;
}

export interface RoomState {
  code: string;
  rules: Rules;
  host: boolean;
  /** Quick match rooms are listed for others to find; rooms made with a code are not. */
  open: boolean;
  members: Member[];
  /** Seconds until a quick match room starts by itself, or null. */
  autoIn: number | null;
  playing: boolean;
  /** Set when someone's link goes through the fallback, which is slower. */
  slow: boolean;
}

export interface Identity {
  id: string;
  ticket: string;
  who: Who;
  /**
   * Signs with the key this phone's ticket names (a version 2 ticket made for this visit; see ticket.ts). Without it,
   * the ticket names no key, and the phone can't prove the ticket is its own.
   */
  sign?: (text: string) => Promise<string>;
}

export interface RoomEnv {
  signal: Signal;
  me: Identity;
  /** Checks someone else's ticket. */
  check(ticket: unknown): Promise<Who | null>;
  local: boolean;
}

export interface Picks {
  animal: string;
  medic: boolean;
}

export interface RoomEvents {
  change(state: RoomState): void;
  /** The match starts: its setup and your canonical seat (host player id). */
  start(setup: OnlineSetup, me: number): void;
  snap(s: Snap): void;
  events(t: number, list: SimEvent[]): void;
  /** A player left mid match (canonical player id); a CPU takes over. */
  left(seat: number): void;
  /** The room is gone: the host left, or you couldn't get in. */
  closed(why: string): void;
}

interface Guest {
  id: string;
  who: Who;
  ticket: string;
  animal: string;
  medic: boolean;
  team: Team;
  slot: number;
  link: Link;
  queue: InputQueue | null;
  delta: PeerDeltaState | null;
  seat: number;
  /** When its last input arrived (ms), to let a CPU drive while it's away. */
  heard: number;
  lastX: number;
  lastZ: number;
  /** When a whole snapshot was last sent on its ask (ms): asking faster than KEYFRAME_GAP_MS gets no more. */
  kfAt: number;
  /** Its key for the room's link, and its signed word for coming in with it (see statement), for everyone to check. */
  ek: string;
  sig?: string;
}

/** A phone let in but whose link isn't up yet: who it is, and what it said as it knocked. */
interface Arriving {
  who: Who;
  ek: string;
  sig?: string;
}

/** Fewest milliseconds between whole snapshots sent because a phone asked (one lost delta asks many times over). */
export const KEYFRAME_GAP_MS = 250;
/** Fewest milliseconds between room lists sent out because a guest changed its pick. */
export const PICK_GAP_MS = 150;

const COSMETIC_AOI = new Set<SimEvent["kind"]>(["spray", "netThrow", "sting", "smg", "throw", "fizzle", "splash", "hopBoost", "slash", "smash", "hit", "minigun", "dualMg", "strykerMg", "belly", "snipe", "rigGun", "pistol", "reload", "sledGun", "sledOut", "sledTuck", "iceRush", "iceSlip", "copShot", "grabReady", "tug", "cruise", "draft", "camo", "ripple", "patrolMode"]);
const EVENT_AOI_R2 = 120 * 120;

/**
 * Whether `team` is to hear of `e`. Only a Patrol Python's own team knows when it hides and whom it has marked; and a
 * rival who hits one that's hidden gets the ripple where it sits, not word of whom they hit.
 */
export function tellsTeam(e: SimEvent, team: Team, players: readonly Player[]): boolean {
  if (e.kind === "mark") return players[e.by]?.team === team;
  if (e.kind === "camo" && e.on) return players[e.player]?.team === team;
  if (e.kind === "hit" && e.veiled) return players[e.player]?.team === team;
  return true;
}

/** Every kind of match event; TypeScript checks the list against SimEvent, so a new kind can't be left out here. */
const EVENT_KINDS: ReadonlySet<string> = new Set(
  Object.keys({
    throw: 1, spray: 1, netThrow: 1, netCatch: 1, sting: 1, bombReady: 1, overheat: 1, pop: 1, fizzle: 1, grab: 1, drop: 1, bank: 1, return: 1,
    jump: 1, hopBoost: 1, boom: 1, dive: 1, stunt: 1, shake: 1, surface: 1, splash: 1, item: 1, use: 1, block: 1, bladeBreak: 1,
    zap: 1, hit: 1, ko: 1, assist: 1, streak: 1, shutdown: 1, missiles: 1, bash: 1, slash: 1, smash: 1, shieldBash: 1, morph: 1, grenade: 1, shotgun: 1, roar: 1,
    smg: 1, minigun: 1, dualMg: 1, groundMissile: 1, flares: 1, jetMissile: 1, lockOn: 1, sniper: 1, closeGun: 1, smoke: 1, turret: 1, respawn: 1, revive: 1,
    plant: 1, unplant: 1, towerPlant: 1, towerFire: 1, towerDestroy: 1, buildingHit: 1, buildingDestroy: 1, flagCap: 1,
    wave: 1, dominance: 1, crater: 1, strike_warn: 1, strike: 1, escortSpawn: 1, escortFire: 1, escortDown: 1,
    healBeam: 1, healFlagPlant: 1, healFlagBreak: 1, healBombBoom: 1, healPickup: 1, crownSlay: 1, revengePop: 1, burn: 1, swap: 1,
    callout: 1, carrierSprint: 1, flagToss: 1, flagPass: 1,
    belly: 1, snipe: 1, gunSwap: 1, nukeReady: 1, nukeRun: 1, nuke: 1,
    mortar: 1, bite: 1, chomp: 1, craft: 1, hull: 1,
    laserLock: 1, laserDrop: 1, laser: 1, laserLine: 1, rain: 1, rainDrop: 1, cloak: 1, lift: 1,
    rigGun: 1, ram: 1, tip: 1, rigRocket: 1, cluster: 1, bomblet: 1, rigHorn: 1,
    pistol: 1, reload: 1, stick: 1, stickBoom: 1,
    sledOut: 1, sledGun: 1, sledTuck: 1, snowball: 1, ice: 1, iceMelt: 1, iceRush: 1, iceSlip: 1, flake: 1,
    patrolMode: 1, copShot: 1, grabReady: 1, grapple: 1, tug: 1, grappleEnd: 1, cruise: 1, draft: 1, camo: 1, ripple: 1, mark: 1, spikes: 1, spikesNo: 1, spun: 1,
    hotZoneWarn: 1, hotZoneStart: 1, hotZoneClaim: 1, clutch: 1,
    strykerSpawn: 1, strykerDeploy: 1, strykerSalvo: 1, strykerMg: 1, strykerHit: 1, strykerFlip: 1,
    overtime: 1, end: 1,
  } satisfies Record<SimEvent["kind"], 1>),
);
/** Players an event is about: always someone in the match (a flag sent home by its timer is "return" by -1). */
const WHO_KEYS = ["player", "victim", "passer", "catcher"] as const;
/** Players an event may name or not: -1 is nobody (a fall, a missile fired straight). */
const MAYBE_KEYS = ["by", "target", "owner"] as const;
/** Spots, counts and lookups the drawing does sums with: a number, whenever an event has one. */
const NUMBER_KEYS = ["x", "y", "z", "fromX", "fromZ", "heading", "t", "timer", "n", "wave", "maxWaves", "multi", "hp", "dmg", "bonus", "chain", "dir", "flag", "flagIdx", "tower", "building", "station", "id", "flips", "reach", "tx", "tz", "h", "hand", "yaw"] as const;
const isItem = (v: unknown): boolean => typeof v === "string" && Object.prototype.hasOwnProperty.call(ITEMS, v);
const isWhole = (v: unknown, lo: number, hi: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= lo && v < hi;

/**
 * Whether a match event from the host is fit to play here, in a match of `players`: a kind the game makes, every
 * player it names one of them (-1, nobody, only where the game itself says so), every number a number, its team a
 * team, any item an item and any ride an animal. The drawing looks these up directly, so one that isn't would break
 * the match on this phone.
 */
export function eventOk(e: unknown, players: number): e is SimEvent {
  if (!e || typeof e !== "object" || Array.isArray(e)) return false;
  const o = e as Record<string, unknown>;
  if (typeof o.kind !== "string" || !EVENT_KINDS.has(o.kind)) return false;
  for (const k of WHO_KEYS) if (k in o && !isWhole(o[k], k === "player" && (o.kind === "return" || o.kind === "hotZoneClaim" || o.kind === "clutch" || o.kind === "boom") ? -1 : 0, players)) return false;
  for (const k of MAYBE_KEYS) if (k in o && !isWhole(o[k], -1, players)) return false;
  for (const k of NUMBER_KEYS) if (o[k] !== undefined && !(typeof o[k] === "number" && Number.isFinite(o[k]))) return false;
  for (const v of Object.values(o)) if (typeof v === "number" && !Number.isFinite(v)) return false;
  if ("team" in o && !(o.team === 0 || o.team === 1 || (o.team === -1 && o.kind === "dominance"))) return false;
  if ("winner" in o && o.winner !== 0 && o.winner !== 1 && o.winner !== -1) return false;
  if ("item" in o && !(isItem(o.item) || ((o.item === null || o.item === undefined) && (o.kind === "crater" || o.kind === "hotZoneClaim")))) return false;
  if ("craterItem" in o && !(o.craterItem === undefined || o.craterItem === null || isItem(o.craterItem))) return false;
  for (const k of ["to", "from"] as const) if (o[k] !== undefined && !(typeof o[k] === "string" && ANIMALS[o[k] as string])) return false;
  if (o.move !== undefined && o.move !== "roll" && o.move !== "loop") return false;
  if (o.kind === "craft" && (!isWhole(o.craft, 1, 3) || (o.how !== "launch" && o.how !== "home" && o.how !== "lost"))) return false;
  if (o.kind === "lift" && o.how !== "up" && o.how !== "down" && o.how !== "off" && o.how !== "lost") return false;
  if (o.state !== undefined && o.state !== "intact" && o.state !== "damaged" && o.state !== "destroyed") return false;
  if (o.tag !== undefined && o.tag !== "intercept" && o.tag !== "save" && o.tag !== "comeback") return false;
  for (const k of ["text", "name", "kindTag"] as const) if (o[k] !== undefined && typeof o[k] !== "string") return false;
  return true;
}

const pickOk = (p: unknown): Picks | null => {
  const o = p as Partial<Picks> | null;
  return o && typeof o.animal === "string" && ANIMALS[o.animal] ? { animal: o.animal, medic: !!o.medic } : null;
};

/** The host's side of a room. */
export class HostRoom {
  readonly code: string;
  private topic: Topic | null = null;
  private lobby: Topic | null = null;
  private guests = new Map<string, Guest>();
  private pending = new Map<string, PendingLink>();
  /** Who each pending link is for, so one account can't come in twice while its link is still being set up. */
  private arriving = new Map<string, Arriving>();
  /** Phones whose knock is being checked: the ticket check takes a moment, and a second knock mustn't start another. */
  private knocking = new Set<string>();
  private pickAt = 0;
  private pickTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the knocks looked at in the last second came (see KNOCKS_PER_S). */
  private knocks: number[] = [];
  /** This room's half of every link's keys, and the host's signed word for holding the room with it. */
  private half: Half | null = null;
  private said: string | undefined;
  private playing = false;
  private autoAt: number | null = null;
  private beacon: ReturnType<typeof setInterval> | undefined;
  private gone = false;

  constructor(
    private env: RoomEnv,
    private picks: Picks,
    private rules: Rules,
    readonly open: boolean,
    private on: RoomEvents,
    code = newCode(),
  ) {
    this.code = code;
  }

  async begin(): Promise<void> {
    this.half = await half();
    if (this.env.me.sign) this.said = await this.env.me.sign(statement("host", this.code, this.env.me.id, this.half.pub));
    const t = await this.env.signal.join(`fc:room:${this.code}`);
    this.topic = t;
    t.on((event, p) => void this.heard(event, p));
    if (this.open) {
      this.lobby = await this.env.signal.join(LOBBY);
      this.beacon = setInterval(() => this.announce(), 3000);
      this.announce();
    }
    this.changed();
  }

  private announce(): void {
    if (!this.lobby || this.playing || this.count() >= ONLINE_MAX) return;
    this.lobby.send("room", { code: this.code, n: this.count(), max: ONLINE_MAX, v: SETUP_VERSION });
  }

  private count(): number {
    return 1 + this.guests.size;
  }

  private async heard(event: string, p: Record<string, unknown>): Promise<void> {
    if (this.gone) return;
    if (event === "hello" && typeof p.from === "string" && p.to === this.code) {
      const from = p.from;
      if (from === this.env.me.id || this.guests.has(from) || this.pending.has(from) || this.knocking.has(from) || !this.half) return;
      const ek = p.ek;
      // A phone on another version of the game, which can't make a link with this one, is told so (plainly: it
      // has no key to check a tag with).
      if (p.v !== SETUP_VERSION || typeof ek !== "string") {
        this.topic?.send("nope", { to: from, why: "update" });
        return;
      }
      if (!this.knockOk()) return;
      const picks = pickOk(p.picks);
      this.knocking.add(from);
      let who: Who | null;
      let pair: Pair | null;
      try {
        who = await this.env.check(p.ticket);
        // A ticket that names a key is theirs only if they signed this knock with it.
        if (who?.key && !(await vouched(who, statement("join", this.code, from, ek), p.sig))) who = null;
        pair = await this.half.pair(ek, linkSalt(this.code, this.env.me.id, from), this.env.me.id, from);
      } finally {
        this.knocking.delete(from);
      }
      // Not a key: nobody to answer.
      if (!pair || this.gone) return;
      const why = !who
        ? "ticket"
        : // This phone's ticket names a key, so the site hands them out: one without is a copy, or a page from before.
          !who.key && this.env.me.sign
          ? "update"
          : this.playing
            ? "playing"
            : this.count() + this.pending.size >= ONLINE_MAX
              ? "full"
              : !picks
                ? "picks"
                : this.inRoom(who.uid)
                  ? "twice"
                  : null;
      if (why || !who || !picks) {
        this.answer(from, pair, "nope", why ?? "closed");
        return;
      }
      const link = openLink({ signal: this.env.signal, room: this.topic!, roomName: `fc:room:${this.code}`, me: this.env.me.id, other: from, offer: false, local: this.env.local, keys: pair });
      const arriving: Arriving = { who, ek, sig: typeof p.sig === "string" ? p.sig : undefined };
      this.pending.set(from, link);
      this.arriving.set(from, arriving);
      this.answer(from, pair, "ok");
      link.ready
        .then((l) => this.welcome(from, arriving, String(p.ticket), picks, l))
        .catch(() => {
          this.pending.delete(from);
          this.arriving.delete(from);
        });
      return;
    }
    // Link set up messages go to the link they are for.
    if (typeof p.from === "string" && p.to === this.env.me.id) this.pending.get(p.from)?.signalIn(event, p);
  }

  /**
   * Answers a knock: "ok" or "nope" (with why), and this room's key, the host's ticket and signed word, tagged with
   * the link's secret so the knocking phone can tell the answer is from whoever holds this room's key and nobody else.
   */
  private answer(to: string, pair: Pair, event: "ok" | "nope", why = ""): void {
    this.topic?.send(event, { to, from: this.env.me.id, why: why || undefined, ek: this.half?.pub, ticket: this.env.me.ticket, sig: this.said, m: mac(pair.send, `${event}|${to}|${why}`) });
  }

  /** True when another knock may be looked at now (no more than KNOCKS_PER_S a second); the rest knock again. */
  private knockOk(): boolean {
    const now = Date.now();
    while (this.knocks.length && now - this.knocks[0] >= 1000) this.knocks.shift();
    if (this.knocks.length >= KNOCKS_PER_S) return false;
    this.knocks.push(now);
    return true;
  }

  /** True when this account is already here: the host, a guest, or one on its way in. A ticket names one player. */
  private inRoom(uid: string): boolean {
    if (uid === this.env.me.who.uid) return true;
    for (const g of this.guests.values()) if (g.who.uid === uid) return true;
    for (const a of this.arriving.values()) if (a.who.uid === uid) return true;
    return false;
  }

  private welcome(id: string, arriving: Arriving, ticket: string, picks: Picks, link: Link): void {
    const { who } = arriving;
    this.pending.delete(id);
    this.arriving.delete(id);
    if (this.gone || this.playing || this.count() >= ONLINE_MAX || this.guests.has(id)) {
      link.close();
      return;
    }
    const team = this.teamForNext();
    const g: Guest = {
      id,
      who,
      ticket,
      animal: picks.animal,
      medic: picks.medic,
      team,
      slot: this.freeSlot(team),
      link,
      queue: null,
      delta: null,
      seat: -1,
      heard: 0,
      lastX: 0,
      lastZ: 0,
      kfAt: 0,
      ek: arriving.ek,
      sig: arriving.sig,
    };
    this.guests.set(id, g);
    link.onMessage((msg, fast) => this.fromGuest(g, msg, fast));
    link.onClose(() => this.drop(g));
    if (this.open && this.count() >= 2 && this.autoAt === null) this.autoAt = Date.now() + AUTO_START_S * 1000;
    if (this.open && this.count() >= ONLINE_MAX) this.autoAt = Date.now() + 3000;
    this.changed();
  }

  private teamForNext(): Team {
    let a = 1;
    let b = 0;
    for (const g of this.guests.values()) g.team === 0 ? a++ : b++;
    return b < a ? 1 : 0;
  }

  private freeSlot(team: Team): number {
    const used = new Set([...this.guests.values()].filter((g) => g.team === team).map((g) => g.slot));
    if (team === 0) used.add(0);
    let s = 0;
    while (used.has(s)) s++;
    return s;
  }

  private fromGuest(g: Guest, msg: Record<string, unknown>, fast: boolean): void {
    if (this.guests.get(g.id) !== g) return;
    if (fast) {
      if (msg.t === "in" && Array.isArray(msg.f) && g.queue) {
        g.queue.push(msg.f.slice(0, 16) as InputFrame[]);
        g.heard = Date.now();
        // The newest snapshot it holds: the next deltas are built on that one.
        g.delta?.ack(msg.s);
      } else if (msg.t === "kf") {
        this.keyframeFor(g);
      }
      return;
    }
    if (msg.t === "kf") {
      this.keyframeFor(g);
    } else if (msg.t === "pick" && !this.playing) {
      const p = pickOk(msg);
      if (p && (p.animal !== g.animal || p.medic !== g.medic)) {
        g.animal = p.animal;
        g.medic = p.medic;
        this.changedSoon();
      }
    } else if (msg.t === "bye") this.drop(g);
  }

  /**
   * A phone that lost a delta asks for a whole snapshot. Each one costs the host's upload many times a delta, and a
   * phone could ask every message, so asks closer together than KEYFRAME_GAP_MS are let go (the phone asks again on
   * its next broken delta, and every phone gets a whole one every couple of seconds anyway).
   */
  private keyframeFor(g: Guest): void {
    if (!g.delta) return;
    const now = Date.now();
    if (now - g.kfAt < KEYFRAME_GAP_MS) return;
    g.kfAt = now;
    g.delta.requestKeyframe();
  }

  /**
   * The room list again after a guest's pick, but no more often than PICK_GAP_MS: each one goes to every phone in
   * the room, so a guest sending picks as fast as it can mustn't make the host send everyone that many. The last
   * pick always goes out.
   */
  private changedSoon(): void {
    if (this.pickTimer !== undefined) return;
    const wait = this.pickAt + PICK_GAP_MS - Date.now();
    const send = () => {
      this.pickTimer = undefined;
      this.pickAt = Date.now();
      this.changed();
    };
    if (wait <= 0) send();
    else this.pickTimer = setTimeout(send, wait);
  }

  private drop(g: Guest): void {
    if (!this.guests.delete(g.id)) return;
    g.link.close();
    if (this.playing && g.seat >= 0) this.on.left(g.seat);
    if (this.count() < 2) this.autoAt = null;
    this.changed();
  }

  /** Change your own animal or role while waiting. */
  pick(p: Picks): void {
    this.picks = p;
    this.changed();
  }

  /** Change the world, mode, team size or CPU skill for the next match. */
  setRules(r: Rules): void {
    this.rules = r;
    this.changed();
  }

  members(): Member[] {
    const me: Member = { id: this.env.me.id, name: this.env.me.who.name, animal: this.picks.animal, medic: this.picks.medic, team: 0, slot: 0, host: true, you: true };
    return [me, ...[...this.guests.values()].map((g) => ({ id: g.id, name: g.who.name, animal: g.animal, medic: g.medic, team: g.team, slot: g.slot, host: false, you: false }))];
  }

  state(): RoomState {
    return {
      code: this.code,
      rules: { ...this.rules },
      host: true,
      open: this.open,
      members: this.members(),
      autoIn: this.autoAt === null || this.playing ? null : Math.max(0, Math.ceil((this.autoAt - Date.now()) / 1000)),
      playing: this.playing,
      slow: [...this.guests.values()].some((g) => g.link.relayed),
    };
  }

  /** True when a quick match room's wait is over. */
  due(): boolean {
    return this.autoAt !== null && !this.playing && Date.now() >= this.autoAt;
  }

  private changed(): void {
    if (this.gone) return;
    const st = this.state();
    this.on.change(st);
    // Everyone else gets the same list, with tickets so each phone checks each name itself, and each player's own
    // signed word for being here (see statement), so nobody shows a name that isn't in the room.
    const said: Record<string, { ticket: string; ek: string; sig?: string }> = { [this.env.me.id]: { ticket: this.env.me.ticket, ek: this.half?.pub ?? "", sig: this.said } };
    for (const g of this.guests.values()) said[g.id] = { ticket: g.ticket, ek: g.ek, sig: g.sig };
    for (const g of this.guests.values()) {
      g.link.safe({ t: "room", code: this.code, rules: this.rules, open: this.open, autoIn: st.autoIn, playing: this.playing, slow: st.slow, members: st.members.map((m) => ({ ...m, name: undefined, you: undefined, ...said[m.id] })) });
    }
  }

  /** The seats for a match: you, then everyone in the room. */
  seats(): Seat[] {
    return [
      { team: 0, slot: 0, animal: this.picks.animal, medic: this.picks.medic },
      ...[...this.guests.values()].map((g) => ({ team: g.team, slot: g.slot, animal: g.animal, medic: g.medic })),
    ];
  }

  /** Starts a match with this setup (made from seats()); everyone else gets it too. */
  start(setup: OnlineSetup): void {
    this.playing = true;
    this.autoAt = null;
    for (const g of this.guests.values()) {
      g.seat = g.team * setup.perTeam + g.slot;
      g.queue = new InputQueue();
      g.delta = new PeerDeltaState();
      g.heard = Date.now();
      g.link.safe({ t: "start", setup, you: g.seat });
    }
    this.changed();
  }

  /** The match is over: back to waiting, everyone still in. */
  finish(): void {
    this.playing = false;
    for (const g of this.guests.values()) {
      g.queue = null;
      g.delta = null;
      g.seat = -1;
    }
    if (this.open && this.count() >= 2) this.autoAt = Date.now() + AUTO_START_S * 1000;
    this.changed();
  }

  /**
   * The input for a seat this step, or null to let a CPU drive (nobody there, or nothing heard for a while: the
   * phone went to the home screen).
   */
  input(seat: number) {
    for (const g of this.guests.values()) {
      if (g.seat !== seat || !g.queue) continue;
      if (Date.now() - g.heard > 3000) return null;
      return g.queue.next();
    }
    return null;
  }

  /** Sends each peer a binary AoI-filtered delta snapshot with its own ack & full prediction state. */
  send(m: Match, every: number, last = false): void {
    for (const g of this.guests.values()) {
      if (!g.queue) continue;
      // The fallback goes slower. The last one of a match always arrives.
      if (g.link.relayed && every % 2 === 1 && !last) continue;
      if (!g.delta) g.delta = new PeerDeltaState();
      const vp = m.players[g.seat];
      if (vp) {
        g.lastX = vp.x;
        g.lastZ = vp.z;
      }
      const buf = encodeBinarySnap(m, vp, g.delta, g.queue.ack, last);
      if (last) g.link.safeBin(buf);
      else g.link.fastBin(buf);
    }
  }

  /** The match's events out to everyone, `players` the match's own: what one team isn't to know stays with the other. */
  sendEvents(t: number, list: SimEvent[], players?: readonly Player[]): void {
    if (!list.length) return;
    for (const g of this.guests.values()) {
      if (!g.queue) continue;
      const team = players?.[g.seat]?.team;
      const filtered = list.filter((e) => {
        if (team !== undefined && players && !tellsTeam(e, team, players)) return false;
        if (!COSMETIC_AOI.has(e.kind)) return true;
        if (("player" in e && e.player === g.seat) || ("by" in e && e.by === g.seat)) return true;
        if (!("x" in e && "z" in e)) return true;
        const dx = e.x - g.lastX;
        const dz = e.z - g.lastZ;
        return dx * dx + dz * dz <= EVENT_AOI_R2;
      });
      if (filtered.length) g.link.safe({ t: "e", at: t, e: filtered });
    }
  }

  leave(): void {
    if (this.gone) return;
    this.gone = true;
    clearInterval(this.beacon);
    clearTimeout(this.pickTimer);
    for (const g of this.guests.values()) g.link.close();
    for (const l of this.pending.values()) l.cancel();
    this.guests.clear();
    this.pending.clear();
    this.arriving.clear();
    this.topic?.leave();
    this.lobby?.leave();
  }
}

/** A phone that joined someone else's room. */
export class GuestRoom {
  private link: Link | null = null;
  private topic: Topic | null = null;
  private gone = false;
  private last: RoomState | null = null;
  /** Most recent decoded snapshot for binary delta reconstruction. */
  private lastSnap: Snap | null = null;
  /** Recent snapshots by number, for deltas built on any one of them (see PeerDeltaState.ack). */
  private snaps = new Map<number, Snap>();
  /** The newest snapshot decoded, sent back with each input message. */
  private newestSeq = 0;
  /** When a quick match room will start, by this phone's clock. */
  private autoAt: number | null = null;
  /** Players in the match being played (CPUs too), for checking the host's events against. */
  private players = 0;
  /** The host's id, once its answer checked out. */
  private host = "";
  /** The link while it's still being set up, to give up on if this phone leaves first. */
  private coming: PendingLink | null = null;
  /** Counts room lists as they come, so one still being checked when a newer one arrives is let go. */
  private lists = 0;

  constructor(
    private env: RoomEnv,
    private picks: Picks,
    readonly code: string,
    private on: RoomEvents,
  ) {}

  /**
   * Knocks on the room; resolves once in, rejects with a reason ("none", "full", "playing", "ticket", "twice",
   * "update", "link").
   */
  async begin(): Promise<void> {
    const name = `fc:room:${this.code}`;
    const mine = await half();
    const sig = this.env.me.sign ? await this.env.me.sign(statement("join", this.code, this.env.me.id, mine.pub)) : undefined;
    const t = await this.env.signal.join(name);
    this.topic = t;
    let link: PendingLink | null = null;
    const answer = new Promise<{ host: string; keys: Pair }>((resolve, reject) => {
      let settled = false;
      const knock = () => t.send("hello", { to: this.code, from: this.env.me.id, v: SETUP_VERSION, ticket: this.env.me.ticket, picks: this.picks, ek: mine.pub, sig });
      knock();
      const again = setInterval(knock, 1500);
      const give = setTimeout(() => {
        if (settled) return;
        settled = true;
        clearInterval(again);
        reject(new Error("none"));
      }, 6500);
      t.on((event, p) => {
        if (link && p.from === this.host) {
          link.signalIn(event, p);
          return;
        }
        if ((event !== "ok" && event !== "nope") || p.to !== this.env.me.id || settled) return;
        // Anyone on the topic can answer; only the one whose answer checks out counts (see heardAnswer).
        void this.heardAnswer(event, p, mine).then((keys) => {
          if (!keys || settled) return;
          settled = true;
          clearInterval(again);
          clearTimeout(give);
          if (event === "nope") reject(new Error(typeof p.why === "string" ? p.why : "closed"));
          else resolve({ host: String(p.from), keys });
        });
      });
    });
    try {
      const a = await answer;
      this.host = a.host;
      if (this.gone) throw new Error("closed");
      link = openLink({ signal: this.env.signal, room: t, roomName: name, me: this.env.me.id, other: a.host, offer: true, local: this.env.local, keys: a.keys });
      this.coming = link;
      this.link = await link.ready.catch(() => {
        throw new Error(this.gone ? "closed" : "link");
      });
      this.coming = null;
      // Left while the link came up: it goes too, rather than keeping a seat in the room for nobody.
      if (this.gone) {
        this.link.close();
        throw new Error("closed");
      }
    } catch (err) {
      link?.cancel();
      t.leave();
      throw err;
    }
    this.link.onMessage((msg, fast) => void this.fromHost(msg, fast));
    this.link.onBinary((buf) => this.fromHostBin(buf));
    this.link.onClose(() => this.end("host"));
    // The topic is only needed while setting up (unless the link goes through it).
    if (!this.link.relayed) setTimeout(() => !this.gone && t.leave(), 4000);
  }

  /**
   * The secrets for the link if this "ok" or "nope" is truly from whoever holds the room, else null: the answer is
   * tagged with the secret worked out from this phone's key and the host's, and the host's ticket is real (signed by
   * the key it names, when it names one; and it must name one if this phone's does, as the site then hands them out).
   */
  private async heardAnswer(event: string, p: Record<string, unknown>, mine: Half): Promise<Pair | null> {
    const host = p.from;
    const ek = p.ek;
    if (typeof host !== "string" || host === this.env.me.id || typeof ek !== "string") return null;
    const who = await this.env.check(p.ticket);
    if (!who) return null;
    if (who.key) {
      if (!(await vouched(who, statement("host", this.code, host, ek), p.sig))) return null;
    } else if (this.env.me.sign) return null;
    const keys = await mine.pair(ek, linkSalt(this.code, host, this.env.me.id), this.env.me.id, host);
    const why = typeof p.why === "string" ? p.why : "";
    return keys && macOk(keys.recv, `${event}|${this.env.me.id}|${why}`, p.m) ? keys : null;
  }

  private fromHostBin(buf: Uint8Array): void {
    if (this.gone) return;
    const base = snapBase(buf);
    const s = base < 0 ? null : decodeBinarySnap(buf, base === 0 ? null : (this.snaps.get(base) ?? null));
    if (!s) {
      // Built on a snapshot this phone never got (the whole one it hoped for went missing): ask for a whole one.
      this.link?.fast({ t: "kf" });
      return;
    }
    if (typeof s.seq === "number") {
      this.snaps.set(s.seq, s);
      if (this.snaps.size > 64) this.snaps.delete(this.snaps.keys().next().value!);
      if (s.seq > this.newestSeq) this.newestSeq = s.seq;
    }
    this.lastSnap = s;
    this.on.snap(s);
  }

  private async fromHost(msg: Record<string, unknown>, fast: boolean): Promise<void> {
    // Snapshots only come as binary frames (fromHostBin), which are checked as they're read; nothing else needs the
    // fast channel.
    if (this.gone || fast) return;
    if (msg.t === "room" && Array.isArray(msg.members)) {
      const list = ++this.lists;
      const members: Member[] = [];
      for (const raw of msg.members.slice(0, ONLINE_MAX) as Array<Record<string, unknown>>) {
        const who = await this.env.check(raw.ticket);
        if (!who || !ANIMALS[String(raw.animal)]) continue;
        const id = String(raw.id);
        const isHost = id === this.host;
        // A name is shown only with that player's own signed word for being in this room (when their ticket names
        // a key, as every ticket does once this phone's does): a copied ticket can't put someone here who isn't.
        if (who.key) {
          if (!(await vouched(who, statement(isHost ? "host" : "join", this.code, id, String(raw.ek)), raw.sig))) continue;
        } else if (this.env.me.sign) continue;
        members.push({
          id,
          name: who.name,
          animal: String(raw.animal),
          medic: !!raw.medic,
          team: raw.team === 1 ? 1 : 0,
          slot: Number(raw.slot) | 0,
          host: isHost,
          you: id === this.env.me.id,
        });
      }
      // A newer list came while this one was being checked: that one stands.
      if (list !== this.lists || this.gone) return;
      const r = (msg.rules ?? {}) as Partial<Rules>;
      const validSize = typeof r.perTeam === "number" && (ONLINE_SIZES as readonly number[]).includes(r.perTeam) ? r.perTeam : undefined;
      const rules: Rules = {
        world: WORLDS.some((w) => w.id === r.world) ? String(r.world) : "home",
        mode: isMode(r.mode) ? r.mode : "capture",
        difficulty: r.difficulty === "easy" || r.difficulty === "hard" ? r.difficulty : "medium",
        perTeam: validSize,
      };
      this.last = {
        code: this.code,
        rules,
        host: false,
        open: !!msg.open,
        members,
        autoIn: typeof msg.autoIn === "number" ? msg.autoIn : null,
        playing: !!msg.playing,
        slow: !!msg.slow || !!this.link?.relayed,
      };
      this.autoAt = this.last.autoIn === null ? null : Date.now() + this.last.autoIn * 1000;
      this.on.change(this.last);
    } else if (msg.t === "start") {
      const setup = checkSetup(msg.setup);
      const you = Number(msg.you);
      if (setup && Number.isInteger(you) && you >= 0 && you < setup.animals.length) {
        this.lastSnap = null;
        this.snaps.clear();
        this.newestSeq = 0;
        this.players = setup.animals.length;
        this.on.start(setup, you);
      }
    } else if (msg.t === "e" && Array.isArray(msg.e) && typeof msg.at === "number") {
      this.on.events(msg.at, (msg.e as unknown[]).filter((e): e is SimEvent => eventOk(e, this.players)));
    } else if (msg.t === "bye") this.end("host");
  }

  state(): RoomState | null {
    if (!this.last) return null;
    return { ...this.last, autoIn: this.autoAt === null ? null : Math.max(0, Math.ceil((this.autoAt - Date.now()) / 1000)) };
  }

  pick(p: Picks): void {
    this.picks = p;
    this.link?.safe({ t: "pick", ...p });
  }

  sendInput(frames: InputFrame[]): void {
    this.link?.fast({ t: "in", f: frames, s: this.newestSeq });
  }

  get relayed(): boolean {
    return !!this.link?.relayed;
  }

  private end(why: string): void {
    if (this.gone) return;
    this.gone = true;
    this.topic?.leave();
    this.on.closed(why);
  }

  leave(): void {
    if (this.gone) return;
    this.gone = true;
    this.coming?.cancel();
    this.link?.close();
    this.topic?.leave();
  }
}

/** Open quick match rooms heard on the lobby in `ms`, fullest first. */
export async function findRooms(signal: Signal, ms = 2500): Promise<string[]> {
  const t = await signal.join(LOBBY);
  const seen = new Map<string, number>();
  t.on((event, p) => {
    if (event !== "room" || p.v !== SETUP_VERSION || typeof p.code !== "string" || !cleanCode(p.code)) return;
    const n = Number(p.n);
    if (Number.isFinite(n) && n < ONLINE_MAX) seen.set(p.code, n);
  });
  await new Promise((r) => setTimeout(r, ms));
  t.leave();
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
