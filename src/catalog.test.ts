import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS, isMedicAnimal } from "./animals";
import { GAME_NAME } from "./brand";
import { DAILY_BONUS } from "./daily";
import { DRAW_BONUS, UNLOCKS, WIN_BONUS } from "./progress";
import { CONQUEST_TARGET, DEATHMATCH_TIME, HOARD_TARGET, MODES, tune } from "./sim";
import { streakTitle } from "./streaks";
import { MAPS } from "./terrain";
import { WORLD_IDS, WORLDS } from "./worlds";
import { allowedOn, whoPlays } from "./lineup";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("catalog pinned in code (replaces README rules)", () => {
  it("names the six modes in menu order", () => {
    expect(MODES).toEqual(["capture", "hoard", "playful", "deathmatch", "horde", "conquest"]);
  });

  it("pins Hoard, Conquest and Deathmatch clocks/targets", () => {
    expect(HOARD_TARGET).toBe(1000);
    expect(CONQUEST_TARGET).toBe(1000);
    expect(DEATHMATCH_TIME).toBe(10 * 60);
  });

  it("pins health, medic, flyer and gift-box knobs", () => {
    expect(tune.maxHits).toBe(3);
    expect(tune.healTime).toBe(6);
    expect(tune.outTime).toBe(2);
    expect(tune.medicCooldown).toBe(30);
    expect(tune.medicFlags).toBe(2);
    expect(tune.bombRadius).toBe(6);
    expect(tune.bombCore).toBe(2.5);
    expect(tune.bombReload).toBe(30);
    expect(tune.confettiRate).toBe(7);
    expect(tune.confettiStings).toBe(5);
    expect(tune.gunHeat).toBe(7);
    expect(tune.gunCool).toBe(3);
    expect(tune.itemTime).toBe(7);
    expect(tune.turboTime).toBe(5);
    expect(tune.stationCooldown).toBe(8);
    expect(tune.streakBonus).toBe(3);
    expect(tune.streakBonusMax).toBe(15);
    expect(tune.shutdownBonus).toBe(10);
    expect(tune.multiWindow).toBe(4);
  });

  it("lists every world and animal from data, not from docs", () => {
    expect(WORLD_IDS).toEqual([
      "home",
      "reef",
      "bluffs",
      "frost",
      "lagoon",
      "storm",
      "dunes",
      "lava",
      "timberlands",
      "snowpeak",
      "harbor",
    ]);
    expect(WORLDS).toHaveLength(11);
    expect(ANIMAL_IDS).toContain("axolotl");
    expect(ANIMAL_IDS).toHaveLength(Object.keys(ANIMALS).length);
    expect(ANIMAL_IDS.length).toBeGreaterThanOrEqual(14);
  });

  it("only the Axolotl is a medic", () => {
    for (const id of ANIMAL_IDS) expect(isMedicAnimal(id)).toBe(id === "axolotl");
    expect(ANIMALS.axolotl.medic).toBe(true);
  });

  it("who may play the extreme worlds", () => {
    expect(whoPlays("lagoon")).toBe("SWIMMERS & FLYERS");
    expect(whoPlays("dunes")).toBe("LAND & FLYERS");
    expect(allowedOn("lion", "lagoon")).toBe(false);
    expect(allowedOn("shark", "lava")).toBe(false);
    expect(allowedOn("shark", "dunes")).toBe(false);
    expect(allowedOn("eagle", "lagoon")).toBe(true);
  });

  it("team sizes and islands", () => {
    expect(MAPS.map((m) => [m.size, m.flagsPerTeam, m.bridges.length])).toEqual([
      [8, 5, 2],
      [16, 7, 3],
      [32, 10, 4],
      [64, 14, 5],
    ]);
  });

  it("match payouts, daily bonus, and the free starter set", () => {
    expect(WIN_BONUS).toBe(100);
    expect(DRAW_BONUS).toBe(40);
    expect(DAILY_BONUS).toBe(150);
    expect(UNLOCKS[0]).toMatchObject({
      at: 0,
      animals: ["lion", "wolf", "mammoth", "axolotl"],
      worlds: ["home", "timberlands", "snowpeak", "harbor"],
      modes: ["capture", "hoard", "deathmatch", "horde", "conquest"],
    });
  });

  it("streak banner names", () => {
    expect(streakTitle(2, 1).title).toBe("2 IN A ROW!");
    expect(streakTitle(8, 1).title).toBe("LEGENDARY!");
    expect(streakTitle(2, 2).title).toBe("DOUBLE KO!");
  });
});

describe("agent-facing markdown budget", () => {
  it("keeps GAME_NAME in the README title", () => {
    const readme = readFileSync(join(repoRoot, "README.md"), "utf8");
    expect(readme.split("\n", 1)[0]).toBe(`# ${GAME_NAME}`);
  });

  it("does not grow a second instruction pack", () => {
    const extra = ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".cursorrules"];
    for (const name of extra) {
      expect(() => statSync(join(repoRoot, name))).toThrow();
    }
    expect(() => statSync(join(repoRoot, ".cursor", "rules"))).toThrow();
  });

  it("does not add a skills tree", () => {
    const skills = ["skills", ".cursor/skills", ".agents/skills"];
    for (const rel of skills) {
      expect(() => readdirSync(join(repoRoot, rel))).toThrow();
    }
  });
});
