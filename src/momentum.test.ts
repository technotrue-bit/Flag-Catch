import { describe, expect, it } from "vitest";
import { NO_INPUT, STEP, createMatch, step } from "./sim";

describe("Hot-Zone Drops, Flag Toss, Carrier Sprint & Live Combo Chain", () => {
  it("increments live combo chain on objective grabs and decays cleanly after 5.5 seconds", () => {
    const m = createMatch({ seed: 101, humanAnimal: "wolf", perTeam: 4, duration: 180, flagsPerTeam: 3, mode: "capture" });
    const me = m.players[0];
    const enemyFlag = m.flags.find((f) => f.team === 1)!;
    enemyFlag.state = "dropped";
    enemyFlag.timer = 10;
    enemyFlag.x = me.x;
    enemyFlag.z = me.z;
    enemyFlag.y = me.y;
    step(m, NO_INPUT, () => NO_INPUT);
    expect(me.combo).toBeGreaterThanOrEqual(1);
    expect(me.comboT).toBeGreaterThan(5.4);
  });

  it("decays the live combo chain cleanly after 5.5 seconds", () => {
    const m = createMatch({ seed: 102, humanAnimal: "lion", perTeam: 4, duration: 180, flagsPerTeam: 3, mode: "capture" });
    const me = m.players[0];
    me.combo = 4;
    me.comboT = 0.2;
    for (let i = 0; i < 15; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(me.combo).toBe(0);
    expect(me.comboT).toBe(0);
  });

  it("triggers Flag Carrier Sprint-Burst with +42% speed surge and 7s cooldown", () => {
    const m = createMatch({ seed: 103, humanAnimal: "panther", perTeam: 4, duration: 180, flagsPerTeam: 3, mode: "capture" });
    const me = m.players[0];
    const enemyFlag = m.flags.find((f) => f.team === 1)!;
    enemyFlag.state = "carried";
    enemyFlag.carrier = me.id;
    me.carrying = enemyFlag.id;

    // Baseline max speed
    for (let i = 0; i < 30; i++) step(m, { ...NO_INPUT, dirZ: -1 }, () => NO_INPUT);
    const baseSpeed = me.speed;

    // Activate Carrier Sprint-Burst
    step(m, { ...NO_INPUT, dirZ: -1, carrierSprint: true }, () => NO_INPUT);
    expect(me.carrierSprintT).toBeGreaterThan(1.5);
    expect(me.carrierSprintCd).toBeGreaterThan(6.8);
    expect(m.events.some((e) => e.kind === "carrierSprint" && e.player === 0)).toBe(true);

    for (let i = 0; i < 20; i++) step(m, { ...NO_INPUT, dirZ: -1 }, () => NO_INPUT);
    expect(me.speed).toBeGreaterThan(baseSpeed * 1.25);
  });

  it("completes a Teammate Flag Toss for Clutch Pass bonus & speed burst, and supports enemy interception", () => {
    const m = createMatch({ seed: 104, humanAnimal: "wolf", perTeam: 4, duration: 180, flagsPerTeam: 3, mode: "capture" });
    const passer = m.players[0];
    const catcher = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    // Place passer and catcher cleanly in dry middle space
    passer.x = 0;
    passer.z = 0;
    passer.heading = 0; // facing +Z
    catcher.x = 0;
    catcher.z = 12;
    catcher.cpu = false;
    const enemyFlag = m.flags.find((f) => f.team === 1)!;
    enemyFlag.state = "carried";
    enemyFlag.carrier = passer.id;
    passer.carrying = enemyFlag.id;

    const scoreBeforePasser = passer.score;
    const scoreBeforeCatcher = catcher.score;

    // Toss the flag forward to catcher
    step(m, { ...NO_INPUT, flagToss: true }, () => NO_INPUT);
    expect(passer.carrying).toBe(-1);
    expect(enemyFlag.state).toBe("dropped");
    expect(enemyFlag.tossedBy).toBe(passer.id);
    expect(m.events.some((e) => e.kind === "flagToss" && e.player === passer.id && e.target === catcher.id)).toBe(true);

    // Step simulation while flag arcs to catcher
    let caught = false;
    for (let i = 0; i < 60; i++) {
      step(m, NO_INPUT, () => NO_INPUT);
      if (m.events.some((e) => e.kind === "flagPass" && e.passer === passer.id && e.catcher === catcher.id)) {
        caught = true;
        break;
      }
    }
    expect(caught).toBe(true);
    expect(catcher.carrying).toBe(enemyFlag.id);
    expect(catcher.carrierSprintT).toBeGreaterThan(1.5);
    expect(passer.score).toBeGreaterThanOrEqual(scoreBeforePasser + 15);
    expect(catcher.score).toBeGreaterThanOrEqual(scoreBeforeCatcher + 15);
    expect(passer.combo).toBeGreaterThanOrEqual(1);
    expect(catcher.combo).toBeGreaterThanOrEqual(1);

    // Now test enemy interception of a tossed flag!
    const foe = m.players.find((p) => p.team === 1)!;
    foe.cpu = false;
    foe.out = 0;
    foe.stun = 0;
    catcher.heading = 0;
    // Toss flag and place foe right on the tossed flag
    step(m, NO_INPUT, (p) => (p.id === catcher.id ? { ...NO_INPUT, flagToss: true } : NO_INPUT));
    expect(enemyFlag.state).toBe("dropped");
    foe.x = enemyFlag.x;
    foe.z = enemyFlag.z;
    foe.y = enemyFlag.y;
    step(m, NO_INPUT, () => NO_INPUT);
    expect(m.events.some((e) => e.kind === "clutch" && e.tag === "intercept" && e.player === foe.id)).toBe(true);
  });

  it("spawns and rewards Capture-the-Flag Hot-Zone Golden Supply Crates", () => {
    const m = createMatch({ seed: 105, humanAnimal: "wolf", perTeam: 4, duration: 180, flagsPerTeam: 3, mode: "capture" });
    const me = m.players[0];
    me.hp = 1;
    me.item = null;
    m.hotZone.nextAt = 0.05;

    // Step to trigger 4s warning
    let warned = false;
    for (let i = 0; i < 5; i++) {
      step(m, NO_INPUT, () => NO_INPUT);
      if (m.events.some((e) => e.kind === "hotZoneWarn" && e.kindTag === "crate")) warned = true;
    }
    expect(warned).toBe(true);
    expect(m.hotZone.warnT).toBeGreaterThan(3.5);

    // Fast-forward warning timer to drop activation
    m.hotZone.warnT = STEP * 0.5;
    step(m, NO_INPUT, () => NO_INPUT);
    expect(m.hotZone.active).toBe(true);
    expect(m.events.some((e) => e.kind === "hotZoneStart" && e.kindTag === "crate")).toBe(true);

    // Walk player 0 onto the Golden Supply Crate
    me.x = m.hotZone.x;
    me.z = m.hotZone.z;
    const scoreBefore = me.score;
    step(m, NO_INPUT, () => NO_INPUT);
    expect(m.hotZone.active).toBe(false);
    expect(me.hp).toBe(me.maxHp);
    expect(me.combo).toBeGreaterThanOrEqual(1);
    expect(me.score).toBeGreaterThanOrEqual(scoreBefore + 25);
    expect(me.item).not.toBeNull();
    expect(m.events.some((e) => e.kind === "hotZoneClaim" && e.player === 0 && e.kindTag === "crate")).toBe(true);
  });

  it("activates Conquest 2x Hot-Zone sectors with doubled capture speed and bonus score", () => {
    const m = createMatch({ seed: 106, humanAnimal: "wolf", perTeam: 4, duration: 900, flagsPerTeam: 3, mode: "conquest" });
    const me = m.players[0];
    const cf = m.controlFlags[0];
    cf.owner = -1;
    cf.progress = 0;

    // Move all other players away so only player 0 caps
    for (const p of m.players) {
      if (p.id !== 0) {
        p.x = 200;
        p.z = 200;
        p.cpu = false;
      }
    }
    me.x = cf.x;
    me.z = cf.z;

    // Measure normal 1-step capture progress
    step(m, NO_INPUT, () => NO_INPUT);
    const normalDelta = cf.progress;
    expect(normalDelta).toBeGreaterThan(0);

    // Activate Hot-Zone on this exact sector and measure 1-step progress
    cf.progress = 0;
    m.hotZone.active = true;
    m.hotZone.kind = "sector";
    m.hotZone.flagIdx = cf.id;
    m.hotZone.timer = 30;
    m.hotZone.x = cf.x;
    m.hotZone.z = cf.z;
    step(m, NO_INPUT, () => NO_INPUT);
    const hotDelta = cf.progress;
    expect(hotDelta).toBeCloseTo(normalDelta * 2, 5);

    // Finish capturing the Hot-Zone while trailing heavily to verify Hot-Zone Claim + Comeback Surge!
    m.points[1] = 300;
    m.points[0] = 100;
    cf.progress = 0.997;
    step(m, NO_INPUT, () => NO_INPUT);
    expect(cf.owner).toBe(0);
    expect(m.hotZone.active).toBe(false);
    expect(me.score).toBeGreaterThanOrEqual(25);
    expect(m.events.some((e) => e.kind === "hotZoneClaim" && e.kindTag === "sector" && e.team === 0)).toBe(true);
    expect(m.events.some((e) => e.kind === "clutch" && e.tag === "comeback" && e.team === 0)).toBe(true);
  });
});
