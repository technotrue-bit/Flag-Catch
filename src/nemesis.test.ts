import { describe, expect, it } from "vitest";
import {
  NEMESIS_KO_THRESHOLD,
  REVENGE_BURST_MULT,
  REVENGE_BURST_TIME,
  activeNemesisCount,
  createNemesisState,
  fillActiveNemeses,
  isNemesis,
  nemesisBadgeLayout,
  nemesisKoCount,
  recordNemesisKo,
  resetNemesisState,
} from "./nemesis";
import { ALL_DAILY_CHALLENGES, dailyChallengesFor, dayKey } from "./daily";
import { fresh, recordChallengeProgress } from "./progress";
import { STEP, createMatch, step } from "./sim";

describe("Rival Nemesis & Revenge Pop", () => {
  it("marks a rival as Nemesis after 2 unavenged KOs even if another rival KOs you in between", () => {
    const state = createNemesisState();
    const me = 0;
    const rivalA = 8;
    const rivalB = 9;

    // 1st KO by rival A: not yet Nemesis
    const r1 = recordNemesisKo(state, me, rivalA);
    expect(r1.revenge).toBe(false);
    expect(r1.markedNemesis).toBe(false);
    expect(nemesisKoCount(state, me, rivalA)).toBe(1);
    expect(isNemesis(state, me, rivalA)).toBe(false);

    // Rival B knocks you out: must NOT reset rival A's count
    const rB = recordNemesisKo(state, me, rivalB);
    expect(rB.markedNemesis).toBe(false);
    expect(nemesisKoCount(state, me, rivalA)).toBe(1);
    expect(nemesisKoCount(state, me, rivalB)).toBe(1);

    // 2nd KO by rival A: promotes rival A to Nemesis
    const r2 = recordNemesisKo(state, me, rivalA);
    expect(r2.revenge).toBe(false);
    expect(r2.markedNemesis).toBe(true);
    expect(nemesisKoCount(state, me, rivalA)).toBe(NEMESIS_KO_THRESHOLD);
    expect(isNemesis(state, me, rivalA)).toBe(true);
    expect(isNemesis(state, me, rivalB)).toBe(false);
  });

  it("resets a rival's count if you pop them back after 1 KO without firing Revenge Pop", () => {
    const state = createNemesisState();
    recordNemesisKo(state, 0, 8);
    expect(nemesisKoCount(state, 0, 8)).toBe(1);

    const popBack = recordNemesisKo(state, 8, 0);
    expect(popBack.revenge).toBe(false);
    expect(nemesisKoCount(state, 0, 8)).toBe(0);
    expect(isNemesis(state, 0, 8)).toBe(false);

    // Next KO by rival 8 starts back at 1, not 2
    recordNemesisKo(state, 0, 8);
    expect(isNemesis(state, 0, 8)).toBe(false);
  });

  it("supports multiple simultaneous active Nemeses and clears ONLY the popped Nemesis on Revenge Pop", () => {
    const state = createNemesisState();
    const me = 0;
    const rivalA = 8;
    const rivalB = 9;
    const rivalC = 10;

    recordNemesisKo(state, me, rivalA);
    recordNemesisKo(state, me, rivalB);
    recordNemesisKo(state, me, rivalA); // A becomes Nemesis
    recordNemesisKo(state, me, rivalB); // B becomes Nemesis
    recordNemesisKo(state, me, rivalC); // C only at 1

    expect(activeNemesisCount(state, me)).toBe(2);
    const out: number[] = [];
    expect(fillActiveNemeses(state, me, out)).toBe(2);
    expect(out.sort((a, b) => a - b)).toEqual([rivalA, rivalB]);

    // Popping A triggers Revenge Pop and clears ONLY A
    const revA = recordNemesisKo(state, rivalA, me);
    expect(revA.revenge).toBe(true);
    expect(isNemesis(state, me, rivalA)).toBe(false);
    expect(nemesisKoCount(state, me, rivalA)).toBe(0);
    expect(isNemesis(state, me, rivalB)).toBe(true);
    expect(nemesisKoCount(state, me, rivalC)).toBe(1);
    expect(activeNemesisCount(state, me)).toBe(1);

    // Popping B triggers a second Revenge Pop and clears B
    const revB = recordNemesisKo(state, rivalB, me);
    expect(revB.revenge).toBe(true);
    expect(isNemesis(state, me, rivalB)).toBe(false);
    expect(activeNemesisCount(state, me)).toBe(0);
  });

  it("keeps Nemesis marks strictly private to the victim player", () => {
    const state = createNemesisState();
    const victim0 = 0;
    const teammate1 = 1;
    const rival = 8;

    recordNemesisKo(state, victim0, rival);
    recordNemesisKo(state, victim0, rival);

    expect(isNemesis(state, victim0, rival)).toBe(true);
    expect(isNemesis(state, teammate1, rival)).toBe(false);

    // Teammate popping the rival does NOT trigger Revenge Pop or clear victim0's Nemesis
    const allyPop = recordNemesisKo(state, rival, teammate1);
    expect(allyPop.revenge).toBe(false);
    expect(isNemesis(state, victim0, rival)).toBe(true);

    // Match reset clears all private Nemesis marks
    resetNemesisState(state);
    expect(isNemesis(state, victim0, rival)).toBe(false);
    expect(activeNemesisCount(state, victim0)).toBe(0);
  });

  it("integrates into sim.ts: triggers Revenge Pop speed burst, emits revengePop event, clears on match end, and leaves bot grudge AI untouched", () => {
    const m = createMatch({ seed: 7, mode: "capture", humanAnimal: "lion", perTeam: 4, duration: 180, flagsPerTeam: 3, difficulty: "medium" });
    const me = m.players[0];
    const rival = m.players.find((p) => p.team !== me.team)!;
    expect(me.cpu).toBe(false);
    expect(rival.cpu).toBe(true);

    const botGrudgeBefore = { id: rival.mind.grudgeId, t: rival.mind.grudgeT, nemT: rival.mind.nemesisT };

    // Simulate rival knocking out player 0 twice via the real combat loop (or direct KO via lethal firecracker)
    // Place a lethal enemy firecracker right on player 0 twice.
    const forceKo = (victim: typeof me, killer: typeof rival) => {
      victim.out = 0;
      victim.downed = false;
      victim.shieldT = 0;
      victim.starT = 0;
      victim.hp = 0.5;
      victim.stun = 0;
      m.fires.push({
        id: m.nextFireId++,
        owner: killer.id,
        team: killer.team,
        x: victim.x,
        y: victim.y + 0.3,
        z: victim.z,
        vx: 0,
        vy: 0,
        vz: 0,
        skidding: false,
        life: STEP * 0.5,
        bomb: false,
        damage: 4,
      });
      m.events.length = 0;
      step(m, { dirX: 0, dirZ: 0, jump: false, throwPressed: false });
    };

    forceKo(me, rival);
    expect(isNemesis(m.nemesis, me.id, rival.id)).toBe(false);

    forceKo(me, rival);
    expect(isNemesis(m.nemesis, me.id, rival.id)).toBe(true);

    // Measure baseline forward speed before Revenge Pop
    me.out = 0;
    me.revengeBuffT = 0;
    me.crownBuffT = 0;
    me.turboT = 0;
    me.starT = 0;
    me.carrierSprintT = 0;
    me.hopBoostT = 0;

    // Now player 0 pops their Nemesis!
    forceKo(rival, me);

    const revEvent = m.events.find((e) => e.kind === "revengePop");
    expect(revEvent).toBeDefined();
    expect(revEvent && revEvent.kind === "revengePop" ? revEvent.player : -1).toBe(me.id);
    expect(revEvent && revEvent.kind === "revengePop" ? revEvent.victim : -1).toBe(rival.id);
    expect(isNemesis(m.nemesis, me.id, rival.id)).toBe(false);
    expect(me.revengeBuffT).toBeGreaterThan(REVENGE_BURST_TIME - 0.1);
    expect(me.revengeBuffT).toBeLessThanOrEqual(REVENGE_BURST_TIME);

    // Speed burst ticks down over steps and boosts movement speed
    const beforeT = me.revengeBuffT;
    step(m, { dirX: 0, dirZ: 1, jump: false, throwPressed: false });
    expect(me.revengeBuffT).toBeCloseTo(beforeT - STEP, 4);
    expect(REVENGE_BURST_MULT).toBe(1.28);

    // Bot's own grudge/nemesis AI was updated only by normal bot logic, not wiped or overridden by human Nemesis tracking
    expect(rival.mind.grudgeId).toBe(me.id);
    expect(rival.mind.grudgeT).toBeGreaterThanOrEqual(botGrudgeBefore.t);

    // Match end clears active Nemeses
    recordNemesisKo(m.nemesis, me.id, rival.id);
    recordNemesisKo(m.nemesis, me.id, rival.id);
    expect(isNemesis(m.nemesis, me.id, rival.id)).toBe(true);
    m.scores[0] = 1;
    m.timeLeft = STEP * 0.5;
    step(m, { dirX: 0, dirZ: 0, jump: false, throwPressed: false });
    expect(m.over).toBe(true);
    expect(isNemesis(m.nemesis, me.id, rival.id)).toBe(false);
  });

  it("wires Daily Challenge combat bonus (+1) and dedicated Revenge Pop Daily Challenges without changing the 4-per-day structure", () => {
    const ctfRev = ALL_DAILY_CHALLENGES.find((c) => c.id === "ctfrevenge1");
    const cnqRev = ALL_DAILY_CHALLENGES.find((c) => c.id === "cnqrevenge1");
    expect(ctfRev).toBeDefined();
    expect(ctfRev?.metric).toBe("revengePops");
    expect(cnqRev).toBeDefined();
    expect(cnqRev?.metric).toBe("revengePops");

    // Find a calendar date where ctfrevenge1 is active and verify 4-per-day structure + completion
    let ctfRevDay = "";
    let ctfKosDay = "";
    for (let i = 0; i < 365; i++) {
      const key = dayKey(new Date(2026, 11, 1 + i, 12));
      const set = dailyChallengesFor(key);
      expect(set.challenges).toHaveLength(4);
      if (!ctfRevDay && set.challenges.some((c) => c.id === "ctfrevenge1")) ctfRevDay = key;
      if (!ctfKosDay && set.challenges.some((c) => c.id === "ctfkos5")) ctfKosDay = key;
      if (ctfRevDay && ctfKosDay) break;
    }
    expect(ctfRevDay).not.toBe("");
    expect(ctfKosDay).not.toBe("");

    // Dedicated Revenge Pop Daily Challenge completes on 1 Revenge Pop
    const p1 = fresh();
    const res1 = recordChallengeProgress(p1, ctfRevDay, "capture", { revengePops: 1, knockouts: 2, takedowns: 2 });
    expect(res1.completed.some((c) => c.id === "ctfrevenge1")).toBe(true);

    // Active combat Daily Challenge (ctfkos5) receives +1 bonus progress (2 total for a Revenge Pop KO)
    const p2 = fresh();
    recordChallengeProgress(p2, ctfKosDay, "capture", { revengePops: 1, knockouts: 2, takedowns: 2 });
    expect(p2.challenges.prog["ctfkos5"]).toBe(2);
  });

  it("stacks the overhead Nemesis badge strictly above nametags with zero overlap across distances", () => {
    for (const dist of [5, 12, 20, 28, 40]) {
      const nametagH = 0.42 + Math.min(dist, 26) * 0.015;
      const withTag = nemesisBadgeLayout(dist, true, 0, 1);
      const withoutTag = nemesisBadgeLayout(dist, false, 0, 1);
      expect(withTag.extraY).toBeGreaterThan(nametagH + 0.1);
      expect(withoutTag.extraY).toBeGreaterThan(0);
      expect(withTag.size).toBeGreaterThan(0.7);
    }
  });
});
