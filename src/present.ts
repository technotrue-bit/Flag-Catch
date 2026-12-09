/**
 * Changing the canvas's size, even to the size it already has, wipes what's
 * drawn on it (setting a canvas's width or height always clears it). If that
 * happens anywhere but just before a draw, the phone shows the wiped canvas
 * for a frame: a flash of the page's plain blue over the whole game. That's
 * what happened when the frame rate safety net changed sharpness right after
 * a frame was drawn, and when a phone's resize events (the address bar or the
 * toolbar coming and going) arrived between frames.
 *
 * So size changes are only asked for here, and made in the frame, just
 * before it's drawn, and only when something actually changed.
 */

/** What the sizer needs of the renderer: three.js's WebGLRenderer fits. */
export interface Sizable {
  getPixelRatio(): number;
  setPixelRatio(r: number): void;
  setSize(w: number, h: number, updateStyle?: boolean): void;
}

export class CanvasSizer {
  private w = 0;
  private h = 0;
  private ratio = 1;
  private laid = { w: -1, h: -1, ratio: -1 };

  /** Ask for a new size in CSS pixels; made at the next `apply`. */
  size(w: number, h: number): void {
    this.w = Math.max(1, Math.floor(w));
    this.h = Math.max(1, Math.floor(h));
  }

  /** Ask for a new sharpness; made at the next `apply`. */
  pixelRatio(r: number): void {
    this.ratio = r;
  }

  /** True while a change is waiting: that frame must be drawn, not skipped. */
  get due(): boolean {
    return this.w !== this.laid.w || this.h !== this.laid.h || this.ratio !== this.laid.ratio;
  }

  /**
   * Call just before drawing. Resizes the canvas only if something changed,
   * and then calls `after` with the new size and sharpness (for the passes).
   * True if it did.
   */
  apply(renderer: Sizable, after?: (w: number, h: number, ratio: number) => void): boolean {
    if (!this.due) return false;
    // Both of these wipe the canvas; fine here, as the frame is drawn next.
    if (renderer.getPixelRatio() !== this.ratio) renderer.setPixelRatio(this.ratio);
    renderer.setSize(this.w, this.h, false);
    this.laid = { w: this.w, h: this.h, ratio: this.ratio };
    after?.(this.w, this.h, this.ratio);
    return true;
  }
}
