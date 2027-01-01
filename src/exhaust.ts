/**
 * Exhaust smoke: the little grey puffs out of the Dozer Mammoth's stack while it drives. Each puff leaves the pipe
 * small and darker, rises and drifts back along the way the dozer came, swells and thins out to nothing in a second
 * or two. They are soft camera-facing clouds, all of them in one preallocated buffer: one draw for every dozer.
 *
 * Smoke is matte, not a light: `tint` follows the daylight (set from the sun's strength, like the contrails), so at
 * night it's a dim grey haze rather than a glowing white one. Colors are linear (MeshBasicMaterial with vertex colors),
 * so it looks the same on High's linear target as on Normal; fog fades it far off.
 */
import * as THREE from "three";
import { worldTexture } from "./texfilter";

/** Most puffs alive at once, over every dozer. */
const MAX = 160;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  /** Width when it leaves the pipe, and when it's spread out at the end. */
  s0: number;
  s1: number;
  /** How thick it starts (0 to 1). */
  a: number;
  /** Its own turn on the screen, so no two look alike, and its slow roll as it rises. */
  rot: number;
  spin: number;
  /** Grey: 0 sooty at the pipe, 1 pale. */
  shade: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A soft, lumpy round blob: white, with the cloud in its alpha. */
function smokeTexture(): THREE.DataTexture {
  const N = 64;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // A few overlapping round lumps make a cauliflower edge rather than a perfect disc.
  const lumps: [number, number, number][] = [[0.5, 0.5, 0.3]];
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.1 + rnd() * 0.1;
    lumps.push([0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, 0.14 + rnd() * 0.08]);
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const v = (y + 0.5) / N;
      let clear = 1;
      for (const [px, py, r] of lumps) clear *= 1 - 0.75 * Math.exp(-((u - px) ** 2 + (v - py) ** 2) / (r * r));
      // Never past the square's edge.
      const edge = clamp01((0.5 - Math.hypot(u - 0.5, v - 0.5)) / 0.12);
      const i = (y * N + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * clamp01((1 - clear) * 1.25) * edge);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  worldTexture(tex);
  tex.needsUpdate = true;
  return tex;
}

/** Sooty at the pipe, pale grey once it's spread out (sRGB, as picked; converted to linear below). */
const SOOT = new THREE.Color("#5d5a63");
const PALE = new THREE.Color("#c9c6cc");

export class Exhaust {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private puffs: Puff[] = [];
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private c = new THREE.Color();
  /** Daylight on the smoke: 1 at a clear midday, dimmer at dusk and night. */
  readonly tint = new THREE.Color(1, 1, 1);
  /** Share of puffs kept; Calm effects in Settings lowers it. */
  amount = 1;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(MAX * 4 * 3);
    this.col = new Float32Array(MAX * 4 * 4);
    const uv = new Float32Array(MAX * 4 * 2);
    const index: number[] = [];
    for (let i = 0; i < MAX; i++) {
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      const a = i * 4;
      index.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: smokeTexture(), vertexColors: true, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.name = "exhaust";
    scene.add(this.mesh);
  }

  /** How many puffs are alive. */
  get count(): number {
    return this.puffs.length;
  }

  /**
   * One puff out of a pipe at (x, y, z), thrown out at (vx, vy, vz) m/s. `thick` 0 to 1: a wisp at idle, a fat dark
   * one as the engine works hard.
   */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, thick: number): void {
    if (this.puffs.length >= MAX || Math.random() > this.amount) return;
    const k = clamp01(thick);
    this.puffs.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      age: 0,
      life: 1.1 + Math.random() * 0.6 + k * 0.5,
      s0: 0.22 + k * 0.1,
      s1: 1.0 + k * 0.6 + Math.random() * 0.3,
      a: 0.42 + 0.33 * k,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.2,
      shade: Math.random() * 0.25,
    });
  }

  /** Wipe every puff (a new island, a new match). */
  clear(): void {
    this.puffs.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  update(dt: number, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    this.right.set(e[0], e[1], e[2]);
    this.up.set(e[4], e[5], e[6]);
    const drag = Math.max(0, 1 - dt * 1.8);
    let n = 0;
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      // Thrown out of the pipe, it slows in the air and rises as warm air does, ever more gently.
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag + dt * 0.9;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      const u = p.age / p.life;
      // Swells fast, then spreads slowly. It comes out of the pipe clear and hot and turns to smoke a little way off (at
      // speed that's behind its driver, whose face it used to hide), then thins away to nothing.
      const grow = 1 - (1 - u) * (1 - u) * (1 - u);
      const size = p.s0 + (p.s1 - p.s0) * grow;
      const alpha = p.a * clamp01((u - 0.05) / 0.16) * (1 - u) * (1 - u);
      this.c.copy(SOOT).lerp(PALE, clamp01(u * 1.6 + p.shade)).multiply(this.tint);
      const h = size / 2;
      const cr = Math.cos(p.rot) * h;
      const sr = Math.sin(p.rot) * h;
      // Corners turned by its roll, in the camera's plane.
      const ax = this.right.x * cr + this.up.x * sr;
      const ay = this.right.y * cr + this.up.y * sr;
      const az = this.right.z * cr + this.up.z * sr;
      const bx = -this.right.x * sr + this.up.x * cr;
      const by = -this.right.y * sr + this.up.y * cr;
      const bz = -this.right.z * sr + this.up.z * cr;
      const o = n * 12;
      this.pos[o] = p.x - ax - bx;
      this.pos[o + 1] = p.y - ay - by;
      this.pos[o + 2] = p.z - az - bz;
      this.pos[o + 3] = p.x + ax - bx;
      this.pos[o + 4] = p.y + ay - by;
      this.pos[o + 5] = p.z + az - bz;
      this.pos[o + 6] = p.x + ax + bx;
      this.pos[o + 7] = p.y + ay + by;
      this.pos[o + 8] = p.z + az + bz;
      this.pos[o + 9] = p.x - ax + bx;
      this.pos[o + 10] = p.y - ay + by;
      this.pos[o + 11] = p.z - az + bz;
      const q = n * 16;
      for (let k = 0; k < 4; k++) {
        this.col[q + k * 4] = this.c.r;
        this.col[q + k * 4 + 1] = this.c.g;
        this.col[q + k * 4 + 2] = this.c.b;
        this.col[q + k * 4 + 3] = alpha;
      }
      this.puffs[n++] = p;
    }
    this.puffs.length = n;
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, n * 6);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = n > 0;
  }
}
