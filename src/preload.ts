/**
 * Work done ahead of time, while the game is idle on a menu, so it isn't done when a match starts.
 *
 * Everything the game shows ships inside the app (no downloads), but a few things are built on the phone the first
 * time they're needed: each kind of animal in each team's colors is one. The queue hands out one small job at a time,
 * only while `idle()` says the game is sitting on a menu with no loading screen up, and waits between jobs so menus
 * keep their frame rate. A job that is already done (built by a match first) costs nothing. A longer job hands back
 * steps (see slices.ts), which are worked through a few milliseconds at a time.
 */
import { SLICE_MS, type Steps } from "./slices";

export type Later = (cb: () => void, ms: number) => unknown;
/** Hands back steps, or anything else when it's done. */
export type Job = () => unknown;

/** Milliseconds between slices of one job: a few frames. */
const SLICE_GAP = 40;

export class IdleQueue {
  private readonly jobs: Array<Job> = [];
  /** The job being worked through, when it came in steps. */
  private steps: Steps<unknown> | null = null;
  private waiting = false;

  constructor(
    /** True while it's a good moment for a job: on a menu, nothing loading, the page in view. */
    private readonly idle: () => boolean,
    private readonly later: Later,
    /** Milliseconds between jobs (and between checks while the game is busy). */
    private readonly gap = 120,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get left(): number {
    return this.jobs.length + (this.steps ? 1 : 0);
  }

  add(...jobs: Array<Job>): void {
    this.jobs.push(...jobs);
    this.wait();
  }

  private wait(): void {
    if (this.waiting || !this.left) return;
    this.waiting = true;
    this.later(() => {
      this.waiting = false;
      this.run();
    }, this.steps ? SLICE_GAP : this.gap);
  }

  private run(): void {
    if (this.left && this.idle()) {
      try {
        if (this.steps) this.slice(this.steps);
        else {
          const out = this.jobs.shift()!() as Steps<unknown> | undefined;
          this.steps = typeof out?.next === "function" ? out : null;
        }
      } catch {
        // A preload is only a head start: whatever failed is simply built when it's first needed.
        this.steps = null;
      }
    }
    this.wait();
  }

  private slice(steps: Steps<unknown>): void {
    const from = this.now();
    do {
      if (steps.next().done) {
        this.steps = null;
        return;
      }
    } while (this.now() - from < SLICE_MS);
  }
}
