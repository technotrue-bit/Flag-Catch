/**
 * Phones in a room, end to end, in one process: rooms meet over the BroadcastChannel stand-in for the site's
 * Realtime, and (Node having no WebRTC) every link takes the fallback path through it using binary delta frames.
 * A real match then runs between them: the host steps it with everyone's canonical input, and guests draw in
 * canonical coordinates while predicting their own animal ahead of the host.
 */
import { afterEach, describe, expect, it } from "vitest";
import { NO_INPUT, STEP, type Input, type SimEvent, predict, step } from "../sim";
import { EventQueue, SnapBuffer } from "./client";
import { InputSender } from "./inputs";
import { type OnlineSetup, SETUP_VERSION, guestMatch, hostMatch, newSetup } from "./match";
import { GuestRoom, HostRoom, KEYFRAME_GAP_MS, type RoomEnv, type RoomEvents, type RoomState, cleanCode, newCode } from "./room";
import { half } from "./seal";
import { localSignal } from "./signal";
import { type Snap, applyMe, applySnap } from "./snap";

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

function env(name: string): RoomEnv {
  const signal = localSignal();
  closers.push(() => signal.close());
  return {
    signal,
    me: { id: `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}`, ticket: `local:${name}`, who: { name, uid: name, exp: Infinity } },
    check: async (t) => (typeof t === "string" && t.startsWith("local:") && t !== "local:Faker" ? { name: t.slice(6), uid: t.slice(6), exp: Infinity } : null),
    local: true,
  };
}

interface Phone {
  states: RoomState[];
  starts: Array<{ setup: OnlineSetup; me: number }>;
  snaps: Snap[];
  events: Array<{ t: number; list: SimEvent[] }>;
  left: number[];
  closed: string[];
  on: RoomEvents;
}
function phone(): Phone {
  const p: Phone = { states: [], starts: [], snaps: [], events: [], left: [], closed: [], on: null as unknown as RoomEvents };
  p.on = {
    change: (s) => p.states.push(s),
    start: (setup, me) => p.starts.push({ setup, me }),
    snap: (s) => p.snaps.push(s),
    events: (t, list) => p.events.push({ t, list }),
    left: (seat) => p.left.push(seat),
    closed: (why) => p.closed.push(why),
  };
  return p;
}
const rules = { world: "home", mode: "capture" as const, difficulty: "medium" as const };

describe("online rooms", () => {
  it("room codes have no vowels or look-alikes, and typed codes are tidied", () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^[BCDFGHJKMNPQRTVWXZ2346789]{4}$/);
    expect(cleanCode(" bk-q7 ")).toBe("BKQ7");
    expect(cleanCode("BKA7")).toBeNull();
    expect(cleanCode("BK7")).toBeNull();
  });

  it("friends join with the code, land on both teams, and play a whole match over binary delta snapshots", async () => {
    const h = phone();
    const host = new HostRoom(env("Ana"), { animal: "lion", medic: false }, rules, false, h.on);
    closers.push(() => host.leave());
    await host.begin();

    const b = phone();
    const bea = new GuestRoom(env("Bea"), { animal: "penguin", medic: false }, host.code, b.on);
    closers.push(() => bea.leave());
    await bea.begin();
    const c = phone();
    const cal = new GuestRoom(env("Cal"), { animal: "axolotl", medic: true }, host.code, c.on);
    closers.push(() => cal.leave());
    await cal.begin();
    expect(bea.relayed).toBe(true);

    await until(() => host.state().members.length === 3);
    await until(() => (b.states.at(-1)?.members.length ?? 0) === 3 && (c.states.at(-1)?.members.length ?? 0) === 3);
    const members = host.state().members;
    expect(members.map((m) => [m.name, m.team])).toEqual([
      ["Ana", 0],
      ["Bea", 1],
      ["Cal", 0],
    ]);
    expect(b.states.at(-1)!.members.find((m) => m.you)?.name).toBe("Bea");
    expect(c.states.at(-1)!.members.find((m) => m.host)?.name).toBe("Ana");

    bea.pick({ animal: "shark", medic: false });
    await until(() => host.state().members.find((m) => m.name === "Bea")?.animal === "shark");

    // A ticket that doesn't check out is turned away.
    const f = phone();
    const fake = new GuestRoom({ ...env("Faker") }, { animal: "lion", medic: false }, host.code, f.on);
    await expect(fake.begin()).rejects.toThrow("ticket");

    const setup = newSetup(5, "capture", "home", "medium", host.seats());
    const m = hostMatch(setup);
    host.start(setup);
    await until(() => b.starts.length === 1 && c.starts.length === 1);
    const beaSeat = b.starts[0].me;
    const calSeat = c.starts[0].me;
    const bm = guestMatch(b.starts[0].setup, beaSeat);
    const cm = guestMatch(c.starts[0].setup, calSeat);
    expect(bm.localPlayerId).toBe(beaSeat);
    expect(bm.players[beaSeat].team).toBe(1);
    expect(bm.players[beaSeat].def.id).toBe("shark");
    expect(cm.players[calSeat].medic).toBe(true);

    const sender = new InputSender();
    const pending: Array<{ seq: number; input: Input }> = [];
    const buf = new SnapBuffer();
    const queue = new EventQueue();
    let acked = 0;
    let used = 0;
    let steps = 0;
    const start = Date.now();
    while (Date.now() - start < 4000) {
      const inputs = new Map<number, Input>();
      for (const s of [beaSeat, calSeat]) {
        const input = host.input(s);
        m.players[s].cpu = !input;
        if (input) inputs.set(s, input);
      }
      step(m, NO_INPUT, (p) => inputs.get(p.id) ?? NO_INPUT);
      const ev = [...m.events];
      steps++;
      if (steps % 3 === 0) {
        host.send(m, steps / 3);
        host.sendEvents(m.time, ev);
      }
      const me = bm.players[beaSeat];
      const input: Input = Date.now() - start < 3000 ? { ...NO_INPUT, dirX: Math.sin(steps / 40), dirZ: Math.cos(steps / 40) } : NO_INPUT;
      pending.push({ seq: sender.add(input), input });
      predict(bm, me, input);
      if (steps % 6 === 0) bea.sendInput(sender.frames());
      for (; used < b.snaps.length; used++) {
        const s = b.snaps[used];
        buf.push(s, Date.now() / 1000);
        if (s.me && typeof s.a === "number" && s.a >= acked) {
          acked = s.a;
          applyMe(bm, s.me);
          const left = pending.filter((q) => q.seq > acked);
          pending.length = 0;
          pending.push(...left);
          for (const q of pending) predict(bm, me, q.input);
        }
      }
      for (const e of b.events.splice(0)) queue.push(e.t, e.list);
      await wait(STEP * 1000);
    }
    await wait(800);
    for (; used < b.snaps.length; used++) {
      const s = b.snaps[used];
      buf.push(s, Date.now() / 1000);
    }
    for (let i = 0; i < 30; i++) {
      const inputs = new Map<number, Input>();
      for (const s of [beaSeat]) {
        const input = host.input(s);
        if (input) inputs.set(s, input);
      }
      step(m, NO_INPUT, (p) => inputs.get(p.id) ?? NO_INPUT);
    }
    expect(b.snaps.length).toBeGreaterThan(20);
    expect(c.snaps.length).toBeGreaterThan(20);
    const hb = m.players[beaSeat];
    const travelled = Math.hypot(hb.x - setupStart(setup, beaSeat).x, hb.z - setupStart(setup, beaSeat).z);
    expect(travelled).toBeGreaterThan(5);
    expect(Math.abs(hb.x - bm.players[beaSeat].x)).toBeLessThan(1.5);
    expect(Math.abs(hb.z - bm.players[beaSeat].z)).toBeLessThan(1.5);
    // Cal's phone draws the host where the host is in canonical coordinates.
    const last = c.snaps.at(-1)!;
    applySnap(cm, last, last, 1, calSeat);
    expect(cm.players[0].x).toBeCloseTo(m.players[0].x, 0);
    expect(buf.newest()?.t ?? 0).toBeGreaterThan(1);

    // Cal leaves mid match: the host hears which seat a CPU takes over.
    cal.leave();
    await until(() => h.left.length === 1);
    expect(h.left[0]).toBe(calSeat);
    await until(() => host.input(calSeat) === null);

    // The host leaves: Bea's room closes.
    host.leave();
    await until(() => b.closed.length === 1, 20000);
    expect(b.closed[0]).toBe("host");
  }, 40000);

  it("quick match finds an open room, and an open room starts by itself once a second player is in", async () => {
    const { findRooms, AUTO_START_S } = await import("./room");
    const h = phone();
    const host = new HostRoom(env("Eve"), { animal: "lion", medic: false }, rules, true, h.on);
    closers.push(() => host.leave());
    await host.begin();
    const secret = new HostRoom(env("Gus"), { animal: "lion", medic: false }, rules, false, phone().on);
    closers.push(() => secret.leave());
    await secret.begin();
    const e = env("Fin");
    const found = await findRooms(e.signal, 3500);
    expect(found).toEqual([host.code]);
    const g = new GuestRoom(e, { animal: "frog", medic: false }, found[0], phone().on);
    closers.push(() => g.leave());
    await g.begin();
    await until(() => host.state().members.length === 2);
    const auto = host.state().autoIn ?? 0;
    expect(auto).toBeGreaterThan(AUTO_START_S - 3);
    expect(host.due()).toBe(false);
  }, 20000);

  it("one account comes into a room once, whichever phone it knocks from", async () => {
    const host = new HostRoom(env("Ana"), { animal: "lion", medic: false }, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const bea = new GuestRoom(env("Bea"), { animal: "penguin", medic: false }, host.code, phone().on);
    closers.push(() => bea.leave());
    await bea.begin();
    await until(() => host.state().members.length === 2);
    // The same names are the same accounts here (see env): a second Bea, and the host's own account, are turned away.
    const again = new GuestRoom(env("Bea"), { animal: "frog", medic: false }, host.code, phone().on);
    closers.push(() => again.leave());
    await expect(again.begin()).rejects.toThrow("twice");
    const ana = new GuestRoom(env("Ana"), { animal: "frog", medic: false }, host.code, phone().on);
    closers.push(() => ana.leave());
    await expect(ana.begin()).rejects.toThrow("twice");
    expect(host.state().members.map((m) => m.name)).toEqual(["Ana", "Bea"]);
  }, 20000);

  it("two knocks from one phone while its ticket is checked let it in once", async () => {
    const slow = env("Ana");
    const check = slow.check;
    slow.check = async (t) => {
      await wait(80);
      return check(t);
    };
    const host = new HostRoom(slow, { animal: "lion", medic: false }, rules, false, phone().on);
    closers.push(() => host.leave());
    await host.begin();
    const knocker = env("Bea");
    const topic = await knocker.signal.join(`fc:room:${host.code}`);
    closers.push(() => topic.leave());
    const oks: unknown[] = [];
    topic.on((event, p) => {
      if (event === "ok" && p.to === knocker.me.id) oks.push(p);
    });
    const hello = { to: host.code, from: knocker.me.id, v: SETUP_VERSION, ticket: knocker.me.ticket, picks: { animal: "frog", medic: false }, ek: (await half()).pub };
    topic.send("hello", hello);
    topic.send("hello", hello);
    topic.send("hello", hello);
    await wait(400);
    expect(oks.length).toBe(1);
  }, 20000);

  it("a phone asking for whole snapshots over and over gets one now and then, and a burst of picks one room list", async () => {
    const h = phone();
    const host = new HostRoom(env("Ana"), { animal: "lion", medic: false }, rules, false, h.on);
    closers.push(() => host.leave());
    await host.begin();
    const b = phone();
    const bea = new GuestRoom(env("Bea"), { animal: "penguin", medic: false }, host.code, b.on);
    closers.push(() => bea.leave());
    await bea.begin();
    await until(() => host.state().members.length === 2);

    const before = b.states.length;
    for (let i = 0; i < 30; i++) bea.pick({ animal: i % 2 ? "shark" : "frog", medic: false });
    bea.pick({ animal: "croc", medic: false });
    await until(() => host.state().members.find((m) => m.name === "Bea")?.animal === "croc");
    await wait(400);
    expect(b.states.length - before).toBeLessThanOrEqual(4);
    expect(b.states.at(-1)!.members.find((m) => m.you)?.animal).toBe("croc");

    const setup = newSetup(5, "capture", "home", "medium", host.seats());
    hostMatch(setup);
    host.start(setup);
    type Inside = { guests: Map<string, { delta: { needKeyframe: boolean } | null }>; fromGuest(g: unknown, msg: unknown, fast: boolean): void };
    const inside = host as unknown as Inside;
    const g = [...inside.guests.values()][0];
    g.delta!.needKeyframe = false;
    inside.fromGuest(g, { t: "kf" }, true);
    expect(g.delta!.needKeyframe).toBe(true);
    g.delta!.needKeyframe = false;
    for (let i = 0; i < 20; i++) inside.fromGuest(g, { t: "kf" }, true);
    expect(g.delta!.needKeyframe).toBe(false);
    await wait(KEYFRAME_GAP_MS + 30);
    inside.fromGuest(g, { t: "kf" }, false);
    expect(g.delta!.needKeyframe).toBe(true);
  }, 20000);

  it("a code nobody is using says so", async () => {
    const g = new GuestRoom(env("Dee"), { animal: "lion", medic: false }, "BBBB", phone().on);
    await expect(g.begin()).rejects.toThrow("none");
  }, 12000);
});

function setupStart(setup: OnlineSetup, seat: number) {
  const fresh = hostMatch({ ...setup });
  return fresh.players[seat];
}
