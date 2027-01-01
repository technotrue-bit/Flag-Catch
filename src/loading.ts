/**
 * The loading screen. index.html draws it before any script runs, so the page opens on it instead of a bare sky.
 * It stays up while the game builds (a kept match is put back, the island is made, the shaders are warmed) and lifts
 * once the game has drawn a few real frames, so the first, slow frames happen behind it.
 *
 * Starting a match from a menu builds a new island too, which stalls a phone for a moment. `loadThen` puts the
 * screen up, lets the browser paint it, and only then does the work. Its spinner moves on the compositor, so it keeps
 * turning while the game is busy.
 *
 * Kept small and free of game imports: boot.ts loads it before the game's code arrives.
 */

/** Frames the game draws after the work before the screen lifts: the first ones are the slow ones. */
export const SETTLE_FRAMES = 3;

export interface LoadingView {
  /** `card` is a picture of where you're going; without one it's the plain screen. */
  show(text: string, card?: HTMLElement | null): void;
  /** Starts the fade out; gone (and not catching taps) once it ends. */
  hide(): void;
  visible(): boolean;
}

type Raf = (cb: () => void) => unknown;

export class Loading {
  /** Frames still to draw before lifting; -1 when no lift is waiting. */
  private settle = -1;
  /** True while `loadThen` is waiting to run its work: a second tap must not start a second load. */
  private pending = false;

  constructor(
    private readonly view: LoadingView,
    private readonly raf: Raf,
  ) {}

  get busy(): boolean {
    return this.pending;
  }

  /** True while the screen is up (or still waiting to start its work). */
  get showing(): boolean {
    return this.pending || this.view.visible();
  }

  /** Puts the screen up (or changes its words). It stays until `done`. */
  show(text: string, card?: HTMLElement | null): void {
    this.settle = -1;
    this.view.show(text, card);
  }

  /** The work is done: lift the screen after the game has drawn a few frames. */
  done(frames = SETTLE_FRAMES): void {
    if (!this.view.visible()) return;
    this.settle = Math.max(0, frames);
    if (this.settle === 0) this.lift();
  }

  /** Called by the game after each frame it draws. */
  drew(): void {
    if (this.settle < 0) return;
    if (--this.settle <= 0) this.lift();
  }

  /**
   * Shows the screen, waits until it has been painted, then runs `work` and lifts the screen once the new scene has
   * drawn. Returns false (and does nothing) while another load is still waiting to start. `first` is slow work that can
   * be spread out (see slices.ts): the screen stays up and the page keeps answering till it's through, or has failed.
   */
  loadThen(text: string, work: () => void, card?: () => HTMLElement, first?: () => Promise<unknown> | null): boolean {
    if (this.pending) return false;
    this.pending = true;
    let place: HTMLElement | null = null;
    try {
      place = card?.() ?? null;
    } catch {
      // The picture is a nicety: the match must load without it.
    }
    this.show(text, place);
    // One frame to lay it out, the next to be sure it's on the glass before the main thread goes quiet.
    const go = () => {
      this.pending = false;
      try {
        work();
      } finally {
        this.done();
      }
    };
    this.raf(() =>
      this.raf(() => {
        const before = first?.();
        if (before) void before.then(go, go);
        else go();
      }),
    );
    return true;
  }

  private lift(): void {
    this.settle = -1;
    this.view.hide();
  }
}

/** The screen index.html put on the page. */
export function domLoadingView(doc?: Document): LoadingView {
  const el = () => (doc ?? document).getElementById("fc-loading");
  return {
    show(text, card) {
      const root = el();
      if (!root) return;
      root.querySelector(".fc-load-card")?.remove();
      if (card) root.querySelector(".fc-load-logo")?.before(card);
      root.classList.toggle("place", !!card);
      const words = root.querySelector(".fc-load-text");
      if (words) words.textContent = text;
      root.classList.remove("out");
      root.style.display = "";
      root.removeAttribute("aria-hidden");
    },
    hide() {
      const root = el();
      if (!root || root.classList.contains("out")) return;
      root.classList.add("out");
      root.setAttribute("aria-hidden", "true");
    },
    visible() {
      const root = el();
      return !!root && root.style.display !== "none" && !root.classList.contains("out");
    },
  };
}

/** Words for the first screen: putting a kept match back is the slow start. */
export function bootText(kept: boolean): string {
  return kept ? "Getting your match back…" : "Loading…";
}

/** The game's one loading screen. */
export const loading = new Loading(domLoadingView(), (cb) => requestAnimationFrame(cb));
