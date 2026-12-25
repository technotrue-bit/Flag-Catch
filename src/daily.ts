/**
 * Daily Flag: one match a day, the same for every player. The day's date picks the world, animal, mode, island
 * size, rival skill and a goal, so a phone needs nothing from a server to know today's challenge. The world or
 * animal may be one you haven't opened yet: the daily lets you try it for that match. Clearing the goal pays a
 * bonus once a day and adds a day to your streak (the streak itself lives in the save, see progress.ts).
 *
 * trueaigaming.com shows the same challenge on its home page from a copy of dailyFor (src/shared/daily.mjs there);
 * the test below pins sample days so the two copies can be checked against each other.
 */
import { ANIMALS, type AnimalClass } from "./animals";
import { mulberry32 } from "./rng";
import type { Difficulty, Mode } from "./sim";
import type { MatchStats } from "./hud";

export type GoalKind = "win" | "banks" | "steals" | "knockouts";

export interface DailyGoal {
  kind: GoalKind;
  /** How many (1 for a win). */
  n: number;
}

export interface Daily {
  /** The local date it's for, YYYY-MM-DD. */
  key: string;
  seed: number;
  world: string;
  animal: string;
  mode: Mode;
  /** Animals a side. */
  per: number;
  difficulty: Difficulty;
  goal: DailyGoal;
}

/** Points for clearing the day's goal, paid once a day on top of the match's own points. */
export const DAILY_BONUS = 150;

/** Worlds in a fixed order, so a day's pick never moves when the world list is reordered elsewhere. */
const WORLD_ORDER = ["home", "reef", "bluffs", "frost", "lagoon", "storm", "dunes", "lava"] as const;
const ANIMAL_ORDER = ["lion", "penguin", "croc", "bird", "eagle", "mammoth", "wolf", "shark", "goldfish", "panther", "flyfish", "bat", "frog"] as const;

/** Swimmers can't cross lava and have little water on the dunes; land animals spend Deep Lagoon wading. */
const AVOID: Record<string, readonly AnimalClass[]> = { lava: ["water"], dunes: ["water"], lagoon: ["land"] };

/** Goals a typical player clears in one or two tries. */
const GOALS: Record<"capture" | "playful", readonly DailyGoal[]> = {
  capture: [
    { kind: "win", n: 1 },
    { kind: "banks", n: 1 },
    { kind: "steals", n: 2 },
    { kind: "knockouts", n: 4 },
  ],
  playful: [
    { kind: "win", n: 1 },
    { kind: "banks", n: 2 },
    { kind: "steals", n: 3 },
    { kind: "knockouts", n: 4 },
  ],
};

/** The local date as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The key of the day before `key`. */
export function dayBefore(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12));
}

/** FNV-1a over the date, so neighbouring days get unrelated seeds. */
function seedOf(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 1;
}

/** Today's challenge (or any day's). Same date in, same challenge out, on every phone. */
export function dailyFor(date: Date | string): Daily {
  const key = typeof date === "string" ? date : dayKey(date);
  const seed = seedOf(key);
  const rng = mulberry32(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const world = pick(WORLD_ORDER);
  const animals = ANIMAL_ORDER.filter((id) => !(AVOID[world] ?? []).includes(ANIMALS[id].cls));
  const animal = pick(animals);
  // Three days in four are Capture, the rest Playful (a free try for most players). Never Hoard, which can run to
  // 15 minutes; small islands, so a daily takes a few minutes.
  const mode: "capture" | "playful" = rng() < 3 / 4 ? "capture" : "playful";
  const per = rng() < 0.75 ? 8 : 16;
  const difficulty: Difficulty = rng() < 0.6 ? "easy" : "medium";
  const goal = { ...pick(GOALS[mode]) };
  return { key, seed, world, animal, mode, per, difficulty, goal };
}

/** The goal in words, for the title screen, the countdown and the results card. */
export function goalText(d: Pick<Daily, "goal" | "mode">): string {
  const { kind, n } = d.goal;
  if (kind === "win") return "WIN THE MATCH";
  if (kind === "banks") {
    return n === 1 ? "SCORE A FLAG YOURSELF" : `SCORE ${n} FLAGS YOURSELF`;
  }
  if (kind === "steals") return n === 1 ? "GRAB A FLAG" : `GRAB ${n} FLAGS`;
  return n === 1 ? "POP A RIVAL" : `POP ${n} RIVALS`;
}

/** How far along the goal a match got, and whether it's cleared. */
export function goalProgress(goal: DailyGoal, stats: MatchStats, won: boolean): { have: number; done: boolean } {
  const have = goal.kind === "win" ? (won ? 1 : 0) : goal.kind === "banks" ? stats.banks : goal.kind === "steals" ? stats.steals : stats.knockouts;
  return { have: Math.min(have, goal.n), done: have >= goal.n };
}

// ── DAILY CHALLENGES (Capture-the-Flag & Conquest Control) ───────────────────

export type ChallengeMode = "capture" | "conquest";

export type ChallengeMetric =
  | "banks"
  | "steals"
  | "saves"
  | "knockouts"
  | "streak"
  | "takedowns"
  | "items"
  | "flagCaps"
  | "support"
  | "assists"
  | "hits"
  | "revengePops"
  | "win";

export interface DailyChallengeReward {
  /** Bonus progression points paid immediately on completion. */
  points: number;
  /** Bonus mastery points paid to the animal you are currently riding (or your favorite). */
  mastery: number;
  /** Featured daily-exclusive cosmetic id (from mastery.ts) unlocked if not already owned. */
  cosmeticId: string;
  /** Extra fallback points paid if the player already owns `cosmeticId`. */
  ownedBonusPoints: number;
}

export interface DailyChallenge {
  /** Short save-safe alphanumeric id (matches progress.ts ID_SHAPE). */
  id: string;
  mode: ChallengeMode;
  title: string;
  description: string;
  metric: ChallengeMetric;
  target: number;
  reward: DailyChallengeReward;
}

export interface DailyChallengeSet {
  key: string;
  challenges: readonly DailyChallenge[];
  sweepReward: {
    title: string;
    points: number;
    mastery: number;
    cosmeticId: string;
    ownedBonusPoints: number;
  };
}

/** Capture-the-Flag objective-focused daily challenges (1 picked each day). */
const CAPTURE_OBJECTIVE_POOL: readonly DailyChallenge[] = [
  {
    id: "ctfbanks2",
    mode: "capture",
    title: "Flag Runner",
    description: "Bank 2 enemy flags in Capture-the-Flag",
    metric: "banks",
    target: 2,
    reward: { points: 130, mastery: 85, cosmeticId: "flagcrown", ownedBonusPoints: 90 },
  },
  {
    id: "ctfsteals3",
    mode: "capture",
    title: "Quick Heist",
    description: "Grab 3 enemy flags in Capture-the-Flag",
    metric: "steals",
    target: 3,
    reward: { points: 115, mastery: 75, cosmeticId: "starlight", ownedBonusPoints: 80 },
  },
  {
    id: "ctfsaves2",
    mode: "capture",
    title: "Home Guard",
    description: "Return 2 dropped team flags in Capture-the-Flag",
    metric: "saves",
    target: 2,
    reward: { points: 120, mastery: 80, cosmeticId: "starjump", ownedBonusPoints: 85 },
  },
  {
    id: "ctfwin1",
    mode: "capture",
    title: "Island Champion",
    description: "Win a Capture-the-Flag match",
    metric: "win",
    target: 1,
    reward: { points: 145, mastery: 95, cosmeticId: "flagcrown", ownedBonusPoints: 100 },
  },
];

/** Capture-the-Flag combat & momentum daily challenges (1 picked each day). */
const CAPTURE_COMBAT_POOL: readonly DailyChallenge[] = [
  {
    id: "ctfkos5",
    mode: "capture",
    title: "Island Brawler",
    description: "Score 5 knockouts in Capture-the-Flag",
    metric: "knockouts",
    target: 5,
    reward: { points: 110, mastery: 70, cosmeticId: "starlight", ownedBonusPoints: 80 },
  },
  {
    id: "ctfstreak3",
    mode: "capture",
    title: "Hot Pursuit",
    description: "Reach a 3-KO streak in Capture-the-Flag",
    metric: "streak",
    target: 3,
    reward: { points: 125, mastery: 85, cosmeticId: "starjump", ownedBonusPoints: 90 },
  },
  {
    id: "ctftake6",
    mode: "capture",
    title: "Team Playmaker",
    description: "Earn 6 knockouts or assists in Capture-the-Flag",
    metric: "takedowns",
    target: 6,
    reward: { points: 115, mastery: 75, cosmeticId: "flagcrown", ownedBonusPoints: 85 },
  },
  {
    id: "ctfitems3",
    mode: "capture",
    title: "Crate Raider",
    description: "Pick up 3 item crates in Capture-the-Flag",
    metric: "items",
    target: 3,
    reward: { points: 95, mastery: 65, cosmeticId: "starlight", ownedBonusPoints: 75 },
  },
  {
    id: "ctfrevenge1",
    mode: "capture",
    title: "Sweet Revenge",
    description: "Score a Revenge Pop on your Nemesis in Capture-the-Flag",
    metric: "revengePops",
    target: 1,
    reward: { points: 130, mastery: 85, cosmeticId: "starjump", ownedBonusPoints: 90 },
  },
];

/** Conquest Control sector-objective daily challenges (1 picked each day). */
const CONQUEST_SECTOR_POOL: readonly DailyChallenge[] = [
  {
    id: "cnqcap2",
    mode: "conquest",
    title: "Zone Capturer",
    description: "Help capture 2 control flags in Conquest Control",
    metric: "flagCaps",
    target: 2,
    reward: { points: 135, mastery: 90, cosmeticId: "beret", ownedBonusPoints: 95 },
  },
  {
    id: "cnqcap3",
    mode: "conquest",
    title: "Frontline Commander",
    description: "Help capture 3 control flags in Conquest Control",
    metric: "flagCaps",
    target: 3,
    reward: { points: 160, mastery: 105, cosmeticId: "beret", ownedBonusPoints: 110 },
  },
  {
    id: "cnqwin1",
    mode: "conquest",
    title: "Total Control",
    description: "Win a Conquest Control match",
    metric: "win",
    target: 1,
    reward: { points: 155, mastery: 100, cosmeticId: "victoryroll", ownedBonusPoints: 105 },
  },
  {
    id: "cnqsup3",
    mode: "conquest",
    title: "Frontline Support",
    description: "Earn 3 revives or assists in Conquest Control",
    metric: "support",
    target: 3,
    reward: { points: 120, mastery: 85, cosmeticId: "aurora", ownedBonusPoints: 85 },
  },
];

/** Conquest Control combat & pressure daily challenges (1 picked each day). */
const CONQUEST_COMBAT_POOL: readonly DailyChallenge[] = [
  {
    id: "cnqkos6",
    mode: "conquest",
    title: "Battlefield Ace",
    description: "Score 6 knockouts in Conquest Control",
    metric: "knockouts",
    target: 6,
    reward: { points: 120, mastery: 80, cosmeticId: "aurora", ownedBonusPoints: 85 },
  },
  {
    id: "cnqstreak4",
    mode: "conquest",
    title: "Shock Trooper",
    description: "Reach a 4-KO streak in Conquest Control",
    metric: "streak",
    target: 4,
    reward: { points: 135, mastery: 90, cosmeticId: "victoryroll", ownedBonusPoints: 95 },
  },
  {
    id: "cnqast3",
    mode: "conquest",
    title: "Squad Assist",
    description: "Earn 3 assists in Conquest Control",
    metric: "assists",
    target: 3,
    reward: { points: 105, mastery: 75, cosmeticId: "aurora", ownedBonusPoints: 80 },
  },
  {
    id: "cnqhits20",
    mode: "conquest",
    title: "Suppressive Fire",
    description: "Land 20 hits on rivals in Conquest Control",
    metric: "hits",
    target: 20,
    reward: { points: 100, mastery: 70, cosmeticId: "beret", ownedBonusPoints: 75 },
  },
  {
    id: "cnqrevenge1",
    mode: "conquest",
    title: "Payback Time",
    description: "Score a Revenge Pop on your Nemesis in Conquest Control",
    metric: "revengePops",
    target: 1,
    reward: { points: 140, mastery: 90, cosmeticId: "victoryroll", ownedBonusPoints: 95 },
  },
];

/** Every challenge definition, indexed by id. */
export const ALL_DAILY_CHALLENGES: readonly DailyChallenge[] = [
  ...CAPTURE_OBJECTIVE_POOL,
  ...CAPTURE_COMBAT_POOL,
  ...CONQUEST_SECTOR_POOL,
  ...CONQUEST_COMBAT_POOL,
];

/**
 * Today's 4 rotating Daily Challenges (2 Capture-the-Flag + 2 Conquest Control) plus the Daily Sweep grand reward.
 * Deterministically seeded from the calendar date (separate from `dailyFor` so pinned Daily Flag snapshots never shift).
 */
export function dailyChallengesFor(date: Date | string): DailyChallengeSet {
  const key = typeof date === "string" ? date : dayKey(date);
  const rng = mulberry32(seedOf(`challenges:${key}`));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const ctfObj = pick(CAPTURE_OBJECTIVE_POOL);
  const ctfCom = pick(CAPTURE_COMBAT_POOL);
  const cnqSec = pick(CONQUEST_SECTOR_POOL);
  const cnqCom = pick(CONQUEST_COMBAT_POOL);
  return {
    key,
    challenges: [ctfObj, ctfCom, cnqSec, cnqCom],
    sweepReward: {
      title: "Daily Sweep",
      points: 250,
      mastery: 150,
      cosmeticId: "sunhalo",
      ownedBonusPoints: 180,
    },
  };
}

/** Human-readable mode title for a daily challenge. */
export function challengeModeLabel(mode: ChallengeMode): string {
  return mode === "capture" ? "Capture the Flag" : "Conquest Control";
}

/** Formatted countdown until the local midnight daily reset (e.g. "9h 14m"). */
export function timeUntilDailyReset(now: Date = new Date()): string {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const mins = Math.max(1, Math.ceil((nextMidnight.getTime() - now.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
