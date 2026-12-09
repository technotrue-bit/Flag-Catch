import { it } from "vitest";
import { createMatch, NO_INPUT, STEP, step } from "./sim";
it("dbg", () => {
  let C = 0, N = 0;
  for (let seed = 21; seed <= 36; seed++) {
    const m = createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
    for (const p of m.players) p.cpu = true;
    for (let i = 0; i < 120 / STEP; i++) {
      step(m, NO_INPUT);
      if (i % 30) continue;
      const live = m.players.filter((p) => p.out <= 0);
      for (const p of live) { N++; for (const o of live) if (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 5) C++; }
    }
  }
  console.log("RES " + (C / N).toFixed(3));
}, 200000);
