/**
 * The Stealth Eagle's laser, drawn (see stealth.ts for what it does): two beams out of the eagle's eyes that meet on
 * whatever they hit; the thin sighting line while a lock builds, brightening until it fires; and the line it burns
 * along the ground, which the beam runs down, stands in flames, and leaves as a burnt streak that glows, then goes
 * black, then fades.
 *
 * A streak is a strip laid over the ground once, when it's burnt. The flames are one batch, moved and flickered by the
 * GPU from their age, like the explosions in fx.ts, so a row of them costs the phone's processor nothing a frame.
 */
import * as THREE from "three";
import { decal } from "./decal";
import { BEND } from "./globe";
import { STEALTH, sweepTime } from "./stealth";
import { SEA_Y, isWater, surfaceHeight } from "./terrain";

/** Where the beam comes from: the eagle's two eyes, in the world. */
export type Eyes = readonly [THREE.Vector3, THREE.Vector3];

/** Seconds a lock-on shot shows. */
export const SHOT_TIME = 0.34;
/** The most flames alight at once. */
const FLAMES = 420;
/** The most streaks on the ground at once; the oldest goes first. */
const STREAKS = 10;
/** The most beams at once: shots, sweeps and sighting lines together. */
const BEAMS = 14;

interface Shot {
  by: number;
  x: number;
  y: number;
  z: number;
  t: number;
}

interface Streak {
  by: number;
  char: THREE.Mesh;
  glow: THREE.Mesh;
  /** Triangles in each strip, for uncovering it behind the beam. */
  count: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  length: number;
  sweep: number;
  age: number;
  /** Meters of it already set alight. */
  lit: number;
  seed: number;
}

/** A tube along +z from 0 to 1, a meter across before scaling: a beam between two points. */
function tube(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 6, true);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, 0.5);
  return g;
}

/** A strip along the line, laid on the ground, `half` meters wide to each side with ragged edges; clear over water. */
function strip(s: { x0: number; z0: number; x1: number; z1: number; length: number; seed: number }, half: number, rough: number, inner: THREE.Color, outer: THREE.Color, alpha: number, lift: number): THREE.BufferGeometry {
  const steps = Math.max(4, Math.ceil(s.length / 0.45));
  const ux = (s.x1 - s.x0) / Math.max(0.01, s.length);
  const uz = (s.z1 - s.z0) / Math.max(0.01, s.length);
  const pos: number[] = [];
  const col: number[] = [];
  const tri: number[] = [];
  // Ragged, but the same on each side of a joint: a few waves of its own.
  const wave = (d: number, k: number) => 0.5 + 0.28 * Math.sin(d * 2.3 + s.seed + k * 2) + 0.22 * Math.sin(d * 5.9 + s.seed * 3 + k * 5);
  const across = [-1, -0.55, 0, 0.55, 1];
  for (let i = 0; i <= steps; i++) {
    const d = (i / steps) * s.length;
    // Pointed at both ends.
    const end = Math.min(1, Math.min(d, s.length - d) / 1.1 + 0.12);
    for (const a of across) {
      const w = half * end * (1 - rough + rough * 2 * wave(d, a > 0 ? 1 : 0));
      const x = s.x0 + ux * d + uz * a * w;
      const z = s.z0 + uz * d - ux * a * w;
      const wet = isWater(x, z);
      pos.push(x, surfaceHeight(x, z) + lift, z);
      const mid = 1 - Math.abs(a);
      const c = mid > 0.3 ? inner : outer;
      col.push(c.r, c.g, c.b, wet || Math.abs(a) === 1 ? 0 : alpha * (mid > 0.9 ? 1 : 0.88));
    }
  }
  const n = across.length;
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const a = i * n + k;
      tri.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(tri);
  return g;
}

/** A soft round glow, white in the middle. */
function glowPicture(): THREE.DataTexture {
  const n = 32;
  const px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const d = Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5) / (n / 2);
    const a = Math.max(0, 1 - d);
    px[i * 4] = 255;
    px[i * 4 + 1] = px[i * 4 + 2] = Math.round(255 * Math.min(1, 0.35 + a * 0.9));
    px[i * 4 + 3] = Math.round(255 * Math.min(1, a * a * 1.3));
  }
  const tex = new THREE.DataTexture(px, n, n);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function flameMaterial(noise: THREE.Texture): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNoise: { value: null } },
    vertexShader: /* glsl */ `
      attribute vec4 aAt;    // Its foot, and when it lit.
      attribute vec4 aShape; // How long it burns, how tall, how wide, a number of its own.
      uniform float uTime;
      varying vec2 vUv;
      varying float vAge;
      varying float vGone;
      varying float vSeed;
      void main() {
        float age = uTime - aAt.w;
        if (age < 0.0 || age > aShape.x) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        float up = smoothstep(0.0, 0.16, age) * (1.0 - smoothstep(aShape.x * 0.6, aShape.x, age));
        // It leaps up as it catches, then dances.
        float tall = aShape.y * up * (1.0 + 0.9 * exp(-age * 5.0) + 0.16 * sin(uTime * 13.0 + aShape.w * 40.0));
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - aAt.xyz) + vec3(1e-4, 0.0, 0.0));
        float y = position.y + 0.5;
        float sway = (sin(uTime * 7.0 + aShape.w * 30.0) + 0.5 * sin(uTime * 17.0 + aShape.w * 70.0)) * 0.16 * y * y;
        vec3 p = aAt.xyz + right * (position.x + sway) * aShape.z * (0.6 + 0.4 * up) + vec3(0.0, y * tall - 0.05, 0.0);
        vec2 g = p.xz - cameraPosition.xz;
        p.y -= ${BEND.toFixed(6)} * dot(g, g);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        vUv = position.xy + 0.5;
        vAge = age;
        vGone = 1.0 - up;
        vSeed = aShape.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      varying vec2 vUv;
      varying float vAge;
      varying float vGone;
      varying float vSeed;
      void main() {
        float n = texture2D(uNoise, vec2(vUv.x * 0.5 + vSeed * 3.1, vUv.y * 0.42 - uTime * 0.9 + vSeed * 7.0)).r;
        // A tongue: wide at the foot, to a point, its edges eaten by the noise.
        float x = abs(vUv.x - 0.5) * 2.0;
        float edge = (1.0 - vUv.y) * (0.75 + 0.5 * vUv.y) * smoothstep(0.0, 0.12, vUv.y + 0.08);
        float f = edge - x + (n - 0.5) * 0.75 * (0.35 + vUv.y);
        if (f < 0.04) discard;
        // Flat bands of color, like the toy explosions: white hot at the heart, out through yellow and orange to red.
        vec3 col = f > 0.62 ? vec3(1.0, 0.95, 0.72) : f > 0.36 ? vec3(1.0, 0.78, 0.22) : f > 0.16 ? vec3(1.0, 0.47, 0.1) : vec3(0.86, 0.17, 0.07);
        gl_FragColor = vec4(col, 0.94 * (1.0 - vGone * 0.4));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.uniforms.uNoise.value = noise;
  return mat;
}

export class Lasers {
  private shots: Shot[] = [];
  private streaks: Streak[] = [];
  private sights = new Map<number, { x: number; y: number; z: number; k: number }>();
  private beams: Array<{ core: THREE.Mesh; glow: THREE.Mesh }> = [];
  private coreMat = new THREE.MeshBasicMaterial({ color: "#fff1ea", transparent: true, opacity: 1, depthWrite: false, fog: false });
  private glowMat = new THREE.MeshBasicMaterial({ color: "#ff1f14", transparent: true, opacity: 0.72, depthWrite: false, fog: false });
  private sightMat = new THREE.MeshBasicMaterial({ color: "#ff2a1c", transparent: true, opacity: 0.8, depthWrite: false, fog: false });
  private eyeMat: THREE.SpriteMaterial;
  private eyes: THREE.Sprite[] = [];
  private flames: THREE.Mesh;
  private flameGeo: THREE.InstancedBufferGeometry;
  private flameMat: THREE.ShaderMaterial;
  private flameAt: THREE.InstancedBufferAttribute;
  private flameShape: THREE.InstancedBufferAttribute;
  private nextFlame = 0;
  /** Where the sea stood last frame. */
  private sea = SEA_Y;
  private time = 0;
  private charMat = decal(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  private aim = new THREE.Vector3();

  constructor(private scene: THREE.Scene, noise: THREE.Texture) {
    const geo = tube();
    for (let i = 0; i < BEAMS * 2; i++) {
      const core = new THREE.Mesh(geo, this.coreMat);
      const glow = new THREE.Mesh(geo, this.glowMat);
      for (const m of [core, glow]) {
        m.frustumCulled = false;
        m.visible = false;
        m.renderOrder = 6;
        scene.add(m);
      }
      this.beams.push({ core, glow });
    }
    this.eyeMat = new THREE.SpriteMaterial({ map: glowPicture(), color: "#ff3a22", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(this.eyeMat);
      s.visible = false;
      s.renderOrder = 7;
      scene.add(s);
      this.eyes.push(s);
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index);
    g.setAttribute("position", quad.attributes.position);
    this.flameAt = new THREE.InstancedBufferAttribute(new Float32Array(FLAMES * 4).fill(-1e3), 4);
    this.flameShape = new THREE.InstancedBufferAttribute(new Float32Array(FLAMES * 4), 4);
    this.flameAt.setUsage(THREE.DynamicDrawUsage);
    this.flameShape.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", this.flameAt);
    g.setAttribute("aShape", this.flameShape);
    g.instanceCount = FLAMES;
    this.flameGeo = g;
    this.flameMat = flameMaterial(noise);
    this.flames = new THREE.Mesh(g, this.flameMat);
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 3;
    this.flames.visible = false;
    scene.add(this.flames);
  }

  /** `by`'s lock is building on the spot (x, y, z): `k` from 0 to 1. Say so again every frame it is. */
  sight(by: number, x: number, y: number, z: number, k: number): void {
    this.sights.set(by, { x, y, z, k });
  }

  /** `by`'s lock-on shot, onto (x, y, z). */
  shoot(by: number, x: number, y: number, z: number): void {
    this.shots.push({ by, x, y, z, t: 0 });
  }

  /** `by`'s beam runs along the ground from (x0, z0) to (x1, z1), and it burns. */
  burn(by: number, x0: number, z0: number, x1: number, z1: number): void {
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 1) return;
    const at = { x0, z0, x1, z1, length, seed: Math.random() * 50 };
    const char = new THREE.Mesh(strip(at, 0.95, 0.5, new THREE.Color("#0f0b0a"), new THREE.Color("#3a2519"), 0.93, 0.05), this.charMat.clone());
    const glow = new THREE.Mesh(strip(at, 0.42, 0.6, new THREE.Color("#ffd07a"), new THREE.Color("#ff4a12"), 1, 0.07), decal(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    const count = char.geometry.index!.count;
    for (const m of [char, glow]) {
      m.geometry.setDrawRange(0, 0);
      m.renderOrder = m === char ? 1 : 2;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.streaks.push({ by, char, glow, count, ...at, sweep: sweepTime(length), age: 0, lit: 0 });
    if (this.streaks.length > STREAKS) this.drop(this.streaks.shift()!);
  }

  private drop(s: Streak): void {
    for (const m of [s.char, s.glow]) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }

  private light(x: number, z: number, life: number, tall: number, wide: number): void {
    const i = this.nextFlame;
    this.nextFlame = (this.nextFlame + 1) % FLAMES;
    this.flameAt.setXYZW(i, x, surfaceHeight(x, z), z, this.time + Math.random() * 0.12);
    this.flameShape.setXYZW(i, life, tall, wide, Math.random());
    this.flameAt.needsUpdate = this.flameShape.needsUpdate = true;
  }

  /** The tide has come up over some of the flames: those go out. (The burnt streak stays on the bottom, under the water.) */
  private douse(): void {
    for (let i = 0; i < FLAMES; i++) {
      if (this.flameShape.getX(i) <= 0 || this.flameAt.getY(i) >= SEA_Y) continue;
      this.flameShape.setX(i, 0);
      this.flameShape.needsUpdate = true;
    }
  }

  /** A pair of beams from `from` onto (x, y, z), `wide` meters across. */
  private draw(used: number, from: Eyes, x: number, y: number, z: number, wide: number, sight: boolean): number {
    for (const eye of from) {
      const b = this.beams[used];
      if (!b) return used;
      used++;
      this.aim.set(x, y, z);
      const d = Math.max(0.1, eye.distanceTo(this.aim));
      for (const [m, w] of [[b.core, wide * 0.42], [b.glow, wide * 1.6]] as const) {
        m.position.copy(eye);
        m.lookAt(this.aim);
        m.scale.set(w, w, d);
        m.visible = m === b.glow || !sight;
      }
      b.glow.material = sight ? this.sightMat : this.glowMat;
    }
    return used;
  }

  /**
   * One frame on. `eyes` says where a player's eyes are (null if they can't be seen), `sparks` throws a few sparks (or,
   * `wet`, steam) where the beam meets the ground, and `amount` thins the flames (Calm effects, Low graphics).
   */
  update(dt: number, amount: number, eyes: (id: number) => Eyes | null, sparks: (x: number, y: number, z: number, wet: boolean) => void): void {
    this.time += dt;
    this.flameMat.uniforms.uTime.value = this.time;
    let used = 0;
    let glows = 0;
    const flicker = 0.8 + 0.2 * Math.sin(this.time * 70);
    const shine = (from: Eyes, size: number) => {
      for (const eye of from) {
        const s = this.eyes[glows];
        if (!s) return;
        glows++;
        s.position.copy(eye);
        s.scale.setScalar(size);
        s.visible = true;
      }
    };
    for (const [by, s] of this.sights) {
      const from = eyes(by);
      if (!from) continue;
      // A hair of light that thickens and quickens as the lock fills.
      const beat = 0.6 + 0.4 * Math.sin(this.time * (14 + s.k * 50));
      used = this.draw(used, from, s.x, s.y, s.z, (0.012 + 0.03 * s.k * s.k) * (0.6 + 0.4 * beat), true);
      shine(from, 0.35 + s.k * 0.95 * (0.8 + 0.2 * beat));
    }
    this.sights.clear();
    for (const s of this.shots) {
      s.t += dt;
      const from = eyes(s.by);
      if (!from) continue;
      const k = s.t / SHOT_TIME;
      used = this.draw(used, from, s.x, s.y, s.z, 0.34 * (1 - k * k) * flicker, false);
      shine(from, 1.7 * (1 - k * 0.7));
    }
    this.shots = this.shots.filter((s) => s.t < SHOT_TIME);
    let burning = false;
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.age += dt;
      const u = Math.min(1, s.age / s.sweep);
      const front = u * s.length;
      const shown = Math.floor((u * s.count) / 24) * 24;
      s.char.geometry.setDrawRange(0, shown);
      s.glow.geometry.setDrawRange(0, shown);
      const ux = (s.x1 - s.x0) / s.length;
      const uz = (s.z1 - s.z0) / s.length;
      if (s.age <= s.sweep + dt) {
        const x = s.x0 + ux * front;
        const z = s.z0 + uz * front;
        const y = surfaceHeight(x, z);
        const from = eyes(s.by);
        if (from) {
          used = this.draw(used, from, x, y, z, 0.3 * flicker, false);
          shine(from, 1.5);
        }
        sparks(x, y, z, isWater(x, z));
      }
      // Flames catch behind the beam: a big one every half meter or so, and small ones round it.
      const gap = 0.55 / Math.max(0.35, amount);
      while (s.lit < front) {
        const d = s.lit;
        s.lit += gap * (0.8 + Math.random() * 0.4);
        const off = (Math.random() - 0.5) * 0.9;
        const x = s.x0 + ux * d + uz * off;
        const z = s.z0 + uz * d - ux * off;
        if (isWater(x, z)) continue;
        const life = STEALTH.burnTime - s.age + Math.random() * 0.5 - 0.2;
        this.light(x, z, life, 1.0 + Math.random() * 0.75, 0.7 + Math.random() * 0.4);
        if (amount > 0.6) this.light(x + (Math.random() - 0.5) * 0.9, z + (Math.random() - 0.5) * 0.9, life * (0.7 + Math.random() * 0.3), 0.45 + Math.random() * 0.4, 0.45);
      }
      if (s.age < STEALTH.burnTime + 0.6) burning = true;
      // White hot, then embers that breathe, then out.
      const hot = s.age < STEALTH.burnTime ? 0.55 + 0.45 * Math.exp(-s.age * 2.2) : 0.55 * Math.max(0, 1 - (s.age - STEALTH.burnTime) / 4);
      const g = s.glow.material as THREE.MeshBasicMaterial;
      g.opacity = hot * (0.8 + 0.2 * Math.sin(this.time * 9 + s.seed));
      s.glow.visible = g.opacity > 0.01;
      (s.char.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0, (STEALTH.streakTime - s.age) / 5));
      if (s.age >= STEALTH.streakTime) {
        this.drop(s);
        this.streaks.splice(i, 1);
      }
    }
    this.flames.visible = burning;
    if (burning && SEA_Y > this.sea) this.douse();
    this.sea = SEA_Y;
    for (let i = used; i < this.beams.length; i++) this.beams[i].core.visible = this.beams[i].glow.visible = false;
    for (let i = glows; i < this.eyes.length; i++) this.eyes[i].visible = false;
  }

  /** Every streak that still shows, for whoever wants to know what's burnt. */
  get count(): number {
    return this.streaks.length;
  }

  /** A new match: a clean ground. */
  clear(): void {
    for (const s of this.streaks) this.drop(s);
    this.streaks.length = 0;
    this.shots.length = 0;
    this.sights.clear();
    (this.flameAt.array as Float32Array).fill(-1e3);
    this.flameAt.needsUpdate = true;
    this.flameGeo.instanceCount = FLAMES;
  }

  /** One of each of its looks, for drawing once before a match (see warmShaders in main.ts). */
  warmers(): THREE.Object3D[] {
    const paint = new THREE.BufferGeometry();
    paint.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
    paint.setAttribute("color", new THREE.Float32BufferAttribute(new Array(12).fill(0), 4));
    return [
      new THREE.Mesh(paint, this.charMat),
      new THREE.Mesh(this.flameGeo, this.flameMat),
      new THREE.Mesh(this.beams[0].core.geometry, this.coreMat),
      new THREE.Mesh(this.beams[0].core.geometry, this.glowMat),
      new THREE.Sprite(this.eyeMat),
    ];
  }
}
