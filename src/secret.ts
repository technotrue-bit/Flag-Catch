/**
 * Secrets: every world hides one golden acorn, out of the way: far from the
 * bases and the flags, and up high where it can, so the players who go
 * exploring are the ones who find it. Finding it earns the world's third star
 * (see findSecret in progress.ts).
 *
 * The spot is fixed by the world and the island's size, so it's in the same
 * place every match and friends can tell each other where to look. Pure: the
 * ground is passed in, so the tests can use any island.
 */
import { mulberry32 } from "./rng";

export interface Spot {
  x: number;
  z: number;
}

/** How close you have to come to pick it up. */
export const ACORN_REACH = 2.4;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Where `world`'s acorn hides on an island `halfX` by `halfZ` meters. `ground`
 * gives the land height (below `water` is sea); `avoid` are the bases and
 * flags it keeps away from. Null if the island has no dry land at all.
 */
export function acornSpot(
  world: string,
  halfX: number,
  halfZ: number,
  ground: (x: number, z: number) => number,
  water: number,
  avoid: readonly Spot[],
  /** Spots that are no good (a bridge deck, lava): skipped. */
  blocked: (x: number, z: number) => boolean = () => false,
): Spot | null {
  const rng = mulberry32(hash(`${world}|${Math.round(halfX)}|${Math.round(halfZ)}`));
  let best: Spot | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 500; i++) {
    const x = (rng() * 2 - 1) * halfX * 0.92;
    const z = (rng() * 2 - 1) * halfZ * 0.92;
    const h = ground(x, z);
    if (h < water + 0.4 || blocked(x, z)) continue;
    // Not on a cliff edge: the ground round it is near the same height.
    const slope = Math.abs(ground(x + 1.5, z) - h) + Math.abs(ground(x, z + 1.5) - h);
    if (slope > 1.2) continue;
    let near = Infinity;
    for (const a of avoid) near = Math.min(near, Math.hypot(a.x - x, a.z - z));
    // Far from the action counts most; height and a little luck break ties.
    const score = Math.min(near, 90) + (h - water) * 1.5 + rng() * 6;
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  return best;
}

/** True when an animal at (x, z) is close enough to pick the acorn up. */
export function reaches(spot: Spot, x: number, z: number): boolean {
  return Math.hypot(spot.x - x, spot.z - z) <= ACORN_REACH;
}
