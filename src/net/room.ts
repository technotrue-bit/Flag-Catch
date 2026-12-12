/**
 * Online rooms. One phone makes a room (it is the host and runs the match); others join with its code, or Quick
 * Match finds an open room. Everyone in a room is a signed-in TrueAIGaming.com player, shown only by the username
 * on their ticket (ticket.ts). There is no chat: the only things a player sends are their animal, their role and,
 * in a match, their stick and buttons.
 *
 * Snapshots are sent per-peer as binary delta frames with 105 m globe-horizon AoI filtering (codec.ts).
 */
import { ANIMALS } from "../animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "../codec";
import type { Snap } from "./snap";
import type { InputFrame } from "./inputs";
import { InputQueue } from "./inputs";
import { type OnlineSetup, ONLINE_MAX, ONLINE_SIZES, SETUP_VERSION, type Seat, checkSetup } from "./match";
import { type Link, openLink } from "./peer";
import type { Signal, Topic } from "./signal";
import type { Who } from "./ticket";
import { type Difficulty, type Match, type Mode, type SimEvent, type Team, isMode } from "../sim";
import { WORLDS } from "../worlds";

/** Room codes: no vowels (so no words), no look-alikes (0 O 1 I L 5 S). */
const CODE_CHARS = "BCDFGHJKMNPQRTVWXZ2346789";
export const CODE_LENGTH = 4;
const LOBBY = "fc:lobby";
/** An open quick match room starts this long after its second player joins (sooner when full). */
export const AUTO_START_S = 20;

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
}

/** Fewest milliseconds between whole snapshots sent because a phone asked (one lost delta asks many times over). */
export const KEYFRAME_GAP_MS = 250;
/** Fewest milliseconds between room lists sent out because a guest changed its pick. */
export const PICK_GAP_MS = 150;

const COSMETIC_AOI = new Set<SimEvent["kind"]>(["spray", "sting", "smg", "throw", "fizzle", "splash", "hopBoost", "hit", "minigun"]);
const EVENT_AOI_R2 = 120 * 120;

const INDEX_KEYS = ["player", "victim", "by", "target", "owner"] as const;
const NUMBER_KEYS = ["x", "y", "z", "heading", "t", "timer", "n", "wave", "maxWaves", "multi"] as const;

/**
 * Whether a match event from the host is fit to play here, in a match of `players`: every player it names is one of
 * them (or -1, nobody), every spot and count is a number, its team is a team and any ride it names is an animal.
 * The drawing looks these up directly, so one that isn't would break the match on this phone.
 */
export function eventOk(e: unknown, players: number): e is SimEvent {
  if (!e || typeof e !== "object") return false;
  const o = e as Record<string, unknown>;
  if (typeof o.kind !== "string") return false;
  for (const k of INDEX_KEYS) {
    if (!(k in o)) continue;
    const v = o[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < -1 || v >= players) return false;
  }
  for (const k of NUMBER_KEYS) if (k in o && !(typeof o[k] === "number" && Number.isFinite(o[k]))) return false;
  if ("team" in o && o.team !== 0 && o.team !== 1 && o.team !== -1) return false;
  if ("to" in o && !(typeof o.to === "string" && ANIMALS[o.to])) return false;
  if (("text" in o && typeof o.text !== "string") || ("name" in o && typeof o.name !== "string")) return false;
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
  private pending = new Map<string, ReturnType<typeof openLink>>();
  /** Who each pending link is for, so one account can't come in twice while its link is still being set up. */
  private pendingWho = new Map<string, Who>();
  /** Phones whose knock is being checked: the ticket check takes a moment, and a second knock mustn't start another. */
  private knocking = new Set<string>();
  private pickAt = 0;
  private pickTimer: ReturnType<typeof setTimeout> | undefined;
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
      if (from === this.env.me.id || this.guests.has(from) || this.pending.has(from) || this.knocking.has(from)) return;
      const picks = pickOk(p.picks);
      this.knocking.add(from);
      let who: Who | null;
      try {
        who = await this.env.check(p.ticket);
      } finally {
        this.knocking.delete(from);
      }
      const why = !who
        ? "ticket"
        : this.playing
          ? "playing"
          : this.count() + this.pending.size >= ONLINE_MAX
            ? "full"
            : !picks
              ? "picks"
              : this.inRoom(who.uid)
                ? "twice"
                : null;
      if (why || !who || !picks || this.gone) {
        this.topic?.send("nope", { to: from, why: why ?? "closed" });
        return;
      }
      const link = openLink({ signal: this.env.signal, room: this.topic!, roomName: `fc:room:${this.code}`, me: this.env.me.id, other: from, offer: false, local: this.env.local });
      this.pending.set(from, link);
      this.pendingWho.set(from, who);
      this.topic?.send("ok", { to: from, host: this.env.me.id });
      link.ready
        .then((l) => this.welcome(from, who, String(p.ticket), picks, l))
        .catch(() => {
          this.pending.delete(from);
          this.pendingWho.delete(from);
        });
      return;
    }
    // Link set up messages go to the link they are for.
    if (typeof p.from === "string" && p.to === this.env.me.id) this.pending.get(p.from)?.signalIn(event, p);
  }

  /** True when this account is already here: the host, a guest, or one on its way in. A ticket names one player. */
  private inRoom(uid: string): boolean {
    if (uid === this.env.me.who.uid) return true;
    for (const g of this.guests.values()) if (g.who.uid === uid) return true;
    for (const w of this.pendingWho.values()) if (w.uid === uid) return true;
    return false;
  }

  private welcome(id: string, who: Who, ticket: string, picks: Picks, link: Link): void {
    this.pending.delete(id);
    this.pendingWho.delete(id);
    if (this.gone || this.playing || this.count() >= ONLINE_MAX || this.guests.has(id)) {
      link.close();
      return;
    }
    const team = this.teamForNext();
    const g: Guest = { id, who, ticket, animal: picks.animal, medic: picks.medic, team, slot: this.freeSlot(team), link, queue: null, delta: null, seat: -1, heard: 0, lastX: 0, lastZ: 0, kfAt: 0 };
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
    // Everyone else gets the same list, with tickets so each phone checks each name itself.
    const tickets: Record<string, string> = { [this.env.me.id]: this.env.me.ticket };
    for (const g of this.guests.values()) tickets[g.id] = g.ticket;
    for (const g of this.guests.values()) {
      g.link.safe({ t: "room", code: this.code, rules: this.rules, open: this.open, autoIn: st.autoIn, playing: this.playing, slow: st.slow, members: st.members.map((m) => ({ ...m, name: undefined, you: undefined, ticket: tickets[m.id] })) });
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

  sendEvents(t: number, list: SimEvent[]): void {
    if (!list.length) return;
    for (const g of this.guests.values()) {
      if (!g.queue) continue;
      const filtered = list.filter((e) => {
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
    this.guests.clear();
    this.pending.clear();
    this.pendingWho.clear();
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
  /** When a quick match room will start, by this phone's clock. */
  private autoAt: number | null = null;
  /** Players in the match being played (CPUs too), for checking the host's events against. */
  private players = 0;

  constructor(
    private env: RoomEnv,
    private picks: Picks,
    readonly code: string,
    private on: RoomEvents,
  ) {}

  /** Knocks on the room; resolves once in, rejects with a reason ("none", "full", "playing", "ticket", "twice", "link"). */
  async begin(): Promise<void> {
    const name = `fc:room:${this.code}`;
    const t = await this.env.signal.join(name);
    this.topic = t;
    let link: ReturnType<typeof openLink> | null = null;
    let host = "";
    const answer = new Promise<string>((resolve, reject) => {
      const knock = () => t.send("hello", { to: this.code, from: this.env.me.id, ticket: this.env.me.ticket, picks: this.picks });
      knock();
      const again = setInterval(knock, 1500);
      const give = setTimeout(() => {
        clearInterval(again);
        reject(new Error("none"));
      }, 6500);
      t.on((event, p) => {
        if (p.to !== this.env.me.id && !(event === "ok" || event === "nope")) return;
        if (event === "nope" && p.to === this.env.me.id) {
          clearInterval(again);
          clearTimeout(give);
          reject(new Error(typeof p.why === "string" ? p.why : "closed"));
        } else if (event === "ok" && p.to === this.env.me.id && typeof p.host === "string" && !link) {
          clearInterval(again);
          clearTimeout(give);
          host = p.host;
          resolve(host);
        } else if (link && p.from === host) link.signalIn(event, p);
      });
    });
    try {
      host = await answer;
      link = openLink({ signal: this.env.signal, room: t, roomName: name, me: this.env.me.id, other: host, offer: true, local: this.env.local });
      this.link = await link.ready.catch(() => {
        throw new Error("link");
      });
    } catch (err) {
      t.leave();
      throw err;
    }
    this.link.onMessage((msg, fast) => void this.fromHost(msg, fast));
    this.link.onBinary((buf) => this.fromHostBin(buf));
    this.link.onClose(() => this.end("host"));
    // The topic is only needed while setting up (unless the link goes through it).
    if (!this.link.relayed) setTimeout(() => !this.gone && t.leave(), 4000);
  }

  private fromHostBin(buf: Uint8Array): void {
    if (this.gone) return;
    const s = decodeBinarySnap(buf, this.lastSnap);
    if (!s) {
      // Dropped or out-of-order delta: request an immediate keyframe from host.
      this.link?.fast({ t: "kf" });
      return;
    }
    this.lastSnap = s;
    this.on.snap(s);
  }

  private async fromHost(msg: Record<string, unknown>, fast: boolean): Promise<void> {
    // Snapshots only come as binary frames (fromHostBin), which are checked as they're read; nothing else needs the
    // fast channel.
    if (this.gone || fast) return;
    if (msg.t === "room" && Array.isArray(msg.members)) {
      const members: Member[] = [];
      for (const raw of msg.members.slice(0, ONLINE_MAX) as Array<Record<string, unknown>>) {
        const who = await this.env.check(raw.ticket);
        if (!who || !ANIMALS[String(raw.animal)]) continue;
        members.push({
          id: String(raw.id),
          name: who.name,
          animal: String(raw.animal),
          medic: !!raw.medic,
          team: raw.team === 1 ? 1 : 0,
          slot: Number(raw.slot) | 0,
          host: !!raw.host,
          you: raw.id === this.env.me.id,
        });
      }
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
    this.link?.fast({ t: "in", f: frames });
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
