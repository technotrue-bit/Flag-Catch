/**
 * What the wheels throw up and leave behind: clods of dirt, mud, sand and puffs
 * of snow kicked off each tire, thrown the way a real tire throws them, and
 * short tracks pressed into soft ground that fade back into it.
 *
 * A tire flings what it picks up back off its tread, so the spray leaves
 * behind it (ahead of it when reversing), harder when the wheels spin up.
 * In a turn the ride slides outward and the tires scrape sideways, so the
 * spray kicks out away from the turn, mostly off the outer wheels.
 */
import * as THREE from "three";

/** What the ground is made of under a wheel. Stored per ground vertex by world.ts. */
export const Surface = {
  None: 0,
  Sand: 1,
  Grass: 2,
  Dirt: 3,
  Rock: 4,
  Snow: 5,
  Plank: 6,
  Paved: 7,
} as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

/** How a surface's spray behaves. Colors are mixed with the ground's own color under the wheel. */
export interface SprayStyle {
  /** Bits per second per wheel at 10 m/s. 0: nothing is thrown. */
  rate: number;
  /** The color of what's thrown (the dirt under grass is brown, not green). */
  color: number;
  /** How much of the ground's own color the bits keep, 0 to 1. */
  ground: number;
  size: number;
  gravity: number;
  /** Air drag (per second): snow puffs hang and slow; clods fly on. */
  drag: number;
  life: number;
  /** How high bits are thrown, against how hard. */
  lift: number;
  /** Multiply tint the track starts at, as linear amounts (0xff keeps the ground as is); null: no tracks on this surface. */
  track: number | null;
}

const STYLES: Record<string, SprayStyle> = {
  none: { rate: 0, color: 0xffffff, ground: 0, size: 0, gravity: 0, drag: 0, life: 0, lift: 0, track: null },
  sand: { rate: 8, color: 0xf4e6c0, ground: 0.55, size: 0.17, gravity: 14, drag: 1.2, life: 0.6, lift: 0.9, track: 0xcdbca4 },
  wetSand: { rate: 6, color: 0xa88f68, ground: 0.4, size: 0.17, gravity: 20, drag: 0.6, life: 0.55, lift: 0.7, track: 0xa89580 },
  grass: { rate: 6, color: 0x7a5636, ground: 0.25, size: 0.16, gravity: 18, drag: 0.6, life: 0.55, lift: 0.8, track: 0xa8a48c },
  dirt: { rate: 7, color: 0x8a6440, ground: 0.45, size: 0.16, gravity: 17, drag: 1, life: 0.6, lift: 0.85, track: 0xb09a84 },
  mud: { rate: 8, color: 0x5e4630, ground: 0.15, size: 0.2, gravity: 22, drag: 0.4, life: 0.6, lift: 0.8, track: 0x9c8c7c },
  rock: { rate: 1.2, color: 0x9da3ab, ground: 0.5, size: 0.1, gravity: 16, drag: 1.5, life: 0.45, lift: 0.6, track: null },
  snow: { rate: 7, color: 0xffffff, ground: 0.55, size: 0.3, gravity: 5, drag: 2.6, life: 0.9, lift: 1.2, track: 0xa8b8d0 },
  plank: { rate: 0, color: 0xffffff, ground: 0, size: 0, gravity: 0, drag: 0, life: 0, lift: 0, track: null },
  paved: { rate: 0.8, color: 0xc4c8cc, ground: 0.6, size: 0.1, gravity: 10, drag: 2, life: 0.4, lift: 0.5, track: null },
  water: { rate: 6, color: 0xeaf9fb, ground: 0, size: 0.2, gravity: 16, drag: 1, life: 0.5, lift: 1.1, track: null },
  lava: { rate: 4, color: 0xff8a33, ground: 0, size: 0.16, gravity: 9, drag: 1, life: 0.6, lift: 1.2, track: null },
};

/** The spray for a surface; rain turns dirt and grass to mud and darkens sand. */
export function sprayStyle(kind: Surface | "water" | "lava", wet: boolean): SprayStyle {
  switch (kind) {
    case "water":
      return STYLES.water;
    case "lava":
      return STYLES.lava;
    case Surface.Sand:
      return wet ? STYLES.wetSand : STYLES.sand;
    case Surface.Grass:
      return wet ? STYLES.mud : STYLES.grass;
    case Surface.Dirt:
      return wet ? STYLES.mud : STYLES.dirt;
    case Surface.Rock:
      return STYLES.rock;
    case Surface.Snow:
      return STYLES.snow;
    case Surface.Plank:
      return STYLES.plank;
    case Surface.Paved:
      return STYLES.paved;
    default:
      return STYLES.none;
  }
}

/**
 * The velocity of one bit thrown off a wheel, before any random spread.
 *
 * `lx`, `lz`: the wheel's spot on the ride (+z forward, +x the ride's left).
 * `heading`: forward is (sin h, cos h). `speed`: signed, below 0 reversing.
 * `turn`: heading change per second (above 0 turning left). `accel`: m/s².
 * Writes x, y, z into `out` and returns how much this wheel throws compared
 * with going straight (outer wheels more in a turn, inner ones less).
 */
export function wheelThrow(out: { x: number; y: number; z: number }, lx: number, lz: number, heading: number, speed: number, turn: number, accel: number, lift: number): number {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // The ride's left side.
  const lfx = fz;
  const lfz = -fx;
  // How hard the tread flings back: rolling, plus wheelspin as it speeds up.
  const spin = 0.6 + Math.min(0.6, Math.max(0, accel) / 25);
  // A bit still carries some of the wheel's own motion: forward, plus the
  // swing of a wheel off the middle as the ride turns (ω × r).
  const carry = 0.35;
  const px = speed * fx + turn * (lz * lfx - lx * fx);
  const pz = speed * fz + turn * (lz * lfz - lx * fz);
  // In a turn the ride slides outward; the tires scrape and kick out.
  const lateral = Math.min(14, Math.abs(speed * turn)); // m/s², the turn's pull
  const outward = turn > 0 ? -1 : 1; // along the left vector: a left turn throws right
  const kick = lateral * 0.14;
  out.x = carry * px - spin * speed * fx + outward * kick * lfx;
  out.z = carry * pz - spin * speed * fz + outward * kick * lfz;
  out.y = (1.4 + Math.abs(speed) * 0.16 + lateral * 0.05) * lift;
  // Outer wheels (on the side away from the turn) throw more, inner ones less.
  const side = lx > 0.05 ? 1 : lx < -0.05 ? -1 : 0;
  const share = Math.min(1, lateral / 10);
  return side === 0 ? 1 : Math.max(0.25, 1 + side * outward * share * 0.8);
}

/** How many track marks each graphics setting keeps, and for how many seconds. */
export const TRACK_KEEP = { low: { cap: 160, life: 2.2 }, normal: { cap: 380, life: 3.5 }, high: { cap: 760, life: 5 } } as const;
const TRACK_MAX = TRACK_KEEP.high.cap;

/**
 * Tire tracks: flat dark strips under the wheels that fade back into the ground.
 * One instanced batch drawn with multiply blending, so a mark darkens whatever
 * ground it lies on, lit or shaded, and fades by easing its tint to white. It
 * is made with the game and stays in the scene, so the shader warm-up builds
 * its shader before any match.
 */
export class Tracks {
  readonly mesh: THREE.InstancedMesh;
  private born = new Float32Array(TRACK_MAX).fill(-1e9);
  private tint = new Float32Array(TRACK_MAX * 3);
  private next = 0;
  private used = 0;
  private alive = 0;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private now = 0;
  cap: number = TRACK_KEEP.normal.cap;
  life: number = TRACK_KEEP.normal.life;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.deleteAttribute("uv");
    geo.deleteAttribute("normal");
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, TRACK_MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.set(0xffffff));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  /** Graphics setting: how many marks and how long they last. */
  setLevel(level: keyof typeof TRACK_KEEP): void {
    this.cap = TRACK_KEEP[level].cap;
    this.life = TRACK_KEEP[level].life;
    if (this.next >= this.cap) this.next = 0;
  }

  /** A strip `width` wide from (x0, y0, z0) to (x1, y1, z1), tinted `tint` (multiply), fading from now. */
  stamp(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, width: number, tint: number): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const flat = Math.sqrt(dx * dx + dz * dz);
    if (flat < 0.05) return;
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.used = Math.max(this.used, i + 1);
    const d = this.dummy;
    d.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.04, (z0 + z1) * 0.5);
    d.rotation.set(-Math.atan2(y1 - y0, flat), Math.atan2(dx, dz), 0, "YXZ");
    // A touch longer than the step, so strips overlap into one line.
    d.scale.set(width, 1, Math.sqrt(flat * flat + (y1 - y0) * (y1 - y0)) + width * 0.3);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    // Linear on purpose: it scales the ground's light, so 0x80 halves it.
    this.color.setHex(tint, THREE.LinearSRGBColorSpace);
    this.tint[i * 3] = this.color.r;
    this.tint[i * 3 + 1] = this.color.g;
    this.tint[i * 3 + 2] = this.color.b;
    this.born[i] = this.now;
    this.alive = Math.max(this.alive, 1);
  }

  /** Fade the marks. Cheap when there are none. */
  update(dt: number): void {
    this.now += dt;
    this.mesh.count = this.used;
    if (!this.alive) return;
    let alive = 0;
    const colors = this.mesh.instanceColor!.array as Float32Array;
    for (let i = 0; i < this.used; i++) {
      const age = this.now - this.born[i];
      // Holds dark a moment, then eases back to the ground's own color.
      const k = age >= this.life ? 0 : Math.min(1, 1.6 * (1 - age / this.life));
      if (k > 0) alive++;
      colors[i * 3] = 1 - (1 - this.tint[i * 3]) * k;
      colors[i * 3 + 1] = 1 - (1 - this.tint[i * 3 + 1]) * k;
      colors[i * 3 + 2] = 1 - (1 - this.tint[i * 3 + 2]) * k;
    }
    this.mesh.instanceColor!.needsUpdate = true;
    this.alive = alive;
  }

  /** Wipe every mark (a new island). */
  clear(): void {
    this.born.fill(-1e9);
    this.used = 0;
    this.next = 0;
    this.alive = 0;
    this.mesh.count = 0;
  }
}
