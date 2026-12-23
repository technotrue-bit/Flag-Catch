/**
 * Whether the difficulty levels play as named, over 128 full matches. In a file of its own because Vitest runs files
 * side by side, and one file with every long test in it held up the whole run.
 */
import { describe, expect, it } from "vitest";
import { type Difficulty, NO_INPUT, createMatch, step } from "./sim";

const opts = { seed: 3, humanAnimal: "lion", perTeam: 4, duration: 60, flagsPerTeam: 5 };

/** One turn of the event loop between matches, or Vitest reports "Timeout calling onTaskUpdate" (see test-setup.ts). */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("CPU brains and difficulty", () => {
  it("harder rivals win more against the same teammates", async () => {
    const margin = async (difficulty: Difficulty) => {
      let total = 0;
      // A match ends a capture or two either way, so it takes a good few for the difference to show through: 64, so
      // the line ups the seeds give (which change whenever a rider is added) even out (Devin's call, PR #69).
      for (let seed = 1; seed <= 64; seed++) {
        const m = createMatch({ ...opts, seed, perTeam: 8, duration: 120, difficulty });
        m.players[0].cpu = true;
        while (!m.over) step(m, NO_INPUT);
        total += m.scores[0] - m.scores[1];
        await breathe();
      }
      return total;
    };
    const easy = await margin("easy");
    const hard = await margin("hard");
    expect(easy).toBeGreaterThan(0);
    expect(easy).toBeGreaterThan(hard + 4);
  }, 600_000); // Full matches; the neural bot brain (botnet.ts) made each one about a third slower.
});
