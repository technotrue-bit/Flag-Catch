/**
 * Bright ribbons in the team's color off a ride's back wheels: all out on
 * Turbo, and in the hardest turns at speed. Each is rounded, brighter
 * down its middle, white hot at the tire; behind, it lifts a
 * little, narrows and breaks up, gone in under a second. They also tell you
 * whose ride just went by.
 *
 * Picture only. All of them are one mesh and one draw.
 */
import * as THREE from "three";

/** Wheels with a ribbon at once, and points along each. */
export const RIBBONS = 32;
export const POINTS = 26;
/** Seconds a point lasts. */
export const LIFE = 0.85;
/** A new point is dropped after this far (metres); a jump further than GAP starts a new ribbon. */
const STEP = 0.55;
const GAP = 4;
/** Half a ribbon's width at the tire, in metres. */
const HALF = 0.24;
/** How high its middle stands over its edges, and how far it has lifted by the end, in metres. */
const CROWN = 0.09;
const LIFT = 0.28;

function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** How bright a ride's ribbons are, 0 to 1: full on Turbo, up to 0.8 in a hard turn (`turn` radians a second) near top speed. */
export function trailHeat(speed: number, top: number, turn: number, turbo: boolean): number {
  if (speed < 4) return 0;
  if (turbo) return 1;
  return 0.8 * ease((Math.abs(turn) - 1.5) / 0.9) * ease((speed / Math.max(1, top) - 0.55) / 0.3);
}

interface Point {
  x: number;
  y: number;
  z: number;
  age: number;
  heat: number;
}
interface Ribbon {
  key: number;
  points: Point[];
  color: THREE.Color;
}

export class DriveTrails {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(RIBBONS * POINTS * 9);
  private col = new Float32Array(RIBBONS * POINTS * 12);
  private index = new Uint16Array(RIBBONS * (POINTS - 1) * 12);
  private ribbons: Ribbon[] = [];

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(this.index, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    // Unlit, so they glow by day and by night alike.
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    // Over the dust, which would drown them.
    this.mesh.renderOrder = 4;
    this.mesh.name = "driveTrails";
    scene.add(this.mesh);
  }

  /** How many ribbons are showing. */
  get count(): number {
    return this.ribbons.length;
  }

  /** Wheel `key` is at (x, y, z) this frame, its ribbon `heat` bright. Call while its ride drives; stop, and it thins away. */
  feed(key: number, x: number, y: number, z: number, heat: number, color: THREE.Color): void {
    let r = this.ribbons.find((o) => o.key === key);
    if (!r) {
      if (heat <= 0.02 || this.ribbons.length >= RIBBONS) return;
      r = { key, points: [], color: color.clone() };
      this.ribbons.push(r);
    }
    const last = r.points[r.points.length - 1];
    const before = r.points[r.points.length - 2];
    if (last && Math.hypot(x - last.x, z - last.z) > GAP) r.points.length = 0;
    // The newest point rides along with the wheel until it has gone far enough to leave it behind.
    if (last && before && r.points.length && Math.hypot(x - before.x, z - before.z) < STEP) {
      last.x = x;
      last.y = y;
      last.z = z;
      last.age = 0;
      last.heat = heat;
      return;
    }
    if (r.points.length >= POINTS) r.points.shift();
    r.points.push({ x, y, z, age: 0, heat });
  }

  /** `strength` dims them all (Calm effects). */
  update(dt: number, strength = 1): void {
    let v = 0;
    let n = 0;
    this.ribbons = this.ribbons.filter((r) => {
      for (const p of r.points) p.age += dt;
      while (r.points.length && r.points[0].age >= LIFE) r.points.shift();
      return r.points.some((p) => p.heat > 0.02);
    });
    for (const r of this.ribbons) {
      const ps = r.points;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        const a = ps[Math.max(0, i - 1)];
        const b = ps[Math.min(ps.length - 1, i + 1)];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l = Math.hypot(dx, dz) || 1;
        const left = 1 - p.age / LIFE;
        const w = (HALF * (0.25 + 0.75 * left)) / l;
        // The old end breaks up: every other stretch thins out sooner. Which one goes by where it lies, so none flickers.
        const gap = 0.5 + 0.5 * Math.sin(p.x * 2.3 + p.z * 2.9);
        const alpha = Math.min(1, p.heat * strength * Math.sqrt(left) * 1.4) * (1 - 0.6 * gap * (1 - left) * (1 - left));
        // White hot at the tire, the team's color behind.
        const hot = 0.85 * Math.max(0, 1 - p.age / 0.22) * p.heat;
        const up = p.y + LIFT * (1 - left) * (1 - left);
        for (let s = -1; s <= 1; s++) {
          const k = v * 3;
          const mid = s === 0;
          this.pos[k] = p.x - dz * w * s;
          this.pos[k + 1] = up + (mid ? CROWN * left : 0);
          this.pos[k + 2] = p.z + dx * w * s;
          const c = v * 4;
          const h = mid ? Math.max(hot, 0.16 * left) : hot * 0.5;
          this.col[c] = r.color.r + (1 - r.color.r) * h;
          this.col[c + 1] = r.color.g + (1 - r.color.g) * h;
          this.col[c + 2] = r.color.b + (1 - r.color.b) * h;
          this.col[c + 3] = mid ? alpha : alpha * 0.85;
          v++;
        }
        if (i > 0) {
          this.index.set([v - 6, v - 5, v - 3, v - 5, v - 2, v - 3, v - 5, v - 4, v - 2, v - 4, v - 1, v - 2], n);
          n += 12;
        }
      }
    }
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, n);
    this.mesh.visible = n > 0;
    if (!n) return;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.index!.needsUpdate = true;
  }

  /** Drop them all (a new island). */
  clear(): void {
    this.ribbons.length = 0;
    this.update(0);
  }
}
