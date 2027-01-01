/**
 * The Sled Penguin's snow and ice, as it's seen: the patch of ice a snowball leaves, the healing snowflakes lying about,
 * the strip of snow it lays down behind it, the snowflakes that stream off its back at a run, and the frost on a rival
 * who took one of its snowflakes. The rules are in sled.ts; main.ts says where everything is, once a frame.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DECAL_LIFT, decal } from "./decal";
import { SLED } from "./sled";
import { flakeGeo } from "./sledmodel";
import { type Steps, drain } from "./slices";
import { worldTexture } from "./texfilter";

/** The ice's grid: rings out from the middle, and points round each. */
const RINGS = 7;
const SPOKES = 40;
/** The most of each drawn at once. */
const MAX_FLAKES = 48;
const MAX_FLURRY = 170;
const MAX_STRIPS = 260;
/** Seconds a strip of snow lies before it has melted away, and how wide it's laid (m). */
const STRIP_LIFE = 3.2;
export const STRIP_WIDE = 0.95;
/** Seconds the ice takes to spread, and to melt away at its end; and a snowflake to fall and to melt. */
const SPREAD = 0.35;
const MELT = 1.2;
const FALL = 0.4;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

let ice: THREE.DataTexture | null = null;
/**
 * Ice from above: pale blue, clouded toward the middle, white frost at the rim and long cracks running in from it.
 * Made once, a few rows at a time (see slices.ts), ahead of the SnowFx that wears it.
 */
export function* iceSteps(): Steps<THREE.DataTexture> {
  if (ice) return ice;
  const n = 192;
  const data = new Uint8Array(n * n * 4);
  // Cracks: a few crooked lines out from near the middle, forking.
  const lines: Array<[number, number, number, number]> = [];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < 9; k++) {
    let a = (k / 9) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    let r = 0.12 + rand() * 0.18;
    let [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    while (r < 0.97) {
      a += (rand() - 0.5) * 0.7;
      const step = 0.1 + rand() * 0.14;
      const [nx, ny] = [x + Math.cos(a) * step, y + Math.sin(a) * step];
      lines.push([x, y, nx, ny]);
      if (rand() < 0.35) lines.push([nx, ny, nx + Math.cos(a + 0.8) * 0.14, ny + Math.sin(a + 0.8) * 0.14]);
      [x, y] = [nx, ny];
      r = Math.hypot(x, y);
    }
  }
  for (let j = 0; j < n; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 - 1;
      const v = ((j + 0.5) / n) * 2 - 1;
      const a = Math.atan2(v, u);
      // An edge that isn't a compass circle.
      const rim = 0.94 + 0.035 * Math.sin(a * 5 + 1) + 0.02 * Math.sin(a * 11);
      const r = Math.hypot(u, v) / rim;
      let near = 1;
      for (const [x0, y0, x1, y1] of lines) {
        const [dx, dy] = [x1 - x0, y1 - y0];
        const t = clamp01(((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy));
        near = Math.min(near, Math.hypot(u - x0 - dx * t, v - y0 - dy * t));
      }
      const crack = Math.exp(-((near / 0.008) ** 2)) * 0.85 + Math.exp(-((near / 0.03) ** 2)) * 0.25;
      const cloud = 0.5 + 0.25 * Math.sin(u * 7 + Math.sin(v * 5) * 1.5) + 0.25 * Math.sin(v * 9 + u * 4);
      const frost = clamp01((r - 0.7) / 0.26) ** 1.6;
      const white = clamp01(0.16 + cloud * 0.26 + crack + frost);
      const o = (j * n + i) * 4;
      data[o] = Math.round(120 + 135 * white);
      data[o + 1] = Math.round(205 + 50 * white);
      data[o + 2] = 255;
      data[o + 3] = Math.round(255 * clamp01((1 - r) / 0.05) * (0.74 + 0.22 * white));
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return (ice = worldTexture(tex));
}

/** A strip's soft sides: solid along the middle, ragged and thin at the edges. */
function stripTexture(): THREE.DataTexture {
  const [w, h] = [32, 32];
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = Math.abs(((i + 0.5) / w) * 2 - 1);
      const rag = 0.12 * Math.sin((j / h) * Math.PI * 6 + i * 0.3) + 0.08 * Math.sin((j / h) * Math.PI * 14);
      const o = (j * w + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(235 * clamp01((0.86 + rag - u) / 0.3));
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.needsUpdate = true;
  return worldTexture(tex);
}

/** A heart, a meter across and facing +z. */
function heartGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.45);
  s.bezierCurveTo(-0.7, 0.05, -0.45, 0.5, -0.2, 0.45);
  s.bezierCurveTo(-0.08, 0.43, 0, 0.32, 0, 0.24);
  s.bezierCurveTo(0, 0.32, 0.08, 0.43, 0.2, 0.45);
  s.bezierCurveTo(0.45, 0.5, 0.7, 0.05, 0, -0.45);
  return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.08);
}

/** A little loose snowflake, seen from both sides: three thin bars crossed. */
function looseGeo(): THREE.BufferGeometry {
  return mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(1, 0.17).rotateZ((k * Math.PI) / 3)))!;
}

/** A little ice crusted on a frosted rider: clumps of small shards round its foot, and fewer higher up. In a ring half a meter out. */
function frostGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const shard = (a: number, out: number, y: number, tall: number, wide: number, tilt: number, twist: number) => {
    const g = new THREE.ConeGeometry(wide, tall, 5);
    g.translate(0, tall / 2, 0);
    g.rotateX(twist);
    g.rotateZ(-tilt);
    g.rotateY(-a);
    g.translate(Math.cos(a) * out, y, Math.sin(a) * out);
    parts.push(g);
  };
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + (k % 3) * 0.14;
    const big = 0.17 + (k % 3) * 0.045;
    shard(a, 0.45, 0.02, big, 0.052, 0.35, 0);
    shard(a + 0.16, 0.44, 0.01, big * 0.62, 0.042, 0.7, 0.45);
    shard(a - 0.15, 0.45, 0, big * 0.5, 0.04, 0.85, -0.5);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.4;
    const y = 0.42 + (k % 3) * 0.1;
    shard(a, 0.33, y, 0.15, 0.04, 1.05, 0.2);
    shard(a + 0.14, 0.33, y - 0.03, 0.1, 0.033, 1.25, -0.4);
  }
  return mergeGeometries(parts)!;
}

export interface IceSpot {
  id: number;
  x: number;
  z: number;
  /** Seconds till it melts. */
  left: number;
  /** Its team's color, round its rim. */
  color: string;
}

export interface FlakeSpot {
  id: number;
  x: number;
  y: number;
  z: number;
  left: number;
  /** For your team to take: it carries a heart. */
  heals: boolean;
}

interface Patch {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  seen: boolean;
  age: number;
  /** Where the sea stood when it was laid out. */
  sea: number;
}

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  spin: number;
  tip: number;
}

interface Strip {
  at: THREE.Matrix4;
  born: number;
}

export class SnowFx {
  /** The scene's light on pale matte things (World.light), so none of it glows at night. Set it once a frame. */
  readonly light = new THREE.Color(1, 1, 1);
  private readonly iceMat: THREE.MeshBasicMaterial;
  private readonly patches = new Map<number, Patch>();
  private readonly flakes: THREE.InstancedMesh;
  private readonly rims: THREE.InstancedMesh;
  private readonly hearts: THREE.InstancedMesh;
  private readonly flurry: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh;
  private readonly frostMat = new THREE.MeshBasicMaterial({ color: "#c9f1ff", transparent: true, opacity: 0.86 });
  private readonly frostShape = frostGeo();
  private bits: Bit[] = [];
  private laid: Strip[] = [];
  private nextStrip = 0;
  private now = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Scene) {
    this.iceMat = decal(new THREE.MeshBasicMaterial({ map: drain(iceSteps()), vertexColors: true, transparent: true, depthWrite: false }));
    const many = (geo: THREE.BufferGeometry, mat: THREE.Material, max: number, order: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = order;
      scene.add(m);
      return m;
    };
    // Stood up on its edge, its flat side to +z.
    const flake = flakeGeo().rotateX(Math.PI / 2);
    this.flakes = many(flake, new THREE.MeshBasicMaterial({ color: "#f4fbff" }), MAX_FLAKES, 0);
    // A dark blue edge under each, so it stands out on snow and sand alike.
    this.rims = many(flake, new THREE.MeshBasicMaterial({ color: "#2f7fc4", side: THREE.BackSide }), MAX_FLAKES, 0);
    this.hearts = many(heartGeo(), new THREE.MeshBasicMaterial({ color: "#ff4d6d" }), MAX_FLAKES, 0);
    this.flurry = many(looseGeo(), new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.DoubleSide }), MAX_FLURRY, 3);
    const strip = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.strips = many(strip, decal(new THREE.MeshBasicMaterial({ map: stripTexture(), color: "#f3f9ff", transparent: true, depthWrite: false })), MAX_STRIPS, 1);
  }

  /** The materials that aren't in the scene yet, for shader warm-up. */
  get materials(): THREE.Material[] {
    return [this.iceMat, this.frostMat];
  }

  /** A new island, or a new match: all of it goes. */
  clear(): void {
    for (const p of this.patches.values()) this.drop(p);
    this.patches.clear();
    this.bits.length = this.laid.length = this.nextStrip = 0;
    for (const m of [this.flakes, this.rims, this.hearts, this.flurry, this.strips]) m.count = 0;
  }

  private drop(p: Patch): void {
    this.scene.remove(p.mesh);
    p.mesh.geometry.dispose();
    p.mesh.material.dispose();
  }

  /** A snowflake loose in the air at (x, y, z), off at (vx, vy, vz). */
  loose(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void {
    if (this.bits.length >= MAX_FLURRY) return;
    this.bits.push({ x, y, z, vx, vy, vz, age: 0, life: life * (0.75 + Math.random() * 0.5), size: size * (0.7 + Math.random() * 0.6), spin: Math.random() * 6.28, tip: Math.random() * 6.28 });
  }

  /** Snow on the ground from (x0, y0, z0) to (x1, y1, z1), `wide` meters across. */
  lay(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wide: number): void {
    const [dx, dy, dz] = [x1 - x0, y1 - y0, z1 - z0];
    const flat = Math.hypot(dx, dz);
    if (flat < 0.05) return;
    const long = Math.hypot(flat, dy);
    const at = new THREE.Matrix4().makeBasis(new THREE.Vector3((dz / flat) * wide, 0, (-dx / flat) * wide), new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).multiplyScalar((long + 0.35) / long));
    at.setPosition((x0 + x1) / 2, (y0 + y1) / 2 + 0.055, (z0 + z1) / 2);
    this.laid[this.nextStrip] = { at, born: this.now };
    this.nextStrip = (this.nextStrip + 1) % MAX_STRIPS;
  }

  /** Frost to put on a rider `size` (their width, height and length): scale its y to grow it in and melt it. */
  frost(size: THREE.Vector3): THREE.Mesh {
    const m = new THREE.Mesh(this.frostShape, this.frostMat);
    m.scale.set(Math.min(2.6, size.x) * 0.95, Math.min(2.4, size.y) * 0.85, Math.min(3.4, size.z) * 0.8);
    m.userData.full = m.scale.y;
    m.renderOrder = 3;
    return m;
  }

  /**
   * Draw it all, `dt` seconds on: the ice in `ices` over ground (or water) of height `ground(x, z)`, and the snowflakes
   * in `flakes`. Ice floats: as the sea comes in over it or goes out from under it (`sea`, its level now) it's laid out again.
   */
  update(ices: readonly IceSpot[], flakes: readonly FlakeSpot[], ground: (x: number, z: number) => number, sea: number, eye: THREE.Vector3, t: number, dt: number): void {
    this.now += dt;
    for (const p of this.patches.values()) p.seen = false;
    for (const s of ices) {
      let p = this.patches.get(s.id);
      if (!p) {
        p = { mesh: this.patch(s, ground), seen: true, age: Math.max(0, SLED.iceLife - s.left), sea };
        this.patches.set(s.id, p);
      } else if (Math.abs(sea - p.sea) > 0.01) {
        this.drape(p.mesh, s, ground);
        p.sea = sea;
      }
      p.seen = true;
      p.age += dt;
      const u = clamp01(p.age / SPREAD);
      const melt = clamp01(s.left / MELT);
      const k = (1 - (1 - u) ** 3) * (0.72 + 0.28 * melt);
      p.mesh.scale.set(k, 1, k);
      p.mesh.material.opacity = melt;
      p.mesh.material.color.copy(this.light);
    }
    for (const [id, p] of this.patches) {
      if (p.seen) continue;
      this.drop(p);
      this.patches.delete(id);
    }

    const d = this.dummy;
    let n = 0;
    let h = 0;
    for (const f of flakes) {
      if (n >= MAX_FLAKES) break;
      if (Math.hypot(f.x - eye.x, f.z - eye.z) > 95) continue;
      // Tossed up as it's shed, down to the ground, and there it hangs, turning.
      const u = clamp01((SLED.flakeLife - f.left) / FALL);
      const size = Math.min(1, 0.35 + u * 0.75) * clamp01(f.left / 0.8);
      d.position.set(f.x, f.y + 0.62 + Math.sin(u * Math.PI) * 1.1 + Math.sin(t * 2.6 + f.id) * 0.08, f.z);
      // Its flat side to the eye, spinning like a wheel.
      d.rotation.set(-0.3, Math.atan2(eye.x - f.x, eye.z - f.z), t * 1.4 + f.id, "YXZ");
      d.scale.set(size * 1.05, size * 1.05, size * 1.2);
      d.updateMatrix();
      this.flakes.setMatrixAt(n, d.matrix);
      d.scale.set(size * 1.19, size * 1.19, size * 1.6);
      d.updateMatrix();
      this.rims.setMatrixAt(n, d.matrix);
      n++;
      if (!f.heals) continue;
      const beat = 1 + 0.12 * Math.max(0, Math.sin(t * 5 + f.id));
      d.position.y += 0.02;
      d.position.x += Math.sin(d.rotation.y) * 0.12;
      d.position.z += Math.cos(d.rotation.y) * 0.12;
      d.rotation.set(0, d.rotation.y, 0);
      d.scale.setScalar(size * 0.44 * beat);
      d.updateMatrix();
      this.hearts.setMatrixAt(h++, d.matrix);
    }
    this.flakes.count = this.rims.count = n;
    this.hearts.count = h;
    if (n) this.flakes.instanceMatrix.needsUpdate = this.rims.instanceMatrix.needsUpdate = true;
    if (h) this.hearts.instanceMatrix.needsUpdate = true;

    let b = 0;
    for (const s of this.bits) {
      s.age += dt;
      if (s.age >= s.life) continue;
      // Light things: they lose what threw them fast, then flutter down.
      const drag = Math.exp(-2.1 * dt);
      s.vx *= drag;
      s.vz *= drag;
      s.vy = s.vy * drag - 1.5 * dt;
      s.x += (s.vx + Math.sin(this.now * 5 + s.tip) * 0.5) * dt;
      s.y += s.vy * dt;
      s.z += (s.vz + Math.cos(this.now * 4.3 + s.tip) * 0.5) * dt;
      s.spin += dt * 3.4;
      this.bits[b] = s;
      d.position.set(s.x, s.y, s.z);
      d.rotation.set(Math.sin(this.now * 2.3 + s.tip) * 0.7, Math.atan2(eye.x - s.x, eye.z - s.z) + Math.sin(this.now * 1.9 + s.tip) * 0.6, s.spin, "YXZ");
      // Small as they come right up to the eye, so none of them hides the view.
      const near = clamp01((Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) - 1.5) / 7);
      d.scale.setScalar(s.size * Math.min(1, s.age * 9) * Math.min(1, (s.life - s.age) * 3) * (0.2 + 0.8 * near));
      d.updateMatrix();
      this.flurry.setMatrixAt(b++, d.matrix);
    }
    this.bits.length = b;
    this.flurry.count = b;
    if (b) this.flurry.instanceMatrix.needsUpdate = true;

    let k = 0;
    for (const s of this.laid) {
      const age = (this.now - s.born) / STRIP_LIFE;
      if (age >= 1) continue;
      // It melts in from its sides.
      d.matrix.copy(s.at);
      const w = 1 - age * age;
      const e = d.matrix.elements;
      e[0] *= w;
      e[2] *= w;
      this.strips.setMatrixAt(k++, d.matrix);
    }
    this.strips.count = k;
    if (k) this.strips.instanceMatrix.needsUpdate = true;

    // (Lights that dim with the day: white things would glow in the dark.)
    (this.flurry.material as THREE.MeshBasicMaterial).color.copy(this.light);
    (this.strips.material as THREE.MeshBasicMaterial).color.set("#f1f8ff").multiply(this.light);
    (this.flakes.material as THREE.MeshBasicMaterial).color.set("#f4fbff").multiply(this.color.copy(this.light).lerp(WHITE, 0.5));
    this.frostMat.color.set("#c9f1ff").multiply(this.light);
  }

  /** A patch of ice, draped over the ground where it lies. */
  private patch(s: IceSpot, ground: (x: number, z: number) => number): Patch["mesh"] {
    const count = 1 + RINGS * SPOKES;
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const col = new Float32Array(count * 3);
    const rim = this.color.set(s.color).lerp(WHITE, 0.15).clone();
    const put = (i: number, x: number, z: number, r: number) => {
      pos[i * 3] = x;
      pos[i * 3 + 2] = z;
      uv[i * 2] = 0.5 + (x / SLED.iceRadius) * 0.5;
      uv[i * 2 + 1] = 0.5 + (z / SLED.iceRadius) * 0.5;
      // Its team's color, in a band just inside the rim.
      const c = new THREE.Color(1, 1, 1).lerp(rim, r > 0.8 ? 0.95 : r > 0.65 ? 0.4 : 0);
      col.set([c.r, c.g, c.b], i * 3);
    };
    put(0, 0, 0, 0);
    const idx: number[] = [];
    for (let j = 0; j < RINGS; j++) {
      const r = [0.2, 0.4, 0.6, 0.76, 0.85, 0.95, 1][j];
      for (let i = 0; i < SPOKES; i++) {
        const a = (i / SPOKES) * Math.PI * 2;
        put(1 + j * SPOKES + i, Math.cos(a) * r * SLED.iceRadius, Math.sin(a) * r * SLED.iceRadius, r > 0.8 && r < 0.99 ? 0.9 : r > 0.99 ? 0.5 : r);
        const next = (i + 1) % SPOKES;
        if (j === 0) idx.push(0, 1 + next, 1 + i);
        else {
          const [a0, b0] = [1 + (j - 1) * SPOKES + i, 1 + (j - 1) * SPOKES + next];
          const [a1, b1] = [1 + j * SPOKES + i, 1 + j * SPOKES + next];
          idx.push(a0, b0, a1, b0, b1, a1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this.iceMat.clone());
    this.drape(mesh, s, ground);
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    return mesh;
  }

  /** Lay a patch over the ground, or the water, as it is now. */
  private drape(mesh: THREE.Mesh, s: IceSpot, ground: (x: number, z: number) => number): void {
    const y0 = ground(s.x, s.z);
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, ground(s.x + pos.getX(i), s.z + pos.getZ(i)) - y0 + DECAL_LIFT * 6);
    pos.needsUpdate = true;
    mesh.position.set(s.x, y0, s.z);
  }
}

const WHITE = new THREE.Color(1, 1, 1);
