import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { type Input, type Match, NO_INPUT, STEP, createMatch, setAnimal, step, tune } from "./sim";
import { UNLOCKS } from "./progress";
import { riderFacts } from "./rider";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You on the Tank Turtle at home, everyone else parked far off and harmless but for one rival. */
function setup(foeAnimal = "lion"): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 7, humanAnimal: "turtle", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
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
  setAnimal(foe, foeAnimal);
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
const run = (m: Match, input: Input, seconds: number, others?: (p: P) => Input) => {
  for (let i = 0; i < seconds / STEP; i++) step(m, input, others);
};

describe("the Tank Turtle", () => {
  it("is a land tank with 4 hearts, slower than every other land rider, unlocked late on the track", () => {
    const def = ANIMALS.turtle;
    expect(def.cls).toBe("land");
    expect(def.weapon).toBe("sniper");
    expect(def.ability).toBe("aaturret");
    for (const a of Object.values(ANIMALS)) if (a.cls === "land" && a !== def) expect(def.landSpeed, a.id).toBeLessThan(a.landSpeed);
    expect(UNLOCKS.some((u) => u.animals?.includes("turtle"))).toBe(true);
    expect(riderFacts(def).attack).toMatch(/sniper/i);
    const { me } = setup();
    expect(me.maxHp).toBe(4);
    expect(me.hp).toBe(4);
  });

  it("brings its extra heart when you swap to it, and takes it back when you swap away", () => {
    const { foe } = setup();
    expect(foe.maxHp).toBe(3);
    setAnimal(foe, "turtle");
    expect(foe.maxHp).toBe(4);
    expect(foe.hp).toBe(4);
    setAnimal(foe, "wolf");
    expect(foe.maxHp).toBe(3);
    expect(foe.hp).toBe(3);
  });

  it("stops still while FIRE is held, fires as you let go, then takes 2 seconds to reload", () => {
    const { m, me } = setup();
    const [x, z] = runway(60);
    put(me, x, z);
    run(m, hold({ dirZ: 1 }), 1.5);
    expect(me.speed).toBeGreaterThan(8);
    // Holding FIRE (still pushing the stick) brakes it to a stop and fires nothing.
    run(m, hold({ dirZ: 1, fire: true }), 1);
    expect(Math.abs(me.speed)).toBeLessThan(tune.sniperStill);
    expect(m.fires.some((f) => f.style === "sniper")).toBe(false);
    expect(me.scopeT).toBeGreaterThan(0.9);
    // Let go: one round, and the reload starts.
    step(m, hold({ dirZ: 1 }));
    const shots = m.fires.filter((f) => f.style === "sniper");
    expect(shots).toHaveLength(1);
    expect(Math.hypot(shots[0].vx, shots[0].vy, shots[0].vz)).toBeCloseTo(tune.sniperSpeed, 0);
    expect(me.throwCd).toBeCloseTo(tune.sniperReload, 1);
    expect(tune.sniperReload).toBe(2);
    // Another try a second later does nothing; after the reload it fires again.
    run(m, hold({ fire: true }), 0.5);
    run(m, NO_INPUT, 0.5);
    const fired = () => m.fires.filter((f) => f.style === "sniper" && f.id !== shots[0].id).length;
    expect(fired()).toBe(0);
    run(m, NO_INPUT, 1.1);
    run(m, hold({ fire: true }), 0.3);
    step(m, NO_INPUT);
    expect(fired()).toBe(1);
  });

  it("a tap while rolling brakes first, then fires once it's still", () => {
    const { m, me } = setup();
    const [x, z] = runway(60);
    put(me, x, z);
    run(m, hold({ dirZ: 1 }), 1.5);
    step(m, hold({ dirZ: 1, fire: true }));
    step(m, hold({ dirZ: 1 }));
    expect(m.fires.some((f) => f.style === "sniper")).toBe(false);
    expect(me.snipeQueued).toBe(true);
    let t = 0;
    while (!m.fires.some((f) => f.style === "sniper") && t < 2) {
      step(m, hold({ dirZ: 1 }));
      t += STEP;
    }
    expect(t).toBeLessThan(1.5);
    expect(Math.abs(me.speed)).toBeLessThan(1.5);
  });

  it("snipes a rival far down the barrel for 1.5 hearts, and a flyer too", () => {
    for (const animal of ["lion", "eagle"]) {
      const { m, me, foe } = setup(animal);
      const [x, z] = runway(60);
      put(me, x, z);
      put(foe, x + 1.5, z + 50);
      foe.healCd = 99;
      run(m, hold({ fire: true }), 0.8, () => NO_INPUT);
      for (let i = 0; i < 1.5 / STEP && foe.hp === foe.maxHp; i++) step(m, NO_INPUT, () => NO_INPUT);
      expect(foe.maxHp - foe.hp, animal).toBe(tune.sniperDamage);
    }
  });

  it("smoke breaks a Jet Raven's lock and shakes off its missile", () => {
    const { m, me, foe } = setup("raven");
    const [x, z] = runway(40);
    put(me, x, z + 30);
    put(foe, x, z);
    // The Raven holds its missile button on you till it's LOCKED.
    const raven = (p: P): Input => (p === foe ? hold({ jump: true }) : NO_INPUT);
    run(m, NO_INPUT, tune.jetLockTime + 0.3, (p) => {
      if (p === foe) put(foe, x, z);
      return raven(p);
    });
    expect(foe.lockTarget).toBe(me.id);
    expect(foe.lockT).toBeGreaterThanOrEqual(tune.jetLockTime);
    // Smoke: the lock is gone at once and can't be taken again while you're in it.
    step(m, hold({ bomb: true }), (p) => {
      if (p === foe) put(foe, x, z);
      return raven(p);
    });
    expect(me.smokeT).toBeGreaterThan(0);
    run(m, NO_INPUT, 1, (p) => {
      if (p === foe) put(foe, x, z);
      return raven(p);
    });
    expect(foe.lockT).toBeLessThan(tune.jetLockTime);
    expect(foe.lockTarget).not.toBe(me.id);
    expect(me.bombCd).toBeGreaterThan(tune.smokeReload - 2);

    // A missile already chasing you loses you in the smoke.
    const second = setup("raven");
    put(second.me, x, z + 30);
    put(second.foe, x, z);
    run(second.m, NO_INPUT, tune.jetLockTime + 0.2, (p) => {
      if (p === second.foe) put(second.foe, x, z);
      return p === second.foe ? hold({ jump: true }) : NO_INPUT;
    });
    step(second.m, NO_INPUT, () => NO_INPUT);
    const missile = second.m.fires.find((f) => f.style === "jetmissile")!;
    expect(missile.homing).toBe(second.me.id);
    step(second.m, hold({ bomb: true }), () => NO_INPUT);
    step(second.m, NO_INPUT, () => NO_INPUT);
    expect(missile.homing).toBe(-2);
  });

  it("raises its anti-air turret, which locks on to flyers and fires 3 missiles, then folds away for 30 seconds", () => {
    const { m, me, foe } = setup("eagle");
    const [x, z] = runway(40);
    put(me, x, z);
    const hover = (p: P): Input => {
      if (p === foe) put(foe, x + 10, z + 25, 10);
      return NO_INPUT;
    };
    step(m, hold({ special: true }), hover);
    expect(me.aaShots).toBe(tune.aaShots);
    const missiles = new Set<number>();
    let t = 0;
    while (me.aaShots > 0 && t < 10) {
      foe.hp = foe.maxHp;
      foe.stun = 0;
      foe.out = 0;
      step(m, NO_INPUT, hover);
      for (const f of m.fires) if (f.owner === me.id && f.style === "jetmissile") missiles.add(f.id);
      t += STEP;
    }
    expect(missiles.size).toBe(3);
    expect(me.aaShots).toBe(0);
    expect(me.specialCd).toBeCloseTo(tune.aaReload, 0);
    expect(tune.aaReload).toBe(30);
    // Each missile went after the flyer it had locked on to.
    expect([...missiles].length).toBe(3);
  });

  it("the turret leaves rivals on the ground alone", () => {
    const { m, me, foe } = setup("lion");
    const [x, z] = runway(40);
    put(me, x, z);
    put(foe, x, z + 20);
    step(m, hold({ special: true }), () => NO_INPUT);
    run(m, NO_INPUT, 4, () => NO_INPUT);
    expect(m.fires.some((f) => f.owner === me.id && f.style === "jetmissile")).toBe(false);
    expect(me.aaShots).toBe(tune.aaShots);
  });

  it("CPU Tank Turtles snipe, lay smoke and put up the turret in a real match", () => {
    const m = createMatch({ seed: 4, humanAnimal: "turtle", perTeam: 8, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
    for (const p of m.players) p.cpu = true;
    for (const p of m.players) if (p.team === 1 && p.id % 3 === 0) setAnimal(p, "raven");
    let snipes = 0;
    let turrets = 0;
    let smokes = 0;
    for (let i = 0; i < 90 / STEP; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) {
        if (e.kind === "sniper") snipes++;
        if (e.kind === "turret" && e.up) turrets++;
        if (e.kind === "smoke") smokes++;
      }
    }
    expect(snipes).toBeGreaterThan(3);
    expect(turrets).toBeGreaterThan(0);
    // Ravens lock on to them now and then, and they smoke out.
    expect(smokes).toBeGreaterThan(0);
  });
});
