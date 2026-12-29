/**
 * Each CPU's own read of the match, and how it learns from it.
 *
 * Every bot carries a tiny model of its own: a handful of numbers it reads off
 * the match when it comes back in (the score, who holds the map, how its
 * team's fights have been going, how its own last lives went, what the other
 * side is riding), a weight for each of them per way of playing, and what it
 * has learned this match about which ways of playing and which rides have
 * worked for it. On each respawn it scores four ways of playing (its "stance")
 * and every ride it may take, keeps what's working and changes what isn't.
 * After each life it nudges its weights toward what paid off, so two bots with
 * the same start drift apart over a match.
 *
 * It only thinks on a respawn and on a knockout, never per frame, and it's a
 * few dozen multiplies, so it costs nothing a phone would notice.
 * Pure and deterministic: all chance comes from the bot's own PRNG.
 */
import type { AnimalDef, Style } from "./animals";

export type Stance = "attack" | "defend" | "skirmish" | "support";
export const STANCES: readonly Stance[] = ["attack", "defend", "skirmish", "support"];

/** What a bot reads off the match when it respawns. Every value is about -1..1 (or 0..1). */
export interface MatchRead {
  /** Its team's lead: +1 well ahead, -1 well behind. */
  lead: number;
  /** How far through the match: 0 at the start, 1 at the end. */
  late: number;
  /** Who holds the map: +1 its team, -1 the other. */
  control: number;
  /** How its team's fights have gone lately: +1 winning them all, -1 losing them all. */
  fights: number;
  /** How its own last few lives went. */
  form: number;
  /** Share of the other team that flies, 0..1. */
  enemyAir: number;
}

/** The read as the model's inputs: a constant, the read, and "ahead late" / "behind late". */
export const FEATURES = 8;
export function features(r: MatchRead, out: number[] = new Array(FEATURES)): number[] {
  out[0] = 1;
  out[1] = r.lead;
  out[2] = r.late;
  out[3] = r.control;
  out[4] = r.fights;
  out[5] = r.form;
  out[6] = Math.max(0, r.lead) * r.late; // protect a lead as time runs out
  out[7] = Math.max(0, -r.lead) * r.late; // chase the game when time's short
  return out;
}

/**
 * The weights every bot starts from, one row per stance, one column per feature
 * (bias, lead, late, control, fights, form, aheadLate, behindLate). Behind, it
 * attacks; ahead late, it defends; winning fights, it presses them; losing
 * them, it sticks with the team.
 */
const PRIOR: Record<Stance, readonly number[]> = {
  attack: [0.25, -0.6, 0, 0.3, 0.45, 0.25, -0.6, 1.1],
  defend: [0.05, 0.55, 0, -0.35, -0.2, -0.15, 1.2, -0.8],
  skirmish: [0.15, -0.15, -0.1, 0, 0.6, 0.55, -0.3, 0.2],
  support: [0.0, 0, 0.1, -0.15, -0.75, -0.5, 0.2, -0.2],
};

/** The part of a bot's mind this module owns (all plain data, so a saved match keeps it). */
export interface AdaptMind {
  stance: Stance;
  /** False until its first respawn: before it has read anything, it plays as its personality says. */
  settled: boolean;
  /** Its weights, STANCES.length × FEATURES, row by row; starts at PRIOR and learns. */
  netW: number[];
  /** How well each stance has paid off for it this match, about -1..1. */
  stanceVal: number[];
  /** How well each ride it has tried has paid off for it, by animal id. */
  rideVal: Record<string, number>;
  /** Its team's recent fights as it heard of them, -1..1 (eased toward each result). */
  fightRead: number;
  /** Its own recent lives, -1..1. */
  form: number;
  /** This life so far: knockouts, the team lead and match time when it came in, and the inputs it chose on. */
  lifeKos: number;
  lifeLead: number;
  lifeT: number;
  lifeIn: number[];
  /** Why it last changed its game, for its teammates to hear ("" for no change). */
  why: string;
}

export interface Personality {
  aggression: number;
  boldness: number;
  objectiveFocus: number;
  independence: number;
  archetype: string;
}

/** Where a bot starts: the stance its personality leans to. */
export function firstStance(p: Personality): Stance {
  if (p.archetype === "rusher") return "attack";
  if (p.archetype === "tactician") return "defend";
  if (p.archetype === "brawler") return "skirmish";
  if (p.archetype === "flanker") return "attack";
  if (p.archetype === "opportunist") return "skirmish";
  return p.independence < 0.45 ? "support" : "attack";
}

export function makeAdapt(p: Personality): AdaptMind {
  const netW: number[] = [];
  for (const s of STANCES) netW.push(...PRIOR[s]);
  return {
    stance: firstStance(p),
    settled: false,
    netW,
    stanceVal: [0, 0, 0, 0],
    rideVal: {},
    fightRead: 0,
    form: 0,
    lifeKos: 0,
    lifeLead: 0,
    lifeT: 0,
    lifeIn: features({ lead: 0, late: 0, control: 0, fights: 0, form: 0, enemyAir: 0 }),
    why: "",
  };
}

export function cloneAdapt(a: AdaptMind): AdaptMind {
  return { ...a, netW: [...a.netW], stanceVal: [...a.stanceVal], rideVal: { ...a.rideVal }, lifeIn: [...a.lifeIn] };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** A teammate (or this bot) won a fight it knows of (`won`), or lost one; `weight` is how much it heard (1 close by). */
export function noteFight(a: AdaptMind, won: boolean, weight = 1): void {
  const k = 0.12 * weight;
  a.fightRead = clamp(a.fightRead + ((won ? 1 : -1) - a.fightRead) * k, -1, 1);
}

/** What one life was worth: knockouts, holding on a while, and whether the team gained ground; a knockout costs. */
export function lifeReward(a: AdaptMind, leadNow: number, timeNow: number): number {
  const lived = Math.max(0, timeNow - a.lifeT);
  const raw = a.lifeKos * 0.55 + Math.min(1.2, lived / 50) + (leadNow - a.lifeLead) * 1.6 - 0.9;
  return Math.tanh(raw);
}

/**
 * Learn from the life just ended (`reward` from lifeReward): the stance and ride it used are worth what it got,
 * and the weights that chose the stance move toward it, scaled by how far the result was from what it expected.
 */
export function learn(a: AdaptMind, ride: string, reward: number): void {
  const si = STANCES.indexOf(a.stance);
  const expected = a.stanceVal[si];
  a.stanceVal[si] = expected + (reward - expected) * 0.35;
  const rv = a.rideVal[ride] ?? 0;
  a.rideVal[ride] = rv + (reward - rv) * 0.35;
  a.form = clamp(a.form + (reward - a.form) * 0.4, -1, 1);
  const err = reward - expected;
  const base = si * FEATURES;
  for (let k = 0; k < FEATURES; k++) {
    a.netW[base + k] = clamp(a.netW[base + k] + 0.08 * err * a.lifeIn[k], -2.5, 2.5);
  }
}

/** Personality's pull toward each stance, so an aggressive bot needs more convincing to stop fighting. */
function lean(p: Personality, s: Stance): number {
  if (s === "attack") return (p.objectiveFocus - 0.6) * 0.5 + (p.boldness - 0.5) * 0.3;
  if (s === "defend") return (0.5 - p.aggression) * 0.45 + (p.objectiveFocus - 0.6) * 0.2;
  if (s === "skirmish") return (p.aggression - 0.5) * 0.6;
  return (0.55 - p.independence) * 0.5;
}

/**
 * Pick the stance for the coming life: the model's score for each, what each has paid this match, the bot's own
 * leanings, and a pull to stay on the current one (stronger while it's working). `noise` 0..1 from the bot's PRNG.
 */
export function chooseStance(
  a: AdaptMind,
  p: Personality,
  read: MatchRead,
  noise: () => number,
  jitter: number,
  strategicBias?: readonly number[],
): Stance {
  const f = features(read);
  let best: Stance = a.stance;
  let bestU = -Infinity;
  const cur = STANCES.indexOf(a.stance);
  for (let i = 0; i < STANCES.length; i++) {
    let u = 0;
    for (let k = 0; k < FEATURES; k++) u += a.netW[i * FEATURES + k] * f[k];
    if (strategicBias && i < strategicBias.length) {
      u += clamp(strategicBias[i], -1, 1) * 0.45;
    }
    u += a.stanceVal[i] * 0.6 + lean(p, STANCES[i]);
    if (i === cur) u += 0.2 + Math.max(0, a.stanceVal[i]) * 0.4;
    u += (noise() - 0.5) * jitter;
    if (u > bestU) {
      bestU = u;
      best = STANCES[i];
    }
  }
  a.lifeIn = f;
  a.settled = true;
  if (best !== a.stance) {
    a.why = whyLine(best, read);
    a.stance = best;
  } else {
    a.why = "";
  }
  return best;
}

/** What a bot says when it changes its game, in words that say what it saw. */
function whyLine(s: Stance, r: MatchRead): string {
  if (s === "attack") {
    if (r.lead < -0.2) return r.late > 0.6 ? "We're behind and running out of time. Push!" : "We're behind. Time to push!";
    if (r.fights > 0.25) return "We're winning fights. Let's press!";
    return "Switching it up. Going on the attack!";
  }
  if (s === "defend") {
    if (r.lead > 0.2) return r.late > 0.6 ? "We're ahead. Lock it down!" : "We're ahead. I'll hold what we've got.";
    if (r.control < -0.2) return "They own the map. I'm holding ours.";
    return "Switching it up. I'll hold the base.";
  }
  if (s === "skirmish") {
    if (r.fights > 0.2 || r.form > 0.2) return "Fights are going our way. Hunting!";
    return "Switching it up. Going hunting.";
  }
  if (r.fights < -0.2) return "We keep losing fights. Stick together!";
  return "Switching it up. Sticking with the team.";
}

/** How well each job suits each stance. */
const STYLE_FIT: Record<Stance, Record<Style, number>> = {
  attack: { raider: 1, bomber: 0.7, allrounder: 0.6, hunter: 0.4, guardian: 0.1, support: 0.35 },
  defend: { guardian: 1, hunter: 0.65, allrounder: 0.5, bomber: 0.4, raider: 0.1, support: 0.55 },
  skirmish: { hunter: 1, bomber: 0.8, allrounder: 0.7, guardian: 0.5, raider: 0.3, support: 0.6 },
  support: { support: 1, allrounder: 0.7, guardian: 0.6, hunter: 0.45, bomber: 0.35, raider: 0.3 },
};

export interface RideChoice {
  current: AnimalDef;
  options: readonly AnimalDef[];
  /** How well each option suits the map (lineup.ts worldFit), by id. */
  fit: (d: AnimalDef) => number;
  /** How many teammates (not counting this bot) ride each job. */
  teamStyles: Partial<Record<Style, number>>;
  teamSize: number;
  teamMedics: number;
  isMedic: boolean;
  allowMedic: boolean;
  read: MatchRead;
  /** Optional bounded counter-role affinity from the bot's Strategic Neural Net. */
  rideBias?: (d: AnimalDef) => number;
}

/** How good a ride looks to this bot for its stance right now. */
export function rideScore(a: AdaptMind, d: AnimalDef, c: RideChoice): number {
  let s = d.medic ? (a.stance === "support" ? 1.05 : 0.25) : STYLE_FIT[a.stance][d.style];
  s += (c.fit(d) - 1) * 0.6;
  s += (a.rideVal[d.id] ?? 0) * 0.7;
  // Lots of flyers on the other side: hunters and flyers of its own answer them.
  if (d.style === "hunter" || d.cls === "air") s += c.read.enemyAir * 0.3;
  // A team with a pile of one job wants something else.
  const same = c.teamStyles[d.style] ?? 0;
  if (!d.medic && c.teamSize > 0) s -= Math.max(0, same / c.teamSize - 0.34) * 1.2;
  if (d.medic) {
    if (!c.allowMedic) return -Infinity;
    const others = c.teamMedics - (c.isMedic ? 1 : 0);
    if (others >= Math.max(1, Math.floor(c.teamSize / 6))) s -= 0.8;
    else if (others === 0 && c.teamSize >= 6) s += 0.45;
  }
  if (c.rideBias) s += clamp(c.rideBias(d), -0.32, 0.32);
  return s;
}

/**
 * The ride for its next life, or null to keep the one it has. It keeps a ride that's working for it (and keeps it
 * more readily while the team is ahead); it changes when something else clearly suits what it now means to do.
 */
export function chooseRide(a: AdaptMind, c: RideChoice, noise: () => number): string | null {
  const keepBonus = 0.3 + Math.max(0, a.form) * 0.4 + Math.max(0, c.read.lead) * 0.3 + Math.max(0, a.rideVal[c.current.id] ?? 0) * 0.3;
  const curScore = rideScore(a, c.current, c) + keepBonus;
  let best: AnimalDef | null = null;
  let bestS = curScore + 0.12;
  for (const d of c.options) {
    if (d.id === c.current.id) continue;
    const s = rideScore(a, d, c) + (noise() - 0.5) * 0.15;
    if (s > bestS) {
      bestS = s;
      best = d;
    }
  }
  return best ? best.id : null;
}
