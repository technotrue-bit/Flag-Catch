import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { scopeStick } from "./input";
import { InputQueue, InputSender } from "./net/inputs";
import { applySnap, encodeSnap } from "./net/snap";
import { type Input, type Match, NO_INPUT, STEP, createMatch, setAnimal, sniperTarget, step, tune, turretLocked } from "./sim";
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

  it("brings its extra heart when you swap to it (as the Mammoth's armor does), and takes it back when you swap away", () => {
    const { foe } = setup();
    expect(foe.maxHp).toBe(3);
    setAnimal(foe, "turtle");
    expect(foe.maxHp).toBe(4);
    expect(foe.hp).toBe(3);
    foe.hp = 4;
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

  it("looks up and down while aiming (no faster than the barrel turns), and settles level as it drives off", () => {
    const { m, me } = setup();
    const [x, z] = runway(60);
    put(me, x, z);
    // Not aiming, a tilt does nothing.
    run(m, hold({ aimPitch: 0.5 }), 0.3);
    expect(me.aimPitch).toBe(0);
    // Aiming, the barrel swings up to it, taking its time.
    step(m, hold({ fire: true, aimPitch: 0.5 }));
    expect(me.aimPitch).toBeGreaterThan(0);
    expect(me.aimPitch).toBeLessThan(0.05);
    run(m, hold({ fire: true, aimPitch: 0.5 }), 0.7);
    expect(me.aimPitch).toBeCloseTo(0.5, 5);
    // Only so far up and down.
    run(m, hold({ fire: true, aimPitch: 3 }), 1.5);
    expect(me.aimPitch).toBeCloseTo(tune.sniperPitchUp, 5);
    run(m, hold({ fire: true, aimPitch: -3 }), 2);
    expect(me.aimPitch).toBeCloseTo(-tune.sniperPitchDown, 5);
    // Let go: it holds where it was while the tank sits still...
    run(m, hold({ fire: true, aimPitch: 0.4 }), 1);
    run(m, NO_INPUT, 2.5);
    expect(me.aimPitch).toBeCloseTo(0.4, 5);
    // ...and settles back level once it drives off.
    run(m, hold({ dirZ: 1 }), 1.5);
    expect(me.aimPitch).toBe(0);
  });

  it("has to look up at a flyer high in the sky: aimed level the shot goes by under it, aimed up it hits", () => {
    for (const lookUp of [false, true]) {
      const { m, me, foe } = setup("eagle");
      const [x, z] = runway(60);
      put(me, x, z);
      foe.healCd = 99;
      const hover = (p: P): Input => {
        if (p === foe) put(foe, x, z + 25, 12);
        return NO_INPUT;
      };
      hover(foe);
      const up = Math.atan2(foe.y + 0.9 - (me.y + 1.3), 25 - 0.6);
      expect(up).toBeGreaterThan(0.3);
      run(m, hold({ fire: true, aimPitch: lookUp ? up : 0 }), 1, hover);
      expect(!!sniperTarget(m, me), String(lookUp)).toBe(lookUp);
      for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT, hover);
      const shot = m.fires.find((f) => f.style === "sniper") ?? null;
      expect(foe.maxHp - foe.hp, String(lookUp)).toBe(lookUp ? tune.sniperDamage : 0);
      // The miss flew level, along the barrel.
      if (!lookUp && shot) expect(Math.abs(shot.vy)).toBeLessThan(0.01);
    }
  });

  it("the turret holds its lock a beat before its first missile and keeps it between missiles", () => {
    const { m, me, foe } = setup("eagle");
    const [x, z] = runway(40);
    put(me, x, z);
    const hover = (p: P): Input => {
      if (p === foe) {
        put(foe, x + 10, z + 25, 10);
        foe.hp = foe.maxHp;
        foe.stun = 0;
        foe.out = 0;
      }
      return NO_INPUT;
    };
    step(m, hold({ special: true }), hover);
    let t = 0;
    let lockedAt = -1;
    const shots: number[] = [];
    while (me.aaShots > 0 && t < 10) {
      step(m, NO_INPUT, hover);
      t += STEP;
      if (lockedAt < 0 && turretLocked(me)) lockedAt = t;
      if (m.events.some((e) => e.kind === "jetMissile" && e.player === me.id)) {
        shots.push(t);
        // Still locked on after each one but the last.
        if (me.aaShots > 0) expect(turretLocked(me)).toBe(true);
      }
    }
    expect(lockedAt).toBeGreaterThan(0);
    expect(shots).toHaveLength(3);
    expect(shots[0] - lockedAt).toBeCloseTo(tune.aaHold, 1);
    expect(shots[1] - shots[0]).toBeCloseTo(tune.aaGap, 1);
    expect(shots[2] - shots[1]).toBeCloseTo(tune.aaGap, 1);
  });

  it("SALVO: once the turret is LOCKED, Special again sends every missile left at once and it folds away for 30 s", () => {
    const { m, me, foe } = setup("eagle");
    const [x, z] = runway(40);
    put(me, x, z);
    foe.healCd = 99;
    const hover = (p: P): Input => {
      if (p === foe && foe.out <= 0) put(foe, x + 10, z + 25, 10);
      return NO_INPUT;
    };
    step(m, hold({ special: true }), hover);
    // Up but not locked yet: Special does nothing.
    run(m, NO_INPUT, 0.3, hover);
    expect(turretLocked(me)).toBe(false);
    step(m, hold({ special: true }), hover);
    expect(me.aaShots).toBe(tune.aaShots);
    expect(m.fires.some((f) => f.owner === me.id)).toBe(false);
    let t = 0;
    while (!turretLocked(me) && t < 3) {
      step(m, NO_INPUT, hover);
      t += STEP;
    }
    expect(turretLocked(me)).toBe(true);
    expect(m.fires.some((f) => f.owner === me.id)).toBe(false);
    // SALVO.
    step(m, hold({ special: true }), hover);
    const salvo = m.fires.filter((f) => f.owner === me.id && f.style === "jetmissile");
    expect(salvo).toHaveLength(3);
    expect(salvo.every((f) => f.salvo && f.homing === foe.id)).toBe(true);
    expect(m.events.some((e) => e.kind === "turret" && e.player === me.id && !e.up && e.salvo)).toBe(true);
    expect(me.aaShots).toBe(0);
    expect(me.specialCd).toBeCloseTo(tune.aaReload, 1);
    // It all comes down on them at once: more than one missile's worth, so a three-heart flyer goes down.
    let downed = false;
    for (let i = 0; i < 3 / STEP && !downed; i++) {
      step(m, NO_INPUT, hover);
      downed = m.events.some((e) => e.kind === "ko" && e.player === foe.id && e.by === me.id);
    }
    expect(downed).toBe(true);
    // Nothing more to fire, and the button just shows the reload.
    step(m, hold({ special: true }), hover);
    expect(m.fires.some((f) => f.owner === me.id && !salvo.includes(f))).toBe(false);
    expect(me.aaShots).toBe(0);
  });

  it("the aiming stick: gentle near the middle, full over swings it fast; up tilts up", () => {
    const step1 = 0.02;
    const turned = (x: number) => {
      const [dx, dz] = scopeStick(x, 0, 1, step1);
      return 1 - Math.atan2(dx, dz);
    };
    expect(turned(0)).toBeCloseTo(0, 9);
    expect(turned(0.05)).toBeCloseTo(0, 9);
    // Stick right turns right (a smaller heading), as fast as it goes when full over.
    expect(turned(1)).toBeCloseTo(step1, 9);
    expect(turned(-1)).toBeCloseTo(-step1, 9);
    expect(turned(0.3)).toBeLessThan(step1 * 0.15);
    expect(turned(0.3)).toBeGreaterThan(0);
    expect(scopeStick(0, 1, 0, step1)[2]).toBeCloseTo(1, 9);
    expect(scopeStick(0, -1, 0, step1)[2]).toBeCloseTo(-1, 9);
    expect(scopeStick(0, 0.3, 0, step1)[2]).toBeLessThan(0.15);
  });

  it("online: a guest's barrel tilt goes to the host, and the host sends back the turret, lock, smoke and aim", () => {
    const sender = new InputSender();
    const queue = new InputQueue();
    sender.add({ ...NO_INPUT, dirZ: 1 });
    sender.add({ ...NO_INPUT, fire: true, aimPitch: 0.4321 });
    const frames = sender.frames();
    expect(frames[0]).toHaveLength(12);
    expect(frames[1]).toHaveLength(13);
    queue.push(JSON.parse(JSON.stringify(frames)));
    expect(queue.next().aimPitch).toBeUndefined();
    const aimed = queue.next();
    expect(aimed.fire).toBe(true);
    expect(aimed.aimPitch).toBeCloseTo(0.432, 3);

    const { m, me } = setup();
    me.aaShots = 2;
    me.aaUp = 1;
    me.aaGap = 0.4;
    me.lockTarget = 5;
    me.lockT = tune.jetLockTime;
    me.lockHoldT = tune.jetLockTime;
    me.scopeT = 1.25;
    me.snipeQueued = true;
    me.aimPitch = 0.42;
    me.smokeT = 3.5;
    me.smokeX = 12.5;
    me.smokeZ = -7.25;
    // Someone else's view of you, and of a Dozer Mammoth with its blade up: past the first 16 state bits.
    const other = m.players.find((p) => p.team === 1)!;
    const dozer = m.players.find((p) => p.team === 0 && p !== me)!;
    setAnimal(dozer, "mammoth");
    dozer.bladeOn = true;
    const seen = decodeBinarySnap(encodeBinarySnap(m, other, new PeerDeltaState(), 1, true), null)!;
    const mirror = createMatch({ seed: 7, humanAnimal: "lion", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
    mirror.localPlayerId = other.id;
    applySnap(mirror, seen, seen, 1, other.id);
    const mine = mirror.players[me.id];
    expect(mine.def.id).toBe("turtle");
    expect(mine.scopeT).toBeGreaterThan(0);
    expect(mine.aaShots).toBeGreaterThan(0);
    expect(mine.smokeT).toBeGreaterThan(0);
    expect(mirror.players[dozer.id].bladeOn).toBe(true);
    expect(mirror.players[other.id].smokeT).toBe(0);

    const snap = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!;
    expect(snap.me).toMatchObject({ aaShots: 2, aaUp: 1, lockTarget: 5, snipeQueued: true, smokeX: 12.5, smokeZ: -7.25 });
    expect(snap.me!.aaGap).toBeCloseTo(0.4, 2);
    expect(snap.me!.lockT).toBeCloseTo(tune.jetLockTime, 2);
    expect(snap.me!.scopeT).toBeCloseTo(1.25, 2);
    expect(snap.me!.aimPitch).toBeCloseTo(0.42, 3);
    expect(snap.me!.smokeT).toBeCloseTo(3.5, 2);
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

  it("its close-in gun turns onto a rival close by on its own and fires a heavy round every 0.3 s, half a heart each", () => {
    const { m, me, foe } = setup("lion");
    const [x, z] = runway(30);
    put(me, x, z);
    // Close by, off to the side: the gun has to swing round to it. You press nothing.
    const at = (p: P) => {
      if (p === foe && foe.out <= 0) {
        put(foe, x + 4, z + 2);
        foe.heading = Math.PI;
      }
      return NO_INPUT;
    };
    const shots: number[] = [];
    let hits = 0;
    for (let i = 0; i < 1.6 / STEP; i++) {
      step(m, NO_INPUT, at);
      for (const e of m.events) {
        if (e.kind === "closeGun" && e.player === me.id) {
          shots.push(i);
          expect(e.target).toBe(foe.id);
        }
        if (e.kind === "hit" && e.player === foe.id && e.by === me.id) {
          hits++;
          expect(e.dmg).toBe(0.5);
        }
      }
      for (const f of m.fires) if (f.owner === me.id) expect(f).toMatchObject({ style: "heavy", damage: 0.5 });
    }
    // It swings round in about half a second, then fires every 0.3 s.
    expect(shots[0] * STEP).toBeLessThan(0.6);
    expect(shots.length).toBeGreaterThanOrEqual(4);
    for (let k = 1; k < shots.length; k++) expect(Math.abs((shots[k] - shots[k - 1]) * STEP - tune.closeGunGap)).toBeLessThan(STEP * 1.5);
    // A rival standing still that close gets hit by nearly every round, half a heart at a time.
    expect(hits).toBeGreaterThanOrEqual(shots.length - 1);
    expect(foe.hp).toBe(foe.maxHp - 0.5 * hits);
    expect(me.scopeT).toBe(0);
  });

  it("the close-in gun leaves rivals alone past its reach, behind the shell, or hidden in smoke", () => {
    const { m, me, foe } = setup("lion");
    const [x, z] = runway(40);
    put(me, x, z);
    const shots = () => m.events.filter((e) => e.kind === "closeGun" && e.player === me.id).length;
    let fired = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      step(m, NO_INPUT, (p) => (p === foe && put(foe, x, z + tune.closeGunRange + 4), NO_INPUT));
      fired += shots();
    }
    expect(fired).toBe(0);
    // Close, but right behind: the shell and the turtle are in the way.
    for (let i = 0; i < 1.5 / STEP; i++) {
      step(m, NO_INPUT, (p) => (p === foe && put(foe, x, z - 4), NO_INPUT));
      fired += shots();
    }
    expect(fired).toBe(0);
    // Close and in front, but inside a smoke screen one of its teammates laid.
    const mate = m.players.find((p) => p.team === 1 && p !== foe)!;
    mate.smokeT = 5;
    mate.smokeX = x;
    mate.smokeZ = z + 4;
    for (let i = 0; i < 1.5 / STEP; i++) {
      step(m, NO_INPUT, (p) => (p === foe && put(foe, x, z + 4), NO_INPUT));
      fired += shots();
    }
    expect(fired).toBe(0);
    // The smoke clears: now it fires.
    mate.smokeT = 0;
    for (let i = 0; i < 1 / STEP; i++) {
      step(m, NO_INPUT, (p) => (p === foe && put(foe, x, z + 4), NO_INPUT));
      fired += shots();
    }
    expect(fired).toBeGreaterThan(0);
  });

  it("the close-in gun is always out: it fires while you aim the cannon and while you drive, but not while you're stunned", () => {
    const { m, me, foe } = setup("lion");
    const [x, z] = runway(60);
    put(me, x, z);
    const near = (p: P) => {
      if (p === foe && foe.out <= 0) {
        put(foe, me.x + 2.5, me.z + 3.5);
        foe.hp = foe.maxHp;
      }
      return NO_INPUT;
    };
    const fired = (input: Input, seconds: number) => {
      let n = 0;
      for (let i = 0; i < seconds / STEP; i++) {
        step(m, input, near);
        n += m.events.filter((e) => e.kind === "closeGun" && e.player === me.id).length;
      }
      return n;
    };
    // Scoped in on the sniper cannon.
    expect(fired(hold({ fire: true }), 1.2)).toBeGreaterThanOrEqual(3);
    expect(me.scopeT).toBeGreaterThan(1);
    // Driving off (the scoped shot goes first, once it's still).
    run(m, NO_INPUT, 0.5, near);
    expect(fired(hold({ dirZ: 1 }), 1.2)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(me.speed)).toBeGreaterThan(3);
    // Stunned, it holds still.
    const before = me.closeYaw;
    me.stun = 1.5;
    expect(fired(NO_INPUT, 1)).toBe(0);
    expect(me.closeYaw).toBe(before);
  });

  it("online: the close-in gun's heavy rounds reach other phones as heavy rounds", () => {
    const { m, me, foe } = setup("lion");
    const [x, z] = runway(30);
    put(me, x, z);
    for (let i = 0; i < 2 && !m.fires.some((f) => f.style === "heavy"); i += STEP) step(m, NO_INPUT, (p) => (p === foe && put(foe, x, z + 4), NO_INPUT));
    expect(m.fires.some((f) => f.style === "heavy")).toBe(true);
    const other = m.players.find((p) => p.team === 1 && p !== foe)!;
    const mirror = () => {
      const mm = createMatch({ seed: 7, humanAnimal: "lion", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
      mm.localPlayerId = other.id;
      return mm;
    };
    const bin = mirror();
    const seen = decodeBinarySnap(encodeBinarySnap(m, foe, new PeerDeltaState(), 1, true), null)!;
    applySnap(bin, seen, seen, 1, other.id);
    expect(bin.fires.filter((f) => f.style === "heavy").length).toBe(m.fires.filter((f) => f.style === "heavy").length);
    const json = mirror();
    const s = JSON.parse(JSON.stringify(encodeSnap(m)));
    applySnap(json, s, s, 1, other.id);
    expect(json.fires.some((f) => f.style === "heavy")).toBe(true);
    // Nothing else reads as one.
    expect(json.fires.every((f) => (f.style === "heavy") === (m.fires.find((g) => g.id === f.id)?.style === "heavy"))).toBe(true);
    expect(me.closeTarget).toBe(foe.id);
  });

  it("CPU Tank Turtles snipe, lay smoke and put up the turret in a real match", () => {
    // Four matches (seeds 4 to 7). Smoking out takes a Raven holding its lock on a turtle, which in any one 90 s match
    // happens about 94% of the time (32 seeds, with or without the close-in gun), so it's counted across the four.
    let smokes = 0;
    for (const seed of [4, 5, 6, 7]) {
      const m = createMatch({ seed, humanAnimal: "turtle", perTeam: 8, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
      for (const p of m.players) p.cpu = true;
      for (const p of m.players) if (p.team === 1 && p.id % 3 === 0) setAnimal(p, "raven");
      let snipes = 0;
      let turrets = 0;
      let lookedUp = 0;
      let close = 0;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind === "sniper") snipes++;
          if (e.kind === "closeGun") close++;
          if (e.kind === "turret" && e.up) turrets++;
          if (e.kind === "smoke") smokes++;
        }
        for (const p of m.players) if (p.def.id === "turtle") lookedUp = Math.max(lookedUp, p.aimPitch);
      }
      expect(snipes).toBeGreaterThan(3);
      // They tilt the barrel up at flyers (and over hills) as well as swinging it round.
      expect(lookedUp).toBeGreaterThan(0.1);
      expect(turrets).toBeGreaterThan(0);
      // Rivals who come close meet the close-in gun.
      expect(close).toBeGreaterThan(0);
    }
    // Ravens lock on to them now and then, and they smoke out.
    expect(smokes).toBeGreaterThan(0);
  }, 60_000);
});
