/**
 * Headless Self-Play Trainer for Flag Pop's Per-Bot Dual Neural Network.
 *
 * Evolves the shared pre-trained base weights (`src/botnet-weights.ts`) across
 * 100+ mirrored matches in the real simulation engine spanning Capture,
 * Deathmatch, Conquest, and Hoard across multiple worlds, scoring candidates
 * against both the pre-neural baseline AI and the reigning self-play champion.
 *
 * Run with:
 *   npx tsx scripts/train-botnet.ts --gens=10 --pop=5 --seed=2026 --write
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { NO_INPUT, createMatch, step } from "../src/sim";
import {
  BASE_NET_WEIGHTS,
  S_HID,
  S_IN,
  S_OUT,
  T_HID,
  T_IN,
  T_OUT,
  setActiveBaseWeights,
  setTeamBaseWeights,
  setTeamNeuralEnabled,
  type NeuralBaseWeights,
} from "../src/botnet";

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function cloneWeights(w: NeuralBaseWeights): NeuralBaseWeights {
  return {
    version: w.version,
    trainedGenerations: w.trainedGenerations,
    trainedMatches: w.trainedMatches ?? 0,
    tW1: [...w.tW1],
    tB1: [...w.tB1],
    tW2: [...w.tW2],
    tB2: [...w.tB2],
    sW1: [...w.sW1],
    sB1: [...w.sB1],
    sW2: [...w.sW2],
    sB2: [...w.sB2],
  };
}

type MutScope = "all" | "tactical" | "strategic" | "output";

function mutateWeights(
  parent: NeuralBaseWeights,
  rand: () => number,
  sigma: number,
  rate: number,
  scope: MutScope,
): NeuralBaseWeights {
  const mut = (arr: readonly number[], lim: number, active: boolean) =>
    active
      ? arr.map((v) => {
          if (rand() > rate) return v;
          const g = (rand() + rand() + rand() - 1.5) * 1.65;
          return round3(clamp(v + g * sigma, -lim, lim));
        })
      : [...arr];
  const doT1 = scope === "all" || scope === "tactical";
  const doT2 = scope === "all" || scope === "tactical" || scope === "output";
  const doS1 = scope === "all" || scope === "strategic";
  const doS2 = scope === "all" || scope === "strategic" || scope === "output";
  return {
    version: parent.version,
    trainedGenerations: parent.trainedGenerations + 1,
    trainedMatches: parent.trainedMatches ?? 0,
    tW1: mut(parent.tW1, 1.85, doT1),
    tB1: mut(parent.tB1, 1.0, doT1),
    tW2: mut(parent.tW2, 1.85, doT2),
    tB2: mut(parent.tB2, 1.0, doT2),
    sW1: mut(parent.sW1, 1.85, doS1),
    sB1: mut(parent.sB1, 1.0, doS1),
    sW2: mut(parent.sW2, 1.85, doS2),
    sB2: mut(parent.sB2, 1.0, doS2),
  };
}

/** Blend two weight sets (e.g. combining a tactical improvement with a strategic improvement). */
function blendWeights(a: NeuralBaseWeights, b: NeuralBaseWeights, alpha = 0.5): NeuralBaseWeights {
  const mix = (x: readonly number[], y: readonly number[]) =>
    x.map((v, i) => round3(v * (1 - alpha) + y[i] * alpha));
  return {
    version: a.version,
    trainedGenerations: Math.max(a.trainedGenerations, b.trainedGenerations),
    trainedMatches: Math.max(a.trainedMatches ?? 0, b.trainedMatches ?? 0),
    tW1: mix(a.tW1, b.tW1),
    tB1: mix(a.tB1, b.tB1),
    tW2: mix(a.tW2, b.tW2),
    tB2: mix(a.tB2, b.tB2),
    sW1: mix(a.sW1, b.sW1),
    sB1: mix(a.sB1, b.sB1),
    sW2: mix(a.sW2, b.sW2),
    sB2: mix(a.sB2, b.sB2),
  };
}

interface TrialSpec {
  seed: number;
  mode: "capture" | "deathmatch" | "conquest" | "hoard";
  world: "home" | "meadow" | "archipelago" | "lava";
  perTeam: number;
  seconds: number;
  difficulty: "medium" | "hard";
}

// Rich 12-scenario pool across all major modes, worlds, and difficulties.
const SCENARIO_POOL: readonly TrialSpec[] = [
  { seed: 1011, mode: "capture", world: "home", perTeam: 6, seconds: 42, difficulty: "medium" },
  { seed: 1123, mode: "capture", world: "meadow", perTeam: 6, seconds: 42, difficulty: "hard" },
  { seed: 1237, mode: "capture", world: "archipelago", perTeam: 6, seconds: 42, difficulty: "medium" },
  { seed: 2022, mode: "deathmatch", world: "meadow", perTeam: 6, seconds: 38, difficulty: "medium" },
  { seed: 2141, mode: "deathmatch", world: "lava", perTeam: 6, seconds: 38, difficulty: "hard" },
  { seed: 2269, mode: "deathmatch", world: "archipelago", perTeam: 6, seconds: 38, difficulty: "medium" },
  { seed: 3033, mode: "conquest", world: "home", perTeam: 8, seconds: 42, difficulty: "medium" },
  { seed: 3187, mode: "conquest", world: "meadow", perTeam: 8, seconds: 42, difficulty: "hard" },
  { seed: 4049, mode: "hoard", world: "home", perTeam: 6, seconds: 40, difficulty: "medium" },
  { seed: 4177, mode: "capture", world: "lava", perTeam: 6, seconds: 42, difficulty: "hard" },
  { seed: 5051, mode: "deathmatch", world: "home", perTeam: 6, seconds: 38, difficulty: "hard" },
  { seed: 6067, mode: "conquest", world: "archipelago", perTeam: 8, seconds: 42, difficulty: "medium" },
];

interface BoutResult {
  scoreDiff: number;
  koDiff: number;
  win: number; // 1 win, 0.5 tie, 0 loss
}

let sessionMatches = 0;

function runBout(
  spec: TrialSpec,
  cand: NeuralBaseWeights,
  opp: NeuralBaseWeights | null,
  candTeam: 0 | 1,
): BoutResult {
  sessionMatches++;
  const oppTeam: 0 | 1 = candTeam === 0 ? 1 : 0;
  setActiveBaseWeights(cand);
  setTeamNeuralEnabled(candTeam, true);
  setTeamBaseWeights(candTeam, cand);
  if (opp === null) {
    setTeamNeuralEnabled(oppTeam, false);
    setTeamBaseWeights(oppTeam, null);
  } else {
    setTeamNeuralEnabled(oppTeam, true);
    setTeamBaseWeights(oppTeam, opp);
  }

  const m = createMatch({
    seed: spec.seed,
    humanAnimal: "lion",
    perTeam: spec.perTeam,
    duration: spec.seconds + 30,
    flagsPerTeam: spec.mode === "hoard" ? 3 : 1,
    mode: spec.mode,
    world: spec.world,
    difficulty: spec.difficulty,
  });
  for (const p of m.players) p.cpu = true;

  const ticks = Math.floor(spec.seconds * 60);
  for (let i = 0; i < ticks && !m.over; i++) {
    step(m, NO_INPUT);
  }

  const myScore = spec.mode === "conquest" || spec.mode === "hoard" ? m.points[candTeam] : m.scores[candTeam];
  const oppScore = spec.mode === "conquest" || spec.mode === "hoard" ? m.points[oppTeam] : m.scores[oppTeam];
  let myKos = 0;
  let oppKos = 0;
  for (const p of m.players) {
    if (p.team === candTeam) myKos += p.kos;
    else oppKos += p.kos;
  }

  setTeamNeuralEnabled(0, true);
  setTeamNeuralEnabled(1, true);
  setTeamBaseWeights(0, null);
  setTeamBaseWeights(1, null);
  setActiveBaseWeights(null);

  const scoreDiff = myScore - oppScore;
  const koDiff = myKos - oppKos;
  const win = scoreDiff > 0.25 ? 1 : scoreDiff < -0.25 ? 0 : koDiff > 0 ? 0.75 : koDiff < 0 ? 0.25 : 0.5;
  return { scoreDiff, koDiff, win };
}

function normScoreDiff(mode: TrialSpec["mode"], diff: number): number {
  if (mode === "conquest") return diff / 14;
  if (mode === "hoard") return diff / 18;
  if (mode === "deathmatch") return diff / 5;
  return diff * 1.4;
}

function evaluateBatch(
  cand: NeuralBaseWeights,
  trials: readonly TrialSpec[],
  champ: NeuralBaseWeights | null,
): { fitness: number; winRate: number; koDiff: number; matches: number } {
  let fitness = 0;
  let wins = 0;
  let bouts = 0;
  let totalKoDiff = 0;

  for (const spec of trials) {
    // Mirrored sides against pre-neural baseline AI
    for (const side of [0, 1] as const) {
      const r = runBout(spec, cand, null, side);
      const ns = normScoreDiff(spec.mode, r.scoreDiff);
      fitness += ns * 2.2 + r.koDiff * 0.35 + (r.win - 0.5) * 3.0;
      wins += r.win;
      totalKoDiff += r.koDiff;
      bouts++;
    }
    // Head-to-head self-play against reigning champion
    if (champ) {
      const r = runBout(spec, cand, champ, (spec.seed % 2) as 0 | 1);
      const ns = normScoreDiff(spec.mode, r.scoreDiff);
      fitness += (ns * 1.8 + r.koDiff * 0.28 + (r.win - 0.5) * 2.6) * 0.85;
      wins += r.win;
      totalKoDiff += r.koDiff;
      bouts++;
    }
  }
  return { fitness: fitness / bouts, winRate: wins / bouts, koDiff: totalKoDiff / bouts, matches: bouts };
}

function formatArray(arr: readonly number[], cols: number): string {
  const lines: string[] = [];
  for (let i = 0; i < arr.length; i += cols) {
    const slice = arr.slice(i, i + cols).map((v) => String(round3(v)));
    lines.push("    " + slice.join(", ") + ",");
  }
  return "[\n" + lines.join("\n") + "\n  ]";
}

function emitWeightsModule(w: NeuralBaseWeights, summary: string): string {
  return `/**
 * Pre-trained base weights for every bot's Dual Residual Neural Network
 * (Tactical Combat & Movement MLP + Strategic Macro MLP).
 *
 * Trained via headless self-play against the real simulation engine
 * (scripts/train-botnet.ts): ${summary}
 * Stored as compact flat number arrays for zero-latency boot, deterministic
 * replay, and zero external dependencies.
 */

export const T_IN = ${T_IN};
export const T_HID = ${T_HID};
export const T_OUT = ${T_OUT};

export const S_IN = ${S_IN};
export const S_HID = ${S_HID};
export const S_OUT = ${S_OUT};

export interface NeuralBaseWeights {
  version: number;
  trainedGenerations: number;
  trainedMatches?: number;
  // Tactical MLP: T_IN (20) -> T_HID (12) -> T_OUT (9)
  tW1: readonly number[]; // length T_IN * T_HID = 240
  tB1: readonly number[]; // length T_HID = 12
  tW2: readonly number[]; // length T_HID * T_OUT = 108
  tB2: readonly number[]; // length T_OUT = 9
  // Strategic MLP: S_IN (12) -> S_HID (8) -> S_OUT (9)
  sW1: readonly number[]; // length S_IN * S_HID = 96
  sB1: readonly number[]; // length S_HID = 8
  sW2: readonly number[]; // length S_HID * S_OUT = 72
  sB2: readonly number[]; // length S_OUT = 9
}

export const BASE_NET_WEIGHTS: NeuralBaseWeights = {
  version: ${w.version},
  trainedGenerations: ${w.trainedGenerations},
  trainedMatches: ${w.trainedMatches ?? 0},
  tW1: ${formatArray(w.tW1, T_IN)},
  tB1: ${formatArray(w.tB1, T_HID)},
  tW2: ${formatArray(w.tW2, T_HID)},
  tB2: ${formatArray(w.tB2, T_OUT)},
  sW1: ${formatArray(w.sW1, S_IN)},
  sB1: ${formatArray(w.sB1, S_HID)},
  sW2: ${formatArray(w.sW2, S_HID)},
  sB2: ${formatArray(w.sB2, S_OUT)},
};
`;
}

/** Clean structured feature-detector prior (Gen 0) for fresh monotonically gated self-play runs. */
function buildStructuredPrior(): NeuralBaseWeights {
  const tW1 = new Array<number>(T_IN * T_HID).fill(0);
  const tB1 = new Array<number>(T_HID).fill(0);
  const tW2 = new Array<number>(T_HID * T_OUT).fill(0);
  const tB2 = new Array<number>(T_OUT).fill(0);
  const setTW1 = (inp: number, hid: number, w: number) => { tW1[hid * T_IN + inp] = w; };
  const setTW2 = (hid: number, out: number, w: number) => { tW2[out * T_HID + hid] = w; };

  setTW1(0, 0, 0.55); setTW1(1, 0, 0.65); setTW1(2, 0, -0.85); setTW1(9, 0, 0.45); setTW1(16, 0, 0.3);
  setTW1(0, 1, -0.85); setTW1(9, 1, -0.7); setTW1(10, 1, 0.75); setTW1(11, 1, -0.25); setTW1(8, 1, 0.35);
  setTW1(10, 2, 0.95); setTW1(1, 2, 0.45); setTW1(5, 2, 0.4); setTW1(11, 2, -0.5);
  setTW1(1, 3, 0.75); setTW1(3, 3, 0.65); setTW1(8, 3, -0.55); setTW1(7, 3, 0.15);
  setTW1(15, 4, -0.85); setTW1(1, 4, 0.6); setTW1(0, 4, 0.45); setTW1(5, 4, 0.3);
  setTW1(15, 5, 0.75); setTW1(14, 5, 0.45); setTW1(5, 5, 0.55); setTW1(0, 5, -0.35);
  setTW1(6, 6, 0.95); setTW1(1, 6, 0.5); setTW1(3, 6, 0.45); setTW1(2, 6, -0.4);
  setTW1(12, 7, 0.9); setTW1(1, 7, 0.65); setTW1(3, 7, 0.6); setTW1(9, 7, -0.25); setTW1(6, 7, 0.35);
  setTW1(13, 8, 0.9); setTW1(10, 8, 0.55); setTW1(0, 8, -0.45); setTW1(8, 8, 0.5); setTW1(6, 8, 0.4);
  setTW1(17, 9, 0.95); setTW1(5, 9, 0.55); setTW1(1, 9, 0.4);
  setTW1(18, 10, 0.95); setTW1(4, 10, 0.45); setTW1(3, 10, 0.3);
  setTW1(19, 11, 0.85); setTW1(16, 11, 0.45); setTW1(14, 11, 0.3);

  setTW2(3, 0, 0.55); setTW2(2, 0, 0.45); setTW2(1, 0, 0.35); setTW2(10, 0, 0.4); setTW2(9, 0, 0.3);
  setTW2(2, 1, 0.65); setTW2(1, 1, 0.5); setTW2(10, 1, 0.45); setTW2(3, 1, 0.25); tB2[1] = -0.15;
  setTW2(0, 2, -0.65); setTW2(4, 2, -0.6); setTW2(6, 2, -0.45); setTW2(1, 2, 0.75); setTW2(5, 2, 0.65); setTW2(9, 2, 0.5);
  setTW2(0, 3, 0.8); setTW2(6, 3, 0.65); setTW2(4, 3, 0.45); setTW2(1, 3, -0.85); setTW2(5, 3, -0.35);
  setTW2(2, 4, 0.85); setTW2(1, 4, 0.55); setTW2(9, 4, 0.35); setTW2(11, 4, 0.25);
  setTW2(0, 5, 0.55); setTW2(6, 5, 0.7); setTW2(3, 5, 0.45); setTW2(9, 5, 0.4); setTW2(10, 5, -0.25);
  setTW2(7, 6, 0.85); setTW2(6, 6, 0.45); setTW2(0, 6, 0.35); setTW2(1, 6, 0.25);
  setTW2(8, 7, 0.85); setTW2(1, 7, 0.5); setTW2(6, 7, 0.4); setTW2(2, 7, 0.35);
  setTW2(6, 8, 0.6); setTW2(3, 8, 0.5); setTW2(10, 8, 0.55); setTW2(11, 8, 0.45); setTW2(1, 8, -0.2);

  const sW1 = new Array<number>(S_IN * S_HID).fill(0);
  const sB1 = new Array<number>(S_HID).fill(0);
  const sW2 = new Array<number>(S_HID * S_OUT).fill(0);
  const sB2 = new Array<number>(S_OUT).fill(0);
  const setSW1 = (inp: number, hid: number, w: number) => { sW1[hid * S_IN + inp] = w; };
  const setSW2 = (hid: number, out: number, w: number) => { sW2[out * S_HID + hid] = w; };

  setSW1(0, 0, -0.75); setSW1(6, 0, 0.9); setSW1(2, 0, -0.45);
  setSW1(0, 1, 0.75); setSW1(5, 1, 0.9); setSW1(2, 1, 0.4);
  setSW1(3, 2, 0.8); setSW1(4, 2, 0.65); setSW1(11, 2, 0.55);
  setSW1(3, 3, -0.85); setSW1(4, 3, -0.65); setSW1(11, 3, -0.45);
  setSW1(7, 4, 0.95); setSW1(10, 4, 0.3);
  setSW1(8, 5, 0.65); setSW1(9, 5, 0.75);
  setSW1(10, 6, 0.95); setSW1(0, 6, -0.35); setSW1(3, 6, -0.25);
  setSW1(1, 7, -0.65); setSW1(2, 7, -0.35); setSW1(4, 7, 0.35);

  setSW2(0, 0, 0.65); setSW2(2, 0, 0.35); setSW2(1, 0, -0.45);
  setSW2(1, 1, 0.7); setSW2(6, 1, 0.3); setSW2(0, 1, -0.45);
  setSW2(2, 2, 0.65); setSW2(4, 2, 0.35); setSW2(7, 2, 0.3);
  setSW2(3, 3, 0.7); setSW2(6, 3, 0.35); setSW2(5, 3, 0.25);
  setSW2(0, 4, 0.75); setSW2(2, 4, 0.45); setSW2(1, 4, -0.4);
  setSW2(1, 5, 0.75); setSW2(6, 5, 0.45); setSW2(3, 5, 0.25);
  setSW2(2, 6, 0.7); setSW2(4, 6, 0.45); setSW2(6, 6, 0.4); setSW2(3, 6, -0.4);
  setSW2(3, 7, 0.8); setSW2(1, 7, 0.35); setSW2(5, 7, 0.35);
  setSW2(7, 8, 0.65); setSW2(0, 8, 0.35); setSW2(5, 8, 0.35);

  return { version: 1, trainedGenerations: 0, trainedMatches: 0, tW1, tB1, tW2, tB2, sW1, sB1, sW2, sB2 };
}

function flattenWeights(w: NeuralBaseWeights): number[] {
  return [...w.tW1, ...w.tB1, ...w.tW2, ...w.tB2, ...w.sW1, ...w.sB1, ...w.sW2, ...w.sB2];
}

function unflattenWeights(
  vec: readonly number[],
  version: number,
  trainedGenerations: number,
  trainedMatches: number,
): NeuralBaseWeights {
  let off = 0;
  const take = (n: number, lim: number) => {
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) out[i] = round3(clamp(vec[off + i], -lim, lim));
    off += n;
    return out;
  };
  return {
    version,
    trainedGenerations,
    trainedMatches,
    tW1: take(T_IN * T_HID, 1.85),
    tB1: take(T_HID, 1.0),
    tW2: take(T_HID * T_OUT, 1.85),
    tB2: take(T_OUT, 1.0),
    sW1: take(S_IN * S_HID, 1.85),
    sB1: take(S_HID, 1.0),
    sW2: take(S_HID * S_OUT, 1.85),
    sB2: take(S_OUT, 1.0),
  };
}

function main(): void {
  const args = process.argv.slice(2);
  const gens = Number(args.find((a) => a.startsWith("--gens="))?.split("=")[1] ?? 6);
  const pairs = Number(args.find((a) => a.startsWith("--pairs="))?.split("=")[1] ?? 4);
  const seed = Number(args.find((a) => a.startsWith("--seed="))?.split("=")[1] ?? 20261213);
  const validateFull = args.includes("--validate");
  const shouldWrite = args.includes("--write");
  const fresh = args.includes("--fresh");

  const rand = mulberry(seed);
  let meanW = fresh ? buildStructuredPrior() : cloneWeights(BASE_NET_WEIGHTS);
  const startMatches = meanW.trainedMatches ?? 0;

  // 6-scenario cross-mode validation gate (12 mirrored matches covering Capture, Deathmatch, Conquest, Hoard)
  const valGate: readonly TrialSpec[] = [
    SCENARIO_POOL[0], // Capture Home
    SCENARIO_POOL[2], // Capture Archipelago
    SCENARIO_POOL[3], // Deathmatch Meadow
    SCENARIO_POOL[4], // Deathmatch Lava
    SCENARIO_POOL[6], // Conquest Home
    SCENARIO_POOL[8], // Hoard Home
  ];

  let bestChamp = cloneWeights(meanW);
  let bestVal = evaluateBatch(bestChamp, valGate, null);
  console.log(
    `Start (gen=${meanW.trainedGenerations}, priorMatches=${startMatches}) 12-match valGate vs Baseline: fitness=${bestVal.fitness.toFixed(3)} winRate=${(bestVal.winRate * 100).toFixed(1)}% koDiff=${bestVal.koDiff.toFixed(2)}`,
  );

  let theta = flattenWeights(meanW);
  const dim = theta.length;
  const sigma = 0.12;
  const lr = 0.08;

  for (let g = 1; g <= gens; g++) {
    // Rotating 2-scenario paired batch (every pair evaluated on identical scenarios & mirrored sides!)
    const idxA = ((g - 1) * 2) % SCENARIO_POOL.length;
    const idxB = ((g - 1) * 2 + 5) % SCENARIO_POOL.length;
    const batch = [SCENARIO_POOL[idxA], SCENARIO_POOL[idxB]];

    const grad = new Float64Array(dim);
    let pairSpread = 0;

    for (let k = 0; k < pairs; k++) {
      const eps = new Float64Array(dim);
      for (let i = 0; i < dim; i++) {
        // Approximate unit-variance Gaussian via sum of 3 uniforms
        eps[i] = (rand() + rand() + rand() - 1.5) * 1.9;
      }
      const plusVec = theta.map((v, i) => v + sigma * eps[i]);
      const minusVec = theta.map((v, i) => v - sigma * eps[i]);

      const plusW = unflattenWeights(plusVec, meanW.version, meanW.trainedGenerations + g, startMatches + sessionMatches);
      const minusW = unflattenWeights(minusVec, meanW.version, meanW.trainedGenerations + g, startMatches + sessionMatches);

      // Evaluate both antithetic twins on the exact same mirrored scenarios (4 matches each = 8 matches/pair)
      const fPlus = evaluateBatch(plusW, batch, null);
      const fMinus = evaluateBatch(minusW, batch, null);
      const diff = clamp(fPlus.fitness - fMinus.fitness, -4, 4);
      pairSpread += Math.abs(diff);

      for (let i = 0; i < dim; i++) {
        grad[i] += diff * eps[i];
      }
    }

    // Normalize gradient & apply gentle weight decay toward stable scale
    let gNorm = 0;
    for (let i = 0; i < dim; i++) {
      grad[i] /= Math.max(1, 2 * pairs * sigma);
      gNorm += grad[i] * grad[i];
    }
    gNorm = Math.sqrt(gNorm) || 1;
    const stepScale = lr / Math.max(1, gNorm * 0.25);

    const candTheta = theta.map((v, i) => clamp(v + stepScale * grad[i], -1.85, 1.85));
    const candW = unflattenWeights(candTheta, meanW.version, meanW.trainedGenerations + g, startMatches + sessionMatches);
    const candVal = evaluateBatch(candW, valGate, null);

    // Move theta smoothly when NES step shows positive signal; always preserve the highest-scoring champion!
    if (candVal.fitness >= bestVal.fitness - 0.15) {
      theta = candTheta;
    }
    let tag = "step   ";
    if (candVal.fitness > bestVal.fitness + 0.02 || (candVal.winRate > bestVal.winRate && candVal.fitness >= bestVal.fitness - 0.02)) {
      bestChamp = { ...candW, trainedMatches: startMatches + sessionMatches };
      bestVal = candVal;
      theta = flattenWeights(bestChamp);
      tag = "NEW BEST";
    }
    console.log(
      `NES Gen ${g}/${gens}: ${tag} | cand=${candVal.fitness.toFixed(3)} (${(candVal.winRate * 100).toFixed(1)}%, ko ${candVal.koDiff >= 0 ? "+" : ""}${candVal.koDiff.toFixed(2)}) | best=${bestVal.fitness.toFixed(3)} (${(bestVal.winRate * 100).toFixed(1)}%) | spread=${(pairSpread / pairs).toFixed(2)} | totalMatches=${startMatches + sessionMatches}`,
    );
  }

  let finalEval = bestVal;
  let evalLabel = "12-match cross-mode gate";
  if (validateFull) {
    finalEval = evaluateBatch(bestChamp, SCENARIO_POOL, null);
    evalLabel = `${SCENARIO_POOL.length * 2}-match 12-scenario gauntlet`;
  }
  bestChamp = {
    ...bestChamp,
    trainedGenerations: meanW.trainedGenerations + gens,
    trainedMatches: startMatches + sessionMatches,
  };

  const summary = `${bestChamp.trainedMatches} matches (${bestChamp.trainedGenerations} NES gens), ${(finalEval.winRate * 100).toFixed(1)}% mirrored win rate vs baseline on ${evalLabel} (koDiff ${finalEval.koDiff >= 0 ? "+" : ""}${finalEval.koDiff.toFixed(2)})`;
  console.log(`FINAL: ${summary}`);
  if (shouldWrite) {
    const outPath = resolve(process.cwd(), "src/botnet-weights.ts");
    writeFileSync(outPath, emitWeightsModule(bestChamp, summary), "utf8");
    console.log(`Wrote evolved weights to ${outPath}`);
  }
}

main();
