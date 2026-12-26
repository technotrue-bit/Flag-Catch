/**
 * The long game, after the points track runs out: mastery, stars and
 * cosmetics.
 *
 * - Mastery: every animal levels up from the matches you play on it (your
 *   points, plus a little for winning and for turning up), from level 1 to
 *   MAX_LEVEL. It's per animal, so getting good with one shows.
 * - Stars: up to three on each world: win there, win there against Hard
 *   rivals, and find its hidden golden acorn.
 * - Cosmetics: hats, trails and victory dances, opened by total stars and by
 *   total mastery, so every kind of play pays toward something. A level up can
 *   also bring a surprise gift from a pool of extras (see award in progress.ts).
 *
 * Pure: the save lives in progress.ts, the drawing in cosmetics.ts.
 */
import type { Progress } from "./progress";

export const STAR = { win: 1, hard: 2, secret: 4 } as const;
export const STAR_MASK = 7;

/** Mastery points needed for each level: level 1 at 0, up to MAX_LEVEL. */
export const LEVELS = [0, 250, 700, 1400, 2500, 4000, 6000] as const;
export const MAX_LEVEL = LEVELS.length;

/** Mastery points a match pays the animal you played. */
export function masteryGain(score: number, result: "win" | "draw" | "loss"): number {
  return Math.max(0, Math.round(score)) + 20 + (result === "win" ? 60 : result === "draw" ? 25 : 0);
}

export function masteryLevel(points: number): number {
  let level = 1;
  for (let i = 1; i < LEVELS.length; i++) if (points >= LEVELS[i]) level = i + 1;
  return level;
}

/** How far through its level an animal is, 0 to 1 (1 at the top level). */
export function levelProgress(points: number): number {
  const level = masteryLevel(points);
  if (level >= MAX_LEVEL) return 1;
  const from = LEVELS[level - 1];
  return (points - from) / (LEVELS[level] - from);
}

/** An animal's mastery points over every device. */
export function masteryOf(p: Progress, animal: string): number {
  let n = 0;
  for (const row of Object.values(p.mx)) n += row[animal] ?? 0;
  return n;
}

/** Levels gained over all animals (each animal starts at 1, which counts 0). */
export function totalLevels(p: Progress): number {
  const animals = new Set<string>();
  for (const row of Object.values(p.mx)) for (const a of Object.keys(row)) animals.add(a);
  let n = 0;
  for (const a of animals) n += masteryLevel(masteryOf(p, a)) - 1;
  return n;
}

const bits = (n: number) => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);

export function totalStars(p: Progress): number {
  let n = 0;
  for (const b of Object.values(p.stars)) n += bits(b);
  return n;
}

export function secretsFound(p: Progress): number {
  let n = 0;
  for (const b of Object.values(p.stars)) if (b & STAR.secret) n++;
  return n;
}

export type CosmeticKind = "hat" | "trail" | "dance";

export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  name: string;
  /** What opens it: total stars, total mastery levels, golden acorns found; a surprise gift; or a daily challenge reward. */
  need: { stars?: number; levels?: number; secrets?: number; gift?: true; daily?: true };
}

/**
 * Every cosmetic. Ids are short so they fit the save's id rules. "none" and "spin" are always yours: "spin" is each
 * animal's own celebration (see celebrate.ts), and an earned dance is done in its place while you wear it.
 */
export const COSMETICS: readonly Cosmetic[] = [
  { id: "none", kind: "hat", name: "No hat", need: {} },
  { id: "party", kind: "hat", name: "Party hat", need: { stars: 1 } },
  { id: "flower", kind: "hat", name: "Flower", need: { levels: 2 } },
  { id: "tophat", kind: "hat", name: "Top hat", need: { stars: 6 } },
  { id: "propeller", kind: "hat", name: "Propeller cap", need: { levels: 8 } },
  { id: "wizard", kind: "hat", name: "Wizard hat", need: { stars: 16 } },
  { id: "acornhat", kind: "hat", name: "Golden acorn", need: { secrets: 3 } },
  { id: "bow", kind: "hat", name: "Big bow", need: { gift: true } },
  { id: "pirate", kind: "hat", name: "Pirate hat", need: { gift: true } },
  { id: "flagcrown", kind: "hat", name: "Golden Flag Crown", need: { daily: true } },
  { id: "beret", kind: "hat", name: "Conquest Beret", need: { daily: true } },
  { id: "sunhalo", kind: "hat", name: "Sunburst Halo", need: { daily: true } },

  { id: "notrail", kind: "trail", name: "No trail", need: {} },
  { id: "sparkle", kind: "trail", name: "Sparkles", need: { levels: 1 } },
  { id: "hearts", kind: "trail", name: "Hearts", need: { stars: 4 } },
  { id: "bubbles", kind: "trail", name: "Bubbles", need: { levels: 5 } },
  { id: "rainbow", kind: "trail", name: "Rainbow", need: { stars: 12 } },
  { id: "goldtrail", kind: "trail", name: "Gold dust", need: { secrets: 8 } },
  { id: "confetti", kind: "trail", name: "Confetti", need: { gift: true } },
  { id: "starlight", kind: "trail", name: "Starlight Ribbon", need: { daily: true } },
  { id: "aurora", kind: "trail", name: "Aurora Pulse", need: { daily: true } },

  { id: "spin", kind: "dance", name: "Their own move", need: {} },
  { id: "flip", kind: "dance", name: "Backflip", need: { levels: 4 } },
  { id: "wiggle", kind: "dance", name: "Wiggle", need: { stars: 9 } },
  { id: "bounce", kind: "dance", name: "Bounce bounce", need: { levels: 12 } },
  { id: "twirl", kind: "dance", name: "Tiptoe twirl", need: { gift: true } },
  { id: "starjump", kind: "dance", name: "Star Jump", need: { daily: true } },
  { id: "victoryroll", kind: "dance", name: "Victory Barrel", need: { daily: true } },
];

export const DEFAULT_LOOK = { hat: "none", trail: "notrail", dance: "spin" } as const;

export function cosmetic(id: string): Cosmetic | undefined {
  return COSMETICS.find((c) => c.id === id);
}

/** Every cosmetic open on this save: by stars, levels and acorns, plus gifts and daily rewards kept in `extra`. */
export function cosmeticsOpen(p: Progress): Set<string> {
  const stars = totalStars(p);
  const levels = totalLevels(p);
  const secrets = secretsFound(p);
  const open = new Set<string>();
  for (const c of COSMETICS) {
    const n = c.need;
    if (n.gift || n.daily) {
      if (p.extra.includes(c.id)) open.add(c.id);
      continue;
    }
    if ((n.stars ?? 0) <= stars && (n.levels ?? 0) <= levels && (n.secrets ?? 0) <= secrets) open.add(c.id);
  }
  return open;
}

/** How a locked cosmetic is opened, in a few words. */
export function needText(c: Cosmetic): string {
  const n = c.need;
  if (n.daily) return "Daily Challenge";
  if (n.gift) return "Surprise gift";
  if (n.stars) return `${n.stars} ★`;
  if (n.levels) return `${n.levels} mastery`;
  if (n.secrets) return `${n.secrets} acorns`;
  return "";
}

/** A small, steady hash: the same inputs always roll the same gift. */
function roll(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Chance a level up brings a surprise gift. */
export const GIFT_CHANCE = 0.4;

/**
 * A surprise gift for reaching `level` with `animal`: a gift-only cosmetic not
 * yet owned, or null. The roll is fixed by the device, animal and level, so a
 * reload can't reroll it.
 */
export function giftFor(p: Progress, device: string, animal: string, level: number): string | null {
  const left = COSMETICS.filter((c) => c.need.gift && !p.extra.includes(c.id));
  if (!left.length || roll(`${device}|${animal}|${level}`) >= GIFT_CHANCE) return null;
  return left[Math.floor(roll(`${animal}|${level}|${device}|pick`) * left.length)].id;
}

/** A chosen look that's still open, each part falling back to the default. */
export function wornLook(p: Progress, want: { hat: string; trail: string; dance: string }): { hat: string; trail: string; dance: string } {
  const open = cosmeticsOpen(p);
  const ok = (id: string, kind: CosmeticKind, d: string) => (open.has(id) && cosmetic(id)?.kind === kind ? id : d);
  return { hat: ok(want.hat, "hat", DEFAULT_LOOK.hat), trail: ok(want.trail, "trail", DEFAULT_LOOK.trail), dance: ok(want.dance, "dance", DEFAULT_LOOK.dance) };
}
