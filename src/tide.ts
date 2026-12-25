/**
 * The tide on a map that has one (Harbor City, see WorldDef.tide): the sea stands low for two minutes, comes in, stands
 * high for two minutes and goes out again. Where it stands comes from the match's clock and nothing else, so every phone
 * in a match, and a match opened again from a save, has the same sea. Pure math, safe in node.
 */

/** The sea at low and at high tide, in meters from its usual level (WATER_Y in terrain.ts). */
export interface TideRange {
  readonly low: number;
  readonly high: number;
}

/** Seconds: how long the sea stands at each level, how long it takes to move, and how far ahead the horn sounds. */
export const TIDE = { hold: 120, move: 20, warn: 15 } as const;
/** From one low tide to the next (s). A match starts as low tide does. */
export const TIDE_CYCLE = 2 * (TIDE.hold + TIDE.move);
/** Into the cycle, when the sea starts to come in, and when it starts to go out. */
const IN = TIDE.hold;
const OUT = TIDE.hold * 2 + TIDE.move;

/** How far into the cycle the match's clock is. A broken clock reads as the start. */
function phase(time: number): number {
  return time > 0 && time < Infinity ? time % TIDE_CYCLE : 0;
}

const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Where the sea stands: 0 at low tide, 1 at high, easing from one to the other. */
export function tideShare(time: number): number {
  const p = phase(time);
  return p < OUT ? ease((p - IN) / TIDE.move) : 1 - ease((p - OUT) / TIDE.move);
}

/** The sea's level (m) at this time of the match. */
export function tideLevel(range: TideRange, time: number): number {
  return range.low + (range.high - range.low) * tideShare(time);
}

/** The turn to come, or under way: which tide it brings, and the seconds until the sea starts to move (0 while it does). */
export function nextTurn(time: number): { to: "high" | "low"; in: number } {
  const p = phase(time);
  if (p < IN + TIDE.move) return { to: "high", in: Math.max(0, IN - p) };
  return { to: "low", in: Math.max(0, OUT - p) };
}

/** Seconds until the sea, going out, falls below `level`; 0 when it's below it now. */
export function untilLevel(range: TideRange, level: number, time: number): number {
  if (tideLevel(range, time) < level) return 0;
  const share = Math.min(1, Math.max(0, (level - range.low) / (range.high - range.low)));
  // How far into the ebb the share left is `share`: the inverse of ease().
  const at = 0.5 - Math.sin(Math.asin(1 - 2 * (1 - share)) / 3);
  const left = OUT + at * TIDE.move - phase(time);
  return Math.max(0, left);
}

/**
 * The turn whose horn sounds between two readings of the match's clock, if one does. Not after a jump (a match just
 * opened, a phone that was away): nobody wants to hear about a tide that has been and gone.
 */
export function turnCalled(before: number, now: number): "high" | "low" | null {
  if (!(now > before) || now - before > 2) return null;
  const was = nextTurn(before);
  const is = nextTurn(now);
  return was.to === is.to && was.in > TIDE.warn && is.in <= TIDE.warn ? is.to : null;
}

/** What the message line says as the horn sounds; `upChannel` to a captain whose ship has to leave a channel. */
export function tideLine(to: "high" | "low", upChannel: boolean): string {
  return to === "high" ? "TIDE COMING IN" : upChannel ? "TIDE GOING OUT: TO SEA!" : "TIDE GOING OUT";
}
