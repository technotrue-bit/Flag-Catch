import { describe, expect, it } from "vitest";
import {
  BASE_NET_WEIGHTS,
  S_HID,
  S_IN,
  S_OUT,
  SOUT,
  T_HID,
  T_IN,
  T_OUT,
  TOUT,
  cloneBotNet,
  createBotNet,
  evalStrategicNet,
  evalTacticalNet,
  learnStrategic,
  learnTactical,
  neuralGoalBias,
  observeRivalHabit,
  setTeamNeuralEnabled,
  stepBotNet,
  tacticalLodInterval,
  tierLearningRate,
  type StrategicSensors,
  type TacticalSensors,
} from "./botnet";
import { NO_INPUT, createMatch, matchState, restoreMatch, step } from "./sim";

const basePersonality = {
  archetype: "brawler",
  tier: "ace",
  aggression: 0.7,
  boldness: 0.65,
  flankDrive: 0.5,
  objectiveFocus: 0.6,
  independence: 0.5,
};

const sampleTactical = (over: Partial<TacticalSensors> = {}): TacticalSensors => ({
  hpRatio: 0.85,
  foeDist: 9,
  foeHpRatio: 0.5,
  foeCos: 0.9,
  foeSin: 0.1,
  foeClosing: 2,
  foeCarrying: false,
  foeDiving: false,
  foeAir: false,
  selfCarrying: false,
  nearAllies: 1,
  nearEnemies: 1,
  threatShot: false,
  pressed: false,
  covered: false,
  hasCoverNearby: false,
  specialReady: true,
  hasItem: false,
  isFlyer: false,
  isWater: false,
  weaponKind: "mid",
  momentum: 0.2,
  ...over,
});

const sampleStrategic = (over: Partial<StrategicSensors> = {}): StrategicSensors => ({
  lead: 0,
  late: 0.4,
  control: 0,
  fights: 0,
  form: 0,
  enemyAir: 0.2,
  enemyWater: 0.1,
  enemyHeavy: 0.15,
  humanThreat: 0.2,
  momentum: 0,
  ...over,
});

describe("Per-bot Dual Neural Network math & stability", () => {
  it("packs valid pre-trained self-play base weights with expected layer shapes", () => {
    expect(BASE_NET_WEIGHTS.trainedGenerations).toBeGreaterThan(0);
    expect(BASE_NET_WEIGHTS.trainedMatches ?? 0).toBeGreaterThanOrEqual(100);
    expect(BASE_NET_WEIGHTS.tW1).toHaveLength(T_IN * T_HID);
    expect(BASE_NET_WEIGHTS.tB1).toHaveLength(T_HID);
    expect(BASE_NET_WEIGHTS.tW2).toHaveLength(T_HID * T_OUT);
    expect(BASE_NET_WEIGHTS.tB2).toHaveLength(T_OUT);
    expect(BASE_NET_WEIGHTS.sW1).toHaveLength(S_IN * S_HID);
    expect(BASE_NET_WEIGHTS.sB1).toHaveLength(S_HID);
    expect(BASE_NET_WEIGHTS.sW2).toHaveLength(S_HID * S_OUT);
    expect(BASE_NET_WEIGHTS.sB2).toHaveLength(S_OUT);
    for (const arr of [
      BASE_NET_WEIGHTS.tW1,
      BASE_NET_WEIGHTS.tB1,
      BASE_NET_WEIGHTS.tW2,
      BASE_NET_WEIGHTS.tB2,
      BASE_NET_WEIGHTS.sW1,
      BASE_NET_WEIGHTS.sB1,
      BASE_NET_WEIGHTS.sW2,
      BASE_NET_WEIGHTS.sB2,
    ]) {
      for (const v of arr) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("produces bounded finite outputs even under extreme or NaN sensor values", () => {
    const net = createBotNet(basePersonality, () => 0.5);
    const tOut = evalTacticalNet(
      net,
      sampleTactical({
        hpRatio: Number.NaN,
        foeDist: Number.POSITIVE_INFINITY,
        foeClosing: 1e9,
        nearEnemies: 500,
        threatShot: true,
      }),
    );
    expect(tOut).toHaveLength(T_OUT);
    for (const v of tOut) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }

    const sOut = evalStrategicNet(
      net,
      sampleStrategic({
        lead: Number.NEGATIVE_INFINITY,
        late: Number.NaN,
        humanThreat: 999,
      }),
    );
    expect(sOut).toHaveLength(S_OUT);
    for (const v of sOut) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("responds meaningfully to tactical pressure vs finishing advantage", () => {
    const net = createBotNet(basePersonality, () => 0.5);
    const finish = [...evalTacticalNet(net, sampleTactical({ hpRatio: 1, foeHpRatio: 0.2, foeDist: 7, nearAllies: 2, nearEnemies: 1 }))];
    const danger = [...evalTacticalNet(net, sampleTactical({ hpRatio: 0.25, foeHpRatio: 1, foeDist: 8, nearAllies: 0, nearEnemies: 3, threatShot: true }))];

    // Presses harder when finishing a weak enemy; backs/kites and boosts dodge urgency when hurt & outnumbered
    expect(finish[TOUT.AGGRO_PUSH]).toBeGreaterThan(danger[TOUT.AGGRO_PUSH]);
    expect(danger[TOUT.RANGE_SHIFT]).toBeGreaterThan(finish[TOUT.RANGE_SHIFT]);
    expect(danger[TOUT.DODGE_URGE]).toBeGreaterThan(finish[TOUT.DODGE_URGE]);
  });

  it("never overrides critical goal priorities like revive, carry, tend, or humanPing", () => {
    const net = createBotNet(basePersonality, () => 0.5);
    evalStrategicNet(net, sampleStrategic({ lead: -0.9, late: 0.9 }));
    expect(neuralGoalBias(net, "revive", 0.5, 1)).toBe(0);
    expect(neuralGoalBias(net, "carry", 0.5, 1)).toBe(0);
    expect(neuralGoalBias(net, "tend", 0.5, 1)).toBe(0);
    expect(neuralGoalBias(net, "humanPing", 0.5, 1)).toBe(0);
    expect(Math.abs(neuralGoalBias(net, "steal", 0.8, 1))).toBeLessThanOrEqual(14);
  });
});

describe("Live in-match learning & opponent habit adaptation", () => {
  it("adapts weights live from combat & strategic rewards and respects skill-tier learning rates", () => {
    expect(tierLearningRate("ace")).toBeGreaterThan(tierLearningRate("casual"));
    expect(tierLearningRate("casual")).toBeGreaterThan(tierLearningRate("rookie"));

    const net = createBotNet(basePersonality, () => 0.42);
    const s = sampleTactical({ hpRatio: 0.9, foeDist: 8, foeHpRatio: 0.3, threatShot: true });
    const before = [...evalTacticalNet(net, s)];
    const wBefore = [...net.tW];

    // Repeated negative outcomes under this tactical state push weights away from the failing response
    for (let i = 0; i < 6; i++) {
      evalTacticalNet(net, s);
      learnTactical(net, -0.75, "ace", 1);
      stepBotNet(net, 0.1);
    }
    const after = [...evalTacticalNet(net, s)];
    const wDiff = net.tW.reduce((acc, v, i) => acc + Math.abs(v - wBefore[i]), 0);
    expect(wDiff).toBeGreaterThan(0.1);
    expect(net.updates).toBe(6);
    const outDiff = after.reduce((acc, v, i) => acc + Math.abs(v - before[i]), 0);
    expect(outDiff).toBeGreaterThan(0.01);

    // Strategic learning also updates cleanly and stays clamped
    evalStrategicNet(net, sampleStrategic({ lead: -0.6, late: 0.7 }));
    learnStrategic(net, 0.7, "ace", 1);
    for (const w of net.sW) {
      expect(Number.isFinite(w)).toBe(true);
      expect(Math.abs(w)).toBeLessThanOrEqual(1.2);
    }
  });

  it("tracks rival rushing vs lateral strafing habits and adapts tactical response", () => {
    const rusherNet = createBotNet(basePersonality, () => 0.5);
    const straferNet = createBotNet(basePersonality, () => 0.5);

    // Simulate a rival rushing straight in from z=16 to z=6
    for (let k = 0; k <= 8; k++) {
      observeRivalHabit(rusherNet, 0, 0, 0, 0, 16 - k * 1.25, false, k * 0.15);
    }
    // Simulate a rival heavily strafing sideways at z=10
    for (let k = 0; k <= 8; k++) {
      const side = (k % 2 === 0 ? 1 : -1) * 4;
      observeRivalHabit(straferNet, 0, 0, 0, side, 10, true, k * 0.15);
    }

    expect(rusherNet.habit[0]).toBeGreaterThan(0.35);
    expect(straferNet.habit[1]).toBeGreaterThan(rusherNet.habit[1]);
    expect(straferNet.habit[2]).toBeGreaterThan(rusherNet.habit[2]);

    const tRush = [...evalTacticalNet(rusherNet, sampleTactical({ foeDist: 9 }))];
    const tStrafe = [...evalTacticalNet(straferNet, sampleTactical({ foeDist: 9 }))];
    // Against a heavy rusher, bots shift spacing wider; against a jumpy strafer, aim discipline & juking shift
    expect(tRush[TOUT.RANGE_SHIFT]).toBeGreaterThan(tStrafe[TOUT.RANGE_SHIFT]);
    expect(tStrafe[TOUT.AIM_DISCIPLINE]).toBeGreaterThan(tRush[TOUT.AIM_DISCIPLINE] - 0.1);
  });

  it("deep-clones BotNet cleanly so restored matches replay bit-for-bit identically", () => {
    const m = createMatch({ seed: 5150, humanAnimal: "lion", perTeam: 6, duration: 120, flagsPerTeam: 1, mode: "capture", world: "home" });
    for (const p of m.players) p.cpu = true;
    for (let i = 0; i < 60 * 15; i++) step(m, NO_INPUT);

    // Confirm bots actively ran inference & learned live during the first 15s
    const totalEvals = m.players.reduce((a, p) => a + p.mind.net.evals, 0);
    expect(totalEvals).toBeGreaterThan(100);
    const snap = matchState(m);

    // Continue original match 10 more seconds
    for (let i = 0; i < 60 * 10; i++) step(m, NO_INPUT);

    // Restore into a fresh match and advance 10 seconds
    const m2 = createMatch({ seed: 5150, humanAnimal: "lion", perTeam: 6, duration: 120, flagsPerTeam: 1, mode: "capture", world: "home" });
    for (const p of m2.players) p.cpu = true;
    expect(restoreMatch(m2, snap)).toBe(true);
    for (let i = 0; i < 60 * 10; i++) step(m2, NO_INPUT);

    expect(m2.scores).toEqual(m.scores);
    for (let i = 0; i < m.players.length; i++) {
      expect(m2.players[i].x).toBe(m.players[i].x);
      expect(m2.players[i].z).toBe(m.players[i].z);
      expect(m2.players[i].hp).toBe(m.players[i].hp);
      expect(m2.players[i].mind.net.updates).toBe(m.players[i].mind.net.updates);
      expect(m2.players[i].mind.net.tW).toEqual(m.players[i].mind.net.tW);
    }
    // Also verify standalone clone isolation
    const c = cloneBotNet(m.players[1].mind.net);
    c.tW[0] = 0.99;
    expect(m.players[1].mind.net.tW[0]).not.toBe(0.99);
  });
});

describe("Proximity-tiered LOD scaling & real-match neural lift", () => {
  it("schedules full-rate inference near players and staggered intervals far away in 128v128", () => {
    expect(tacticalLodInterval(16, 200 * 200)).toBe(0.08);
    expect(tacticalLodInterval(256, 30 * 30)).toBe(0.08);
    expect(tacticalLodInterval(256, 80 * 80)).toBe(0.2);
    expect(tacticalLodInterval(256, 150 * 150)).toBe(0.42);

    const m = createMatch({ seed: 8080, humanAnimal: "lion", perTeam: 128, duration: 120, flagsPerTeam: 1, mode: "conquest", world: "home" });
    // Keep player 0 human as the spatial anchor and run 4 seconds of 128v128 Conquest
    const anchor = m.players[0];
    const t0 = performance.now();
    for (let i = 0; i < 60 * 4; i++) step(m, NO_INPUT);
    const elapsedMs = performance.now() - t0;

    let nearEvals = 0;
    let nearCount = 0;
    let farEvals = 0;
    let farCount = 0;
    for (const p of m.players) {
      if (!p.cpu) continue;
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
      const d = Math.hypot(p.x - anchor.x, p.z - anchor.z);
      if (d < 45) {
        nearEvals += p.mind.net.evals;
        nearCount++;
      } else if (d > 130) {
        farEvals += p.mind.net.evals;
        farCount++;
      }
    }
    expect(nearCount).toBeGreaterThan(0);
    expect(farCount).toBeGreaterThan(0);
    // Nearby bots evaluate noticeably more frequently than distant bots across the map
    expect(nearEvals / nearCount).toBeGreaterThan((farEvals / farCount) * 1.4);
    expect(elapsedMs).toBeLessThan(15_000);
  }, 20_000);

  it("outperforms the pre-neural baseline AI in mirrored head-to-head matches", () => {
    let neuralScore = 0;
    let baseScore = 0;
    let neuralKos = 0;
    let baseKos = 0;

    // Forty seeds, each played from both sides, so one match's luck (or a change to any one animal) can't decide it.
    // (The edge is about one part in seven, and two dozen now and then came out level.)
    try {
      for (let seed = 1011; seed < 1051; seed++) {
        for (const side of [0, 1] as const) {
          const opp: 0 | 1 = side === 0 ? 1 : 0;
          setTeamNeuralEnabled(side, true);
          setTeamNeuralEnabled(opp, false);
          const m = createMatch({ seed, humanAnimal: "lion", perTeam: 6, duration: 90, flagsPerTeam: 1, mode: "capture", world: "home" });
          for (const p of m.players) p.cpu = true;
          for (let i = 0; i < 60 * 55 && !m.over; i++) step(m, NO_INPUT);
          neuralScore += m.scores[side];
          baseScore += m.scores[opp];
          for (const p of m.players) {
            if (p.team === side) neuralKos += p.kos;
            else baseKos += p.kos;
          }
        }
      }
    } finally {
      setTeamNeuralEnabled(0, true);
      setTeamNeuralEnabled(1, true);
    }

    expect(neuralScore + neuralKos * 0.25).toBeGreaterThan(baseScore + baseKos * 0.25);
  }, 150_000);
});
