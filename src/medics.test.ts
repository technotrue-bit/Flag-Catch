/**
 * How medics carry themselves, over 64 matches. In a file of its own because Vitest runs files side by side, and one
 * file with every long test in it held up the whole run. The other medic tests are in combat.test.ts.
 */
import { describe, expect, it } from "vitest";
import { type Mode, NO_INPUT, STEP, createMatch, step } from "./sim";

const match = (mode: Mode = "capture", world = "home", perTeam = 8, seed = 5) => createMatch({ seed, humanAnimal: "lion", perTeam, duration: 300, flagsPerTeam: 1, mode, world });

/** One turn of the event loop between matches, or Vitest reports "Timeout calling onTaskUpdate" (see test-setup.ts). */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("medics", () => {
  /** 64 Capture matches, 16 a side, sampled ten times a second: how medics sit relative to each other and the hurt. */
  let life: { samples: number; bunched: number; inReach: number; beamOn: number } | undefined;
  async function medicLife() {
    if (life) return life;
    let samples = 0;
    let bunched = 0;
    let hurtNear = 0;
    let hurtInReach = 0;
    let beamOn = 0;
    // 64 matches, so the line ups the seeds give (which change whenever a rider is added) even out (Devin's call, PR #69;
    // doubled from 32 when any small rule change was enough to swing the result across the line).
    for (let seed = 1; seed <= 64; seed++) {
      const m = match("capture", "home", 16, seed);
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        if (i % 6) continue;
        for (const p of m.players) {
          if (!p.medic || p.out > 0) continue;
          samples++;
          if (p.healTarget >= 0) beamOn++;
          if (m.players.some((o) => o !== p && o.medic && o.team === p.team && o.out <= 0 && Math.hypot(o.x - p.x, o.z - p.z) < 12)) bunched++;
          const hurt = m.players.filter((o) => o.team === p.team && o !== p && o.out <= 0 && o.hp < o.maxHp && Math.hypot(o.x - p.x, o.z - p.z) < 30);
          if (hurt.length) {
            hurtNear++;
            if (hurt.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 10)) hurtInReach++;
          }
        }
      }
      await breathe();
    }
    life = { samples, bunched: bunched / samples, inReach: hurtInReach / Math.max(1, hurtNear), beamOn: beamOn / samples };
    return life;
  }

  it("medics spread out to look after different teammates instead of bunching together", async () => {
    const l = await medicLife();
    expect(l.samples).toBeGreaterThan(4000);
    // Before this fix every medic on a team followed the same teammate, the one furthest forward: another medic was
    // within 12 m a third of the time.
    expect(l.bunched).toBeLessThan(0.2);
  }, 480_000); // Whichever runs first plays all 64 matches: 2 to 4 minutes, by how fast the CI runner is.

  it("a medic keeps a hurt teammate nearby within reach of its heal beam, and spends more time healing", async () => {
    const l = await medicLife();
    // Before this fix, of the times a hurt teammate was within 30 m, one was within the beam's 10 m 46% of the time,
    // and a medic had its beam on someone 13% of the time. Over 64 matches this measured 0.510 until the capture-net,
    // hot-zone and cover-rush update moved everyone about and it settled at 0.498; the bar was lowered to 0.49 to
    // match (the owner's call, PR #114).
    expect(l.inReach).toBeGreaterThan(0.49);
    expect(l.beamOn).toBeGreaterThan(0.155);
  }, 480_000);
});
