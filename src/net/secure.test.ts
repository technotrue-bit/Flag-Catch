/**
 * What someone else on the site's Realtime can and can't do to a room. Phones meet over topics that anyone who knows
 * a room's code can hear and speak on, so everything that matters there is tagged with secrets only the two phones of
 * a link share, or signed with the key a phone's ticket names (seal.ts, ticket.ts, room.ts, peer.ts).
 */
import { afterEach, describe, expect, it } from "vitest";
import { NO_INPUT, STEP, step } from "../sim";
import { InputSender } from "./inputs";
import { hostMatch, newSetup } from "./match";
import { RELAY_TICK_MS, openLink, relayGap } from "./peer";
import { GuestRoom, HostRoom, type RoomEnv, type RoomEvents, type RoomState } from "./room";
import { type IdKey, b64u, half, idKey } from "./seal";
import { type Signal, localSignal } from "./signal";
import { checkTicket, vouched } from "./ticket";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out");
    await wait(20);
  }
};

const closers: Array<() => void> = [];
afterEach(() => {
  while (closers.length) closers.pop()!();
});

type Spy = (topic: string, event: string, payload: Record<string, unknown>) => void;
type Drop = (topic: string, event: string, payload: Record<string, unknown>) => boolean;

/** The tabs stand-in for Realtime, which also tells `spy` everything sent through it, and loses what `drop` says. */
function watched(spy?: Spy, drop?: Drop): Signal {
  const inner = localSignal();
  closers.push(() => inner.close());
  return {
    async join(name) {
      const t = await inner.join(name);
      return {
        send(event, payload) {
          spy?.(name, event, payload);
          if (!drop?.(name, event, payload)) t.send(event, payload);
        },
        on: (h) => t.on(h),
        leave: () => t.leave(),
      };
    },
    close: () => inner.close(),
  };
}

const tag = () => Math.random().toString(36).slice(2, 7);

/** A phone with a plain test ticket ("local:" and a name), as the room tests use. */
function plain(name: string, signal: Signal = watched()): RoomEnv {
  return {
    signal,
    me: { id: `${name.toLowerCase()}-${tag()}`, ticket: `local:${name}`, who: { name, uid: name, exp: Infinity } },
    check: async (t) => (typeof t === "string" && t.startsWith("local:") ? { name: t.slice(6), uid: t.slice(6), exp: Infinity } : null),
    local: true,
  };
}

/** A stand-in for the site: signs tickets with its own key, as /api/match-ticket does. */
async function site() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const sign = async (data: object) => {
    const body = b64u(new TextEncoder().encode(JSON.stringify(data)));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(body)));
    return `${body}.${b64u(sig)}`;
  };
  return { jwk, sign };
}
type Site = Awaited<ReturnType<typeof site>>;

/** A phone whose ticket (version 2) names a key it made for this visit, as on the site once it does keys. */
async function bound(s: Site, name: string, signal: Signal = watched()): Promise<RoomEnv & { key: IdKey }> {
  const key = (await idKey())!;
  const ticket = await s.sign({ v: 2, h: name, u: name.toLowerCase(), e: Date.now() + 3600_000, k: key.pub });
  const who = (await checkTicket(ticket, s.jwk))!;
  return { signal, me: { id: `${name.toLowerCase()}-${tag()}`, ticket, who, sign: (t) => key.sign(t) }, check: (t) => checkTicket(t, s.jwk), local: true, key };
}

function phone() {
  const p = { states: [] as RoomState[], starts: [] as number[], snaps: 0, closed: [] as string[], on: null as unknown as RoomEvents };
  p.on = {
    change: (s) => p.states.push(s),
    start: (_setup, me) => p.starts.push(me),
    snap: () => p.snaps++,
    events: () => {},
    left: () => {},
    closed: (why) => p.closed.push(why),
  };
  return p;
}
const rules = { world: "home", mode: "capture" as const, difficulty: "medium" as const };
const lion = { animal: "lion", medic: false };

describe("someone else on the room's topics", () => {
  it("can't turn a phone away or send it elsewhere with made-up answers, or a copy of the host's answer to another", async () => {
    const ana = plain("Ana");
    const host = new HostRoom(ana, lion, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const eve = plain("Eve");
    const topic = await eve.signal.join(`fc:room:${host.code}`);
    closers.push(() => topic.leave());
    const eveHalf = await half();
    let realOk: Record<string, unknown> | null = null;
    topic.on((event, p) => {
      if (event === "ok" && p.from === ana.me.id) realOk ??= p;
      if (event !== "hello" || p.from === eve.me.id) return;
      // Every knock is answered at once: refused plainly, refused and welcomed with a key of Eve's but no tag that
      // fits, and (once there is one) welcomed with the host's real answer to someone else.
      topic.send("nope", { to: p.from, why: "full" });
      topic.send("nope", { to: p.from, from: ana.me.id, why: "full", ek: eveHalf.pub, ticket: ana.me.ticket, m: "A".repeat(22) });
      topic.send("ok", { to: p.from, from: eve.me.id, host: eve.me.id, ek: eveHalf.pub, ticket: eve.me.ticket, m: "B".repeat(22) });
      if (realOk) topic.send("ok", { ...realOk, to: p.from });
    });
    const cal = new GuestRoom(plain("Cal"), lion, host.code, phone().on);
    closers.push(() => cal.leave());
    await cal.begin();
    expect(realOk).not.toBeNull();
    const bea = new GuestRoom(plain("Bea"), lion, host.code, phone().on);
    closers.push(() => bea.leave());
    await bea.begin();
    await until(() => host.state().members.length === 3);
    expect(host.state().members.map((m) => m.name)).toEqual(["Ana", "Cal", "Bea"]);
  }, 20000);

  it("can't speak for either phone on an open link: forged, replayed and goodbye batches are all let go", async () => {
    const beaBatches: Array<Record<string, unknown>> = [];
    const ana = plain("Ana");
    const beaEnv = plain(
      "Bea",
      watched((topicName, event, p) => {
        if (topicName.includes(":relay:") && event === "b") beaBatches.push(p);
      }),
    );
    const host = new HostRoom(ana, lion, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const bea = new GuestRoom(beaEnv, lion, host.code, phone().on);
    closers.push(() => bea.leave());
    await bea.begin();
    expect(bea.relayed).toBe(true);
    await until(() => host.state().members.length === 2);
    bea.pick({ animal: "shark", medic: false });
    await until(() => host.state().members[1].animal === "shark");
    bea.pick({ animal: "frog", medic: false });
    await until(() => host.state().members[1].animal === "frog");

    const eve = plain("Eve");
    const relay = await eve.signal.join(`fc:room:${host.code}:relay:${[ana.me.id, beaEnv.me.id].sort().join(":")}`);
    closers.push(() => relay.leave());
    // Everything Bea said, said again (the shark pick among it); Bea "leaving"; and a pick with a made-up tag.
    for (const p of beaBatches) relay.send("b", p);
    relay.send("b", { from: beaEnv.me.id, d: JSON.stringify({ c: 1e9, bye: 1 }), m: "A".repeat(22) });
    relay.send("b", { from: beaEnv.me.id, d: JSON.stringify({ c: 2e9, s: [[99, 0, JSON.stringify({ t: "pick", animal: "lion", medic: false })]] }), m: "B".repeat(22) });
    await wait(800);
    expect(host.state().members.map((m) => [m.name, m.animal])).toEqual([
      ["Ana", "lion"],
      ["Bea", "frog"],
    ]);
    // The link itself still works.
    bea.pick({ animal: "penguin", medic: false });
    await until(() => host.state().members[1].animal === "penguin");
  }, 20000);
});

describe("tickets that name a key", () => {
  it("are read with their key, and only that key's signature vouches for what their holder says", async () => {
    const s = await site();
    const key = (await idKey())!;
    const later = Date.now() + 3600_000;
    const who = (await checkTicket(await s.sign({ v: 2, h: "SkyRacer", u: "abc", e: later, k: key.pub }), s.jwk))!;
    expect(who).toEqual({ name: "SkyRacer", uid: "abc", exp: later, key: key.pub });
    expect(await vouched(who, "fc-join|ABCD|me|ek", await key.sign("fc-join|ABCD|me|ek"))).toBe(true);
    expect(await vouched(who, "fc-join|ABCD|me|ek", await (await idKey())!.sign("fc-join|ABCD|me|ek"))).toBe(false);
    expect(await vouched({ name: "Old", uid: "o", exp: later }, "x", "y")).toBe(false);
    // A version 2 ticket without a proper key isn't a ticket.
    expect(await checkTicket(await s.sign({ v: 2, h: "SkyRacer", u: "abc", e: later }), s.jwk)).toBeNull();
    expect(await checkTicket(await s.sign({ v: 2, h: "SkyRacer", u: "abc", e: later, k: { x: "short", y: "short" } }), s.jwk)).toBeNull();
    expect(await checkTicket(await s.sign({ v: 3, h: "SkyRacer", u: "abc", e: later, k: key.pub }), s.jwk)).toBeNull();
  });

  it("can't be used by whoever copies one off the topic, and a knock said again gets no seat", async () => {
    const s = await site();
    const ana = await bound(s, "Ana");
    const host = new HostRoom(ana, lion, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const eve = await bound(s, "Eve");
    const topic = await eve.signal.join(`fc:room:${host.code}`);
    closers.push(() => topic.leave());
    const knocks: Array<Record<string, unknown>> = [];
    topic.on((event, p) => {
      if (event === "hello") knocks.push(p);
    });

    const b = phone();
    const beaEnv = await bound(s, "Bea");
    const bea = new GuestRoom(beaEnv, lion, host.code, b.on);
    closers.push(() => bea.leave());
    await bea.begin();
    await until(() => host.state().members.length === 2);
    // Bea's phone checked both names, each with its holder's own signed word for being here.
    await until(() => b.states.at(-1)?.members.length === 2);
    expect(b.states.at(-1)!.members.map((m) => [m.name, m.host, m.you])).toEqual([
      ["Ana", true, false],
      ["Bea", false, true],
    ]);

    // Bea's ticket, in a knock of Eve's own: Eve can only sign with her own key.
    const copied = knocks.find((p) => p.from === beaEnv.me.id)!;
    const mallory = new GuestRoom({ ...eve, me: { ...eve.me, ticket: String(copied.ticket), who: beaEnv.me.who } }, lion, host.code, phone().on);
    closers.push(() => mallory.leave());
    await expect(mallory.begin()).rejects.toThrow("ticket");

    // Bea's whole knock, said again once she's gone: a link is set up for a phone that never answers, and no seat.
    bea.leave();
    await until(() => host.state().members.length === 1);
    topic.send("hello", copied);
    await wait(1500);
    expect(host.state().members.map((m) => m.name)).toEqual(["Ana"]);

    // A ticket without a key, now that the site hands them out: a page from before, told to reload.
    const v1 = await s.sign({ v: 1, h: "Old", u: "old", e: Date.now() + 3600_000 });
    const old: RoomEnv = { signal: watched(), me: { id: `old-${tag()}`, ticket: v1, who: (await checkTicket(v1, s.jwk))! }, check: (t) => checkTicket(t, s.jwk), local: true };
    const stale = new GuestRoom(old, lion, host.code, phone().on);
    closers.push(() => stale.leave());
    await expect(stale.begin()).rejects.toThrow("update");
  }, 30000);
});

describe("the fallback over the site's Realtime", () => {
  it("sends a handful of broadcasts a second each way, however busy the match", async () => {
    const sent = new Map<string, number>();
    const count: Spy = (topicName, event, p) => {
      if (topicName.includes(":relay:") && event === "b") sent.set(String(p.from), (sent.get(String(p.from)) ?? 0) + 1);
    };
    const ana = plain("Ana", watched(count));
    const beaEnv = plain("Bea", watched(count));
    const host = new HostRoom(ana, lion, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const b = phone();
    const bea = new GuestRoom(beaEnv, { animal: "penguin", medic: false }, host.code, b.on);
    closers.push(() => bea.leave());
    await bea.begin();
    await until(() => host.state().members.length === 2);
    const setup = newSetup(5, "capture", "home", "medium", host.seats());
    const m = hostMatch(setup);
    host.start(setup);
    await until(() => b.starts.length === 1);
    const seat = b.starts[0];
    sent.clear();
    const sender = new InputSender();
    const start = Date.now();
    let steps = 0;
    let heard = 0;
    while (Date.now() - start < 3000) {
      const input = host.input(seat);
      if (input) heard++;
      step(m, NO_INPUT, (p) => (p.id === seat ? (input ?? NO_INPUT) : NO_INPUT));
      steps++;
      // Snapshots and events as a host sends them, and this phone's input every single step (far more than it does).
      if (steps % 3 === 0) {
        host.send(m, steps / 3);
        host.sendEvents(m.time, [...m.events]);
      }
      sender.add({ ...NO_INPUT, dirX: 1 });
      bea.sendInput(sender.frames());
      await wait(STEP * 1000);
    }
    const secs = (Date.now() - start) / 1000;
    const most = 1000 / RELAY_TICK_MS + 1.5;
    expect(sent.get(ana.me.id)! / secs).toBeLessThanOrEqual(most);
    expect(sent.get(beaEnv.me.id)! / secs).toBeLessThanOrEqual(most);
    // ...and the match still went across both ways.
    expect(b.snaps).toBeGreaterThan(10);
    expect(heard).toBeGreaterThan(steps / 2);
  }, 30000);

  it("shares one phone's sends between all its fallback links", () => {
    expect(relayGap(1)).toBe(RELAY_TICK_MS);
    expect(relayGap(2)).toBe(RELAY_TICK_MS);
    expect(relayGap(4)).toBe(200);
    expect(relayGap(7)).toBe(350);
  });

  it("still delivers every safe message, in order, when broadcasts go missing", async () => {
    for (const seed of [1, 2, 3]) {
      // A seeded coin: about a third of one way's batches and a quarter of the other's are lost (never a goodbye,
      // which isn't sent again).
      let r = seed * 2654435761;
      const coin = () => ((r = (Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
      const lose = (share: number): Drop => (_t, event, p) => event === "b" && !String(p.d).includes('"bye"') && coin() < share;
      const ha = await half();
      const hb = await half();
      const name = `fc:room:LOSS${seed}`;
      const ka = (await ha.pair(hb.pub, `${name}|a|b`, "a", "b"))!;
      const kb = (await hb.pair(ha.pub, `${name}|a|b`, "b", "a"))!;
      const sa = watched(undefined, lose(0.33));
      const sb = watched(undefined, lose(0.25));
      const ra = await sa.join(name);
      const rb = await sb.join(name);
      const a = openLink({ signal: sa, room: ra, roomName: name, me: "a", other: "b", offer: true, keys: ka, direct: false, local: true });
      const b = openLink({ signal: sb, room: rb, roomName: name, me: "b", other: "a", offer: false, keys: kb, direct: false, local: true });
      ra.on((e, p) => a.signalIn(e, p));
      rb.on((e, p) => b.signalIn(e, p));
      const [la, lb] = await Promise.all([a.ready, b.ready]);
      const got: number[] = [];
      const fast: number[] = [];
      let gone = false;
      lb.onMessage((msg, isFast) => (isFast ? fast : got).push(Number(msg.n)));
      lb.onClose(() => (gone = true));
      for (let i = 0; i < 60; i++) {
        la.safe({ n: i });
        la.fast({ n: i });
        await wait(10);
      }
      await until(() => got.length === 60, 15000);
      expect(got, `seed ${seed}`).toEqual(Array.from({ length: 60 }, (_, i) => i));
      expect(fast.length).toBeGreaterThan(20);
      la.close();
      await until(() => gone, 3000);
    }
  }, 60000);
});

describe("leaving while the link comes up", () => {
  it("takes the link with it, so the host doesn't keep a seat for nobody", async () => {
    const host = new HostRoom(plain("Ana"), lion, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    let bea: GuestRoom | null = null;
    let left = false;
    // Bea leaves the moment her phone asks the host to meet on the fallback: the host said yes, and the link is
    // coming up.
    const env = plain(
      "Bea",
      watched((topicName, event) => {
        if (!left && !topicName.includes(":relay:") && event === "relay") {
          left = true;
          queueMicrotask(() => bea?.leave());
        }
      }),
    );
    bea = new GuestRoom(env, lion, host.code, phone().on);
    const result = await bea.begin().then(
      () => "in",
      (err: Error) => err.message,
    );
    expect([left, result]).toEqual([true, "closed"]);
    await wait(2000);
    expect(host.state().members.map((m) => m.name)).toEqual(["Ana"]);
  }, 20000);
});
