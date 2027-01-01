/**
 * What the Shark Carrier's bite does to the sea: water running off its bow as the jaws come up, a wave peeling off both
 * sides of it as it lunges, and as they snap shut a crown of water standing up round them with drops flying out of it.
 * (The ship's own moves are in bitelook.ts.)
 *
 * It's big and close to you, and a big battle keeps the pools other splashes come out of full, so it has its own: a few
 * drawn shapes, thrown up and let fall, and one batch of drops. Nothing of it is drawn but while there's a bite.
 */
import * as THREE from "three";
import { BITE } from "./bite";
import type { BiteLook } from "./bitelook";
import { SEA_Y } from "./terrain";

/** Where the ship is drawn: its middle, and the way its bow points. */
interface At {
  x: number;
  z: number;
  h: number;
}

/** The most there can be of each at once: crowns, bow waves and drops. */
const CROWNS = 6;
const WAVES = 3;
const DROPS = 256;
const WHITE = new THREE.Color("#ffffff");
const DEEP = new THREE.Color("#86d9ec");
const rand = Math.random;
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
/** The same number from 0 to 1 for `i` every time. */
const hash = (i: number): number => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Collects a shape's points, each with how white (0 to 1) and how solid it is, and its triangles. */
class Sheet {
  private at: number[] = [];
  private paint: number[] = [];
  private index: number[] = [];
  private color = new THREE.Color();

  point(x: number, y: number, z: number, white: number, solid: number): number {
    this.at.push(x, y, z);
    this.color.copy(DEEP).lerp(WHITE, clamp01(white));
    this.paint.push(this.color.r, this.color.g, this.color.b, solid);
    return this.at.length / 3 - 1;
  }

  /** `rows` lines of `across` points each, given by `at(row, i)` from the first point on, joined up. */
  join(first: number, rows: number, across: number): void {
    for (let r = 0; r + 1 < rows; r++) {
      for (let i = 0; i + 1 < across; i++) {
        const a = first + r * across + i;
        this.index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.paint, 4));
    g.setIndex(this.index);
    return g;
  }
}

/** A crown of water: tongues of it leaning out all round, a meter across at the foot and about one tall, on a skirt of foam. */
export function crownGeo(): THREE.BufferGeometry {
  const s = new Sheet();
  const N = 17;
  const ROWS = 7;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5 * (hash(i) - 0.5)) / N) * Math.PI * 2;
    const tall = (i % 2 ? 0.62 : 0.95) + 0.32 * hash(i + 40);
    const lean = 0.5 + 0.55 * hash(i + 80);
    const half = (Math.PI / N) * 1.55;
    let first = -1;
    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      const wide = half * (1 - v ** 2.2) + 0.012;
      const rad = 1 + lean * v ** 1.6;
      const y = tall * (1.7 * v - 0.7 * v * v);
      for (const side of [-1, 0, 1]) {
        // (The middle of each stands out a little, so it has a belly to it.)
        const q = rad + (side ? 0 : 0.07 * (1 - v));
        const p = s.point(Math.sin(a + side * wide) * q, y, Math.cos(a + side * wide) * q, side ? 0.35 + 0.9 * v : 0.05 + 1.05 * v, 0.72 + 0.26 * v);
        if (first < 0) first = p;
      }
    }
    s.join(first, ROWS, 3);
  }
  // The foam it stands in: solid at the foot, ragged and gone at the edge.
  const ROUND = 41;
  const foot: Array<readonly [number, number]> = [[0.25, 0.5], [0.95, 0.95], [1.45, 0.8], [1.95, 0]];
  let first = -1;
  foot.forEach(([rad, solid], r) => {
    for (let i = 0; i < ROUND; i++) {
      const a = (i / (ROUND - 1)) * Math.PI * 2;
      const rag = 1 + (r > 1 ? 0.22 * (hash((i % (ROUND - 1)) + r * 50) - 0.5) : 0);
      const p = s.point(Math.sin(a) * rad * rag, 0.02, Math.cos(a) * rad * rag, 0.8, solid);
      if (first < 0) first = p;
    }
  });
  s.join(first, foot.length, ROUND);
  return s.build();
}

/** A wave peeling off both sides of a bow, in meters: the stem at the middle, +z ahead. */
export function waveGeo(): THREE.BufferGeometry {
  const s = new Sheet();
  const ALONG = 15;
  const ROWS = 6;
  for (const side of [-1, 1]) {
    let first = -1;
    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      for (let i = 0; i < ALONG; i++) {
        const u = i / (ALONG - 1);
        const top = 2.3 * Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.98)) ** 0.7 * (1 - 0.45 * u);
        const rag = 1 + v * v * 0.4 * (hash(i * 3 + (side > 0 ? 7 : 0)) - 0.5);
        const out = 0.1 + 1.55 * u ** 0.75 + (0.35 + 1.5 * u) * v ** 1.8 * 1.25;
        const p = s.point(side * out, top * rag * (1.55 * v - 0.55 * v * v), 0.7 - 5.6 * u - 0.5 * v, 0.1 + 1.1 * v, (0.7 + 0.28 * v) * (1 - 0.75 * u ** 3));
        if (first < 0) first = p;
      }
    }
    s.join(first, ROWS, ALONG);
  }
  return s.build();
}

interface Crown {
  mesh: THREE.Mesh;
  /** Seconds into it and how long it stands; its foot's radius and its height, in meters. */
  t: number;
  life: number;
  wide: number;
  tall: number;
}

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
}

export class BiteSplash {
  /** The scene's light on the water: set it once a frame. */
  readonly light = new THREE.Color(1, 1, 1);
  private paint = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide });
  private crowns: Crown[] = [];
  private waves: Array<{ mesh: THREE.Mesh; of: BiteLook | null; seen: boolean }> = [];
  private drops: Drop[] = [];
  private batch: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    // (All made now, so the shader warm-up covers them.)
    const crown = crownGeo();
    const wave = waveGeo();
    const add = (geo: THREE.BufferGeometry, paint: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, paint);
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      return mesh;
    };
    // (Each crown fades on its own.)
    for (let i = 0; i < CROWNS; i++) this.crowns.push({ mesh: add(crown, this.paint.clone()), t: 1, life: 0, wide: 1, tall: 1 });
    for (let i = 0; i < WAVES; i++) this.waves.push({ mesh: add(wave, this.paint), of: null, seen: false });
    const ball = new THREE.SphereGeometry(1, 8, 6);
    const up = ball.getAttribute("position");
    const tint: number[] = [];
    for (let i = 0; i < up.count; i++) {
      this.color.copy(DEEP).lerp(WHITE, clamp01(0.75 + up.getY(i) * 0.6));
      tint.push(this.color.r, this.color.g, this.color.b);
    }
    ball.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    this.batch = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true }), DROPS);
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.batch.count = 0;
    this.batch.frustumCulled = false;
    scene.add(this.batch);
  }

  /** A drop at `along` the ship and `side` to its left, `up` over the water, thrown `vf` ahead, `vs` to the left and `vu` up. */
  private fling(at: At, along: number, side: number, up: number, vf: number, vs: number, vu: number, size: number): void {
    if (this.drops.length >= DROPS) return;
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    this.drops.push({ x: at.x + s * along + c * side, y: SEA_Y + up, z: at.z + c * along - s * side, vx: s * vf + c * vs, vy: vu, vz: c * vf - s * vs, size: size * (0.55 + 0.75 * rand()) });
  }

  private stand(x: number, z: number, wide: number, tall: number, life: number): void {
    // (With none free, the one nearest its end makes way.)
    const c = this.crowns.reduce((a, b) => (b.t / (b.life || 1e-3) > a.t / (a.life || 1e-3) ? b : a));
    c.t = 0;
    c.life = life;
    c.wide = wide;
    c.tall = tall;
    c.mesh.position.set(x, SEA_Y + 0.02, z);
    c.mesh.rotation.y = rand() * Math.PI * 2;
  }

  /** Each frame of a bite, `amount` 0 to 1 by how much there should be of it. */
  frame(b: BiteLook, at: At, dt: number, amount: number): void {
    if (amount <= 0.02) return;
    const some = (rate: number): number => {
      const n = rate * amount * dt;
      return Math.floor(n) + (rand() < n % 1 ? 1 : 0);
    };
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    if (b.shut < 0 && b.t < BITE.gape + 0.05) {
      // Up it bursts, and the sea runs off its teeth.
      if (b.t - dt < 0.05 && b.t >= 0.05) this.stand(at.x + s * 4.4, at.z + c * 4.4, 1.5 + 0.5 * amount, 1.5 * amount, 0.55);
      for (let n = some(95); n > 0; n--) {
        const side = rand() < 0.5 ? -1 : 1;
        this.fling(at, 3.4 + rand() * 2.9, side * (0.3 + rand() * 1.2), 1 + rand() * 2.4, 0.3, side * (0.3 + rand() * 1.1), rand() * 1.2, 0.13);
      }
    }
    // And away: the wave comes up with the ship's way, and goes down again once the jaws are shut.
    const wave = b.shut < 0 ? ease((b.t - BITE.gape) / 0.09) : 1 - ease(b.shut / 0.34);
    if (wave <= 0.01) return;
    const w = this.waves.find((q) => q.of === b) ?? this.waves.find((q) => !q.of);
    if (w) {
      w.of = b;
      w.seen = true;
      w.mesh.position.set(at.x + s * 5.5, SEA_Y, at.z + c * 5.5);
      w.mesh.rotation.y = at.h;
      w.mesh.scale.set(0.7 + 0.35 * wave, wave * (0.55 + 0.45 * amount), 0.75 + 0.25 * wave);
    }
    if (b.shut >= 0) return;
    for (let n = some(210); n > 0; n--) {
      const side = rand() < 0.5 ? -1 : 1;
      this.fling(at, 2 + rand() * 3.4, side * (1 + rand()), 0.8 + rand() * 1.2, 7 + rand() * 7, side * (3.5 + rand() * 6), 3 + rand() * 5, 0.19);
    }
  }

  /** SNAP, with its jaws at (x, z): the crown stands up round them, and drops fly out of it, most of them the way the ship was going. */
  snap(at: At, x: number, z: number, amount: number): void {
    const size = 0.62 + 0.38 * amount;
    this.stand(x, z, 2.5 * size, 4.3 * size, 0.85);
    this.stand(x, z, 1.5 * size, 6 * size, 0.7);
    const jaws = { x, z, h: at.h };
    for (let n = Math.round(74 * amount); n > 0; n--) {
      const a = (rand() + rand() - 1) * 2.6;
      const out = 3.5 + rand() * 7.5;
      this.fling(jaws, Math.cos(a) * 1.6, Math.sin(a) * 2, 0.4 + rand() * 1.4, Math.cos(a) * out + 2, Math.sin(a) * out, 6.5 + rand() * 9.5, 0.27);
    }
  }

  /** Once a frame, after every bite has had its own. */
  update(dt: number): void {
    for (const c of this.crowns) {
      c.t += dt;
      const u = c.t / c.life;
      c.mesh.visible = c.life > 0 && u < 1;
      if (!c.mesh.visible) continue;
      // Up in a blink, and over and down again, wider all the while.
      const up = u < 0.26 ? 1 - (1 - u / 0.26) ** 2 : 1 - ((u - 0.26) / 0.74) ** 1.9;
      const wide = c.wide * (0.62 + 0.75 * (1 - (1 - u) ** 2.4));
      c.mesh.scale.set(wide, Math.max(0.02, c.tall * up), wide);
      const paint = c.mesh.material as THREE.MeshBasicMaterial;
      paint.opacity = 1 - ease((u - 0.55) / 0.45);
      paint.color.copy(this.light);
    }
    for (const w of this.waves) {
      w.mesh.visible = w.seen;
      if (!w.seen) w.of = null;
      w.seen = false;
    }
    this.paint.color.copy(this.light);
    this.batch.material.color.copy(this.light);
    let n = 0;
    const d = this.dummy;
    for (const p of this.drops) {
      p.vy -= 20 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < SEA_Y - p.size) continue;
      d.position.set(p.x, p.y, p.z);
      d.scale.set(p.size, p.size * (1 + Math.min(0.9, Math.abs(p.vy) * 0.07)), p.size);
      d.updateMatrix();
      this.batch.setMatrixAt(n, d.matrix);
      this.drops[n++] = p;
    }
    this.drops.length = n;
    this.batch.count = n;
    if (n) this.batch.instanceMatrix.needsUpdate = true;
  }

  /** Put it all away (a new match). */
  clear(): void {
    this.drops.length = 0;
    for (const c of this.crowns) c.life = 0;
    this.update(0);
  }
}
