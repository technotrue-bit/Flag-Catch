import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { POOR_FIT, allowedAnimals, allowedOn, allowedPick, healerEvery, healersFor, pickLineup, roleCap, roleOf, teamLineup, whoPlays, worldFit } from "./lineup";
import { dailyFor } from "./daily";
import { mulberry32 } from "./rng";
import { createMatch } from "./sim";
import { WORLD_IDS } from "./worlds";

const lineups = (world: string, n = 15, seeds = 60) => Array.from({ length: seeds }, (_, s) => pickLineup(mulberry32(s + 1), world, n, "lion"));

describe("CPU line ups fit the world", () => {
  it("keeps swimmers off lava and the dunes, and land animals out of the lagoon", () => {
    for (const id of ["shark", "croc"]) {
      expect(worldFit(ANIMALS[id], "lava")).toBeLessThan(POOR_FIT);
      expect(worldFit(ANIMALS[id], "dunes")).toBeLessThan(POOR_FIT);
    }
    for (const id of ["lion", "wolf", "bird", "mammoth"]) expect(worldFit(ANIMALS[id], "lagoon")).toBeLessThan(POOR_FIT);
    // The motorcycle hovers and the snowmobile skims: they're the two land rides at home out there.
    for (const world of WORLD_IDS) for (const id of ["panther", "penguin"]) expect(worldFit(ANIMALS[id], world), `${id} ${world}`).toBeGreaterThan(0.8);
    for (const ids of lineups("lava")) for (const id of ids) expect(["shark", "croc"]).not.toContain(id);
    for (const ids of lineups("lagoon")) for (const id of ids) expect(ANIMALS[id].cls === "land" && !ANIMALS[id].hover && !ANIMALS[id].skims).toBe(false);
  });

  it("swimmers including the goldfish are slow on land (v0.5), so they sit out lava; the Mech Frog walks, so it plays", () => {
    expect(worldFit(ANIMALS.goldfish, "lava")).toBeLessThan(POOR_FIT);
    for (const world of ["lava", "dunes", "lagoon", "reef"]) expect(worldFit(ANIMALS.frog, world), world).toBeGreaterThan(POOR_FIT);
  });

  it("favors swimmers on the reef, grippy animals on ice and leaves flyers out of the storm more often", () => {
    const share = (world: string, test: (id: string) => boolean) => {
      const all = lineups(world).flat();
      return all.filter(test).length / all.length;
    };
    expect(share("reef", (id) => ANIMALS[id].cls === "water")).toBeGreaterThan(share("home", (id) => ANIMALS[id].cls === "water"));
    expect(share("frost", (id) => id === "mammoth")).toBeGreaterThan(share("home", (id) => id === "mammoth"));
    expect(share("storm", (id) => ANIMALS[id].cls === "air")).toBeLessThan(share("home", (id) => ANIMALS[id].cls === "air"));
  });

  it("gives every team a mix of jobs", () => {
    for (const world of WORLD_IDS) {
      for (const ids of lineups(world)) {
        const styles = new Set(ids.map((id) => ANIMALS[id].style));
        // Fifteen CPUs always cover stealing, chasing and guarding.
        expect(styles.has("raider") || styles.has("allrounder")).toBe(true);
        expect(styles.has("hunter") || styles.has("allrounder")).toBe(true);
        expect(styles.has("guardian") || styles.has("allrounder")).toBe(true);
        // Never one animal for most of the team.
        const most = Math.max(...[...new Set(ids)].map((id) => ids.filter((x) => x === id).length));
        expect(most).toBeLessThanOrEqual(6);
      }
    }
  });

  it("is the same for the same seed, and both teams in a match get it slot by slot", () => {
    expect(pickLineup(mulberry32(7), "reef", 7)).toEqual(pickLineup(mulberry32(7), "reef", 7));
    const m = createMatch({ seed: 5, humanAnimal: "croc", perTeam: 8, duration: 60, flagsPerTeam: 5, world: "lava" });
    for (let i = 0; i < 8; i++) expect(m.players[8 + i].def.id).toBe(m.players[i].def.id);
    for (const p of m.players.slice(1)) if (p.def.id !== "croc") expect(worldFit(p.def, "lava")).toBeGreaterThanOrEqual(POOR_FIT);
  });

  it("each map has its own animals", () => {
    expect(whoPlays("home")).toBe("EVERYONE");
    // (And the snowmobile and the motorcycle, which go over the water.)
    expect(whoPlays("lagoon")).toBe("SWIMMERS & FLYERS + PENGUIN, PANTHER");
    // The Mech Frog swims, but it walks well enough for a map with no water.
    expect(whoPlays("dunes")).toBe("LAND & FLYERS + FROG");
    expect(allowedAnimals("lava")).not.toContain("shark");
    for (const world of WORLD_IDS) {
      // Every map has animals of every job, so a team is never short.
      const styles = new Set(allowedAnimals(world).map((id) => ANIMALS[id].style));
      for (const s of ["raider", "hunter", "guardian", "allrounder"] as const) expect(styles.has(s), `${world} ${s}`).toBe(true);
      for (const ids of lineups(world)) for (const id of ids) expect(allowedOn(id, world), `${world} ${id}`).toBe(true);
    }
  });

  it("a pick that can't play the map swaps for one that can, and the daily's animal always can", () => {
    expect(allowedPick("lion", "lagoon")).not.toBe("lion");
    expect(allowedOn(allowedPick("lion", "lagoon"), "lagoon")).toBe(true);
    expect(allowedPick("penguin", "home")).toBe("penguin");
    const m = createMatch({ seed: 2, humanAnimal: "wolf", perTeam: 4, duration: 60, flagsPerTeam: 5, world: "lagoon" });
    for (const p of m.players) expect(allowedOn(p.def.id, "lagoon"), p.def.id).toBe(true);
    for (let d = 0; d < 400; d++) {
      const day = dailyFor(new Date(2026, 10, 1 + d, 12));
      expect(allowedOn(day.animal, day.world), `${day.key} ${day.world} ${day.animal}`).toBe(true);
    }
  });
});

describe("team roles stay balanced", () => {
  const count = (ids: string[], role: string) => ids.filter((id) => roleOf(ANIMALS[id]) === role).length;
  const roles = [...new Set(Object.values(ANIMALS).map((d) => roleOf(d)).filter((r): r is string => !!r))];

  it("gives each team its set number of healers and no role past its cap, whatever you pick", () => {
    for (const world of WORLD_IDS) {
      const medicOk = allowedOn("axolotl", world);
      for (const size of [4, 8, 16, 32]) {
        for (const first of ["lion", "axolotl", "mammoth", "raven"]) {
          if (!allowedOn(first, world)) continue;
          for (let seed = 1; seed <= 12; seed++) {
            const ids = teamLineup(mulberry32(seed), world, size, new Map([[0, first]]));
            expect(count(ids, "healer"), `${world} ${size} ${first}`).toBe(medicOk ? healersFor(size) : 0);
            for (const role of roles) expect(count(ids, role), `${world} ${size} ${role}`).toBeLessThanOrEqual(roleCap(role, size));
          }
        }
      }
    }
  });

  it("caps match the plan: a healer in four to eleven, one more every eight, one in five of any ability", () => {
    expect([1, 3, 4, 11, 12, 16, 128].map((n) => healersFor(n))).toEqual([0, 0, 1, 1, 2, 2, 16]);
    expect(healersFor(128, healerEvery("conquest"))).toBe(14);
    expect(roleCap("roar", 4)).toBe(1);
    expect(roleCap("roar", 16)).toBe(4);
    expect(roleOf(ANIMALS.axolotl)).toBe("healer");
    expect(roleOf(ANIMALS.panther)).toBe("stickybomb");
    expect(roleOf(ANIMALS.croc)).toBeNull();
  });

  it("both sides of a match get the same healers and roles", () => {
    for (const mode of ["capture", "deathmatch", "conquest"] as const) {
      const m = createMatch({ seed: 11, humanAnimal: "axolotl", perTeam: 16, duration: 60, flagsPerTeam: 1, mode, world: "home" });
      const team = (t: number) => m.players.filter((p) => p.team === t).map((p) => p.def.id);
      for (const role of roles) expect(count(team(0), role), `${mode} ${role}`).toBe(count(team(1), role));
      expect(count(team(0), "healer")).toBe(healersFor(16, healerEvery(mode)));
    }
  });
});
