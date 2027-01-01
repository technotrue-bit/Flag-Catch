/**
 * What the rider pick says about each rider: its class and role, what its
 * attack does, its special (both short enough for one line on a phone), whether it suits the map, and how far off a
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
  support: "heals and speeds up its team",
};
const ROLE_NAMES: Record<Style, string> = {
  raider: "Raider",
  hunter: "Hunter",
  guardian: "Guardian",
  bomber: "Bomber",
  allrounder: "All rounder",
  support: "Support",
};

export function riderFacts(a: AnimalDef): RiderFacts {
  const cls = a.cls === "land" ? "Land" : a.cls === "water" ? "Water" : "Air";
  let attack: string;
  if (a.weapon === "mortar") attack = "A BITE up close, a mortar far off";
  else if (a.weapon === "net") attack = "Lock-on stun net, and a heal beam";
  else if (a.special === "healbeam") attack = "Hold-to-heal beam for teammates";
  else if (a.weapon === "minigun") attack = "Confetti minigun in heavy streams";
  else if (a.weapon === "gatling") attack = "Mini gun: marks rivals, you aim it";
  else if (a.weapon === "belly") attack = "Belly gun, or sniper: 1, 2, 3, BIG";
  else if (a.weapon === "sniper") attack = a.closeGun ? "Sniper, and an automatic close gun" : "Sniper: hold to aim, let go to fire";
  else if (a.cls === "air") attack = a.special === "glidedive" ? "Confetti spray, and a water boost" : "Confetti spray, and bombs on JUMP";
  else if (a.weapon === "shotgun") attack = "Confetti shotgun, best up close";
  else if (a.weapon === "smg") attack = "Confetti SMG in rapid bursts";
  else if (a.weapon === "bash") attack = a.blade ? "Ram that stuns, and a BLADE shield" : "Bash that sends rivals flying";
  else if (a.weapon === "rigguns") attack = "Two machine guns on the bumper";
  else if (a.weapon === "pistols") attack = "Pistols: lean and shoot, 2 at a stop";
  else if (a.weapon === "sledguns") attack = "Twin guns that pop out of the hood";
  else if (a.weapon === "sideguns") attack = "PURSUIT: side guns, and a GRAPPLE";
  else if (a.weapon === "sword") attack = "Sword: half a heart a swing";
  else attack = "Confetti throw with a long arc";
  let special: string;
  if (a.ability === "launch") special = "JETS or a rocket HELI, off your deck";
  else if (a.ability === "grenade") special = "GRENADE: lobbed at a rival ahead";
  else if (a.ability === "roar") special = "ROAR: stuns rivals and lifts your team";
  else if (a.ability === "escort") special = "ESCORT: 3 mini-fish rocket escorts";
  else if (a.ability === "healflag") special = "HEAL FLAG: plants a 16 m healing flag";
  else if (a.ability === "aaturret") special = "TURRET: 3 anti-air missiles, SMOKE";
  else if (a.ability === "laser") special = "LASER: 3 hearts. RAIN: 10 bombs";
  else if (a.ability === "shieldbash") special = "SHIELD: 2 hits, slide up to BASH. HOP";
  else if (a.ability === "ram") special = "BASH: 2 s stun + shove, ROCKET, HORN";
  else if (a.ability === "stickybomb") special = "BOMB: stay close 1.5 s to stick it on";
  else if (a.ability === "snowball") special = "SNOWBALL: ice that speeds up your team";
  else if (a.ability === "patrol") special = "CRUISER: slipstream, hide, SPIKES";
  else if (a.dive) special = "DIVE: slips under, out of reach";
  else if (a.cls === "water") special = "HOP: timed hops cross dry land";
  else if (a.special === "nuke") special = "BOMB, and a NUKE at 30 knockouts";
  else if (a.special === "jetmissile") special = "MISSILE: hold to lock, tap to fire";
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
