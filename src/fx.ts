/** Pops, confetti and splashes: a small pool of instanced cubes. */
import * as THREE from "three";

const MAX = 600;

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  spin: number;
  gravity: number;
  /** Air drag per second (0 for pops and confetti). */
  drag: number;
  /** Ground height it lands on and stops at (-Infinity: falls through, as pops always have). */
  floor: number;
}

/** Wheel spray may fill the pool only this far, so pops and confetti always find room. */
const SPRAY_ROOM = MAX - 200;

export class Fx {
  private mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  /** Share of sparks kept; Calm effects in Settings lowers it. */
  amount = 1;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#ffffff" }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Made now rather than on the first burst: adding colors later changes the
    // shader, and building a shader mid match stalls a phone.
    this.mesh.setColorAt(0, this.color);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  burst(x: number, y: number, z: number, colors: readonly string[], count: number, speed: number, gravity = 18, size = 0.28): void {
    const n = count <= 1 ? (Math.random() < this.amount ? count : 0) : Math.max(1, Math.round(count * this.amount));
    for (let i = 0; i < n && this.bits.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.3 + Math.random() * 0.9;
      const s = speed * (0.5 + Math.random() * 0.6);
      const life = 0.5 + Math.random() * 0.5;
      this.bits.push({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: up * s,
        vz: Math.sin(a) * s,
        life,
        max: life,
        size: size * (0.6 + Math.random() * 0.8),
        spin: Math.random() * 10,
        gravity,
        drag: 0,
        floor: -Infinity,
      });
      this.mesh.setColorAt(this.bits.length - 1, this.color.set(colors[i % colors.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * One bit thrown at a set velocity (wheel spray, see spray.ts), give or take
   * `spread` m/s, slowed by `drag`, landing on `floor` and resting there.
   */
  spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, spread: number, color: THREE.Color, size: number, gravity: number, drag: number, life: number, floor: number): void {
    if (this.bits.length >= SPRAY_ROOM) return;
    const l = life * (0.7 + Math.random() * 0.6);
    this.bits.push({
      x,
      y,
      z,
      vx: vx + (Math.random() - 0.5) * 2 * spread,
      vy: vy * (0.6 + Math.random() * 0.6),
      vz: vz + (Math.random() - 0.5) * 2 * spread,
      life: l,
      max: l,
      size: size * (0.6 + Math.random() * 0.8),
      spin: Math.random() * 10,
      gravity,
      drag,
      floor,
    });
    this.mesh.setColorAt(this.bits.length - 1, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** How full the pool is, 0 to 1 (spray thins out as it fills). */
  get load(): number {
    return this.bits.length / SPRAY_ROOM;
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.vy -= b.gravity * dt;
      if (b.drag > 0) {
        const slow = Math.max(0, 1 - b.drag * dt);
        b.vx *= slow;
        b.vy *= slow;
        b.vz *= slow;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y < b.floor) {
        // Landed: it lies where it fell till it fades.
        b.y = b.floor;
        b.vx = b.vy = b.vz = 0;
      }
      const k = b.life / b.max;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(b.spin * k, b.spin * k * 0.7, 0);
      this.dummy.scale.setScalar(b.size * (0.4 + 0.6 * k));
      this.dummy.updateMatrix();
      if (n !== i) {
        this.bits[n] = b;
        this.mesh.getColorAt(i, this.color);
        this.mesh.setColorAt(n, this.color);
      }
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      n++;
    }
    this.bits.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
