// Individual AI bot personality, memory, mood, and autonomous tactical decision-making.
// Pure, zero-dependency module with a private deterministic PRNG per bot so same-seed
// matches replay identically without perturbing the shared match RNG stream.

export type BotArchetype =
  | "rusher"
  | "brawler"
  | "flanker"
  | "tactician"
  | "opportunist"
  | "maverick";

export type BotMood = "steady" | "bold" | "cautious" | "vengeful" | "sneaky";

export type BotIntent =
  | "auto"
  | "push"
  | "flank"
  | "defend"
  | "hunt"
  | "scavenge"
  | "ambush";

export type ConquestRole = "defender" | "pusher" | "flanker" | "medic";

export interface BotMind {
  // Stable per-match individual personality traits
  archetype: BotArchetype;
  aggression: number; // 0.2..1.0 — preference for combat & chasing KOs
  boldness: number; // 0.2..1.0 — willingness to press forward / fight at lower HP
  flankDrive: number; // 0.05..1.0 — preference for wide flanks & off-angles
  itemGreed: number; // 0.1..1.0 — attraction to power-up stations & pickups
  objectiveFocus: number; // 0.25..1.0 — drive to capture/defend flags & goals
  independence: number; // 0.2..0.95 — likelihood to improvise away from team defaults
  preferredRange: number; // 4.6..11.4m — personal combat standoff distance
  strafeBias: number; // -1..1 — preferred duel circle-strafe direction & intensity
  ambushBias: number; // 0.05..1.0 — preference for cover/building ambushes
  triggerHappy: number; // 0.78..1.34 — firing cadence multiplier
  dodgeReflex: number; // 0.78..1.30 — dodge/juke frequency multiplier
  wanderAngle: number; // 0..2pi — unique movement weave phase
  laneWidth: number; // 0.52..0.84 — individualized flank corridor width factor

  // Dynamic per-bot tactical state & memory
  mood: BotMood;
  intent: BotIntent;
  intentTarget: number; // flag index, building index, or player id (-1 if none)
  intentTimer: number; // seconds until next independent plan re-evaluation
  flankSide: -1 | 1; // preferred flank side (adapts after being KO'd)
  grudgeId: number; // player id of rival who recently KO'd this bot (-1 if none)
  grudgeT: number; // seconds remaining on personal vendetta
  momentum: number; // -1..+1 confidence shift from recent KOs / downs
  streak: number; // consecutive KOs without being downed
  seed: number; // uint32 private PRNG state
}

export interface BotDecisionContext {
  mode: string;
  hpRatio: number;
  hasItem: boolean;
  nearEnemyDist: number;
  nearEnemies: number;
  nearAllies: number;
  grudgeAlive: boolean;
  grudgeDist: number;
  hasCoverNearby: boolean;
  flagCount: number;
  ownedFlags: number[];
  enemyFlags: number[];
  contestedFlags: number[];
  stationAvailable: boolean;
  isMedic: boolean;
}

const ARCHETYPES: readonly BotArchetype[] = [
  "rusher",
  "brawler",
  "flanker",
  "tactician",
  "opportunist",
  "maverick",
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Mix matchSeed and playerId into a well-distributed non-zero uint32 seed. */
function hashSeed(matchSeed: number, playerId: number): number {
  let h = (Math.imul(matchSeed | 0, 0x9e3779b1) ^ Math.imul((playerId + 1) | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h === 0 ? 0x6d2b79f5 : h;
}

/** Deterministic private PRNG step (xorshift32) returning [0, 1). */
export function mindRand(mind: BotMind): number {
  let x = mind.seed >>> 0;
  if (x === 0) x = 0x6d2b79f5;
  x ^= (x << 13) >>> 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  mind.seed = x >>> 0;
  return mind.seed / 0x100000000;
}

function randRange(mind: BotMind, lo: number, hi: number): number {
  return lo + mindRand(mind) * (hi - lo);
}

/** Roll a personality archetype with mild style flavor while keeping full individual variety. */
function pickArchetype(mind: BotMind, animalStyle: string): BotArchetype {
  const weights: Record<BotArchetype, number> = {
    rusher: 1.0,
    brawler: 1.0,
    flanker: 1.0,
    tactician: 1.0,
    opportunist: 1.0,
    maverick: 0.95,
  };
  if (animalStyle === "raider") {
    weights.rusher += 0.55;
    weights.flanker += 0.5;
  } else if (animalStyle === "guardian") {
    weights.tactician += 0.55;
    weights.brawler += 0.35;
  } else if (animalStyle === "scrapper") {
    weights.brawler += 0.6;
    weights.maverick += 0.35;
  } else if (animalStyle === "support") {
    weights.tactician += 0.45;
    weights.opportunist += 0.5;
  }
  let total = 0;
  for (const a of ARCHETYPES) total += weights[a];
  let r = mindRand(mind) * total;
  for (const a of ARCHETYPES) {
    r -= weights[a];
    if (r <= 0) return a;
  }
  return "maverick";
}

/** Create a unique autonomous BotMind for an individual player from matchSeed + playerId. */
export function createBotMind(
  matchSeed: number,
  playerId: number,
  animalStyle: string = "allround",
): BotMind {
  const mind: BotMind = {
    archetype: "maverick",
    aggression: 0.5,
    boldness: 0.5,
    flankDrive: 0.5,
    itemGreed: 0.5,
    objectiveFocus: 0.6,
    independence: 0.5,
    preferredRange: 7.5,
    strafeBias: 0,
    ambushBias: 0.35,
    triggerHappy: 1,
    dodgeReflex: 1,
    wanderAngle: 0,
    laneWidth: 0.68,
    mood: "steady",
    intent: "auto",
    intentTarget: -1,
    intentTimer: 1,
    flankSide: 1,
    grudgeId: -1,
    grudgeT: 0,
    momentum: 0,
    streak: 0,
    seed: hashSeed(matchSeed, playerId),
  };

  const arch = pickArchetype(mind, animalStyle);
  mind.archetype = arch;

  // Baseline continuous traits with wide individual spread
  let aggression = randRange(mind, 0.25, 0.85);
  let boldness = randRange(mind, 0.25, 0.85);
  let flankDrive = randRange(mind, 0.12, 0.82);
  let itemGreed = randRange(mind, 0.18, 0.82);
  let objectiveFocus = randRange(mind, 0.35, 0.88);
  let independence = randRange(mind, 0.28, 0.88);
  let preferredRange = randRange(mind, 5.2, 10.4);
  let ambushBias = randRange(mind, 0.12, 0.72);

  // Archetype bias (adds distinct flavor without locking every bot of an archetype into a clone)
  if (arch === "rusher") {
    objectiveFocus += 0.22;
    boldness += 0.18;
    preferredRange -= 1.0;
  } else if (arch === "brawler") {
    aggression += 0.24;
    boldness += 0.16;
    preferredRange -= 1.4;
    itemGreed -= 0.1;
  } else if (arch === "flanker") {
    flankDrive += 0.28;
    ambushBias += 0.16;
    independence += 0.14;
    preferredRange += 0.4;
  } else if (arch === "tactician") {
    objectiveFocus += 0.18;
    boldness -= 0.14;
    ambushBias += 0.14;
    preferredRange += 1.3;
  } else if (arch === "opportunist") {
    itemGreed += 0.26;
    flankDrive += 0.12;
    ambushBias += 0.15;
    preferredRange += 0.7;
  } else if (arch === "maverick") {
    independence += 0.22;
    aggression += randRange(mind, -0.15, 0.22);
    flankDrive += randRange(mind, -0.1, 0.25);
  }

  mind.aggression = clamp(aggression, 0.2, 1.0);
  mind.boldness = clamp(boldness, 0.2, 1.0);
  mind.flankDrive = clamp(flankDrive, 0.05, 1.0);
  mind.itemGreed = clamp(itemGreed, 0.1, 1.0);
  mind.objectiveFocus = clamp(objectiveFocus, 0.25, 1.0);
  mind.independence = clamp(independence, 0.2, 0.95);
  mind.preferredRange = clamp(preferredRange, 4.6, 11.4);
  mind.ambushBias = clamp(ambushBias, 0.05, 1.0);

  // Combat feel micro-traits
  const strafeDir = mindRand(mind) < 0.5 ? -1 : 1;
  mind.strafeBias = strafeDir * randRange(mind, 0.25, 1.0);
  mind.triggerHappy = randRange(mind, 0.78, 1.34);
  mind.dodgeReflex = randRange(mind, 0.78, 1.3);
  mind.wanderAngle = randRange(mind, 0, Math.PI * 2);
  mind.laneWidth = randRange(mind, 0.52, 0.84);
  mind.flankSide = mindRand(mind) < 0.5 ? -1 : 1;

  // Stagger initial decision timer so bots make independent choices asynchronously
  mind.intentTimer = randRange(mind, 0.4, 5.2);
  mind.mood = computeMood(mind);
  return mind;
}

export function cloneBotMind(mind: BotMind): BotMind {
  return { ...mind };
}

/** Derive the bot's live emotional/tactical mood from memory, momentum, and personality. */
export function computeMood(mind: BotMind): BotMood {
  if (mind.grudgeId >= 0 && mind.grudgeT > 0 && mind.aggression + mind.boldness > 0.85) {
    return "vengeful";
  }
  if (mind.momentum >= 0.32 || (mind.streak >= 2 && mind.boldness >= 0.45)) {
    return "bold";
  }
  if (mind.momentum <= -0.34 && mind.boldness < 0.72) {
    return "cautious";
  }
  if (mind.flankDrive + mind.ambushBias >= 1.25 && mind.momentum >= -0.15) {
    return "sneaky";
  }
  return "steady";
}

/** Advance timers and gently relax momentum back toward baseline. */
export function stepBotMind(mind: BotMind, dt: number): void {
  if (mind.intentTimer > 0) {
    mind.intentTimer = Math.max(0, mind.intentTimer - dt);
  }
  if (mind.grudgeT > 0) {
    mind.grudgeT = Math.max(0, mind.grudgeT - dt);
    if (mind.grudgeT <= 0) {
      mind.grudgeId = -1;
    }
  }
  if (mind.momentum > 0) {
    mind.momentum = Math.max(0, mind.momentum - dt * 0.018);
  } else if (mind.momentum < 0) {
    mind.momentum = Math.min(0, mind.momentum + dt * 0.022);
  }
  mind.mood = computeMood(mind);
}

/** Record that this bot scored a KO; boosts confidence and clears avenged grudge. */
export function onBotKo(mind: BotMind, victimId: number): void {
  mind.streak += 1;
  let boost = 0.34;
  if (mind.grudgeId >= 0 && victimId === mind.grudgeId) {
    mind.grudgeId = -1;
    mind.grudgeT = 0;
    boost += 0.22;
  }
  mind.momentum = clamp(mind.momentum + boost, -1, 1);
  // On a hot streak, shorten timer slightly to press advantage
  if (mind.streak >= 2 && mind.intentTimer > 2.5) {
    mind.intentTimer *= 0.7;
  }
  mind.mood = computeMood(mind);
}

/** Record that this bot was KO'd/downed; sets a vendetta, shifts side, and prompts a fresh tactic. */
export function onBotDowned(mind: BotMind, killerId: number): void {
  mind.streak = 0;
  mind.momentum = clamp(mind.momentum - 0.38, -1, 1);
  if (killerId >= 0) {
    mind.grudgeId = killerId;
    mind.grudgeT = randRange(mind, 15, 25);
  }
  // Adapt after getting beaten: usually switch flank side
  if (mindRand(mind) < 0.65) {
    mind.flankSide = mind.flankSide === 1 ? -1 : 1;
  }
  // Re-evaluate personal plan quickly after respawning
  mind.intentTimer = randRange(mind, 0.25, 1.1);
  mind.mood = computeMood(mind);
}

function pickFromArray(mind: BotMind, arr: number[]): number {
  if (arr.length === 0) return -1;
  return arr[Math.floor(mindRand(mind) * arr.length)]!;
}

/**
 * Independently choose this bot's personal tactical intent, target, flank side,
 * and next evaluation interval based on traits, mood, memory, and battlefield context.
 */
export function choosePersonalIntent(mind: BotMind, ctx: BotDecisionContext): BotIntent {
  const isConquest = ctx.mode === "conquest";
  const isDeathmatch = ctx.mode === "deathmatch" || ctx.mode === "horde";

  const wPush =
    (0.55 + mind.objectiveFocus * 1.1 + mind.boldness * 0.55) *
    (mind.archetype === "rusher" ? 1.35 : 1) *
    (mind.mood === "bold" ? 1.3 : mind.mood === "cautious" ? 0.68 : 1) *
    (isDeathmatch ? 0.35 : 1);

  const wFlank =
    (0.35 + mind.flankDrive * 1.35 + mind.independence * 0.45) *
    (mind.archetype === "flanker" ? 1.45 : 1) *
    (mind.mood === "sneaky" ? 1.35 : 1) *
    (ctx.flagCount > 0 || !isDeathmatch ? 1.1 : 0.75);

  const wDefend =
    (0.3 + mind.objectiveFocus * 0.85 + (1 - mind.aggression) * 0.55 + (1 - mind.boldness) * 0.4) *
    (mind.archetype === "tactician" ? 1.4 : 1) *
    (mind.mood === "cautious" ? 1.45 : 1) *
    (ctx.ownedFlags.length > 0 ? 1.25 : isConquest ? 0.4 : 0.7) *
    (ctx.contestedFlags.length > 0 ? 1.25 : 1) *
    (isDeathmatch ? 0.25 : 1);

  const grudgeBoost =
    ctx.grudgeAlive && ctx.grudgeDist < (isConquest || isDeathmatch ? 65 : 42)
      ? 1.45 + (mind.mood === "vengeful" ? 0.75 : 0)
      : 1;
  const wHunt =
    (0.3 + mind.aggression * 1.35 + mind.boldness * 0.35) *
    (mind.archetype === "brawler" ? 1.45 : 1) *
    (mind.mood === "vengeful" ? 1.45 : mind.mood === "bold" ? 1.2 : 1) *
    grudgeBoost *
    (isDeathmatch ? 1.5 : 1);

  const wScavenge =
    ctx.stationAvailable && !ctx.hasItem
      ? (0.22 + mind.itemGreed * 1.45 + (ctx.hpRatio < 0.7 ? 0.55 : 0)) *
        (mind.archetype === "opportunist" ? 1.45 : 1) *
        (mind.mood === "cautious" ? 1.25 : 1)
      : 0.02;

  const wAmbush =
    (ctx.hasCoverNearby || isConquest)
      ? (0.2 + mind.ambushBias * 1.25 + mind.flankDrive * 0.35) *
        (mind.mood === "sneaky" || mind.mood === "cautious" ? 1.35 : 1) *
        (ctx.nearEnemies > ctx.nearAllies ? 1.25 : 1)
      : 0.08;

  const wAuto = 0.25 + (1 - mind.independence) * 0.75;

  const candidates: Array<{ intent: BotIntent; w: number }> = [
    { intent: "push", w: Math.max(0.02, wPush) },
    { intent: "flank", w: Math.max(0.02, wFlank) },
    { intent: "defend", w: Math.max(0.02, wDefend) },
    { intent: "hunt", w: Math.max(0.02, wHunt) },
    { intent: "scavenge", w: Math.max(0.02, wScavenge) },
    { intent: "ambush", w: Math.max(0.02, wAmbush) },
    { intent: "auto", w: Math.max(0.02, wAuto) },
  ];

  // Low HP nudges non-reckless bots away from reckless pushes
  if (ctx.hpRatio <= 0.45 && mind.boldness < 0.75) {
    candidates[0]!.w *= 0.55; // push
    candidates[2]!.w *= 1.3; // defend
    candidates[4]!.w *= ctx.stationAvailable && !ctx.hasItem ? 1.4 : 1; // scavenge
    candidates[5]!.w *= 1.25; // ambush
  }

  let total = 0;
  for (const c of candidates) total += c.w;
  let r = mindRand(mind) * total;
  let chosen: BotIntent = "auto";
  for (const c of candidates) {
    r -= c.w;
    if (r <= 0) {
      chosen = c.intent;
      break;
    }
  }
  mind.intent = chosen;

  // Choose an individualized target for the intent
  if (chosen === "push" || chosen === "flank") {
    if (ctx.enemyFlags.length > 0 && (ctx.contestedFlags.length === 0 || mindRand(mind) < 0.65)) {
      mind.intentTarget = pickFromArray(mind, ctx.enemyFlags);
    } else if (ctx.contestedFlags.length > 0) {
      mind.intentTarget = pickFromArray(mind, ctx.contestedFlags);
    } else if (ctx.flagCount > 0) {
      mind.intentTarget = Math.floor(mindRand(mind) * ctx.flagCount);
    } else {
      mind.intentTarget = -1;
    }
  } else if (chosen === "defend") {
    if (ctx.contestedFlags.length > 0 && mindRand(mind) < 0.65) {
      mind.intentTarget = pickFromArray(mind, ctx.contestedFlags);
    } else if (ctx.ownedFlags.length > 0) {
      mind.intentTarget = pickFromArray(mind, ctx.ownedFlags);
    } else {
      mind.intentTarget = -1;
    }
  } else if (chosen === "hunt") {
    mind.intentTarget = ctx.grudgeAlive ? mind.grudgeId : -1;
  } else {
    mind.intentTarget = -1;
  }

  // Occasionally switch flank corridor on re-plan for unpredictability
  if (mindRand(mind) < (chosen === "flank" ? 0.35 : 0.22)) {
    mind.flankSide = mind.flankSide === 1 ? -1 : 1;
  }

  // Independent staggered cadence: impatient rushers/mavericks pivot faster, tacticians hold longer
  const minT = mind.archetype === "tactician" ? 6.5 : 4.2;
  const maxT = mind.archetype === "maverick" || mind.archetype === "rusher" ? 10.5 : 14.2;
  mind.intentTimer = randRange(mind, minT, maxT);
  mind.mood = computeMood(mind);
  return chosen;
}

/**
 * Per-bot utility score bias for any candidate goal option in cpuGoal.
 * Bounded so critical plays (last-hit retreat, carrier scoring, reviving downed allies)
 * stay reliable while fights, steals, flanks, stations, ambushes, and vendettas diverge.
 */
export function scoreBiasForOption(
  mind: BotMind,
  tag: string,
  isGrudgeFoe: boolean,
  hpRatio: number,
): number {
  // Never undermine critical safety or flag-scoring / carrier-chase invariants
  if (tag === "score" || tag === "return" || tag === "revive" || tag === "save" || tag === "stage") {
    return 0;
  }
  if (tag === "retreat") {
    // Preserve last-hit cautious retreat behavior reliably
    if (hpRatio <= 0.35) return 0;
    return (0.55 - mind.boldness) * 8 + (mind.mood === "cautious" ? 5 : 0);
  }
  if (tag === "chase" || tag === "escort") {
    return (mind.objectiveFocus - 0.5) * 4 + (isGrudgeFoe ? 4 : 0);
  }

  let bias = 0;

  if (tag === "fight" || tag === "hunt" || tag === "vendetta") {
    bias += (mind.aggression - 0.5) * 16 + (mind.boldness - 0.5) * 6;
    if (mind.intent === "hunt") bias += 8;
    if (mind.mood === "bold") bias += 4;
    if (mind.mood === "vengeful") bias += 5;
    if (mind.mood === "cautious") bias -= 5;
    if (isGrudgeFoe) bias += 9 + (mind.mood === "vengeful" ? 5 : 0);
    if (tag === "vendetta") bias += 3;
  } else if (tag === "finish") {
    bias += (mind.aggression - 0.45) * 10 + (mind.itemGreed - 0.45) * 6;
    if (mind.archetype === "opportunist" || mind.archetype === "brawler") bias += 5;
    if (isGrudgeFoe) bias += 8;
  } else if (tag === "station") {
    bias += (mind.itemGreed - 0.45) * 18;
    if (mind.intent === "scavenge") bias += 11;
    if (mind.archetype === "opportunist") bias += 5;
    if (hpRatio < 0.7) bias += 4;
  } else if (tag === "steal" || tag === "raid" || tag === "stash" || tag === "hoard") {
    bias += (mind.objectiveFocus - 0.5) * 14 + (mind.boldness - 0.5) * 7;
    if (mind.intent === "push") bias += 7;
    if (mind.archetype === "rusher") bias += 5;
  } else if (tag.startsWith("cap_")) {
    bias += (mind.objectiveFocus - 0.5) * 13 + (mind.boldness - 0.5) * 6;
    if (mind.intent === "push") bias += 8;
    if (mind.archetype === "rusher") bias += 5;
    const idx = Number(tag.slice(4));
    if (Number.isFinite(idx) && idx === mind.intentTarget) bias += 7;
  } else if (tag.startsWith("flank_")) {
    bias += (mind.flankDrive - 0.45) * 16 + (mind.independence - 0.5) * 6;
    if (mind.intent === "flank") bias += 10;
    if (mind.mood === "sneaky") bias += 5;
    if (mind.archetype === "flanker") bias += 5;
    const lastSep = tag.lastIndexOf("_");
    const idx = lastSep >= 0 ? Number(tag.slice(lastSep + 1)) : NaN;
    if (Number.isFinite(idx) && idx === mind.intentTarget) bias += 6;
  } else if (tag === "ambush" || tag.startsWith("ambush_")) {
    bias += (mind.ambushBias - 0.4) * 16 + (mind.flankDrive - 0.45) * 5;
    if (mind.intent === "ambush") bias += 11;
    if (mind.mood === "sneaky") bias += 5;
    if (mind.mood === "cautious") bias += 3;
  } else if (tag === "guard" || tag.startsWith("defend_")) {
    bias += (mind.objectiveFocus - 0.45) * 10 + (0.6 - mind.aggression) * 8;
    if (mind.intent === "defend") bias += 10;
    if (mind.archetype === "tactician") bias += 5;
    if (mind.mood === "cautious") bias += 5;
    if (tag.startsWith("defend_")) {
      const idx = Number(tag.slice(7));
      if (Number.isFinite(idx) && idx === mind.intentTarget) bias += 7;
    }
  } else if (tag === "tag" || tag === "flee" || tag === "bump") {
    bias += (mind.boldness - 0.5) * 8 + (mind.flankDrive - 0.5) * 6;
  }

  return clamp(bias, -14, 22);
}

/** Personal combat standoff distance modulated by live mood. */
export function botStandoffRange(mind: BotMind, baseRange: number): number {
  let target = baseRange * 0.4 + mind.preferredRange * 0.6;
  if (mind.mood === "bold" || mind.mood === "vengeful") target -= 0.85;
  else if (mind.mood === "cautious") target += 1.25;
  return clamp(target, 5.4, 12.2);
}

/** Smooth individualized circle-strafe / duel-weave angle offset (radians). */
export function botStrafeOffset(mind: BotMind, time: number): number {
  const freq = 0.75 + mind.dodgeReflex * 0.55;
  const wave = Math.sin(time * freq + mind.wanderAngle);
  const offset = mind.strafeBias * 0.34 + wave * 0.2;
  return clamp(offset, -0.58, 0.58);
}

/**
 * Let an individual Conquest bot break away from its default squad slot role
 * according to its autonomous personal intent, while keeping medics dependable.
 */
export function botConquestRole(
  mind: BotMind,
  assignedRole: ConquestRole,
  isMedic: boolean,
): ConquestRole {
  if (isMedic) return "medic";
  if (mind.independence < 0.32 || mind.intent === "auto") return assignedRole;
  if (mind.intent === "defend") return "defender";
  if (mind.intent === "flank" || mind.intent === "ambush") return "flanker";
  if (mind.intent === "push" || mind.intent === "hunt") return "pusher";
  return assignedRole;
}
