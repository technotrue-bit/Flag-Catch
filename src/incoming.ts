/**
 * What it's like to be attacked in the air: a rival's rounds burning past you, and the rival tearing by after them.
 * It only looks at the fight. Nothing here flies, aims or hits anything.
 */
import * as THREE from "three";

export const INCOMING = {
  /** A round is coming at you if it will go by within this far of you, in this long (m, s). It's a near miss this close. */
  aim: 4.5,
  soon: 1.2,
  miss: 3.4,
  /** It burns this far back along its path (m), this wide, but never thinner or wider than these shares of the picture's height. */
  long: 9,
  /** What's left of it hangs there this long after it lands (s). */
  linger: 0.3,
  wide: 0.36,
  least: 0.011,
  most: 0.022,
  /** Someone tears by within this far of the lens, closing on it this fast at least, and flat out at this (m, m/s). They do it once in this long (s). */
  by: 10,
  closing: 8,
  flatOut: 24,
  again: 1,
} as const;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** How near a round at `x, y, z` from you, going `vx, vy, vz` past you, will come (m). None at all if it's going away, or too far off to matter. */
export function passes(x: number, y: number, z: number, vx: number, vy: number, vz: number): number {
  const t = -(x * vx + y * vy + z * vz) / (vx * vx + vy * vy + vz * vz || 1);
  return t > 0 && t < INCOMING.soon ? Math.hypot(x + vx * t, y + vy * t, z + vz * t) : Number.POSITIVE_INFINITY;
}

/** Watches the flyers about for one tearing by the lens. */
export class FlyBys {
  private seen = new Map<number, { gap: number; fast: number; wait: number }>();

  /**
   * Flyer `id` is this far from the lens now (m), `dt` after the last look. Gives how hard they tore by it, 0 to 1: above 0
   * only on the look after they were at their nearest.
   */
  see(id: number, gap: number, dt: number): number {
    const was = this.seen.get(id);
    if (!was || dt <= 0) {
      if (!was) this.seen.set(id, { gap, fast: 0, wait: 0 });
      return 0;
    }
    const closing = (was.gap - gap) / dt;
    const [near, fast, wait] = [was.gap, was.fast, was.wait];
    was.gap = gap;
    was.wait = Math.max(0, wait - dt);
    // (Their fastest of late: they slow as they come round past it. Anything faster than that has been put there, not flown.)
    was.fast = Math.max(closing < 90 ? closing : 0, fast - 12 * dt);
    if (closing > 0 || fast < INCOMING.closing || near > INCOMING.by || wait > 0) return 0;
    was.fast = 0;
    was.wait = INCOMING.again;
    return clamp((fast - INCOMING.closing) / (INCOMING.flatOut - INCOMING.closing), 0.25, 1) * clamp(1.5 - near / INCOMING.by, 0, 1);
  }

  forget(id: number): void {
    this.seen.delete(id);
  }
}

/** Most rounds drawn at once. */
const ROUNDS = 40;
/** Along a round, head first: how far back (a share of its length), how wide, and how solid it is there. */
const ROWS = [
  [0, 0.3, 1],
  [0.08, 1, 1],
  [0.6, 0.7, 0.95],
  [1, 0.1, 0.3],
] as const;
/** What it burns like down its middle and along its edges, head first: white-hot and crimson, where your bomber's own are orange, so you know whose they are. */
const CORE = ["#ffffff", "#fff4f6", "#ffb3c4", "#ff6a8c"].map((c) => new THREE.Color(c));
const EDGE = ["#ff5c86", "#ff1f5a", "#ff1f5a", "#ff1f5a"].map((c) => new THREE.Color(c));
const VERTS = ROWS.length * 3;

/** The rounds coming at you, each a thin line of fire along its path: all of them one mesh. */
export class Incoming {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private pos = new Float32Array(ROUNDS * VERTS * 3);
  private col = new Float32Array(ROUNDS * VERTS * 4);
  private count = 0;
  private left: { x: number; y: number; z: number; vx: number; vy: number; vz: number; flown: number; t: number }[] = [];

  constructor(scene: THREE.Object3D) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      for (let r = 0; r + 1 < ROWS.length; r++) {
        for (let c = 0; c < 2; c++) {
          const v = i * VERTS + r * 3 + c;
          index.push(v, v + 1, v + 3, v + 1, v + 4, v + 3);
        }
      }
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.name = "incoming";
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** How many rounds there are this frame. */
  get rounds(): number {
    return this.count;
  }

  /** Starts a new frame, with none. */
  clear(): void {
    this.count = 0;
  }

  /**
   * One round at x, y, z, flying at vx, vy, vz, that has flown `flown` meters, as seen from `lens` with a picture `tall` meters high
   * for each meter away. `solid` is less with Calm effects.
   */
  add(lens: Spot, tall: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, flown: number, solid = 1): void {
    if (this.count >= ROUNDS) return;
    const v = Math.hypot(vx, vy, vz) || 1;
    const [dx, dy, dz] = [vx / v, vy / v, vz / v];
    const long = clamp(flown, 0.3, INCOMING.long);
    let p = this.count * VERTS * 3;
    let c = this.count * VERTS * 4;
    for (let r = 0; r < ROWS.length; r++) {
      const [back, wide, alpha] = ROWS[r];
      const [px, py, pz] = [x - dx * back * long, y - dy * back * long, z - dz * back * long];
      const [ex, ey, ez] = [px - lens.x, py - lens.y, pz - lens.z];
      // Flat to the lens, whichever way it goes.
      let [sx, sy, sz] = [dy * ez - dz * ey, dz * ex - dx * ez, dx * ey - dy * ex];
      const s = Math.hypot(sx, sy, sz);
      if (s < 1e-4) [sx, sy, sz] = [0, 1, 0];
      const far = Math.hypot(ex, ey, ez);
      // Going right by the lens it stays a line, never a slab over the picture.
      const half = (0.5 * wide * clamp(INCOMING.wide, INCOMING.least * tall * far, INCOMING.most * tall * far)) / (s < 1e-4 ? 1 : s);
      for (let k = -1; k <= 1; k++) {
        this.pos[p++] = px + sx * half * k;
        this.pos[p++] = py + sy * half * k;
        this.pos[p++] = pz + sz * half * k;
        const hue = k ? EDGE[r] : CORE[r];
        this.col[c++] = hue.r;
        this.col[c++] = hue.g;
        this.col[c++] = hue.b;
        this.col[c++] = alpha * solid;
      }
    }
    this.count++;
  }

  /** A round that was there has landed, or is gone: its line hangs in the air for a moment, so you see where it came from. */
  land(x: number, y: number, z: number, vx: number, vy: number, vz: number, flown: number): void {
    if (this.left.length < ROUNDS) this.left.push({ x, y, z, vx, vy, vz, flown, t: INCOMING.linger });
  }

  /** The lines of the rounds that have landed, fainter and fainter: once a frame, after the ones in the air. */
  fade(lens: Spot, tall: number, dt: number, solid = 1): void {
    this.left = this.left.filter((l) => (l.t -= dt) > 1e-6);
    for (const l of this.left) this.add(lens, tall, l.x, l.y, l.z, l.vx, l.vy, l.vz, l.flown, (solid * l.t) / INCOMING.linger);
  }

  /** Done for this frame: what there is goes to be drawn. */
  show(): void {
    const geo = this.mesh.geometry;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    geo.setDrawRange(0, this.count * (ROWS.length - 1) * 12);
    for (const [name, size] of [["position", 3], ["color", 4]] as const) {
      const at = geo.getAttribute(name) as THREE.BufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, this.count * VERTS * size);
      at.needsUpdate = true;
    }
  }
}
