/**
 * The Tank Turtle's smoke screens: each a heap of soft grey billows over the spot it was laid, swelling out over the
 * first moment and shrinking away at the end. All of them are one instanced batch of camera-facing soft discs, lit by
 * the scene's own lights (so they go dim at night instead of glowing).
 */
import * as THREE from "three";
import { flatTexture } from "./texfilter";

/** Billows in one smoke screen, and how many screens can show at once. */
export const PUFFS = 14;
const MAX_CLOUDS = 8;

/** A soft white disc, fading out to its edge. */
function puffTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5;
      const dy = (y + 0.5) / n - 0.5;
      const d = Math.min(1, Math.hypot(dx, dy) * 2);
      const a = Math.pow(1 - d, 1.25);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 235);
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.needsUpdate = true;
  return flatTexture(tex);
}

/** One smoke screen to draw: where it was laid, on what ground, how long it has stood, and how long it has left. */
export interface SmokeCloud {
  x: number;
  y: number;
  z: number;
  age: number;
  left: number;
  radius: number;
}

export class SmokeScreens {
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.MeshLambertMaterial;
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.material = new THREE.MeshLambertMaterial({ color: "#e6e3dc", map: puffTexture(), transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.material, PUFFS * MAX_CLOUDS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    // After the world and the animals, so the see-through billows lie over them.
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  /** Lay out this frame's billows for `clouds`, each facing the camera. */
  update(clouds: readonly SmokeCloud[], camera: THREE.Camera): void {
    let n = 0;
    const d = this.dummy;
    d.quaternion.copy(camera.quaternion);
    for (const c of clouds.slice(0, MAX_CLOUDS)) {
      // It billows out over the first second and thins away over the last two.
      const grow = Math.min(1, c.age / 0.9);
      const fade = Math.min(1, c.left / 2);
      const swell = (0.35 + 0.65 * grow) * (0.25 + 0.75 * fade);
      for (let i = 0; i < PUFFS; i++) {
        // Spread evenly over the disc (the golden angle), turning slowly, rising a little as it hangs.
        const a = i * 2.39996 + c.age * (i % 2 ? 0.12 : -0.09);
        const r = c.radius * 0.8 * Math.sqrt((i + 0.5) / PUFFS) * (0.55 + 0.45 * grow);
        const h = 0.9 + (i % 3) * 0.85 + c.age * 0.08;
        d.position.set(c.x + Math.cos(a) * r, c.y + h * (0.6 + 0.4 * grow), c.z + Math.sin(a) * r);
        d.scale.setScalar((3.4 + (i % 4) * 0.7) * swell);
        d.updateMatrix();
        this.mesh.setMatrixAt(n++, d.matrix);
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
