/**
 * Rain that reads as rain.
 * - Streaks: each drop is a short line along the way it falls, not a dot.
 * - Splashes and ripples: near the camera, drops land as small white pops on
 *   the ground and spreading rings on the water.
 *
 * Each is one draw, moved on the CPU, and purely for looks.
 */
import * as THREE from "three";
import { decal } from "./decal";

export interface RainSpec {
  color: string;
  fall: number;
  drift: number;
  slant: number;
  count: number;
  opacity: number;
}

/** A streak's length: about how far the drop falls in a twentieth of a second. */
export function streakLength(fall: number): number {
  return Math.min(1.6, Math.max(0.4, Math.abs(fall) * 0.05));
}

export interface RainField {
  lines: THREE.LineSegments;
  update(dt: number, cam: THREE.Vector3): void;
}

/** Falling streaks in a box round the camera. */
export function rainStreaks(k: RainSpec): RainField {
  const R = 40;
  const H = 26;
  const n = k.count;
  const drops = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    drops[i * 3] = (Math.random() - 0.5) * 2 * R;
    drops[i * 3 + 1] = Math.random() * H;
    drops[i * 3 + 2] = (Math.random() - 0.5) * 2 * R;
  }
  const pos = new Float32Array(n * 6);
  const col = new Float32Array(n * 6);
  const c = new THREE.Color(k.color);
  for (let i = 0; i < n; i++) {
    // The tail fades toward the sky's grey, the head is bright.
    col.set([c.r * 0.45, c.g * 0.45, c.b * 0.5, c.r, c.g, c.b], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: k.opacity, depthWrite: false }));
  lines.frustumCulled = false;
  const len = streakLength(k.fall);
  let t = 0;
  return {
    lines,
    update(dt, cam) {
      t += dt;
      lines.position.set(cam.x, cam.y - H * 0.45, cam.z);
      const vy = k.fall;
      for (let i = 0; i < n; i++) {
        const vx = k.slant + Math.sin(t * 0.7 + i) * k.drift;
        let y = drops[i * 3 + 1] + vy * dt;
        if (y < 0) y += H;
        drops[i * 3 + 1] = y;
        let x = drops[i * 3] + vx * dt;
        if (x > R) x -= 2 * R;
        else if (x < -R) x += 2 * R;
        drops[i * 3] = x;
        const z = drops[i * 3 + 2];
        // Tail up the way it came, head where it is.
        const sp = Math.hypot(vx, vy) || 1;
        pos[i * 6] = x - (vx / sp) * len;
        pos[i * 6 + 1] = y - (vy / sp) * len;
        pos[i * 6 + 2] = z;
        pos[i * 6 + 3] = x;
        pos[i * 6 + 4] = y;
        pos[i * 6 + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

export interface Splashes {
  mesh: THREE.InstancedMesh;
  update(dt: number, cam: THREE.Vector3): void;
  dispose(): void;
}

/** One landing: where, when it started and how long it lasts. */
interface Landing {
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  wet: boolean;
}

/**
 * Splash pops on the ground and ripple rings on the water round the camera.
 * `ground` and `isWater` say what's under each landing; `rate` is landings a second.
 */
export function rainSplashes(ground: (x: number, z: number) => number, isWater: (x: number, z: number) => boolean, water: () => number, count: number): Splashes {
  const geo = new THREE.RingGeometry(0.78, 1, 18);
  geo.rotateX(-Math.PI / 2);
  // Laid on the ground or the sea: a decal (see decal.ts).
  const mat = decal(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setColorAt(i, black);
  const drops: Landing[] = Array.from({ length: count }, () => ({ x: 0, y: -50, z: 0, age: 1, life: 0, wet: false }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  function land(d: Landing, cam: THREE.Vector3): void {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.sqrt(Math.random()) * 20;
    d.x = cam.x + Math.cos(a) * r;
    d.z = cam.z + Math.sin(a) * r;
    d.wet = isWater(d.x, d.z);
    d.y = d.wet ? water() + 0.07 : ground(d.x, d.z) + 0.05;
    d.life = d.wet ? 0.55 + Math.random() * 0.3 : 0.18 + Math.random() * 0.1;
    d.age = 0;
  }
  // Start staggered, so they don't all land at once.
  for (const d of drops) d.age = Math.random();
  return {
    mesh,
    update(dt, cam) {
      for (let i = 0; i < count; i++) {
        const d = drops[i];
        d.age += dt;
        if (d.life <= 0 || d.age >= d.life) land(d, cam);
        const k = d.age / d.life;
        // Rings spread wide and slow on water; pops are quick and small on land.
        const r = d.wet ? 0.1 + k * 0.85 : 0.06 + k * 0.3;
        p.set(d.x, d.y, d.z);
        s.set(r, 1, r);
        mesh.setMatrixAt(i, m.compose(p, q, s));
        const fade = (1 - k) * (d.wet ? 0.8 : 1);
        mesh.setColorAt(i, c.setScalar(fade));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
