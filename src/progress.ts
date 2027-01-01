/**
 * Points, unlocks and best scores, kept on the phone. Every match pays your
 * own points plus a bonus for a win; points add up and open new animals,
 * worlds and Playful mode along the way. Pure logic over a tiny store, so
 * the tests can run it without a browser.
 */
import {
  type ChallengeMetric,
  type ChallengeMode,
  DAILY_BONUS,
  type DailyChallenge,
  dailyChallengesFor,
  dayBefore,
} from "./daily";
import type { Mode } from "./sim";
import { cosmetic, cosmeticsOpen, giftFor, masteryGain, masteryLevel, masteryOf, STAR, STAR_MASK } from "./mastery";

export interface DailyChallengesState {
  /** Local date YYYY-MM-DD these counts belong to, or "" before any daily challenge progress. */
  day: string;
  /** Live progress per challenge id on `day`. */
  prog: Record<string, number>;
  /** Challenge ids already completed & paid out on `day` (sorted). */
  done: string[];
  /** True once the all-4 Daily Sweep grand bonus has been paid out on `day`. */
  sweep: boolean;
}

export interface Progress {
  /** Points earned over every match. */
  points: number;
  /** Your best match points on each world. */
  best: Record<string, number>;
  played: number;
  wins: number;
  /** Things opened outside the points track (the first seven animals for players from before unlocks). */
  extra: string[];
  /**
   * What each device earned, by a random device id. points, played and wins are their sums, so two phones that
   * both played since the last sync add up instead of one overwriting the other.
   */
  dev: Record<string, Tally>;
  /** Daily Flag: the last day cleared, the run of days in a row up to it, and the longest run. */
  daily: DailyRun;
  /** Daily Challenges (Capture & Conquest): today's progress, completed ids, and sweep status. */
  challenges: DailyChallengesState;
  /**
   * Mastery points each device earned with each animal (see mastery.ts). Kept per device, like `dev`, so two
   * phones' play adds up: an animal's mastery is the sum over devices.
   */
  mx: Record<string, Record<string, number>>;
  /** Stars won on each world, as bits (see STAR in mastery.ts). Merging two saves keeps every star either had. */
  stars: Record<string, number>;
}

export interface DailyRun {
  /** YYYY-MM-DD of the last day cleared, or "" before the first. */
  last: string;
  streak: number;
  best: number;
}

/** One device's running totals. Each only ever goes up. */
export interface Tally {
  points: number;
  played: number;
  wins: number;
}

export interface Unlock {
  at: number;
  animals?: string[];
  worlds?: string[];
  modes?: Mode[];
}

/** The unlock track. Everything at 0 is open from the start. */
export const UNLOCKS: readonly Unlock[] = [
  {
    at: 0,
    animals: ["lion", "wolf", "mammoth", "axolotl"],
    worlds: ["home", "timberlands", "snowpeak", "harbor"],
    modes: ["capture", "hoard", "deathmatch", "horde", "conquest"],
  },
  { at: 100, animals: ["penguin"], worlds: ["reef"] },
  { at: 250, animals: ["croc"] },
  { at: 450, animals: ["bird"], worlds: ["bluffs"] },
  { at: 700, animals: ["eagle"] },
  { at: 1000, worlds: ["frost"] },
  { at: 1350, animals: ["shark"] },
  { at: 1750, animals: ["goldfish"], worlds: ["lagoon"] },
  { at: 2200, animals: ["panther"], worlds: ["storm"] },
  { at: 2700, animals: ["flyfish"] },
  { at: 3250, animals: ["frog"], worlds: ["dunes"] },
  { at: 3850, animals: ["bat"], worlds: ["lava"], modes: ["playful"] },
  { at: 4500, animals: ["raven"] },
  { at: 5200, animals: ["turtle"] },
  { at: 0, animals: ["parrot", "python"] },
];

export const WIN_BONUS = 100;
export const DRAW_BONUS = 40;

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PROGRESS_KEY = "flagcatch.progress";
const DEVICE_KEY = "flagcatch.device";
/** Keys only a player from before unlocks would have. */
const LEGACY = ["flagcatch.size", "flagcatch.mode", "flagcatch.music"];
const CLASSIC = ["lion", "penguin", "croc", "bird", "eagle", "mammoth", "wolf"];
/** Enough phones, tablets and browsers for anyone; a save never grows past it. */
const MAX_DEVICES = 64;
const ID_SHAPE = /^[a-z0-9]{1,24}$/;
/**
 * A key a save may use for a world, device or animal. "constructor" has the right shape but is also a name every
 * plain object already answers to, so a save carrying it could reach past its own tables (as far as Object.keys).
 */
const ID = { test: (s: string): boolean => ID_SHAPE.test(s) && !(s in Object.prototype) };
/** Only a table's own entries, never what every object inherits. */
const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function freshChallenges(): DailyChallengesState {
  return { day: "", prog: {}, done: [], sweep: false };
}

export function fresh(): Progress {
  return {
    points: 0,
    best: {},
    played: 0,
    wins: 0,
    extra: [],
    dev: {},
    daily: { last: "", streak: 0, best: 0 },
    challenges: freshChallenges(),
    mx: {},
    stars: {},
  };
}

const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * This device's id, made once and kept with the save. It only tells this device's points apart from another's
 * inside the save; it is never sent anywhere else.
 */
export function deviceId(store: Store | null): string {
  try {
    const have = store?.getItem(DEVICE_KEY);
    if (have && ID.test(have)) return have;
  } catch {
    // Unreadable: make a new one.
  }
  const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");
  try {
    store?.setItem(DEVICE_KEY, id);
  } catch {
    // Private mode: the id lasts until the page closes.
  }
  return id;
}

/** Sets points, played and wins to the sums of the device tallies. */
function total(p: Progress): Progress {
  const t = Object.values(p.dev);
  p.points = t.reduce((n, d) => n + d.points, 0);
  p.played = t.reduce((n, d) => n + d.played, 0);
  p.wins = t.reduce((n, d) => n + d.wins, 0);
  return p;
}

/**
 * Reads a save from anywhere (this phone or an account), keeping only well formed values. A save from before device
 * tallies puts its totals under `device`.
 */
export function parse(raw: unknown, device: string): Progress {
  const p = fresh();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return p;
  const r = raw as Record<string, unknown>;
  if (typeof r.best === "object" && r.best !== null && !Array.isArray(r.best)) {
    for (const [world, score] of Object.entries(r.best)) if (ID.test(world) && count(score) > 0) p.best[world] = count(score);
  }
  if (typeof r.daily === "object" && r.daily !== null && !Array.isArray(r.daily)) {
    const d = r.daily as Record<string, unknown>;
    if (typeof d.last === "string" && DAY.test(d.last) && count(d.streak) > 0) p.daily = { last: d.last, streak: count(d.streak), best: Math.max(count(d.best), count(d.streak)) };
  }
  if (typeof r.challenges === "object" && r.challenges !== null && !Array.isArray(r.challenges)) {
    const c = r.challenges as Record<string, unknown>;
    if (typeof c.day === "string" && DAY.test(c.day)) {
      const prog: Record<string, number> = {};
      if (typeof c.prog === "object" && c.prog !== null && !Array.isArray(c.prog)) {
        for (const [id, n] of Object.entries(c.prog)) if (ID.test(id) && count(n) > 0) prog[id] = count(n);
      }
      const done = Array.isArray(c.done)
        ? [...new Set(c.done.filter((x): x is string => typeof x === "string" && ID.test(x)))].sort()
        : [];
      p.challenges = { day: c.day, prog, done, sweep: c.sweep === true };
    }
  }
  if (typeof r.stars === "object" && r.stars !== null && !Array.isArray(r.stars)) {
    for (const [world, bits] of Object.entries(r.stars)) if (ID.test(world) && count(bits) > 0) p.stars[world] = count(bits) & STAR_MASK;
  }
  if (typeof r.mx === "object" && r.mx !== null && !Array.isArray(r.mx)) {
    for (const [id, per] of Object.entries(r.mx)) {
      if (!ID.test(id) || typeof per !== "object" || per === null || Array.isArray(per) || Object.keys(p.mx).length >= MAX_DEVICES) continue;
      const row: Record<string, number> = {};
      for (const [animal, n] of Object.entries(per)) if (ID.test(animal) && count(n) > 0) row[animal] = count(n);
      p.mx[id] = row;
    }
  }
  if (Array.isArray(r.extra)) p.extra = [...new Set(r.extra.filter((x): x is string => typeof x === "string" && ID.test(x)))];
  const dev = typeof r.dev === "object" && r.dev !== null && !Array.isArray(r.dev) ? (r.dev as Record<string, unknown>) : null;
  if (dev && Object.keys(dev).length) {
    for (const [id, d] of Object.entries(dev)) {
      if (!ID.test(id) || typeof d !== "object" || d === null || Object.keys(p.dev).length >= MAX_DEVICES) continue;
      const t = d as Record<string, unknown>;
      p.dev[id] = { points: count(t.points), played: count(t.played), wins: count(t.wins) };
    }
  } else {
    const legacy = { points: count(r.points), played: count(r.played), wins: count(r.wins) };
    if (legacy.points || legacy.played) p.dev[device] = legacy;
  }
  return total(p);
}

export function load(store: Store | null, device = "local"): Progress {
  if (!store) return fresh();
  try {
    const raw = store.getItem(PROGRESS_KEY);
    if (raw) return parse(JSON.parse(raw), device);
    // Players from before unlocks keep the animals they already had.
    const p = fresh();
    if (LEGACY.some((k) => store.getItem(k) !== null)) p.extra = [...CLASSIC];
    return p;
  } catch {
    return fresh();
  }
}

export function save(store: Store | null, p: Progress): void {
  try {
    store?.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {
    // Private mode: progress lasts until the page closes.
  }
}

/**
 * Folds `other` into `into`: each device keeps its highest tally, best scores keep the higher one, extras add up.
 * Merging the same save twice, or in either order, gives the same result. Returns true when `into` changed.
 */
export function merge(into: Progress, other: Progress): boolean {
  const before = JSON.stringify(into);
  for (const [id, d] of Object.entries(other.dev)) {
    if (!ID.test(id)) continue;
    const mine = own(into.dev, id) ? into.dev[id] : undefined;
    if (!mine) {
      if (Object.keys(into.dev).length < MAX_DEVICES) into.dev[id] = { ...d };
      continue;
    }
    mine.points = Math.max(mine.points, d.points);
    mine.played = Math.max(mine.played, d.played);
    mine.wins = Math.max(mine.wins, d.wins);
  }
  for (const [world, score] of Object.entries(other.best)) if (ID.test(world)) into.best[world] = Math.max(own(into.best, world) ? into.best[world] : 0, score);
  for (const id of other.extra) if (!into.extra.includes(id)) into.extra.push(id);
  for (const [world, bits] of Object.entries(other.stars)) if (ID.test(world)) into.stars[world] = (own(into.stars, world) ? into.stars[world] : 0) | bits;
  for (const [id, per] of Object.entries(other.mx)) {
    if (!ID.test(id)) continue;
    const mine = own(into.mx, id) ? into.mx[id] : Object.keys(into.mx).length < MAX_DEVICES ? (into.mx[id] = {}) : null;
    if (!mine) continue;
    for (const [animal, n] of Object.entries(per)) if (ID.test(animal)) mine[animal] = Math.max(own(mine, animal) ? mine[animal] : 0, n);
  }
  // The run that reached the later day wins; on the same day, the longer one.
  const a = into.daily;
  const b = other.daily;
  const best = Math.max(a.best, b.best);
  if (b.last > a.last || (b.last === a.last && b.streak > a.streak)) into.daily = { last: b.last, streak: b.streak, best };
  else into.daily.best = best;
  // Daily challenges: the newer calendar day wins; on the same day, keep the highest progress and union completed ids.
  const ca = into.challenges;
  const cb = other.challenges;
  if (cb.day > ca.day) {
    into.challenges = { day: cb.day, prog: { ...cb.prog }, done: [...cb.done].sort(), sweep: cb.sweep };
  } else if (cb.day === ca.day && cb.day !== "") {
    for (const [id, n] of Object.entries(cb.prog)) {
      if (ID.test(id)) ca.prog[id] = Math.max(own(ca.prog, id) ? ca.prog[id] : 0, n);
    }
    const mergedDone = new Set<string>(ca.done);
    for (const id of cb.done) if (ID.test(id)) mergedDone.add(id);
    ca.done = [...mergedDone].sort();
    ca.sweep = ca.sweep || cb.sweep;
  }
  total(into);
  return JSON.stringify(into) !== before;
}

/** Everything open at this many points, plus any extras. */
export function unlocked(p: Progress, all = false): Set<string> {
  const open = new Set<string>(p.extra);
  for (const u of UNLOCKS) {
    if (!all && u.at > p.points) continue;
    for (const id of [...(u.animals ?? []), ...(u.worlds ?? []), ...(u.modes ?? [])]) open.add(id);
  }
  return open;
}

/** Points needed to open `id`, or 0 if it's open from the start. */
export function costOf(id: string): number {
  return UNLOCKS.find((u) => [...(u.animals ?? []), ...(u.worlds ?? []), ...(u.modes ?? [])].includes(id))?.at ?? 0;
}

/** The next step on the track, if any. */
export function nextUnlock(p: Progress): Unlock | undefined {
  return UNLOCKS.find((u) => u.at > p.points);
}

export interface Award {
  gained: number;
  /** Best score on this world beaten. */
  record: boolean;
  /** Ids opened by this match. */
  opened: string[];
  /** The animal played, its mastery level before and after, and its mastery points gained. */
  mastery?: { animal: string; from: number; to: number; gained: number };
  /** Stars this match won on its world (bits, see STAR). */
  stars?: number;
  /** Cosmetics this match opened (see cosmeticsOpen in mastery.ts). */
  gifts?: string[];
}

/** What else a match counts for, past its points. */
export interface MatchFacts {
  /** The animal you rode, for its mastery. */
  animal?: string;
  /** The rivals played Hard. */
  hard?: boolean;
}

/** Pay out a finished match: your points plus a win or draw bonus. */
export function award(
  p: Progress,
  world: string,
  myScore: number,
  result: "win" | "draw" | "loss",
  device = "local",
  facts: MatchFacts = {},
): Award {
  const before = unlocked(p);
  const giftsBefore = cosmeticsOpen(p);
  const gained = Math.max(0, Math.round(myScore)) + (result === "win" ? WIN_BONUS : result === "draw" ? DRAW_BONUS : 0);
  const mine = (p.dev[device] ??= { points: 0, played: 0, wins: 0 });
  mine.points += gained;
  mine.played++;
  if (result === "win") mine.wins++;
  total(p);
  const record = myScore > (p.best[world] ?? 0);
  if (record) p.best[world] = Math.round(myScore);
  const opened = [...unlocked(p)].filter((id) => !before.has(id));
  const out: Award = { gained, record, opened };
  if (facts.animal && ID.test(facts.animal)) {
    const from = masteryLevel(masteryOf(p, facts.animal));
    const add = masteryGain(myScore, result);
    const row = (p.mx[device] ??= {});
    row[facts.animal] = (row[facts.animal] ?? 0) + add;
    const to = masteryLevel(masteryOf(p, facts.animal));
    out.mastery = { animal: facts.animal, from, to, gained: add };
    // Each new level rolls once for a surprise gift (fixed by device, animal and level).
    for (let level = from + 1; level <= to; level++) {
      const gift = giftFor(p, device, facts.animal, level);
      if (gift) p.extra.push(gift);
    }
  }
  if (result === "win" && ID.test(world)) {
    const had = p.stars[world] ?? 0;
    const now = had | STAR.win | (facts.hard ? STAR.hard : 0);
    p.stars[world] = now;
    if (now !== had) out.stars = now & ~had;
  }
  out.gifts = [...cosmeticsOpen(p)].filter((id) => !giftsBefore.has(id));
  return out;
}

/**
 * The world's hidden golden acorn picked up: its secret star. Returns the cosmetics it opened, or null when this
 * world's acorn was already found.
 */
export function findSecret(p: Progress, world: string): string[] | null {
  if (!ID.test(world) || (p.stars[world] ?? 0) & STAR.secret) return null;
  const before = cosmeticsOpen(p);
  p.stars[world] = (p.stars[world] ?? 0) | STAR.secret;
  return [...cosmeticsOpen(p)].filter((id) => !before.has(id));
}

export interface DailyAward {
  /** Bonus points paid now (0 if today was already cleared). */
  bonus: number;
  /** Days in a row, today included. */
  streak: number;
  /** True the first time today is cleared. */
  first: boolean;
  /** Ids the bonus opened. */
  opened: string[];
}

/**
 * Today's goal cleared: the first clear of the day pays the bonus to this device and adds today to the streak
 * (a missed day starts it again at 1). Clearing it again the same day, or an earlier day's match finishing after a
 * later day was cleared, changes nothing.
 */
export function clearDaily(p: Progress, key: string, device = "local"): DailyAward {
  // Already cleared, or a match from an earlier day finished after a later one was cleared.
  if (p.daily.last >= key) return { bonus: 0, streak: p.daily.streak, first: false, opened: [] };
  const before = unlocked(p);
  const streak = p.daily.last === dayBefore(key) ? p.daily.streak + 1 : 1;
  p.daily = { last: key, streak, best: Math.max(p.daily.best, streak) };
  const mine = (p.dev[device] ??= { points: 0, played: 0, wins: 0 });
  mine.points += DAILY_BONUS;
  total(p);
  const opened = [...unlocked(p)].filter((id) => !before.has(id));
  return { bonus: DAILY_BONUS, streak, first: true, opened };
}

/** The streak as it stands on `key`: alive if the last clear was today or yesterday, else 0. */
export function streakOn(p: Progress, key: string): number {
  return p.daily.last === key || p.daily.last === dayBefore(key) ? p.daily.streak : 0;
}

// ── DAILY CHALLENGES TRACKING & REWARD PAYOUTS ───────────────────────────────

export interface ChallengeStatus {
  challenge: DailyChallenge;
  have: number;
  done: boolean;
  cosmeticOwned: boolean;
}

export interface DailyChallengesSnapshot {
  key: string;
  items: ChallengeStatus[];
  completedCount: number;
  totalCount: number;
  sweepDone: boolean;
  sweepCosmeticId: string;
  sweepCosmeticOwned: boolean;
  sweepPoints: number;
  sweepOwnedBonusPoints: number;
  sweepMastery: number;
}

export interface ChallengeCompletion {
  id: string;
  title: string;
  description: string;
  mode: ChallengeMode | "sweep" | "daily";
  points: number;
  mastery: number;
  /** Non-null when this completion unlocked a brand-new unique daily cosmetic. */
  unlockedCosmetic: { id: string; name: string; kind: "hat" | "trail" | "dance" } | null;
  /** Additional unlock-track items opened by the bonus points (animals/worlds/modes). */
  opened: string[];
  /** Optional custom reward badge label (e.g. streak count for Today's Flag). */
  badgeText?: string;
}

export type ChallengeDeltas = Partial<Record<ChallengeMetric, number>>;

/** Ensures `p.challenges` is scoped to `key`, resetting daily counts cleanly on a new calendar date. */
function ensureChallengeDay(p: Progress, key: string): DailyChallengesState {
  if (p.challenges.day !== key) {
    if (p.challenges.day < key) {
      p.challenges = { day: key, prog: {}, done: [], sweep: false };
    }
  }
  return p.challenges;
}

/** Read-only snapshot of today's Capture & Conquest daily challenges and current progress. */
export function challengeStatusFor(p: Progress, date: Date | string): DailyChallengesSnapshot {
  const set = dailyChallengesFor(date);
  const sameDay = p.challenges.day === set.key;
  const openCosmetics = cosmeticsOpen(p);
  const items: ChallengeStatus[] = set.challenges.map((ch) => {
    const done = sameDay && p.challenges.done.includes(ch.id);
    const rawHave = sameDay ? (p.challenges.prog[ch.id] ?? 0) : 0;
    const have = done ? ch.target : Math.min(ch.target, rawHave);
    return {
      challenge: ch,
      have,
      done,
      cosmeticOwned: openCosmetics.has(ch.reward.cosmeticId),
    };
  });
  return {
    key: set.key,
    items,
    completedCount: items.filter((x) => x.done).length,
    totalCount: items.length,
    sweepDone: sameDay && p.challenges.sweep,
    sweepCosmeticId: set.sweepReward.cosmeticId,
    sweepCosmeticOwned: openCosmetics.has(set.sweepReward.cosmeticId),
    sweepPoints: set.sweepReward.points,
    sweepOwnedBonusPoints: set.sweepReward.ownedBonusPoints,
    sweepMastery: set.sweepReward.mastery,
  };
}

/**
 * Applies live match deltas for `mode` (`capture` or `conquest`) to today's Daily Challenges.
 * Any challenge that crosses its target is immediately completed, paid out (points + mastery + unique cosmetic),
 * and returned so the HUD can drop down a delicious completion notification on the spot!
 */
export function recordChallengeProgress(
  p: Progress,
  date: Date | string,
  mode: Mode,
  deltas: ChallengeDeltas,
  opts: { device?: string; animal?: string } = {},
): { changed: boolean; completed: ChallengeCompletion[] } {
  if (mode !== "capture" && mode !== "conquest") return { changed: false, completed: [] };
  const set = dailyChallengesFor(date);
  if (p.challenges.day > set.key) return { changed: false, completed: [] };
  const state = ensureChallengeDay(p, set.key);
  const device = opts.device ?? "local";
  const animal = opts.animal && ID.test(opts.animal) ? opts.animal : undefined;
  let changed = false;
  const completed: ChallengeCompletion[] = [];

  for (const ch of set.challenges) {
    if (ch.mode !== mode) continue;
    if (state.done.includes(ch.id)) continue;
    const delta = deltas[ch.metric];
    if (!delta || delta <= 0) continue;
    const prev = state.prog[ch.id] ?? 0;
    // Streak challenges track highest streak achieved rather than summing streak events.
    const next = ch.metric === "streak" ? Math.max(prev, Math.floor(delta)) : prev + Math.floor(delta);
    const clamped = Math.min(ch.target, next);
    if (clamped !== prev) {
      state.prog[ch.id] = clamped;
      changed = true;
    }
    if (clamped >= ch.target) {
      state.done = [...new Set([...state.done, ch.id])].sort();
      changed = true;
      completed.push(payoutChallengeReward(p, ch.id, ch.title, ch.description, ch.mode, ch.reward, device, animal));
    }
  }

  // Check for Daily Sweep (all 4 challenges completed today!)
  if (completed.length > 0 && !state.sweep && set.challenges.every((ch) => state.done.includes(ch.id))) {
    state.sweep = true;
    changed = true;
    completed.push(
      payoutChallengeReward(
        p,
        "dailysweep",
        set.sweepReward.title,
        "Completed all 4 Daily Challenges today!",
        "sweep",
        {
          points: set.sweepReward.points,
          mastery: set.sweepReward.mastery,
          cosmeticId: set.sweepReward.cosmeticId,
          ownedBonusPoints: set.sweepReward.ownedBonusPoints,
        },
        device,
        animal,
      ),
    );
  }

  return { changed, completed };
}

function payoutChallengeReward(
  p: Progress,
  id: string,
  title: string,
  description: string,
  mode: ChallengeMode | "sweep",
  reward: { points: number; mastery: number; cosmeticId: string; ownedBonusPoints: number },
  device: string,
  animal?: string,
): ChallengeCompletion {
  const before = unlocked(p);
  let unlockedCosmetic: ChallengeCompletion["unlockedCosmetic"] = null;
  let pts = reward.points;
  const item = cosmetic(reward.cosmeticId);
  if (item && !p.extra.includes(item.id)) {
    p.extra.push(item.id);
    unlockedCosmetic = { id: item.id, name: item.name, kind: item.kind };
  } else {
    pts += reward.ownedBonusPoints;
  }
  const mine = (p.dev[device] ??= { points: 0, played: 0, wins: 0 });
  mine.points += pts;
  total(p);
  if (animal && reward.mastery > 0) {
    const row = (p.mx[device] ??= {});
    row[animal] = (row[animal] ?? 0) + reward.mastery;
  }
  const opened = [...unlocked(p)].filter((x) => !before.has(x));
  return {
    id,
    title,
    description,
    mode,
    points: pts,
    mastery: animal ? reward.mastery : 0,
    unlockedCosmetic,
    opened,
  };
}
