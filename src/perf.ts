/**
 * Measuring and pacing frames.
 * - FrameStats: the last few seconds of frames, for the performance overlay:
 *   frames a second, the typical and the slowest frames (p99 and the 1% lows),
 *   hitches, and how long the processor's share of each frame took.
 * - Pacer: on 120 Hz (and faster) screens the game is drawn at an even 60,
 *   not 120: the match only moves 60 times a second anyway, so the extra
 *   frames cost the phone heat for nothing. Battery saver holds 30.
 * - HeatWatch: notices when the same work starts taking much longer after a
 *   few minutes, the sign of a phone slowing itself down as it warms.
 * - Behind a menu (the title, the pick screen, the pause menu) the view is
 *   drawn at most at IDLE_FPS: nobody is steering, and those minutes of full
 *   speed drawing warmed the phone before the match even began.
 *
 * Pure, so the tests can feed them frame times.
 */

/** Frames kept for the numbers: about ten seconds at 60. */
const KEEP = 600;

/** The value `q` of the way up the sorted list (0 is the smallest, 1 the largest). */
export function percentile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (!n) return 0;
  const i = Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1));
  return sorted[i];
}

/** A frame this many times the typical one, and at least HITCH_MS long, is a hitch. */
export const HITCH_TIMES = 2.5;
export const HITCH_MS = 50;

export interface FrameSummary {
  /** Frames a second, over the frames kept. */
  fps: number;
  /** The typical frame, and the slowest 1 in 100, in ms. */
  p50: number;
  p99: number;
  /** The frame rate of the slowest 1% of frames. */
  low1: number;
  /** Hitches in the frames kept. */
  hitches: number;
  /** The processor's share of a typical frame (game, animation and handing the frame to the GPU), in ms. */
  cpu: number;
  /** The graphics chip's share of a typical frame in ms, where the browser can time it (else -1). */
  gpu: number;
}

export class FrameStats {
  private gaps = new Float64Array(KEEP);
  private cpus = new Float64Array(KEEP);
  private gpus = new Float64Array(KEEP);
  private n = 0;
  private at = 0;
  private gpuN = 0;
  private gpuAt = 0;
  private sorted = new Float64Array(KEEP);
  /** Hitches since the overlay opened. */
  totalHitches = 0;
  /** The typical frame, worked out every so often rather than every frame. */
  private typical = 0;

  /** One frame: the time since the last one, and the processor's share of it. */
  push(gapMs: number, cpuMs: number): void {
    if (!(gapMs > 0) || gapMs > 1000) return;
    // A hitch against the frames before it.
    if (this.n >= 30 && (this.at % 30 === 0 || !this.typical)) this.typical = this.median();
    if (this.n >= 30 && gapMs >= HITCH_MS && gapMs >= HITCH_TIMES * this.typical) this.totalHitches++;
    this.gaps[this.at] = gapMs;
    this.cpus[this.at] = cpuMs;
    this.at = (this.at + 1) % KEEP;
    this.n = Math.min(KEEP, this.n + 1);
  }

  /** A GPU time for some recent frame (they come back a few frames late). */
  pushGpu(ms: number): void {
    if (!(ms >= 0)) return;
    this.gpus[this.gpuAt] = ms;
    this.gpuAt = (this.gpuAt + 1) % KEEP;
    this.gpuN = Math.min(KEEP, this.gpuN + 1);
  }

  get frames(): number {
    return this.n;
  }

  private median(): number {
    return this.sortedCopy(this.gaps, this.n)[Math.floor(this.n / 2)];
  }

  private sortedCopy(src: Float64Array, n: number): Float64Array {
    const out = this.sorted.subarray(0, n);
    out.set(src.subarray(0, n));
    out.sort();
    return out;
  }

  summary(): FrameSummary {
    const n = this.n;
    if (!n) return { fps: 0, p50: 0, p99: 0, low1: 0, hitches: 0, cpu: 0, gpu: -1 };
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.gaps[i];
    const s = this.sortedCopy(this.gaps, n);
    const p50 = percentile(s, 0.5);
    const p99 = percentile(s, 0.99);
    // The 1% lows: the average of the slowest 1% of frames, as a frame rate.
    const worst = Math.max(1, Math.floor(n / 100));
    let slow = 0;
    for (let i = n - worst; i < n; i++) slow += s[i];
    const low1 = 1000 / (slow / worst);
    let hitches = 0;
    for (let i = 0; i < n; i++) if (this.gaps[i] >= HITCH_MS && this.gaps[i] >= HITCH_TIMES * p50) hitches++;
    const cpu = percentile(this.sortedCopy(this.cpus, n), 0.5);
    const gpu = this.gpuN ? percentile(this.sortedCopy(this.gpus, this.gpuN), 0.5) : -1;
    return { fps: 1000 / (sum / n), p50, p99, low1, hitches, cpu, gpu };
  }
}

export type Bound = "cpu" | "gpu" | "ok";

/**
 * What's holding the frame rate back. `budget` is the time a frame has (16.7
 * ms at 60). Without a GPU timer, a slow frame whose processor share was small
 * must have been waiting on the graphics chip.
 */
export function boundBy(s: Pick<FrameSummary, "p50" | "cpu" | "gpu">, budget: number): Bound {
  const late = s.p50 > budget * 1.15;
  if (s.gpu >= 0) {
    if (s.gpu > budget * 0.85 && s.gpu >= s.cpu) return "gpu";
    if (s.cpu > budget * 0.85) return "cpu";
    return late ? (s.gpu >= s.cpu ? "gpu" : "cpu") : "ok";
  }
  if (s.cpu > budget * 0.85) return "cpu";
  return late ? "gpu" : "ok";
}

/**
 * Paces drawing to the frame rate wanted: an even 60 on a fast screen (or 30
 * with battery saver, or when the phone can't keep 60, see Steady) instead of
 * uneven frames. The screen's refresh is measured from the browser's own
 * frame callbacks.
 *
 * A refresh is drawn once enough time has passed since the last drawn frame,
 * not on a count of refreshes: when a frame runs long, a count would also skip
 * the next refresh and turn one late frame into two.
 */
export class Pacer {
  /** Frames a second wanted: 60, or 30 for battery saver or a phone that can't keep 60. */
  target = 60;
  /** True while a menu is over the view (see IDLE_FPS): drawn at most IDLE_FPS then. */
  idle = false;
  private gaps = new Float64Array(31);
  private gapN = 0;
  private gapAt = 0;
  private last = -1;
  private drawnAt = -Infinity;
  private sorted = new Float64Array(31);
  /** The screen's measured refresh interval, in ms (0 until measured). */
  refresh = 0;

  /** Every how many refreshes a frame is drawn, when frames keep up. */
  every(): number {
    if (!this.refresh) return 1;
    const ratio = 1000 / this.aim() / this.refresh;
    // A 90 Hz screen stays at 90 for a 60 target (every other frame would be 45),
    // 120 and 144 Hz draw every other frame, and 30 is every other at 60 Hz.
    return Math.max(1, Math.floor(ratio + 0.15));
  }

  /** The frame rate drawn now: the target, or less behind a menu. */
  aim(): number {
    return this.idle ? Math.min(this.target, IDLE_FPS) : this.target;
  }

  /** Called on every screen refresh; true when this one should be drawn. */
  tick(now: number): boolean {
    if (this.last >= 0) {
      const gap = now - this.last;
      // Ignore long gaps (a hidden tab, a stall): they aren't the screen's beat.
      if (gap > 2 && gap < 50) {
        this.gaps[this.gapAt] = gap;
        this.gapAt = (this.gapAt + 1) % this.gaps.length;
        this.gapN = Math.min(this.gaps.length, this.gapN + 1);
        if (this.gapN >= 15 && this.gapAt % 15 === 0) {
          const s = this.sorted.subarray(0, this.gapN);
          s.set(this.gaps.subarray(0, this.gapN));
          s.sort();
          // The quick end, not the middle: frames that run long stretch most
          // gaps on a busy phone, but the screen's beat is still the shortest.
          this.refresh = s[Math.floor(this.gapN * 0.1)];
        }
      }
    }
    this.last = now;
    const n = this.every();
    if (n <= 1) {
      this.drawnAt = now;
      return true;
    }
    // Draw once the wanted interval is all but up (half a refresh early, so jitter in the callbacks doesn't skip one).
    if (now - this.drawnAt >= n * this.refresh - this.refresh * 0.5) {
      this.drawnAt = now;
      return true;
    }
    return false;
  }
}

/** The most frames a second drawn behind a menu: half the work, and the 3D there only drifts by. */
export const IDLE_FPS = 30;

/**
 * While the pause picture is held, redraw this often (in drawn-or-held frames)
 * anyway, so a layout change that wiped the canvas isn't left blank. The 3D
 * itself is frozen (see frameWork).
 */
export const STILL_REDRAW = 30;

export interface FrameWork {
  /** False when the tab or app is in the background: no sim, no 3D, no HUD. */
  runLoop: boolean;
  /** False behind a still pause picture: scenery, effects and cameras stay put. */
  updateScene: boolean;
  /** False when the picture already on the glass can be kept. */
  render: boolean;
}

/**
 * What a refresh should do. Hidden: sleep (the match is already paused on the
 * way to the home screen), except online: the host's steps are the match, and
 * guests send input and apply snapshots, so the sim still runs and only the
 * picture is skipped. A still pause menu: freeze the 3D and skip drawing it
 * except the first frames and a periodic keep-alive. Play and live menus
 * (title demo, pick screen, podium) still update and draw as before.
 */
export function frameWork(opts: {
  hidden: boolean;
  still: boolean;
  sizeDue: boolean;
  stillFrames: number;
  stillRedraw?: number;
  /** An online match: the host is the clock; do not stop stepping while hidden. */
  online?: boolean;
}): FrameWork {
  if (opts.hidden) {
    if (opts.online) return { runLoop: true, updateScene: false, render: false };
    return { runLoop: false, updateScene: false, render: false };
  }
  if (!opts.still) return { runLoop: true, updateScene: true, render: true };
  const every = opts.stillRedraw ?? STILL_REDRAW;
  const render = opts.sizeDue || opts.stillFrames <= 1 || opts.stillFrames % every === 0;
  return { runLoop: true, updateScene: false, render };
}

/** Seconds of play judged at a time for Steady. */
const STEADY_WINDOW = 4;
/** A window with this share of frames that missed the 60 beat can't keep 60. */
const STEADY_DROP = 0.35;
/** Seconds at 30 before trying 60 again (doubling each time a try fails). */
const STEADY_RETRY = 40;

/**
 * Picks the frame rate to aim for: 60 while the phone keeps it, an even 30
 * once it can't. In a big fight a phone that misses 60 lands anywhere from 20
 * to 45, frame to frame, which reads as stutter; an even 30 looks smoother,
 * and doing half the work keeps the phone cooler, so it slows down less.
 * After a while at 30 it tries 60 again, and backs off longer each time 60
 * doesn't hold.
 */
export class Steady {
  /** The frame rate aimed for now. */
  target = 60;
  private time = 0;
  private frames = 0;
  private missed = 0;
  private at30 = 0;
  private wait = STEADY_RETRY;
  /** True while a try at 60 is being judged. */
  private trying = false;
  /** A warm phone: once at 30, stay there (see hold). */
  private held = false;

  /**
   * The phone is slowing itself down to cool off (see HeatWatch): once 30 is
   * needed, don't try 60 again this match. Each try drew flat out for a few
   * seconds, stuttering while it was judged, and warmed the phone further.
   */
  hold(): void {
    this.held = true;
  }

  /** One drawn frame of play: the gap since the last one, in ms. Returns the new target when it changes, else null. */
  frame(ms: number): 30 | 60 | null {
    if (!(ms > 0) || ms > 600) return null;
    this.time += ms / 1000;
    if (this.target === 30) {
      this.at30 += ms / 1000;
      if (this.at30 >= this.wait && !this.held) {
        this.at30 = 0;
        this.trying = true;
        this.reset();
        this.target = 60;
        return 60;
      }
      return null;
    }
    this.frames++;
    if (ms >= SLOW_60) this.missed++;
    if (this.time < STEADY_WINDOW) return null;
    const share = this.missed / this.frames;
    const tried = this.trying;
    this.trying = false;
    this.reset();
    if (share < STEADY_DROP) {
      if (tried) this.wait = STEADY_RETRY;
      return null;
    }
    // 60 didn't hold: wait longer before the next try.
    if (tried) this.wait = Math.min(this.wait * 2, 600);
    this.target = 30;
    return 30;
  }

  private reset(): void {
    this.time = 0;
    this.frames = 0;
    this.missed = 0;
  }
}

/** A gap this long missed the 60 beat (with room for a late callback). */
const SLOW_60 = 21;

/**
 * The processor time a frame's work takes, early on against now. A phone that
 * warms up slows its chips down, and the same work takes longer.
 */
export class HeatWatch {
  private early: number[] = [];
  private recent = new Float64Array(600);
  private recentN = 0;
  private recentAt = 0;
  private start = -1;
  private baseline = 0;

  /** One frame's processor time, at `t` seconds. */
  push(t: number, cpuMs: number): void {
    if (this.start < 0) this.start = t;
    const age = t - this.start;
    // The first 10 s settle (shaders, caches); the next 50 s set the baseline.
    if (age >= 10 && age < 60) this.early.push(cpuMs);
    else if (age >= 60 && !this.baseline && this.early.length >= 120) {
      this.early.sort((a, b) => a - b);
      this.baseline = this.early[this.early.length >> 1];
      this.early = [];
    }
    this.recent[this.recentAt] = cpuMs;
    this.recentAt = (this.recentAt + 1) % this.recent.length;
    this.recentN = Math.min(this.recent.length, this.recentN + 1);
  }

  /** How much slower the same work is now than in the first minute (1 is the same), or 0 before it's known. */
  slowdown(): number {
    if (!this.baseline || this.recentN < 300) return 0;
    const s = Array.from(this.recent.subarray(0, this.recentN)).sort((a, b) => a - b);
    return s[s.length >> 1] / Math.max(0.5, this.baseline);
  }

  /** True when the phone looks to be slowing itself down to cool off. */
  warm(): boolean {
    return this.slowdown() >= 1.4;
  }
}

/** The parts of a frame the overlay times on their own. */
export const PHASES = ["input", "update", "physics", "render"] as const;
export type Phase = (typeof PHASES)[number];

export interface PhaseSummary {
  /** Average ms a frame over the frames kept. */
  avg: number;
  /** The slowest 1 frame in 20, in ms. */
  p95: number;
}

/**
 * Times each part of a frame with performance.now(): reading the controls
 * (input), the match's own steps (physics), everything else the game works out
 * (update: animation, effects, camera, HUD) and handing the frame to the
 * graphics chip (render). The frame is split by laps: `lap(p)` gives the time
 * since the last lap to `p`, so the parts always add up to the whole frame and
 * nothing is counted twice.
 */
export class PhaseClock {
  private now: () => number;
  private at = 0;
  private cur = new Float64Array(PHASES.length);
  private kept = PHASES.map(() => new Float64Array(KEEP));
  private n = 0;
  private pos = 0;
  private sorted = new Float64Array(KEEP);

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  /** The frame starts now. */
  begin(): void {
    this.cur.fill(0);
    this.at = this.now();
  }

  /** The time since the last lap (or begin) was spent on `p`. */
  lap(p: Phase): void {
    const t = this.now();
    this.cur[PHASES.indexOf(p)] += t - this.at;
    this.at = t;
  }

  /** The frame is done: keep its parts. */
  end(): void {
    for (let i = 0; i < PHASES.length; i++) this.kept[i][this.pos] = this.cur[i];
    this.pos = (this.pos + 1) % KEEP;
    this.n = Math.min(KEEP, this.n + 1);
  }

  /** Each part's average and slow (p95) time over the frames kept, last `frames` at most. */
  summary(frames = 120): Record<Phase, PhaseSummary> {
    const n = Math.min(this.n, frames);
    const out = {} as Record<Phase, PhaseSummary>;
    PHASES.forEach((p, i) => {
      if (!n) {
        out[p] = { avg: 0, p95: 0 };
        return;
      }
      const s = this.sorted.subarray(0, n);
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const v = this.kept[i][(this.pos - 1 - k + KEEP) % KEEP];
        s[k] = v;
        sum += v;
      }
      s.sort();
      out[p] = { avg: sum / n, p95: percentile(s, 0.95) };
    });
    return out;
  }
}
