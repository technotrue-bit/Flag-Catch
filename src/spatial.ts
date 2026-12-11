/**
 * Zero-allocation flat Int32Array linked-list uniform spatial grid.
 *
 * Replaces Map<number, Player[]> + per-query Player[] allocation. Reentrant
 * and safe for nested queries because `forEachNear` walks typed-array head/next
 * chains using only stack variables.
 */
export const GRID_CELL = 18;

export interface SpatialEntity {
  x: number;
  z: number;
  out: number;
}

export class SpatialGrid {
  private readonly invCell = 1 / GRID_CELL;
  private readonly originX: number;
  private readonly originZ: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly head: Int32Array;
  private next: Int32Array;
  /** Each row's first and last column with anyone in it (first > last: an empty row), so queries skip empty cells. */
  private readonly rowLo: Int32Array;
  private readonly rowHi: Int32Array;
  /** True when the entity count warrants spatial bucketing (>40 entities). */
  active = false;

  constructor(halfX: number, halfZ: number, initialCap = 64) {
    this.originX = -halfX - GRID_CELL;
    this.originZ = -halfZ - GRID_CELL;
    this.cols = Math.ceil((halfX * 2) / GRID_CELL) + 3;
    this.rows = Math.ceil((halfZ * 2) / GRID_CELL) + 3;
    this.head = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(Math.max(16, initialCap));
    this.rowLo = new Int32Array(this.rows);
    this.rowHi = new Int32Array(this.rows);
  }

  rebuild(list: readonly SpatialEntity[]): void {
    const n = list.length;
    if (n <= 40) {
      this.active = false;
      return;
    }
    this.active = true;
    if (this.next.length < n) this.next = new Int32Array(n);
    this.head.fill(-1);
    const { originX, originZ, invCell, cols, rows, head, next, rowLo, rowHi } = this;
    rowLo.fill(cols);
    rowHi.fill(-1);
    const maxC = cols - 1;
    const maxR = rows - 1;
    for (let i = 0; i < n; i++) {
      const p = list[i];
      if (p.out > 9000) continue;
      let cx = Math.floor((p.x - originX) * invCell);
      let cz = Math.floor((p.z - originZ) * invCell);
      if (cx < 0) cx = 0;
      else if (cx > maxC) cx = maxC;
      if (cz < 0) cz = 0;
      else if (cz > maxR) cz = maxR;
      const cell = cz * cols + cx;
      next[i] = head[cell];
      head[cell] = i;
      if (cx < rowLo[cz]) rowLo[cz] = cx;
      if (cx > rowHi[cz]) rowHi[cz] = cx;
    }
  }

  /**
   * Visits every active entity in cells intersecting [x-r, x+r] x [z-r, z+r].
   * Return `false` from `visit` to stop early. Zero allocations, safe to nest.
   */
  forEachNear<T extends SpatialEntity>(
    list: readonly T[],
    x: number,
    z: number,
    radius: number,
    visit: (item: T) => boolean | void,
  ): void {
    if (!this.active) {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.out > 9000) continue;
        if (visit(p) === false) return;
      }
      return;
    }
    const { originX, originZ, invCell, cols, rows, head, next, rowLo, rowHi } = this;
    let cx0 = Math.floor((x - radius - originX) * invCell);
    let cx1 = Math.floor((x + radius - originX) * invCell);
    let cz0 = Math.floor((z - radius - originZ) * invCell);
    let cz1 = Math.floor((z + radius - originZ) * invCell);
    if (cx0 < 0) cx0 = 0;
    if (cz0 < 0) cz0 = 0;
    if (cx1 >= cols) cx1 = cols - 1;
    if (cz1 >= rows) cz1 = rows - 1;
    for (let cz = cz0; cz <= cz1; cz++) {
      const rowOff = cz * cols;
      // Only the stretch of the row that has anyone in it (the same cells in the same order, less the empty ones).
      const lo = rowLo[cz] > cx0 ? rowLo[cz] : cx0;
      const hi = rowHi[cz] < cx1 ? rowHi[cz] : cx1;
      for (let cx = lo; cx <= hi; cx++) {
        let idx = head[rowOff + cx];
        while (idx !== -1) {
          if (visit(list[idx]) === false) return;
          idx = next[idx];
        }
      }
    }
  }

  /** Convenience helper when a caller needs an array snapshot of nearby entities. */
  query<T extends SpatialEntity>(list: readonly T[], x: number, z: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    this.forEachNear(list, x, z, radius, (p) => {
      out.push(p);
    });
    return out;
  }
}

/**
 * A small uniform grid over a short list of points, for "how many of these are
 * within `cell` metres of each of those" questions: rebuilt each time it's
 * used, then each point asked about is tested only against the points in its
 * own cell and the 8 around it (with cells as wide as the distance tested,
 * nothing within reach can sit further off than that). Instead of testing
 * every pair, which grows with the square of a crowd.
 *
 * Gives exactly the same answers as testing every pair: the caller still does
 * its own distance test on each candidate, and candidates carry their place in
 * the list so ties can be broken the same way a walk down the list would.
 */
export class PointGrid {
  private cell = 1;
  private inv = 1;
  private ox = 0;
  private oz = 0;
  private cols = 0;
  private rows = 0;
  private head = new Int32Array(0);
  private next = new Int32Array(0);
  /** Indices found by the last `near`, into the list given to `build`. */
  found = new Int32Array(64);
  count = 0;

  /** Buckets `list` (all within `[cx-half, cx+half] x [cz-half, cz+half]`, or clamped to its edge) in cells `cell` wide. */
  build(list: ArrayLike<{ x: number; z: number }>, cx: number, cz: number, half: number, cell: number): void {
    this.cell = cell;
    this.inv = 1 / cell;
    this.ox = cx - half;
    this.oz = cz - half;
    const span = Math.max(1, Math.ceil((half * 2) / cell) + 1);
    this.cols = span;
    this.rows = span;
    const cells = span * span;
    if (this.head.length < cells) this.head = new Int32Array(cells);
    this.head.fill(-1, 0, cells);
    const n = list.length;
    if (this.next.length < n) this.next = new Int32Array(Math.max(n, this.next.length * 2));
    if (this.found.length < n) this.found = new Int32Array(Math.max(n, this.found.length * 2));
    for (let i = n - 1; i >= 0; i--) {
      const k = this.cellOf(list[i].x, list[i].z);
      this.next[i] = this.head[k];
      this.head[k] = i;
    }
  }

  private col(x: number): number {
    const c = Math.floor((x - this.ox) * this.inv);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  private row(z: number): number {
    const r = Math.floor((z - this.oz) * this.inv);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  private cellOf(x: number, z: number): number {
    return this.row(z) * this.cols + this.col(x);
  }

  /**
   * The points in (x, z)'s cell and the 8 around it, into `found[0..count)`: every point within `cell` metres
   * of (x, z) is among them. Points clamped onto the edge cells are found from the edge too, so nothing is missed.
   */
  near(x: number, z: number): void {
    // Unclamped cell, so a point asked about from outside the box still reaches the edge cells next to it.
    const fc = Math.floor((x - this.ox) * this.inv);
    const fr = Math.floor((z - this.oz) * this.inv);
    const c0 = Math.max(0, Math.min(this.cols - 1, fc - 1));
    const c1 = Math.max(0, Math.min(this.cols - 1, fc + 1));
    const r0 = Math.max(0, Math.min(this.rows - 1, fr - 1));
    const r1 = Math.max(0, Math.min(this.rows - 1, fr + 1));
    let n = 0;
    const { head, next, found, cols } = this;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (let i = head[r * cols + c]; i !== -1; i = next[i]) found[n++] = i;
      }
    }
    this.count = n;
  }
}
