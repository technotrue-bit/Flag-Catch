/**
 * Work done ahead of time, while the game is idle on a menu, so it isn't done when a match starts.
 *
 * Everything the game shows ships inside the app (no downloads), but a few things are built on the phone the first
 * time they're needed: each kind of animal in each team's colors is one. The queue hands out one small job at a time,
 * only while `idle()` says the game is sitting on a menu with no loading screen up, and waits between jobs so menus
 * keep their frame rate. A job that is already done (built by a match first) costs nothing.
 */

export type Later = (cb: () => void, ms: number) => unknown;

export class IdleQueue {
  private readonly jobs: Array<() => void> = [];
  private waiting = false;

  constructor(
    /** True while it's a good moment for a job: on a menu, nothing loading, the page in view. */
    private readonly idle: () => boolean,
    private readonly later: Later,
    /** Milliseconds between jobs (and between checks while the game is busy). */
    private readonly gap = 120,
  ) {}

  get left(): number {
    return this.jobs.length;
  }

  add(...jobs: Array<() => void>): void {
    this.jobs.push(...jobs);
    this.wait();
  }

  private wait(): void {
    if (this.waiting || !this.jobs.length) return;
    this.waiting = true;
    this.later(() => {
      this.waiting = false;
      this.run();
    }, this.gap);
  }

  private run(): void {
    if (this.jobs.length && this.idle()) {
      const job = this.jobs.shift()!;
      try {
        job();
      } catch {
        // A preload is only a head start: whatever failed is simply built when it's first needed.
      }
    }
    this.wait();
  }
}
