import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { LIFT, canLift, hang, lifted, liftable, liftReady } from "./lift";
import { eventOk } from "./net/room";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { type Input, type Match, type SimEvent, NO_INPUT, STEP, createMatch, dropFlag, pop, predict, setAnimal, step, tune } from "./sim";
import { STEALTH, cloaked, laserCandidate } from "./stealth";
import { surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You in the Stealth Eagle, flying +z over the middle of the island; everyone else parked wherever a test puts them. */
function sky(perTeam = 5): { m: Match; me: P; mates: P[]; foe: P } {
  const m = createMatch({ seed: 5, humanAnimal: "eagle", perTeam, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  const me = m.players[0];
  for (const p of m.players) {
    if (p === me) continue;
    // (Not CPUs, so they do only what a test tells them. Reckoned as CPUs for GRAB, it makes no difference here.)
    p.cpu = false;
    p.out = 9999;
    p.stun = 0;
  }
  me.x = 0;
  me.z = -20;
  me.heading = 0;
  me.shieldT = 0;
  const mates = m.players.filter((o) => o.team === me.team && o !== me);
  mates.forEach((o, i) => setAnimal(o, ["lion", "wolf", "penguin", "croc"][i % 4]));
  const foe = m.players.find((o) => o.team !== me.team)!;
  setAnimal(foe, "lion");
  return { m, me, mates, foe };
}

/** Put someone on the ground at (x, z), up and well. */
function stand(p: P, x: number, z: number): void {
  p.out = 0;
  p.stun = 0;
  p.shieldT = 0;
  p.maxHp = Math.max(p.maxHp, 3);
  p.hp = p.maxHp;
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.vy = 0;
  p.onSurface = true;
  p.speed = p.sx = p.sz = p.kx = p.kz = 0;
}

const ahead: Input = { ...NO_INPUT, dirX: 0, dirZ: 1 };
const grab: Input = { ...ahead, plant: true };

function run(m: Match, secs: number, mine: Input, theirs?: (p: P) => Input): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < Math.round(secs / STEP); i++) {
    step(m, mine, theirs ?? (() => NO_INPUT));
    seen.push(...m.events);
  }
  return seen;
}
const lifts = (seen: SimEvent[]) => seen.filter((e): e is Extract<SimEvent, { kind: "lift" }> => e.kind === "lift");

/** Take hold of `o` right where the plane is, and fly on till they're up. */
function carry(m: Match, me: P, ...who: P[]): void {
  who.forEach((o, i) => stand(o, me.x + (i ? 1.5 : -1.5), me.z + 1));
  run(m, STEP, grab);
  run(m, 0.6, ahead);
  for (const o of who) expect(o.liftBy).toBe(me.id);
}

describe("the Stealth Eagle's lift", () => {
  it("picks up a teammate it flies over, carries them, and sets them down on the next press", () => {
    const { m, me, mates } = sky();
    const o = mates[0];
    carry(m, me, o);
    // Hanging right under the plane, clear of the ground, wherever it goes.
    run(m, 1, { ...ahead, climb: 1 });
    expect(Math.hypot(o.x - me.x, o.z - me.z)).toBeLessThan(0.01);
    expect(o.y).toBeCloseTo(me.y - LIFT.hang, 3);
    expect(o.y - surfaceHeight(o.x, o.z)).toBeGreaterThan(2);
    const [x, z] = [o.x, o.z];
    const seen = run(m, STEP, grab);
    expect(lifts(seen).map((e) => [e.player, e.target, e.how])).toEqual([[me.id, o.id, "down"]]);
    expect(o.liftBy).toBe(-1);
    run(m, 2, ahead);
    expect(o.onSurface).toBe(true);
    expect(o.hp).toBe(o.maxHp);
    expect(Math.hypot(o.x - x, o.z - z)).toBeLessThan(14);
  });

  it("takes hold a moment later if pressed a little early", () => {
    const { m, me, mates } = sky();
    run(m, 1, ahead);
    stand(mates[0], me.x, me.z + LIFT.reach + me.speed * 0.4);
    expect(liftable(m, me)).toEqual([]);
    run(m, STEP, grab);
    expect(mates[0].liftBy).toBe(-1);
    run(m, 0.6, ahead);
    expect(mates[0].liftBy).toBe(me.id);
  });

  it("needs 15 seconds after setting them down before it can take hold again", () => {
    const { m, me, mates } = sky();
    carry(m, me, mates[0]);
    run(m, STEP, grab);
    expect(me.liftCd).toBeCloseTo(15, 1);
    // Round in circles, so there's always someone in reach.
    for (let t = 0; t < 14.8; t += 0.1) {
      stand(mates[1], me.x, me.z);
      expect(lifts(run(m, 0.1, { ...grab }))).toEqual([]);
    }
    run(m, 0.3, ahead);
    stand(mates[1], me.x, me.z);
    run(m, STEP, grab);
    expect(mates[1].liftBy).toBe(me.id);
  });

  it("never takes a rival, nor a teammate with a flag, nor one who flies, a ship, or one under water", () => {
    const { m, me, mates, foe } = sky();
    const [a, b, c, d] = mates;
    stand(foe, me.x, me.z);
    expect(canLift(me, foe)).toBe(false);
    stand(a, me.x + 1, me.z);
    const flag = m.flags.find((f) => f.team !== me.team)!;
    flag.state = "carried";
    flag.carrier = a.id;
    a.carrying = flag.id;
    expect(canLift(me, a)).toBe(false);
    setAnimal(b, "bat");
    stand(b, me.x - 1, me.z);
    setAnimal(c, "shark");
    stand(c, me.x, me.z + 1);
    expect(liftable(m, me)).toEqual([]);
    expect(lifts(run(m, 0.5, grab))).toEqual([]);
    stand(d, me.x, me.z);
    d.diving = true;
    expect(liftable(m, me)).toEqual([]);
    d.diving = false;
    expect(liftable(m, me)).toEqual([d]);
    // Once they've let go of the flag, they can come.
    dropFlag(m, a);
    expect(canLift(me, a)).toBe(true);
  });

  it("takes one in each talon, and a heavy one in both", () => {
    const { m, me, mates } = sky();
    const [a, b, c] = mates;
    stand(c, 60, 60);
    carry(m, me, a, b);
    expect(lifted(m, me)).toHaveLength(2);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(LIFT.side * 2, 2);
    const other = sky();
    const [big, small] = other.mates;
    setAnimal(big, "mammoth");
    stand(big, other.me.x, other.me.z);
    stand(small, other.me.x + 2, other.me.z);
    run(other.m, STEP, grab);
    expect(lifted(other.m, other.me)).toEqual([big]);
    run(other.m, 1, ahead);
    expect(small.liftBy).toBe(-1);
  });

  it("keeps who it's carrying out of the fight: nothing hurts them, and nothing they press does anything but let go", () => {
    const { m, me, mates, foe } = sky();
    const o = mates[0];
    setAnimal(o, "wolf");
    o.item = "blast";
    carry(m, me, o);
    expect(pop(m, o, foe.id, 1, 0, 2, 3)).toBe(false);
    const busy = run(m, 1, ahead, (p) => (p === o ? { ...NO_INPUT, dirX: 1, fire: true, throwPressed: true, special: true, useItem: true, dive: true } : NO_INPUT));
    expect(busy.filter((e) => "player" in e && e.player === o.id)).toEqual([]);
    expect(o.item).toBe("blast");
    expect(o.hp).toBe(o.maxHp);
    // Nor does a rival's laser lock on to them.
    setAnimal(foe, "eagle");
    stand(foe, o.x, o.z - 15);
    foe.y = o.y;
    foe.heading = 0;
    me.quietT = STEALTH.cloakAfter;
    expect(laserCandidate(m, foe)).toBeUndefined();
    me.quietT = 0;
    expect(laserCandidate(m, foe)).toBe(me);
  });

  it("lets a person drop off by themselves with Jump, though not with one they were already making", () => {
    const { m, me, mates } = sky();
    const o = mates[0];
    stand(o, me.x, me.z + 1);
    const hop = (p: P): Input => (p === o ? { ...NO_INPUT, jump: true } : NO_INPUT);
    o.jumpWasHeld = true;
    run(m, STEP, grab, hop);
    run(m, 1, ahead, hop);
    expect(o.liftBy).toBe(me.id);
    run(m, 0.2, ahead);
    const seen = run(m, 2 * STEP, ahead, hop);
    expect(lifts(seen).map((e) => e.how)).toEqual(["off"]);
    expect(o.liftBy).toBe(-1);
    expect(me.liftCd).toBeGreaterThan(14.9);
    // And holding Jump, they float down.
    const y = o.y;
    run(m, 0.3, ahead, hop);
    expect(y - o.y).toBeLessThan(0.5 * tune.gravity * 0.3 * 0.3);
  });

  it("drops them unhurt when the plane is knocked out", () => {
    const { m, me, mates, foe } = sky();
    const o = mates[0];
    carry(m, me, o);
    me.shieldT = 0;
    pop(m, me, foe.id, 1, 0, 2, 9);
    expect(me.out).toBeGreaterThan(0);
    expect(o.liftBy).toBe(-1);
    run(m, 1.5, ahead);
    expect(o.onSurface).toBe(true);
    expect(o.hp).toBe(o.maxHp);
  });

  it("can't take a flag with its talons full, or teammates with a flag, and nor can whoever it carries", () => {
    const { m, me, mates } = sky();
    const o = mates[0];
    carry(m, me, o);
    const flag = m.flags.find((f) => f.team !== me.team)!;
    const seen: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      Object.assign(flag, { state: "dropped", timer: 12, x: o.x, y: o.y, z: o.z });
      step(m, ahead, () => NO_INPUT);
      seen.push(...m.events);
      Object.assign(flag, { x: me.x, y: me.y, z: me.z });
      step(m, ahead, () => NO_INPUT);
      seen.push(...m.events);
    }
    expect(seen.filter((e) => e.kind === "grab")).toEqual([]);
    run(m, STEP, grab);
    me.liftCd = 0;
    me.carrying = flag.id;
    expect(liftReady(m, me)).toBe(false);
  });

  it("flies slower and higher with someone aboard, and keeps its bomb bay shut, but can still shoot", () => {
    const { m, me, mates } = sky();
    run(m, 1.5, ahead);
    const free = me.speed;
    expect(me.alt).toBeCloseTo(tune.flyHeight, 1);
    carry(m, me, mates[0]);
    run(m, 1, { ...ahead, climb: -1 });
    expect(me.alt).toBeGreaterThanOrEqual(LIFT.low);
    run(m, 1, ahead);
    expect(me.speed / free).toBeCloseTo(LIFT.pace, 2);
    const seen = run(m, 0.5, { ...ahead, jump: true, fire: true });
    expect(seen.some((e) => e.kind === "rain")).toBe(false);
    expect(seen.some((e) => e.kind === "minigun")).toBe(true);
    expect(me.bombCd).toBeLessThanOrEqual(0);
  });

  it("stays cloaked taking hold and letting go: neither is a fight", () => {
    const { m, me, mates } = sky();
    me.quietT = STEALTH.cloakAfter;
    carry(m, me, mates[0]);
    run(m, 1, { ...ahead, jump: true });
    expect(cloaked(me)).toBe(true);
    run(m, STEP, grab);
    expect(cloaked(me)).toBe(true);
  });

  it("doesn't hold a Conquest point with teammates still in the air", () => {
    const m = createMatch({ seed: 3, humanAnimal: "eagle", perTeam: 6, duration: 300, flagsPerTeam: 1, mode: "conquest", world: "home" });
    const me = m.players[0];
    for (const p of m.players) if (p !== me) Object.assign(p, { cpu: false, out: 9999 });
    const o = m.players[1];
    setAnimal(o, "lion");
    const cf = m.controlFlags[1];
    Object.assign(me, { x: cf.x, z: cf.z, alt: 6 });
    stand(o, cf.x, cf.z);
    run(m, STEP, { ...NO_INPUT, plant: true });
    run(m, 0.2, NO_INPUT);
    expect(o.liftBy).toBe(me.id);
    expect(cf.capCount[me.team]).toBe(1);
  });
});

describe("the CPUs and the lift", () => {
  it("a CPU pilot never flies a person off", () => {
    const { m, me } = sky();
    const pilot = m.players.find((o) => o.team === me.team && o !== me)!;
    setAnimal(pilot, "eagle");
    setAnimal(me, "lion");
    pilot.cpu = true;
    expect(canLift(pilot, me)).toBe(false);
    pilot.cpu = false;
    expect(canLift(pilot, me)).toBe(true);
  });

  it("CPU pilots give long-haul teammates a ride and set them down safely, in every mode", () => {
    let up = 0;
    let down = 0;
    for (const mode of ["capture", "conquest"] as const)
      for (let seed = 1; seed <= 2; seed++) {
        const m = createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 200, flagsPerTeam: 2, mode, world: "home", difficulty: "hard" });
        m.players[0].cpu = true;
        for (const p of m.players) if (p.id % 8 === 2 || p.id % 8 === 5) setAnimal(p, "eagle");
        for (let i = 0; i < 90 / STEP; i++) {
          step(m, NO_INPUT);
          for (const p of m.players) {
            if (p.liftBy < 0) continue;
            const by = m.players[p.liftBy];
            expect(by.team).toBe(p.team);
            expect(by.out).toBeLessThanOrEqual(0);
            expect(p.carrying).toBe(-1);
            expect(p.liftT).toBeLessThan(LIFT.longest * 1.5 + 0.1);
          }
          for (const e of lifts(m.events)) e.how === "up" ? up++ : down++;
        }
        down += m.players.filter((p) => p.liftBy >= 0).length;
      }
    expect(up).toBeGreaterThan(6);
    expect(down).toBe(up);
  }, 60_000);
});

describe("the lift online", () => {
  it("a joining phone hears who is in whose talons, and hangs them under the plane where it draws it", () => {
    const { m, me, mates } = sky();
    const [a, b, c] = mates;
    stand(c, 40, 40);
    carry(m, me, a, b);
    for (const viewer of [c.id, me.id, a.id]) {
      const s = decodeBinarySnap(encodeBinarySnap(m, m.players[viewer], new PeerDeltaState(), 0, true), null)!;
      expect(s.lf).toHaveLength(8);
      const there = sky().m;
      there.localPlayerId = viewer;
      applySnap(there, s, s, 1, viewer);
      applyMe(there, s.me!);
      for (const o of [a, b]) {
        const p = there.players[o.id];
        expect(p.liftBy).toBe(me.id);
        expect(p.liftSeat).toBe(o.liftSeat);
      }
      expect(there.players[c.id].liftBy).toBe(-1);
      // The plane is drawn a little way on: they're drawn there with it.
      there.players[me.id].x += 3;
      hang(there, there.players[a.id]);
      expect(Math.abs(there.players[a.id].x - there.players[me.id].x)).toBeCloseTo(LIFT.side, 1);
    }
  });

  it("tells you your own ride, and counts down when you can take hold again", () => {
    const { m, me, mates } = sky();
    const o = mates[0];
    carry(m, me, o);
    const guest = sky().m;
    guest.localPlayerId = o.id;
    applyMe(guest, encodeMe(o));
    expect(guest.players[o.id].liftBy).toBe(me.id);
    // Guessing ahead, it stays under the plane as this phone has it, whatever it presses.
    const plane = guest.players[me.id];
    Object.assign(plane, { x: me.x + 2, y: me.y, z: me.z, heading: me.heading });
    predict(guest, guest.players[o.id], { ...NO_INPUT, dirX: 1, jump: true });
    expect(guest.players[o.id].x).toBeCloseTo(plane.x, 3);
    expect(guest.players[o.id].liftBy).toBe(me.id);
    run(m, STEP, grab);
    const s = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!;
    expect(s.lf).toEqual([]);
    expect(s.me!.liftCd as number).toBeCloseTo(me.liftCd, 1);
    expect(encodeSnap(m).lf).toBeUndefined();
  });

  it("lets its events through, and no made-up ones", () => {
    expect(eventOk({ kind: "lift", x: 0, y: 0, z: 0, player: 1, target: 2, how: "up" }, 6)).toBe(true);
    expect(eventOk({ kind: "lift", x: 0, y: 0, z: 0, player: 1, target: 2, how: "eat" }, 6)).toBe(false);
    expect(eventOk({ kind: "lift", x: 0, y: 0, z: 0, player: 1, target: 9, how: "up" }, 6)).toBe(false);
  });
});
