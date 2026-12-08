/**
 * Trees that come alive. Drawing is in world.ts; this is what happens to them:
 *
 * - An animal brushing past a tree shakes it (away from the animal) and shakes
 *   a few leaves loose; passing a little further off only rustles it.
 * - The first time anything brushes a tree it has a 4% chance to topple over,
 *   away from whoever brushed it, and it stays down for the match.
 * - A stick of dynamite (a thrown firecracker) that comes to rest by a tree
 *   has a 7% chance to set it alight. It burns for a while, its crown burning
 *   away, and is left a charred snag.
 *
 * Every roll is a hash of the match seed and the tree (or the dynamite), not
 * Math.random, so every screen in an online match sees the same trees fall.
 */

export const TREE_LIFE = {
  /** Chance a tree topples the first time something brushes past it. */
  fallChance: 0.04,
  /** Chance a stick of dynamite coming to rest by a tree sets it alight. */
  fireChance: 0.07,
  /** An animal this close to a trunk, plus 0.6 of the crown's radius, brushes the tree. */
  brush: 1.6,
  /** Up to this much further out it only rustles it. */
  rustle: 3.4,
  /** Animals slower than this don't disturb trees (m/s). */
  minSpeed: 1.2,
  /** Seconds before the same tree reacts again. */
  again: 0.7,
  /** The biggest shake, in radians, and how fast it dies away (per second). */
  shakeAngle: 0.1,
  shakeDecay: 2.6,
  /** Seconds a tree takes to fall, the angle it lands at, and how long it bounces. */
  fallTime: 1.5,
  fallAngle: 1.45,
  settleTime: 0.7,
  /** Dynamite this close to a trunk, plus half the crown's radius, can light it. */
  dynamite: 2.4,
  /** Seconds a tree burns before it's a charred snag. */
  burnTime: 10,
} as const;

/** Where a tree stands, and its crown's radius. */
export interface TreeSpot {
  x: number;
  z: number;
  r: number;
}

/** Anything that can brush past a tree. */
export interface TreeMover {
  x: number;
  z: number;
  speed: number;
  out: number;
}

export type TreeNews =
  | { kind: "rustle"; tree: number; strength: number }
  | { kind: "fall"; tree: number }
  | { kind: "land"; tree: number }
  | { kind: "ignite"; tree: number }
  | { kind: "burnt"; tree: number };

/** A number in [0, 1) from two integers: the same on every screen. */
export function hash01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const CELL = 10;
const cellKey = (cx: number, cz: number) => cx * 73856093 + cz * 19349663;

export class TreeLife {
  readonly count: number;
  /** Seconds since the tree was last shaken, how hard, and which way (unit x, z). */
  private shakeAge: Float32Array;
  private shakeAmp: Float32Array;
  private shakeX: Float32Array;
  private shakeZ: Float32Array;
  /** Seconds since it started to fall (-1: standing), and which way. */
  private fallAge: Float32Array;
  private fallX: Float32Array;
  private fallZ: Float32Array;
  /** Seconds since it caught fire (-1: never). */
  private burnAge: Float32Array;
  /** Seconds until it reacts to being brushed again. */
  private cd: Float32Array;
  /** Has anything brushed it yet (its one roll to fall is spent)? */
  private rolled: Uint8Array;
  /** Posed at rest since it last moved. */
  private rest: Uint8Array;
  private grid = new Map<number, number[]>();
  /** Trees moving or burning, whose look changes this frame. */
  private live = new Set<number>();
  private news: TreeNews[] = [];
  private changed: number[] = [];

  constructor(
    private readonly spots: readonly TreeSpot[],
    private readonly seed: number,
    /** Crystal trees don't burn. */
    private readonly burnable = true,
  ) {
    const n = spots.length;
    this.count = n;
    this.shakeAge = new Float32Array(n).fill(99);
    this.shakeAmp = new Float32Array(n);
    this.shakeX = new Float32Array(n);
    this.shakeZ = new Float32Array(n);
    this.fallAge = new Float32Array(n).fill(-1);
    this.fallX = new Float32Array(n);
    this.fallZ = new Float32Array(n);
    this.burnAge = new Float32Array(n).fill(-1);
    this.cd = new Float32Array(n);
    this.rolled = new Uint8Array(n);
    this.rest = new Uint8Array(n);
    spots.forEach((s, i) => {
      const k = cellKey(Math.floor(s.x / CELL), Math.floor(s.z / CELL));
      let list = this.grid.get(k);
      if (!list) this.grid.set(k, (list = []));
      list.push(i);
    });
  }

  /** Will this tree topple the first time it's brushed? */
  weak(i: number): boolean {
    return hash01(this.seed, i) < TREE_LIFE.fallChance;
  }

  fallen(i: number): boolean {
    return this.fallAge[i] >= 0;
  }

  /** 0 never lit, rising to 1 as it burns out (stays 1 once charred). */
  burn(i: number): number {
    const a = this.burnAge[i];
    return a < 0 ? 0 : Math.min(1, a / TREE_LIFE.burnTime);
  }

  burning(i: number): boolean {
    const a = this.burnAge[i];
    return a >= 0 && a < TREE_LIFE.burnTime;
  }

  /** How far the tree leans right now (radians) and which way (unit x, z). */
  lean(i: number): [number, number, number] {
    const fa = this.fallAge[i];
    if (fa >= 0) {
      const u = fa / TREE_LIFE.fallTime;
      if (u < 1) return [TREE_LIFE.fallAngle * u * u, this.fallX[i], this.fallZ[i]];
      // A bounce or two as it lands.
      const s = fa - TREE_LIFE.fallTime;
      const bounce = 0.12 * Math.exp(-s * 6) * Math.abs(Math.sin(s * 13)) * Math.max(0, 1 - s / TREE_LIFE.settleTime);
      return [TREE_LIFE.fallAngle - bounce, this.fallX[i], this.fallZ[i]];
    }
    const s = this.shakeAge[i];
    const amp = this.shakeAmp[i] * Math.exp(-s * TREE_LIFE.shakeDecay);
    if (amp < 0.002) return [0, 0, 1];
    // Pushed away first, then it springs back and forth.
    return [TREE_LIFE.shakeAngle * amp * Math.sin(s * 10.5 + 0.35), this.shakeX[i], this.shakeZ[i]];
  }

  /** What happened since last asked: rustles, falls, landings, fires. */
  drain(): TreeNews[] {
    const out = this.news;
    this.news = [];
    return out;
  }

  /**
   * Move time on: shake trees the movers brush, topple the weak ones, burn
   * the lit ones. Returns the trees whose look changed (to pose them again).
   */
  step(dt: number, movers: ArrayLike<TreeMover>): readonly number[] {
    const changed = this.changed;
    changed.length = 0;
    for (const i of this.live) {
      this.cd[i] = Math.max(0, this.cd[i] - dt);
      let still = true;
      if (this.shakeAmp[i] > 0) {
        this.shakeAge[i] += dt;
        if (this.shakeAmp[i] * Math.exp(-this.shakeAge[i] * TREE_LIFE.shakeDecay) < 0.002) this.shakeAmp[i] = 0;
        else still = false;
      }
      const fa = this.fallAge[i];
      if (fa >= 0 && fa < TREE_LIFE.fallTime + TREE_LIFE.settleTime) {
        const next = fa + dt;
        if (fa < TREE_LIFE.fallTime && next >= TREE_LIFE.fallTime) this.news.push({ kind: "land", tree: i });
        this.fallAge[i] = Math.min(next, TREE_LIFE.fallTime + TREE_LIFE.settleTime);
        still = false;
      }
      const ba = this.burnAge[i];
      if (ba >= 0 && ba < TREE_LIFE.burnTime) {
        const next = ba + dt;
        if (next >= TREE_LIFE.burnTime) this.news.push({ kind: "burnt", tree: i });
        this.burnAge[i] = Math.min(next, TREE_LIFE.burnTime);
        still = false;
      }
      // Moving trees are posed every frame; a tree that just came to rest, once more.
      if (!still || !this.rest[i]) changed.push(i);
      this.rest[i] = still ? 1 : 0;
      if (still && this.cd[i] <= 0) this.live.delete(i);
    }
    for (let k = 0; k < movers.length; k++) {
      const m = movers[k];
      if (m.out > 0 || m.speed < TREE_LIFE.minSpeed) continue;
      this.brushBy(m.x, m.z, m.speed);
    }
    return changed;
  }

  private brushBy(x: number, z: number, speed: number): void {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.grid.get(cellKey(gx, gz));
        if (!list) continue;
        for (const i of list) {
          if (this.cd[i] > 0 || this.fallAge[i] >= 0) continue;
          const s = this.spots[i];
          const d = Math.hypot(s.x - x, s.z - z);
          const brush = TREE_LIFE.brush + s.r * 0.6;
          if (d > brush + TREE_LIFE.rustle) continue;
          const close = d <= brush;
          // Rustles need a bit more pace than brushes.
          if (!close && speed < TREE_LIFE.minSpeed * 1.6) continue;
          const away = d > 0.01 ? 1 / d : 0;
          const dx = d > 0.01 ? (s.x - x) * away : 1;
          const dz = d > 0.01 ? (s.z - z) * away : 0;
          this.cd[i] = TREE_LIFE.again;
          this.live.add(i);
          this.rest[i] = 0;
          if (close && !this.rolled[i]) {
            this.rolled[i] = 1;
            if (this.weak(i)) {
              this.fallAge[i] = 0;
              this.fallX[i] = dx;
              this.fallZ[i] = dz;
              this.shakeAmp[i] = 0;
              this.news.push({ kind: "fall", tree: i });
              continue;
            }
          }
          const strength = close ? 1 : 0.4 * (1 - (d - brush) / TREE_LIFE.rustle) + 0.15;
          // A fresh shake only takes over from a fading one.
          const now = this.shakeAmp[i] * Math.exp(-this.shakeAge[i] * TREE_LIFE.shakeDecay);
          if (strength > now) {
            this.shakeAmp[i] = strength;
            this.shakeAge[i] = 0;
            this.shakeX[i] = dx;
            this.shakeZ[i] = dz;
          }
          this.news.push({ kind: "rustle", tree: i, strength });
        }
      }
    }
  }

  /**
   * A stick of dynamite came to rest at (x, z). If a tree stands by it, it
   * may catch fire: returns that tree, or -1. `id` is the dynamite's own id.
   */
  dynamite(x: number, z: number, id: number): number {
    if (!this.burnable) return -1;
    let best = -1;
    let bestD = Infinity;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.grid.get(cellKey(gx, gz));
        if (!list) continue;
        for (const i of list) {
          if (this.burnAge[i] >= 0) continue;
          const s = this.spots[i];
          const d = Math.hypot(s.x - x, s.z - z);
          if (d <= TREE_LIFE.dynamite + s.r * 0.5 && d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    if (best < 0 || hash01(this.seed ^ 0x5bd1e995, id) >= TREE_LIFE.fireChance) return -1;
    this.burnAge[best] = 0;
    this.live.add(best);
    this.rest[best] = 0;
    this.news.push({ kind: "ignite", tree: best });
    return best;
  }
}
