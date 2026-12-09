import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { type Input, type Match, NO_INPUT, STEP, createMatch, step, tune } from "./sim";
import { UNLOCKS } from "./progress";
import { riderFacts } from "./rider";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You on the Jet Raven at home, everyone else parked far off and harmless. */
function setup(): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 7, humanAnimal: "raven", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  for (const p of m.players) {
    p.cpu = p.id !== 0;
    p.stun = 999;
    p.x = p.team === 0 ? -70 : 70;
    p.z = 0;
  }
  const me = m.players[0];
  me.stun = 0;
  me.cpu = false;
  const foe = m.players.find((p) => p.team === 1)!;
  foe.cpu = false;
  foe.stun = 0;
  return { m, me, foe };
}

/** A spot on dry land with dry land for `len` meters north of it. */
function runway(len: number): [number, number] {
  for (let x = -40; x <= 40; x += 2) {
    for (let z = -60; z <= 60 - len; z += 2) {
      let dry = true;
      for (let d = 0; d <= len && dry; d += 2) if (isWater(x, z + d)) dry = false;
      if (dry) return [x, z];
    }
  }
  throw new Error("no runway");
}

function put(p: P, x: number, z: number, alt = tune.flyHeight): void {
  p.x = x;
  p.z = z;
  p.alt = alt;
  p.y = surfaceHeight(x, z) + (flies(p.def) ? alt : 0);
  p.vy = 0;
  p.heading = 0;
  p.speed = 0;
  p.shieldT = 0;
}

const hold = (extra: Partial<Input>): Input => ({ ...NO_INPUT, ...extra });

describe("the Jet Raven", () => {
  it("is a flyer with a minigun and a jet missile, unlocked late on the track", () => {
    const def = ANIMALS.raven;
    expect(flies(def)).toBe(true);
    expect(def.weapon).toBe("minigun");
    expect(def.special).toBe("jetmissile");
    expect(UNLOCKS.some((u) => u.animals?.includes("raven"))).toBe(true);
    expect(riderFacts(def).special).toMatch(/lock/i);
    // The missile's blast is a little wider than a bomb's.
    expect(tune.jetMissileRadius).toBeGreaterThan(tune.bombRadius);
    expect(tune.jetMissileRadius).toBeLessThan(tune.bombRadius * 1.5);
  });

  it("the minigun pours out rounds much faster than the Eagle's confetti gun", () => {
    const { m, me } = setup();
    const [x, z] = runway(10);
    put(me, x, z);
    let rounds = 0;
    for (let i = 0; i < 1 / STEP; i++) {
      step(m, hold({ fire: true }));
      rounds += m.events.filter((e) => e.kind === "minigun" && e.player === me.id).length;
    }
    expect(rounds).toBeGreaterThanOrEqual(tune.minigunRate - 1);
    expect(tune.minigunRate).toBeGreaterThanOrEqual(tune.confettiRate * 2);
  });

  it("rounds fly straight once fired, so a stream fired through a turn trails off in a curve", () => {
    const { m, me } = setup();
    const [x, z] = runway(20);
    put(me, x + 10, z, 6);
    me.speed = me.def.airSpeed;
    // Fire while turning hard to the right.
    for (let i = 0; i < 0.5 / STEP; i++) step(m, hold({ fire: true, dirX: 1, dirZ: 0 }));
    const shots = m.fires.filter((f) => f.style === "tracer" && f.owner === me.id);
    expect(shots.length).toBeGreaterThan(4);
    // Each round keeps the line it left on...
    const v0 = shots.map((f) => [f.vx, f.vz]);
    step(m, hold({ fire: false, dirX: 1, dirZ: 0 }));
    for (const f of shots) {
      const k = v0[shots.indexOf(f)];
      if (m.fires.includes(f)) expect(Math.hypot(f.vx - k[0], f.vz - k[1])).toBeLessThan(1e-9);
    }
    // ...and the stream's rounds head off in different directions: it's a curve, not a line.
    const dirs = shots.map((f) => Math.atan2(f.vx, f.vz));
    expect(Math.max(...dirs) - Math.min(...dirs)).toBeGreaterThan(0.4);
  });

  it("the minigun stings an enemy ahead until it pops", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(20);
    put(me, x, z);
    put(foe, x, z + 12);
    let hp = foe.hp;
    for (let i = 0; i < 2 / STEP; i++) {
      put(foe, x, z + 12);
      me.z = z;
      step(m, hold({ fire: true }));
      hp = Math.min(hp, foe.hp);
    }
    expect(hp).toBeLessThan(foe.maxHp);
  });

  it("a tap fires the missile straight on: down into the ground while diving, where it bursts", () => {
    const { m, me } = setup();
    const [x, z] = runway(30);
    put(me, x, z, 10);
    step(m, hold({ jump: true, climb: -1 }));
    step(m, hold({ climb: -1 }));
    const missile = m.fires.find((f) => f.style === "jetmissile" && f.owner === me.id)!;
    expect(missile).toBeDefined();
    expect(missile.homing).toBe(-2);
    expect(missile.vy).toBeLessThan(-5);
    expect(me.bombCd).toBeGreaterThan(tune.jetMissileReload - 0.1);
    let boom: { x: number; y: number; z: number } | undefined;
    for (let i = 0; i < 2 / STEP && !boom; i++) {
      step(m, NO_INPUT);
      const e = m.events.find((e) => e.kind === "boom" && e.player === me.id);
      if (e && e.kind === "boom") boom = e;
    }
    expect(boom).toBeDefined();
    expect(Math.abs(boom!.y - surfaceHeight(boom!.x, boom!.z))).toBeLessThan(0.5);
  });

  it("held, it locks on to the enemy ahead, says so, and a missile let go then homes in on them", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(40);
    put(me, x, z, 4);
    put(foe, x + 6, z + 30);
    let lockedAt = -1;
    for (let i = 0; i < 1.5 / STEP; i++) {
      // Hold the jet still in the air so the test is about the lock, not the flying.
      put(me, x, z, 4);
      step(m, hold({ jump: true }));
      if (lockedAt < 0 && m.events.some((e) => e.kind === "lockOn" && e.player === me.id && e.target === foe.id)) lockedAt = m.time;
    }
    expect(me.lockTarget).toBe(foe.id);
    expect(lockedAt).toBeGreaterThan(0);
    expect(me.lockT).toBeGreaterThanOrEqual(tune.jetLockTime);
    step(m, NO_INPUT);
    const missile = m.fires.find((f) => f.style === "jetmissile" && f.owner === me.id)!;
    expect(missile.homing).toBe(foe.id);
    // The target runs sideways; the missile still finds it.
    let hit = false;
    for (let i = 0; i < 3 / STEP && !hit; i++) {
      step(m, NO_INPUT, (p) => (p === foe ? hold({ dirX: 1, dirZ: 0 }) : NO_INPUT));
      hit = m.events.some((e) => (e.kind === "hit" || e.kind === "ko") && e.player === foe.id);
    }
    expect(hit).toBe(true);
  });

  it("you're warned while a Jet Raven locks on to you", () => {
    const { m, me } = setup();
    const raven = m.players.find((p) => p.team === 1 && p.def.id === "raven")!;
    raven.stun = 0;
    const [x, z] = runway(30);
    m.localPlayerId = 0;
    put(me, x, z + 25);
    put(raven, x, z, 4);
    for (let i = 0; i < 0.4 / STEP; i++) {
      put(raven, x, z, 4);
      step(m, NO_INPUT, (p) => (p === raven ? hold({ jump: true }) : NO_INPUT));
    }
    expect(raven.lockTarget).toBe(me.id);
    expect(m.missileLock).toBe(true);
  });

  it("CPU Jet Ravens fire their minigun and their missiles in a match", () => {
    const m = createMatch({ seed: 3, humanAnimal: "raven", perTeam: 6, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
    for (const p of m.players) p.cpu = true;
    const ravens = new Set(m.players.filter((p) => p.def.id === "raven").map((p) => p.id));
    expect(ravens.size).toBeGreaterThanOrEqual(2);
    let rounds = 0;
    let missiles = 0;
    let locked = 0;
    for (let i = 0; i < 90 / STEP; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) {
        if (e.kind === "minigun" && ravens.has(e.player)) rounds++;
        if (e.kind === "jetMissile" && ravens.has(e.player)) {
          missiles++;
          if (e.target >= 0) locked++;
        }
      }
    }
    expect(rounds).toBeGreaterThan(50);
    expect(missiles).toBeGreaterThan(0);
    expect(locked).toBeGreaterThan(0);
  });
});
