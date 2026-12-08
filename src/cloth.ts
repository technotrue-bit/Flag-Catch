/**
 * Flag cloth that really flies: a small grid of points tied together by
 * springs (Verlet, the way most game cloth works), pinned along the pole,
 * pulled down a little by gravity and pushed by the breeze and by the air
 * the flag moves through. A flag on a running animal streams out behind it,
 * a spinning dropped flag swings wide, and a flag at home flaps in the wind.
 *
 * Purely for looks: it never touches the match, so online play is unchanged.
 * Pure, so the tests can step it; models.ts writes the points into the mesh.
 *
 * The points live in the flag's own space (x out from the pole, y up, z
 * through the cloth). The flag's motion through the world is turned into
 * that space each step, as wind.
 */

/** Seconds per step: steps are fixed so the cloth behaves the same at any frame rate. */
const STEP = 1 / 60;
/** At most this many steps a frame; a long hitch just loses some time. */
const MAX_STEPS = 3;
/** Passes over the springs each step: stiffer cloth for more. */
const PASSES = 4;
/** How much of last step's motion carries on (the rest is lost to the air). */
const KEEP = 0.985;
/** Gravity, gentle: a cartoon flag mostly flies. */
const GRAVITY = 3.2;
/** How hard moving air drags the cloth along. */
const DRAG = 2.6;
/** A flag moving faster than this (a teleport or respawn) starts over instead. */
const JUMP = 40;

export interface Air {
  /** The breeze in the world, x and z, in m/s. */
  windX: number;
  windZ: number;
  /** 0..1: how lively the gusts are on top of the breeze. */
  gust: number;
}

export class Cloth {
  /** Point positions (x, y, z per point), in the flag's space. */
  readonly pos: Float32Array;
  private prev: Float32Array;
  private rest: Float32Array;
  private pinned: Uint8Array;
  /** Springs as pairs of point indices with their rest lengths. */
  private links: Int32Array;
  private lengths: Float32Array;
  /** How firmly each spring pulls back: full along the weave, soft across it. */
  private stiff: Float32Array;
  private time = 0;
  private spare = 0;
  private last: { x: number; y: number; z: number; yaw: number } | null = null;

  /**
   * `rest` is the cloth's resting shape (x, y, z per point), laid out as
   * `cols` points across and `rows` down, row by row, the way three's
   * PlaneGeometry lays them. Points at x <= 0 are tied to the pole.
   */
  constructor(rest: ArrayLike<number>, readonly cols: number, readonly rows: number) {
    this.rest = Float32Array.from(rest);
    this.pos = Float32Array.from(rest);
    this.prev = Float32Array.from(rest);
    const n = cols * rows;
    this.pinned = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.pinned[i] = this.rest[i * 3] <= 1e-4 ? 1 : 0;
    const pairs: number[] = [];
    const firm: number[] = [];
    const at = (c: number, r: number) => r * cols + c;
    const link = (a: number, b: number, k: number) => {
      pairs.push(a, b);
      firm.push(k);
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c + 1 < cols) link(at(c, r), at(c + 1, r), 1);
        if (r + 1 < rows) link(at(c, r), at(c, r + 1), 1);
        // Both diagonals, softly, so the cloth can sag at its free corner
        // but doesn't shear flat.
        if (c + 1 < cols && r + 1 < rows) {
          link(at(c, r), at(c + 1, r + 1), 0.22);
          link(at(c + 1, r), at(c, r + 1), 0.22);
        }
        // Every other point too, so it bends softly instead of folding sharp.
        if (c + 2 < cols) link(at(c, r), at(c + 2, r), 0.15);
      }
    }
    this.links = Int32Array.from(pairs);
    this.stiff = Float32Array.from(firm);
    this.lengths = new Float32Array(pairs.length / 2);
    for (let k = 0; k < this.lengths.length; k++) this.lengths[k] = this.dist(this.rest, this.links[k * 2], this.links[k * 2 + 1]);
    this.reset();
  }

  /** Back to the resting shape, still. */
  reset(): void {
    this.pos.set(this.rest);
    // A whisper out of the flat, so still air can fold it instead of holding it up like a board.
    for (let i = 0; i < this.pos.length; i += 3) this.pos[i + 2] = Math.sin(this.rest[i] * 3.1 + this.rest[i + 1] * 1.7) * 0.01 * this.rest[i];
    this.prev.set(this.pos);
    this.last = null;
    this.spare = 0;
  }

  /**
   * Move the cloth on by `dt` seconds. (x, y, z) is where the flag's pole
   * stands in the world, `yaw` its turn about the up axis (three's
   * rotation.y), `scale` its size, so a small flag feels the same air.
   */
  step(dt: number, x: number, y: number, z: number, yaw: number, scale: number, air: Air): void {
    if (!(dt > 0)) return;
    const was = this.last;
    this.last = { x, y, z, yaw };
    if (!was) return;
    const span = Math.min(dt, STEP * MAX_STEPS);
    // The flag's own velocity and spin since last frame.
    let vx = (x - was.x) / dt;
    let vy = (y - was.y) / dt;
    let vz = (z - was.z) / dt;
    if (vx * vx + vy * vy + vz * vz > JUMP * JUMP) {
      this.reset();
      this.last = { x, y, z, yaw };
      return;
    }
    let turn = yaw - was.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / dt;
    // The air the flag feels, in the world, then in its own space.
    const s = 1 / Math.max(0.2, scale);
    vx = (air.windX - vx) * s;
    vy = -vy * s;
    vz = (air.windZ - vz) * s;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // three's rotation.y turns local (x, z) into world (x cos + z sin, -x sin + z cos).
    const ax = vx * cos - vz * sin;
    const az = vx * sin + vz * cos;
    this.spare += span;
    let steps = 0;
    while (this.spare >= STEP && steps < MAX_STEPS) {
      this.spare -= STEP;
      steps++;
      this.time += STEP;
      this.integrate(ax, vy, az, turn, air.gust);
      for (let p = 0; p < PASSES; p++) this.relax();
    }
    if (steps === MAX_STEPS) this.spare = 0;
  }

  private integrate(ax: number, ay: number, az: number, turn: number, gust: number): void {
    const { pos, prev, rest, pinned, time } = this;
    const dt2 = STEP * STEP;
    const n = this.cols * this.rows;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (pinned[i]) {
        pos[o] = prev[o] = rest[o];
        pos[o + 1] = prev[o + 1] = rest[o + 1];
        pos[o + 2] = prev[o + 2] = rest[o + 2];
        continue;
      }
      const px = pos[o];
      const py = pos[o + 1];
      const pz = pos[o + 2];
      const ux = (px - prev[o]) / STEP;
      const uy = (py - prev[o + 1]) / STEP;
      const uz = (pz - prev[o + 2]) / STEP;
      // Spinning drags the cloth's far end behind: air at this point moves at -(turn x r).
      let wx = ax - turn * pz;
      const wy = ay;
      let wz = az + turn * px;
      // Gusts: a ripple that runs out along the cloth.
      const g = gust * (Math.sin(time * 7.3 - px * 2.6 + py * 1.3) + 0.6 * Math.sin(time * 12.1 - px * 4.1));
      wz += g * 1.6;
      wx += Math.abs(g) * 0.6;
      const fx = DRAG * (wx - ux);
      const fy = DRAG * (wy - uy) - GRAVITY;
      const fz = DRAG * (wz - uz);
      prev[o] = px;
      prev[o + 1] = py;
      prev[o + 2] = pz;
      pos[o] = px + ux * STEP * KEEP + fx * dt2;
      pos[o + 1] = py + uy * STEP * KEEP + fy * dt2;
      pos[o + 2] = pz + uz * STEP * KEEP + fz * dt2;
    }
  }

  private relax(): void {
    const { pos, links, lengths, pinned, stiff } = this;
    for (let k = 0; k < lengths.length; k++) {
      const a = links[k * 2];
      const b = links[k * 2 + 1];
      const ao = a * 3;
      const bo = b * 3;
      const dx = pos[bo] - pos[ao];
      const dy = pos[bo + 1] - pos[ao + 1];
      const dz = pos[bo + 2] - pos[ao + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const diff = ((d - lengths[k]) / d) * stiff[k];
      const wa = pinned[a] ? 0 : 1;
      const wb = pinned[b] ? 0 : 1;
      const w = wa + wb;
      if (!w) continue;
      const ka = (wa / w) * diff;
      const kb = (wb / w) * diff;
      pos[ao] += dx * ka;
      pos[ao + 1] += dy * ka;
      pos[ao + 2] += dz * ka;
      pos[bo] -= dx * kb;
      pos[bo + 1] -= dy * kb;
      pos[bo + 2] -= dz * kb;
    }
  }

  private dist(p: Float32Array, a: number, b: number): number {
    const dx = p[b * 3] - p[a * 3];
    const dy = p[b * 3 + 1] - p[a * 3 + 1];
    const dz = p[b * 3 + 2] - p[a * 3 + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}
