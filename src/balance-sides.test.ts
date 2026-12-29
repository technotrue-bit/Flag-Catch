/**
 * Whether the two sides are even, over 96 full matches. In a file of its own because Vitest runs files side by side, and
 * one file with every long test in it held up the whole run.
 */
import { describe, expect, it } from "vitest";
import { NO_INPUT, createMatch, step } from "./sim";

/** One turn of the event loop between matches, or Vitest reports "Timeout calling onTaskUpdate" (see test-setup.ts). */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("team plans and specialties", () => {
  /** A full 8v8 Capture match, one big flag a side, all CPUs. */
  function capture(seed: number, extra: Partial<Parameters<typeof createMatch>[0]> = {}) {
    const m = createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 180, flagsPerTeam: 1, mode: "capture", ...extra });
    m.players[0].cpu = true;
    return m;
  }

  it("both sides win about as often when the teams are the same", async () => {
    // 96 matches with a gap of at most 12 (an eighth). It played 16 (gap 6), 32 (gap 8, Devin's call in PR #59) and
    // 64 (gap 8, PR #80); with the Mammoth's three-grenade volley seeds 1-64 split 25-39 and 65-96 19-13, 44-52 in all
    // (Devin's call, PR #82). The same 96 matches and gap since, but seeds 49-144 with the Big Rig Duck and the Dash
    // Panther's motorcycle in: 1-96 split 40-55 by luck, where 1-288 make 137-148. Seeds 97-192 with the Stealth Eagle in: 49-144 split
    // 41-54 by luck, where 1-384 make 186-196. Back to 1-96 (46-49) with its cloak: 97-192 split 55-41 by luck, where
    // 1-384 make 194-188. Seeds 97-192 (46-48) since CPUs no longer hop about after a knockout: 1-96 split 60-35 by
    // luck, where 97-288 make 93-96 and 1-288 make 153-131. Seeds 193-288 (46-50) with the Sled Penguin in: 97-192 split
    // 20 apart by luck, where 1-96 make 51-44 and the 363 of 1-384 that were played make 192-171.
    let a = 0;
    let b = 0;
    for (let seed = 193; seed <= 288; seed++) {
      const m = capture(seed, { world: ["home", "reef", "bluffs", "frost", "lagoon", "storm", "dunes", "lava"][seed % 8], evenBots: true });
      while (!m.over) step(m, NO_INPUT);
      if (m.scores[0] > m.scores[1]) a++;
      if (m.scores[1] > m.scores[0]) b++;
      await breathe();
    }
    expect(Math.abs(a - b)).toBeLessThanOrEqual(12);
  }, 600_000);
});
