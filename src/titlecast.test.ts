import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS } from "./animals";
import { SUN_DIR } from "./atmos";
import { createMatch } from "./sim";
import { isWater, mapFor } from "./terrain";
import { titleCast, titleStage } from "./titlecast";

const demo = () =>
  createMatch({ seed: 3, humanAnimal: "lion", perTeam: 8, duration: 180, flagsPerTeam: 1, mode: "capture", map: mapFor(8), difficulty: "medium", world: "home" });

describe("the title screen's cast", () => {
  it("is three different animals, yours first, whichever you ride", () => {
    for (const id of ANIMAL_IDS) {
      const cast = titleCast(id);
      expect(cast[0]).toBe(id);
      expect(new Set(cast).size).toBe(3);
      for (const c of cast) expect(ANIMALS[c]).toBeTruthy();
    }
  });

  it("stands on dry ground scenery keeps off, with the camera dry and the sun on their faces", () => {
    const m = demo();
    const s = titleStage(m);
    expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1);
    expect(isWater(s.x, s.z)).toBe(false);
    expect(isWater(s.x + s.dx * 5.1, s.z + s.dz * 5.1)).toBe(false);
    // On the pad of your own base.
    const home = m.bases.find((b) => b.team === 0)!;
    expect(Math.hypot(s.x - home.x, s.z - home.z)).toBeLessThan(m.baseRadius);
    expect(s.dx * SUN_DIR.x + s.dz * SUN_DIR.z).toBeGreaterThan(0);
  });
});
