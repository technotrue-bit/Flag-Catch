import { describe, expect, it } from "vitest";
import { ANIMALS, canBoost, flies, isHeli } from "./animals";
import { NO_INPUT, STEP, createMatch, evading, step, tune } from "./sim";
import { eventOk } from "./net/room";
import { encodeSnap } from "./net/snap";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { UNLOCKS, fresh, unlocked } from "./progress";

describe("Apache Parrot attack helicopter", () => {
  it("is unlocked at 0 points, is a nimble helicopter, and does not use plane boost", () => {
    const def = ANIMALS.parrot;
    expect(def).toBeDefined();
    expect(flies(def)).toBe(true);
    expect(isHeli(def)).toBe(true);
    expect(canBoost(def)).toBe(false);
    expect(def.airSpeed).toBeGreaterThan(ANIMALS.axolotl.airSpeed);
    expect(def.turnRate).toBeGreaterThan(ANIMALS.axolotl.turnRate);
    expect(UNLOCKS.some((u) => u.animals?.includes("parrot"))).toBe(true);
    expect(unlocked(fresh()).has("parrot")).toBe(true);
  });

  it("maneuvers faster and tighter than the Heli Axolotl while hovering cleanly", () => {
    const mParrot = createMatch({ seed: 11, humanAnimal: "parrot", perTeam: 2, duration: 120, flagsPerTeam: 2 });
    const mAxo = createMatch({ seed: 11, humanAnimal: "axolotl", perTeam: 2, duration: 120, flagsPerTeam: 2 });
    const parrot = mParrot.players[0];
    const axo = mAxo.players[0];
    parrot.x = axo.x = 0;
    parrot.z = axo.z = 0;
    parrot.heading = axo.heading = 0;
    parrot.onSurface = axo.onSurface = false;
    parrot.alt = axo.alt = 4;

    // Accelerate forward for 1.0s then command a sharp 90-degree turn.
    for (let i = 0; i < 60; i++) {
      step(mParrot, { ...NO_INPUT, dirZ: 1 });
      step(mAxo, { ...NO_INPUT, dirZ: 1 });
    }
    expect(parrot.speed).toBeGreaterThan(axo.speed);

    // Command a 90-degree turn and verify Apache turns & redirects velocity faster.
    for (let i = 0; i < 15; i++) {
      step(mParrot, { ...NO_INPUT, dirX: 1 });
      step(mAxo, { ...NO_INPUT, dirX: 1 });
    }
    expect(parrot.heading).toBeGreaterThan(axo.heading);
    expect(parrot.sx).toBeGreaterThan(axo.sx);

    // Release stick: helicopter settles back down to a hover.
    for (let i = 0; i < 90; i++) step(mParrot, NO_INPUT);
    expect(Math.abs(parrot.speed)).toBeLessThan(0.2);
  });

  it("fires dual side machine guns from both left and right wings that damage enemies", () => {
    const m = createMatch({ seed: 21, humanAnimal: "parrot", perTeam: 2, duration: 120, flagsPerTeam: 2 });
    const me = m.players[0];
    const foe = m.players.find((p) => p.team !== me.team)!;
    me.x = 0;
    me.z = 0;
    me.y = 4;
    me.alt = 4;
    me.heading = 0;
    me.onSurface = false;
    foe.x = 0;
    foe.z = 12;
    foe.y = m.field.surfaceAt(0, 12);
    foe.shieldT = 0;
    foe.hp = foe.maxHp;

    const startHp = foe.hp;
    let sawDualEvent = false;
    let sawLeft = false;
    let sawRight = false;
    for (let i = 0; i < 65; i++) {
      foe.x = 0;
      foe.z = 12;
      foe.y = m.field.surfaceAt(0, 12);
      foe.sx = 0;
      foe.sz = 0;
      step(m, { ...NO_INPUT, fire: true });
      for (const e of m.events) {
        if (e.kind === "dualMg" && e.player === me.id) {
          sawDualEvent = true;
          expect(eventOk(e, m.players.length)).toBe(true);
        }
      }
      for (const f of m.fires) {
        if (f.owner === me.id && f.style === "tracer") {
          if (f.x < -0.5) sawLeft = true;
          if (f.x > 0.5) sawRight = true;
        }
      }
    }
    expect(sawDualEvent).toBe(true);
    expect(sawLeft).toBe(true);
    expect(sawRight).toBe(true);
    expect(foe.hp).toBeLessThan(startHp);
  });

  it("fires 2 air-to-ground missiles with splash smaller than bombs, then recharges for 5 seconds", () => {
    expect(tune.groundMissileShots).toBe(2);
    expect(tune.groundMissileCooldown).toBe(5);
    expect(tune.groundMissileRadius).toBeLessThan(tune.bombRadius);
    expect(tune.groundMissileRadius).toBeGreaterThan(tune.bombRadius * 0.65);

    const m = createMatch({ seed: 31, humanAnimal: "parrot", perTeam: 2, duration: 120, flagsPerTeam: 2 });
    const me = m.players[0];
    const foe = m.players.find((p) => p.team !== me.team)!;
    expect(me.rocketShots).toBe(2);
    me.x = 0;
    me.z = 0;
    me.alt = 6;
    me.y = m.field.surfaceAt(0, 0) + me.alt;
    me.heading = 0;
    me.onSurface = false;
    foe.x = 1.5;
    foe.z = 14;
    foe.y = m.field.surfaceAt(1.5, 14);
    foe.alt = 0;
    foe.onSurface = true;
    foe.sx = 0;
    foe.sz = 0;
    foe.speed = 0;
    foe.shieldT = 0;
    foe.hp = foe.maxHp;

    // Shot 1: launches first rocket, leaves 1 shot remaining with only the brief inter-shot gap.
    step(m, { ...NO_INPUT, jump: true });
    const launch1 = m.events.find((e) => e.kind === "groundMissile" && e.player === me.id);
    expect(launch1).toBeDefined();
    expect(eventOk(launch1, m.players.length)).toBe(true);
    expect(me.rocketShots).toBe(1);
    expect(me.bombCd).toBeLessThan(1);
    const rocket = m.fires.find((f) => f.owner === me.id && f.style === "groundmissile");
    expect(rocket).toBeDefined();
    expect(rocket!.vy).toBeLessThan(0);

    // Binary snapshot roundtrip preserves groundmissile style and rocketShots count.
    const delta = new PeerDeltaState();
    const snap = decodeBinarySnap(encodeBinarySnap(m, me, delta, 0, true), null);
    expect(snap).not.toBeNull();
    expect(snap?.me?.rocketShots).toBe(1);
    expect(encodeSnap(m).X.length).toBeGreaterThan(0);

    // Let first rocket fly past the inter-shot gap and deal splash damage to the nearby enemy.
    let boomed = false;
    for (let i = 0; i < 45; i++) {
      foe.x = 1.5;
      foe.z = 14;
      foe.y = m.field.surfaceAt(1.5, 14);
      step(m, NO_INPUT);
      if (m.events.some((e) => e.kind === "boom" && e.player === me.id && e.small)) boomed = true;
    }
    expect(boomed).toBe(true);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(me.rocketShots).toBe(1);
    expect(me.bombCd).toBeLessThanOrEqual(0);

    // Shot 2: fires second rocket, empties the 2-shot rack, and begins the 5-second recharge.
    step(m, { ...NO_INPUT, jump: true });
    expect(m.events.some((e) => e.kind === "groundMissile" && e.player === me.id)).toBe(true);
    expect(me.rocketShots).toBe(0);
    expect(me.bombCd).toBeGreaterThan(4.9);
    expect(me.bombCd).toBeLessThanOrEqual(5);

    // Pressing jump again during the 5s recharge does not fire a 3rd shot.
    step(m, NO_INPUT);
    step(m, { ...NO_INPUT, jump: true });
    expect(m.events.some((e) => e.kind === "groundMissile" && e.player === me.id)).toBe(false);

    // After 5 seconds, both shots recharge and bombReady fires.
    let ready = false;
    for (let i = 0; i < Math.ceil(5.1 / STEP); i++) {
      step(m, NO_INPUT);
      if (m.events.some((e) => e.kind === "bombReady" && e.player === me.id)) ready = true;
    }
    expect(ready).toBe(true);
    expect(me.rocketShots).toBe(2);
    expect(me.bombCd).toBeLessThanOrEqual(0);
  });

  it("deploys flares & chaff automatically on missile lock/chase and blocks locks while active", () => {
    const m = createMatch({ seed: 41, humanAnimal: "parrot", perTeam: 2, duration: 120, flagsPerTeam: 2 });
    const me = m.players[0];
    const foe = m.players.find((p) => p.team !== me.team)!;
    me.x = 0;
    me.z = 0;
    me.y = 6;
    me.alt = 6;
    me.onSurface = false;
    foe.x = 0;
    foe.z = 22;
    foe.y = 6;
    foe.heading = Math.PI;
    foe.lockTarget = me.id;
    foe.lockT = 0.4;

    // Also spawn a hostile homing missile chasing the Parrot.
    m.fires.push({
      id: m.nextFireId++,
      owner: foe.id,
      team: foe.team,
      x: 0,
      y: 6,
      z: 18,
      vx: 0,
      vy: 0,
      vz: -24,
      skidding: false,
      life: 3,
      bomb: false,
      homing: me.id,
      style: "jetmissile",
    });

    step(m, NO_INPUT);
    const flareEv = m.events.find((e) => e.kind === "flares" && e.player === me.id);
    expect(flareEv).toBeDefined();
    expect(eventOk(flareEv, m.players.length)).toBe(true);
    expect(me.flareT).toBeGreaterThan(tune.flareTime - STEP * 2);
    expect(evading(me)).toBe(true);
    // Incoming missile was decoyed off-target and enemy lock was broken!
    expect(m.fires.every((f) => f.homing !== me.id)).toBe(true);
    expect(foe.lockTarget).toBe(-1);
    expect(foe.lockT).toBe(0);
    expect(me.specialCd).toBeGreaterThan(0);

    // Binary snapshot roundtrip preserves flareT in viewer's `me` record.
    const delta = new PeerDeltaState();
    const bin = encodeBinarySnap(m, me, delta, 0, true);
    const decoded = decodeBinarySnap(bin, null);
    expect(Number(decoded?.me?.flareT)).toBeGreaterThan(0);
  });
});
