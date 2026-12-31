/**
 * What happens when something in the game throws. One bad frame is skipped and the match goes on. Several in a row and
 * the game has stopped, which the page's error screen says (see index.html), with a button to start again.
 *
 * Nothing else brings that screen on once the game is up. Some phone browsers run scripts of their own in the page, and
 * a canceled share rejects a promise: neither is a reason to cover a match that's running fine behind it.
 */

/** Bad frames in a row before the game gives up. Something passing is gone by the next one; something lasting never is. */
export const BAD_FRAMES = 5;

export interface FrameHooks {
  /** Asks for the next frame, after one that was skipped. */
  again(): void;
  /** Passes a skipped frame's error on, so the console and the tests still see it. */
  report(err: unknown): void;
  /** The first frame is drawn: the game is up. */
  up(): void;
  /** The game has stopped for good. */
  stopped(): void;
}

export class FrameGuard {
  private bad = 0;
  private isUp = false;
  private over = false;

  constructor(private readonly hooks: FrameHooks) {}

  /** Runs one frame. */
  run(draw: (now: number) => void, now: number): void {
    if (this.over) return;
    try {
      draw(now);
    } catch (err) {
      if (!this.isUp || ++this.bad >= BAD_FRAMES) this.stop(err);
      this.hooks.report(err);
      this.hooks.again();
    }
  }

  /** Called by the game at the end of each frame it draws (a fast screen's skipped refresh isn't one). */
  drew(): void {
    this.bad = 0;
    if (this.isUp) return;
    this.isUp = true;
    this.hooks.up();
  }

  /** Runs `work` the game can't go on without, such as building a match. If it throws, the game has stopped. */
  must(work: () => void): void {
    try {
      work();
    } catch (err) {
      this.stop(err);
    }
  }

  private stop(err: unknown): never {
    this.over = true;
    this.hooks.stopped();
    throw err;
  }
}

/** The page's error screen (see index.html): off duty while the game runs, and back on once it has stopped. */
export function domErrorScreen(doc?: Document): { up(): void; down(): void } {
  const el = () => (doc ?? document).getElementById("boot-error");
  return {
    up() {
      const screen = el();
      if (!screen) return;
      screen.dataset.up = "1";
      // Something passing may have brought it on while the game loaded.
      screen.style.display = "none";
    },
    down() {
      const screen = el();
      if (screen) screen.dataset.up = "";
    },
  };
}
