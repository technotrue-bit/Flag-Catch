import { performance } from "node:perf_hooks";
import { NO_INPUT, createMatch, step } from "../src/sim";

interface Case {
  name: string;
  opts: Parameters<typeof createMatch>[0];
}

const CASES: readonly Case[] = [
  {
    name: "conquest 128v128 timberlands",
    opts: { seed: 42, humanAnimal: "lion", perTeam: 128, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "timberlands" },
  },
  {
    name: "horde 32v500 home",
    opts: {
      seed: 42,
      humanAnimal: "lion",
      perTeam: 32,
      duration: 1800,
      flagsPerTeam: 1,
      mode: "horde",
      world: "home",
      horde: { maxWaves: 50, teamSize: 32, enemyCap: 500 },
    },
  },
];

const STEPS = 1800;

for (const c of CASES) {
  const m = createMatch(c.opts);
  const times = new Float64Array(STEPS);
  for (let i = 0; i < STEPS; i++) {
    const t0 = performance.now();
    step(m, NO_INPUT);
    times[i] = performance.now() - t0;
  }
  times.sort();
  const mean = times.reduce((a, b) => a + b, 0) / STEPS;
  const p99 = times[Math.min(STEPS - 1, Math.floor(STEPS * 0.99))];
  console.log(`${c.name}: mean=${mean.toFixed(3)}ms p99=${p99.toFixed(3)}ms`);
}
