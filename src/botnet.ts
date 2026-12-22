/**
 * Per-bot Dual Residual Neural Network engine:
 *  1) Tactical Combat & Movement MLP (20 -> 12 tanh -> 9 tanh)
 *  2) Strategic Macro MLP (12 -> 8 tanh -> 9 tanh)
 *  3) Rolling Opponent Habit Estimator (tracks active rival rush, strafe, and jump/ability tendencies)
 *  4) Live In-Match Eligibility-Trace Learning (output-layer residual weight updates with gentle L2 decay)
 *  5) Proximity-Tiered LOD Scheduler (full-rate near players, staggered midfield/far for 64v64 & 128v128)
 *
 * Pure TypeScript, zero external dependencies, deterministic, NaN-proof, and plain-JSON serializable
 * so match save/restore replays bit-for-bit identically.
 */
import { BASE_NET_WEIGHTS, S_HID, S_IN, S_OUT, T_HID, T_IN, T_OUT, type NeuralBaseWeights } from "./botnet-weights";

export { S_HID, S_IN, S_OUT, T_HID, T_IN, T_OUT, BASE_NET_WEIGHTS, type NeuralBaseWeights };

/** Tactical output indices (each bounded in [-1, 1]). */
export const TOUT = {
  STRAFE_AMP: 0,
  JUKE_FLIP: 1,
  RANGE_SHIFT: 2,
  AGGRO_PUSH: 3,
  DODGE_URGE: 4,
  FIRE_TEMPO: 5,
  SPECIAL_URGE: 6,
  ITEM_URGE: 7,
  AIM_DISCIPLINE: 8,
} as const;

/** Strategic output indices (each bounded in [-1, 1]). */
export const SOUT = {
  STANCE_ATTACK: 0,
  STANCE_DEFEND: 1,
  STANCE_SKIRMISH: 2,
  STANCE_SUPPORT: 3,
  GOAL_PUSH: 4,
  GOAL_DEFEND: 5,
  GOAL_HUNT: 6,
  GOAL_PEEL: 7,
  GOAL_FLANK: 8,
} as const;

export interface BotNetPersonality {
  archetype: string;
  tier: string;
  aggression: number;
  boldness: number;
  flankDrive: number;
  objectiveFocus: number;
  independence: number;
}

/**
 * Per-bot neural state stored inside BotMind. All plain numbers & arrays so
 * JSON.stringify / cloneBotMind / restoreMatch preserve exact learning state.
 */
export interface BotNet {
  /** Tactical output-layer residual weight deltas (T_OUT * T_HID = 108), clamped to [-1.2, 1.2]. */
  tW: number[];
  /** Tactical output-layer residual bias deltas (T_OUT = 9), clamped to [-0.8, 0.8]. */
  tB: number[];
  /** Running eligibility trace of tactical hidden activations (T_HID = 12). */
  tE: number[];
  /** Running trace of tactical outputs (T_OUT = 9) for reward-modulated Hebbian/REINFORCE updates. */
  tA: number[];
  /** Cached latest tactical outputs (T_OUT = 9), reused cleanly between LOD ticks. */
  tOut: number[];

  /** Strategic output-layer residual weight deltas (S_OUT * S_HID = 72), clamped to [-1.2, 1.2]. */
  sW: number[];
  /** Strategic output-layer residual bias deltas (S_OUT = 9), clamped to [-0.8, 0.8]. */
  sB: number[];
  /** Last strategic hidden activations (S_HID = 8) for respawn & objective learning. */
  sH: number[];
  /** Cached latest strategic outputs (S_OUT = 9). */
  sOut: number[];

  /** Rolling opponent habit estimates: [rushAggro, strafeWeave, jumpAbility] in [-1, 1]. */
  habit: [number, number, number];
  /** Rival id currently observed for habit tracking (-1 if none). */
  habitId: number;
  habitLastX: number;
  habitLastZ: number;
  habitLastD: number;
  habitLastT: number;

  /** Proximity-LOD timer accumulator (seconds until next tactical inference). */
  lodCd: number;
  /** Cooldown before next mid-duel feint strafe flip (seconds). */
  jukeCd: number;
  /** Timer tracking active dodge survival to reward clean evasions. */
  dodgeWatchT: number;
  /** Count of live online weight updates performed this match. */
  updates: number;
  /** Running average reward baseline (reduces variance of live policy updates). */
  rewardAvg: number;
  /** Evaluation counter (useful for LOD verification & telemetry-free testing). */
  evals: number;
}

export interface TacticalSensors {
  hpRatio: number; // 0..1
  foeDist: number; // meters (Infinity if no foe)
  foeHpRatio: number; // 0..1
  foeCos: number; // -1..1 (1 = straight ahead)
  foeSin: number; // -1..1 (+ right, - left)
  foeClosing: number; // m/s (+ approaching, - retreating)
  foeCarrying: boolean;
  foeDiving: boolean;
  foeAir: boolean;
  selfCarrying: boolean;
  nearAllies: number;
  nearEnemies: number;
  threatShot: boolean;
  pressed: boolean;
  covered: boolean;
  hasCoverNearby: boolean;
  specialReady: boolean;
  hasItem: boolean;
  isFlyer: boolean;
  isWater: boolean;
  weaponKind: "short" | "mid" | "long";
  momentum: number; // -1..1
}

export interface StrategicSensors {
  lead: number; // -1..1
  late: number; // 0..1
  control: number; // -1..1
  fights: number; // -1..1
  form: number; // -1..1
  enemyAir: number; // 0..1
  enemyWater: number; // 0..1
  enemyHeavy: number; // 0..1
  humanThreat: number; // -1..1
  momentum: number; // -1..1
}

/** Optional runtime override used ONLY by the headless self-play trainer to benchmark candidate weights. */
let activeBaseWeights: NeuralBaseWeights = BASE_NET_WEIGHTS;
let teamBaseWeights: [NeuralBaseWeights | null, NeuralBaseWeights | null] = [null, null];
let teamNeuralEnabled: [boolean, boolean] = [true, true];

export function setActiveBaseWeights(weights: NeuralBaseWeights | null): void {
  activeBaseWeights = weights ?? BASE_NET_WEIGHTS;
}

/** Allow A/B head-to-head self-play trials where team 0 and team 1 run different weight sets. */
export function setTeamBaseWeights(team: 0 | 1, weights: NeuralBaseWeights | null): void {
  teamBaseWeights[team] = weights;
}

/** Allow clean A/B self-play & tests comparing neural-enhanced bots against the exact baseline AI. */
export function setTeamNeuralEnabled(team: 0 | 1, enabled: boolean): void {
  teamNeuralEnabled[team] = enabled;
}

export function isTeamNeuralEnabled(team: number): boolean {
  if (team === 0) return teamNeuralEnabled[0];
  if (team === 1) return teamNeuralEnabled[1];
  return true;
}

export function getBaseWeightsForTeam(team?: number): NeuralBaseWeights {
  if (team === 0 && teamBaseWeights[0]) return teamBaseWeights[0];
  if (team === 1 && teamBaseWeights[1]) return teamBaseWeights[1];
  return activeBaseWeights;
}

// Reusable scratch buffers (zero per-tick heap allocations on the hot combat path).
const _tIn = new Float64Array(T_IN);
const _tHid = new Float64Array(T_HID);
const _sIn = new Float64Array(S_IN);
const _sHid = new Float64Array(S_HID);

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v) || v === 0) return 0;
  return v < lo ? lo : v > hi ? hi : v;
}

function safeTanh(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.tanh(v);
}

/** Learning rate scaled by lobby skill tier so aces adapt swiftly while rookies learn gently. */
export function tierLearningRate(tier: string): number {
  if (tier === "ace") return 0.095;
  if (tier === "veteran") return 0.075;
  if (tier === "rookie") return 0.035;
  return 0.055;
}

/** Create a fresh, personality-seeded BotNet for one bot at match start (deterministic via `rand`). */
export function createBotNet(p: BotNetPersonality, rand: () => number): BotNet {
  const tW = new Array<number>(T_OUT * T_HID);
  const tB = new Array<number>(T_OUT).fill(0);
  const sW = new Array<number>(S_OUT * S_HID);
  const sB = new Array<number>(S_OUT).fill(0);

  // Small deterministic personality spread around the pre-trained base weights
  // so no two bots play identically, even on the exact same animal.
  const spread = p.tier === "rookie" ? 0.14 : p.tier === "ace" ? 0.06 : 0.09;
  for (let i = 0; i < tW.length; i++) tW[i] = Math.round((rand() - 0.5) * 2 * spread * 1000) / 1000 || 0;
  for (let i = 0; i < sW.length; i++) sW[i] = Math.round((rand() - 0.5) * 2 * spread * 1000) / 1000 || 0;

  // Personality-consistent initial output biases (amplifies existing archetype flavor)
  tB[TOUT.AGGRO_PUSH] = clamp((p.aggression - 0.55) * 0.28 + (p.boldness - 0.55) * 0.2, -0.35, 0.35);
  tB[TOUT.RANGE_SHIFT] = clamp((0.55 - p.boldness) * 0.25, -0.3, 0.3);
  tB[TOUT.STRAFE_AMP] = clamp((p.flankDrive - 0.45) * 0.22, -0.25, 0.25);
  tB[TOUT.AIM_DISCIPLINE] = p.tier === "ace" ? 0.18 : p.tier === "veteran" ? 0.08 : p.tier === "rookie" ? -0.12 : 0;

  sB[SOUT.GOAL_PUSH] = clamp((p.objectiveFocus - 0.55) * 0.25, -0.3, 0.3);
  sB[SOUT.GOAL_DEFEND] = clamp((0.55 - p.aggression) * 0.22, -0.3, 0.3);
  sB[SOUT.GOAL_HUNT] = clamp((p.aggression - 0.55) * 0.28, -0.3, 0.3);
  sB[SOUT.GOAL_PEEL] = clamp((0.55 - p.independence) * 0.25, -0.3, 0.3);
  sB[SOUT.GOAL_FLANK] = clamp((p.flankDrive - 0.5) * 0.28, -0.3, 0.3);

  return {
    tW,
    tB,
    tE: new Array<number>(T_HID).fill(0),
    tA: new Array<number>(T_OUT).fill(0),
    tOut: new Array<number>(T_OUT).fill(0),
    sW,
    sB,
    sH: new Array<number>(S_HID).fill(0),
    sOut: new Array<number>(S_OUT).fill(0),
    habit: [0, 0, 0],
    habitId: -1,
    habitLastX: 0,
    habitLastZ: 0,
    habitLastD: 0,
    habitLastT: 0,
    lodCd: rand() * 0.16,
    jukeCd: rand() * 0.8,
    dodgeWatchT: 0,
    updates: 0,
    rewardAvg: 0,
    evals: 0,
  };
}

/** Deep-clone a BotNet for exact matchState / restoreMatch determinism. */
export function cloneBotNet(n: BotNet): BotNet {
  return {
    tW: [...n.tW],
    tB: [...n.tB],
    tE: [...n.tE],
    tA: [...n.tA],
    tOut: [...n.tOut],
    sW: [...n.sW],
    sB: [...n.sB],
    sH: [...n.sH],
    sOut: [...n.sOut],
    habit: [n.habit[0], n.habit[1], n.habit[2]],
    habitId: n.habitId,
    habitLastX: n.habitLastX,
    habitLastZ: n.habitLastZ,
    habitLastD: n.habitLastD,
    habitLastT: n.habitLastT,
    lodCd: n.lodCd,
    jukeCd: n.jukeCd,
    dodgeWatchT: n.dodgeWatchT,
    updates: n.updates,
    rewardAvg: n.rewardAvg,
    evals: n.evals,
  };
}

/** Advance internal cooldowns & gentle eligibility-trace decay. */
export function stepBotNet(net: BotNet, dt: number): void {
  if (net.lodCd > 0) net.lodCd = Math.max(0, net.lodCd - dt);
  if (net.jukeCd > 0) net.jukeCd = Math.max(0, net.jukeCd - dt);
  // Decay eligibility traces gently over ~2.2 seconds so rewards credit recent combat actions.
  const decay = Math.max(0, 1 - dt * 0.45);
  for (let i = 0; i < T_HID; i++) net.tE[i] *= decay;
  for (let i = 0; i < T_OUT; i++) net.tA[i] *= decay;
}

/**
 * Proximity-tiered LOD interval (seconds between Tactical Net forward passes):
 *  - Small/medium matches (totalPlayers <= 32): full rate (~12.5 Hz)
 *  - Large matches (64v64 / 128v128):
 *      <= 55m from any human player: full rate (0.08s)
 *      55m..110m midfield: half rate (0.20s)
 *      > 110m far across map: staggered low rate (0.42s)
 */
export function tacticalLodInterval(totalPlayers: number, nearestHumanDistSq: number): number {
  if (totalPlayers <= 32) return 0.08;
  if (nearestHumanDistSq <= 55 * 55) return 0.08;
  if (nearestHumanDistSq <= 110 * 110) return 0.2;
  return 0.42;
}

/**
 * Observe the currently engaged rival to build a rolling habit profile:
 *  - habit[0]: rush / close-in aggression (-1 kiting/retreating .. +1 rushing straight in)
 *  - habit[1]: lateral strafe/weave intensity (-1 moving straight .. +1 heavy strafing)
 *  - habit[2]: jump / aerial / ability usage frequency (-1 grounded/steady .. +1 jumpy/ability-heavy)
 */
export function observeRivalHabit(
  net: BotNet,
  rivalId: number,
  selfX: number,
  selfZ: number,
  rivalX: number,
  rivalZ: number,
  rivalAirborneOrAbility: boolean,
  timeNow: number,
): void {
  if (rivalId < 0) return;
  const dist = Math.hypot(rivalX - selfX, rivalZ - selfZ);
  if (net.habitId !== rivalId || timeNow - net.habitLastT > 2.5 || timeNow <= net.habitLastT) {
    // Switching rival: blend old habit slightly toward neutral so adaptation carries partial general awareness
    if (net.habitId !== rivalId) {
      net.habit[0] *= 0.4;
      net.habit[1] *= 0.4;
      net.habit[2] *= 0.4;
    }
    net.habitId = rivalId;
    net.habitLastX = rivalX;
    net.habitLastZ = rivalZ;
    net.habitLastD = dist;
    net.habitLastT = timeNow;
    return;
  }
  const dt = timeNow - net.habitLastT;
  if (dt < 0.07) return;
  const mvX = rivalX - net.habitLastX;
  const mvZ = rivalZ - net.habitLastZ;
  const speed = Math.hypot(mvX, mvZ) / dt;
  const closingRate = (net.habitLastD - dist) / dt; // + = rushing closer
  const rushSample = clamp(closingRate / 8, -1, 1);

  // Measure perpendicular (strafe) component relative to line between self and rival
  let strafeSample = -0.3;
  if (dist > 0.5 && speed > 0.6) {
    const rx = (rivalX - selfX) / dist;
    const rz = (rivalZ - selfZ) / dist;
    const lateral = Math.abs(mvX * -rz + mvZ * rx) / dt;
    strafeSample = clamp((lateral / Math.max(2.5, speed)) * 2 - 0.8, -1, 1);
  }
  const jumpSample = rivalAirborneOrAbility ? 1 : -0.35;

  const alpha = clamp(dt * 1.4, 0.08, 0.35);
  net.habit[0] = clamp(net.habit[0] + (rushSample - net.habit[0]) * alpha, -1, 1);
  net.habit[1] = clamp(net.habit[1] + (strafeSample - net.habit[1]) * alpha, -1, 1);
  net.habit[2] = clamp(net.habit[2] + (jumpSample - net.habit[2]) * alpha, -1, 1);

  net.habitLastX = rivalX;
  net.habitLastZ = rivalZ;
  net.habitLastD = dist;
  net.habitLastT = timeNow;
}

/**
 * Forward pass of the Tactical Combat & Movement MLP (20 -> 12 -> 9).
 * Updates `net.tOut` and refreshes eligibility traces `net.tE` / `net.tA` in place (zero allocations).
 */
export function evalTacticalNet(net: BotNet, s: TacticalSensors, team?: number): readonly number[] {
  const base = getBaseWeightsForTeam(team);
  const hasFoe = Number.isFinite(s.foeDist) && s.foeDist < 999;

  _tIn[0] = clamp(s.hpRatio * 2 - 1, -1, 1);
  _tIn[1] = hasFoe ? clamp(1 - s.foeDist / 22, -1, 1) : -1;
  _tIn[2] = hasFoe ? clamp(s.foeHpRatio * 2 - 1, -1, 1) : 0;
  _tIn[3] = hasFoe ? clamp(s.foeCos, -1, 1) : 0;
  _tIn[4] = hasFoe ? clamp(s.foeSin, -1, 1) : 0;
  _tIn[5] = hasFoe ? clamp(s.foeClosing / 10, -1, 1) : 0;
  _tIn[6] = hasFoe && s.foeCarrying ? 1 : -1;
  _tIn[7] = hasFoe ? (s.foeDiving ? -1 : s.foeAir ? 1 : 0) : 0;
  _tIn[8] = s.selfCarrying ? 1 : -1;
  _tIn[9] = clamp((s.nearAllies - s.nearEnemies) / 4, -1, 1);
  _tIn[10] = s.threatShot ? 1 : s.pressed ? 0.5 : -1;
  _tIn[11] = s.covered ? 1 : s.hasCoverNearby ? 0.35 : -0.5;
  _tIn[12] = s.specialReady ? 1 : -1;
  _tIn[13] = s.hasItem ? 1 : -1;
  _tIn[14] = s.isFlyer ? 1 : s.isWater ? -1 : 0;
  _tIn[15] = s.weaponKind === "short" ? -1 : s.weaponKind === "long" ? 1 : 0;
  _tIn[16] = clamp(s.momentum, -1, 1);
  _tIn[17] = clamp(net.habit[0], -1, 1);
  _tIn[18] = clamp(net.habit[1], -1, 1);
  _tIn[19] = clamp(net.habit[2], -1, 1);

  const tW1 = base.tW1;
  const tB1 = base.tB1;
  for (let h = 0; h < T_HID; h++) {
    let sum = tB1[h];
    const row = h * T_IN;
    for (let i = 0; i < T_IN; i++) sum += tW1[row + i] * _tIn[i];
    const act = safeTanh(sum);
    _tHid[h] = act;
    // Update eligibility trace (EMA so recent active features stay credited for ~1.5s)
    net.tE[h] = clamp(net.tE[h] * 0.65 + act * 0.35, -1, 1);
  }

  const tW2 = base.tW2;
  const tB2 = base.tB2;
  const dW = net.tW;
  const dB = net.tB;
  for (let o = 0; o < T_OUT; o++) {
    let sum = tB2[o] + dB[o];
    const row = o * T_HID;
    for (let h = 0; h < T_HID; h++) {
      sum += (tW2[row + h] + dW[row + h]) * _tHid[h];
    }
    const y = safeTanh(sum);
    net.tOut[o] = y;
    net.tA[o] = clamp(net.tA[o] * 0.65 + y * 0.35, -1, 1);
  }

  net.evals++;
  return net.tOut;
}

/**
 * Forward pass of the Strategic Macro MLP (12 -> 8 -> 9).
 * Computes both 4 stance residual logits (sOut[0..3]) and 5 live goal-category biases (sOut[4..8]).
 */
export function evalStrategicNet(net: BotNet, s: StrategicSensors, team?: number): readonly number[] {
  const base = getBaseWeightsForTeam(team);
  const lead = clamp(s.lead, -1, 1);
  const late = clamp(s.late, 0, 1);

  _sIn[0] = lead;
  _sIn[1] = late;
  _sIn[2] = clamp(s.control, -1, 1);
  _sIn[3] = clamp(s.fights, -1, 1);
  _sIn[4] = clamp(s.form, -1, 1);
  _sIn[5] = Math.max(0, lead) * late;
  _sIn[6] = Math.max(0, -lead) * late;
  _sIn[7] = clamp(s.enemyAir, 0, 1);
  _sIn[8] = clamp(s.enemyWater, 0, 1);
  _sIn[9] = clamp(s.enemyHeavy, 0, 1);
  _sIn[10] = clamp(s.humanThreat, -1, 1);
  _sIn[11] = clamp(s.momentum, -1, 1);

  const sW1 = base.sW1;
  const sB1 = base.sB1;
  for (let h = 0; h < S_HID; h++) {
    let sum = sB1[h];
    const row = h * S_IN;
    for (let i = 0; i < S_IN; i++) sum += sW1[row + i] * _sIn[i];
    const act = safeTanh(sum);
    _sHid[h] = act;
    net.sH[h] = act;
  }

  const sW2 = base.sW2;
  const sB2 = base.sB2;
  const dW = net.sW;
  const dB = net.sB;
  for (let o = 0; o < S_OUT; o++) {
    let sum = sB2[o] + dB[o];
    const row = o * S_HID;
    for (let h = 0; h < S_HID; h++) {
      sum += (sW2[row + h] + dW[row + h]) * _sHid[h];
    }
    net.sOut[o] = safeTanh(sum);
  }

  return net.sOut;
}

/**
 * Live in-match learning for the Tactical Net using reward-modulated eligibility traces.
 * Positive rewards reinforce the recent hidden->output pathways; negative rewards push
 * away from them so the bot shifts spacing, strafing, dodge timing, or aggression mid-match.
 */
export function learnTactical(net: BotNet, reward: number, tier: string, tacticsScale = 1): void {
  const r = clamp(reward, -1, 1);
  if (Math.abs(r) < 0.01) return;
  const lr = tierLearningRate(tier) * clamp(0.4 + tacticsScale * 0.6, 0.3, 1.15);
  // Advantage relative to running reward baseline reduces variance while preserving strong event signal
  const adv = clamp(r - net.rewardAvg * 0.35, -1, 1);
  net.rewardAvg = clamp(net.rewardAvg + (r - net.rewardAvg) * 0.12, -1, 1);

  const dW = net.tW;
  const dB = net.tB;
  const tE = net.tE;
  const tA = net.tA;
  const l2 = 0.992; // gentle pull back toward pre-trained self-play weights prevents drift

  for (let o = 0; o < T_OUT; o++) {
    const ao = tA[o];
    const gradBias = lr * adv * ao * 0.35;
    dB[o] = clamp(dB[o] * l2 + gradBias, -0.75, 0.75);
    const row = o * T_HID;
    const scale = lr * adv * ao;
    for (let h = 0; h < T_HID; h++) {
      dW[row + h] = clamp(dW[row + h] * l2 + scale * tE[h], -1.15, 1.15);
    }
  }
  net.updates++;
}

/**
 * Live in-match learning for the Strategic Net on respawn / objective swings.
 */
export function learnStrategic(net: BotNet, reward: number, tier: string, tacticsScale = 1): void {
  const r = clamp(reward, -1, 1);
  if (Math.abs(r) < 0.01) return;
  const lr = tierLearningRate(tier) * 1.15 * clamp(0.4 + tacticsScale * 0.6, 0.3, 1.15);
  const dW = net.sW;
  const dB = net.sB;
  const sH = net.sH;
  const sOut = net.sOut;
  const l2 = 0.985;

  for (let o = 0; o < S_OUT; o++) {
    const ao = sOut[o];
    dB[o] = clamp(dB[o] * l2 + lr * r * ao * 0.3, -0.7, 0.7);
    const row = o * S_HID;
    const scale = lr * r * ao;
    for (let h = 0; h < S_HID; h++) {
      dW[row + h] = clamp(dW[row + h] * l2 + scale * sH[h], -1.15, 1.15);
    }
  }
  net.updates++;
}

/**
 * Translate Strategic MLP goal outputs (sOut[4..8]) + Tactical aggro/push output into a
 * bounded residual score bias for a `cpuGoal` option tag. Never overrides critical tags
 * like `revive`, `humanPing`, `carry`, or `tend`.
 */
export function neuralGoalBias(net: BotNet, tag: string, hpRatio: number, netScale: number): number {
  if (tag === "revive" || tag === "humanPing" || tag === "carry" || tag === "tend") return 0;
  const s = net.sOut;
  const t = net.tOut;
  const scale = clamp(netScale, 0.25, 1.15);
  let bias = 0;

  if (tag === "steal" || tag === "attack" || tag === "cap" || tag.startsWith("cap_") || tag === "bombrun" || tag === "volley") {
    bias = s[SOUT.GOAL_PUSH] * 9.5 + t[TOUT.AGGRO_PUSH] * 3.0;
  } else if (tag === "guard" || tag === "defend" || tag.startsWith("defend_") || tag === "save" || tag === "intercept" || tag === "unplant") {
    bias = s[SOUT.GOAL_DEFEND] * 9.5 - t[TOUT.AGGRO_PUSH] * 2.0;
  } else if (tag === "chase" || tag === "fight" || tag === "hunt" || tag === "shore" || tag === "nemesis" || tag === "trade") {
    bias = s[SOUT.GOAL_HUNT] * 9.0 + t[TOUT.AGGRO_PUSH] * 4.5;
  } else if (tag === "escort" || tag === "wingman" || tag === "help" || tag === "regroup" || tag.startsWith("stage")) {
    bias = s[SOUT.GOAL_PEEL] * 9.0 + (hpRatio < 0.55 ? 2.5 : 0);
  } else if (tag === "retreat") {
    // Low aggroPush encourages timely tactical disengages when hurt
    bias = -t[TOUT.AGGRO_PUSH] * 8.5 + (hpRatio < 0.45 ? s[SOUT.GOAL_PEEL] * 3.5 : 0);
  } else if (tag === "station" || tag === "ambush" || tag === "pocket" || tag.startsWith("flank_") || tag === "prize") {
    bias = s[SOUT.GOAL_FLANK] * 8.5;
  }
  return clamp(bias * scale, -14, 14);
}
