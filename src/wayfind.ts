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
import { overlaps } from "./clearview";
import type { Rect } from "./ds";
import { underCloak } from "./lift";
import { TEAMS } from "./palette";
import type { Match, Player, Team } from "./sim";
import { cloaked } from "./stealth";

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
      // (Not one who's cloaked, nor anyone in its talons: it would point them out.)
      if (o.team === mine || o.out > 0 || cloaked(o) || underCloak(m, o)) continue;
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

/** Closer than this, a rival flyer you're firing at is plain to see too, as long as they're in the picture. */
export const NEAR_AIR = 26;

/** The rival flyer you're firing at, or locking on to, while they're in the picture: how far off (m), and where they stand in it. */
export interface Quarry {
  id: number;
  dist: number;
  box: Rect;
}

/** Whether the marker, standing at `chip`, steps aside: what it points at is plain to see, or it would stand on the rival flyer you're after. */
export function stepsAside(goal: Goal, chip: Rect, after: Quarry | null): boolean {
  if (goal.dist < NEAR) return true;
  if (!after) return false;
  const them = goal.ref === after.id && (goal.kind === "rival" || goal.kind === "chase");
  return (them && after.dist < NEAR_AIR) || overlaps(chip, after.box, 2);
}

/**
 * Where the marker's middle goes so its chip, `half` wide and `tall` high each way, stands on none of `pieces`: it steps to
 * the side of each that's nearer `mid`, the middle of the view.
 */
export function stepOff(x: number, y: number, half: number, tall: number, pieces: readonly Rect[], mid: number): number {
  // Twice, as stepping off one can put it on the next.
  for (const q of [...pieces, ...pieces]) {
    if (x + half + 6 <= q.x || x - half - 6 >= q.x + q.w || y + tall + 6 <= q.y || y - tall - 6 >= q.y + q.h) continue;
    x = q.x + q.w / 2 < mid ? q.x + q.w + half + 10 : q.x - half - 10;
  }
  return x;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MarkerSpot {
  /** The chip's middle. */
  x: number;
  y: number;
  /** Which way its arrow points, radians clockwise from straight up the screen. */
  angle: number;
}

/**
 * Where the marker goes: always in a band along the top of the view, so it never stands over your animal or the ground
 * ahead of it. `ndc` is the goal projected to the screen (-1..1 each way, `behind` when it's behind the camera);
 * `turn` is which way it lies from where the camera looks, clockwise from straight ahead. While the goal is on screen
 * the marker stands straight above it and points down at it; otherwise it slides toward the side the goal is on.
 * `top` is the band's top edge, `half` and `tall` are half the chip's width and height.
 */
export function markerBand(ndcX: number, ndcY: number, behind: boolean, turn: number, view: Box, chip: { top: number; half: number; tall: number }): MarkerSpot {
  const y = chip.top + chip.tall;
  const min = view.left + chip.half + 8;
  const max = view.left + view.width - chip.half - 8;
  const inside = (x: number) => Math.min(max, Math.max(min, x));
  const sx = view.left + (ndcX * 0.5 + 0.5) * view.width;
  const sy = view.top + (-ndcY * 0.5 + 0.5) * view.height;
  if (!behind && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1) {
    const x = inside(sx);
    // Level with it or lower, it's still pointed at from above.
    return { x, y, angle: Math.atan2(sx - x, Math.min(-1, y - sy)) };
  }
  const a = wrap(turn);
  return { x: inside(view.left + view.width / 2 + Math.sin(a) * view.width * 0.38), y, angle: a };
}

/** An angle brought into -PI..PI. */
export function wrap(a: number): number {
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}
