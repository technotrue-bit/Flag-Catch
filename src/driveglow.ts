/**
 * The hot, bright bits of driving: flames out of the back on Turbo, sparks off
 * the wheels in the hardest turns, and faint streaks of ground rushing past
 * close to the camera at speed.
 *
 * Every one is a short soft-edged streak turned to face the camera, all in one
 * mesh and one draw. Picture only.
 */
import * as THREE from "three";
import { groundRush } from "./feel";

/** The most streaks drawn at once, and the most of them that can be sparks. */
export const STREAKS = 300;
export const SPARKS = 120;
/** Streaks of ground kept round the camera. */
const GROUND = 22;
/** Nothing streaks this close to your line, so they never cross you. */
export const CLEAR_LANE = 2.1;

const WHITE = new THREE.Color("#fff6d8");
const GOLD = new THREE.Color("#ffc23a");
const EMBER = new THREE.Color("#ff6a1e");
const PALE = new THREE.Color("#fffdf0");

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
}

export class DriveGlow {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(STREAKS * 18);
  private col = new Float32Array(STREAKS * 24);
  private n = 0;
  private sparks: Spark[] = [];
  /** Ground streaks: x, z and how long each is (0 to 1). */
  private ground = new Float32Array(GROUND * 3).fill(NaN);
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private side = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private tint = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    // Three across (clear, solid, clear) at each end, for a soft edge without a texture.
    for (let i = 0; i < STREAKS; i++) {
      const o = i * 6;
      index.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4);
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = "driveGlow";
    scene.add(this.mesh);
  }

  /** How many sparks are flying. */
  get sparking(): number {
    return this.sparks.length;
  }

  /** Once a frame, before anything is added: where the camera is. */
  begin(camera: THREE.Camera): void {
    this.n = 0;
    this.eye.copy(camera.position);
  }

  /** One streak from `a` (`wa` wide, `ca`, `aa` solid) to `b`. */
  private streak(wa: number, ca: THREE.Color, aa: number, wb: number, cb: THREE.Color, ab: number): void {
    if (this.n >= STREAKS) return;
    const { a, b, side } = this;
    side.subVectors(this.eye, a).cross(this.tmp.subVectors(b, a));
    const l = side.length();
    if (l < 1e-6) return;
    side.multiplyScalar(1 / l);
    let p = this.n * 18;
    let c = this.n * 24;
    for (let e = 0; e < 2; e++) {
      const at = e ? b : a;
      const w = (e ? wb : wa) / 2;
      const k = e ? cb : ca;
      for (let s = -1; s <= 1; s++) {
        this.pos[p++] = at.x + side.x * w * s;
        this.pos[p++] = at.y + side.y * w * s;
        this.pos[p++] = at.z + side.z * w * s;
        this.col[c++] = k.r;
        this.col[c++] = k.g;
        this.col[c++] = k.b;
        this.col[c++] = s === 0 ? (e ? ab : aa) : 0;
      }
    }
    this.n++;
  }
  private tmp = new THREE.Vector3();

  /** A soft round glow `r` metres round. */
  private blob(x: number, y: number, z: number, r: number, c: THREE.Color, alpha: number): void {
    for (let s = -1; s <= 1; s += 2) {
      this.a.set(x, y, z);
      this.b.set(x, y + r * s, z);
      this.streak(r * 2, c, alpha, r * 0.8, c, 0);
    }
  }

  /** A Turbo flame at (x, y, z) blowing back along (dx, dz), `len` metres, `size` thick: white hot, then gold, then the team's color. */
  flame(x: number, y: number, z: number, dx: number, dz: number, len: number, team: THREE.Color, size = 1): void {
    const flick = 0.85 + Math.random() * 0.3;
    // Coolest first, so the white-hot middle lies on top. Seen from right behind the flame points at the camera, so a
    // round glow at each layer's root carries it.
    const layer = (out: number, w: number, r: number, c: THREE.Color, end: THREE.Color, tail: number) => {
      this.blob(x + dx * 0.2, y, z + dz * 0.2, r * flick * size, c, 1);
      this.a.set(x, y, z);
      this.b.set(x + dx * len * out * flick, y + 0.06 * out, z + dz * len * out * flick);
      this.streak(w * size, c, 1, w * 0.2, end, tail);
    };
    layer(1, 0.6, 0.8, team, team, 0);
    layer(0.75, 0.42, 0.56, EMBER, EMBER, 0);
    layer(0.6, 0.34, 0.42, GOLD, EMBER, 0.2);
    layer(0.4, 0.22, 0.26, WHITE, GOLD, 0.3);
  }

  /** One spark off a wheel. */
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    if (this.sparks.length >= SPARKS) return;
    this.sparks.push({ x, y, z, vx, vy, vz, age: 0, life: 0.3 + Math.random() * 0.3 });
  }

  /**
   * Ground rushing past the camera as you drive at (vx, vz) from (x, z), `rush` 0 to 1 strong. The streaks lie still on
   * the ground and are passed; each one left behind starts again up ahead, off to either side of your line.
   */
  rushGround(x: number, z: number, vx: number, vz: number, rush: number, height: (x: number, z: number) => number): void {
    const speed = Math.hypot(vx, vz);
    if (rush <= 0.01 || speed < 1) {
      this.ground.fill(NaN);
      return;
    }
    const dx = vx / speed;
    const dz = vz / speed;
    for (let i = 0; i < GROUND; i++) {
      const o = i * 3;
      let along = (this.ground[o] - x) * dx + (this.ground[o + 1] - z) * dz;
      const off = Math.abs((this.ground[o] - x) * dz - (this.ground[o + 1] - z) * dx);
      if (!(along > -8 && along < 16 && off > CLEAR_LANE && off < 9)) {
        along = Number.isNaN(along) ? -6 + Math.random() * 20 : 8 + Math.random() * 7;
        const s = (Math.random() < 0.5 ? -1 : 1) * (CLEAR_LANE + 0.3 + Math.random() * 5);
        this.ground[o] = x + dx * along + dz * s;
        this.ground[o + 1] = z + dz * along - dx * s;
        this.ground[o + 2] = 0.5 + Math.random() * 0.5;
      }
      const gx = this.ground[o];
      const gz = this.ground[o + 1];
      const len = speed * 0.1 * this.ground[o + 2];
      // In from ahead and out behind, so none pops.
      const k = Math.min(1, (16 - along) / 5) * Math.min(1, (along + 8) / 3);
      this.a.set(gx, height(gx, gz) + 0.06, gz);
      this.b.set(gx - dx * len, height(gx - dx * len, gz - dz * len) + 0.06, gz - dz * len);
      const alpha = rush * 0.5 * Math.max(0, k) * this.ground[o + 2];
      this.streak(0.16, PALE, alpha, 0.08, PALE, 0);
    }
  }

  /** Move the sparks on and hand it all to the GPU. Call last. */
  update(dt: number, strength = 1): void {
    let n = 0;
    for (const s of this.sparks) {
      s.age += dt;
      if (s.age >= s.life) continue;
      s.vy -= 11 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      this.sparks[n++] = s;
      const left = 1 - s.age / s.life;
      this.a.set(s.x, s.y, s.z);
      this.b.set(s.x - s.vx * 0.15, s.y - s.vy * 0.15, s.z - s.vz * 0.15);
      this.tint.copy(GOLD).lerp(left > 0.5 ? WHITE : GOLD, Math.min(1, left * 1.4));
      this.streak(0.17, this.tint, Math.min(1, left * 2.5) * strength, 0.05, GOLD, 0.5 * left);
    }
    this.sparks.length = n;
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, this.n * 12);
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  /** Drop them all (a new island). */
  clear(): void {
    this.sparks.length = 0;
    this.ground.fill(NaN);
  }
}

/** Sparks a second off each back wheel: none till a turn is really hard, and none on Turbo alone. */
export function sparkRate(heat: number, turbo: boolean, turn: number): number {
  if (turbo && Math.abs(turn) < 1.5) return 0;
  return 60 * Math.min(1, Math.max(0, (heat - 0.35) / 0.45));
}

/** How strongly the ground streaks past: from three quarters of top speed, full on Turbo. */
export function groundStreak(speed: number, top: number, turbo: boolean): number {
  return Math.min(1, groundRush(speed, top, turbo) * (turbo ? 2.5 : 3));
}
