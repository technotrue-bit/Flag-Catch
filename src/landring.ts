/**
 * Where a Shark Carrier's shell will come down: a ring laid over the ground (or the sea) as wide as it bursts, with the
 * worst of it marked in the middle, and the way there as a string of dots. Laid over the ground point by point, so on a
 * hillside it's still the ring you'd be standing in.
 */
import * as THREE from "three";
import { FLEET } from "./carrier";
import { decal } from "./decal";

const AROUND = 48;
/** Rings of points from the middle out: how far (share of the whole) and how solid. */
const ROWS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.1],
  [FLEET.gunCore / FLEET.gunRadius - 0.035, 0.24],
  [FLEET.gunCore / FLEET.gunRadius - 0.03, 0.8],
  [FLEET.gunCore / FLEET.gunRadius + 0.03, 0.8],
  [FLEET.gunCore / FLEET.gunRadius + 0.035, 0.1],
  [0.7, 0.14],
  [0.925, 0.26],
  [0.93, 1],
  [1, 1],
];

function shape(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = ROWS.length * AROUND;
  const col = new Float32Array(n * 4);
  ROWS.forEach(([, a], row) => {
    for (let i = 0; i < AROUND; i++) {
      // The inner ring is dashed.
      const gap = (row === 2 || row === 3) && i % 6 >= 4 ? 0.25 : 1;
      col.set([1, 1, 1, a * gap], (row * AROUND + i) * 4);
    }
  });
  const index: number[] = [];
  for (let r = 0; r + 1 < ROWS.length; r++) {
    for (let i = 0; i < AROUND; i++) {
      const a = r * AROUND + i;
      const b = r * AROUND + ((i + 1) % AROUND);
      const c = a + AROUND;
      const d = b + AROUND;
      index.push(a, c, b, b, c, d);
    }
  }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("color", new THREE.BufferAttribute(col, 4));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  return g;
}

/** A ring's paint. `over`: seen through trees and hills, for your own aim. */
export function ringPaint(color: THREE.ColorRepresentation, over = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide });
  if (over) m.depthTest = false;
  return decal(m);
}

export class LandRing {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private x = NaN;
  private z = NaN;
  private r = 0;

  constructor(paint: THREE.MeshBasicMaterial) {
    this.mesh = new THREE.Mesh(shape(), paint);
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** Lays it round (x, z), `r` meters across from the middle, on the ground `floor` gives. */
  lay(x: number, z: number, r: number, floor: (x: number, z: number) => number): void {
    this.mesh.visible = true;
    if (x === this.x && z === this.z && r === this.r) return;
    this.x = x;
    this.z = z;
    this.r = r;
    const y0 = floor(x, z);
    const at = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    ROWS.forEach(([far], row) => {
      for (let i = 0; i < AROUND; i++) {
        const a = (i / AROUND) * Math.PI * 2;
        const dx = Math.sin(a) * far * r;
        const dz = Math.cos(a) * far * r;
        at.setXYZ(row * AROUND + i, dx, floor(x + dx, z + dz) - y0 + 0.18, dz);
      }
    });
    at.needsUpdate = true;
    this.mesh.position.set(x, y0, z);
  }
}

/** Dots along a shell's way, bigger and brighter toward the end, creeping along it. */
export class ShellDots {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();

  constructor(color: THREE.ColorRepresentation, readonly count = 18) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, fog: false }), count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** Along the path of a shell leaving (x, y, z) at (vx, vy, vz) and falling at `gravity` for `t` seconds. `slide` 0 to 1 moves them up one. */
  lay(path: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }, gravity: number, slide: number): void {
    this.mesh.visible = true;
    for (let i = 0; i < this.count; i++) {
      const u = (i + slide) / this.count;
      const s = path.t * u;
      const size = (0.55 + 0.75 * u) * Math.min(1, u * 8, (1 - u) * 12 + 0.2);
      this.m.makeScale(size, size, size);
      this.m.setPosition(path.x + path.vx * s, path.y + path.vy * s - (gravity * s * s) / 2, path.z + path.vz * s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
