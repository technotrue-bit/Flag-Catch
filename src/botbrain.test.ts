import { describe, expect, it } from "vitest";
import {
  createBotMind,
  mindRand,
  stepBotMind,
  onBotKo,
  onBotDowned,
  choosePersonalIntent,
  scoreBiasForOption,
  botStandoffRange,
  botStrafeOffset,
  botConquestRole,
  type BotDecisionContext,
} from "./botbrain";

const sampleContext = (overrides: Partial<BotDecisionContext> = {}): BotDecisionContext => ({
  mode: "conquest",
  hpRatio: 1,
  hasItem: false,
  nearEnemyDist: 22,
  nearEnemies: 2,
  nearAllies: 2,
  grudgeAlive: false,
  grudgeDist: 999,
  hasCoverNearby: true,
  flagCount: 3,
  ownedFlags: [0],
  enemyFlags: [1, 2],
  contestedFlags: [1],
  stationAvailable: true,
  isMedic: false,
  ...overrides,
});

describe("BotMind autonomous AI personality & decision module", () => {
  it("is 100% deterministic for the same seed and playerId, and diverges across ids and seeds", () => {
    const a1 = createBotMind(42, 7, "allround");
    const a2 = createBotMind(42, 7, "allround");
    expect(a1).toEqual(a2);

    const b = createBotMind(42, 8, "allround");
    const c = createBotMind(99, 7, "allround");
    expect(a1.seed).not.toBe(b.seed);
    expect(a1.seed).not.toBe(c.seed);
    expect(a1.preferredRange).not.toBe(b.preferredRange);
    expect(a1.aggression).not.toBe(c.aggression);
  });

  it("gives 24 bots with the same animal style diverse archetypes, traits, and distinct live intents", () => {
    const minds = Array.from({ length: 24 }, (_, id) => createBotMind(101, id, "allround"));
    const archetypes = new Set(minds.map((m) => m.archetype));
    expect(archetypes.size).toBeGreaterThanOrEqual(4);

    const ranges = minds.map((m) => m.preferredRange);
    const aggs = minds.map((m) => m.aggression);
    expect(Math.max(...ranges) - Math.min(...ranges)).toBeGreaterThan(3.5);
    expect(Math.max(...aggs) - Math.min(...aggs)).toBeGreaterThan(0.45);

    const ctx = sampleContext();
    const intents = new Set(minds.map((m) => choosePersonalIntent(m, ctx)));
    expect(intents.size).toBeGreaterThanOrEqual(4);

    const flankSides = new Set(minds.map((m) => m.flankSide));
    expect(flankSides.size).toBe(2);
  });

  it("adapts memory and mood when a bot gets downed and when it avenges a grudge", () => {
    const mind = createBotMind(7, 3, "scrapper");
    mind.aggression = 0.8;
    mind.boldness = 0.6;

    onBotDowned(mind, 19);
    expect(mind.grudgeId).toBe(19);
    expect(mind.grudgeT).toBeGreaterThanOrEqual(15);
    expect(mind.momentum).toBeLessThan(0);
    expect(mind.mood).toBe("vengeful");
    expect(mind.intentTimer).toBeLessThanOrEqual(1.2);

    const grudgeBias = scoreBiasForOption(mind, "vendetta", true, 1);
    const normalBias = scoreBiasForOption(mind, "fight", false, 1);
    expect(grudgeBias).toBeGreaterThan(normalBias + 8);

    onBotKo(mind, 19);
    expect(mind.grudgeId).toBe(-1);
    expect(mind.grudgeT).toBe(0);
    expect(mind.momentum).toBeGreaterThan(0);
    expect(mind.streak).toBe(1);

    onBotKo(mind, 21);
    expect(mind.mood).toBe("bold");

    const prevTimer = mind.intentTimer;
    stepBotMind(mind, 0.5);
    expect(mind.intentTimer).toBeLessThan(prevTimer);
  });

  it("scores candidate options differently by archetype while preserving last-hit retreat", () => {
    const brawler = createBotMind(5, 1, "scrapper");
    brawler.archetype = "brawler";
    brawler.aggression = 0.95;
    brawler.itemGreed = 0.2;
    brawler.intent = "hunt";

    const opportunist = createBotMind(5, 2, "support");
    opportunist.archetype = "opportunist";
    opportunist.aggression = 0.35;
    opportunist.itemGreed = 0.95;
    opportunist.intent = "scavenge";

    const flanker = createBotMind(5, 3, "raider");
    flanker.archetype = "flanker";
    flanker.flankDrive = 0.95;
    flanker.ambushBias = 0.85;
    flanker.intent = "flank";
    flanker.intentTarget = 2;

    expect(scoreBiasForOption(brawler, "fight", false, 1)).toBeGreaterThan(
      scoreBiasForOption(opportunist, "fight", false, 1) + 10,
    );
    expect(scoreBiasForOption(opportunist, "station", false, 0.6)).toBeGreaterThan(
      scoreBiasForOption(brawler, "station", false, 0.6) + 15,
    );
    expect(scoreBiasForOption(flanker, "flank_run_2", false, 1)).toBeGreaterThan(
      scoreBiasForOption(brawler, "flank_run_2", false, 1) + 10,
    );

    expect(scoreBiasForOption(brawler, "retreat", false, 0.33)).toBe(0);
    expect(scoreBiasForOption(brawler, "score", false, 1)).toBe(0);
  });

  it("keeps combat range, strafe offsets, PRNG, and Conquest role autonomy within bounds", () => {
    const m = createBotMind(12, 4, "allround");
    const r1 = mindRand(m);
    const r2 = mindRand(m);
    expect(r1).toBeGreaterThanOrEqual(0);
    expect(r1).toBeLessThan(1);
    expect(r2).toBeGreaterThanOrEqual(0);
    expect(r2).toBeLessThan(1);
    expect(r1).not.toBe(r2);

    m.mood = "bold";
    const boldRange = botStandoffRange(m, 7);
    m.mood = "cautious";
    const cautiousRange = botStandoffRange(m, 7);
    expect(cautiousRange).toBeGreaterThan(boldRange);

    const s = botStrafeOffset(m, 3.5);
    expect(s).toBeGreaterThanOrEqual(-0.6);
    expect(s).toBeLessThanOrEqual(0.6);

    m.independence = 0.8;
    m.intent = "flank";
    expect(botConquestRole(m, "pusher", false)).toBe("flanker");
    expect(botConquestRole(m, "pusher", true)).toBe("medic");
  });
});
