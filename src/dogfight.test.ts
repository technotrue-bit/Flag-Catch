import { describe, expect, it } from "vitest";
import { DOGFIGHT, StuntPress, lostTrack, onTail, wayOut } from "./dogfight";
import { eventOk } from "./net/room";
import { type Input, type Match, NO_INPUT, SKILLS, STEP, bellyTarget, createMatch, setAnimal, step } from "./sim";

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

  it("the Night Bat isn't on your tail from below you: its belly gun can't fire up", () => {
    const { m, me, foe } = chased("eagle", "bat");
    /** Whether the warning shows with it 10 m behind and `up` meters above you, and whether its turret has you. */
    const from = (up: number, gunMode = 0): [boolean, boolean] => {
      Object.assign(foe, { x: 0, z: me.z - 10, heading: me.heading, y: me.y + up, stun: 0, offT: 0, gunMode });
      m.spatial.rebuild(m.players);
      return [onTail(m, me) === foe, bellyTarget(m, foe) !== null];
    };
    expect(from(1.6)).toEqual([true, true]);
    expect(from(0)).toEqual([true, true]);
    expect(from(-3)).toEqual([false, false]);
    // On its sniping gun it can still change back; flying its sniping run, that gun is out of its side and points down.
    expect(from(-3, 1)[0]).toBe(true);
    foe.scopeT = 0.5;
    expect(from(1.6, 1)[0]).toBe(false);
    foe.scopeT = 0;
    // Any other flyer's gun bears wherever you are.
    setAnimal(foe, "raven");
    expect(from(-3)[0]).toBe(true);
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

describe("a ROLL or LOOP pressed as you're hit", () => {
  const press = (wait: StuntPress, flinching: boolean, roll = 0, loop = false) => wait.step(STEP, flinching, roll, loop);
  it("goes straight through when you can fly", () => {
    const wait = new StuntPress();
    expect(press(wait, false, 2)).toEqual({ roll: 2, loop: false });
    expect(press(wait, false, 0, true)).toEqual({ roll: 0, loop: true });
    expect(press(wait, false)).toEqual({ roll: 0, loop: false });
  });

  it("waits out the flinch from a hit, then goes the moment you can fly again", () => {
    const wait = new StuntPress();
    expect(press(wait, true, -1)).toEqual({ roll: 0, loop: false });
    for (let t = STEP; t < 0.35; t += STEP) expect(press(wait, true).roll).toBe(0);
    expect(press(wait, false).roll).toBe(-1);
    expect(press(wait, false).roll).toBe(0);
  });

  it("is forgotten if you're out of it for longer", () => {
    const wait = new StuntPress();
    press(wait, true, 0, true);
    for (let t = 0; t < 1; t += STEP) press(wait, true);
    expect(press(wait, false)).toEqual({ roll: 0, loop: false });
  });

  it("the last press is the one that counts", () => {
    const wait = new StuntPress();
    press(wait, true, 1);
    press(wait, true, 0, true);
    expect(press(wait, false)).toEqual({ roll: 0, loop: true });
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
      const { m, me, foe } = chased("raven", "eagle");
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

  it("but not in the Stealth Eagle: its mini gun marks them, and the flying is up to you", () => {
    const run = (fire: boolean) => {
      const { m, me, foe } = chased("eagle", "raven");
      foe.cpu = false;
      Object.assign(foe, { x: 3, z: me.z + 14, alt: 11, y: me.y + 4 });
      for (let i = 0; i < 3 / STEP; i++) step(m, { ...NO_INPUT, dirX: Math.sin(me.heading), dirZ: Math.cos(me.heading), fire }, () => ({ ...AHEAD, dirZ: 0.5 }));
      return me;
    };
    const [on, off] = [run(true), run(false)];
    expect(on.heading).toBeCloseTo(off.heading, 5);
    expect(on.y).toBeCloseTo(off.y, 5);
    expect(on.z).toBeCloseTo(off.z, 5);
  });

  it("the stick still wins: steering away breaks off", () => {
    const { m, me, foe } = chased("raven", "eagle");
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

describe("how a CPU pilot fights", () => {
  /** Meters between two flyers, up and down counted. */
  const apart = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  it("sits back on your tail instead of flying on through you", () => {
    // The Bat is the faster of the two, and you fly dead straight.
    const { m, me, foe } = chased("eagle", "bat");
    let nearest = Infinity;
    fly(m, 4, () => {
      nearest = Math.min(nearest, apart(me, foe));
      return AHEAD;
    });
    expect(nearest).toBeGreaterThan(5);
    expect(apart(me, foe)).toBeLessThan(12);
    expect(onTail(m, me)).toBe(foe);
  });

  it("meeting you nose to nose, breaks past and comes round onto your tail", () => {
    const { m, me, foe } = chased("eagle", "bat");
    Object.assign(foe, { z: me.z + 24, heading: Math.PI });
    let nearest = Infinity;
    fly(m, 1.6, () => {
      nearest = Math.min(nearest, apart(me, foe));
      return AHEAD;
    });
    expect(nearest).toBeGreaterThan(2.5);
    fly(m, 2.4);
    expect(foe.z).toBeLessThan(me.z);
    expect(onTail(m, me)).toBe(foe);
  });

  it("the better the pilot, the tighter it turns, and none turns as tight as you can", () => {
    /** The hardest it hauls round after you while you fly circles (rad/s), stunts aside. */
    const hardest = (skill: (typeof SKILLS)["easy"]) => {
      const { m, me, foe } = chased("eagle", "bat");
      foe.skill = skill;
      let most = 0;
      let was = foe.heading;
      fly(m, 6, () => {
        const turned = Math.abs(Math.atan2(Math.sin(foe.heading - was), Math.cos(foe.heading - was))) / STEP;
        if (foe.rollT <= 0 && foe.loopT <= 0 && foe.stun <= 0) most = Math.max(most, turned);
        was = foe.heading;
        return { ...NO_INPUT, dirX: Math.sin(me.heading + 0.6), dirZ: Math.cos(me.heading + 0.6) };
      });
      return { most, can: foe.def.turnRate };
    };
    const easy = hardest(SKILLS.easy);
    const hard = hardest(SKILLS.hard);
    expect(easy.most).toBeLessThan(hard.most - 0.5);
    expect(hard.most).toBeLessThan(hard.can * 0.9);
  });

  it("a helicopter that stays in a fight with a plane still gets its shots in", () => {
    // Slower than most planes, it can't run one down: one that kept sweeping round it at a distance would never be hit.
    let hits = 0;
    const fights = 9;
    for (let seed = 1; seed <= fights; seed++) {
      const { m, me, foe } = chased("parrot", ["bat", "raven", "eagle"][seed % 3], seed);
      foe.hp = foe.maxHp = 1000;
      // Steered as a thumb does it: 0.2 s late and never quite straight.
      const seen: [number, number][] = [];
      let t = 0;
      fly(m, 15, () => {
        seen.push([foe.x, foe.z]);
        const [x, z] = seen[Math.max(0, seen.length - 1 - Math.round(0.2 / STEP))];
        const want = Math.atan2(x - me.x, z - me.z) + Math.sin((t += STEP) * 1.7 + seed) * 0.08;
        return { ...NO_INPUT, dirX: Math.sin(want), dirZ: Math.cos(want), climb: Math.max(-1, Math.min(1, (foe.y - me.y) / 1.5)), fire: true };
      });
      hits += foe.maxHp - foe.hp;
    }
    expect(hits / fights).toBeGreaterThan(1.5);
  });

  it("on its way to a flag it flies on, whoever it passes", () => {
    const { m, me, foe } = chased("eagle", "eagle");
    // It has noticed you just ahead, but it's off to a spot far beyond you and won't think again for a while.
    Object.assign(me, { z: foe.z + 7, speed: 5 });
    Object.assign(foe, { goalTag: "steal", goalX: 0, goalZ: 60, thinkCd: 60 });
    fly(m, 2, { ...AHEAD, dirZ: 0.1 });
    expect(foe.speed).toBeGreaterThan(foe.def.airSpeed * 0.9);
    expect(foe.z).toBeGreaterThan(me.z);
  });
});
