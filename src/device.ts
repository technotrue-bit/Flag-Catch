/**
 * Is this a phone? Phones get a cooler default: Normal graphics and a lower
 * sharpness cap (see look.ts), because iPhones draw at 3x and a steady 60 at
 * that size is what makes them hot. Tablets and computers are left alone.
 *
 * Pure, so the tests can feed it a screen; `isPhone()` reads the real one.
 * iPhone Safari hides the model, so this goes by what it does show: a touch
 * screen, a dense display and a short side no wider than a big phone
 * (the iPhone 13 Pro Max is 428 CSS px).
 */
export interface ScreenFacts {
  coarsePointer: boolean;
  pixelRatio: number;
  /** The shorter side of the screen in CSS px. */
  shortSide: number;
}

/** Widest short side of a phone; the smallest iPad is 744. */
export const PHONE_MAX_SHORT_SIDE = 500;

export function looksLikePhone(s: ScreenFacts): boolean {
  return s.coarsePointer && s.pixelRatio >= 2 && s.shortSide > 0 && s.shortSide <= PHONE_MAX_SHORT_SIDE;
}

let cached: boolean | null = null;

export function isPhone(): boolean {
  if (cached !== null) return cached;
  try {
    cached = looksLikePhone({
      coarsePointer: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches,
      pixelRatio: window.devicePixelRatio || 1,
      shortSide: Math.min(screen.width, screen.height),
    });
  } catch {
    cached = false;
  }
  return cached;
}
