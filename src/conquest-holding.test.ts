/**
 * Whether CPUs leave a quiet Conquest point to one or two, over 32 matches of 16 a side. In a file of its own because Vitest
 * runs files side by side, and one file with every long test in it held up the whole run.
 */
import { describe, expect, it } from "vitest";
import { NO_INPUT, STEP, createMatch, step } from "./sim";

/** One turn of the event loop between matches, or Vitest reports "Timeout calling onTaskUpdate" (see test-setup.ts). */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("team plans and specialties", () => {
  it("in Conquest one or two hold a point nobody is attacking, and the rest move on to where the fight is", async () => {
    let onPoint = 0;
    let idle = 0;
    // One match lands anywhere from 3% to 41%, so take enough for the share to mean something: 32 (it was 3 till the
    // Mech Frog, whose line-ups put seeds 1-3 at 21%, then 16 till the Stealth Eagle's cloak, which put 1-16 at 20.3%;
    // 1-64 make 17.7% with the cloak and 18.4% without).
    for (let seed = 1; seed <= 32; seed++) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 16, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "home" });
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        if (i % 30 || i < 10 / STEP) continue;
        for (const p of m.players) {
          if (p.out > 0) continue;
          const cf = m.controlFlags.find((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.capRadius);
          if (!cf) continue;
          onPoint++;
          const rivals = m.players.some((r) => r.team !== p.team && r.out <= 0 && Math.hypot(r.x - cf.x, r.z - cf.z) < cf.capRadius + 25);
          if (cf.owner === p.team && !cf.contested && !rivals) idle++;
        }
      }
      await breathe();
    }
    // Before, a third of the time an animal spent on a point was on one of its own that nobody was attacking.
    expect(idle / onPoint).toBeLessThan(0.2);
  }, 400_000);
});
