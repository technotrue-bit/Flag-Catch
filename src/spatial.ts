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
  /** True when the entity count warrants spatial bucketing (>40 entities). */
  active = false;

  constructor(halfX: number, halfZ: number, initialCap = 64) {
    this.originX = -halfX - GRID_CELL;
    this.originZ = -halfZ - GRID_CELL;
    this.cols = Math.ceil((halfX * 2) / GRID_CELL) + 3;
    this.rows = Math.ceil((halfZ * 2) / GRID_CELL) + 3;
    this.head = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(Math.max(16, initialCap));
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
    const { originX, originZ, invCell, cols, rows, head, next } = this;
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
    const { originX, originZ, invCell, cols, rows, head, next } = this;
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
      for (let cx = cx0; cx <= cx1; cx++) {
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
