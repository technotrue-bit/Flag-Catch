/**
 * A thumb sliding up off a held button, as on the Mech Frog's SHIELD: up fires once, and it's ready to again when the
 * thumb comes back down.
 */

/** How far up (px) the thumb slides to fire, and how near to where it last sat low it comes back to be ready again. */
export const SLIDE_UP = 26;
export const SLIDE_BACK = 12;

export class SlideUp {
  /** The lowest the thumb has been since it was last ready (screen y, down is more). */
  private low = 0;
  private high = 0;
  private spent = false;

  press(y: number): void {
    this.low = this.high = y;
    this.spent = false;
  }

  /** The thumb moved to `y`: whether that was a slide up. */
  move(y: number): boolean {
    if (this.spent) {
      this.high = Math.min(this.high, y);
      if (y - this.high < SLIDE_BACK) return false;
      this.press(y);
      return false;
    }
    this.low = Math.max(this.low, y);
    if (this.low - y < SLIDE_UP) return false;
    this.spent = true;
    this.high = y;
    return true;
  }
}
