import { describe, expect, it } from "vitest";
import { HighlightRecorder, REPLAY_FRAMES, REPLAY_HZ, REPLAY_SECONDS } from "./podium-replay";
import { createMatch } from "./sim";

function makeMatch() {
  return createMatch({ seed: 11, humanAnimal: "lion", perTeam: 5, duration: 180, flagsPerTeam: 1, mode: "capture", world: "home" });
}

describe("Play of the Pop highlight recorder", () => {
  it("stays within a tiny fixed memory footprint (< 80 KB)", () => {
    const rec = new HighlightRecorder();
    expect(rec.memoryBytes).toBeGreaterThan(0);
    expect(rec.memoryBytes).toBeLessThan(80_000);
  });

  it("captures a 3-second highlight of the biggest multi-KO burst over a single KO", () => {
    const m = makeMatch();
    const rec = new HighlightRecorder();
    const dt = 1 / 60;
    const visTeam = (t: 0 | 1) => t;
    const resolveName = (id: number) => (id === 0 ? "YOU" : `Bot ${id}`);

    // 2 seconds of warm-up motion
    for (let i = 0; i < 120; i++) {
      m.players[0].x += 0.2;
      m.events.length = 0;
      rec.recordStep(m, dt, 0, visTeam, resolveName);
    }

    // Single KO by bot 1
    m.events.push({ kind: "pop", x: 10, y: 1, z: 10, player: 5, by: 1 });
    rec.recordStep(m, dt, 0, visTeam, resolveName);
    m.events.length = 0;
    for (let i = 0; i < 210; i++) {
      m.players[0].x += 0.2;
      rec.recordStep(m, dt, 0, visTeam, resolveName);
    }

    // Bigger highlight: Double KO by player 0 (YOU)
    m.events.push(
      { kind: "pop", x: 25, y: 1, z: 12, player: 6, by: 0 },
      { kind: "pop", x: 27, y: 1, z: 13, player: 7, by: 0 },
    );
    rec.recordStep(m, dt, 0, visTeam, resolveName);
    m.events.length = 0;
    for (let i = 0; i < 50; i++) {
      m.players[0].x += 0.15;
      rec.recordStep(m, dt, 0, visTeam, resolveName);
    }

    const clip = rec.snapshot(m, 0, visTeam, resolveName);
    expect(clip).not.toBeNull();
    expect(clip!.frameCount).toBe(REPLAY_FRAMES);
    expect(clip!.duration).toBeCloseTo(REPLAY_SECONDS, 2);
    expect(clip!.hz).toBe(REPLAY_HZ);
    expect(clip!.starId).toBe(0);
    expect(clip!.starName).toBe("YOU");
    expect(clip!.tag).toBe("DOUBLE POP!");
  });

  it("falls back cleanly to recent live motion when a match has zero events, and resets cleanly", () => {
    const m = makeMatch();
    const rec = new HighlightRecorder();
    const dt = 1 / 60;
    for (let i = 0; i < 90; i++) {
      m.players[0].z += 0.1;
      rec.recordStep(m, dt, 0, (t) => t, (id) => (id === 0 ? "YOU" : `Bot ${id}`));
    }
    const clip = rec.snapshot(m, 0, (t) => t, (id) => (id === 0 ? "YOU" : `Bot ${id}`));
    expect(clip).not.toBeNull();
    expect(clip!.frameCount).toBeGreaterThanOrEqual(20);
    expect(clip!.tag).toBe("MATCH REPLAY");

    rec.reset();
    expect(rec.snapshot(m, 0, (t) => t, () => "YOU")).toBeNull();
  });
});
