import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { eventOk } from "./net/room";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { type Input, type Match, type SimEvent, NO_INPUT, STEP, createMatch, pop, predict, setAnimal, step, tune } from "./sim";
import { RAIN_TIME, STEALTH, cloaked, gunMark, gunReach, gunSights, laserCandidate, laserOn, rainReach } from "./stealth";
import { surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You in the Stealth Eagle over the middle of the island, heading +z; everyone else parked wherever a test puts them. */
function hangar(rival = "lion", team = 3): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 5, humanAnimal: "eagle", perTeam: team, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  const me = m.players[0];
  for (const p of m.players) {
    if (p === me) continue;
    p.cpu = false;
    p.out = 9999;
  }
  me.x = 0;
  me.z = -20;
  me.heading = 0;
  const foe = m.players.find((o) => o.team !== me.team)!;
  setAnimal(foe, rival);
  foe.out = 0;
  foe.maxHp = foe.hp = 3;
  foe.x = 0;
  foe.z = 200;
  return { m, me, foe };
}

const ahead: Input = { ...NO_INPUT, dirX: 0, dirZ: 1 };

/** Run `secs` seconds and gather what happened. `mine` flies you, `theirs` the rival; `each` runs before every step. */
function run(m: Match, secs: number, mine: Input | (() => Input), theirs?: (p: P) => Input, each?: () => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < Math.round(secs / STEP); i++) {
    each?.();
    step(m, typeof mine === "function" ? mine() : mine, theirs ?? (() => NO_INPUT));
    seen.push(...m.events);
  }
  return seen;
}

const of = (seen: SimEvent[], kind: SimEvent["kind"]): SimEvent[] => seen.filter((e) => e.kind === kind);

/** Put the rival on the ground at (x, z). */
function stand(foe: P, x: number, z: number): void {
  foe.x = x;
  foe.z = z;
  foe.y = surfaceHeight(x, z);
  foe.vy = 0;
  foe.speed = foe.sx = foe.sz = foe.kx = foe.kz = 0;
}

describe("the mini gun", () => {
  it("fires fast: about twenty rounds a second", () => {
    const { m } = hangar();
    expect(of(run(m, 1, { ...ahead, fire: true }), "minigun").length).toBeGreaterThanOrEqual(19);
  });

  it("overheats and has to cool", () => {
    const { m, me } = hangar();
    const seen = run(m, STEALTH.gunHeat + 0.2, { ...ahead, fire: true });
    expect(of(seen, "overheat")).toHaveLength(1);
    expect(of(run(m, STEALTH.gunCool - 0.5, { ...ahead, fire: true }), "minigun")).toHaveLength(0);
    expect(me.overheat).toBeGreaterThan(0);
  });

  it("marks a rival off to one side but never bends a round toward them, nor flies the plane at them", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    const before = me.heading;
    const seen = run(m, 0.6, { ...ahead, fire: true }, undefined, () => stand(foe, me.x + 6, me.z + 18));
    expect(gunMark(m, me)).toBe(foe);
    expect(gunSights(m, me, foe).on).toBe(false);
    expect(me.heading).toBeCloseTo(before, 5);
    expect(of(seen, "sting")).toHaveLength(0);
    expect(foe.hp).toBe(3);
    for (const f of m.fires.filter((f) => f.owner === me.id)) expect(Math.abs(Math.atan2(f.vx, f.vz) - me.heading)).toBeLessThan(0.05);
  });

  it("flown straight at them, it tears a rival apart", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 32);
    expect(gunSights(m, me, foe).on).toBe(true);
    run(m, 1.6, { ...ahead, fire: true });
    expect(foe.hp).toBeLessThanOrEqual(1);
  });

  it("puts the sights where a crossing rival will be", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 25);
    foe.sx = 12;
    const s = gunSights(m, me, foe);
    expect(s.lead[0]).toBeGreaterThan(foe.x + 3);
    expect(s.pip[0]).toBeCloseTo(me.x, 1);
    expect(s.on).toBe(false);
  });

  it("steadies its stream on a mark, still along the nose", () => {
    const spread = (marked: boolean): number => {
      const { m, me, foe } = hangar();
      run(m, 0.5, ahead);
      const off: number[] = [];
      run(m, 2, { ...ahead, fire: true }, undefined, () => {
        if (marked) stand(foe, me.x + 7, me.z + 20);
        for (const f of m.fires) if (f.owner === me.id && f.life > STEALTH.gunLife - STEP * 1.5) off.push(Math.abs(Math.atan2(f.vx, f.vz)));
      });
      return Math.max(...off);
    };
    expect(spread(true)).toBeLessThan(spread(false) * 0.6);
  });

  it("reaches farther than the old confetti gun", () => {
    const { m, me } = hangar();
    run(m, 1, ahead);
    expect(gunReach(me)).toBeGreaterThan(35);
  });
});

describe("the lock-on laser", () => {
  /** Hold LASER on a rival `far` ahead who does `theirs`, for as long as it takes. */
  function lockOn(rival: string, theirs: (p: P, t: number) => Input, far = 34, keepAhead = true) {
    const { m, me, foe } = hangar(rival);
    run(m, 0.5, ahead);
    if (foe.def.cls === "air") {
      foe.x = me.x;
      foe.z = me.z + far;
      foe.y = me.y;
      foe.alt = me.alt;
      foe.heading = 0;
    } else stand(foe, me.x, me.z + far);
    const seen: SimEvent[] = [];
    let lock = -1;
    for (let i = 0; i < 2.2 / STEP; i++) {
      // Hold them at the same distance, so only the timing decides it.
      if (keepAhead && foe.def.cls === "air") foe.z = me.z + far;
      const t = lock;
      step(m, { ...ahead, guard: true }, (p) => (p === foe && t >= 0 ? theirs(p, t) : p === foe && foe.def.cls === "air" ? ahead : NO_INPUT));
      if (lock >= 0) lock += STEP;
      if (m.events.some((e) => e.kind === "laserLock")) lock = 0;
      seen.push(...m.events);
      if (seen.some((e) => e.kind === "laser")) break;
    }
    run(m, 0.1, ahead).forEach((e) => seen.push(e));
    return { m, me, foe, seen, lock };
  }

  it("fires by itself after a second and a half of lock, for three hearts, then takes twenty seconds to recharge", () => {
    const { me, foe, seen, lock } = lockOn("lion", () => NO_INPUT);
    const shot = of(seen, "laser");
    expect(shot).toHaveLength(1);
    expect(shot[0]).toMatchObject({ hit: true, target: foe.id, player: me.id });
    expect(lock).toBeCloseTo(1.5, 1);
    expect(foe.hp).toBe(0);
    expect(me.specialCd).toBeGreaterThan(19.5);
    expect(me.specialCd).toBeLessThanOrEqual(20);
  });

  it("a jump in the last half second makes it miss, and it burns the ground behind them", () => {
    const { foe, seen, m } = lockOn("lion", (_, t) => ({ ...NO_INPUT, jump: t > 1.2 }));
    expect(of(seen, "laser")[0]).toMatchObject({ hit: false });
    expect(foe.hp).toBe(3);
    expect(of(seen, "laserLine")).toHaveLength(1);
    expect(m.burns).toHaveLength(1);
  });

  it("a jump too early doesn't", () => {
    const { foe, seen } = lockOn("lion", (_, t) => ({ ...NO_INPUT, jump: t > 0.4 && t < 0.6 }));
    expect(of(seen, "laser")[0]).toMatchObject({ hit: true });
    expect(foe.hp).toBe(0);
  });

  it("a barrel roll at the right moment beats it; one begun early doesn't, though it's still rolling", () => {
    const late = lockOn("raven", (_, t) => ({ ...ahead, roll: t > 1.2 ? 1 : 0 }));
    expect(of(late.seen, "stunt").length).toBe(1);
    expect(late.foe.hp).toBe(3);
    const early = lockOn("raven", (_, t) => ({ ...ahead, roll: t > 0.85 && t < 0.95 ? 1 : 0 }));
    expect(of(early.seen, "stunt").length).toBe(1);
    expect(early.foe.hp).toBe(0);
  });

  it("a helicopter gets out of it with a sudden climb at the right moment, not with one it was already in", () => {
    const late = lockOn("parrot", (_, t) => ({ ...ahead, climb: t > 1.2 ? 1 : 0 }));
    expect(late.foe.hp).toBe(3);
    const long = lockOn("parrot", () => ({ ...ahead, climb: 1 }));
    expect(long.foe.hp).toBe(0);
  });

  it("doesn't set off a Parrot's flares by itself, and flares fired in time beat it", () => {
    const idle = lockOn("parrot", () => ahead);
    expect(of(idle.seen, "flares")).toHaveLength(0);
    expect(idle.foe.hp).toBe(0);
    const late = lockOn("parrot", (_, t) => ({ ...ahead, special: t > 1.2 }));
    expect(of(late.seen, "flares").length).toBeGreaterThan(0);
    expect(late.foe.hp).toBe(3);
  });

  it("a shield stops it", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 34);
    foe.shieldT = 5;
    const seen = run(m, 1.9, { ...ahead, guard: true });
    expect(of(seen, "laser")).toHaveLength(1);
    expect(foe.hp).toBe(3);
  });

  it("let go part way through, it stands down and is still charged", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 34);
    const seen = [...run(m, 1, { ...ahead, guard: true }), ...run(m, 0.3, ahead)];
    expect(of(seen, "laserLock")).toHaveLength(1);
    expect(of(seen, "laserDrop")).toHaveLength(1);
    expect(of(seen, "laser")).toHaveLength(0);
    expect(of(seen, "laserLine")).toHaveLength(0);
    expect(me.specialCd).toBe(0);
  });

  it("tells whoever it's on", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 34);
    run(m, 1, { ...ahead, guard: true });
    expect(laserOn(foe)).toBe(me);
    run(m, 0.2, ahead);
    expect(laserOn(foe)).toBeUndefined();
  });
});

describe("the laser on the ground", () => {
  it("a tap burns a straight line ahead, and the line stands in flames for a few seconds", () => {
    const { m, me } = hangar();
    run(m, 0.5, ahead);
    const seen = [...run(m, 0.1, { ...ahead, guard: true }), ...run(m, 0.05, ahead)];
    const [line] = of(seen, "laserLine") as Extract<SimEvent, { kind: "laserLine" }>[];
    expect(Math.hypot(line.tx - line.x, line.tz - line.z)).toBeGreaterThan(20);
    expect(line.x).toBeCloseTo(line.tx, 3);
    expect(me.specialCd).toBeGreaterThan(19);
    run(m, STEALTH.burnTime - 1, ahead);
    expect(m.burns).toHaveLength(1);
    run(m, 1.2, ahead);
    expect(m.burns).toHaveLength(0);
  });

  it("the beam costs a heart as it goes by, and standing in the flames costs half a heart a second", () => {
    const { m, me, foe } = hangar();
    run(m, 0.5, ahead);
    stand(foe, me.x, me.z + 15);
    foe.hp = foe.maxHp = 8;
    run(m, 0.1, { ...ahead, guard: true });
    const at = [foe.x, foe.z];
    run(m, 0.7, ahead, undefined, () => stand(foe, at[0], at[1]));
    expect(foe.hp).toBe(7);
    run(m, 2.5, ahead, undefined, () => stand(foe, at[0], at[1]));
    expect(foe.hp).toBeLessThanOrEqual(6);
    expect(foe.hp).toBeGreaterThanOrEqual(5.5);
  });

  it("leaves teammates and anyone off the line alone", () => {
    const { m, me, foe } = hangar();
    const mate = m.players.find((p) => p.team === me.team && p !== me)!;
    setAnimal(mate, "lion");
    mate.out = 0;
    mate.hp = mate.maxHp = 3;
    run(m, 0.5, ahead);
    const z = me.z + 15;
    stand(foe, me.x + 5, z);
    stand(mate, me.x, z);
    run(m, 0.1, { ...ahead, guard: true });
    run(m, 3, ahead);
    expect(foe.hp).toBe(3);
    expect(mate.hp).toBe(3);
  });
});

describe("Brings the Rain", () => {
  it("drops ten bombs down one straight line, whatever the stick does, and takes a minute to refill", () => {
    const { m, me } = hangar();
    me.z = -30;
    run(m, 0.5, ahead);
    const heading = me.heading;
    const spots: [number, number, number][] = [];
    let first = true;
    const seen = run(m, RAIN_TIME + 1.6, () => {
      const jump = first;
      first = false;
      for (const e of m.events) if (e.kind === "boom") spots.push([e.x, e.z, e.reach ?? 0]);
      if (jump) return { ...ahead, jump };
      return me.nukeT > STEP * 2 ? { ...NO_INPUT, dirX: 1, dirZ: 0, climb: -1, roll: 1 } : ahead;
    });
    expect(of(seen, "rain")).toHaveLength(1);
    expect(of(seen, "rainDrop")).toHaveLength(10);
    expect(of(seen, "stunt")).toHaveLength(0);
    expect(spots).toHaveLength(10);
    expect(me.heading).toBeCloseTo(heading, 5);
    // One line: hardly any drift to either side, evenly on, and the bursts grow from 5 to 7 meters.
    for (const [x] of spots) expect(Math.abs(x - spots[0][0])).toBeLessThan(0.8);
    for (let i = 1; i < spots.length; i++) {
      const gap = spots[i][1] - spots[i - 1][1];
      expect(gap).toBeGreaterThan(2.5);
      expect(gap).toBeLessThan(8);
    }
    expect(spots[0][2]).toBe(5);
    expect(spots[9][2]).toBe(7);
    expect(me.bombCd).toBeGreaterThan(50);
    expect(me.bombCd).toBeLessThan(60);
  });

  it("bursts from 5 to 7 meters wide", () => {
    const wide = Array.from({ length: 10 }, (_, k) => rainReach(k));
    expect(wide[0]).toBe(5);
    expect(wide[9]).toBe(7);
    for (let i = 1; i < 10; i++) expect(wide[i]).toBeGreaterThanOrEqual(wide[i - 1]);
  });

  it("knocks out a rival standing on the line and spares one well off it", () => {
    const { m, me, foe } = hangar();
    const other = m.players.find((p) => p.team !== me.team && p !== foe)!;
    setAnimal(other, "lion");
    other.out = 0;
    other.hp = other.maxHp = 3;
    run(m, 0.5, ahead);
    const z = me.z + 32;
    run(m, STEP, { ...ahead, jump: true });
    const seen = run(m, RAIN_TIME + 1.4, ahead, undefined, () => {
      if (foe.out <= 0) stand(foe, 0, z);
      stand(other, 9, z);
    });
    expect(seen.some((e) => e.kind === "ko" && e.player === foe.id && e.by === me.id)).toBe(true);
    expect(other.hp).toBe(3);
  });

  it("climbs for the run, but stays low with a flag", () => {
    const { m, me } = hangar();
    run(m, 0.5, ahead);
    run(m, STEP, { ...ahead, jump: true });
    run(m, 1.5, ahead);
    expect(me.alt).toBeCloseTo(STEALTH.rainHeight, 1);
    const flag = m.flags.find((f) => f.team !== me.team)!;
    const b = hangar();
    const carried = b.m.flags.find((f) => f.team !== b.me.team)!;
    run(b.m, 0.5, ahead);
    b.me.carrying = b.m.flags.indexOf(carried);
    carried.state = "carried";
    carried.carrier = b.me.id;
    run(b.m, STEP, { ...ahead, jump: true });
    run(b.m, 1, ahead);
    expect(b.me.alt).toBeLessThanOrEqual(tune.flyCarryCeiling);
    expect(flag).toBeDefined();
  });

  it("can't go again until it's refilled", () => {
    const { m, me } = hangar();
    run(m, STEP, { ...ahead, jump: true });
    run(m, RAIN_TIME + 0.2, ahead);
    expect(of(run(m, 0.5, { ...ahead, jump: true }), "rain")).toHaveLength(0);
    expect(me.nukeT).toBe(0);
    me.bombCd = 0.1;
    expect(of(run(m, 0.3, ahead), "bombReady")).toHaveLength(1);
    expect(of(run(m, 0.1, { ...ahead, jump: true }), "rain")).toHaveLength(1);
  });
});

describe("CPU Stealth Eagles", () => {
  it("use all three weapons over a match, and CPUs dodge some of the lasers but not most", () => {
    const n = { minigun: 0, laser: 0, dodged: 0, laserLine: 0, rain: 0 };
    for (const seed of [1, 2, 3]) {
      const m = createMatch({ seed, humanAnimal: "eagle", perTeam: 8, duration: 150, flagsPerTeam: 3, mode: "capture", world: "home", difficulty: "hard" });
      for (const p of m.players) {
        if (p.id % 4 === 0) setAnimal(p, "eagle");
        p.cpu = true;
      }
      while (!m.over && m.time < 150) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind === "laser") {
            n.laser++;
            if (!e.hit) n.dodged++;
          } else if (e.kind === "minigun" || e.kind === "laserLine" || e.kind === "rain") n[e.kind]++;
        }
      }
    }
    expect(n.minigun).toBeGreaterThan(100);
    expect(n.laser).toBeGreaterThan(8);
    expect(n.rain).toBeGreaterThan(3);
    expect(n.dodged).toBeLessThan(n.laser * 0.6);
  }, 60_000);
});

describe("the cloak", () => {
  /** Round and round over the middle of the island, bothering nobody. */
  const round = (me: P): Input => ({ ...NO_INPUT, dirX: Math.sin(me.heading + 0.5), dirZ: Math.cos(me.heading + 0.5) });
  /** You, cloaked, and the rival parked a long way off. */
  function quiet(rival = "lion") {
    const h = hangar(rival);
    const seen = run(h.m, STEALTH.cloakAfter + 0.1, () => round(h.me));
    expect(cloaked(h.me)).toBe(true);
    return { ...h, seen };
  }

  it("comes on after ten seconds without fighting, not before, and it flies a bit faster", () => {
    const { m, me } = hangar();
    let seen = run(m, 9.9, () => round(me));
    const pace = me.speed;
    expect(cloaked(me)).toBe(false);
    expect(of(seen, "cloak")).toHaveLength(0);
    seen = run(m, 2, () => round(me));
    expect(of(seen, "cloak")).toMatchObject([{ player: me.id, on: true }]);
    expect(cloaked(me)).toBe(true);
    expect(me.speed / pace).toBeCloseTo(STEALTH.cloakPace, 2);
    // And it stays on for as long as it's left in peace.
    run(m, 15, () => round(me));
    expect(cloaked(me)).toBe(true);
  });

  it("firing or being hit starts the ten seconds over", () => {
    const { m, me, foe } = hangar();
    run(m, 8, () => round(me));
    run(m, 0.1, () => ({ ...round(me), fire: true }));
    run(m, 9.5, () => round(me));
    expect(cloaked(me)).toBe(false);
    pop(m, me, foe.id, 0, 1, 1, 0.5);
    run(m, 9.5, () => round(me));
    expect(cloaked(me)).toBe(false);
    run(m, 1.5, () => round(me));
    expect(cloaked(me)).toBe(true);
  });

  it("FIRE shows it at once, and the guns open 1.2 seconds later", () => {
    const { m, me } = quiet();
    const first = run(m, STEP, () => ({ ...round(me), fire: true }));
    expect(of(first, "cloak")).toMatchObject([{ player: me.id, on: false }]);
    expect(cloaked(me)).toBe(false);
    expect(of(run(m, STEALTH.cloakShow - 2 * STEP, () => ({ ...round(me), fire: true })), "minigun")).toHaveLength(0);
    expect(of(run(m, 0.2, () => ({ ...round(me), fire: true })), "minigun").length).toBeGreaterThan(1);
  });

  it("a press of BOMB is kept: the rain starts by itself once it has shown", () => {
    const { m, me } = quiet();
    const seen = run(m, STEP, () => ({ ...round(me), jump: true }));
    seen.push(...run(m, STEALTH.cloakShow - 3 * STEP, () => round(me)));
    expect(of(seen, "cloak")).toHaveLength(1);
    expect(of(seen, "rain")).toHaveLength(0);
    expect(of(run(m, 5 * STEP, () => round(me)), "rain")).toHaveLength(1);
  });

  it("a tap of LASER is kept too, and one held down starts its lock only then", () => {
    const tap = quiet();
    expect(of(run(tap.m, 0.1, () => ({ ...round(tap.me), guard: true })), "cloak")).toHaveLength(1);
    expect(of(run(tap.m, STEALTH.cloakShow - 0.15, () => round(tap.me)), "laserLine")).toHaveLength(0);
    expect(of(run(tap.m, 0.1, () => round(tap.me)), "laserLine")).toHaveLength(1);

    const held = quiet();
    const front = () => stand(held.foe, held.me.x + Math.sin(held.me.heading) * 30, held.me.z + Math.cos(held.me.heading) * 30);
    const on = () => ({ ...NO_INPUT, dirX: Math.sin(held.me.heading), dirZ: Math.cos(held.me.heading), guard: true });
    expect(of(run(held.m, STEALTH.cloakShow - STEP, on, undefined, front), "laserLock")).toHaveLength(0);
    const seen = run(held.m, STEALTH.laserLock + 0.4, on, undefined, front);
    expect(of(seen, "laserLock")).toHaveLength(1);
    expect(of(seen, "laser")).toHaveLength(1);
  });

  it("an item that's an attack waits its turn, and one that isn't leaves the cloak on", () => {
    const { m, me } = quiet();
    me.item = "turbo";
    run(m, STEP, () => ({ ...round(me), useItem: true }));
    expect(me.item).toBeNull();
    expect(cloaked(me)).toBe(true);
    me.item = "missile";
    run(m, STEP, () => ({ ...round(me), useItem: true }));
    expect(cloaked(me)).toBe(false);
    run(m, STEALTH.cloakShow - 3 * STEP, () => round(me));
    expect(me.item).toBe("missile");
    run(m, 5 * STEP, () => round(me));
    expect(me.item).toBeNull();
  });

  it("a weapon that isn't ready leaves the cloak on", () => {
    const { m, me } = quiet();
    me.bombCd = 30;
    me.specialCd = 15;
    run(m, 0.3, () => ({ ...round(me), jump: true, guard: true }));
    expect(cloaked(me)).toBe(true);
  });

  it("a hit knocks it off", () => {
    const { m, me, foe } = quiet();
    pop(m, me, foe.id, 0, 1, 1, 0.5);
    expect(cloaked(me)).toBe(false);
    expect(me.showT).toBe(STEALTH.cloakShow);
  });

  it("never comes on with a flag", () => {
    const { m, me } = quiet();
    const flag = m.flags.find((f) => f.team !== me.team)!;
    flag.state = "carried";
    flag.carrier = me.id;
    me.carrying = m.flags.indexOf(flag);
    run(m, STEP, () => round(me));
    expect(cloaked(me)).toBe(false);
    run(m, 1, () => round(me));
    expect(me.quietT).toBe(0);
  });

  it("nobody can lock on to it, and a missile already after it loses it", () => {
    const { m, me } = hangar("raven");
    const foe = m.players.find((o) => o.team !== me.team && o.def.id === "raven")!;
    // A rival Jet Raven kept right behind it, holding MISSILE; and a rival Stealth Eagle's mark and laser from there.
    const behind = () => {
      foe.x = me.x - Math.sin(me.heading) * 14;
      foe.z = me.z - Math.cos(me.heading) * 14;
      foe.y = me.y;
      foe.alt = me.alt;
      foe.heading = me.heading;
    };
    const hold = (p: P): Input => (p === foe ? { ...round(me), jump: true } : NO_INPUT);
    expect(of(run(m, 2, () => round(me), hold, behind), "lockOn").length).toBeGreaterThan(0);
    foe.jumpWasHeld = false;
    foe.lockTarget = -1;
    foe.lockT = foe.lockHoldT = 0;
    me.quietT = STEALTH.cloakAfter - STEP;
    expect(of(run(m, 0.1, () => round(me), undefined, behind), "cloak")).toHaveLength(1);
    expect(of(run(m, 2, () => round(me), hold, behind), "lockOn")).toHaveLength(0);
    expect(foe.lockTarget).toBe(-1);
    // One that was already on its way.
    me.quietT = 0;
    me.maxHp = me.hp = 9;
    run(m, 1.6, () => round(me), hold, behind);
    const shot = of(run(m, 3 * STEP, () => round(me), undefined, behind), "jetMissile");
    expect(shot).toMatchObject([{ target: me.id }]);
    const missile = m.fires.find((f) => f.style === "jetmissile")!;
    expect(missile.homing).toBe(me.id);
    me.quietT = STEALTH.cloakAfter - STEP;
    run(m, 2 * STEP, () => round(me), undefined, behind);
    expect(missile.homing).toBe(-2);
    me.quietT = STEALTH.cloakAfter;
    setAnimal(foe, "eagle");
    behind();
    expect(gunMark(m, foe)).toBeUndefined();
    expect(laserCandidate(m, foe)).toBeUndefined();
    me.quietT = 0;
    expect(gunMark(m, foe)).toBe(me);
    expect(laserCandidate(m, foe)).toBe(me);
  });

  it("CPU rivals don't notice it until they're right by it", () => {
    const { m, me, foe } = hangar("raven");
    foe.cpu = true;
    const knows = (far: number, cloak: boolean): boolean => {
      let known = false;
      foe.foe = -1;
      foe.thinkCd = 0;
      foe.mind.aware.length = foe.mind.awareT.length = 0;
      foe.spotT = me.spotT = undefined;
      run(m, 3, () => round(me), undefined, () => {
        me.quietT = cloak ? STEALTH.cloakAfter : 0;
        me.hp = me.maxHp;
        foe.hp = foe.maxHp;
        foe.stun = 0;
        foe.x = me.x - Math.sin(me.heading) * far;
        foe.z = me.z - Math.cos(me.heading) * far;
        foe.y = me.y;
        foe.heading = me.heading;
        if (foe.mind.aware.includes(me.id)) known = true;
      });
      return known;
    };
    expect(knows(20, false)).toBe(true);
    expect(knows(20, true)).toBe(false);
    expect(knows(6, true)).toBe(true);
  });

  it("a guest sees its own plane do all this without waiting for the host", () => {
    const { m, me } = hangar();
    run(m, 9.95, () => round(me));
    const g = createMatch({ seed: 5, humanAnimal: "eagle", perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
    applyMe(g, JSON.parse(JSON.stringify(encodeMe(me))));
    const mine = g.players[g.localPlayerId];
    expect(mine.quietT).toBeCloseTo(me.quietT, 5);
    for (let i = 0; i < 6; i++) predict(g, mine, round(mine));
    expect(cloaked(mine)).toBe(true);
    predict(g, mine, { ...round(mine), fire: true });
    expect(cloaked(mine)).toBe(false);
    expect(mine.showT).toBeGreaterThan(1);
  });
});

describe("on the other phones in a room", () => {
  /** The match as two guests see it: from a whole snapshot, and from one packed small. */
  const guests = (m: Match, to: P): Match[] => {
    const snap = encodeSnap(m);
    const wire = decodeBinarySnap(encodeBinarySnap(m, to, new PeerDeltaState(), 0, true), null)!;
    return [snap, wire].map((s) => {
      const g = createMatch({ seed: 5, humanAnimal: "wolf", perTeam: 3, duration: 300, flagsPerTeam: 1 });
      applySnap(g, s, s, 1);
      return g;
    });
  };

  it("the little bombs come down as themselves", () => {
    const { m, me, foe } = hangar();
    stand(foe, 12, 0);
    run(m, 0.1, { ...ahead, jump: true });
    run(m, STEALTH.rainDoors + STEALTH.rainGap * 2, ahead);
    const falling = m.fires.filter((f) => f.style === "rain").length;
    expect(falling).toBeGreaterThan(0);
    for (const g of guests(m, foe)) {
      expect(g.fires.map((f) => f.style)).toEqual(new Array(falling).fill("rain"));
      expect(g.players[me.id].nukeT).toBeGreaterThan(0);
    }
  });

  it("the lock, the shot, the burning line and the run each reach them", () => {
    const { m, me, foe } = hangar();
    const seen = run(m, 1.8, { ...ahead, guard: true, special: true }, undefined, () => stand(foe, me.x, me.z + 25));
    me.specialCd = 0;
    seen.push(...run(m, 0.1, { ...ahead, guard: true, special: true }), ...run(m, 0.2, ahead), ...run(m, 2, { ...ahead, jump: true }));
    for (const kind of ["laserLock", "laser", "laserLine", "rain", "rainDrop"] as const) {
      expect(of(seen, kind).length, kind).toBeGreaterThan(0);
      for (const e of of(seen, kind)) expect(eventOk(JSON.parse(JSON.stringify(e)), m.players.length), kind).toBe(true);
    }
  });

  it("the cloak shows on all of them, and so does your own clock on yours", () => {
    const { m, me, foe } = hangar();
    me.quietT = STEALTH.cloakAfter - STEP;
    const seen = run(m, 0.05, ahead);
    expect(of(seen, "cloak")).toHaveLength(1);
    for (const e of of(seen, "cloak")) expect(eventOk(JSON.parse(JSON.stringify(e)), m.players.length)).toBe(true);
    for (const g of guests(m, foe)) {
      setAnimal(g.players[me.id], "eagle");
      const s = encodeSnap(m);
      applySnap(g, s, s, 1);
      expect(cloaked(g.players[me.id])).toBe(true);
      expect(g.players[me.id].leaping).toBe(false);
      expect(cloaked(g.players[foe.id])).toBe(false);
    }
    // Your own state, packed small.
    const own = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!.me!;
    expect(own.quietT).toBe(STEALTH.cloakAfter);
    run(m, 0.3, { ...ahead, fire: true });
    const shown = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!.me!;
    expect(shown.quietT).toBe(0);
    expect(shown.showT).toBeCloseTo(me.showT, 5);
  });
});
