import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { eventOk } from "./net/room";
import { applySnap, encodeSnap } from "./net/snap";
import { NO_INPUT, STEP, createMatch, damageStrykerAt, hitStryker, spawnStryker, step, tune } from "./sim";

function makeConquest(seed = 42, perTeam = 6) {
  return createMatch({
    seed,
    humanAnimal: "lion",
    perTeam,
    duration: 900,
    flagsPerTeam: 0,
    mode: "conquest",
    world: "timberlands",
  });
}

describe("Cow-Piloted Stryker Juggernaut Boss", () => {
  it("spawns for the winning team in Conquest with 50 hearts and ~5% slower speed than normal drivers", () => {
    const m = makeConquest(11);
    expect(m.stryker).toBeNull();
    // Normal land driver average speed is ~14.5 m/s; Stryker moves ~5% slower (~13.8 m/s).
    expect(tune.strykerMaxHp).toBe(50);
    expect(tune.strykerSpeed).toBeGreaterThan(13.0);
    expect(tune.strykerSpeed).toBeLessThan(14.3);

    // Give Team 1 a clear Conquest lead past 20s and step once.
    m.time = 21;
    m.points[0] = 20;
    m.points[1] = 48;
    step(m, NO_INPUT, () => NO_INPUT);

    expect(m.stryker).not.toBeNull();
    expect(m.stryker!.team).toBe(1);
    expect(m.stryker!.hp).toBe(50);
    expect(m.stryker!.maxHp).toBe(50);
    expect(m.events.some((e) => e.kind === "strykerSpawn" && e.team === 1)).toBe(true);
  });

  it("deploys outriggers & launchers on spotting enemies, scans & locks up to 3 enemies for 5s, and fires tracking missiles", () => {
    const m = makeConquest(22, 6);
    // Park all players far away first so we control exact target positions.
    for (const p of m.players) {
      p.x = -120;
      p.z = -120;
      p.out = 0;
      p.diving = false;
      p.smokeT = 0;
    }
    const st = spawnStryker(m, 1, [0, 0]);
    expect(st.phase).toBe("moving");

    // Place 4 Team-0 enemies within sight range (30m away, outside 20m MG range).
    const foes = m.players.filter((p) => p.team === 0).slice(0, 4);
    foes.forEach((f, idx) => {
      f.x = (idx - 1.5) * 6;
      f.z = 30;
      f.y = m.field.surfaceAt(f.x, f.z);
    });

    // Step 1: spots enemies and transitions moving -> deploying.
    step(m, NO_INPUT, () => NO_INPUT);
    expect(st.phase).toBe("deploying");
    expect(m.events.some((e) => e.kind === "strykerDeploy" && e.up)).toBe(true);

    // Advance halfway through deploy: outriggers deploy first, then launchers.
    const halfTicks = Math.ceil((tune.strykerDeployTime * 0.5) / STEP);
    for (let i = 0; i < halfTicks; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(st.outriggerK).toBeGreaterThan(0.8);

    // Finish deploying -> enters scanning with outriggers & launchers fully extended.
    for (let i = 0; i < halfTicks + 4; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(st.phase).toBe("scanning");
    expect(st.outriggerK).toBe(1);
    expect(st.launcherK).toBe(1);

    // Locks onto at most 3 enemies simultaneously (even with 4 enemies visible).
    expect(st.lockIds.length).toBe(3);
    // Local player (id 0) is among the locked targets -> incoming missile lock warning active!
    if (st.lockIds.includes(0)) {
      expect(m.missileLock).toBe(true);
    }

    // Keep all 4 foes steady at 30m while scanning builds across 5 full seconds.
    const keepFoesSteady = () => {
      foes.forEach((f, idx) => {
        f.x = (idx - 1.5) * 6;
        f.z = 30;
        f.out = 0;
        f.hp = 10;
      });
    };

    // After 2.5s of scanning, still scanning (not yet fired — full 5s lock required!).
    for (let i = 0; i < Math.floor(2.5 / STEP); i++) {
      keepFoesSteady();
      step(m, NO_INPUT, () => NO_INPUT);
    }
    expect(st.phase).toBe("scanning");
    expect(m.fires.filter((f) => f.style === "jetmissile" && f.team === 1).length).toBe(0);

    // Complete the 5.0s lock-on + salvo launch window -> fires 3 tracking homing missiles!
    let salvoSeen = false;
    const launchedMissileIds = new Set<number>();
    const launchedTargets = new Set<number>();
    for (let i = 0; i < Math.ceil(3.6 / STEP); i++) {
      keepFoesSteady();
      step(m, NO_INPUT, () => NO_INPUT);
      if (m.events.some((e) => e.kind === "strykerSalvo")) salvoSeen = true;
      for (const f of m.fires) {
        if (f.style === "jetmissile" && f.owner === -1 && f.team === 1) {
          launchedMissileIds.add(f.id);
          if (f.homing !== undefined && f.homing >= 0) launchedTargets.add(f.homing);
        }
      }
    }
    expect(salvoSeen).toBe(true);
    expect(launchedMissileIds.size).toBe(3);
    expect(launchedTargets.size).toBe(3);
  });

  it("fires rapid close-range coaxial machine gun bursts at nearby enemies", () => {
    const m = makeConquest(33, 4);
    for (const p of m.players) {
      p.x = -120;
      p.z = -120;
      p.out = 0;
    }
    const st = spawnStryker(m, 1, [0, 0]);
    const foe = m.players.find((p) => p.team === 0)!;
    foe.x = 0;
    foe.z = 12; // Well within 20m MG range
    foe.y = m.field.surfaceAt(0, 12);
    st.mgYaw = 0; // Already facing +Z

    let mgEvents = 0;
    for (let i = 0; i < 60; i++) {
      foe.x = 0;
      foe.z = 12;
      foe.hp = 10;
      foe.out = 0;
      step(m, NO_INPUT, () => NO_INPUT);
      for (const e of m.events) if (e.kind === "strykerMg") mgEvents++;
    }
    expect(mgEvents).toBeGreaterThanOrEqual(4);
  });

  it("flips to the opposing team with 50 hearts when defeated and pushes/captures enemy Conquest flags", () => {
    const m = makeConquest(44, 4);
    const st = spawnStryker(m, 1, [0, 0]);
    expect(st.team).toBe(1);
    expect(st.hp).toBe(50);

    // Friendly fire does not hurt the Stryker.
    expect(hitStryker(m, st.x, st.z, st.y + 1, 1, 10, 4)).toBe(false);
    expect(st.hp).toBe(50);

    // Deal 49 hearts of enemy damage -> 1 heart left, still Team 1.
    damageStrykerAt(m, st.x, st.z, 2, 0, 49, 0);
    expect(st.hp).toBe(1);
    expect(st.team).toBe(1);

    // Final heart defeats it -> flips to Team 0, refills to 50 hearts, enters rebooting flip phase!
    m.events.length = 0;
    damageStrykerAt(m, st.x, st.z, 2, 0, 1, 0);
    expect(st.team).toBe(0);
    expect(st.flips).toBe(1);
    expect(st.hp).toBe(50);
    expect(st.phase).toBe("flipping");
    const flipEv = m.events.find((e) => e.kind === "strykerFlip");
    expect(flipEv).toBeDefined();
    expect(eventOk(flipEv, m.players.length)).toBe(true);

    // Finish flip reboot -> resumes moving to escort Team 0!
    for (let i = 0; i < Math.ceil((tune.strykerFlipTime + 0.2) / STEP); i++) {
      step(m, NO_INPUT, () => NO_INPUT);
    }
    expect(st.phase).not.toBe("flipping");

    // Place the flipped Team-0 Stryker inside Team 1's home Conquest flag (flag 2) with no players inside:
    // the Stryker alone counts as +2 capture weight and drives capture progress toward Team 0!
    for (const p of m.players) {
      p.x = -140;
      p.z = -140;
    }
    const enemyFlag = m.controlFlags[2];
    const startProg = enemyFlag.progress;
    st.x = enemyFlag.x;
    st.z = enemyFlag.z;
    st.y = m.field.surfaceAt(st.x, st.z);
    for (let i = 0; i < 60; i++) {
      st.x = enemyFlag.x;
      st.z = enemyFlag.z;
      step(m, NO_INPUT, () => NO_INPUT);
    }
    expect(enemyFlag.capCount[0]).toBeGreaterThanOrEqual(2);
    expect(enemyFlag.progress).toBeGreaterThan(startProg + 0.2);
  });

  it("round-trips Stryker state cleanly through JSON & binary multiplayer snapshots and validates events", () => {
    const host = makeConquest(55, 4);
    const guest = makeConquest(55, 4);
    const st = spawnStryker(host, 0, [14, -8]);
    st.hp = 37.5;
    st.flips = 2;
    st.phase = "scanning";
    st.outriggerK = 1;
    st.launcherK = 1;
    st.lockIds = [4, 5];
    st.lockTs = [2.4, 1.1];
    st.goalFlag = 2;

    // JSON snapshot round-trip
    const jSnap = encodeSnap(host);
    applySnap(guest, jSnap, jSnap, 1);
    expect(guest.stryker).not.toBeNull();
    expect(guest.stryker!.team).toBe(0);
    expect(guest.stryker!.hp).toBeCloseTo(37.5, 1);
    expect(guest.stryker!.flips).toBe(2);
    expect(guest.stryker!.phase).toBe("scanning");
    expect(guest.stryker!.lockIds).toEqual([4, 5]);
    expect(guest.stryker!.goalFlag).toBe(2);

    // Binary snapshot round-trip
    const peer = new PeerDeltaState();
    const bin = encodeBinarySnap(host, host.players[0], peer, 1, true);
    const decoded = decodeBinarySnap(bin, null);
    expect(decoded).not.toBeNull();
    const guest2 = makeConquest(55, 4);
    applySnap(guest2, decoded!, decoded!, 1);
    expect(guest2.stryker).not.toBeNull();
    expect(guest2.stryker!.hp).toBeCloseTo(37.5, 1);
    expect(guest2.stryker!.phase).toBe("scanning");
    expect(guest2.stryker!.outriggerK).toBeCloseTo(1, 2);
    expect(guest2.stryker!.launcherK).toBeCloseTo(1, 2);
    expect(guest2.stryker!.lockIds).toEqual([4, 5]);

    // All Stryker events & -1 boom pass multiplayer eventOk validation
    expect(eventOk({ kind: "strykerSpawn", x: 1, y: 2, z: 3, team: 0 }, 8)).toBe(true);
    expect(eventOk({ kind: "strykerDeploy", x: 1, y: 2, z: 3, team: 1, up: true }, 8)).toBe(true);
    expect(eventOk({ kind: "strykerSalvo", x: 1, y: 2, z: 3, team: 1, n: 3 }, 8)).toBe(true);
    expect(eventOk({ kind: "strykerMg", x: 1, y: 2, z: 3, team: 1 }, 8)).toBe(true);
    expect(eventOk({ kind: "strykerHit", x: 1, y: 2, z: 3, hp: 42, dmg: 2, by: 0 }, 8)).toBe(true);
    expect(eventOk({ kind: "strykerFlip", x: 1, y: 2, z: 3, team: 0, by: 0, flips: 1 }, 8)).toBe(true);
    expect(eventOk({ kind: "boom", x: 1, y: 2, z: 3, player: -1 }, 8)).toBe(true);
  });
});
