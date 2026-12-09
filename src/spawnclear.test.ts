import { describe, expect, it } from "vitest";
import { type Mode, createMatch, startSpot } from "./sim";
import { HERO_TREE_CLEAR, clearOfSpawns, heroBaseTreeSpots, respawnRing, spawnKeepouts } from "./spawnclear";

const MODES: Mode[] = ["capture", "hoard", "deathmatch", "horde", "conquest"];

describe("scenery stays off start spots", () => {
  it("the big Christmas tree by each base never stands where you start", () => {
    for (const mode of MODES) {
      for (const perTeam of [4, 8, 32]) {
        const m = createMatch({ seed: 1, humanAnimal: "lion", perTeam, duration: 240, flagsPerTeam: 1, mode, world: "home" });
        const keep = spawnKeepouts(m);
        const me = m.players[m.localPlayerId];
        for (let bi = 0; bi < m.bases.length; bi++) {
          const spots = heroBaseTreeSpots(m, bi, keep);
          expect(spots.length, `${mode} ${perTeam} base ${bi}`).toBeGreaterThan(0);
          for (const [x, z] of spots) {
            expect(Math.hypot(x - me.x, z - me.z), `${mode} ${perTeam}`).toBeGreaterThanOrEqual(HERO_TREE_CLEAR);
            // Off the respawn ring too (respawns land respawnRing out from the base's middle).
            const b = m.bases[bi];
            expect(Math.hypot(x - b.x, z - b.z) - respawnRing(m)).toBeGreaterThanOrEqual(HERO_TREE_CLEAR - 1e-6);
          }
        }
      }
    }
  });

  it("used to: the tree's old spot sat on the first start spot", () => {
    // The old placement (baseRadius + 5.6 out, on the base's outer side), kept here to show what was wrong.
    const m = createMatch({ seed: 1, humanAnimal: "lion", perTeam: 8, duration: 240, flagsPerTeam: 1, mode: "capture", world: "home" });
    const b = m.bases[0];
    const ang = Math.atan2(-b.x, -b.z) + Math.PI;
    const old = [b.x + Math.cos(ang) * (m.baseRadius + 5.6), b.z - Math.sin(ang) * (m.baseRadius + 5.6)];
    expect(clearOfSpawns(spawnKeepouts(m), old[0], old[1], HERO_TREE_CLEAR)).toBe(false);
  });

  it("keeps every human's spot and each team's first start spots", () => {
    const m = createMatch({ seed: 3, humanAnimal: "lion", perTeam: 8, duration: 240, flagsPerTeam: 1, mode: "capture", world: "home" });
    const keep = spawnKeepouts(m);
    const me = m.players[0];
    expect(clearOfSpawns(keep, me.x, me.z, 0.5)).toBe(false);
    const [sx, sz] = startSpot(m.bases[1], 0, m.baseRadius, -1);
    expect(clearOfSpawns(keep, sx, sz, 0.5)).toBe(false);
    expect(clearOfSpawns(keep, 0, 0, 3)).toBe(true);
  });
});
