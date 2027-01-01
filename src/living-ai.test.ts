/**
 * Tests for the "Offline Feels Online" Living AI overhaul:
 * - Deterministic unique player-style gamertags up to 64v64
 * - Balanced mirrored lobby skill tiers across both teams
 * - Anti-crowding steering & roaming skirmish pockets in Capture & Conquest
 * - Human micro-quirks (and safe cancellation under threat / carry)
 * - Between-respawn animal swaps respecting world pools & v1.0 Axolotl-only medic rule
 * - Human quick-chat pings, teammate replies, and medic response
 * - Settings persistence (`comms`, `overheadNames`) and checkpoint round-trip with `"roam"`
 */
import { describe, expect, it } from "vitest";
import { ANIMALS, isMedicAnimal } from "./animals";
import {
  type BotSkillTier,
  assignUniqueHandles,
  chooseRespawnSwap,
  createBotMind,
  makeBotHandle,
  maybeStartQuirk,
  onBotDowned,
  onBotKo,
  pickLobbyTier,
} from "./botbrain";
import { type CheckpointMeta, decodeCheckpoint, encodeCheckpoint } from "./codec";
import { allowedAnimals } from "./lineup";
import { camouflaged } from "./patrol";
import { loadSettings } from "./settings";
import { type MatchOptions, NO_INPUT, createMatch, sendHumanQuickChat, step } from "./sim";

const makeMatch = (opts: Partial<MatchOptions>) =>
  createMatch({
    seed: 1,
    humanAnimal: "lion",
    perTeam: 8,
    duration: 240,
    flagsPerTeam: 1,
    mode: "capture",
    ...opts,
  });

describe("Living Offline AI — gamertags & skill tiers", () => {
  it("assigns deterministic, collision-free player-style gamertags up to 64v64 (128 players)", () => {
    const m1 = makeMatch({ seed: 1337, perTeam: 64, mode: "capture" });
    const m2 = makeMatch({ seed: 1337, perTeam: 64, mode: "capture" });
    expect(m1.players.length).toBe(128);
    const seen = new Set<string>();
    for (let i = 0; i < m1.players.length; i++) {
      const h1 = m1.players[i].mind.handle;
      const h2 = m2.players[i].mind.handle;
      expect(h1).toBe(h2);
      expect(h1.length).toBeGreaterThanOrEqual(4);
      expect(h1.length).toBeLessThanOrEqual(18);
      expect(seen.has(h1)).toBe(false);
      seen.add(h1);
    }
    expect(makeBotHandle(101, 5)).not.toBe(makeBotHandle(202, 5));
  });

  it("assigns a balanced, mirrored distribution of lobby skill tiers across both teams", () => {
    const m = makeMatch({ seed: 42, perTeam: 20, mode: "capture", difficulty: "medium" });
    const counts: [Record<BotSkillTier, number>, Record<BotSkillTier, number>] = [
      { ace: 0, veteran: 0, casual: 0, rookie: 0 },
      { ace: 0, veteran: 0, casual: 0, rookie: 0 },
    ];
    for (const p of m.players) {
      counts[p.team][p.mind.tier]++;
    }
    expect(counts[0].ace).toBeGreaterThan(0);
    expect(counts[0].veteran).toBeGreaterThan(0);
    expect(counts[0].casual).toBeGreaterThan(0);
    expect(counts[0].rookie).toBeGreaterThan(0);
    expect(counts[0]).toEqual(counts[1]);
    // Pre-baked tierSkills strictly order ace sharper & quicker than rookie.
    expect(m.tierSkills[1].ace.aimTol).toBeLessThan(m.tierSkills[1].rookie.aimTol);
    expect(m.tierSkills[1].ace.react).toBeLessThan(m.tierSkills[1].rookie.react);
    expect(pickLobbyTier(99, 3, 0)).toBe(pickLobbyTier(99, 3, 0));
  });
});

describe("Living Offline AI — anti-crowding & roaming skirmish pockets", () => {
  it("builds multi-lane skirmish pockets and spreads bots across Capture & Conquest rather than clumping", () => {
    for (const mode of ["capture", "conquest"] as const) {
      const m = makeMatch({ seed: 77, perTeam: 12, mode, difficulty: "medium" });
      expect(m.pockets.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < 480; i++) step(m, NO_INPUT);

      for (const team of [0, 1] as const) {
        const active = m.players.filter((p) => p.team === team && p.id !== 0 && p.out <= 0);
        expect(active.length).toBeGreaterThanOrEqual(6);
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        let stackedPairs = 0;
        for (let i = 0; i < active.length; i++) {
          const a = active[i];
          if (a.x < minX) minX = a.x;
          if (a.x > maxX) maxX = a.x;
          if (a.z < minZ) minZ = a.z;
          if (a.z > maxZ) maxZ = a.z;
          for (let j = i + 1; j < active.length; j++) {
            const b = active[j];
            if (Math.hypot(a.x - b.x, a.z - b.z) < 2.2) stackedPairs++;
          }
        }
        expect(maxX - minX).toBeGreaterThan(22);
        expect(maxZ - minZ).toBeGreaterThan(20);
        expect(stackedPairs).toBeLessThan(active.length * 0.6);
      }
    }
  });
});

describe("Living Offline AI — human micro-quirks", () => {
  it("may ease off after a KO, and cancels active quirks when downed or unsafe", () => {
    const mind = createBotMind(55, 7, "raider", 2, 0);
    let eased = false;
    for (let i = 0; i < 25; i++) {
      onBotKo(mind, 10 + i);
      if (mind.quirk === "celebrate" && mind.quirkT > 0) {
        eased = true;
        break;
      }
    }
    expect(eased).toBe(true);
    onBotDowned(mind, 12);
    expect(mind.quirk).toBe("none");
    expect(mind.quirkT).toBe(0);

    // Unsafe contexts (carrying / enemies near) never start a pause quirk.
    mind.quirkCd = 0;
    maybeStartQuirk(mind, 10, 0, 100, 100, false);
    expect(mind.quirk).toBe("none");
  });
});

describe("Living Offline AI — between-respawn animal & role swaps", () => {
  it("picks world-allowed replacements and strictly enforces v1.0 Axolotl-only medic rule", () => {
    const m = makeMatch({ seed: 314, perTeam: 10, mode: "capture", world: "volcano" });
    const pool = allowedAnimals("volcano");
    const bot = m.players.find((p) => p.id !== 0 && !p.medic)!;
    let swapped = 0;
    for (let i = 0; i < 60; i++) {
      bot.mind.deathsSinceSwap = 3;
      bot.mind.swapCd = 0;
      const next = chooseRespawnSwap(bot.mind, {
        currentAnimal: bot.def.id,
        allowedAnimals: pool,
        teamMedics: 1,
        teamSize: 10,
        isMedic: false,
        allowMedic: true,
        waterHeavy: false,
      });
      if (next) {
        swapped++;
        expect(pool).toContain(next);
        expect(next).not.toBe(bot.def.id);
        expect(ANIMALS[next]).toBeDefined();
      }
    }
    expect(swapped).toBeGreaterThan(0);

    // A team's ONLY Axolotl medic must never swap off Axolotl.
    const medicBot = m.players.find((p) => p.id !== 0 && p.medic)!;
    for (let i = 0; i < 60; i++) {
      medicBot.mind.deathsSinceSwap = 5;
      medicBot.mind.swapCd = 0;
      const next = chooseRespawnSwap(medicBot.mind, {
        currentAnimal: "axolotl",
        allowedAnimals: pool,
        teamMedics: 1,
        teamSize: 10,
        isMedic: true,
        allowMedic: true,
        waterHeavy: false,
      });
      expect(next).toBeNull();
    }
  });

  it("swaps bot animals during match respawns, emits swap events, and keeps only Axolotls as medic", () => {
    const m = makeMatch({ seed: 909, perTeam: 10, mode: "deathmatch", world: "home" });
    const pool = allowedAnimals("home");
    let sawSwap = false;
    for (let round = 0; round < 18 && !sawSwap; round++) {
      for (const p of m.players) {
        if (p.id === 0) continue;
        p.mind.deathsSinceSwap = Math.max(p.mind.deathsSinceSwap, 3);
        p.mind.swapCd = 0;
        p.out = 0.01;
        p.downed = false;
      }
      step(m, NO_INPUT);
      for (const e of m.events) {
        if (e.kind === "swap") {
          sawSwap = true;
          expect(pool).toContain(e.to);
          const p = m.players[e.player];
          expect(p.def.id).toBe(e.to);
        }
      }
      for (const p of m.players) {
        expect(p.medic).toBe(isMedicAnimal(p.def.id));
      }
    }
    expect(sawSwap).toBe(true);
  });
});

describe("Living Offline AI — quick-chat pings, teammate replies & settings", () => {
  it("emits human quick-chat callout, sets humanPing, and receives a teammate reply", () => {
    const m = makeMatch({ seed: 505, perTeam: 8, mode: "capture" });
    m.events.length = 0;
    sendHumanQuickChat(m, "medic");
    expect(m.humanPing).not.toBeNull();
    expect(m.humanPing?.kind).toBe("medic");
    const callouts = m.events.filter((e) => e.kind === "callout");
    expect(callouts.length).toBeGreaterThanOrEqual(2);
    expect(callouts[0].kind === "callout" && callouts[0].player).toBe(0);
    expect(callouts[1].kind === "callout" && callouts[1].team).toBe(0);
    expect(callouts[1].kind === "callout" && callouts[1].player).not.toBe(0);
  });

  it("defaults comms and overheadNames to true and loads saved overrides cleanly", () => {
    const mem = new Map<string, string>();
    const fakeStore = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => mem.set(k, v),
    } as unknown as Storage;

    const def = loadSettings(fakeStore);
    expect(def.comms).toBe(true);
    expect(def.overheadNames).toBe(true);

    mem.set("flagcatch.settings", JSON.stringify({ comms: false, overheadNames: false }));
    const off = loadSettings(fakeStore);
    expect(off.comms).toBe(false);
    expect(off.overheadNames).toBe(false);
  });

  it("round-trips the new 'roam' intent and unique handles through binary checkpoints", () => {
    const m = makeMatch({ seed: 2026, perTeam: 8, mode: "capture" });
    m.players[2].mind.intent = "roam";
    const expectedHandles = m.players.map((p) => p.mind.handle);

    const meta: CheckpointMeta = {
      at: Date.now(),
      setup: {
        animal: m.players[0].def.id,
        per: 8,
        mode: "capture",
        world: m.world.id,
        medic: m.players[0].medic,
        difficulty: "medium",
      },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    };
    const bytes = encodeCheckpoint(m, meta);
    const decoded = decodeCheckpoint(bytes);
    expect(decoded).not.toBeNull();
    const restored = makeMatch({ seed: 2026, perTeam: 8, mode: "capture" });
    expect(decoded!.apply(restored)).toBe(true);
    expect(restored.players[2].mind.intent).toBe("roam");
    assignUniqueHandles(2026, restored.players);
    expect(restored.players.map((p) => p.mind.handle)).toEqual(expectedHandles);
  });

  it("keeps bots moving along shorelines in Deathmatch without freezing at water edges", () => {
    // (A seed without an Axolotl hovering at its post, which a good few have: that isn't a stuck animal. Nor is a Patrol
    // Python sitting hidden.)
    const m = makeMatch({ seed: 3, perTeam: 32, mode: "deathmatch", world: "meadow" });
    for (let i = 0; i < 25 * 60; i++) step(m, NO_INPUT);
    const start = m.players.map((p) => ({ x: p.x, z: p.z, out: p.out }));
    const lowSpd = new Int32Array(m.players.length);
    const windowSteps = 4 * 60;
    for (let i = 0; i < windowSteps; i++) {
      step(m, NO_INPUT);
      for (let j = 1; j < m.players.length; j++) {
        const p = m.players[j];
        if (p.out <= 0 && p.stun <= 0 && p.speed < 0.8) lowSpd[j]++;
      }
    }
    let frozen = 0;
    for (let j = 1; j < m.players.length; j++) {
      const p = m.players[j];
      if (p.out > 0 || start[j].out > 0 || camouflaged(p)) continue;
      const moved = Math.hypot(p.x - start[j].x, p.z - start[j].z);
      if (lowSpd[j] > windowSteps * 0.75 && moved < 2) frozen++;
    }
    expect(frozen).toBe(0);
  }, 30_000);
});
