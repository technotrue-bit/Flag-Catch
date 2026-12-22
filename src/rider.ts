/**
 * What the rider pick says about each rider: its class and role, what its
 * attack does, its special, whether it suits the map, and how far off a
 * locked one is. Pure, so the tests can read it.
 */
import type { AnimalDef, Style } from "./animals";

export interface RiderFacts {
  /** "Land", "Water" or "Air". */
  cls: string;
  /** "Raider", "Medic"... */
  role: string;
  /** What the role means, in a few words. */
  roleLine: string;
  /** The attack button. */
  attack: string;
  /** The special button, or the move that stands in for one: "ROAR: …". */
  special: string;
}

const ROLE_LINES: Record<Style, string> = {
  raider: "made for grabbing flags and running",
  hunter: "chases down flag carriers",
  guardian: "holds the home base",
  bomber: "hits hard from the air",
  allrounder: "good at a bit of everything",
};
const ROLE_NAMES: Record<Style, string> = {
  raider: "Raider",
  hunter: "Hunter",
  guardian: "Guardian",
  bomber: "Bomber",
  allrounder: "All rounder",
};

export function riderFacts(a: AnimalDef): RiderFacts {
  const cls = a.cls === "land" ? "Land" : a.cls === "water" ? "Water" : "Air";
  let attack: string;
  if (a.weapon === "net") attack = "Lock-on capture net (hold to lock, 3s stun) & hold-to-heal beam";
  else if (a.special === "healbeam") attack = "Hold-to-heal beam for teammates";
  else if (a.weapon === "minigun") attack = "Confetti minigun: fast, heavy streams";
  else if (a.weapon === "sniper") attack = a.closeGun ? "Sniper cannon (hold FIRE, let go to shoot), and a close-in gun that fires by itself" : "Sniper cannon: hold FIRE to stop and aim, let go to shoot";
  else if (a.cls === "air") attack = a.special === "glidedive" ? "Confetti spray, and a dive boost over water" : "Confetti spray, and bombs on JUMP";
  else if (a.weapon === "shotgun") attack = "Confetti shotgun, best up close";
  else if (a.weapon === "smg") attack = "Confetti SMG in rapid bursts";
  else if (a.weapon === "bash") attack = a.blade ? "Bulldozer ram that stuns, and a BLADE shield up front" : "Forward bash that knocks rivals flying";
  else attack = "Confetti throw with a long arc";
  let special: string;
  if (a.ability === "grenade") special = "GRENADE: lobs a grenade at the nearest rival ahead";
  else if (a.ability === "roar") special = "ROAR: stuns rivals and lifts your team";
  else if (a.ability === "escort") special = "ESCORT: 3 mini-fish rocket escorts";
  else if (a.ability === "healflag") special = "HEAL FLAG: plants a 16 m healing flag";
  else if (a.ability === "aaturret") special = "TURRET: 3 lock-on missiles at flyers, and SMOKE to break locks";
  else if (a.dive) special = "DIVE: slips under water, out of reach";
  else if (a.cls === "water") special = "HOP: timed hops carry it across land";
  else if (a.special === "jetmissile") special = "MISSILE: hold to lock on, tap to fire straight";
  else if (a.cls === "air") special = "BOMB: drops bombs from the air";
  else special = "No special: it's all speed";
  return {
    cls,
    role: a.medic ? "Medic" : ROLE_NAMES[a.style],
    roleLine: a.medic ? "keeps the team going" : ROLE_LINES[a.style],
    attack,
    special,
  };
}

/** Whether a map's own list of best riders names this one. */
export function bestOn(world: { bestAnimals: readonly string[] }, a: AnimalDef): boolean {
  return world.bestAnimals.includes(a.name);
}

/** Points still to earn before a locked rider opens (never below zero). */
export function pointsToGo(cost: number, points: number): number {
  return Math.max(0, Math.ceil(cost - points));
}
