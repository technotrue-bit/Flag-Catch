import { type Match, startSpot } from "./sim";

/**
 * Keeping scenery off the places players start and come back.
 *
 * Trees and holiday decor are only drawn (you drive straight through them), so
 * one standing on a start spot hides your ride inside it: in December the hero
 * Christmas tree by each base sat about a meter from the first start spot, so
 * the menu preview and every match opened with you inside a tree.
 */

/** A spot scenery must stay clear of. */
export interface Keepout {
  x: number;
  z: number;
}

/** How many of each team's first start spots are kept clear (the humans' own spots are always kept). */
const KEPT_START_SPOTS = 8;

/** Where players start or come back to, worked out from the match as it is first made. */
export function spawnKeepouts(match: Match): Keepout[] {
  const out: Keepout[] = [];
  // Humans: wherever they actually stand now (the world is built as the match starts).
  for (const p of match.players) if (!p.cpu) out.push({ x: p.x, z: p.z });
  // The first turns of each team's starting spiral, whoever ends up on them.
  for (let team = 0; team < 2 && team < match.bases.length; team++) {
    const b = match.bases[team];
    const flip = team === 0 ? 1 : -1;
    for (let k = 0; k < KEPT_START_SPOTS; k++) {
      const [x, z] = startSpot(b, k, match.baseRadius, flip);
      out.push({ x, z });
    }
  }
  return out;
}

/** True when a piece of scenery at (x, z) stands at least `clear` meters from every kept spot. */
export function clearOfSpawns(keep: readonly Keepout[], x: number, z: number, clear: number): boolean {
  const c2 = clear * clear;
  for (const k of keep) if ((k.x - x) ** 2 + (k.z - z) ** 2 < c2) return false;
  return true;
}

/** Respawns land on a ring this far out from a base's middle (see respawn in sim.ts). */
export function respawnRing(match: Match): number {
  return match.baseRadius + 2;
}

/** How far the big Christmas tree by each base stands from the base's middle. */
export const HERO_TREE_CLEAR = 5;

/**
 * Places to try for the big Christmas tree beside a base, best first: its usual
 * side, then round the base, all far enough out to miss the respawn ring and
 * none on a start spot.
 */
export function heroBaseTreeSpots(match: Match, bi: number, keep: readonly Keepout[]): Array<[number, number]> {
  const b = match.bases[bi];
  const ang = Math.atan2(-b.x, -b.z) + Math.PI;
  const sideSign = bi % 2 === 0 ? 1 : -1;
  const dist = respawnRing(match) + HERO_TREE_CLEAR;
  const out: Array<[number, number]> = [];
  for (let k = 0; k < 16; k++) {
    // 0, +1, -1, +2, -2 ... eighths of a turn away from the usual side.
    const step = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const a = ang + step;
    const tx = b.x + Math.cos(a) * dist * sideSign;
    const tz = b.z - Math.sin(a) * dist * sideSign;
    if (clearOfSpawns(keep, tx, tz, HERO_TREE_CLEAR)) out.push([tx, tz]);
  }
  return out;
}
