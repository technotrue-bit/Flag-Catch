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
  /** Where the goal is on the screen, or null while it's off it. */
  goal: { x: number; y: number } | null;
}

/** Which way the arrow points from (x, y) at a goal on the screen. Level with it or lower, it's still pointed at from above. */
const aim = (goal: { x: number; y: number }, x: number, y: number): number => Math.atan2(goal.x - x, Math.min(-1, y - goal.y));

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
    const goal = { x: sx, y: sy };
    return { x, y, angle: aim(goal, x, y), goal };
  }
  const a = wrap(turn);
  return { x: inside(view.left + view.width / 2 + Math.sin(a) * view.width * 0.38), y, angle: a, goal: null };
}

/** The room the marker leaves between itself and what it keeps off: across, and up and down. */
const ROOM_X = 4;
const ROOM_Y = 4;
/** How far past a message's middle the goal swings before the marker changes sides, as a share of the view's width. */
const SWING = 0.07;

/**
 * Where the marker stands so it covers none of `pieces`: as near to `want` (see markerBand) as its row has room, or on the
 * next row down that has some, in the top half of the view. A message on its row (`line`) it stands beside, on the side the
 * goal lies on. `side` is the side it stood on last (-1 left, 1 right, 0 neither): it keeps to it while the goal sways about
 * the middle, so it doesn't hop to and fro as you run straight at it. Null when there's no room anywhere.
 */
export function standClear(want: MarkerSpot, chip: { half: number; tall: number }, view: Box, pieces: readonly Rect[], line: Rect | null, side: number): (MarkerSpot & { side: number }) | null {
  const { half, tall } = chip;
  const off = line ? [...pieces, line] : pieces;
  const mid = line ? line.x + line.w / 2 : 0;
  const past = want.x - mid;
  const first = !line ? 0 : side && past * side > -view.width * SWING ? side : past < 0 ? -1 : 1;
  const taken = (x: number, y: number) => off.some((q) => x + half + ROOM_X > q.x && x - half - ROOM_X < q.x + q.w && y + tall + ROOM_Y > q.y && y - tall - ROOM_Y < q.y + q.h);
  for (const s of first ? [first, -first] : [0]) {
    const lo = Math.max(view.left + half + 8, s > 0 ? mid : -Infinity);
    const hi = Math.min(view.left + view.width - half - 8, s < 0 ? mid : Infinity);
    for (let y = want.y; y + tall <= view.top + view.height / 2; ) {
      // The nearest place on this row: where it would be, or right beside one of the pieces.
      let x = NaN;
      const tries = (at: number) => {
        if (at < lo || at > hi || Math.abs(at - want.x) >= Math.abs(x - want.x) || taken(at, y)) return;
        x = at;
      };
      tries(Math.min(hi, Math.max(lo, want.x)));
      if (Number.isNaN(x))
        for (const q of off) {
          tries(q.x - half - ROOM_X);
          tries(q.x + q.w + half + ROOM_X);
        }
      if (!Number.isNaN(x)) return { x, y, side: s, goal: want.goal, angle: want.goal ? aim(want.goal, x, y) : want.angle };
      // No room: on to the row under the next piece that ends below this one.
      const row = y;
      y = Math.min(...off.map((q) => q.y + q.h + tall + ROOM_Y).filter((at) => at > row));
    }
  }
  return null;
}

/** Whether the marker can glide from one place to the other without crossing one of `pieces` or the message. If it can't, it's there at once. */
export function glides(from: { x: number; y: number }, to: { x: number; y: number }, chip: { half: number; tall: number }, pieces: readonly Rect[], line: Rect | null): boolean {
  const way: Rect = { x: Math.min(from.x, to.x) - chip.half, y: Math.min(from.y, to.y) - chip.tall, w: Math.abs(from.x - to.x) + chip.half * 2, h: Math.abs(from.y - to.y) + chip.tall * 2 };
  return !(line && overlaps(way, line)) && !pieces.some((q) => overlaps(way, q));
}

/** An angle brought into -PI..PI. */
export function wrap(a: number): number {
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}
