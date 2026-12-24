/**
 * Wayfinding: where you should head next, and where on screen to say so.
 *
 * The goal is whatever the match wants of you right now: the rival flag,
 * home while you carry one, your own flag when it's dropped or being run
 * off with, the nearest Conquest point you don't hold, or the nearest rival
 * in a brawl. The HUD shows it as one marker: over the goal itself while
 * it's on screen, and beside your animal, pointing the way, while it isn't.
 *
 * Pure, so the tests can run it.
 */
import { TEAMS } from "./palette";
import type { Match, Player, Team } from "./sim";

export type GoalKind = "steal" | "home" | "save" | "chase" | "point" | "rival";

export interface Goal {
  kind: GoalKind;
  x: number;
  z: number;
  /** Ground meters across from you. */
  dist: number;
  /** The word on the marker. */
  label: string;
  color: string;
  /** The rival carrying your flag, a Conquest point's index, or a rival's id; -1 for none. */
  ref: number;
  /** The flag it's about (index in the match's flags), or -1. */
  flag: number;
}

/**
 * A point nobody holds: dark, not the free-flag green, which sits too close
 * to the rivals' red for red-green color blind players.
 */
export const NEUTRAL = "#4a4160";

/** The short names of Conquest's five points, in the sim's order. */
export const POINT_BADGES = ["1", "C", "3", "W", "E"];

type GoalMatch = Pick<Match, "mode" | "flags" | "players" | "controlFlags" | "bases">;
type GoalPlayer = Pick<Player, "id" | "team" | "x" | "z" | "carrying" | "out">;

/** What to head for now, or null when nothing in particular. */
export function pickGoal(m: GoalMatch, me: GoalPlayer & { def?: { ship?: boolean } }): Goal | null {
  const mine: Team = me.team;
  const far = (x: number, z: number) => Math.hypot(x - me.x, z - me.z);
  let best: Goal | null = null;
  const offer = (g: Omit<Goal, "dist" | "flag"> & { flag?: number }) => {
    const dist = far(g.x, g.z);
    if (!best || dist < best.dist) best = { flag: -1, ...g, dist };
  };

  if (m.mode === "deathmatch") {
    for (const o of m.players) {
      if (o.team === mine || o.out > 0) continue;
      offer({ kind: "rival", x: o.x, z: o.z, label: "RIVAL", color: TEAMS[1].color, ref: o.id });
    }
    return best;
  }

  if (m.mode === "conquest") {
    m.controlFlags.forEach((cf, i) => {
      if (cf.owner === mine && !cf.contested) return;
      const theirs = cf.owner !== -1 && cf.owner !== mine;
      offer({ kind: "point", x: cf.x, z: cf.z, label: POINT_BADGES[i] ?? String(i + 1), color: theirs ? TEAMS[1].color : NEUTRAL, ref: i });
    });
    return best;
  }

  // Flag modes: Capture, Hoard, Playful and Horde.
  if (me.carrying >= 0) {
    let home = m.bases.find((b) => b.team === mine);
    let d = Infinity;
    for (const b of m.bases) {
      if (b.team !== mine) continue;
      const bd = far(b.x, b.z);
      if (bd < d) {
        d = bd;
        home = b;
      }
    }
    return home ? { kind: "home", x: home.x, z: home.z, dist: d, label: "HOME", color: TEAMS[0].color, ref: -1, flag: -1 } : null;
  }
  // A flag belongs to the base it sits in or was taken from (`team`); its
  // color is whose it was first (`owner`), which differs in Hoard.
  // A Shark Carrier's ship can't go and get one: all it can do about flags is shell whoever is running off with yours.
  const ashore = !me.def?.ship;
  m.flags.forEach((f, i) => {
    if (!ashore && f.state !== "carried") return;
    if (f.team === mine) {
      if (f.state === "dropped") offer({ kind: "save", x: f.x, z: f.z, label: "SAVE", color: TEAMS[0].color, ref: -1, flag: i });
      else if (f.state === "carried" && m.players[f.carrier]?.team !== mine) {
        offer({ kind: "chase", x: f.x, z: f.z, label: "STOP", color: TEAMS[1].color, ref: f.carrier, flag: i });
      }
    } else if (f.state !== "carried") {
      // A flag in their base, or dropped on the way, is there to take.
      offer({ kind: "steal", x: f.x, z: f.z, label: "FLAG", color: TEAMS[f.owner === mine ? 0 : 1].color, ref: -1, flag: i });
    }
  });
  return best;
}

/** The distance on the marker: to the meter up close, to five meters further out. */
export function distanceText(d: number): string {
  const m = d < 20 ? Math.round(d) : Math.round(d / 5) * 5;
  return `${m} m`;
}

/** Closer than this the goal is plain to see: the marker steps aside. */
export const NEAR = 7;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Pad {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface MarkerSpot {
  x: number;
  y: number;
  /** True when the marker sits over the goal itself. */
  over: boolean;
  /** Which way its arrow points, radians clockwise from straight up the screen. */
  angle: number;
}

/**
 * Where the marker goes. `ndc` is the goal projected to the screen
 * (-1..1 each way, `behind` when it's behind the camera); `turn` is which way
 * it lies from where the camera looks, clockwise from straight ahead; `me` is
 * your animal on the screen. On screen and clear of the `pad` margins, the
 * marker sits over the goal. Otherwise it circles your animal at `orbit`
 * pixels, on the goal's side, kept inside the margins.
 */
export function placeMarker(
  ndcX: number,
  ndcY: number,
  behind: boolean,
  turn: number,
  me: { x: number; y: number },
  view: Box,
  pad: Pad,
  orbit: number,
): MarkerSpot {
  const minX = view.left + pad.left;
  const maxX = view.left + view.width - pad.right;
  const minY = view.top + pad.top;
  const maxY = view.top + view.height - pad.bottom;
  const sx = view.left + (ndcX * 0.5 + 0.5) * view.width;
  const sy = view.top + (-ndcY * 0.5 + 0.5) * view.height;
  if (!behind && sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) return { x: sx, y: sy, over: true, angle: Math.PI };
  const a = wrap(turn);
  const x = Math.min(maxX, Math.max(minX, me.x + Math.sin(a) * orbit));
  const y = Math.min(maxY, Math.max(minY, me.y - Math.cos(a) * orbit));
  return { x, y, over: false, angle: a };
}

/** An angle brought into -PI..PI. */
export function wrap(a: number): number {
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}
