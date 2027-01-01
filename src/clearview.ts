/**
 * The game view belongs to the game. This says where everything else may stand during a match, and which one message
 * may show, so words never pile up over your animal or the ground ahead of it. The HUD lays its pieces out from these
 * boxes (hud.ts), and clearview.test.ts holds them to a share of the view.
 *
 * Upright (DS mode), the view keeps the score, your hearts and one slim zone row; a message runs in the strip between
 * the two screens, and a tip takes the scoreboard's place on the lower one. Sideways, a message is one short line
 * under the score.
 */
import type { DsLayout, Insets, Rect } from "./ds";

/** Everything that can want to say something, the most pressing first. Only the first that wants to shows. */
export const LINES = [
  "alert", // a missile locked on you, or a rival on your tail
  "out", // knocked out: when you're back
  "tide", // the sea's about to come in, or go out
  "work", // you're fixing a ride
  "tip", // the coach
  "steer", // how to steer, till you do
  "news", // what just happened
  "done", // a daily challenge cleared
  "chat", // a teammate's quick chat
  "goal", // the daily goal moved on
  "power", // a boost running down
  "boss", // the Stryker
  "cover", // cover close by
  "feed", // who knocked out whom
  "land", // whose land you just came into
] as const;
export type Line = (typeof LINES)[number];

/** The ones that show wherever they stand. The rest wait while they'd stand on the rival flyer you're after. */
const ANYWHERE: ReadonlySet<Line> = new Set<Line>(["alert", "out"]);

/** The one message that shows, out of those that want to. `onRival`: it would stand on the rival flyer you're after. */
export function pickLine(wants: Partial<Record<Line, boolean>>, onRival = false): Line | "" {
  return LINES.find((l) => wants[l] && (!onRival || ANYWHERE.has(l))) ?? "";
}

/** Seconds whose land you're in stays up after it changes, and the daily goal after it moves on. */
export const LAND_SHOW = 1.8;
export const GOAL_SHOW = 3;
/** Seconds the tide's warning shows, and how long it may wait for the line before it's no use any more. */
export const TIDE_SHOW = 4;
export const TIDE_WAIT = 14;

/** The most letters a tip may have, so it stays one short line on the smallest phone. */
export const TIP_LETTERS = 34;

/** The shortest line (px) with room for how far off a rival is in the warning about it, beside who, where and what to do. */
export const FAR_LINE = 246;

export interface ViewWants {
  w: number;
  h: number;
  inset: Insets;
  /** The two screens in DS mode, or null. */
  split: DsLayout | null;
  conquest: boolean;
  /** Hearts you have in all. */
  hearts: number;
  leftHanded: boolean;
  /** The thumb buttons on screen now, which the message line keeps clear of. */
  buttons?: readonly Rect[];
}

export interface ViewBoxes {
  /** The game view. */
  view: Rect;
  score: Rect;
  hearts: Rect;
  /** How big a heart is drawn. */
  heart: number;
  /** One small chip beside the hearts: your streak, your combo, or your ship's health while you fly off it. */
  chip: Rect;
  /** Conquest's five zones in a row. */
  zones: Rect | null;
  /** The one message. */
  line: Rect;
  /** The coach's tip: the line itself, or in DS mode the scoreboard's place on the lower screen. */
  tip: Rect;
  /** The corner map (sideways). */
  map: Rect | null;
  /** The small scoreboard (sideways), which steps back while a tip shows. */
  board: Rect | null;
}

/** A lower screen under this height (DS mode, the shortest phones) has its thumb buttons closer together. */
export const DS_SHORT = 306;

/** The corner map's width over its height. */
export const MAP_RATIO = 168 / 78;

const box = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
export const overlaps = (a: Rect, b: Rect, gap = 0): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** The part of the view that stays empty: your animal, and the ground ahead of it. */
export function middle(view: Rect): Rect {
  return { x: view.x + view.w * 0.25, y: view.y + view.h * 0.32, w: view.w * 0.5, h: view.h * 0.53 };
}

/** A sideways phone. A tablet or a desktop window has more room. */
export const isPhone = (w: number, h: number): boolean => Math.min(w, h) < 500;
/** The smallest phones, sideways. */
export const isTiny = (w: number, h: number): boolean => w <= 620 || h <= 330;

export function viewBoxes(o: ViewWants): ViewBoxes {
  const many = o.hearts > 5;
  if (o.split) {
    const { top: v, bottom: b } = o.split;
    const mid = v.x + v.w / 2;
    const sw = Math.min(156, v.w * 0.54);
    // Pause and PING stand in the corner: on the narrowest phones the score makes room for them.
    const score = box(Math.max(mid - sw / 2, v.x + 84), v.y + 5, sw, 25);
    const heart = many ? 11 : 14;
    const perRow = many ? 5 : o.hearts;
    const row2 = v.y + 37;
    const tipX = o.leftHanded ? b.x + 88 : b.x + 10;
    return {
      view: v,
      score,
      hearts: box(v.x + 7, row2, perRow * (heart + 1), Math.ceil(o.hearts / perRow) * (heart + 2)),
      heart,
      chip: box(v.x + v.w - 7 - 54, row2, 54, 17),
      zones: o.conquest ? box(mid - 72, row2 - 2, 144, 18) : null,
      // The strip between the screens.
      line: box(v.x + 4, v.y + v.h + 5, v.w - 8, 20),
      tip: box(tipX, b.y + 8, b.w - 98, 58),
      map: null,
      board: null,
    };
  }
  const phone = isPhone(o.w, o.h);
  const tiny = isTiny(o.w, o.h);
  const v = box(0, 0, o.w, o.h);
  const y = Math.max(tiny ? 7 : 10, o.inset.top);
  const l = Math.max(10, o.inset.left);
  const r = o.w - Math.max(10, o.inset.right);
  const mid = o.w / 2;
  const [sw, sh] = tiny ? [164, 30] : phone ? [o.w < 800 ? 184 : 204, o.w < 800 ? 32 : 36] : [240, 44];
  const score = box(mid - sw / 2, y, sw, sh);
  const heart = many ? 12 : tiny ? 16 : 19;
  const perRow = many ? 5 : o.hearts;
  // Pause and PING (its word too, where there's room) stand before the hearts.
  const hx = l + (tiny ? 92 : phone ? 100 : 156);
  const hearts = box(hx, y + (many ? 2 : tiny ? 6 : 9), perRow * (heart + 1), Math.ceil(o.hearts / perRow) * (heart + 2));
  const chip = box(hx, hearts.y + hearts.h + 5, 64, 17);
  const zones = o.conquest ? box(mid - (tiny ? 72 : 84), y + sh + 6, tiny ? 144 : 168, tiny ? 17 : 20) : null;
  const mw = tiny ? 92 : Math.min(168, Math.round(o.w * 0.165));
  const map = box(r - mw, y, mw, mw / MAP_RATIO);
  const lw = tiny ? 208 : phone ? Math.min(290, Math.round(o.w * 0.33)) : 360;
  const lh = tiny ? 20 : 24;
  const top = (zones ? zones.y + zones.h : score.y + sh) + 6;
  let line = box(mid - lw / 2, top, lw, lh);
  // On the smallest phones some thumb buttons reach past the middle: the line steps off them to the steering side.
  for (const q of o.buttons ?? []) {
    if (!overlaps(line, q, 8)) continue;
    line = o.leftHanded ? { ...line, x: Math.max(line.x, Math.ceil(q.x + q.w + 8)) } : { ...line, x: Math.min(line.x, Math.floor(q.x - 8 - line.w)) };
  }
  // Never off the screen, nor over the chip.
  if (line.x < l) line = { ...line, w: Math.max(150, line.w - (l - line.x)), x: l };
  if (line.x + line.w > r) line = { ...line, w: Math.max(150, r - line.x) };
  if (overlaps(line, chip, 4)) line = { ...line, y: chip.y + chip.h + 5 };
  const bw = phone ? 124 : 264;
  return { view: v, score, hearts, heart, chip, zones, line, tip: line, map, board: tiny ? null : box(r - bw, map.y + map.h + 8, bw, 78) };
}

/** How far down the view the words along its top reach, as a share of its height: the score, the zones, and the message where it runs over the view. */
export function brimOf(b: ViewBoxes): number {
  return Math.max(...words(b).map((q) => q.y + q.h - b.view.y)) / b.view.h;
}

/** How far those words reach to either side of the view's middle, in halves of its height. Beside them it's clear right up to its edge. */
export function brimWide(b: ViewBoxes): number {
  const mid = b.view.x + b.view.w / 2;
  return Math.max(...words(b).map((q) => Math.max(mid - q.x, q.x + q.w - mid))) / (b.view.h / 2);
}

const words = (b: ViewBoxes): Rect[] => [b.score, b.zones, b.line].filter((q): q is Rect => !!q && overlaps(q, b.view));

/** A round thumb button over the view: where its middle is from the view's, to the right and up, and how far it reaches from there, all in halves of the view's height. */
export interface ThumbSpot {
  x: number;
  y: number;
  r: number;
}

/** The `buttons` that stand over `view`, for the dogfight camera to keep you clear of (see dogcam.ts). Upright they're all below it. */
export function thumbsOf(view: Rect, buttons: readonly Rect[]): ThumbSpot[] {
  const half = view.h / 2;
  return buttons
    .filter((q) => overlaps(q, view))
    .map((q) => ({ x: (q.x + q.w / 2 - view.x - view.w / 2) / half, y: (view.y + half - q.y - q.h / 2) / half, r: Math.max(q.w, q.h) / 2 / half }));
}

/** Whether the message would stand on `them` in the view. (Upright it's off the view, between the screens.) */
export function lineOn(b: ViewBoxes, them: Rect): boolean {
  return overlaps(b.line, b.view) && overlaps(b.line, them);
}

/** The share of `view` under `boxes`, 0 to 1. Overlaps count once. */
export function covered(view: Rect, boxes: readonly (Rect | null)[], step = 2): number {
  let hit = 0;
  let all = 0;
  const list = boxes.filter((b): b is Rect => !!b);
  for (let y = view.y + step / 2; y < view.y + view.h; y += step)
    for (let x = view.x + step / 2; x < view.x + view.w; x += step) {
      all++;
      if (list.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) hit++;
    }
  return hit / all;
}
