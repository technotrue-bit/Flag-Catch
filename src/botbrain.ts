// Individual AI bot personality, persona, skill tier, human quirks, memory, mood,
// and autonomous tactical decision-making.
// Its read of the match and what it learns over one (its stance and ride) live in adapt.ts.
// Pure, zero-dependency module with a private deterministic PRNG per bot so same-seed
// matches replay identically without perturbing the shared match RNG stream.

export type BotArchetype =
  | "rusher"
  | "brawler"
  | "flanker"
  | "tactician"
  | "opportunist"
  | "maverick";

import { cloneAdapt, makeAdapt, type AdaptMind, type Stance } from "./adapt";
import { cloneBotNet, createBotNet, stepBotNet, type BotNet } from "./botnet";

export type BotMood = "steady" | "bold" | "cautious" | "vengeful" | "sneaky";

export type BotIntent =
  | "auto"
  | "push"
  | "flank"
  | "defend"
  | "hunt"
  | "scavenge"
  | "ambush"
  | "roam";

export type ConquestRole = "defender" | "pusher" | "flanker" | "medic";

export type BotSkillTier = "ace" | "veteran" | "casual" | "rookie";

export type BotQuirk = "none" | "scan" | "celebrate" | "sightsee" | "burstRest";

export type CalloutKind =
  | "push"
  | "flank"
  | "defend"
  | "medic_need"
  | "medic_omw"
  | "medic_flag"
  | "escort"
  | "chase"
  | "nice"
  | "crown"
  | "swap"
  | "ack"
  | "gg"
  | "spotted"
  | "trade"
  | "regroup"
  | "nemesis"
  | "help"
  | "coming"
  | "gather"
  | "rethink";

export interface BotSkillShape {
  react: number;
  noise: number;
  dodge: number;
  aimTol: number;
  leads: boolean;
  throwRate: number;
  pace: number;
  coord: number;
  tactics: number;
  cautious: boolean;
  itemSmart: boolean;
}

export interface BotMind {
  // Stable per-match individual persona & personality traits
  handle: string;
  tier: BotSkillTier;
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
  chattiness: number; // 0.2..1.0 — likelihood to send contextual callouts
  quirkiness: number; // 0.2..1.0 — likelihood of human-like scan/hop/scenic quirks

  // Dynamic per-bot tactical state, micro-squad & roaming pocket
  mood: BotMood;
  intent: BotIntent;
  intentTarget: number; // flag index, building index, or player id (-1 if none)
  intentTimer: number; // seconds until next independent plan re-evaluation
  squadId: number; // loose 2-4 bot micro-squad id (-1 for lone wolf)
  pocketId: number; // current roaming skirmish pocket index (-1 if none)
  pocketTimer: number; // seconds until rotating to a fresh skirmish pocket
  flankSide: -1 | 1; // preferred flank side (adapts after being KO'd)
  grudgeId: number; // player id of rival who recently KO'd this bot (-1 if none)
  grudgeT: number; // seconds remaining on personal vendetta
  momentum: number; // -1..+1 confidence shift from recent KOs / downs
  streak: number; // consecutive KOs without being downed
  deathsSinceSwap: number; // consecutive downs since last KO or animal swap
  swapCd: number; // minimum seconds between respawn animal swaps
  calloutCd: number; // per-bot cooldown between comms callouts

  // Transient human micro-quirks (safely cancelled on combat threat / carry / revive)
  quirk: BotQuirk;
  quirkT: number; // seconds left in current quirk
  quirkCd: number; // seconds before another spontaneous quirk can start
  quirkAngle: number; // scan head-pan phase or sightsee offset angle
  sightX: number; // scenic detour world x
  sightZ: number; // scenic detour world z

  // Swimmers commit to a dive and to coming up, and slide along the water between throws, rather than deciding afresh
  // every frame (which bobbed them up and down) or throwing from one spot at the shore all fight long.
  diveT: number; // seconds left of a dive it has committed to
  upT: number; // seconds it stays up (to look and throw) before choosing to go under again
  shiftT: number; // seconds left sliding along the water to a new spot
  shiftSide: -1 | 1; // which way along the shore it slides
  shiftCd: number; // seconds before it moves spot again even without having thrown
  volley: number; // throws since it last moved spot

  // Medics each look after a teammate of their own rather than all following the same one.
  patient: number; // player id of the teammate this medic is tending (-1 if none)
  patientT: number; // seconds before it looks round again for who needs it most

  // Where it holds at an objective (see holdPost in sim.ts): a spot picked for a reason and kept a while, with a step
  // or two about it now and then, rather than walking a ring round the flag by the clock.
  postKey: string; // what the spot is for ("" for none)
  postX: number;
  postZ: number;
  postT: number; // seconds before it picks its spot afresh
  postFX: number; // which way it faces while it holds there (a unit vector; 0, 0 for no way in particular)
  postFZ: number;
  posted: boolean; // whether its current goal is that spot
  stepT: number; // seconds before its next small step about the spot
  stepX: number; // that step, from the spot
  stepZ: number;

  // What it knows of its rivals, the way a person keeps track: who it has seen, heard, been hit by or been told about,
  // and when. A rival it hasn't caught sight of for a few seconds it no longer knows is there.
  aware: number[]; // rival player ids, most recently noticed last (a handful at most)
  awareT: number[]; // match time it last noticed each

  // How it aims, the way a person does: the first throw at someone new is rushed and often off, the aim settles the
  // longer it stays on them, and it shakes for a moment after it's hit. Some lead a moving rival too little, some too much.
  aimId: number; // the rival it is drawing a bead on (-1 if none)
  aimT: number; // seconds it has stayed on them
  aimErr: number; // which way and how far (radians) its first look at them was off
  shakeT: number; // seconds left rattled from being hit
  leadBias: number; // how far ahead of a moving rival it throws, against where they'll really be (1 is spot on)

  // Fights with shape: when a teammate goes down close by, it goes straight for whoever did it.
  tradeId: number; // the rival who just knocked out a teammate near it (-1 if none)
  tradeT: number; // seconds left to pay them back while they're still busy with the knockout

  // It notices the people in the match: one who keeps knocking it out (or who it keeps knocking out) becomes its rival.
  beefId: number; // the person it has history with (-1 if none)
  beef: number; // knockouts between them, either way
  nemesisT: number; // seconds left that it goes out of its way to find them

  // Answering a teammate's call for help: who.
  helpId: number;

  // After a person's bomber: how long (s) they've been able to see it coming.
  seenT: number;
  // Running from a person on its tail: until when (match time, s; 0 when it isn't), along which line (rad), and when it next would.
  runEnd: number;
  runDir: number;
  runNext: number;

  // Backing off hurt: where it went to heal, and how much longer it lies low there if nothing comes after it.
  fleeT: number;
  fleeX: number;
  fleeZ: number;

  seed: number; // uint32 private PRNG state

  // Its own read of the match and what it has learned this match about how to play it (see adapt.ts).
  adapt: AdaptMind;

  // Per-bot Dual Residual Neural Network (tactical combat/movement + strategic macro + live learning).
  net: BotNet;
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

// Curated family-friendly online-style gamertag vocabulary (~140 x 140+ base combos + numeric/tag variants).
const TAG_PREFIXES: readonly string[] = [
  "Kite", "Salty", "Mossy", "Cobalt", "Pixel", "Drift", "Breezy", "Hex",
  "Turbo", "Glitch", "Zesty", "Frost", "Nova", "Velo", "Chill", "Aero",
  "Echo", "Minty", "Spark", "Solar", "Pebble", "Cloud", "Ripple", "Swift",
  "Sunny", "Comet", "Coral", "Pine", "Amber", "Tide", "Lucky", "Wavy",
  "Snappy", "Fizz", "Cinder", "Jolly", "Quirk", "Dash", "Bramble", "Vibe",
  "Noodle", "Orbit", "Luma", "Crumb", "Boba", "Breeze", "Mochi", "Zig",
  "Dusk", "Star", "Prism", "Fable", "Sprout", "Misty", "Nectar", "Tango",
  "Zephyr", "Gale", "Riptide", "Maple", "Clover", "Puffin", "Flint", "Vortex",
  "Tonic", "Mellow", "Zippy", "Quartz", "Saffron", "Koi", "Mango", "Chroma",
  "Blaze", "Skylark", "Haze", "Pippin", "Cosmo", "Puddle", "Rumble", "Kestrel",
];

const TAG_SUFFIXES: readonly string[] = [
  "Runner", "Fin", "Fox", "Wave", "Reef", "King", "Owl", "Dash",
  "Snail", "Paw", "Byte", "Hop", "Cat", "Otter", "Pug", "Wolf",
  "Crab", "Duck", "Toad", "Ace", "Scout", "Wing", "Flip", "Skip",
  "Drift", "Pop", "Snap", "Splash", "Spark", "Bolt", "Jumper", "Rider",
  "Pilot", "Glider", "Dancer", "Prowler", "Ranger", "Striker", "Seeker", "Chaser",
  "Bouncer", "Surfer", "Swimmer", "Flyer", "Bandit", "Captain", "Nomad", "Rover",
  "Sprite", "Badger", "Gecko", "Panda", "Lynx", "Heron", "Wren", "Manta",
  "Squid", "Seal", "Viper", "Hawk", "Raven", "Robin", "Bison", "Moose",
  "Ferret", "Shiba", "Corgi", "Alpaca", "Gator", "Shark", "Whale", "Orca",
];

const TAG_SOLO: readonly string[] = [
  "kestrel", "rizzfin", "wobblez", "puddle", "boopster", "flintx", "mochi",
  "zestypop", "skyskip", "crispix", "tidelux", "breezey", "noodlez", "vortexa",
  "glint", "pebbles", "cinderx", "splashy", "bobacat", "quokkaz", "tango",
  "luma", "zipzap", "pippin", "velox", "kaito", "milo", "juno",
  "riley", "tessa", "enzo", "soren", "wren", "nova", "finn", "cleo",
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

/** Pure stateless hash helper so handle + tier never shift the bot's tactical PRNG stream. */
function pureHash(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Generate an authentic player-style gamertag deterministically from matchSeed + playerId. */
export function makeBotHandle(matchSeed: number, playerId: number, attempt = 0): string {
  const h1 = pureHash(matchSeed + attempt * 7919, playerId * 31 + 17);
  const h2 = pureHash(h1, playerId * 97 + 53 + attempt * 13);
  const style = h1 % 10;
  let base: string;
  if (style < 6) {
    // Classic PascalCase two-part gamer handle, e.g. "KiteRunner", "MossyFox", "CobaltWave"
    const p = TAG_PREFIXES[h1 % TAG_PREFIXES.length]!;
    const s = TAG_SUFFIXES[h2 % TAG_SUFFIXES.length]!;
    base = p === s ? `${p}X` : `${p}${s}`;
    if (style === 4 || style === 5) {
      const num = (h2 >>> 10) % 97 + 2;
      base = `${base}${num}`;
    }
  } else if (style < 8) {
    // Lowercase underscore or short tag, e.g. "salty_fin", "drift_owl"
    const p = TAG_PREFIXES[h1 % TAG_PREFIXES.length]!.toLowerCase();
    const s = TAG_SUFFIXES[h2 % TAG_SUFFIXES.length]!.toLowerCase();
    base = `${p}_${s}`;
  } else {
    // Punchy short handle + digits, e.g. "kestrel42", "mochi_7", "juno88"
    const solo = TAG_SOLO[h1 % TAG_SOLO.length]!;
    const num = (h2 >>> 8) % 98 + 1;
    base = style === 8 ? `${solo}${num}` : `${solo}_${num}`;
  }
  if (base.length > 14) base = base.slice(0, 14);
  return base;
}

/** Ensure every bot in a match receives a unique gamertag (even in 128v128 Conquest). */
export function assignUniqueHandles(matchSeed: number, players: ReadonlyArray<{ id: number; mind: BotMind }>): void {
  const used = new Set<string>();
  for (const p of players) {
    let h = p.mind.handle || makeBotHandle(matchSeed, p.id, 0);
    let attempt = 1;
    while (used.has(h.toLowerCase()) && attempt < 24) {
      h = makeBotHandle(matchSeed, p.id, attempt++);
    }
    if (used.has(h.toLowerCase())) {
      h = `${h.slice(0, 11)}${(p.id % 99) + 1}`;
    }
    used.add(h.toLowerCase());
    p.mind.handle = h;
  }
}

/**
 * Stratified, team-balanced lobby skill tier distribution (~15% Ace, ~25% Veteran, ~45% Casual, ~15% Rookie).
 * Using team-local slot index `teamSlot` ensures both teams in a mirrored match receive the exact same
 * skill-tier budget so difficulty balance and team win-rate parity remain rock solid.
 */
export function pickLobbyTier(matchSeed: number, teamSlot: number, team: number): BotSkillTier {
  // Deterministic stratified permutation of a 20-slot bucket: 3 aces, 5 veterans, 9 casuals, 3 rookies.
  const bucket = Math.floor(teamSlot / 20);
  const pos = teamSlot % 20;
  // Team-independent shuffle per bucket so mirrored teams have identical tier counts.
  const stride = 7 + (pureHash(matchSeed, bucket * 17 + team * 3) % 2) * 4; // coprime to 20 (7 or 11)
  const offset = pureHash(matchSeed, bucket * 31 + 11) % 20;
  const rank = (pos * stride + offset) % 20;
  if (rank < 3) return "ace";
  if (rank < 8) return "veteran";
  if (rank < 17) return "casual";
  return "rookie";
}

/** Modulate a team's base Skill profile by an individual bot's lobby tier while respecting difficulty bounds. */
export function applyTierToSkill<T extends BotSkillShape>(base: T, tier: BotSkillTier): T {
  if (tier === "casual") return { ...base };
  if (tier === "ace") {
    return {
      ...base,
      react: clamp(base.react * 0.86, 0.14, 0.65),
      noise: base.noise * 0.78,
      dodge: clamp(base.dodge * 1.16 + (base.dodge > 0.15 ? 0.04 : 0), 0.05, 0.92),
      aimTol: clamp(base.aimTol * 0.88, 0.09, 0.32),
      leads: base.leads || base.tactics >= 0.4,
      throwRate: clamp(base.throwRate * 1.15, 0.02, 0.22),
      pace: clamp(base.pace * 1.02, 0.78, 1.07),
      tactics: base.tactics > 0 ? clamp(base.tactics + 0.12, 0, 1) : 0,
      itemSmart: base.itemSmart || base.tactics >= 0.35,
    };
  }
  if (tier === "veteran") {
    return {
      ...base,
      react: clamp(base.react * 0.93, 0.16, 0.68),
      noise: base.noise * 0.9,
      dodge: clamp(base.dodge * 1.07, 0.05, 0.88),
      aimTol: clamp(base.aimTol * 0.94, 0.1, 0.34),
      throwRate: clamp(base.throwRate * 1.07, 0.02, 0.2),
      pace: clamp(base.pace * 1.01, 0.78, 1.05),
      tactics: base.tactics > 0 ? clamp(base.tactics + 0.06, 0, 1) : 0,
    };
  }
  // Rookie: slightly slower reactions, looser aim, playful/exploratory pacing
  return {
    ...base,
    react: clamp(base.react * 1.16, 0.18, 0.75),
    noise: base.noise * 1.2 + 2,
    dodge: clamp(base.dodge * 0.78, 0.04, 0.78),
    aimTol: clamp(base.aimTol * 1.15, 0.12, 0.38),
    throwRate: clamp(base.throwRate * 0.86, 0.02, 0.16),
    pace: clamp(base.pace * 0.96, 0.75, 1.02),
    tactics: clamp(base.tactics * 0.82, 0, 1),
  };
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
  teamSlot = playerId,
  team = 0,
): BotMind {
  const tier = pickLobbyTier(matchSeed, teamSlot, team);
  const handle = makeBotHandle(matchSeed, playerId, 0);
  const mind: BotMind = {
    handle,
    tier,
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
    chattiness: 0.55,
    quirkiness: 0.55,
    mood: "steady",
    intent: "auto",
    intentTarget: -1,
    intentTimer: 1,
    squadId: -1,
    pocketId: -1,
    pocketTimer: 1,
    flankSide: 1,
    grudgeId: -1,
    grudgeT: 0,
    momentum: 0,
    streak: 0,
    deathsSinceSwap: 0,
    swapCd: 0,
    calloutCd: 0,
    quirk: "none",
    quirkT: 0,
    quirkCd: 4,
    quirkAngle: 0,
    sightX: 0,
    sightZ: 0,
    diveT: 0,
    upT: 0,
    shiftT: 0,
    shiftSide: 1,
    shiftCd: 0,
    volley: 0,
    patient: -1,
    patientT: 0,
    postKey: "",
    postX: 0,
    postZ: 0,
    postT: 0,
    postFX: 0,
    postFZ: 0,
    posted: false,
    stepT: 0,
    stepX: 0,
    stepZ: 0,
    aware: [],
    awareT: [],
    aimId: -1,
    aimT: 0,
    aimErr: 0,
    shakeT: 0,
    leadBias: 1,
    tradeId: -1,
    tradeT: 0,
    beefId: -1,
    beef: 0,
    nemesisT: 0,
    helpId: -1,
    seenT: 0,
    runEnd: 0,
    runDir: 0,
    runNext: 0,
    fleeT: 0,
    fleeX: 0,
    fleeZ: 0,
    seed: hashSeed(matchSeed, playerId),
    adapt: makeAdapt({ aggression: 0.5, boldness: 0.5, objectiveFocus: 0.6, independence: 0.5, archetype: "maverick" }),
    net: createBotNet({ archetype: "maverick", tier, aggression: 0.5, boldness: 0.5, flankDrive: 0.5, objectiveFocus: 0.6, independence: 0.5 }, () => 0.5),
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

  // Tier personality nuance: Aces play a bit sharper & bolder; Rookies wander & explore more
  if (tier === "ace") {
    boldness += 0.1;
    objectiveFocus += 0.06;
  } else if (tier === "rookie") {
    independence += 0.1;
    itemGreed += 0.08;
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
  mind.chattiness = randRange(mind, 0.25, 1.0);
  mind.quirkiness = clamp(randRange(mind, 0.25, 0.95) + (tier === "rookie" ? 0.18 : tier === "ace" ? -0.12 : 0), 0.15, 1.0);
  mind.quirkCd = randRange(mind, 12, 24);

  // Loose 2-4 bot micro-squad grouping (lone-wolf mavericks/flankers get squadId = -1)
  const loneWolf = (arch === "maverick" || arch === "flanker") && mindRand(mind) < 0.45;
  mind.squadId = loneWolf ? -1 : Math.floor(teamSlot / 3);
  mind.pocketId = (pureHash(matchSeed, (mind.squadId >= 0 ? mind.squadId : playerId) * 29 + team * 7) % 12);
  mind.pocketTimer = randRange(mind, 8, 22);
  mind.quirkCd = randRange(mind, 4.5, 13);
  mind.swapCd = randRange(mind, 18, 32);
  mind.calloutCd = randRange(mind, 2, 10);

  // Stagger initial decision timer so bots make independent choices asynchronously
  mind.intentTimer = randRange(mind, 0.4, 5.2);
  // Aces judge a moving rival about right; rookies are all over the place.
  mind.leadBias = tier === "ace" ? randRange(mind, 0.88, 1.08) : tier === "rookie" ? randRange(mind, 0.55, 1.3) : randRange(mind, 0.72, 1.18);
  mind.mood = computeMood(mind);
  mind.adapt = makeAdapt(mind);
  // Deterministic per-bot neural initialization from an independent hash stream so existing mind.seed rolls stay untouched.
  let netSeed = pureHash(matchSeed, playerId * 131 + 17) || 0x9e3779b1;
  const netRand = () => {
    netSeed ^= (netSeed << 13) >>> 0;
    netSeed ^= netSeed >>> 17;
    netSeed ^= (netSeed << 5) >>> 0;
    return (netSeed >>> 0) / 0x100000000;
  };
  mind.net = createBotNet(mind, netRand);
  return mind;
}

export function cloneBotMind(mind: BotMind): BotMind {
  return {
    ...mind,
    aware: [...(mind.aware ?? [])],
    awareT: [...(mind.awareT ?? [])],
    adapt: mind.adapt ? cloneAdapt(mind.adapt) : makeAdapt(mind),
    net: mind.net ? cloneBotNet(mind.net) : createBotNet(mind, () => 0.5),
  };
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
  if (mind.pocketTimer > 0) {
    mind.pocketTimer = Math.max(0, mind.pocketTimer - dt);
  }
  if (mind.swapCd > 0) {
    mind.swapCd = Math.max(0, mind.swapCd - dt);
  }
  if (mind.calloutCd > 0) {
    mind.calloutCd = Math.max(0, mind.calloutCd - dt);
  }
  if (mind.diveT > 0) mind.diveT = Math.max(0, mind.diveT - dt);
  if (mind.upT > 0) mind.upT = Math.max(0, mind.upT - dt);
  if (mind.shiftT > 0) mind.shiftT = Math.max(0, mind.shiftT - dt);
  if (mind.shiftCd > 0) mind.shiftCd = Math.max(0, mind.shiftCd - dt);
  if (mind.patientT > 0) mind.patientT = Math.max(0, mind.patientT - dt);
  if (mind.postT > 0) mind.postT = Math.max(0, mind.postT - dt);
  if (mind.stepT > 0) mind.stepT = Math.max(0, mind.stepT - dt);
  if (mind.shakeT > 0) mind.shakeT = Math.max(0, mind.shakeT - dt);
  if (mind.nemesisT > 0) mind.nemesisT = Math.max(0, mind.nemesisT - dt);
  if (mind.fleeT > 0) mind.fleeT = Math.max(0, mind.fleeT - dt);
  if (mind.tradeT > 0) {
    mind.tradeT = Math.max(0, mind.tradeT - dt);
    if (mind.tradeT <= 0) mind.tradeId = -1;
  }
  if (mind.quirkT > 0) {
    mind.quirkT = Math.max(0, mind.quirkT - dt);
    if (mind.quirkT <= 0) mind.quirk = "none";
  } else if (mind.quirkCd > 0) {
    mind.quirkCd = Math.max(0, mind.quirkCd - dt);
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
  stepBotNet(mind.net, dt);
  mind.mood = computeMood(mind);
}

/** Record that this bot scored a KO; boosts confidence, clears grudge, and may have it ease off for a moment. */
export function onBotKo(mind: BotMind, victimId: number): void {
  mind.streak += 1;
  mind.adapt.lifeKos += 1;
  mind.deathsSinceSwap = 0;
  let boost = 0.34;
  if (mind.grudgeId >= 0 && victimId === mind.grudgeId) {
    mind.grudgeId = -1;
    mind.grudgeT = 0;
    boost += 0.22;
  }
  mind.momentum = clamp(mind.momentum + boost, -1, 1);
  // Expressive bots sometimes ease off a moment after a clean knockout (cancelled if threatened). They don't hop: a
  // celebration is kept for the big moments (see celebrate.ts).
  if (mind.quirk === "none" && mindRand(mind) < 0.28 + mind.quirkiness * 0.28) {
    mind.quirk = "celebrate";
    mind.quirkT = randRange(mind, 0.45, 0.85);
    mind.quirkAngle = randRange(mind, -1.2, 1.2);
  }
  // On a hot streak, shorten timer slightly to press advantage
  if (mind.streak >= 2 && mind.intentTimer > 2.5) {
    mind.intentTimer *= 0.7;
  }
  mind.mood = computeMood(mind);
}

/** Record that this bot was KO'd/downed; sets a vendetta, shifts side, tracks death streak, and prompts a fresh tactic. */
export function onBotDowned(mind: BotMind, killerId: number): void {
  mind.streak = 0;
  mind.deathsSinceSwap += 1;
  mind.quirk = "none";
  mind.quirkT = 0;
  mind.momentum = clamp(mind.momentum - 0.38, -1, 1);
  if (killerId >= 0) {
    mind.grudgeId = killerId;
    mind.grudgeT = randRange(mind, 15, 25);
  }
  // Adapt after getting beaten: usually switch flank side & rotate roaming pocket
  if (mindRand(mind) < 0.65) {
    mind.flankSide = mind.flankSide === 1 ? -1 : 1;
  }
  if (mindRand(mind) < 0.55) {
    mind.pocketTimer = 0;
  }
  // Re-evaluate personal plan quickly after respawning
  mind.intentTimer = randRange(mind, 0.25, 1.1);
  mind.mood = computeMood(mind);
}

/**
 * Roll a safe, human-like micro-quirk when the bot is not under immediate fire or carrying a flag:
 * - "scan": 0.45–0.95s tactical pause while glancing left/right (checking the horizon / map)
 * - "sightsee": 2.4–4.2s scenic arc toward a nearby vista or off-lane point
 * - "burstRest": brief 0.35–0.6s rhythm pause
 */
export function maybeStartQuirk(
  mind: BotMind,
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  safeToPause: boolean,
): void {
  if (!safeToPause || mind.quirk !== "none" || mind.quirkCd > 0) return;
  const chance = 0.08 + mind.quirkiness * 0.14;
  if (mindRand(mind) > chance) {
    mind.quirkCd = randRange(mind, 4.5, 10.5);
    return;
  }
  const roll = mindRand(mind);
  if (roll < 0.55) {
    mind.quirk = "scan";
    mind.quirkT = randRange(mind, 0.42, 0.92);
    mind.quirkAngle = (mindRand(mind) < 0.5 ? -1 : 1) * randRange(mind, 0.45, 1.15);
    mind.quirkCd = randRange(mind, 8, 17);
  } else {
    mind.quirk = "sightsee";
    mind.quirkT = randRange(mind, 2.2, 4.0);
    const ang = mindRand(mind) * Math.PI * 2;
    const dist = randRange(mind, 10, 22);
    mind.sightX = clamp(x + Math.cos(ang) * dist, 10 - halfX, halfX - 10);
    mind.sightZ = clamp(z + Math.sin(ang) * dist, 10 - halfZ, halfZ - 10);
    mind.quirkCd = randRange(mind, 12, 24);
  }
}

export interface SwapDecisionContext {
  currentAnimal: string;
  allowedAnimals: readonly string[];
  teamMedics: number;
  teamSize: number;
  isMedic: boolean;
  allowMedic: boolean;
  waterHeavy: boolean;
}

/**
 * Decide whether a bot swaps animals between respawns to adapt like a real online player.
 * Enforces the v1.0 Axolotl-only medic rule: never drops the team's last medic, and may
 * counter-swap into Axolotl when the team needs heals.
 */
export function chooseRespawnSwap(mind: BotMind, ctx: SwapDecisionContext): string | null {
  if (mind.swapCd > 0 || ctx.allowedAnimals.length < 2) return null;
  // Never leave a team with 0 medics if this bot is the last Axolotl.
  if (ctx.isMedic && ctx.teamMedics <= 1) return null;

  // Higher desire to swap after consecutive deaths, or when team lacks a medic.
  const needMedic = ctx.allowMedic && ctx.teamSize >= 6 && ctx.teamMedics === 0 && ctx.allowedAnimals.includes("axolotl");
  let chance = 0;
  if (needMedic) chance = 0.55;
  else if (mind.deathsSinceSwap >= 3) chance = 0.42;
  else if (mind.deathsSinceSwap === 2) chance = 0.24;
  else if (mind.deathsSinceSwap === 1 && mind.archetype === "maverick") chance = 0.1;

  if (chance <= 0 || mindRand(mind) > chance) return null;

  let pick: string;
  if (needMedic && ctx.currentAnimal !== "axolotl") {
    pick = "axolotl";
  } else {
    const pool = ctx.allowedAnimals.filter((id) => {
      if (id === ctx.currentAnimal) return false;
      // Don't flood the team with too many medics
      if (id === "axolotl" && (!ctx.allowMedic || ctx.teamMedics >= Math.max(1, Math.floor(ctx.teamSize / 6)))) return false;
      return true;
    });
    if (!pool.length) return null;
    pick = pool[Math.floor(mindRand(mind) * pool.length)]!;
  }

  mind.deathsSinceSwap = 0;
  mind.swapCd = randRange(mind, 24, 46);
  return pick;
}

const CALLOUT_LINES: Record<CalloutKind, readonly string[]> = {
  push: ["Pushing up!", "Moving in!", "Pressing the objective!", "Let's push!"],
  flank: ["Flanking wide!", "Taking the side route", "Going around back!", "Cutting off the flank"],
  defend: ["Holding this zone", "Watching the flag!", "Defending here!", "Got the backline"],
  medic_need: ["Need a medic!", "Low HP here!", "Anyone got heals?", "Patch me up!"],
  medic_omw: ["On my way!", "Hold on, coming!", "Got your heals!", "Incoming medic!"],
  medic_flag: ["Heal flag down!", "Group up for heals!", "Healing zone up!"],
  escort: ["Cover me!", "Got the flag!", "Escort me back!", "Bringing it home!"],
  chase: ["Stop the carrier!", "They got our flag!", "Chasing the thief!"],
  nice: ["Nice shot!", "Clean play!", "Let's go!", "Clutch!"],
  crown: ["Crown down!", "Took out the leader!", "New leader incoming!"],
  swap: ["Switching to", "Swapping to", "Trying out"],
  ack: ["On it!", "Roger!", "Copy that!", "Right behind you!"],
  gg: ["GG!", "Great match!", "Close one!"],
  spotted: ["Rival here!", "Eyes on one!", "Heads up, incoming!", "One coming your way!"],
  trade: ["I'll get them!", "Trading!", "Paying that back!", "On them!"],
  regroup: ["Falling back!", "Too many here, regroup!", "Back to the group!", "Need a hand here!"],
  nemesis: ["You again!", "This one's personal!", "I'm coming for you!", "Not this time!", "Twice now. Watch your back!"],
  help: ["Need a hand here!", "Two on me!", "Help, over here!", "Taking fire!"],
  coming: ["Coming!", "On my way!", "Hang on, I'm coming!", "Got you!"],
  gather: ["Group up here!", "Wait up, we go together!", "Stack up first!", "Hold here a sec!"],
  rethink: ["Switching it up!", "New plan!", "Let's try something else!"],
};

/** The most rivals a bot keeps track of at once; the longest unseen is forgotten first. */
const AWARE_MAX = 10;

/** Note that the bot has just seen, heard or been told of rival `id` at match time `t`. */
export function noteRival(mind: BotMind, id: number, t: number): void {
  const i = mind.aware.indexOf(id);
  if (i >= 0) {
    mind.awareT[i] = Math.max(mind.awareT[i], t);
    return;
  }
  if (mind.aware.length >= AWARE_MAX) {
    let old = 0;
    for (let k = 1; k < mind.awareT.length; k++) if (mind.awareT[k] < mind.awareT[old]) old = k;
    mind.aware.splice(old, 1);
    mind.awareT.splice(old, 1);
  }
  mind.aware.push(id);
  mind.awareT.push(t);
}

/** Whether the bot knows rival `id` is about: noticed within the last `memory` seconds. */
export function knowsRival(mind: BotMind, id: number, t: number, memory: number): boolean {
  const i = mind.aware.indexOf(id);
  return i >= 0 && t - mind.awareT[i] <= memory;
}

/** Pick a natural, short multiplayer callout line for a bot. */
export function pickBotCallout(mind: BotMind, kind: CalloutKind, detail?: string): string {
  const bank = CALLOUT_LINES[kind];
  const base = bank[Math.floor(mindRand(mind) * bank.length)]!;
  if (kind === "swap" && detail) return `${base} ${detail}`;
  if (kind === "rethink" && detail) return detail;
  if ((kind === "push" || kind === "defend") && detail && mindRand(mind) < 0.65) {
    return kind === "push" ? `Pushing ${detail}!` : `Defending ${detail}!`;
  }
  return base;
}

function pickFromArray(mind: BotMind, arr: number[]): number {
  if (arr.length === 0) return -1;
  return arr[Math.floor(mindRand(mind) * arr.length)]!;
}

/** How much each stance favours each plan, as multipliers on the personal-intent weights. */
const STANCE_TILT: Record<Stance, Record<"push" | "flank" | "defend" | "hunt" | "ambush" | "roam" | "auto", number>> = {
  attack: { push: 1.5, flank: 1.25, defend: 0.65, hunt: 0.9, ambush: 0.85, roam: 0.85, auto: 1 },
  defend: { push: 0.6, flank: 0.75, defend: 1.8, hunt: 0.85, ambush: 1.35, roam: 0.7, auto: 1 },
  skirmish: { push: 0.8, flank: 1, defend: 0.75, hunt: 1.6, ambush: 1.1, roam: 1.25, auto: 0.9 },
  support: { push: 0.9, flank: 0.7, defend: 1.1, hunt: 0.8, ambush: 0.9, roam: 0.55, auto: 1.7 },
};

const NO_TILT = { push: 1, flank: 1, defend: 1, hunt: 1, ambush: 1, roam: 1, auto: 1 };

/** A small pull toward goals that fit the bot's stance (on top of its personality's). */
function stanceBias(mind: BotMind, tag: string): number {
  if (!mind.adapt.settled) return 0;
  const stance = mind.adapt.stance;
  if (stance === "attack") {
    if (tag === "steal" || tag === "raid" || tag.startsWith("cap_") || tag.startsWith("flank_")) return 4;
    if (tag === "guard" || tag.startsWith("defend_")) return -2;
  } else if (stance === "defend") {
    if (tag === "guard" || tag.startsWith("defend_") || tag === "ambush" || tag.startsWith("ambush_")) return 4;
    if (tag === "steal" || tag === "raid") return -2;
  } else if (stance === "skirmish") {
    if (tag === "fight" || tag === "brawl" || tag === "hunt" || tag === "finish" || tag === "trade" || tag === "vendetta") return 4;
  } else {
    if (tag === "wingman" || tag === "help") return 5;
    if (tag === "pocket" || tag === "roam" || tag === "sightsee") return -3;
  }
  return 0;
}

/**
 * Independently choose this bot's personal tactical intent, target, flank side,
 * and next evaluation interval based on traits, mood, memory, and battlefield context.
 */
export function choosePersonalIntent(mind: BotMind, ctx: BotDecisionContext): BotIntent {
  const isConquest = ctx.mode === "conquest";
  const isDeathmatch = ctx.mode === "deathmatch" || ctx.mode === "horde";

  // When crowded by allies, strongly prefer peeling off to roam/flank/ambush another sector!
  const crowded = ctx.nearAllies >= 4;
  const crowdPushScale = crowded ? 0.52 : 1;
  const crowdSpreadBoost = crowded ? 1.75 : 1;

  const wPush =
    (0.55 + mind.objectiveFocus * 1.1 + mind.boldness * 0.55) *
    (mind.archetype === "rusher" ? 1.35 : 1) *
    (mind.mood === "bold" ? 1.3 : mind.mood === "cautious" ? 0.68 : 1) *
    (isDeathmatch ? 0.35 : 1) *
    crowdPushScale;

  const wFlank =
    (0.38 + mind.flankDrive * 1.35 + mind.independence * 0.45) *
    (mind.archetype === "flanker" ? 1.45 : 1) *
    (mind.mood === "sneaky" ? 1.35 : 1) *
    (ctx.flagCount > 0 || !isDeathmatch ? 1.1 : 0.85) *
    crowdSpreadBoost;

  const wRoam =
    (0.32 + mind.independence * 1.15 + mind.flankDrive * 0.55) *
    (mind.archetype === "maverick" || mind.archetype === "flanker" ? 1.4 : 1) *
    (mind.tier === "rookie" ? 1.35 : 1) *
    (isDeathmatch ? 1.25 : 0.95) *
    crowdSpreadBoost;

  const quietHomeOnly = isConquest && ctx.ownedFlags.length <= 1 && ctx.contestedFlags.length === 0 && ctx.nearEnemies === 0;
  const wDefend =
    (0.3 + mind.objectiveFocus * 0.85 + (1 - mind.aggression) * 0.55 + (1 - mind.boldness) * 0.4) *
    (mind.archetype === "tactician" ? 1.4 : 1) *
    (mind.mood === "cautious" ? 1.45 : 1) *
    (quietHomeOnly ? 0.25 : ctx.ownedFlags.length > 0 ? 1.25 : isConquest ? 0.4 : 0.7) *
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
      ? (0.22 + mind.ambushBias * 1.25 + mind.flankDrive * 0.35) *
        (mind.mood === "sneaky" || mind.mood === "cautious" ? 1.35 : 1) *
        (ctx.nearEnemies > ctx.nearAllies ? 1.25 : 1) *
        (crowded ? 1.25 : 1)
      : 0.08;

  const wAuto = 0.22 + (1 - mind.independence) * 0.65;
  // Its stance for this life (adapt.ts) tilts which plans it reaches for.
  const st = mind.adapt.settled ? STANCE_TILT[mind.adapt.stance] : NO_TILT;

  const candidates: Array<{ intent: BotIntent; w: number }> = [
    { intent: "push", w: Math.max(0.02, wPush * st.push) },
    { intent: "flank", w: Math.max(0.02, wFlank * st.flank) },
    { intent: "defend", w: Math.max(0.02, wDefend * st.defend) },
    { intent: "hunt", w: Math.max(0.02, wHunt * st.hunt) },
    { intent: "scavenge", w: Math.max(0.02, wScavenge) },
    { intent: "ambush", w: Math.max(0.02, wAmbush * st.ambush) },
    { intent: "roam", w: Math.max(0.02, wRoam * st.roam) },
    { intent: "auto", w: Math.max(0.02, wAuto * st.auto) },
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
  if (mindRand(mind) < (chosen === "flank" || chosen === "roam" ? 0.42 : 0.22)) {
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
 * stay reliable while fights, steals, flanks, skirmish pockets, stations, ambushes, and vendettas diverge.
 */
export function scoreBiasForOption(
  mind: BotMind,
  tag: string,
  isGrudgeFoe: boolean,
  hpRatio: number,
): number {
  // Never undermine critical safety or flag-scoring / carrier-chase invariants
  if (
    tag === "score" ||
    tag === "return" ||
    tag === "revive" ||
    tag === "save" ||
    tag === "stage" ||
    tag === "humanPing"
  ) {
    return 0;
  }
  if (tag === "bombrun" || tag === "volley") {
    return 7;
  }
  if (tag === "retreat") {
    // Preserve last-hit cautious retreat behavior reliably
    if (hpRatio <= 0.35) return 0;
    return (0.55 - mind.boldness) * 8 + (mind.mood === "cautious" ? 5 : 0);
  }
  if (tag === "chase" || tag === "escort") {
    return (mind.objectiveFocus - 0.5) * 4 + (isGrudgeFoe ? 4 : 0) + (mind.adapt.settled && mind.adapt.stance === "support" ? 3 : 0);
  }

  let bias = stanceBias(mind, tag);

  if (tag === "wingman") {
    // Team players fall in alongside; loners would rather do their own thing.
    return bias + (0.6 - mind.independence) * 10 + (mind.squadId >= 0 ? 2 : 0) + (mind.archetype === "maverick" || mind.archetype === "flanker" ? -3 : 0);
  }
  if (tag === "help") {
    // Team players answer a call; loners would rather do their own thing, and the aggressive are keen for a fight.
    return bias + (0.6 - mind.independence) * 8 + (mind.squadId >= 0 ? 2 : 0) + (mind.aggression - 0.5) * 6;
  }
  if (tag === "regroup") {
    // The bold stand their ground longer; the cautious fall back sooner.
    return (0.55 - mind.boldness) * 10 + (mind.mood === "cautious" ? 5 : mind.mood === "bold" ? -4 : 0);
  }
  if (tag === "fight" || tag === "brawl" || tag === "shore" || tag === "hunt" || tag === "vendetta" || tag === "trade" || tag === "nemesis") {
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
  } else if (tag === "pocket" || tag === "roam" || tag === "sightsee") {
    bias += (mind.independence - 0.5) * 8 + (mind.flankDrive - 0.5) * 5;
    if (mind.intent === "roam") bias += 7;
    if (mind.archetype === "maverick" || mind.archetype === "flanker") bias += 3;
    if (mind.tier === "rookie") bias += 2;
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
