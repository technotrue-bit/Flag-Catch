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
import { decal } from "./decal";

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
  /** How fast it sticks to the tires (coat per second at 10 m/s), and how thick it gets (0 to 1). */
  cling: number;
  stick: number;
  /** How fast it washes (water) or burns (lava) the tires clean, per second. */
  wash: number;
  /** Multiply tint the track starts at, as linear amounts (0xff keeps the ground as is); null: no tracks on this surface. */
  track: number | null;
}

const STYLES: Record<string, SprayStyle> = {
  none: { rate: 0, color: 0xffffff, ground: 0, size: 0, gravity: 0, drag: 0, life: 0, lift: 0, cling: 0, stick: 0, wash: 0, track: null },
  sand: { rate: 8, color: 0xf4e6c0, ground: 0.55, size: 0.17, gravity: 14, drag: 1.2, life: 0.6, lift: 0.9, cling: 0.5, stick: 0.75, wash: 0, track: 0xcdbca4 },
  wetSand: { rate: 6, color: 0xa88f68, ground: 0.4, size: 0.17, gravity: 20, drag: 0.6, life: 0.55, lift: 0.7, cling: 0.45, stick: 0.85, wash: 0, track: 0xa89580 },
  grass: { rate: 6, color: 0x7a5636, ground: 0.25, size: 0.16, gravity: 18, drag: 0.6, life: 0.55, lift: 0.8, cling: 0.12, stick: 0.3, wash: 0, track: 0xa8a48c },
  dirt: { rate: 7, color: 0x8a6440, ground: 0.45, size: 0.16, gravity: 17, drag: 1, life: 0.6, lift: 0.85, cling: 0.25, stick: 0.55, wash: 0, track: 0xb09a84 },
  mud: { rate: 8, color: 0x5e4630, ground: 0.15, size: 0.2, gravity: 22, drag: 0.4, life: 0.6, lift: 0.8, cling: 0.6, stick: 1, wash: 0, track: 0x9c8c7c },
  rock: { rate: 1.2, color: 0x9da3ab, ground: 0.5, size: 0.1, gravity: 16, drag: 1.5, life: 0.45, lift: 0.6, cling: 0, stick: 0, wash: 0, track: null },
  snow: { rate: 7, color: 0xffffff, ground: 0.55, size: 0.3, gravity: 5, drag: 2.6, life: 0.9, lift: 1.2, cling: 0.5, stick: 0.95, wash: 0, track: 0xa8b8d0 },
  plank: { rate: 0, color: 0xffffff, ground: 0, size: 0, gravity: 0, drag: 0, life: 0, lift: 0, cling: 0, stick: 0, wash: 0, track: null },
  paved: { rate: 0.8, color: 0xc4c8cc, ground: 0.6, size: 0.1, gravity: 10, drag: 2, life: 0.4, lift: 0.5, cling: 0, stick: 0, wash: 0, track: null },
  water: { rate: 6, color: 0xeaf9fb, ground: 0, size: 0.2, gravity: 16, drag: 1, life: 0.5, lift: 1.1, cling: 0, stick: 0, wash: 0.45, track: null },
  lava: { rate: 4, color: 0xff8a33, ground: 0, size: 0.16, gravity: 9, drag: 1, life: 0.6, lift: 1.2, cling: 0, stick: 0, wash: 0.8, track: null },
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

const UP = new THREE.Vector3(0, 1, 0);

/** How many track marks each graphics setting keeps, and for how many seconds. */
export const TRACK_KEEP = { low: { cap: 160, life: 2.2 }, normal: { cap: 380, life: 3.5 }, high: { cap: 760, life: 5 } } as const;
const TRACK_MAX = TRACK_KEEP.high.cap;

/** A strip of track fades into the next over this many meters round the point where they meet, or over all of a shorter strip. */
export const TRACK_BLEND = 0.7;

/**
 * How dark a strip `long` meters from end to end is (0 to 1) `along` meters from its middle: the same sum as the shader's.
 * It fades out exactly as the next one fades in, so however many strips make up a trail, they add up to one.
 */
export function trackShare(along: number, long: number): number {
  return Math.min(1, Math.max(0, (long / 2 - Math.abs(along)) / Math.min(long / 2, TRACK_BLEND)));
}

/**
 * Tracks: dark strips under the wheels, and wide ones where a helicopter blows
 * the ground about, that fade back into the ground. One instanced batch drawn
 * with multiply blending, so a mark darkens whatever ground it lies on, lit or
 * shaded, and fades by easing its tint to white. Each strip has soft sides and
 * blends into the next (see trackShare). It is made with the game and stays in
 * the scene, so the shader warm-up builds its shader before any match.
 */
export class Tracks {
  readonly mesh: THREE.InstancedMesh;
  private born = new Float32Array(TRACK_MAX).fill(-1e9);
  private tint = new Float32Array(TRACK_MAX * 3);
  private next = 0;
  private used = 0;
  private alive = 0;
  private at = new THREE.Matrix4();
  private across = new THREE.Vector3();
  private up = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private color = new THREE.Color();
  private now = 0;
  cap: number = TRACK_KEEP.normal.cap;
  life: number = TRACK_KEEP.normal.life;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.deleteAttribute("uv");
    geo.deleteAttribute("normal");
    // Pressed into the ground: a decal (see decal.ts).
    const mat = decal(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.MultiplyBlending,
        premultipliedAlpha: true,
        depthWrite: false,
        fog: false,
      }),
    );
    mat.onBeforeCompile = (shader) => {
      // Where on the strip this is (from its middle, -0.5 to 0.5 each way), and how wide and long the strip is.
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vTrack;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvTrack = vec4( position.xz, length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vTrack;").replace(
        "#include <color_fragment>",
        `#include <color_fragment>
	float along = clamp( ( 0.5 - abs( vTrack.y ) ) * vTrack.w / min( vTrack.w * 0.5, ${TRACK_BLEND.toFixed(2)} ), 0.0, 1.0 );
	// Crisp sides on a tire's track, soft ones on a trail of blown ground, meters wide.
	float across = 1.0 - smoothstep( mix( 0.7, 0.15, smoothstep( 0.6, 2.0, vTrack.z ) ), 1.0, abs( vTrack.x ) * 2.0 );
	diffuseColor.rgb = mix( vec3( 1.0 ), diffuseColor.rgb, along * across );`,
      );
    };
    mat.customProgramCacheKey = () => "tracks";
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

  /**
   * A strip `width` wide from (x0, y0, z0) to (x1, y1, z1), tinted `tint` (multiply), fading from now. A wide one needs the
   * ground's `slope` (which way is up off it), to lie flat along a hillside and not sink into it on one side.
   */
  stamp(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, width: number, tint: number, slope: THREE.Vector3 = UP): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const flat = Math.sqrt(dx * dx + dz * dz);
    if (flat < 0.05) return;
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.used = Math.max(this.used, i + 1);
    const step = Math.sqrt(flat * flat + (y1 - y0) * (y1 - y0));
    this.ahead.set(dx, y1 - y0, dz).divideScalar(step);
    this.across.crossVectors(slope, this.ahead).normalize();
    this.up.crossVectors(this.ahead, this.across);
    // Longer than the step by what it blends into the strips before and after it.
    this.at
      .makeBasis(this.across.multiplyScalar(width), this.up, this.ahead.multiplyScalar(step + Math.min(step, TRACK_BLEND)))
      .setPosition((x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.04, (z0 + z1) * 0.5);
    this.mesh.setMatrixAt(i, this.at);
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

/** What has built up on a ride's tires: how thick (0 to 1) and what color. */
export interface Coat {
  level: number;
  color: THREE.Color;
}

/**
 * Drive `dt` seconds at `moving` m/s on ground of `style`, colored `col`:
 * snow, sand and mud build up on the tires (fresh stuff on top shows most),
 * hard ground slowly wears a thick coat down to what it holds, and water
 * washes the tires clean (lava burns them clean).
 */
export function coatStep(c: Coat, style: SprayStyle, col: THREE.Color, moving: number, dt: number): void {
  if (style.wash > 0) {
    c.level = Math.max(0, c.level - style.wash * dt * Math.min(1, 0.3 + moving / 8));
    return;
  }
  const pace = Math.min(1.5, moving / 10);
  const swap = style.cling * dt * pace;
  const add = swap * Math.max(0, 1 - c.level / Math.max(0.01, style.stick));
  // Fresh stuff packs on over the old, even on a tire that's already caked.
  if (swap > 0) c.color.lerp(col, Math.min(1, swap * 0.8 + (add * 1.5) / Math.max(0.05, c.level + add)));
  if (add > 0) {
    c.level += add;
  } else if (c.level > style.stick) {
    c.level = Math.max(style.stick, c.level - 0.1 * dt * pace);
  }
}

/** A part of a wheel this coat paints: its colors, as built, and which are tire (1), hub (2) or outline (0). */
interface CoatPart {
  colors: THREE.BufferAttribute;
  base: Float32Array;
  kind: Uint8Array;
  seed: Float32Array;
}

/**
 * The tires' coat, painted onto the wheels: patches of snow, sand or mud that
 * spread over the tread as it builds up, a little on the hubs, never on the
 * outline. A ride's wheels share their shape with every ride of its kind, so
 * the first time its tires pick something up they get shapes of their own.
 */
export class TireCoat implements Coat {
  level = 0;
  color = new THREE.Color(1, 1, 1);
  private drawnLevel = 0;
  private drawn = new THREE.Color(1, 1, 1);
  private parts: CoatPart[] | null = null;

  constructor(
    private wheels: readonly THREE.Object3D[],
    private tire: THREE.Color,
  ) {}

  step(style: SprayStyle, col: THREE.Color, moving: number, dt: number): void {
    coatStep(this, style, col, moving, dt);
  }

  /** Repaint the wheels if the coat changed enough to see. */
  paint(): void {
    const dc = Math.abs(this.color.r - this.drawn.r) + Math.abs(this.color.g - this.drawn.g) + Math.abs(this.color.b - this.drawn.b);
    if (Math.abs(this.level - this.drawnLevel) < 0.02 && (dc < 0.03 || this.level < 0.02)) return;
    if (!this.parts) {
      if (this.level < 0.02) return;
      this.parts = this.own();
    }
    this.drawnLevel = this.level;
    this.drawn.copy(this.color);
    const { r, g, b } = this.color;
    for (const part of this.parts) {
      const out = part.colors.array as Float32Array;
      for (let i = 0; i < part.kind.length; i++) {
        const kind = part.kind[i];
        if (!kind) continue;
        // Patches: each corner takes the coat once the coat is thicker than its seed.
        const cover = Math.min(1, Math.max(0, (this.level * (kind === 1 ? 1.05 : 0.7) - part.seed[i]) * 4)) * (kind === 1 ? 0.95 : 0.5);
        const k = i * 3;
        out[k] = part.base[k] + (r - part.base[k]) * cover;
        out[k + 1] = part.base[k + 1] + (g - part.base[k + 1]) * cover;
        out[k + 2] = part.base[k + 2] + (b - part.base[k + 2]) * cover;
      }
      part.colors.needsUpdate = true;
    }
  }

  /** Give the wheels shapes of their own, so painting them leaves other rides of this kind alone. */
  private own(): CoatPart[] {
    const parts: CoatPart[] = [];
    for (const w of this.wheels) {
      w.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry.attributes.color) return;
        const geo = mesh.geometry.clone();
        mesh.geometry = geo;
        const colors = geo.attributes.color as THREE.BufferAttribute;
        const ink = geo.attributes.aInk as THREE.BufferAttribute | undefined;
        const at = geo.attributes.position as THREE.BufferAttribute;
        const open = geo.attributes.aOcc as THREE.BufferAttribute | undefined;
        const n = colors.count;
        const base = new Float32Array(colors.array as ArrayLike<number>);
        const kind = new Uint8Array(n);
        const seed = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          if (ink && ink.getX(i) > 0.5) continue;
          const k = i * 3;
          const tire = Math.abs(base[k] - this.tire.r) + Math.abs(base[k + 1] - this.tire.g) + Math.abs(base[k + 2] - this.tire.b) < 0.02;
          kind[i] = tire ? 1 : 2;
          // It packs into the grooves first, where the tire is shut in (see wheelshape.ts), then comes up over the rest,
          // thicker and thinner by turns round the wheel.
          const patch = 0.5 + 0.5 * Math.sin(Math.atan2(at.getZ(i), at.getY(i)) * 3 + at.getX(i) * 4 + n);
          seed[i] = 0.42 * patch + 0.5 * (open ? open.getX(i) : 0.5);
        }
        parts.push({ colors, base, kind, seed });
      });
    }
    return parts;
  }
}
