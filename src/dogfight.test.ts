import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { applyTierToSkill } from "./botbrain";
import { JETS, launch } from "./carrier";
import { DOGFIGHT, StuntPress, bellyBears, chasedBy, hasWits, lightUp, lostTrack, onTail, outWord, outclimbed, runLine, stillThere, threat, tucksUnder, wayOut } from "./dogfight";
import { eventOk } from "./net/room";
import { type Difficulty, type Input, type Match, NO_INPUT, SKILLS, STEP, bellyTarget, createMatch, heartsFor, pop, predict, rivalSkill, setAnimal, step, tune } from "./sim";
import { STEALTH, cloaked, laserBeaten } from "./stealth";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";

type P = Match["players"][number];

/** You flying level along +z, one CPU rival flyer 10 m behind and after you, everyone else parked far off. */
function chased(mine: string, theirs = "bat", seed = 5, difficulty: Difficulty = "medium"): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed, humanAnimal: mine, perTeam: 3, duration: 600, flagsPerTeam: 1, mode: "deathmatch", world: "home", difficulty });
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

  it("a helicopter is told to climb, or to drop when it's too high for that to work, and it does work", () => {
    for (const [alt, says, climb] of [[7, "CLIMB!", 1], [tune.flyCeiling, "DROP!", -1]] as const) {
      const { m, me, foe } = chased("axolotl");
      const lift = alt - me.alt;
      for (const p of [me, foe]) Object.assign(p, { alt, y: p.y + lift });
      me.tailAlt = alt;
      fly(m, 0.3);
      expect(outWord(me)).toBe(says);
      expect(fly(m, 1.5, { ...AHEAD, climb })).toContain("stunt");
    }
    // Up at the ceiling a climb gets it nowhere, and a flag keeps it low.
    const { m, me } = chased("axolotl");
    Object.assign(me, { alt: tune.flyCeiling, tailAlt: tune.flyCeiling, y: me.y + 7 });
    fly(m, 0.3);
    expect(fly(m, 1.5, { ...AHEAD, climb: 1 })).not.toContain("stunt");
    Object.assign(me, { alt: 4, carrying: 1 });
    expect(outWord(me)).toBe("DROP!");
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

describe("a rival who cloaks in a dogfight", () => {
  /** A computer's Eagle 10 m behind you that has just cloaked, with none of its weapons ready, so it stays that way. */
  const stalked = (mine: string) => {
    const it = chased(mine, "eagle");
    fly(it.m, 0.3);
    Object.assign(it.foe, { quietT: STEALTH.cloakAfter + 1, overheat: 9, specialCd: 20, bombCd: 60, lockTarget: -1, lockT: 0, lockHoldT: 0, stun: 0 });
    return it;
  };

  it("is gone from the warning at once", () => {
    const { m, me, foe } = chased("raven", "eagle");
    fly(m, 0.3);
    expect(threat(m, me)?.who).toBe(foe);
    expect(stillThere(me, foe, "tail")).toBe(true);
    foe.quietT = STEALTH.cloakAfter;
    expect(threat(m, me)).toBeUndefined();
    for (const side of ["tail", "left", "right", "ahead"] as const) expect(stillThere(me, foe, side)).toBe(false);
  });

  it("loses you when you roll or jink like any other, but nothing says so, or you'd know they were there", () => {
    for (const [mine, input] of [["raven", { roll: 1 }], ["raven", { loop: true }], ["parrot", { climb: 1 }]] as const) {
      const { m, me, foe } = stalked(mine);
      const hows = fly(m, 0.8, (i => () => (i++ < 1 || mine === "parrot" ? { ...AHEAD, ...input } : AHEAD))(0));
      expect(cloaked(foe)).toBe(true);
      expect(lostTrack(foe, me.id), mine).toBe(true);
      expect(hows, mine).toEqual([]);
    }
  });

  it("nor when it tires of the chase, or you outrun it", () => {
    for (const how of ["gaveup", "outrun"] as const) {
      const { m, me, foe } = stalked("raven");
      const hows: string[] = [];
      for (let t = 0; t < 1; t += STEP) {
        foe.chaseT = how === "gaveup" ? DOGFIGHT.tire + 1 : 0;
        if (how === "outrun") Object.assign(foe, { x: me.x, z: me.z - DOGFIGHT.outrun - 1 });
        hows.push(...fly(m, STEP, { ...AHEAD, boost: how === "outrun" }));
        if (lostTrack(foe, me.id)) break;
      }
      expect(cloaked(foe)).toBe(true);
      expect(lostTrack(foe, me.id), how).toBe(true);
      expect(hows, how).toEqual([]);
    }
  });

  it("slips out of FIRE's pull and their wake: your plane flies the same wherever they are by then", () => {
    /** Your flight for 2 s after they cloak on you, with them ahead of you and off to `side` from there. */
    const flight = (mine: string, side: number, hides = true) => {
      const { m, me, foe } = chased(mine, "eagle");
      foe.cpu = false;
      Object.assign(foe, { x: 0, z: me.z + 14, alt: me.alt + 2.8, y: me.y + 2.8 });
      for (let i = 0; i < 1 / STEP; i++) step(m, { ...AHEAD, fire: true }, () => AHEAD);
      expect(me.speed).toBeGreaterThan(me.def.airSpeed * 1.15);
      const path: number[][] = [];
      for (let i = 0; i < 2 / STEP; i++) {
        Object.assign(foe, { x: me.x + side * 6, z: me.z + 13, y: me.y + 5, quietT: hides ? STEALTH.cloakAfter : 0, stun: 0 });
        step(m, { ...AHEAD, fire: true }, () => AHEAD);
        path.push([me.x, me.y, me.z, me.heading, me.speed]);
      }
      return path;
    };
    for (const mine of ["raven", "flyfish"]) {
      expect(flight(mine, 1), mine).toEqual(flight(mine, -1));
      expect(flight(mine, 1, false), mine).not.toEqual(flight(mine, -1, false));
      expect(flight(mine, 1).pop()![4]).toBeLessThan(ANIMALS[mine].airSpeed * 1.02);
    }
  });

  it("a computer's plane doesn't run from someone it can't see, nor wait for them to catch it up while they can't see it", () => {
    const { me, foe } = chased("eagle", "eagle");
    Object.assign(foe, { x: 0, z: me.z + 12, heading: 0 });
    expect([chasedBy(foe, me, false), chasedBy(foe, me, true)]).toEqual([true, true]);
    me.quietT = STEALTH.cloakAfter;
    expect([chasedBy(foe, me, false), chasedBy(foe, me, true)]).toEqual([false, false]);
    me.quietT = 0;
    foe.quietT = STEALTH.cloakAfter;
    expect([chasedBy(foe, me, false), chasedBy(foe, me, true)]).toEqual([false, false]);
  });
});

describe("a computer Raven that has just looped over onto your tail", () => {
  /**
   * How long after its loop its missile goes, locked on since before the loop was over (s), or 9 if it never does.
   * With a `mate`, it's locked on to them, another person ahead of it in a Jet Raven, though it's you it's fighting.
   */
  const fires = (mine: string, difficulty: Difficulty, locked = true, mate = false): number => {
    const { m, me, foe } = chased(mine, "raven", 5, difficulty);
    const early = 0.3;
    const other = m.players.find((o) => o !== me && o.team === me.team)!;
    if (mate) setAnimal(other, "raven");
    Object.assign(foe, { bombCd: 0, loopT: early, loopCd: tune.loopCooldown - tune.loopTime + early, lockHoldT: locked ? 2 : 3.4, jumpWasHeld: true });
    if (locked) Object.assign(foe, { lockTarget: mate ? other.id : me.id, lockT: tune.jetLockTime });
    for (let t = STEP; t < 3; t += STEP) {
      Object.assign(foe, { x: me.x, z: me.z - 14, heading: me.heading, stun: 0 });
      if (mate) Object.assign(other, { x: me.x, z: me.z + 6, y: me.y });
      step(m, AHEAD);
      if (m.events.some((e) => e.kind === "jetMissile" && e.player === foe.id)) return t - early;
    }
    return 9;
  };

  it("gives you a second before its missile on Easy and Medium, whether it had its lock yet or not, but not on Hard", () => {
    for (const mine of ["raven", "flyfish", "eagle"]) {
      for (const level of ["easy", "medium"] as const)
        for (const locked of [true, false]) {
          const after = fires(mine, level, locked);
          expect(after, `${mine}, ${level}`).toBeGreaterThan(DOGFIGHT.loopRest - 0.05);
          expect(after, `${mine}, ${level}`).toBeLessThan(DOGFIGHT.loopRest + 0.3);
        }
      expect(fires(mine, "hard"), `${mine}, hard`).toBeLessThan(0.1);
    }
    expect(DOGFIGHT.loopRest).toBe(1);
  });

  it("but fights a bomber or a helicopter as it always has", () => {
    for (const mine of ["bat", "parrot", "axolotl"])
      for (const level of ["easy", "medium"] as const) {
        expect(fires(mine, level), mine).toBeLessThan(0.1);
        expect(fires(mine, level, true, true), `${mine}, locked on to somebody else`).toBeLessThan(0.1);
      }
  });
});

describe("a computer Eagle's laser in a dogfight", () => {
  /** You, with its laser `lock` seconds into locking on to you from behind. */
  const lased = (mine: string, lock: number) => {
    const it = chased(mine, "eagle");
    fly(it.m, 0.2);
    Object.assign(it.foe, { lockTarget: it.me.id, lockT: lock, lockHoldT: lock + STEALTH.laserTap, specialCd: 0, stun: 0, showT: 0, quietT: 0 });
    return it;
  };
  /** Flies on till it has fired, rolling as you start: what's said about shaking them off, and whether it hit you. */
  const rolled = (lock: number) => {
    const { m, me } = lased("raven", lock);
    const hp = me.hp;
    const hows = fly(m, STEALTH.laserLock - lock + 0.1, (i => () => ({ ...AHEAD, roll: i++ < 1 ? 1 : 0 }))(0));
    return { hows, hit: me.hp < hp };
  };

  it("isn't shaken off by rolling too soon, and nothing says it is", () => {
    expect(rolled(0.3)).toEqual({ hows: [], hit: true });
  });

  it("misses if you roll at the last moment, and that's what is said then", () => {
    expect(rolled(STEALTH.laserLock - 0.3)).toEqual({ hows: [], hit: false });
  });

  it("lights up no button till that moment, though they're on your tail too, and then the one that beats it", () => {
    const wait = 0.5;
    const now = STEALTH.laserLock - STEALTH.laserWindow + 0.01;
    const { me } = lased("raven", wait);
    expect(lightUp(me, true, 0)).toBe("roll");
    expect(lightUp(me, false, 0)).toBe("");
    for (const tailed of [true, false]) {
      expect(lightUp(me, tailed, wait)).toBe("");
      expect(lightUp(me, tailed, now)).toBe("roll");
    }
    me.rollCd = 2;
    expect(lightUp(me, true, now)).toBe("loop");
    // Boosting away is a way out of a chase, but not of this.
    me.loopCd = 2;
    expect([lightUp(me, true, 0), lightUp(me, true, now)]).toEqual(["boost", ""]);
    // A helicopter has its flares, then a hard climb or drop.
    const heli = lased("parrot", wait).me;
    const lit = (): string[] => [0, wait, now].map((lock) => lightUp(heli, true, lock));
    expect(lit()).toEqual(["flares", "", "flares"]);
    heli.specialCd = 5;
    expect(lit()).toEqual(["height", "", "height"]);
  });

  it("asks for nothing more once you've dodged at the right moment, but still does if it was too soon", () => {
    const beat = (lock: number): boolean => {
      const { m, me, foe } = lased("raven", lock);
      step(m, { ...AHEAD, roll: 1 });
      return laserBeaten(m, me, foe);
    };
    expect(beat(0.3)).toBe(false);
    expect(beat(STEALTH.laserLock - STEALTH.laserWindow - 0.1)).toBe(false);
    expect(beat(STEALTH.laserLock - 0.3)).toBe(true);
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

  it("holding Fire keeps you on them: turned toward them, just under them, and not flying past", () => {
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
    expect(on.foe.y - on.me.y).toBeGreaterThan(2);
    expect(on.foe.y - on.me.y).toBeLessThan(3.2);
    expect(off.foe.y - off.me.y).toBeGreaterThan(3.6);
    expect(on.foe.z - on.me.z).toBeGreaterThan(2);
    expect(off.foe.z - off.me.z).toBeLessThan(on.foe.z - on.me.z);
    expect(Math.abs(on.foe.x - on.me.x)).toBeLessThan(Math.abs(off.foe.x - off.me.x));
  });

  it("but up at their height if they're a bomber, with its gun underneath, or a helicopter", () => {
    for (const [mine, theirs, under] of [["raven", "bat", false], ["raven", "axolotl", false], ["raven", "eagle", true]] as const) {
      const { m, me, foe } = chased(mine, theirs);
      foe.cpu = false;
      Object.assign(foe, { x: 0, z: me.z + 10, alt: 9, y: me.y + 2 });
      for (let i = 0; i < 2.5 / STEP; i++) step(m, { ...AHEAD, fire: true }, () => ({ ...AHEAD, dirZ: 0.5 }));
      expect(foe.y - me.y > 2, `${mine} after ${theirs}`).toBe(under);
    }
    // And the bomber and the helicopters fly it as they always have.
    for (const [mine, theirs] of [["bat", "eagle"], ["parrot", "eagle"], ["axolotl", "parrot"]]) {
      const { me, foe } = chased(mine, theirs);
      expect(tucksUnder(me, foe)).toBe(false);
    }
  });

  it("their wake pulls you in faster than you can fly, till they boost, but not with a flag, nor after one", () => {
    /** The gap after 3 s behind a rival who flies straight on as fast as you can, and your top speed as a share of your usual. */
    const after = (set: (me: P, foe: P) => void, fire = true, theirs = AHEAD) => {
      const { m, me, foe } = chased("raven", "raven");
      foe.cpu = false;
      // Already just under them: diving there would speed you up as any dive does.
      Object.assign(foe, { z: me.z + 24, alt: me.alt + 2.8, y: me.y + 2.8 });
      set(me, foe);
      let top = 0;
      for (let i = 0; i < 3 / STEP; i++) {
        step(m, { ...AHEAD, fire }, () => theirs);
        top = Math.max(top, me.speed / foe.def.airSpeed);
      }
      return { gap: foe.z - me.z, top };
    };
    const chase = after(() => {});
    expect(chase.gap).toBeLessThan(14);
    expect(chase.top).toBeGreaterThan(1.3);
    expect(after(() => {}, false).gap).toBeGreaterThan(22);
    const boosting = after(() => {}, true, { ...AHEAD, boost: true });
    expect(boosting.gap).toBeGreaterThan(40);
    expect(boosting.top).toBeLessThan(1.05);
    expect(after((me) => (me.carrying = 0)).top).toBeLessThan(1.05);
    expect(after((_, foe) => (foe.carrying = 1)).gap).toBeGreaterThan(20);
  });

  it("your confetti gun points up at the one you're on, though not at anyone else that far over you", () => {
    /** Whether a shot locks on to a rival 8 m ahead and `up` meters over you. */
    const locks = (up: number, mine: string, theirs: string, set: (me: P, foe: P) => void = () => {}) => {
      const { m, me, foe } = chased(mine, theirs);
      foe.cpu = false;
      let locked = false;
      for (let i = 0; i < 0.5 / STEP; i++) {
        Object.assign(foe, { x: me.x, z: me.z + 8, y: me.y + up, alt: me.alt + up, stun: 0 });
        set(me, foe);
        step(m, { ...AHEAD, fire: true });
        if (m.fires.some((f) => f.owner === me.id && f.seek === foe.id)) locked = true;
      }
      return locked;
    };
    expect(locks(1.6, "flyfish", "raven")).toBe(true);
    expect(locks(3.4, "flyfish", "raven")).toBe(true);
    expect(locks(5, "flyfish", "raven")).toBe(false);
    expect(locks(3.4, "flyfish", "bat")).toBe(false);
    // Someone on foot up on a wall.
    expect(locks(3.4, "flyfish", "wolf")).toBe(false);
  });

  it("a guest's phone guesses it the way the host works it out", () => {
    const a = chased("raven", "eagle");
    const b = chased("raven", "eagle");
    for (const { me, foe } of [a, b]) {
      foe.cpu = false;
      Object.assign(foe, { z: me.z + 20, alt: 10, y: me.y + 3 });
    }
    for (let i = 0; i < 1 / STEP; i++) {
      // The rival is wherever the host last said; only you are guessed.
      Object.assign(b.foe, { x: a.foe.x, y: a.foe.y, z: a.foe.z, heading: a.foe.heading, speed: a.foe.speed });
      predict(b.m, b.me, { ...AHEAD, fire: true });
      step(a.m, { ...AHEAD, fire: true }, () => AHEAD);
      expect(Math.hypot(a.me.x - b.me.x, a.me.y - b.me.y, a.me.z - b.me.z)).toBeLessThan(0.35);
    }
    expect(a.me.speed).toBeGreaterThan(a.me.def.airSpeed * 1.2);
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
    Object.assign(foe, { goalTag: "steal", goalX: 0, goalZ: 60, thinkCd: 60, loopCd: 60 });
    fly(m, 2, { ...AHEAD, dirZ: 0.1 });
    expect(foe.speed).toBeGreaterThan(foe.def.airSpeed * 0.9);
    expect(foe.z).toBeGreaterThan(me.z);
  });
});

describe("a CPU plane with you on its tail", () => {
  /** You 10 m behind it and after it, over the middle of the island. */
  const chasing = (mine: string, theirs: string, difficulty: Difficulty, seed = 5) => {
    const it = chased(mine, theirs, seed, difficulty);
    Object.assign(it.me, { z: -45, hp: 1000 });
    Object.assign(it.foe, { z: -35, hp: 1000, maxHp: 1000 });
    /** Pointed right at it, all the way. */
    const onIt = (fire = false) => (): Input => {
      const to = Math.atan2(it.foe.x - it.me.x, it.foe.z - it.me.z);
      return { ...NO_INPUT, dirX: Math.sin(to), dirZ: Math.cos(to), fire };
    };
    return { ...it, onIt };
  };
  const gap = (a: P, b: P): number => Math.hypot(a.x - b.x, a.z - b.z);

  it("runs for it, so the chase crosses the island rather than wheeling round on one spot", () => {
    for (const difficulty of ["medium", "hard"] as const)
      for (const [mine, theirs] of [["eagle", "raven"], ["raven", "eagle"], ["raven", "raven"], ["eagle", "flyfish"]])
        for (const seed of [1, 2, 3]) {
          const { m, foe, onIt } = chasing(mine, theirs, difficulty, seed);
          const from = { ...foe };
          fly(m, 2, onIt());
          // (From an Eagle it eases off a little, to let its rider in.)
          expect(gap(foe, from), `${theirs} from ${mine}, ${difficulty}, ${seed}`).toBeGreaterThan(mine === "eagle" ? 17 : 20);
        }
  });

  it("lets you close in on it as it goes, clear of the trees and above you", () => {
    const { m, me, foe, onIt } = chasing("raven", "eagle", "medium");
    const gaps: number[] = [];
    const over: number[] = [];
    let low = Infinity;
    for (let t = 0; t < 4 && (t < 0.1 || foe.mind.runEnd > 0); t += STEP) {
      fly(m, STEP, onIt(true));
      gaps.push(gap(foe, me));
      if (t < 0.7) continue;
      over.push(foe.y - me.y);
      low = Math.min(low, foe.alt);
    }
    expect(gaps.length * STEP).toBeGreaterThan(1.5);
    expect(gaps[gaps.length - 1]).toBeLessThan(gaps[0] - 1.5);
    expect(low).toBeGreaterThan(7);
    expect(over.reduce((a, b) => a + b, 0) / over.length).toBeGreaterThan(1.8);
  });

  it("lets a Stealth Eagle's rider in as well, who aims by hand with no wake to ride, and keeps a little above them", () => {
    /** The two of you this high over the ground, 13 m apart. */
    const high = (alt: number, theirs: string, difficulty: Difficulty) => {
      const it = chasing("eagle", theirs, difficulty);
      it.me.z = it.foe.z - 13;
      for (const p of [it.me, it.foe]) Object.assign(p, { y: it.m.field.surfaceAt(p.x, p.z) + alt, alt });
      return it;
    };
    for (const difficulty of ["medium", "hard"] as const)
      for (const theirs of ["raven", "eagle", "flyfish"]) {
        const { m, me, foe, onIt } = high(10, theirs, difficulty);
        let near = Infinity;
        let boosted = false;
        const over: number[] = [];
        for (let t = 0; t < 4 && (t < 0.1 || foe.mind.runEnd > 0); t += STEP) {
          fly(m, STEP, onIt());
          if (foe.mind.runEnd === 0) continue;
          near = Math.min(near, gap(foe, me));
          boosted ||= foe.boostOn;
          if (t > 0.7) over.push(foe.y - me.y);
        }
        const of = `${theirs}, ${difficulty}`;
        expect(over.length * STEP, of).toBeGreaterThan(1);
        expect(boosted, of).toBe(false);
        expect(near, of).toBeLessThan(10.5);
        expect(over.reduce((a, b) => a + b, 0) / over.length, of).toBeGreaterThan(1);
      }
    // Not up and up with them, though.
    const { m, foe, onIt } = high(15, "raven", "hard");
    fly(m, 1.5, onIt());
    expect(foe.mind.runEnd).toBeGreaterThan(0);
    expect(foe.alt).toBeLessThan(DOGFIGHT.handTop + 0.5);
  });

  it("then breaks: a sharp pilot over the top of you onto your tail, a clumsy one round in a turn", () => {
    /** In how many of 12 fights its first run ends in a loop, and in how many of those it comes out behind you. */
    const loops = (difficulty: Difficulty) => {
      let over = 0;
      let behind = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const { m, me, foe, onIt } = chasing("raven", "raven", difficulty, seed);
        let ran = false;
        for (let t = 0; t < 7 && !(ran && foe.mind.runEnd === 0); t += STEP) {
          fly(m, STEP, onIt());
          if (foe.mind.runEnd > 0) ran = true;
        }
        expect(ran).toBe(true);
        if (foe.loopT <= 0) continue;
        over++;
        // You fly straight on.
        fly(m, tune.loopTime, { ...NO_INPUT, dirX: Math.sin(me.heading), dirZ: Math.cos(me.heading) });
        if ((foe.x - me.x) * Math.sin(me.heading) + (foe.z - me.z) * Math.cos(me.heading) < -4) behind++;
      }
      return { over, behind };
    };
    const hard = loops("hard");
    const easy = loops("easy");
    expect(hard.over).toBeGreaterThanOrEqual(8);
    expect(hard.behind).toBe(hard.over);
    expect(easy.over).toBeLessThan(hard.over - 3);
  });

  it("breaks as soon as you hit it, if it's a sharp one", () => {
    const run = (difficulty: Difficulty, hit: boolean) => {
      const { m, me, foe, onIt } = chasing("raven", "raven", difficulty);
      fly(m, 0.6, onIt());
      expect(foe.mind.runEnd).toBeGreaterThan(0);
      if (hit) pop(m, foe, me.id, 0, 1, 1, 0.5);
      fly(m, 0.6, onIt());
      return foe.mind.runEnd > 0;
    };
    expect(run("hard", false)).toBe(true);
    expect(run("hard", true)).toBe(false);
    expect(run("easy", true)).toBe(true);
  });

  it("then fights you for a while before it runs again", () => {
    const { m, foe, onIt } = chasing("raven", "eagle", "hard");
    let ended = -1;
    for (let t = 0; t < 12; t += STEP) {
      const ran = foe.mind.runEnd > 0;
      fly(m, STEP, onIt());
      if (ran && foe.mind.runEnd === 0 && ended < 0) ended = t;
      if (ended >= 0 && t - ended > 0.1 && t - ended < DOGFIGHT.runRest - 0.1) expect(foe.mind.runEnd).toBe(0);
    }
    expect(ended).toBeGreaterThan(0);
  });

  it("keeps over land, so there's something to fly past, and off the edge of the map", () => {
    /** Where the line leads from (x, z), flown for `secs` at 13 m/s. */
    const along = (x: number, z: number, line: number, dry: (x: number, z: number) => boolean | undefined, secs = 5) => {
      const p = { x, z } as P;
      for (let t = 0; t < secs; t += STEP) {
        line = runLine(p, line, dry, STEP);
        p.x += Math.sin(line) * 13 * STEP;
        p.z += Math.cos(line) * 13 * STEP;
        expect(dry(p.x, p.z), `at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).not.toBe(undefined);
      }
      return p;
    };
    // The sea on one side: it comes round over the land. Nothing but land, or nothing but sea: straight on.
    expect(along(-5, 0, Math.PI / 2, (x) => x < 0, 3).x).toBeLessThan(0);
    expect(along(0, 0, 0.3, () => true).x).toBeCloseTo(Math.sin(0.3) * 65, 0);
    expect(along(0, 0, 0.3, () => false).x).toBeCloseTo(Math.sin(0.3) * 65, 0);
    // Straight at the edge, and into a corner.
    const inside = (x: number, z: number) => (Math.abs(x) > 100 || Math.abs(z) > 180 ? undefined : true);
    along(70, 0, Math.PI / 2, inside);
    along(75, 155, Math.PI / 4, inside);
  });

  it("only runs from a person in a plane, and only a plane runs: not a helicopter, nor the bomber, nor after a flag", () => {
    const ran = (mine: string, theirs: string, set: (me: P, foe: P) => void = () => {}) => {
      const { m, me, foe, onIt } = chasing(mine, theirs, "hard");
      let on = false;
      fly(m, 2, () => {
        set(me, foe);
        on ||= foe.mind.runEnd > 0;
        return onIt()();
      });
      return on;
    };
    expect(ran("eagle", "raven")).toBe(true);
    expect(ran("parrot", "raven")).toBe(false);
    expect(ran("bat", "raven")).toBe(false);
    expect(ran("eagle", "parrot")).toBe(false);
    expect(ran("eagle", "bat")).toBe(false);
    expect(ran("eagle", "raven", (me) => (me.cpu = true))).toBe(false);
    expect(ran("eagle", "raven", (_, foe) => (foe.carrying = 0))).toBe(false);
  });
});

describe("the warning in the Night Bat's bomber", () => {
  /** What the warning says with the rival `dist` meters off, `round` radians round to the left of your nose, pointed at you. */
  const says = (mine: string, round: number, dist = 10, setup: Partial<P> = {}, aim = 0) => {
    const { m, me, foe } = chased(mine, "raven");
    Object.assign(me, setup);
    Object.assign(foe, { x: me.x + Math.sin(me.heading + round) * dist, z: me.z + Math.cos(me.heading + round) * dist, y: me.y + 2, stun: 0, offT: 0 });
    foe.heading = me.heading + round + Math.PI + aim;
    const t = threat(m, me);
    expect(t === undefined || t.who === foe).toBe(true);
    return t?.side;
  };

  it("names a rival lined up on you from either side as well as one on your tail", () => {
    expect(says("bat", Math.PI)).toBe("tail");
    expect(says("bat", 1.4)).toBe("left");
    expect(says("bat", -1.4)).toBe("right");
    // Not one flying by that isn't pointed at you, one a long way off, or one that has lost you.
    expect(says("bat", 1.4, 10, {}, 1.2)).toBeUndefined();
    expect(says("bat", 1.4, 40)).toBeUndefined();
    const { m, me, foe } = chased("bat", "raven");
    Object.assign(foe, { x: me.x + 10, z: me.z, y: me.y + 2, heading: -Math.PI / 2, offT: 3, offId: me.id });
    expect(threat(m, me)).toBeUndefined();
  });

  it("leaves one ahead of you to your own eyes, except down the sniper's sights, where you're looking out of the side", () => {
    expect(says("bat", 0.3)).toBeUndefined();
    expect(says("bat", 0.3, 10, { gunMode: 1, scopeT: 1 })).toBe("ahead");
  });

  it("stays up a beat after, but not once they've crossed to your other side", () => {
    const { me, foe } = chased("bat", "raven");
    const at = (round: number) => Object.assign(foe, { x: me.x + Math.sin(me.heading + round) * 9, z: me.z + Math.cos(me.heading + round) * 9 });
    for (const [round, left, right] of [[1.4, true, false], [0.2, true, false], [-0.2, false, true], [-1.4, false, true], [2.9, true, false], [-2.9, false, true]] as const) {
      at(round);
      expect([stillThere(me, foe, "left"), stillThere(me, foe, "right")]).toEqual([left, right]);
      expect(stillThere(me, foe, "tail") && stillThere(me, foe, "ahead")).toBe(true);
    }
  });

  it("is about the nearest, and is only ever about your tail for the other flyers", () => {
    const { m, me, foe } = chased("bat", "raven");
    const other = m.players.find((o) => o.team === foe.team && o !== foe)!;
    setAnimal(other, "eagle");
    Object.assign(other, { x: me.x - 7, z: me.z, y: me.y, heading: Math.PI / 2, stun: 0, out: 0 });
    expect(threat(m, me)).toEqual({ who: other, side: "right" });
    expect(onTail(m, me)).toBe(foe);
    for (const mine of ["eagle", "raven", "flyfish", "parrot"]) {
      expect(says(mine, 1.4)).toBeUndefined();
      expect(says(mine, Math.PI)).toBe("tail");
    }
  });
});

describe("a CPU plane after a person's bomber", () => {
  /** You in the bomber, turning after the plane on you with FIRE held, the way a thumb does it: 0.2 s late and never quite straight. */
  const duel = (skill: (typeof SKILLS)["easy"], theirs: string, seed: number, secs: number, each: (m: Match, me: P, foe: P) => void) => {
    const { m, me, foe } = chased("bat", theirs, seed);
    foe.skill = skill;
    foe.hp = foe.maxHp = 1000;
    foe.mind.seenT = 0;
    const seen: [number, number][] = [];
    for (let t = 0; t < secs; t += STEP) {
      seen.push([foe.x, foe.z]);
      const [x, z] = seen[Math.max(0, seen.length - 1 - Math.round(0.2 / STEP))];
      const want = Math.atan2(x - me.x, z - me.z) + Math.sin(t * 1.7 + seed) * 0.08;
      step(m, { ...NO_INPUT, dirX: Math.sin(want), dirZ: Math.cos(want), fire: true });
      each(m, me, foe);
    }
  };
  const flat = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

  /** You and the plane flying at these heights over the ground, with it `x` and `z` meters off you. */
  const at = (mine: number, theirs: string, off: { x: number; z: number; alt: number; heading?: number }, skill: (typeof SKILLS)["easy"]) => {
    const { m, me, foe } = chased("bat", theirs);
    Object.assign(me, { alt: mine, tailAlt: mine, y: m.field.surfaceAt(me.x, me.z) + mine });
    Object.assign(foe, { x: me.x + off.x, z: me.z + off.z, alt: off.alt, heading: off.heading ?? 0, skill, rollCd: 9, loopCd: 9 });
    foe.y = m.field.surfaceAt(foe.x, foe.z) + off.alt;
    return { m, me, foe };
  };

  it("caught level with it, with its gun on them, climbs over where that can point; the clumsiest never think of it", () => {
    /** The seconds it takes to get up there, out of 3, from either side of you. */
    const climb = (skill: (typeof SKILLS)["easy"], theirs: string, side: 1 | -1) => {
      const { m, me, foe } = at(7, theirs, { x: 12 * side, z: 0, alt: 7 }, skill);
      let t = 0;
      while (t < 3 && bellyBears(foe.y + 0.9 - (me.y + 0.3), flat(foe, me))) {
        step(m, AHEAD);
        t += STEP;
      }
      return t;
    };
    for (const theirs of ["eagle", "raven"])
      for (const side of [1, -1] as const) {
        expect(climb(SKILLS.hard, theirs, side)).toBeLessThan(1);
        expect(climb(SKILLS.easy, theirs, side)).toBeGreaterThan(2);
      }
  });

  it("the Shark Carrier's jets fight on as they always have", () => {
    const { m, me, foe } = chased("bat", "shark");
    foe.skill = SKILLS.hard;
    launch(m, foe, JETS);
    const y = m.field.surfaceAt(me.x, me.z) + 7;
    Object.assign(me, { alt: 7, tailAlt: 7, y });
    Object.assign(foe, { launchT: 0, x: me.x + 12, z: me.z, y, alt: 7, heading: 0, speed: foe.def.airSpeed, foe: me.id, thinkCd: 0, rollCd: 9, loopCd: 9 });
    let t = 0;
    while (t < 1.5 && bellyBears(foe.y + 0.9 - (me.y + 0.3), flat(foe, me))) {
      step(m, AHEAD);
      t += STEP;
    }
    expect(foe.craft).toBe(JETS);
    expect(foe.foe).toBe(me.id);
    expect(t).toBeGreaterThanOrEqual(1.5);
    expect(foe.mind.seenT).toBe(0);
  });

  it("goes by close to one side of you, rather than through you, with its nose on you till the last moment", () => {
    for (const theirs of ["eagle", "raven"])
      for (const x of [-1, 0, 1]) {
        const { m, me, foe } = at(7, theirs, { x, z: 18, alt: 10, heading: Math.PI }, SKILLS.hard);
        let nearest = Infinity;
        for (let t = 0; t < 1.2; t += STEP) {
          step(m, AHEAD);
          nearest = Math.min(nearest, flat(foe, me));
          // Coming nose to nose you close 27 m a second, and it goes by a third of a second before you'd meet.
          if (flat(foe, me) > 10 && foe.z > me.z) expect(Math.abs(Math.sin(foe.heading - Math.atan2(me.x - foe.x, me.z - foe.z)))).toBeLessThan(0.15);
        }
        expect(nearest).toBeGreaterThan(1);
        expect(nearest).toBeLessThan(4);
      }
  });

  it("once past you, flies on a way before it comes round, and in a roll swings round as sharply as you could", () => {
    /** How far it has turned (rad) a bit after going by over your head, the other way. */
    const turned = (skill: (typeof SKILLS)["easy"], secs: number, setup: Partial<P> = {}) => {
      const { m, foe } = at(7, "raven", { x: 0, z: -4, alt: 10, heading: Math.PI }, skill);
      Object.assign(foe, setup);
      let sum = 0;
      for (let t = 0; t < secs; t += STEP) {
        const was = foe.heading;
        step(m, AHEAD);
        sum += Math.abs(Math.atan2(Math.sin(foe.heading - was), Math.cos(foe.heading - was)));
      }
      return sum;
    };
    expect(turned(SKILLS.hard, 0.35)).toBeLessThan(0.15);
    expect(turned(SKILLS.easy, 0.35)).toBeGreaterThan(0.25);
    expect(turned(SKILLS.hard, 1.6)).toBeGreaterThan(1.5);
    expect(turned(SKILLS.hard, 0.6, { rollT: 0.72, rollDir: 1 })).toBeGreaterThan(2.4);
    expect(turned(SKILLS.easy, 0.6, { rollT: 0.72, rollDir: 1 })).toBeLessThan(1.5);
  });

  it("with you close and coming after it, its nose well off you, brakes and holds its line so you fly by", () => {
    /** The plane going across in front of you, then 0.4 s: how far it has turned (rad), and its speed as a share of its best. */
    const across = (skill: (typeof SKILLS)["easy"], z: number, setup: Partial<P> = {}) => {
      const { m, foe } = at(7, "raven", { x: 0, z, alt: 10, heading: Math.PI / 2 }, skill);
      Object.assign(foe, { speed: foe.def.airSpeed, ...setup });
      for (let t = 0; t < 0.4; t += STEP) step(m, AHEAD);
      return { turned: Math.abs(foe.heading - Math.PI / 2), pace: foe.speed / foe.def.airSpeed };
    };
    for (const setup of [{}, { rollT: 0.72, rollDir: 1 }] as Partial<P>[]) {
      const { turned, pace } = across(SKILLS.hard, 12, setup);
      expect(turned).toBeLessThan(0.1);
      expect(pace).toBeLessThan(0.6);
    }
    // Not so an Easy one, nor with you a way off, or flying away from it: it turns in on you.
    expect(across(SKILLS.easy, 12).turned).toBeGreaterThan(0.3);
    expect(across(SKILLS.hard, 30).turned).toBeGreaterThan(0.3);
    expect(across(SKILLS.hard, -12).turned).toBeGreaterThan(0.3);
  });

  it("stays near you between passes, saving its boost for a dive under you or to catch you with a flag", () => {
    let near = 0;
    let all = 0;
    let boosts = 0;
    let dives = 0;
    for (const theirs of ["eagle", "raven"])
      for (let seed = 1; seed <= 6; seed++) {
        let was = false;
        /** Whether you were too high over it to climb past, as it made up its mind. */
        let low = false;
        duel(SKILLS.hard, theirs, seed, 25, (m, me, foe) => {
          me.hp = me.maxHp;
          all++;
          if (flat(foe, me) < 14) near++;
          if (foe.boostOn && !was) {
            boosts++;
            if (low) dives++;
          }
          was = foe.boostOn;
          low = outclimbed(foe, me, m.field.surfaceAt(foe.x, foe.z), tune.flyCeiling);
        });
      }
    expect(near / all).toBeGreaterThan(0.6);
    expect(boosts).toBeGreaterThan(5);
    // (Right at the height where it counts as climbing past you, the two can differ by a step.)
    expect(dives / boosts).toBeGreaterThan(0.9);
  });

  it("with a gun fixed along its nose, eases off as it lines up on you, for longer to shoot", () => {
    /** Its speed as a share of its best, a moment into coming at you from above. */
    const pace = (skill: (typeof SKILLS)["easy"], theirs: string) => {
      const { m, me, foe } = at(7, theirs, { x: 0, z: 18, alt: 10, heading: Math.PI }, skill);
      Object.assign(foe, { speed: foe.def.airSpeed, thinkCd: 1, goalX: me.x, goalZ: me.z });
      for (let t = 0; t < 0.25; t += STEP) step(m, AHEAD);
      return foe.speed / foe.def.airSpeed;
    };
    expect(pace(SKILLS.hard, "eagle") / pace(SKILLS.hard, "raven")).toBeLessThan(0.75);
    expect(pace(SKILLS.easy, "eagle") / pace(SKILLS.easy, "raven")).toBeGreaterThan(0.9);
  });

  it("does none of it on Easy, even in a big battle, where Easy's pilots are sharper", () => {
    expect(rivalSkill("easy", 64).tactics).toBeGreaterThan(DOGFIGHT.witless);
    /** How far it has turned (rad) a moment after going by over your head: on Medium and Hard it flies straight on. */
    const turned = (difficulty: Match["difficulty"]) => {
      const { m, foe } = at(7, "raven", { x: 0, z: -4, alt: 10, heading: Math.PI }, { ...rivalSkill("easy", 64), tactics: 1 });
      m.difficulty = difficulty;
      for (let t = 0; t < 0.35; t += STEP) step(m, AHEAD);
      return Math.abs(Math.atan2(Math.sin(foe.heading - Math.PI), Math.cos(foe.heading - Math.PI)));
    };
    expect(turned("hard")).toBeLessThan(0.15);
    expect(turned("easy")).toBeGreaterThan(0.25);
  });

  it("well past you with its loop ready, comes back over the top with its nose on you, even with you hot on its heels", () => {
    const back = (skill: (typeof SKILLS)["easy"], theirs: string, loopCd: number) => {
      const { m, me, foe } = at(7, theirs, { x: 0, z: DOGFIGHT.flyOn - 1, alt: 10, heading: 0 }, skill);
      Object.assign(foe, { loopCd, boostFuel: 5 });
      let looped = false;
      let t = 0;
      // You come after it.
      for (; t < 3; t += STEP) {
        step(m, AHEAD);
        looped ||= foe.loopT > 0;
        if (Math.cos(foe.heading - Math.atan2(me.x - foe.x, me.z - foe.z)) > 0.95) break;
      }
      return { looped, t };
    };
    for (const theirs of ["eagle", "raven"]) {
      const { looped, t } = back(SKILLS.hard, theirs, 0);
      expect(looped, theirs).toBe(true);
      expect(t, theirs).toBeLessThan(2);
      expect(back(SKILLS.hard, theirs, 9).looped, theirs).toBe(false);
      expect(back(SKILLS.easy, theirs, 0).looped, theirs).toBe(false);
    }
  });

  it("holds its fire in a loop till it has come over the top", () => {
    let loops = 0;
    for (const theirs of ["eagle", "raven"])
      for (let seed = 1; seed <= 6; seed++) {
        let was = 0;
        duel(SKILLS.hard, theirs, seed, 20, (_, me, foe) => {
          me.hp = me.maxHp;
          if (foe.loopT > was) loops++;
          was = foe.loopT;
          if (foe.loopT > DOGFIGHT.loopHold) expect(foe.firing).toBe(false);
        });
      }
    expect(loops).toBeGreaterThan(12);
  });

  it("with the bomber too high over it to climb past, dives right under it and out behind, where its gun can't point", () => {
    const dive = (skill: (typeof SKILLS)["easy"], theirs: string) => {
      const { m, me, foe } = at(16, theirs, { x: 6, z: 24, alt: 10, heading: Math.PI }, skill);
      foe.boostFuel = 5;
      let under = Infinity;
      let boosted = false;
      let t = 0;
      // You fly straight on, with your gun on it.
      while (t < 3 && foe.z > me.z - 3) {
        step(m, AHEAD);
        t += STEP;
        boosted ||= foe.boostOn;
        if (foe.y < me.y - 4) under = Math.min(under, flat(foe, me));
      }
      return { t, under, boosted, alt: foe.alt };
    };
    for (const theirs of ["eagle", "raven"]) {
      const hard = dive(SKILLS.hard, theirs);
      expect(hard.t, theirs).toBeLessThan(1.2);
      expect(hard.under, theirs).toBeLessThan(2.5);
      expect(hard.alt, theirs).toBeLessThan(DOGFIGHT.under + 1.5);
      expect(hard.boosted, theirs).toBe(true);
      expect(dive(SKILLS.easy, theirs).alt, theirs).toBeGreaterThan(8);
    }
  });

  it("never runs from you for long: once it starts to come round, it comes, however close you follow", () => {
    let longest = 0;
    let ran = 0;
    let all = 0;
    for (const theirs of ["eagle", "raven"])
      for (let seed = 1; seed <= 6; seed++) {
        let run = 0;
        duel(SKILLS.hard, theirs, seed, 25, (_, me, foe) => {
          me.hp = me.maxHp;
          const d = flat(foe, me);
          const pointedAway = (foe.x - me.x) * Math.sin(foe.heading) + (foe.z - me.z) * Math.cos(foe.heading) > 0;
          const after = ((foe.x - me.x) * Math.sin(me.heading) + (foe.z - me.z) * Math.cos(me.heading)) / d > 0.5;
          run = d > 12 && pointedAway && after ? run + STEP : 0;
          longest = Math.max(longest, run);
          all += STEP;
          if (run > 0) ran += STEP;
        });
      }
    expect(ran / all).toBeLessThan(0.4);
    expect(longest).toBeLessThan(4.5);
  });

  it("turns away from the edge of the map rather than hang there against it", () => {
    for (const theirs of ["eagle", "raven"])
      for (const side of [1, -1])
        for (const [x, z] of [[WORLD_HALF_X - 14, 0], [WORLD_HALF_X - 14, 60], [WORLD_HALF_X - 14, -100], [0, WORLD_HALF_Z - 14], [WORLD_HALF_X - 14, WORLD_HALF_Z - 14]]) {
          const { m, me, foe } = chased("bat", theirs);
          me.hp = me.maxHp = foe.hp = foe.maxHp = 1000;
          // You come after it from the middle of the map, with it between you and the edge.
          const out = Math.atan2(x > 0 ? x * side : 0, x > 0 ? 0 : z * side);
          Object.assign(foe, { x: x * side, z: z * side, heading: out, skill: SKILLS.hard });
          Object.assign(me, { x: foe.x - Math.sin(out) * 10, z: foe.z - Math.cos(out) * 10, heading: out });
          for (const p of [me, foe]) p.y = m.field.surfaceAt(p.x, p.z) + p.alt;
          let pinned = 0;
          for (let t = 0; t < 6; t += STEP) {
            const want = Math.atan2(foe.x - me.x, foe.z - me.z);
            step(m, { ...NO_INPUT, dirX: Math.sin(want), dirZ: Math.cos(want), fire: true });
            if (Math.abs(foe.x) > WORLD_HALF_X - 0.5 || Math.abs(foe.z) > WORLD_HALF_Z - 0.5) pinned += STEP;
          }
          expect(pinned, `${theirs} at ${Math.round(foe.x)}, ${Math.round(foe.z)}`).toBeLessThan(0.1);
        }
  });

  it("brings the fight back over the middle of the map rather than out along the edges", () => {
    let near = 0;
    let all = 0;
    for (const theirs of ["eagle", "raven"])
      for (let seed = 1; seed <= 6; seed++)
        duel(SKILLS.hard, theirs, seed, 25, (_, me, foe) => {
          me.hp = me.maxHp;
          foe.hp = foe.maxHp;
          all++;
          if (Math.abs(foe.x) > WORLD_HALF_X - 8 || Math.abs(foe.z) > WORLD_HALF_Z - 8) near++;
        });
    expect(near / all).toBeLessThan(0.03);
  });

  it("never opens fire till you've had it ahead of you, or been warned of it, for a moment", () => {
    for (const skill of [SKILLS.medium, SKILLS.hard])
      for (const theirs of ["eagle", "raven"]) {
        let fired = 0;
        for (let seed = 1; seed <= 8; seed++) {
          let seen = 0;
          let gone = 0;
          let was = false;
          duel(skill, theirs, seed, 10, (m, me, foe) => {
            if (foe.firing && !was) {
              fired++;
              expect(seen).toBeGreaterThan(DOGFIGHT.fair - 0.05);
            }
            was = foe.firing;
            const off = Math.abs(Math.atan2(Math.sin(Math.atan2(foe.x - me.x, foe.z - me.z) - me.heading), Math.cos(Math.atan2(foe.x - me.x, foe.z - me.z) - me.heading)));
            // The warning lingers while a hit has the rival flinching, and you don't lose sight of it for a frame or two.
            if (foe.stun > 0) return;
            const there = off < DOGFIGHT.view || threat(m, me)?.who === foe;
            gone = there ? 0 : gone + 1;
            seen = there ? seen + STEP : gone > 2 ? 0 : seen;
          });
        }
        expect(fired).toBeGreaterThan(4);
      }
  });

  it("hurt, stays in the fight rather than fly off home along its gun's line, as it does from other planes", () => {
    const flees = (mine: string) => {
      const { m, me, foe } = chased(mine, "eagle");
      foe.skill = SKILLS.hard;
      let fled = false;
      for (let t = 0; t < 4; t += STEP) {
        if (t > 1) foe.hp = 1;
        step(m, { ...NO_INPUT, dirX: Math.sin(me.heading + 0.6), dirZ: Math.cos(me.heading + 0.6) });
        fled ||= foe.goalTag === "retreat";
      }
      return fled;
    };
    expect(flees("eagle")).toBe(true);
    expect(flees("bat")).toBe(false);
  });

  it("facing away as it works its way round, holds on to its missile till it can lock on; from another plane it lets it go wide", () => {
    const letsGo = (mine: string) => {
      const { m, me, foe } = chased(mine, "raven");
      Object.assign(foe, { skill: SKILLS.hard, x: me.x, z: me.z - 8, heading: Math.PI, bombCd: 0, lockHoldT: 3.4, jumpWasHeld: true });
      let wide = false;
      for (let t = 0; t < 0.3; t += STEP) {
        step(m, AHEAD);
        wide ||= m.events.some((e) => e.kind === "jetMissile" && e.player === foe.id && e.target < 0);
      }
      return wide;
    };
    expect(letsGo("eagle")).toBe(true);
    expect(letsGo("bat")).toBe(false);
  });

  it("has its wits about it never, always or in spells, by how good a pilot it is", () => {
    const share = (tactics: number) => {
      let n = 0;
      for (let id = 0; id < 40; id++) for (let i = 0; i < 50; i++) if (hasWits(id, (i + 0.5) * DOGFIGHT.wits, tactics)) n++;
      return n / 2000;
    };
    // Not even the sharpest of ten Easy rivals has.
    expect(share(applyTierToSkill(rivalSkill("easy", 10), "ace").tactics)).toBe(0);
    expect(share(SKILLS.hard.tactics)).toBe(1);
    const medium = share(SKILLS.medium.tactics);
    expect(medium).toBeGreaterThan(0.5);
    expect(medium).toBeLessThan(0.75);
    // It doesn't change its mind from one step to the next.
    let changes = 0;
    for (let t = STEP; t < 60; t += STEP) if (hasWits(3, t, SKILLS.medium.tactics) !== hasWits(3, t - STEP, SKILLS.medium.tactics)) changes++;
    expect(changes).toBeLessThanOrEqual(60 / DOGFIGHT.wits);
  });
});

describe("a flyer's bullets and confetti on the Night Bat's bomber", () => {
  /** You, and `by`'s rider with their shots landing on you `n` times: what it costs you (hearts), and whether you flinch. */
  const land = (mine: string, by: string, n: number, how: { difficulty?: Match["difficulty"]; person?: boolean; cpuBomber?: boolean } = {}) => {
    const m = createMatch({ seed: 5, humanAnimal: mine, perTeam: 3, duration: 600, flagsPerTeam: 1, mode: "deathmatch", world: "home", difficulty: how.difficulty ?? "hard" });
    const me = m.players[0];
    const foe = m.players.find((o) => o.team !== me.team)!;
    setAnimal(foe, by);
    for (const p of m.players) {
      if (p === me) continue;
      p.cpu = p === foe && !how.person;
      p.stun = 1e6;
      p.x = p.team ? 90 : -90;
      p.z = 90;
    }
    for (let i = 0; i < 30; i++) step(m, NO_INPUT);
    Object.assign(me, { hp: 3, maxHp: 3, shieldT: 0, starT: 0, stings: 0, cpu: !!how.cpuBomber });
    let flinched = false;
    for (let i = 0; i < n; i++) {
      me.stun = 0;
      m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: me.x, y: me.y + 0.5, z: me.z, vx: 0, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, confetti: true });
      step(m, NO_INPUT);
      flinched ||= me.stun > 0;
    }
    return { lost: 3 - me.hp, flinched };
  };
  /** What everyone's confetti does: it takes five to cost a heart, and the fifth makes you flinch. */
  const asEver = (mine: string, by: string, how?: Parameters<typeof land>[3]) => {
    const what = `${by} on ${mine} ${JSON.stringify(how ?? {})}`;
    expect(land(mine, by, 4, how), what).toEqual({ lost: 0, flinched: false });
    expect(land(mine, by, 5, how).lost, what).toBe(1);
  };

  it("five from anyone's confetti cost a heart and a flinch, however hard the match", () => {
    for (const difficulty of ["easy", "medium", "hard"] as const) asEver("bat", "flyfish", { difficulty });
    for (const id of Object.keys(ANIMALS)) if (id !== "eagle" && flies(ANIMALS[id]) && !ANIMALS[id].ship) asEver("bat", id);
  });

  it("five from the Stealth Eagle's mini gun cost half a heart and never make you flinch, whoever it hits", () => {
    for (const how of [{ difficulty: "easy" }, { person: true }, { cpuBomber: true }] as const) {
      expect(land("bat", "eagle", 4, how)).toEqual({ lost: 0, flinched: false });
      expect(land("bat", "eagle", 10, how)).toEqual({ lost: 1, flinched: false });
    }
    for (const id of Object.keys(ANIMALS)) if (id !== "bat" && !ANIMALS[id].ship && !(ANIMALS[id].hearts ?? 0)) expect(land(id, "eagle", 5), id).toEqual({ lost: 0.5, flinched: false });
  });

  it("but six cost a whole heart on a person's bomber when a computer flies it, on Medium and Hard, still with no flinch", () => {
    for (const difficulty of ["medium", "hard"] as const) {
      expect(land("bat", "eagle", 5, { difficulty })).toEqual({ lost: 0, flinched: false });
      expect(land("bat", "eagle", 6, { difficulty })).toEqual({ lost: 1, flinched: false });
    }
  });

  it("the mini gun does no more than another flyer's gun to a tower, a carrier or the aircraft off one", () => {
    /** What `n` bits of it cost each of them. */
    const cost = (by: string) => {
      const m = createMatch({ seed: 5, humanAnimal: "shark", perTeam: 3, duration: 600, flagsPerTeam: 1, mode: "deathmatch", world: "home", difficulty: "hard" });
      const me = m.players[0];
      const foe = m.players.find((o) => o.team !== me.team)!;
      setAnimal(foe, by);
      for (const p of m.players) if (p !== me) Object.assign(p, { cpu: p === foe, stun: 1e6, x: p.team ? 90 : -90, z: 90 });
      const hit = (at: { x: number; y: number; z: number }) => {
        for (let i = 0; i < 10; i++) {
          me.stun = me.shieldT = me.starT = 0;
          m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: at.x, y: at.y + 0.5, z: at.z, vx: 0, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, confetti: true });
          step(m, NO_INPUT);
        }
      };
      const ship = me.hp;
      hit(me);
      const hull = ship - me.hp;
      launch(m, me, JETS);
      expect(me.craft).toBe(JETS);
      me.launchT = 0;
      const jet = me.hp;
      hit(me);
      const tower = { id: 1, team: me.team, x: 40, y: 1, z: 0, hp: 50 };
      m.towers.push(tower as Match["towers"][number]);
      hit(tower);
      return { hull, jet: jet - me.hp, tower: 50 - tower.hp };
    };
    const eagles = cost("eagle");
    const others = cost("flyfish");
    expect(eagles.tower).toBe(others.tower);
    expect(eagles.hull).toBe(others.hull / 2);
    expect(eagles.jet).toBeLessThanOrEqual(others.jet);
    expect(eagles.hull + eagles.jet + eagles.tower).toBeGreaterThan(0);
  });

  it("and the bomber is as it was: its guns, hearts, speed and nuke are as they were", () => {
    const { airSpeed, turnRate, toughness, highFlyer } = ANIMALS.bat;
    expect({ airSpeed, turnRate, toughness, highFlyer, hearts: heartsFor(ANIMALS.bat, 3) }).toEqual({ airSpeed: 14, turnRate: 4, toughness: 0.95, highFlyer: { cruise: 6, ceiling: 18 }, hearts: 3 });
    const guns = Object.fromEntries(Object.entries(tune).filter(([k]) => /^(belly|nuke|snipe(?!r))/.test(k)));
    expect(guns).toEqual({
      ...{ bellyRate: 10, bellySpeed: 46, bellyLife: 0.72, bellySpread: 0.045, bellyHeat: 4.5, bellyCool: 2.8, bellyArc: 1, bellyTurn: 5, bellyTilt: 0.35 },
      ...{ snipePace: 0.45, snipeRise: 7, snipeArc: 1, snipeShallow: 0.35, snipeSteep: 1.35, snipeDown: 0.75, snipeSwing: 3, snipeSet: 0.3, snipeAim: 1 },
      ...{ snipeRange: 85, snipeSpeed: 85, snipeLife: 1.1, snipeGap: 0.5, snipeCharge: 1, snipeRest: 1.1, snipeKeep: 1.5, snipeEdge: 16, snipeRound: 1.1 },
      ...{ snipeBrace: 0.25, snipeDamage: 1, snipeRadius: 2.5 },
      ...{ nukeKills: 30, nukeClimb: 18, nukeHeight: 30, nukeDropAt: 1.6, nukeRun: 7, nukeFall: 0.36, nukeRadius: 36, nukeCore: 20, nukeTall: 14 },
      ...{ nukeCoreDamage: 5, nukeDamage: 2 },
    });
  });
});
