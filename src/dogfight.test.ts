import { describe, expect, it } from "vitest";
import { DOGFIGHT, lostTrack, onTail, wayOut } from "./dogfight";
import { eventOk } from "./net/room";
import { type Input, type Match, NO_INPUT, STEP, createMatch, setAnimal, step } from "./sim";

type P = Match["players"][number];

/** You flying level along +z, one CPU rival flyer 10 m behind and after you, everyone else parked far off. */
function chased(mine: string, theirs = "bat", seed = 5): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed, humanAnimal: mine, perTeam: 3, duration: 600, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  const me = m.players[0];
  const foe = m.players.find((o) => o.team !== me.team)!;
  setAnimal(foe, theirs);
  for (const p of m.players) {
    if (p === me || p === foe) continue;
    p.cpu = false;
    p.stun = 1e6;
    p.x = p.team ? 90 : -90;
    p.z = 90;
  }
  me.hp = me.maxHp = 1000;
  for (let i = 0; i < 30; i++) step(m, NO_INPUT);
  Object.assign(me, { x: 0, z: -35, heading: 0, alt: 7, speed: me.def.airSpeed, y: me.y + 5, tailAlt: 7 });
  Object.assign(foe, { x: 0, z: -45, heading: 0, alt: 7, speed: foe.def.airSpeed, y: me.y, stun: 0, foe: me.id, thinkCd: 0 });
  return { m, me, foe };
}

const AHEAD: Input = { ...NO_INPUT, dirX: 0, dirZ: 1 };

/** Flies on with `input` for `secs`; returns the ways any chaser was lost. */
function fly(m: Match, secs: number, input: Input | (() => Input) = AHEAD): string[] {
  const hows: string[] = [];
  for (let i = 0; i < secs / STEP; i++) {
    step(m, typeof input === "function" ? input() : input);
    for (const e of m.events) if (e.kind === "shake") hows.push(e.how);
  }
  return hows;
}

describe("leaving a dogfight", () => {
  it("left alone, the chaser stays on you and the warning says so", () => {
    const { m, me, foe } = chased("eagle");
    fly(m, 1.5);
    expect(foe.foe).toBe(me.id);
    expect(onTail(m, me)).toBe(foe);
    expect(wayOut(me)).toBe("roll");
    me.rollCd = 3;
    expect(wayOut(me)).toBe("loop");
  });

  for (const [name, input] of [["loop", { loop: true }], ["barrel roll", { roll: 1 }]] as const)
    it(`a ${name} shakes them off: they lose you for a few seconds, then may find you again`, () => {
      const { m, me, foe } = chased("eagle");
      fly(m, 0.5);
      expect(foe.foe).toBe(me.id);
      expect(fly(m, STEP * 2, { ...AHEAD, ...input })).toEqual(["stunt"]);
      expect(lostTrack(foe, me.id)).toBe(true);
      let after = 0;
      for (let t = 0; t < DOGFIGHT.offMin - 0.2; t += STEP) {
        step(m, AHEAD);
        if (foe.foe === me.id) after++;
      }
      expect(after).toBe(0);
      expect(onTail(m, me)).toBeUndefined();
      fly(m, DOGFIGHT.offMax);
      expect(foe.offT).toBe(0);
    });

  it("a stunt with nobody after you shakes nobody", () => {
    const { m, foe } = chased("eagle");
    foe.x = 80;
    foe.z = 80;
    expect(fly(m, STEP * 2, { ...AHEAD, loop: true })).toEqual([]);
  });

  it("boosting clear of them loses them", () => {
    const { m, me, foe } = chased("eagle", "eagle");
    fly(m, 0.3);
    expect(fly(m, 4, { ...AHEAD, boost: true })).toContain("outrun");
    expect(foe.offId).toBe(me.id);
  });

  it("a chaser you never fire back at gives up in the end, but not one after the flag you carry", () => {
    const circle = (me: P) => () => ({ ...NO_INPUT, dirX: Math.sin(me.heading + 0.3), dirZ: Math.cos(me.heading + 0.3) });
    const a = chased("eagle");
    expect(fly(a.m, DOGFIGHT.tire + 4, circle(a.me))).toContain("gaveup");
    const b = chased("eagle");
    b.me.carrying = 0;
    expect(fly(b.m, DOGFIGHT.tire + 4, circle(b.me))).not.toContain("gaveup");
  });

  it("a helicopter shakes them with a quick climb, and the Parrot with its flares too", () => {
    for (const ride of ["axolotl", "parrot"]) {
      const { m } = chased(ride);
      fly(m, 0.3);
      expect(fly(m, 1.5, { ...AHEAD, climb: 1 })).toContain("stunt");
    }
    const { m, me } = chased("parrot");
    me.specialCd = 0;
    fly(m, 0.3);
    expect(wayOut(me)).toBe("flares");
    expect(fly(m, STEP * 2, { ...AHEAD, special: true })).toContain("stunt");
  });
});

describe("staying in a dogfight", () => {
  it("firing at one that lost you brings it straight back", () => {
    const { m, me, foe } = chased("eagle");
    fly(m, 0.5);
    fly(m, STEP * 2, { ...AHEAD, roll: 1 });
    expect(lostTrack(foe, me.id)).toBe(true);
    fly(m, 1);
    Object.assign(foe, { x: me.x, z: me.z + 12, y: me.y });
    fly(m, 0.1, { ...AHEAD, fire: true });
    expect(lostTrack(foe, me.id)).toBe(false);
  });

  it("holding Fire keeps you on them: turned toward them, up at their height, and not flying past", () => {
    const run = (fire: boolean) => {
      const { m, me, foe } = chased("eagle", "eagle");
      foe.cpu = false;
      Object.assign(foe, { x: 3, z: me.z + 14, alt: 11, y: me.y + 4 });
      // The rival flies straight on at part throttle; the player only holds the stick ahead.
      for (let i = 0; i < 3 / STEP; i++) step(m, { ...NO_INPUT, dirX: Math.sin(me.heading), dirZ: Math.cos(me.heading), fire }, () => ({ ...AHEAD, dirZ: 0.5 }));
      return { me, foe };
    };
    const on = run(true);
    const off = run(false);
    expect(Math.abs(on.foe.y - on.me.y)).toBeLessThan(1.2);
    expect(Math.abs(off.foe.y - off.me.y)).toBeGreaterThan(2.5);
    expect(on.foe.z - on.me.z).toBeGreaterThan(2);
    expect(off.foe.z - off.me.z).toBeLessThan(on.foe.z - on.me.z);
    expect(Math.abs(on.foe.x - on.me.x)).toBeLessThan(Math.abs(off.foe.x - off.me.x));
  });

  it("the stick still wins: steering away breaks off", () => {
    const { m, me, foe } = chased("eagle", "eagle");
    foe.cpu = false;
    Object.assign(foe, { x: -4, z: me.z + 14, y: me.y });
    fly(m, 1, () => ({ ...NO_INPUT, dirX: Math.sin(me.heading + 0.5), dirZ: Math.cos(me.heading + 0.5), fire: true }));
    expect(me.heading).toBeGreaterThan(1.5);
  });

  it("goes over the wire", () => {
    expect(eventOk({ kind: "shake", player: 2, how: "stunt", x: 0, y: 0, z: 0 }, 16)).toBe(true);
    expect(eventOk({ kind: "shake", player: 99, how: "stunt", x: 0, y: 0, z: 0 }, 16)).toBe(false);
  });
});
