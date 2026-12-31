/**
 * Whether CPUs go in on a Conquest point together, over 40 matches of 16 a side. In a file of its own because Vitest
 * runs files side by side, and one file with every long test in it held up the whole run.
 */
import { describe, expect, it } from "vitest";
import { NO_INPUT, STEP, createMatch, step } from "./sim";

/** One turn of the event loop between matches, or Vitest reports "Timeout calling onTaskUpdate" (see test-setup.ts). */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("team plans and specialties", () => {
  it("in Conquest, pushers meet short of the point they're after and go in on it together", async () => {
    let attacks = 0;
    let alone = 0;
    let waves = 0;
    // 40 matches: eight at a time land anywhere from 0.61 to 0.71.
    for (let seed = 1; seed <= 40; seed++) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 16, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "home" });
      for (const p of m.players) p.cpu = true;
      const on = m.players.map(() => new Set<number>());
      const was = m.brains.map((b) => b.wave);
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        m.brains.forEach((b, t) => {
          if (was[t] === "gather" && b.wave === "go" && (b.pushCf ?? -1) >= 0) waves++;
          was[t] = b.wave;
        });
        if (i % 12) continue;
        for (const p of m.players) {
          if (p.out > 0) {
            on[p.id].clear();
            continue;
          }
          for (const cf of m.controlFlags) {
            const d = Math.hypot(p.x - cf.x, p.z - cf.z);
            if (d > cf.capRadius + 4) on[p.id].delete(cf.id);
            if (d > cf.capRadius || on[p.id].has(cf.id)) continue;
            on[p.id].add(cf.id);
            // Stepping onto a point not theirs that it was going for: is anyone of its team with it?
            if (cf.owner === p.team || !p.goalTag.endsWith(`_${cf.id}`) || p.goalTag.startsWith("defend")) continue;
            attacks++;
            if (!m.players.some((t) => t !== p && t.team === p.team && t.out <= 0 && Math.hypot(t.x - p.x, t.z - p.z) < 15)) alone++;
          }
        }
      }
      await breathe();
    }
    expect(waves).toBeGreaterThan(100);
    // Before, three in four went in on their own.
    expect(alone / attacks).toBeLessThan(0.68);
  }, 600_000);
});
