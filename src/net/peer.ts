/**
 * The link between the host's phone and one other phone in a room. Phones talk directly (WebRTC data channels), so
 * a match costs the site nothing and stays quick: one channel that may drop or reorder messages, for binary delta
 * snapshots and inputs sent many times a second, and one that always delivers in order, for everything else. Setting
 * the link up takes a few messages over the room's topic (signal.ts).
 *
 * When two phones can't reach each other directly (some mobile networks block it), the link falls back to carrying
 * its messages over a topic of its own, at a lower rate: everything waiting is sent together a few times a second,
 * as one broadcast, with the other way's acknowledgement riding along, so a match costs the site's Realtime only a
 * handful of messages a second.
 *
 * Everything the two phones say to each other over the site's topics (the link set up and the fallback's batches)
 * carries a tag made with the secrets only those two share (seal.ts), and anything without the right tag is dropped:
 * someone else on the topic can't steer the link, speak for either phone, or replay what was said.
 */
import { base64ToBytes, bytesToBase64 } from "../codec";
import { type Pair, mac, macOk } from "./seal";
import type { Signal, Topic } from "./signal";

export interface Link {
  /** May be dropped or arrive out of order: for JSON messages / inputs. */
  fast(msg: unknown): void;
  /** Always arrives, in order (JSON). */
  safe(msg: unknown): void;
  /** May be dropped or arrive out of order: binary snapshot/delta frames. */
  fastBin(buf: Uint8Array): void;
  /** Always arrives, in order: binary final/keyframe packets. */
  safeBin(buf: Uint8Array): void;
  onMessage(handler: (msg: Record<string, unknown>, fast: boolean) => void): void;
  onBinary(handler: (buf: Uint8Array, fast: boolean) => void): void;
  onClose(handler: () => void): void;
  close(): void;
  /** True when going through the fallback topic instead of straight to the other phone. */
  readonly relayed: boolean;
}

/** Free public STUN servers, which only tell a phone its own public address. Nothing of the match passes through them. */
const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
/** How long to try a direct link before falling back to the topic. */
const DIRECT_MS = 9000;
/** Largest message accepted from another phone. */
const MAX_MSG = 64 * 1024;
/** How far ahead of the next one in line a fallback "safe" message may be numbered and still be kept for later. */
const RELAY_AHEAD = 256;
/** The fallback sends one batch per link at most this often... */
export const RELAY_TICK_MS = 100;
/** ...and no more than this many batches a second from one phone, over all its fallback links together. */
export const RELAY_SENDS_PER_S = 20;
/** A "safe" message not acknowledged this long after it went is sent again. */
const RESEND_MS = 1200;
/** A quiet link still sends this often, so the other phone knows it's there. */
const KEEPALIVE_MS = 1500;
/** Silence this long on the fallback means the other phone is gone. */
const SILENT_MS = 12000;
/** How long the fallback waits to hear the other phone before giving up on the link. */
const MEET_MS = 9000;
/** Most of a batch, in characters (Realtime takes a few hundred kB a message; this stays well short of that). */
const BATCH_CHARS = 128 * 1024;
/** Fast messages kept for the next batch at most; older ones are let go, as a direct link would drop them. */
const FAST_KEEP = 24;
/** Messages waiting for acknowledgement at most: a phone this far behind has gone. */
const UNACKED_MAX = 4096;
/** Fallback links open on this phone right now, which share its sends. */
let relaying = 0;
/** How often each fallback link may send: RELAY_TICK_MS, or slower once several links share this phone's sends. */
export const relayGap = (links = relaying): number => Math.max(RELAY_TICK_MS, Math.ceil((Math.max(1, links) * 1000) / RELAY_SENDS_PER_S));

/** One fallback broadcast: numbered (`c`), with fast messages, numbered safe ones, an acknowledgement or a goodbye. */
interface Batch {
  c: number;
  /** Fast messages: [1 for binary (Base64), else 0, the message]. */
  f?: Array<[0 | 1, string]>;
  /** Safe messages: [number, 1 for binary, the message]. */
  s?: Array<[number, 0 | 1, string]>;
  /** Every safe message up to this number has arrived... */
  a?: number;
  /** ...and these later ones too, waiting for the ones before them (so they aren't sent again). */
  h?: number[];
  bye?: 1;
}
/** Later safe messages a batch says are in hand, at most. */
const HELD_MAX = 64;

export interface LinkOptions {
  signal: Signal;
  /** The room's topic, shared with everyone in it. */
  room: Topic;
  roomName: string;
  me: string;
  other: string;
  /** The joining phone makes the offer; the host answers. */
  offer: boolean;
  /** The secrets this link's two phones share (seal.ts): every message between them over a topic is tagged with them. */
  keys: Pair;
  /** Local tests (?net=local): no STUN, since both tabs are on one computer. */
  local?: boolean;
  /** False goes straight to the fallback (tests, and browsers without WebRTC do too). */
  direct?: boolean;
}

type Handler = (msg: Record<string, unknown>, fast: boolean) => void;
type BinHandler = (buf: Uint8Array, fast: boolean) => void;

/** A link being set up: `ready` resolves once it's open (direct or relayed), and rejects if neither comes up. */
export interface PendingLink {
  ready: Promise<Link>;
  /** Hands the link a set-up message heard on the room's topic. */
  signalIn: (event: string, payload: Record<string, unknown>) => void;
  /** Gives up on the link (the room closed, or the knock went nowhere): `ready` rejects. */
  cancel: () => void;
}

export function openLink(o: LinkOptions): PendingLink {
  const handlers: Handler[] = [];
  const binHandlers: BinHandler[] = [];
  const earlyMsgs: Array<{ msg: Record<string, unknown>; fast: boolean }> = [];
  const earlyBins: Array<{ bytes: Uint8Array; fast: boolean }> = [];
  const closers: Array<() => void> = [];
  let closed = false;

  const fireBin = (bytes: Uint8Array | null, fast: boolean) => {
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_MSG) return;
    if (binHandlers.length === 0) {
      if (earlyBins.length < 16) earlyBins.push({ bytes, fast });
      return;
    }
    for (const h of binHandlers) h(bytes, fast);
  };

  const fire = (raw: unknown, fast: boolean) => {
    if (raw instanceof ArrayBuffer) {
      fireBin(new Uint8Array(raw), fast);
      return;
    }
    if (ArrayBuffer.isView(raw)) {
      fireBin(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), fast);
      return;
    }
    if (typeof raw !== "string" || raw.length > MAX_MSG) return;
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof msg !== "object" || msg === null || Array.isArray(msg)) return;
    if (handlers.length === 0) {
      if (earlyMsgs.length < 32) earlyMsgs.push({ msg: msg as Record<string, unknown>, fast });
      return;
    }
    for (const h of handlers) h(msg as Record<string, unknown>, fast);
  };

  const shut = () => {
    if (closed) return;
    closed = true;
    for (const c of closers) c();
  };

  let pc: RTCPeerConnection | null = null;
  let fastCh: RTCDataChannel | null = null;
  let safeCh: RTCDataChannel | null = null;
  if (o.direct !== false && typeof RTCPeerConnection !== "undefined") {
    try {
      pc = new RTCPeerConnection({ iceServers: o.local ? [] : ICE });
      // Both sides make the same two channels by number, so neither waits for the other to announce them.
      fastCh = pc.createDataChannel("fast", { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
      safeCh = pc.createDataChannel("safe", { negotiated: true, id: 1, ordered: true });
      fastCh.binaryType = "arraybuffer";
      safeCh.binaryType = "arraybuffer";
    } catch {
      pc = null;
    }
  }
  let relay: Topic | null = null;

  /**
   * Says `body` to the other phone over the room's topic, tagged with this phone's secret for the link. The direct
   * link's set up goes this way, so the encryption it then agrees on is with the other phone and nobody else.
   */
  const say = (event: string, body: Record<string, unknown>) => {
    const d = JSON.stringify(body);
    o.room.send(event, { to: o.other, from: o.me, d, m: mac(o.keys.send, `${event}|${o.other}|${d}`) });
  };

  const signalIn = (event: string, p: Record<string, unknown>) => {
    if (p.to !== o.me || p.from !== o.other || closed || typeof p.d !== "string" || p.d.length > MAX_MSG) return;
    // Only the other phone can tag a message for this link: anything else on the topic is someone else's word.
    if (!macOk(o.keys.recv, `${event}|${o.me}|${p.d}`, p.m)) return;
    let b: unknown;
    try {
      b = JSON.parse(p.d);
    } catch {
      return;
    }
    if (!b || typeof b !== "object") return;
    const body = b as { sdp?: unknown; c?: unknown };
    if (event === "sdp" && typeof body.sdp === "object" && body.sdp && pc) {
      const desc = body.sdp as RTCSessionDescriptionInit;
      const conn = pc;
      void (async () => {
        try {
          await conn.setRemoteDescription(desc);
          if (desc.type === "offer") {
            await conn.setLocalDescription(await conn.createAnswer());
            say("sdp", { sdp: conn.localDescription?.toJSON() });
          }
        } catch {
          // A broken offer: the fallback takes over when the wait runs out.
        }
      })();
    } else if (event === "ice" && typeof body.c === "object" && body.c && pc) {
      void pc.addIceCandidate(body.c as RTCIceCandidateInit).catch(() => {});
    } else if (event === "relay") {
      void startRelay();
    }
  };
  if (pc) {
    pc.onicecandidate = (e) => {
      if (e.candidate) say("ice", { c: e.candidate.toJSON() });
    };
  }

  let resolveReady: (l: Link) => void = () => {};
  let rejectReady: (e: Error) => void = () => {};
  const ready = new Promise<Link>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });

  const closeHandlers: Array<() => void> = [];
  const lost = () => {
    if (closed) return;
    shut();
    for (const h of closeHandlers) h();
  };
  /** Set once the fallback is up: sends its goodbye at once. */
  let sayBye: (() => void) | null = null;
  const makeLink = (
    relayed: boolean,
    fast: (s: string) => void,
    safe: (s: string) => void,
    fastBin: (b: Uint8Array) => void,
    safeBin: (b: Uint8Array) => void,
  ): Link => ({
    relayed,
    fast: (msg) => {
      if (!closed) fast(JSON.stringify(msg));
    },
    safe: (msg) => {
      if (!closed) safe(JSON.stringify(msg));
    },
    fastBin: (buf) => {
      if (!closed) fastBin(buf);
    },
    safeBin: (buf) => {
      if (!closed) safeBin(buf);
    },
    onMessage: (h) => {
      handlers.push(h);
      if (earlyMsgs.length > 0) {
        const queued = earlyMsgs.splice(0, earlyMsgs.length);
        for (const item of queued) h(item.msg, item.fast);
      }
    },
    onBinary: (h) => {
      binHandlers.push(h);
      if (earlyBins.length > 0) {
        const queued = earlyBins.splice(0, earlyBins.length);
        for (const item of queued) h(item.bytes, item.fast);
      }
    },
    onClose: (h) => closeHandlers.push(h),
    close: () => {
      if (closed) return;
      try {
        if (relay) sayBye?.();
        else safe(JSON.stringify({ t: "bye" }));
      } catch {
        // Already gone.
      }
      shut();
    },
  });

  let opened = 0;
  const onOpen = () => {
    opened++;
    if (opened < 2 || relay || closed) return;
    clearTimeout(timer);
    const f = fastCh!;
    const sc = safeCh!;
    const toBuf = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    resolveReady(
      makeLink(
        false,
        (s) => f.readyState === "open" && f.send(s),
        (s) => sc.readyState === "open" && sc.send(s),
        (b) => f.readyState === "open" && f.send(toBuf(b)),
        (b) => sc.readyState === "open" && sc.send(toBuf(b)),
      ),
    );
  };
  if (pc && fastCh && safeCh) {
    const conn = pc;
    fastCh.onopen = onOpen;
    safeCh.onopen = onOpen;
    fastCh.onmessage = (e) => !relay && fire(e.data, true);
    safeCh.onmessage = (e) => !relay && fire(e.data, false);
    safeCh.onclose = () => !relay && lost();
    conn.onconnectionstatechange = () => {
      if (!relay && opened >= 2 && (conn.connectionState === "failed" || conn.connectionState === "closed")) lost();
    };
    closers.push(() => {
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    });
  }

  let relayStarted = false;
  async function startRelay(): Promise<void> {
    if (relayStarted || closed || opened >= 2) return;
    relayStarted = true;
    clearTimeout(timer);
    // Ask the other side to come too (once), then meet on a topic just for this pair.
    say("relay", {});
    try {
      const pairName = [o.me, o.other].sort().join(":");
      const t = await o.signal.join(`${o.roomName}:relay:${pairName}`);
      if (closed) {
        t.leave();
        throw new Error("No link");
      }
      relay = t;
      relaying++;
      closers.push(() => {
        t.leave();
        relaying--;
      });
      try {
        pc?.close();
      } catch {
        // Not needed any more.
      }

      // Going out: fast messages since the last batch, and "safe" ones (numbered) until the other phone has them.
      let count = 0;
      let sent = 0;
      let flushAt = 0;
      let flushTimer: ReturnType<typeof setTimeout> | undefined;
      let fastOut: Array<[0 | 1, string]> = [];
      let bye = false;
      const unacked = new Map<number, { bin: 0 | 1; d: string; at: number }>();
      // Coming in: the newest batch so far, the next safe message due, and any that came ahead of it.
      let lastIn = 0;
      let expect = 1;
      const early = new Map<number, { bin: 0 | 1; d: string }>();
      let heard = false;
      let seen = Date.now();

      const flush = () => {
        flushTimer = undefined;
        if (closed) return;
        const now = Date.now();
        const b: Batch = { c: ++count };
        let size = 0;
        if (fastOut.length) {
          const keep: Array<[0 | 1, string]> = [];
          for (let i = fastOut.length - 1; i >= 0 && keep.length < FAST_KEEP; i--) {
            if (size + fastOut[i][1].length > BATCH_CHARS / 2) break;
            size += fastOut[i][1].length;
            keep.unshift(fastOut[i]);
          }
          fastOut = [];
          if (keep.length) b.f = keep;
        }
        let more = false;
        // Once anything is overdue, everything still unacknowledged that went a while ago goes again with it, in
        // one batch: resending each on its own clock would send several small batches, and a steady pattern of
        // loss could keep catching the same one.
        let overdue = false;
        for (const item of unacked.values()) {
          if (item.at && now - item.at >= RESEND_MS) {
            overdue = true;
            break;
          }
        }
        for (const [n, item] of unacked) {
          if (item.at && !(overdue && now - item.at >= RESEND_MS / 3)) continue;
          if (b.s && size + item.d.length > BATCH_CHARS) {
            more = true;
            break;
          }
          (b.s ??= []).push([n, item.bin, item.d]);
          item.at = now;
          size += item.d.length;
        }
        if (expect > 1) b.a = expect - 1;
        if (early.size) b.h = [...early.keys()].sort((x, y) => x - y).slice(0, HELD_MAX);
        if (bye) b.bye = 1;
        const d = JSON.stringify(b);
        t.send("b", { from: o.me, d, m: mac(o.keys.send, `b|${o.other}|${d}`) });
        flushAt = now;
        if (more) soon();
      };
      /** The next batch goes as soon as this link's turn comes round (see relayGap). */
      const soon = () => {
        if (flushTimer !== undefined || closed) return;
        flushTimer = setTimeout(flush, Math.max(0, flushAt + relayGap() - Date.now()));
      };
      closers.push(() => clearTimeout(flushTimer));
      sayBye = () => {
        bye = true;
        clearTimeout(flushTimer);
        flush();
      };

      let met: () => void = () => {};
      const meeting = new Promise<void>((r) => (met = r));
      t.on((event, p) => {
        if (event !== "b" || p.from !== o.other || closed || typeof p.d !== "string" || p.d.length > BATCH_CHARS * 2) return;
        if (!macOk(o.keys.recv, `b|${o.me}|${p.d}`, p.m)) return;
        let b: Batch;
        try {
          b = JSON.parse(p.d) as Batch;
        } catch {
          return;
        }
        // Batches are numbered by the phone that sent them: one heard before (said again, by anyone) is let go.
        if (!b || typeof b !== "object" || typeof b.c !== "number" || !(b.c > lastIn)) return;
        lastIn = b.c;
        seen = Date.now();
        if (!heard) {
          heard = true;
          met();
        }
        if (typeof b.a === "number") {
          for (const n of unacked.keys()) {
            if (n > b.a) break;
            unacked.delete(n);
          }
        }
        // The other phone keeps these until the ones before them come, so they needn't go again.
        if (Array.isArray(b.h)) for (const n of b.h.slice(0, HELD_MAX)) if (typeof n === "number") unacked.delete(n);
        if (Array.isArray(b.s)) {
          for (const item of b.s) {
            if (!Array.isArray(item)) continue;
            const [n, bin, d] = item;
            // Only the next few in line are kept for later: a number far ahead (or not a whole one) would wait forever.
            if (Number.isInteger(n) && n >= expect && n < expect + RELAY_AHEAD && typeof d === "string") early.set(n, { bin: bin === 1 ? 1 : 0, d });
          }
          while (early.has(expect)) {
            const item = early.get(expect)!;
            early.delete(expect);
            expect++;
            if (item.bin) fireBin(base64ToBytes(item.d), false);
            else fire(item.d, false);
          }
          // The acknowledgement goes back with the next batch.
          soon();
        }
        if (Array.isArray(b.f)) {
          for (const item of b.f.slice(-FAST_KEEP)) {
            if (!Array.isArray(item) || typeof item[1] !== "string") continue;
            if (item[0] === 1) fireBin(base64ToBytes(item[1]), true);
            else fire(item[1], true);
          }
        }
        if (b.bye === 1) lost();
      });

      // A relay has no "closed" of its own: silence for long enough means the other phone is gone. Until it has been
      // heard, this phone calls on the pair's topic every moment; after, it keeps in touch and resends what's missing.
      const tick = setInterval(() => {
        if (closed) return;
        const now = Date.now();
        if ((heard && now - seen > SILENT_MS) || unacked.size > UNACKED_MAX) {
          lost();
          return;
        }
        let due = now - flushAt >= (heard ? KEEPALIVE_MS : 300);
        if (!due) {
          for (const item of unacked.values()) {
            if (item.at && now - item.at >= RESEND_MS) {
              due = true;
              break;
            }
          }
        }
        if (due) soon();
      }, 250);
      closers.push(() => clearInterval(tick));
      soon();
      // Up once the other phone has been heard here: until then, nobody may be there at all (a knock said again
      // by someone else gets no further than this).
      let giveUp: ReturnType<typeof setTimeout> | undefined;
      const gaveUp = await Promise.race([meeting.then(() => false), new Promise<boolean>((r) => (giveUp = setTimeout(() => r(true), MEET_MS)))]);
      clearTimeout(giveUp);
      if (gaveUp || closed) throw new Error("No link");
      const queueFast = (bin: 0 | 1, d: string) => {
        fastOut.push([bin, d]);
        if (fastOut.length > FAST_KEEP * 2) fastOut.splice(0, fastOut.length - FAST_KEEP);
        soon();
      };
      const queueSafe = (bin: 0 | 1, d: string) => {
        unacked.set(++sent, { bin, d, at: 0 });
        soon();
      };
      resolveReady(
        makeLink(
          true,
          (d) => queueFast(0, d),
          (d) => queueSafe(0, d),
          (b) => queueFast(1, bytesToBase64(b)),
          (b) => queueSafe(1, bytesToBase64(b)),
        ),
      );
    } catch (err) {
      shut();
      rejectReady(err instanceof Error ? err : new Error("No link"));
    }
  }
  const timer = setTimeout(() => void startRelay(), pc ? DIRECT_MS : 0);
  closers.push(() => clearTimeout(timer));

  if (o.offer && pc) {
    const conn = pc;
    void (async () => {
      try {
        await conn.setLocalDescription(await conn.createOffer());
        say("sdp", { sdp: conn.localDescription?.toJSON() });
      } catch {
        void startRelay();
      }
    })();
  }
  const cancel = () => {
    if (closed) return;
    shut();
    rejectReady(new Error("No link"));
  };
  return { ready, signalIn, cancel };
}
