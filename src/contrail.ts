/**
 * Air you can see: wingtip condensation trails and the rush of a dive.
 *
 * Wingtip trails. A plane's wingtips leave thin white trails when the air is cold and thin, and in hard turns and
 * pull-ups (the low pressure at the tips wrings water out of the air). Here a flyer's tips start trailing once it's up
 * high, sooner the colder the map (snowy maps, snow, winter, night), and any flyer pulling hard in the cold leaves
 * wisps even lower down. A warm map needs the very top of the sky; lava never. Trails start thin and spread out as
 * they fade. Every trail is one camera-facing ribbon in one shared, preallocated buffer: one draw for all of them.
 *
 * The rush of a dive. Diving fast, thin streaks of air whip past the camera (still air you fly through, stretched by
 * your speed), with a roar of wind in audio.ts. Only for you.
 *
 * Helicopters (the Heli Axolotl and the Apache Parrot) have no wingtips: WINGTIPS leaves them out.
 */
import * as THREE from "three";
import { worldTexture } from "./texfilter";
import type { Daytime } from "./daytime";
import type { HolidayTheme } from "./holiday";
import type { WeatherKind } from "./weather";
import type { WorldId } from "./worlds";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function smooth(e0: number, e1: number, v: number): number {
  const k = clamp01((v - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
}

/**
 * Where each plane-like flyer's wingtips are, in its body's space (x to its left, y up, z forward), right wing first
 * mirrored by x. Body roll and pitch swing them; the flapping doesn't, so a bird's trail stays smooth.
 */
export const WINGTIPS: Readonly<Record<string, readonly [number, number, number]>> = {
  eagle: [1.55, 2.0, -1.05],
  flyfish: [1.92, 1.18, 0],
  bat: [2.62, 1.0, 0.02],
  raven: [2.22, 0.84, -0.95],
};

/** How cold the air is this match, 0 (hot) to 1 (freezing): the map, its weather, the season and the hour. */
export function coldness(world: WorldId, weather: WeatherKind, holiday: HolidayTheme, time: Daytime): number {
  if (world === "lava") return 0;
  const MAP: Partial<Record<WorldId, number>> = {
    frost: 1,
    snowpeak: 1,
    storm: 0.55,
    bluffs: 0.45,
    timberlands: 0.45,
    harbor: 0.45,
    home: 0.35,
    reef: 0.25,
    lagoon: 0.2,
    dunes: 0.1,
  };
  let c = MAP[world] ?? 0.35;
  if (weather === "snow") c = Math.max(c, 0.9);
  else if (weather === "rain" || weather === "storm") c += 0.15;
  // Christmas lays snow on the maps: it's winter.
  if (holiday === "christmas") c += world === "dunes" ? 0.15 : 0.3;
  c += time === "night" ? 0.25 : time === "morning" ? 0.12 : time === "sunset" ? 0.08 : 0;
  return clamp01(c);
}

/**
 * How strongly a flyer's wingtips trail, 0 to 1. `height` is metres over the ground or water (flyers hold 2.2 to 14),
 * `speed` its share of top speed, `turn` how hard it's turning (rad/s), `pull` how hard it's pulling up (m/s², out
 * of a dive or into a loop), `cold` from coldness().
 */
export function contrailStrength(height: number, speed: number, turn: number, pull: number, cold: number): number {
  const c = clamp01(cold);
  const fast = smooth(0.3, 0.65, speed);
  if (fast <= 0 || c <= 0.08) return 0;
  // Up high: the colder it is, the lower trails start.
  const high = smooth(lerp(10.5, 5.5, c), lerp(13.6, 10, c), height) * smooth(0.2, 0.55, c);
  // Hard turns and pulls wring trails out of cold air even part way down.
  const hard = clamp01(Math.max(Math.abs(turn) / 2.6, pull / 26));
  const yank = hard * smooth(3, 7.5, height) * smooth(0.15, 0.6, c);
  return fast * clamp01(Math.max(high * (0.7 + 0.3 * hard), yank * 0.8));
}

/** How hard the wind rushes past a flyer, 0 to 1: diving fast (vy in m/s, negative going down), sped up by its speed. */
export function diveRush(vy: number, speed: number): number {
  return clamp01((-vy - 3.5) / 8) * (0.55 + 0.45 * clamp01(speed));
}

/** Ribbons, points per ribbon and how long trails last, by Graphics setting. */
const LEVELS = {
  low: { trails: 6, points: 16, life: 1.5 },
  normal: { trails: 14, points: 36, life: 2.2 },
  high: { trails: 24, points: 44, life: 2.8 },
} as const;
export type TrailLevel = keyof typeof LEVELS;
const MAX_TRAILS = LEVELS.high.trails;
const MAX_POINTS = LEVELS.high.points;
/** A new point drops after this far or this long, or once the trail has bent this far (rad) off its last piece. */
const STEP_M = 0.9;
const STEP_S = 0.09;
const STEP_BEND = 0.2;
/** Width (m) as a trail is born, and how far it spreads by the time it's gone. */
const W0 = 0.16;
const W1 = 0.55;
const ALPHA = 1;
/** Floats kept per trail point: x, y, z, born, strength, distance along the trail, billow. */
const S = 7;
/** Metres of trail one repeat of the puff picture covers. */
const PUFF_TILE = 1.8;

/**
 * The soft, lumpy cloud a trail is drawn with: overlapping round puffs down the middle of a strip, fading to nothing
 * at its edges, repeating along it. Made from numbers (no canvas), the same every time.
 */
function puffTexture(): THREE.DataTexture {
  const W = 32;
  const H = 128;
  // A strip unit of `y` is this many widths long, so puffs come out round on a trail at its full width.
  const LONG = PUFF_TILE / W1;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const puffs: [number, number, number, number][] = [];
  for (let k = 0; k < Math.round(LONG * 4.5); k++) puffs.push([0.5 + (rnd() - 0.5) * 0.24, rnd(), 0.15 + rnd() * 0.13, 0.6 + rnd() * 0.4]);
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      let clear = 1;
      for (const [px, py, r, a] of puffs) {
        let dy = Math.abs(v - py);
        dy = Math.min(dy, 1 - dy) * LONG;
        const d2 = (u - px) ** 2 + dy * dy;
        clear *= 1 - a * Math.exp(-d2 / (r * r));
      }
      const edge = smooth(0, 0.3, u) * smooth(1, 0.7, u);
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.min(1, (1 - clear) * 1.7) * edge);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  worldTexture(tex);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Whether a trail's tip at x, y, z has swung well off the way its last piece runs, as round a barrel roll. */
function bent(tr: Trail, x: number, y: number, z: number): boolean {
  if (tr.n < 2) return false;
  const b = (tr.n - 1) * S;
  const a = b - S;
  const ux = tr.pts[b] - tr.pts[a];
  const uy = tr.pts[b + 1] - tr.pts[a + 1];
  const uz = tr.pts[b + 2] - tr.pts[a + 2];
  const vx = x - tr.pts[b];
  const vy = y - tr.pts[b + 1];
  const vz = z - tr.pts[b + 2];
  const v2 = vx * vx + vy * vy + vz * vz;
  // Too short a piece says nothing about which way it's going.
  if (v2 < 0.04) return false;
  return ux * vx + uy * vy + uz * vz < Math.cos(STEP_BEND) * Math.sqrt((ux * ux + uy * uy + uz * uz) * v2);
}

interface Trail {
  /** Points, oldest first, S floats each (see S). */
  pts: Float32Array;
  n: number;
  /** The live tip (drawn as the newest point) while attached. */
  hx: number;
  hy: number;
  hz: number;
  hs: number;
  attached: boolean;
  /** Fed this frame. */
  fed: boolean;
}

interface Flight {
  h: number;
  y: number;
  vy: number;
  turn: number;
  pull: number;
  seen: number;
}

/** Wingtip trails for every plane-like flyer near enough to draw. */
export class Contrails {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private uv: Float32Array;
  private pool: Trail[] = [];
  private live = new Map<number, Trail>();
  private flights = new Map<number, Flight>();
  private free: Trail[] = [];
  /** Keys for trails left hanging (negative, never a flyer's). */
  private orphans = 0;
  private now = 0;
  private level: TrailLevel = "normal";
  /** How long a trail hangs just now (s). */
  private life: number = LEVELS.normal.life;
  private side = new THREE.Vector3();
  private tan = new THREE.Vector3();
  private eye = new THREE.Vector3();
  /** Trail color: white in daylight, dimmer at dusk and night (set from the sun's strength). */
  readonly tint = new THREE.Color(1, 1, 1);

  constructor(scene: THREE.Scene) {
    const verts = MAX_TRAILS * MAX_POINTS * 2;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.uv = new Float32Array(verts * 2);
    for (let i = 0; i < verts; i++) this.uv[i * 2] = i % 2;
    geo.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let t = 0; t < MAX_TRAILS; t++) {
      for (let i = 0; i < MAX_POINTS - 1; i++) {
        const a = (t * MAX_POINTS + i) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: puffTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.name = "contrails";
    scene.add(this.mesh);
    for (let i = 0; i < MAX_TRAILS; i++) this.pool.push({ pts: new Float32Array(MAX_POINTS * S), n: 0, hx: 0, hy: 0, hz: 0, hs: 0, attached: false, fed: false });
    this.setLevel("normal");
  }

  setLevel(level: TrailLevel): void {
    if (level === this.level && this.free.length + this.live.size === LEVELS[level].trails) return;
    this.level = level;
    this.clear();
  }

  /** Wipe every trail (a new island, a new match). */
  clear(): void {
    this.live.clear();
    this.flights.clear();
    this.free = this.pool.slice(0, LEVELS[this.level].trails);
    for (const t of this.free) t.n = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  /**
   * How flyer `id` is flying, from where it's drawn: its climb rate, how hard it turns and pulls up, smoothed.
   * Works the same online, where a guest has only positions.
   */
  flight(id: number, y: number, h: number, dt: number): Flight {
    let f = this.flights.get(id);
    if (!f || this.now - f.seen > 0.5) {
      f = { h, y, vy: 0, turn: 0, pull: 0, seen: this.now };
      this.flights.set(id, f);
      return f;
    }
    const step = Math.max(dt, 1 / 240);
    let dh = h - f.h;
    dh -= Math.round(dh / (Math.PI * 2)) * Math.PI * 2;
    const k = Math.min(1, step * 8);
    const vy = (y - f.y) / step;
    const lastVy = f.vy;
    f.vy += (Math.max(-40, Math.min(40, vy)) - f.vy) * k;
    f.turn += (dh / step - f.turn) * k;
    f.pull += (Math.max(0, (f.vy - lastVy) / step) - f.pull) * Math.min(1, step * S);
    f.h = h;
    f.y = y;
    f.seen = this.now;
    return f;
  }

  /** How flyer `id` was flying when last seen this frame or just before; undefined if not lately. */
  peek(id: number): Readonly<Flight> | undefined {
    const f = this.flights.get(id);
    return f && this.now - f.seen < 0.25 ? f : undefined;
  }

  /**
   * Flyer `id`'s wingtips this frame: `tips` holds both (x, y, z, x, y, z) in the world; `strength` from
   * contrailStrength(). A flyer not fed in a frame lets its trails go: they fade where they hang.
   */
  feed(id: number, tips: ArrayLike<number>, strength: number): void {
    for (let s = 0; s < 2; s++) {
      const key = id * 2 + s;
      let tr = this.live.get(key);
      const x = tips[s * 3];
      const y = tips[s * 3 + 1];
      const z = tips[s * 3 + 2];
      if (tr && tr.n > 0) {
        const o = (tr.n - 1) * S;
        const jump = (x - tr.pts[o]) ** 2 + (y - tr.pts[o + 1]) ** 2 + (z - tr.pts[o + 2]) ** 2;
        // Respawned or snapped somewhere new: leave the old trail hanging and start afresh.
        if (jump > 12 * 12) {
          tr.attached = false;
          this.live.delete(key);
          this.live.set(--this.orphans, tr);
          tr = undefined;
        }
      }
      if (!tr) {
        if (strength <= 0.01) continue;
        tr = this.free.pop();
        if (!tr) continue;
        tr.n = 0;
        this.live.set(key, tr);
      }
      tr.attached = true;
      tr.fed = true;
      tr.hx = x;
      tr.hy = y;
      tr.hz = z;
      tr.hs = strength;
      const last = tr.n > 0 ? (tr.n - 1) * S : -1;
      const far = last < 0 || (x - tr.pts[last]) ** 2 + (y - tr.pts[last + 1]) ** 2 + (z - tr.pts[last + 2]) ** 2 > STEP_M * STEP_M;
      if (far || bent(tr, x, y, z) || this.now - tr.pts[last + 3] > STEP_S) {
        // Nothing to show and nothing left: hand the ribbon back.
        if (strength <= 0.01 && (last < 0 || tr.pts[last + 4] <= 0.01)) {
          if (this.alive(tr) === 0) {
            this.live.delete(key);
            this.free.push(tr);
            continue;
          }
        }
        const cap = LEVELS[this.level].points - 1;
        if (tr.n >= cap) {
          tr.pts.copyWithin(0, S, tr.n * S);
          tr.n--;
        }
        const o = tr.n * S;
        tr.pts[o] = x;
        tr.pts[o + 1] = y;
        tr.pts[o + 2] = z;
        tr.pts[o + 3] = this.now;
        tr.pts[o + 4] = strength;
        // How far along the trail this point is (so its puffs stay put in the air), and its own billow.
        tr.pts[o + 5] = o > 0 ? tr.pts[o - S + 5] + Math.sqrt((x - tr.pts[o - S]) ** 2 + (y - tr.pts[o - S + 1]) ** 2 + (z - tr.pts[o - S + 2]) ** 2) : 0;
        tr.pts[o + 6] = 0.7 + Math.random() * 0.6;
        tr.n++;
      }
    }
  }

  /** How many of `tr`'s points still show. */
  private alive(tr: Trail): number {
    const life = this.life;
    let k = 0;
    for (let i = 0; i < tr.n; i++) if (this.now - tr.pts[i * S + 3] < life && tr.pts[i * S + 4] > 0.01) k++;
    return k;
  }

  /** Age the trails and rebuild the ribbons to face `camera`. The more `brisk` the air (0 to 1), the sooner they fade: twice as fast at 1. */
  update(dt: number, camera: THREE.Camera, brisk = 0): void {
    this.now += dt;
    const life = LEVELS[this.level].life * (1 - 0.5 * brisk);
    this.life = life;
    const P = MAX_POINTS;
    camera.getWorldPosition(this.eye);
    let slot = 0;
    for (const [key, tr] of this.live) {
      if (!tr.fed) tr.attached = false;
      tr.fed = false;
      // Drop points that have faded out.
      let dead = 0;
      while (dead < tr.n && this.now - tr.pts[dead * S + 3] >= life) dead++;
      if (dead > 0) {
        tr.pts.copyWithin(0, dead * S, tr.n * S);
        tr.n -= dead;
      }
      const count = tr.n + (tr.attached ? 1 : 0);
      if (count < 2) {
        if (!tr.attached) {
          this.live.delete(key);
          this.free.push(tr);
        }
        continue;
      }
      const base = slot * P * 2;
      for (let i = 0; i < P; i++) {
        // Past the end: fold the rest onto the last point, invisible.
        const j = Math.min(i, count - 1);
        const head = tr.attached && j === count - 1;
        const px = head ? tr.hx : tr.pts[j * S];
        const py = head ? tr.hy : tr.pts[j * S + 1];
        const pz = head ? tr.hz : tr.pts[j * S + 2];
        const age = head ? 0 : this.now - tr.pts[j * S + 3];
        const s = head ? tr.hs : tr.pts[j * S + 4];
        const last = (tr.n - 1) * S;
        const along = head ? tr.pts[last + 5] + Math.sqrt((px - tr.pts[last]) ** 2 + (py - tr.pts[last + 1]) ** 2 + (pz - tr.pts[last + 2]) ** 2) : tr.pts[j * S + 5];
        const billow = head ? 1 : tr.pts[j * S + 6];
        const a0 = Math.max(0, j - 1);
        const a1 = Math.min(count - 1, j + 1);
        const ax = a1 === count - 1 && tr.attached ? tr.hx : tr.pts[a1 * S];
        const ay = a1 === count - 1 && tr.attached ? tr.hy : tr.pts[a1 * S + 1];
        const az = a1 === count - 1 && tr.attached ? tr.hz : tr.pts[a1 * S + 2];
        this.tan.set(ax - tr.pts[a0 * S], ay - tr.pts[a0 * S + 1], az - tr.pts[a0 * S + 2]);
        this.side.set(this.eye.x - px, this.eye.y - py, this.eye.z - pz).cross(this.tan);
        const len = this.side.length();
        const u = Math.min(1, age / life);
        // Tight at the tip, swelling into uneven puffs as it ages.
        // Never thinner than a pixel or two far off, so a trail high overhead still reads.
        const far = Math.sqrt((this.eye.x - px) ** 2 + (this.eye.y - py) ** 2 + (this.eye.z - pz) ** 2) * 0.004;
        const w = Math.max(far, (W0 + (W1 - W0) * Math.sqrt(u) * billow) * (0.6 + 0.4 * s));
        if (len > 1e-6) this.side.multiplyScalar(w / 2 / len);
        else this.side.set(0, 0, 0);
        // Fades in just behind the tip, then out with age.
        const fresh = head ? 0 : Math.min(1, (count - 1 - j) / 1.5);
        const alpha = i >= count ? 0 : ALPHA * Math.sqrt(s) * (1 - u * u) * (1 - u * 0.4) * fresh;
        const v = (base + i * 2) * 3;
        this.pos[v] = px + this.side.x;
        this.pos[v + 1] = py + this.side.y;
        this.pos[v + 2] = pz + this.side.z;
        this.pos[v + 3] = px - this.side.x;
        this.pos[v + 4] = py - this.side.y;
        this.pos[v + 5] = pz - this.side.z;
        this.uv[(base + i * 2) * 2 + 1] = this.uv[(base + i * 2) * 2 + 3] = along / PUFF_TILE;
        const c = (base + i * 2) * 4;
        for (let e = 0; e < 2; e++) {
          this.col[c + e * 4] = this.tint.r;
          this.col[c + e * 4 + 1] = this.tint.g;
          this.col[c + e * 4 + 2] = this.tint.b;
          this.col[c + e * 4 + 3] = alpha;
        }
      }
      slot++;
    }
    for (const [id, f] of this.flights) if (this.now - f.seen > 1) this.flights.delete(id);
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, slot * (P - 1) * 6);
    if (slot > 0) {
      const pa = geo.getAttribute("position") as THREE.BufferAttribute;
      const ca = geo.getAttribute("color") as THREE.BufferAttribute;
      const ua = geo.getAttribute("uv") as THREE.BufferAttribute;
      pa.clearUpdateRanges();
      ca.clearUpdateRanges();
      ua.clearUpdateRanges();
      pa.addUpdateRange(0, slot * P * 2 * 3);
      ca.addUpdateRange(0, slot * P * 2 * 4);
      ua.addUpdateRange(0, slot * P * 2 * 2);
      pa.needsUpdate = true;
      ca.needsUpdate = true;
      ua.needsUpdate = true;
    }
  }

  /** Trails drawn right now (for tests). */
  get trails(): number {
    return this.mesh.geometry.drawRange.count / ((MAX_POINTS - 1) * 6);
  }
}

/** Streaks of air rushing past, by Graphics setting. */
const STREAKS = { low: 10, normal: 22, high: 34 } as const;
const MAX_STREAKS = STREAKS.high;

/** Thin streaks of air whipping past your flyer as it dives. */
export class Rush {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  /** Each streak: x, y, z, and its own length and brightness. */
  private air = new Float32Array(MAX_STREAKS * 5);
  private placed = false;
  private count: number = STREAKS.normal;
  private level = 0;
  private dir = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private side = new THREE.Vector3();
  private up = new THREE.Vector3();
  private right = new THREE.Vector3();
  readonly tint = new THREE.Color(1, 1, 1);

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(MAX_STREAKS * 4 * 3);
    this.col = new Float32Array(MAX_STREAKS * 4 * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < MAX_STREAKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.name = "rush";
    scene.add(this.mesh);
  }

  setLevel(level: keyof typeof STREAKS): void {
    this.count = STREAKS[level];
  }

  /** Somewhere ahead along the camera's path, off to the side of it so streaks never cover your flyer. */
  private spawn(i: number, x: number, y: number, z: number, ahead: number): void {
    const ang = Math.random() * Math.PI * 2;
    const rad = 2.6 + Math.random() * 5.5;
    const o = i * 5;
    this.air[o] = x + this.dir.x * ahead + (this.right.x * Math.cos(ang) + this.up.x * Math.sin(ang)) * rad;
    this.air[o + 1] = y + this.dir.y * ahead + (this.right.y * Math.cos(ang) + this.up.y * Math.sin(ang)) * rad;
    this.air[o + 2] = z + this.dir.z * ahead + (this.right.z * Math.cos(ang) + this.up.z * Math.sin(ang)) * rad;
    this.air[o + 3] = 0.6 + Math.random() * 0.8;
    this.air[o + 4] = 0.5 + Math.random() * 0.5;
  }

  /**
   * `rush` 0 to 1 from diveRush(); (vx, vy, vz) your flyer's velocity. The streaks hang in the air round the camera's
   * path and whip past it. `calm` (Calm effects or Reduce motion) thins and dims them.
   */
  update(dt: number, camera: THREE.Camera, rush: number, vx: number, vy: number, vz: number, calm: boolean): void {
    this.level += (rush - this.level) * Math.min(1, dt * (rush > this.level ? 6 : 3));
    const geo = this.mesh.geometry;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (this.level < 0.02 || speed < 2) {
      this.placed = false;
      geo.setDrawRange(0, 0);
      return;
    }
    this.dir.set(vx / speed, vy / speed, vz / speed);
    this.right.set(0, 1, 0).cross(this.dir);
    if (this.right.lengthSq() < 1e-4) this.right.set(1, 0, 0);
    this.right.normalize();
    this.up.crossVectors(this.dir, this.right).normalize();
    const n = calm ? Math.ceil(this.count / 2) : this.count;
    camera.getWorldPosition(this.eye);
    const x = this.eye.x;
    const y = this.eye.y;
    const z = this.eye.z;
    if (!this.placed) {
      for (let i = 0; i < MAX_STREAKS; i++) this.spawn(i, x, y, z, 1 + Math.random() * 22);
      this.placed = true;
    }
    const stretch = 0.16 * speed;
    for (let i = 0; i < n; i++) {
      const o = i * 5;
      let along = (this.air[o] - x) * this.dir.x + (this.air[o + 1] - y) * this.dir.y + (this.air[o + 2] - z) * this.dir.z;
      // Flown past (or left far behind a turn): new air ahead.
      const dx = this.air[o] - x - this.dir.x * along;
      const dy = this.air[o + 1] - y - this.dir.y * along;
      const dz = this.air[o + 2] - z - this.dir.z * along;
      if (along < -2 || along > 26 || dx * dx + dy * dy + dz * dz > 81) {
        this.spawn(i, x, y, z, 16 + Math.random() * 8);
        along = (this.air[o] - x) * this.dir.x + (this.air[o + 1] - y) * this.dir.y + (this.air[o + 2] - z) * this.dir.z;
      }
      const len = stretch * this.air[o + 3] * (0.5 + this.level);
      this.a.set(this.air[o], this.air[o + 1], this.air[o + 2]);
      this.b.copy(this.a).addScaledVector(this.dir, -len);
      this.side.subVectors(this.eye, this.a).cross(this.dir);
      const sl = this.side.length();
      const w = 0.075 * (0.7 + this.air[o + 3] * 0.5);
      if (sl > 1e-6) this.side.multiplyScalar(w / sl);
      // Fade in far ahead, out as it passes.
      const fade = smooth(24, 15, along) * smooth(-1, 2, along);
      const alpha = this.level * this.air[o + 4] * fade * (calm ? 0.4 : 0.75);
      const v = i * 12;
      this.pos[v] = this.a.x + this.side.x;
      this.pos[v + 1] = this.a.y + this.side.y;
      this.pos[v + 2] = this.a.z + this.side.z;
      this.pos[v + 3] = this.a.x - this.side.x;
      this.pos[v + 4] = this.a.y - this.side.y;
      this.pos[v + 5] = this.a.z - this.side.z;
      this.pos[v + 6] = this.b.x + this.side.x;
      this.pos[v + 7] = this.b.y + this.side.y;
      this.pos[v + 8] = this.b.z + this.side.z;
      this.pos[v + 9] = this.b.x - this.side.x;
      this.pos[v + 10] = this.b.y - this.side.y;
      this.pos[v + 11] = this.b.z - this.side.z;
      const c = i * 16;
      for (let e = 0; e < 4; e++) {
        this.col[c + e * 4] = this.tint.r;
        this.col[c + e * 4 + 1] = this.tint.g;
        this.col[c + e * 4 + 2] = this.tint.b;
        // The tail end trails off.
        this.col[c + e * 4 + 3] = e < 2 ? alpha : 0;
      }
    }
    geo.setDrawRange(0, n * 6);
    (geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }

  /** How strong the rush is drawn now (for tests). */
  get strength(): number {
    return this.level;
  }
}
