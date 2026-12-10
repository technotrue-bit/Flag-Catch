/**
 * The world past the island: distant mountains, other islands and far
 * shores, cloud banks, boats on the horizon and birds, so the island sits in
 * a lived-in world instead of an empty haze.
 *
 * On this toy globe (see globe.ts) the sea curves away into a horizon well
 * below level, and everything out there is far too far to build for real. So
 * the far world is a painted ring round the camera: flat silhouettes laid out
 * by bearing and by angle above the horizon, standing on the sea's own
 * horizon wherever the camera is (lower as you fly higher). Near islands
 * shift a little as you move (parallax), far ranges don't.
 *
 * It's all one draw: one mesh, one tiny shader, every color worked out per
 * corner (no per-pixel work but the copy). Boats drift and bob, birds flap,
 * smoke rises, windmills turn and lights come on at night, all moved on the
 * GPU from attributes, so nothing here costs the CPU after it's built. It's
 * drawn after the sky dome, behind everything real, painted far to near.
 *
 * Each map has its own far world (see THEMES), and the season shows: snow
 * on everything at Christmas, bats at Halloween dusk.
 *
 * Pure apart from the material, so the tests can check the layouts in node.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import type { Daytime } from "./daytime";
import { BEND } from "./globe";
import type { HolidayTheme } from "./holiday";
import { mulberry32 } from "./rng";
import type { Graphics } from "./settings";
import type { WorldDef, WorldId, WorldPalette } from "./worlds";

const DEG = Math.PI / 180;
/** The ring's radius: inside the sky dome (300) and the camera's far plane (400). */
const RING = 250;

/** How far below level (radians) the sea's horizon is seen from `h` meters over the water. */
export function horizonDip(h: number): number {
  return Math.atan(2 * Math.sqrt(Math.max(0.5, h) * BEND));
}

/** Glows: off, a night light, one that twinkles, a blinking beacon, or one that glows always (lava). */
export const GLOW = { none: 0, light: 1, twinkle: 2, beacon: 3, always: 4 } as const;

type Rgb = THREE.Color;
const hex = (h: string): Rgb => new THREE.Color(h);
const mul = (c: Rgb, k: number): Rgb => c.clone().multiplyScalar(k);
const mix = (a: Rgb, b: Rgb, k: number): Rgb => a.clone().lerp(b, k);

/** Screen right, seen looking along bearing `az` (x = sin az, z = cos az). */
const SUN_XZ = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
/** How much the right-hand slopes of a shape at bearing `az` face the sun (-1 to 1). */
function sunRight(az: number): number {
  return -Math.cos(az) * SUN_XZ.x + Math.sin(az) * SUN_XZ.y;
}
/** How much looking along `az` looks into the sun (1: the shape is backlit). */
function sunAhead(az: number): number {
  return Math.sin(az) * SUN_XZ.x + Math.cos(az) * SUN_XZ.y;
}

interface Chunk {
  key: number;
  pos: number[];
  anc: number[];
  col: number[];
  fx: number[];
  piv: number[];
}

/**
 * Collects the far world's triangles. Shapes are drawn in the order they're
 * painted: far to near, by `key` (bigger is farther), then as added.
 * Angles are in degrees here: x across (to screen right), e up from the horizon.
 */
export class Painter {
  private chunks: Chunk[] = [];
  private cur!: Chunk;
  // The shape being drawn.
  private az = 0;
  private dist = 0;
  private drift = 0;
  private haze = 0;
  glow: number = GLOW.none;
  bob = 0;
  phase = 0;
  private rise = 0;
  private riseH = 0;
  private px = 0;
  private py = 0;
  private spin = 0;

  /**
   * Start a shape at bearing `azDeg`. `dist` > 0 places it that many meters
   * from the island's middle, so it shifts as the camera moves; 0 is endlessly
   * far. `haze` is how much it fades into the sky (0 to 1); `drift` turns it
   * slowly round the horizon (degrees a second).
   */
  shape(azDeg: number, dist: number, haze: number, key = dist || 1e7, drift = 0): this {
    this.cur = { key, pos: [], anc: [], col: [], fx: [], piv: [] };
    this.chunks.push(this.cur);
    this.az = azDeg * DEG;
    this.dist = dist;
    this.haze = Math.min(1, Math.max(0, haze));
    this.drift = drift * DEG;
    this.plain();
    return this;
  }

  /** Back to still parts that don't glow. */
  plain(): this {
    this.glow = GLOW.none;
    this.bob = 0;
    this.rise = this.riseH = this.px = this.py = this.spin = 0;
    return this;
  }

  /** The next parts turn round (x, e) at `rate` turns a second. */
  spinning(x: number, e: number, rate: number): this {
    this.px = x * DEG;
    this.py = e * DEG;
    this.spin = rate * Math.PI * 2;
    return this;
  }

  /** The next parts are a puff that rises `height` degrees from (x, e) and shrinks away, `rate` times a second. */
  rising(x: number, e: number, height: number, rate: number, phase: number): this {
    this.px = x * DEG;
    this.py = e * DEG;
    this.riseH = height * DEG;
    this.rise = rate;
    this.phase = phase;
    return this;
  }

  /** How sunlit a right-hand (k > 0) or left-hand (k < 0) slope of this shape is, as a brightness. */
  side(k: number): number {
    return 1 + 0.28 * Math.sign(k) * sunRight(this.az) * Math.min(1, Math.abs(k)) - 0.12 * Math.max(0, sunAhead(this.az));
  }

  v(x: number, e: number, c: Rgb, bob = this.bob): void {
    const k = this.cur;
    k.pos.push(x * DEG, e * DEG, 0);
    k.anc.push(this.az, this.dist, this.drift, this.haze);
    k.col.push(c.r, c.g, c.b);
    k.fx.push(this.glow, bob * DEG, this.phase, this.rise);
    k.piv.push(this.px, this.py, this.spin, this.riseH);
  }

  tri(ax: number, ae: number, bx: number, be: number, cx: number, ce: number, c: Rgb, c2 = c, c3 = c): void {
    this.v(ax, ae, c);
    this.v(bx, be, c2);
    this.v(cx, ce, c3);
  }

  /** An upright box from x0 to x1, e0 to e1; `top` shades its top edge. */
  rect(x0: number, e0: number, x1: number, e1: number, c: Rgb, top = c): void {
    this.tri(x0, e0, x1, e0, x1, e1, c, c, top);
    this.tri(x0, e0, x1, e1, x0, e1, c, top, top);
  }

  /** A convex outline, fanned from its first corner. */
  poly(pts: ReadonlyArray<readonly [number, number]>, c: Rgb): void {
    for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0][0], pts[0][1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c);
  }

  /** An oval, lighter in the middle; nothing below `floor` (flat bottomed clouds). */
  disc(x: number, e: number, rx: number, re: number, mid: Rgb, rim: Rgb, segs = 8, floor = -90): void {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const e0 = Math.max(floor, e + Math.sin(a0) * re);
      const e1 = Math.max(floor, e + Math.sin(a1) * re);
      const r0 = mix(rim, mid, 0.5 + 0.5 * Math.sin(a0));
      const r1 = mix(rim, mid, 0.5 + 0.5 * Math.sin(a1));
      this.tri(x, Math.max(floor, e), x + Math.cos(a0) * rx, e0, x + Math.cos(a1) * rx, e1, mid, r0, r1);
    }
  }

  /** Everything painted so far, far to near. */
  build(): THREE.BufferGeometry {
    const sorted = this.chunks.map((c, i) => ({ c, i })).sort((a, b) => b.c.key - a.c.key || a.i - b.i);
    const cat = (f: (c: Chunk) => number[]) => new Float32Array(sorted.flatMap(({ c }) => f(c)));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(cat((c) => c.pos), 3));
    g.setAttribute("aAnchor", new THREE.BufferAttribute(cat((c) => c.anc), 4));
    g.setAttribute("aCol", new THREE.BufferAttribute(cat((c) => c.col), 3));
    g.setAttribute("aFx", new THREE.BufferAttribute(cat((c) => c.fx), 4));
    g.setAttribute("aPiv", new THREE.BufferAttribute(cat((c) => c.piv), 4));
    // It's placed in the shader: the box only has to keep three.js from culling it.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  }

  /** Triangles so far. */
  get triangles(): number {
    return this.chunks.reduce((n, c) => n + c.pos.length / 9, 0);
  }
}

/* ---------------------------------------------------------------- shapes */

type Rng = () => number;
const span = (rng: Rng, lo: number, hi: number): number => lo + (hi - lo) * rng();

export interface RangeSpec {
  /** Bearing of its middle and how wide it is, in degrees. */
  az: number;
  width: number;
  /** Peak heights, degrees above the horizon. */
  low: number;
  high: number;
  /** Meters out (0: endlessly far) and how hazy. */
  dist: number;
  haze: number;
  color: Rgb;
  /** Snow on the peaks above this share of the tallest (1 for none). */
  snowline?: number;
  snow?: Rgb;
  /** Flat topped (mesas) rather than peaked. */
  mesa?: boolean;
  /** Rounded hills rather than sharp peaks. */
  soft?: boolean;
  /** The color low down (forest, scree), toward which the slopes darken; a darker `color` if not given. */
  foot?: Rgb;
  /** Tree tops along the top, in these colors. */
  forest?: Rgb[];
  forestKind?: "round" | "pine";
  key?: number;
}

/** A mountain range: low poly peaks, each with a sunlit face and a shaded one, snow caps, and forest along hills. */
export function range(p: Painter, rng: Rng, spec: RangeSpec): void {
  // Themes give heights and haze for a far range; drawn taller and clearer than that reads.
  const r = { ...spec, low: spec.low * 1.45, high: spec.high * 1.45 };
  p.shape(r.az, r.dist, r.haze * 0.6, r.key ?? (r.dist || 1e6));
  const base = -0.8;
  const half = r.width / 2;
  // The outline's corners, left to right, starting and ending under the waterline.
  const raw: Array<[number, number]> = [[-half, base]];
  let x = -half + span(rng, 0.5, 2);
  while (x < half - 1.5) {
    // Taller toward the middle.
    const u = x / half;
    const env = 0.4 + 0.6 * Math.cos((u * Math.PI) / 2) ** 0.7;
    const h = span(rng, r.low, r.high) * env;
    if (r.mesa) {
      // A flat topped butte, then a stretch of low ground before the next.
      const w = Math.min(half - x, span(rng, 3, 8));
      raw.push([x, h * 0.12], [x + w * 0.14, h * span(rng, 0.92, 1)], [x + w * 0.5, h], [x + w * 0.86, h * span(rng, 0.9, 1)], [x + w, h * 0.14]);
      const gap = span(rng, 1, 6);
      raw.push([x + w + gap * 0.5, span(rng, 0.2, 0.7)]);
      x += w + gap;
    } else {
      raw.push([x, h]);
      // Slopes of thirty to fifty degrees or so, gentler for soft hills.
      const dx = Math.max(1.2, h * span(rng, 0.9, 1.7)) * (r.soft ? 1.5 : 1);
      // The saddle before the next peak.
      raw.push([x + dx * span(rng, 0.4, 0.6), h * span(rng, 0.3, 0.65)]);
      x += dx;
    }
  }
  raw.push([half, base]);
  // Ends taper down to the sea instead of dropping off a cliff.
  if (raw.length > 2) {
    raw[0][0] = Math.min(raw[0][0], raw[1][0] - Math.max(1, raw[1][1] * 1.1));
    const n = raw.length - 1;
    raw[n][0] = Math.max(raw[n][0], raw[n - 1][0] + Math.max(1, raw[n - 1][1] * 1.1));
  }
  // Break up the long straight slopes: each gets a corner partway, nudged outward (never inward, so the faces drawn below stay inside).
  const pts: Array<[number, number]> = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const [x0, e0] = raw[i - 1];
    const [x1, e1] = raw[i];
    if (!r.mesa && e0 > 0 && e1 > 0) {
      const k = span(rng, 0.35, 0.65);
      const lift = Math.abs(e1 - e0) * span(rng, 0.04, r.soft ? 0.22 : 0.14);
      pts.push([x0 + (x1 - x0) * k, e0 + (e1 - e0) * k + lift]);
    }
    pts.push(raw[i]);
  }
  const foot = r.foot ?? mul(r.color, 0.8);
  const tint = (c: Rgb, f: Rgb, e: number) => mix(f, c, Math.min(1, Math.max(0, e) / r.high));
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, e0] = pts[i];
    const [x1, e1] = pts[i + 1];
    // Slopes rising to the right face left, and the other way round.
    const k = p.side(e1 > e0 ? -1 : e1 < e0 ? 1 : 0);
    const c = mul(r.color, k);
    const f = mul(foot, k);
    // Darker low down, toward the foot color.
    p.tri(x0, base, x1, base, x1, e1, f, f, tint(c, f, e1));
    p.tri(x0, base, x1, e1, x0, e0, f, tint(c, f, e1), tint(c, f, e0));
  }
  // Each peak's two faces meet in a slanting ridge down its front, so it reads as a solid pyramid.
  if (!r.mesa && !r.soft) {
    for (let i = 1; i + 1 < raw.length; i++) {
      const [px, pe] = raw[i];
      const [lx, le] = raw[i - 1];
      const [rx, re] = raw[i + 1];
      if (pe < le || pe < re) continue;
      const qx = px + (rx - lx) * span(rng, -0.12, 0.18);
      const qe = Math.max(base, Math.min(le, re) * span(rng, 0.2, 0.6));
      const lit = mul(r.color, p.side(-1) * 1.04);
      const dim = mul(r.color, p.side(1) * 0.94);
      const fl = mul(foot, p.side(-1));
      const fd = mul(foot, p.side(1));
      p.tri(lx, le, px, pe, qx, qe, tint(lit, fl, le), tint(lit, fl, pe), tint(lit, fl, qe));
      p.tri(px, pe, rx, re, qx, qe, tint(dim, fd, pe), tint(dim, fd, re), tint(dim, fd, qe));
    }
  }
  const line = r.snowline ?? 1;
  if (line < 1 && r.snow) {
    const snowAt = r.high * line;
    for (let i = 1; i + 1 < raw.length; i++) {
      const [x, e] = raw[i];
      const [xl, el] = raw[i - 1];
      const [xr, er] = raw[i + 1];
      if (e <= snowAt || e < el || e < er) continue;
      // A cap down each side to the snow line, with a notch in the middle.
      const kl = Math.min(0.75, (e - snowAt) / Math.max(0.01, e - el));
      const kr = Math.min(0.75, (e - snowAt) / Math.max(0.01, e - er));
      const lx = x + (xl - x) * kl;
      const le = e + (el - e) * kl;
      const rx = x + (xr - x) * kr;
      const re = e + (er - e) * kr;
      const nx = x + (rx + lx - 2 * x) * 0.25;
      const ne = Math.max(le, re) - (e - Math.max(le, re)) * 0.15;
      p.tri(x, e, lx, le, nx, ne, mul(r.snow, p.side(-1)));
      p.tri(x, e, nx, ne, rx, re, mul(r.snow, p.side(1)));
    }
  }
  if (r.forest) {
    // Tree tops along the skyline of the hills.
    const kind = r.forestKind ?? "round";
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, e0] = pts[i];
      const [x1, e1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, e1 - e0);
      if (Math.abs(e1 - e0) > Math.abs(x1 - x0) * 1.2) continue;
      for (let d = span(rng, 0, 0.4); d < len; d += span(rng, 0.35, 0.6)) {
        const t = d / len;
        const tx = x0 + (x1 - x0) * t;
        const te = e0 + (e1 - e0) * t;
        if (te < 0.4) continue;
        const c = mul(r.forest[Math.floor(rng() * r.forest.length)], p.side(e1 > e0 ? -1 : 1) * span(rng, 0.9, 1.05));
        const s = span(rng, 0.3, 0.5);
        if (kind === "pine") p.tri(tx - s * 0.45, te - s * 0.4, tx + s * 0.45, te - s * 0.4, tx, te + s * 0.9, c);
        else p.disc(tx, te, s * 0.75, s * 0.6, mul(c, 1.08), mul(c, 0.9), 6, te - s * 0.5);
      }
    }
  }
}

export type TreeKind = "round" | "palm" | "pine" | "autumn" | "dead" | "none";

/** A little tree standing at (x, e), `s` degrees tall. */
export function tree(p: Painter, rng: Rng, kind: TreeKind, x: number, e: number, s: number, leaf: Rgb, trunk: Rgb, snow: Rgb | null, autumn: Rgb[]): void {
  if (kind === "none") return;
  if (kind === "palm") {
    const lean = span(rng, -0.25, 0.25) * s;
    const tx = x + lean;
    const te = e + s;
    p.tri(x - 0.03 * s, e, x + 0.03 * s, e, tx + 0.02 * s, te, trunk);
    p.tri(x - 0.03 * s, e, tx + 0.02 * s, te, tx - 0.02 * s, te, trunk);
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * (0.08 + (k / 4) * 0.84);
      const fx = tx + Math.cos(a) * 0.55 * s;
      const fe = te + Math.sin(a) * 0.22 * s - 0.12 * s;
      p.tri(tx, te + 0.05 * s, fx, fe, tx + Math.cos(a) * 0.2 * s, te + 0.12 * s * Math.sin(a), mul(leaf, 0.9 + 0.2 * (k % 2)));
    }
    return;
  }
  if (kind === "pine") {
    const w = s * 0.36;
    p.tri(x - w, e, x + w, e, x, e + s * 0.75, mul(leaf, p.side(-1)));
    p.tri(x - w * 0.7, e + s * 0.38, x + w * 0.7, e + s * 0.38, x, e + s, mul(leaf, p.side(1)));
    if (snow) p.tri(x - w * 0.32, e + s * 0.72, x + w * 0.32, e + s * 0.72, x, e + s, snow);
    return;
  }
  if (kind === "dead") {
    p.tri(x - 0.03 * s, e, x + 0.03 * s, e, x, e + s, trunk);
    p.tri(x, e + s * 0.5, x + 0.02 * s, e + s * 0.56, x + 0.28 * s, e + s * 0.85, trunk);
    p.tri(x, e + s * 0.38, x - 0.02 * s, e + s * 0.44, x - 0.24 * s, e + s * 0.7, trunk);
    return;
  }
  // Round crowns (autumn ones in fall colors).
  const c = kind === "autumn" ? autumn[Math.floor(rng() * autumn.length)] : mul(leaf, span(rng, 0.9, 1.08));
  const r = s * 0.42;
  p.disc(x, e + r * 0.95, r, r, mul(c, 1.1), mul(c, 0.82), 7, e);
  if (snow) p.disc(x, e + r * 1.45, r * 0.6, r * 0.32, snow, mul(snow, 0.92), 6, e + r * 1.2);
}

export interface IslandSpec {
  az: number;
  dist: number;
  haze: number;
  width: number;
  height: number;
  /** hill: a soft dome; peak: a sharp volcanic cone; cliff: steep sides and a flat top; low: a sandy atoll. */
  form: "hill" | "peak" | "cliff" | "low";
  ground: Rgb;
  /** The beach along the waterline, or null for rock. */
  sand: Rgb | null;
  trees: TreeKind;
  treeCount: number;
  leaf: Rgb;
  trunk: Rgb;
  /** Snow along the top (Christmas, snowy maps). */
  snow: Rgb | null;
  autumn: Rgb[];
}

/** The island's top edge, x from -1 to 1 across it, as a share of its height. */
function islandTop(form: IslandSpec["form"], u: number, bumps: number[]): number {
  const a = Math.abs(u);
  if (a >= 1) return 0;
  const n = bumps.reduce((s, b, i) => s + b * Math.sin((u + 1) * Math.PI * (i + 2)), 0);
  if (form === "peak") return Math.max(0, (1 - a) ** 1.25 * (1 + n * 0.25));
  if (form === "cliff") return Math.min(1, (1 - a) * 3.2) * (0.8 + n * 0.2);
  if (form === "low") return Math.sqrt(1 - a * a) * (0.8 + n * 0.2);
  return Math.sqrt(1 - a * a) ** 1.3 * (0.86 + n * 0.14);
}

/** An island out at sea: its beach, its body with a lit side, trees along its top. Returns its top, to stand things on. */
export function island(p: Painter, rng: Rng, s: IslandSpec): (x: number) => number {
  p.shape(s.az, s.dist, s.haze);
  const bumps = [span(rng, -0.5, 0.5), span(rng, -0.4, 0.4), span(rng, -0.3, 0.3)];
  const half = s.width / 2;
  const top = (x: number) => islandTop(s.form, x / half, bumps) * s.height;
  const n = Math.max(6, Math.round(s.width / 0.7));
  const sandTop = s.sand ? Math.min(0.32, s.height * 0.2) : 0;
  const lit = mul(s.ground, p.side(-1));
  const dark = mul(s.ground, p.side(1));
  for (let i = 0; i < n; i++) {
    const x0 = -half + (i / n) * s.width;
    const x1 = -half + ((i + 1) / n) * s.width;
    const e0 = top(x0) + sandTop;
    const e1 = top(x1) + sandTop;
    // Lighter on the sunward half, as if lit from that side.
    const c0 = mix(lit, dark, i / n);
    const c1 = mix(lit, dark, (i + 1) / n);
    const base = sandTop * 0.6;
    p.tri(x0, base, x1, base, x1, e1, c0, c1, mul(c1, 1.07));
    p.tri(x0, base, x1, e1, x0, e0, c0, mul(c1, 1.07), mul(c0, 1.07));
    if (s.snow && e0 > s.height * 0.4 + sandTop && e1 > s.height * 0.4 + sandTop) {
      const d = s.height * 0.12;
      p.tri(x0, e0 - d, x1, e1 - d, x1, e1 + 0.02, s.snow);
      p.tri(x0, e0 - d, x1, e1 + 0.02, x0, e0 + 0.02, s.snow);
    }
  }
  if (s.sand) {
    // The beach, a little wider than the island, from just under the waterline.
    const w = half * 1.04;
    p.poly(
      [
        [-w, -0.3],
        [w, -0.3],
        [w * 0.96, sandTop],
        [-w * 0.96, sandTop],
      ],
      s.sand,
    );
  }
  const stand = (x: number) => top(x) + sandTop;
  for (let i = 0; i < s.treeCount; i++) {
    const x = span(rng, -half * 0.8, half * 0.8);
    tree(p, rng, s.trees, x, stand(x) - 0.06, span(rng, 0.45, 0.8) * Math.min(1.4, 0.6 + s.height * 0.12), s.leaf, s.trunk, s.snow, s.autumn);
  }
  return stand;
}

/** A cottage with a roof and a lit window or two at night. */
export function house(p: Painter, rng: Rng, x: number, e: number, s: number, wall: Rgb, roof: Rgb, light: Rgb, snow: Rgb | null): void {
  const w = s * span(rng, 0.8, 1.2);
  p.rect(x - w / 2, e, x + w / 2, e + s * 0.6, wall);
  const rc = snow ?? roof;
  p.tri(x - w * 0.62, e + s * 0.58, x + w * 0.62, e + s * 0.58, x, e + s * 1.05, rc);
  p.glow = GLOW.twinkle;
  p.phase = rng();
  p.rect(x - w * 0.22, e + s * 0.18, x - w * 0.05, e + s * 0.4, light);
  if (rng() < 0.6) p.rect(x + w * 0.08, e + s * 0.18, x + w * 0.25, e + s * 0.4, light);
  p.glow = GLOW.none;
}

/** A lighthouse: white with a red band, its lamp turning (a beacon) at night. */
export function lighthouse(p: Painter, rng: Rng, x: number, e: number, s: number, light: Rgb): void {
  const white = hex("#f4f1ea");
  const red = hex("#d8483f");
  p.poly(
    [
      [x - s * 0.13, e],
      [x + s * 0.13, e],
      [x + s * 0.08, e + s],
      [x - s * 0.08, e + s],
    ],
    mul(white, p.side(0.4)),
  );
  p.rect(x - s * 0.115, e + s * 0.35, x + s * 0.115, e + s * 0.52, red);
  p.rect(x - s * 0.1, e + s, x + s * 0.1, e + s * 1.12, hex("#3b3f4a"));
  p.tri(x - s * 0.12, e + s * 1.12, x + s * 0.12, e + s * 1.12, x, e + s * 1.28, red);
  p.glow = GLOW.beacon;
  p.phase = rng();
  p.rect(x - s * 0.09, e + s * 1.0, x + s * 0.09, e + s * 1.12, light);
  p.glow = GLOW.light;
  p.rect(x - s * 0.04, e + s * 1.02, x + s * 0.04, e + s * 1.1, light);
  p.glow = GLOW.none;
}

/** A wind turbine, its three blades turning. */
export function turbine(p: Painter, rng: Rng, x: number, e: number, s: number, c: Rgb): void {
  p.tri(x - s * 0.025, e, x + s * 0.025, e, x, e + s, mul(c, p.side(0.3)));
  const hub = e + s;
  p.spinning(x, hub, span(rng, 0.12, 0.25) * (rng() < 0.5 ? -1 : 1));
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + rng();
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const L = s * 0.55;
    const W = s * 0.035;
    p.tri(x - sa * W, hub + ca * W, x + sa * W, hub - ca * W, x + ca * L, hub + sa * L, c);
  }
  p.plain();
}

/** An old windmill with four sails turning. */
export function windmill(p: Painter, rng: Rng, x: number, e: number, s: number, wall: Rgb, sail: Rgb): void {
  p.poly(
    [
      [x - s * 0.22, e],
      [x + s * 0.22, e],
      [x + s * 0.13, e + s * 0.75],
      [x - s * 0.13, e + s * 0.75],
    ],
    wall,
  );
  p.tri(x - s * 0.17, e + s * 0.74, x + s * 0.17, e + s * 0.74, x, e + s * 0.98, mul(wall, 0.7));
  const hub = e + s * 0.8;
  p.spinning(x, hub, -span(rng, 0.06, 0.1));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const L = s * 0.62;
    const W = s * 0.09;
    p.poly(
      [
        [x + ca * L * 0.15, hub + sa * L * 0.15],
        [x + ca * L - sa * W, hub + sa * L + ca * W],
        [x + ca * L, hub + sa * L],
      ],
      sail,
    );
    p.tri(x, hub, x + ca * L, hub + sa * L, x + ca * L * 0.15 - sa * W * 0.2, hub + sa * L * 0.15 + ca * W * 0.2, mul(wall, 0.55));
  }
  p.plain();
}

/** Puffs of smoke rising from (x, e): from a chimney, a ship's funnel or a volcano. */
export function smoke(p: Painter, rng: Rng, x: number, e: number, size: number, height: number, puffs: number, c: Rgb): void {
  const rate = span(rng, 0.05, 0.08) / Math.max(1, height / 3);
  for (let i = 0; i < puffs; i++) {
    p.rising(x, e, height, rate, i / puffs);
    p.disc(x, e, size, size * 0.8, mul(c, 1.05), mul(c, 0.86), 7);
  }
  p.plain();
}

export type BoatKind = "sail" | "fishing" | "cargo" | "cat" | "ferry" | "icebreaker";

/** A boat on the horizon, drifting along it and bobbing. */
export function boat(p: Painter, rng: Rng, kind: BoatKind, az: number, dist: number, haze: number, s: number, light: Rgb, christmas: boolean): void {
  p.shape(az, dist, haze, dist - 1, span(rng, 0.05, 0.18) * (rng() < 0.5 ? -1 : 1));
  p.bob = 0.03 * s;
  p.phase = rng();
  const hull = kind === "icebreaker" ? hex("#c9473d") : kind === "cargo" ? [hex("#2f4e7a"), hex("#7a2f38"), hex("#2f6a55")][Math.floor(rng() * 3)] : rng() < 0.5 ? hex("#f2efe6") : hex("#3b5b8c");
  const L = s * (kind === "cargo" ? 3.2 : kind === "ferry" ? 2.4 : kind === "sail" || kind === "cat" ? 1.1 : 1.4);
  p.poly(
    [
      [-L / 2, -0.06],
      [L / 2 + s * 0.1, -0.06],
      [L / 2 + s * 0.22, s * 0.22],
      [-L / 2 - s * 0.05, s * 0.2],
    ],
    mul(hull, p.side(0.3)),
  );
  p.rect(-L / 2, s * 0.18, L / 2 + s * 0.12, s * 0.24, mul(hull, 0.72));
  if (kind === "sail" || kind === "cat") {
    const mast = s * span(rng, 1.3, 1.8);
    p.rect(-s * 0.02, s * 0.2, s * 0.02, s * 0.2 + mast, hex("#5a4a3c"));
    const sail = rng() < 0.8 ? hex("#fbfaf4") : [hex("#ff8a5c"), hex("#ffd166"), hex("#7cc4f2")][Math.floor(rng() * 3)];
    p.tri(s * 0.04, s * 0.32, s * 0.04, s * 0.2 + mast, L * 0.46, s * 0.32, mul(sail, p.side(1)));
    p.tri(-s * 0.04, s * 0.38, -s * 0.04, s * 0.2 + mast * 0.85, -L * 0.42, s * 0.38, mul(sail, p.side(-1) * 0.94));
    p.glow = GLOW.twinkle;
    p.rect(-s * 0.03, s * 0.18 + mast, s * 0.03, s * 0.25 + mast, light);
  } else if (kind === "cargo") {
    const cols = [hex("#e0663c"), hex("#3c8fe0"), hex("#e6c34a"), hex("#58b368"), hex("#d0d4da")];
    for (let x = -L * 0.42; x < L * 0.18; x += s * 0.28) {
      const stack = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < stack; k++) p.rect(x, s * (0.24 + k * 0.18), x + s * 0.26, s * (0.4 + k * 0.18), cols[Math.floor(rng() * cols.length)]);
    }
    p.rect(L * 0.24, s * 0.24, L * 0.42, s * 0.8, hex("#eeeeea"));
    p.rect(L * 0.3, s * 0.8, L * 0.37, s * 1.05, hull);
    p.glow = GLOW.light;
    p.rect(L * 0.26, s * 0.55, L * 0.4, s * 0.62, light);
    p.plain();
    p.bob = 0.03 * s;
    smoke(p, rng, L * 0.335, s * 1.1, s * 0.12, s * 1.4, 3, hex("#c8c8c8"));
  } else if (kind === "ferry") {
    p.rect(-L * 0.4, s * 0.24, L * 0.36, s * 0.55, hex("#f4f2ec"));
    p.rect(-L * 0.25, s * 0.55, L * 0.22, s * 0.78, hex("#e9e6df"));
    p.rect(-L * 0.05, s * 0.78, L * 0.08, s * 1.05, hex("#d8483f"));
    p.glow = GLOW.twinkle;
    for (let x = -L * 0.36; x < L * 0.32; x += s * 0.16) p.rect(x, s * 0.34, x + s * 0.08, s * 0.44, light);
  } else {
    // Fishing boat and icebreaker: a cabin and a mast.
    p.rect(-L * 0.05, s * 0.24, L * 0.3, s * 0.62, hex("#f2efe6"));
    p.rect(-L * 0.3, s * 0.24, -L * 0.27, s * 1.2, hex("#5a4a3c"));
    p.tri(-L * 0.28, s * 1.15, -L * 0.28, s * 0.5, L * 0.0, s * 0.6, hex("#9aa0a8"));
    p.glow = GLOW.light;
    p.rect(L * 0.02, s * 0.4, L * 0.22, s * 0.5, light);
  }
  if (christmas) {
    // Strings of colored bulbs along the deck at night.
    p.glow = GLOW.twinkle;
    const bulbs = [hex("#ff4d4d"), hex("#4dff88"), hex("#ffd84d"), hex("#4da6ff")];
    for (let x = -L * 0.45, k = 0; x < L * 0.45; x += s * 0.14, k++) {
      p.phase = rng();
      p.rect(x, s * 0.26, x + s * 0.05, s * 0.31, bulbs[k % 4]);
    }
  }
  p.plain();
}

/** A loose V of birds (or bats) crossing the sky, wings beating. */
export function flock(p: Painter, rng: Rng, az: number, dist: number, e: number, n: number, s: number, c: Rgb, bats: boolean): void {
  p.shape(az, dist, 0.08, dist - 2, span(rng, 0.25, 0.6) * (rng() < 0.5 ? -1 : 1));
  for (let i = 0; i < n; i++) {
    const row = Math.ceil(i / 2);
    const side = i % 2 ? 1 : -1;
    const x = side * row * s * 1.6 + span(rng, -0.3, 0.3) * s;
    const y = e - row * s * 0.7 + span(rng, -0.3, 0.3) * s;
    p.phase = rng();
    const flap = -(bats ? 0.5 : 0.35) * s;
    const w = s * (bats ? 0.8 : 1);
    // Body still, wing tips beating.
    p.v(x, y, c, 0);
    p.v(x - w, y + s * 0.25, c, flap);
    p.v(x - w * 0.3, y + s * 0.12, c, flap * 0.3);
    p.v(x, y, c, 0);
    p.v(x + w * 0.3, y + s * 0.12, c, flap * 0.3);
    p.v(x + w, y + s * 0.25, c, flap);
  }
  p.plain();
}

/** A bank of cloud low on the horizon, flat underneath, drifting. */
export function cloudBank(p: Painter, rng: Rng, az: number, width: number, e: number, size: number, top: Rgb, under: Rgb, haze: number, drift: number): void {
  p.shape(az, 0, haze, 2e7, drift);
  const n = Math.max(3, Math.round(width / (size * 1.1)));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5;
    const r = size * span(rng, 0.6, 1.15) * (1 - Math.abs(u) * 0.9);
    p.disc(u * width, e + r * 0.35, r * 1.25, r, top, under, 9, e);
  }
}

/** A distant town or city: blocks of buildings, their windows lit at night, a tower's red light blinking. */
export function skyline(p: Painter, rng: Rng, x0: number, x1: number, e: number, tall: number, colors: Rgb[], light: Rgb, snow: Rgb | null): void {
  let x = x0;
  while (x < x1) {
    const w = span(rng, 0.35, 0.9);
    const u = (x - x0) / Math.max(0.01, x1 - x0);
    const h = tall * span(rng, 0.25, 1) * (0.5 + 0.5 * Math.sin(u * Math.PI));
    const c = colors[Math.floor(rng() * colors.length)];
    p.rect(x, e, x + w, e + h, mul(c, p.side(0.3)), mul(c, p.side(0.3) * 1.08));
    if (snow) p.rect(x, e + h - 0.03, x + w, e + h + 0.04, snow);
    p.glow = GLOW.twinkle;
    for (let wy = e + 0.18; wy < e + h - 0.15; wy += 0.22)
      for (let wx = x + 0.08; wx < x + w - 0.1; wx += 0.18) {
        if (rng() < 0.45) continue;
        p.phase = rng();
        p.rect(wx, wy, wx + 0.08, wy + 0.1, light);
      }
    p.glow = GLOW.none;
    if (h > tall * 0.85 && rng() < 0.6) {
      p.rect(x + w / 2 - 0.02, e + h, x + w / 2 + 0.02, e + h + 0.6, hex("#8a8f99"));
      p.glow = GLOW.beacon;
      p.phase = rng();
      p.rect(x + w / 2 - 0.05, e + h + 0.56, x + w / 2 + 0.05, e + h + 0.66, hex("#ff3b30"));
      p.glow = GLOW.none;
    }
    x += w + span(rng, 0, 0.12);
  }
}

/** A harbor crane: a mast and a long jib. */
export function crane(p: Painter, x: number, e: number, s: number, c: Rgb, flip: number): void {
  p.rect(x - s * 0.04, e, x + s * 0.04, e + s, c);
  p.rect(x - s * 0.15 * flip, e + s * 0.92, x + s * 0.8 * flip, e + s * 0.98, c);
  p.tri(x, e + s, x + s * 0.6 * flip, e + s * 0.97, x, e + s * 1.2, c);
  p.rect(x + s * 0.55 * flip - s * 0.01, e + s * 0.5, x + s * 0.55 * flip + s * 0.01, e + s * 0.93, mul(c, 0.7));
}

/** An iceberg drifting very slowly: angular, white with a blue shaded side. */
export function iceberg(p: Painter, rng: Rng, az: number, dist: number, haze: number, w: number, h: number): void {
  p.shape(az, dist, haze, dist, span(rng, 0.01, 0.03) * (rng() < 0.5 ? -1 : 1));
  const ice = hex("#f4fbff");
  const blue = hex("#a9d4ef");
  const pts: Array<[number, number]> = [[-w / 2, -0.2]];
  const k = 3 + Math.floor(rng() * 3);
  for (let i = 0; i <= k; i++) {
    const u = i / k;
    const env = Math.sin(u * Math.PI) ** 0.5;
    pts.push([-w / 2 + u * w * 0.92 + w * 0.04, h * env * span(rng, 0.6, 1) + 0.1]);
  }
  pts.push([w / 2, -0.2]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, e0] = pts[i];
    const [x1, e1] = pts[i + 1];
    const c = e1 > e0 ? mul(ice, p.side(-1)) : mix(ice, blue, 0.65 - 0.2 * p.side(1));
    p.tri(x0, -0.2, x1, -0.2, x1, e1, c);
    p.tri(x0, -0.2, x1, e1, x0, e0, c);
  }
}

/* ---------------------------------------------------------------- themes */

export interface BackdropInput {
  world: WorldDef;
  /** The palette after the time of day, the weather and the holiday have had their say. */
  palette: WorldPalette;
  time: Daytime;
  holiday: HolidayTheme;
  rain: number;
  level: Graphics;
  /** The island's half sizes, so near islands stand clear of it. */
  halfX: number;
  halfZ: number;
}

/** Everything a theme needs to hand: colors, counts and where things go. */
export interface Kit {
  rng: Rng;
  P: WorldPalette;
  /** Share of the full count of small things (boats, birds, trees) to make. */
  busy: number;
  level: Graphics;
  night: boolean;
  dusk: boolean;
  christmas: boolean;
  halloween: boolean;
  rain: number;
  /** Meters out for near, middle and far things. */
  near: number;
  mid: number;
  far: number;
  /** Snow for tops and roofs, or null. */
  snow: Rgb | null;
  /** Window light. */
  light: Rgb;
  autumn: Rgb[];
  /** How many of n to make. */
  n(full: number): number;
  /** A bearing in degrees, from `around` give or take `spread`. */
  bearing(around: number, spread: number): number;
}

type Theme = (p: Painter, k: Kit) => void;

/** The sky's colors, as the far ranges should fade toward them. */
function far(c: Rgb, P: WorldPalette, k: number): Rgb {
  return mix(c, hex(P.skyHorizon), k * 0.5);
}

/** Islands dotted round the horizon, avoiding the bearings in `skip`. */
function islands(p: Painter, k: Kit, count: number, form: IslandSpec["form"] | IslandSpec["form"][], trees: TreeKind, opts: Partial<IslandSpec> = {}): Array<{ az: number; dist: number; stand: (x: number) => number; width: number; height: number }> {
  const out = [];
  const forms = Array.isArray(form) ? form : [form];
  for (let i = 0; i < count; i++) {
    const az = (i / count) * 360 + span(k.rng, -12, 12);
    const near = k.rng() < 0.5;
    const dist = near ? k.near * span(k.rng, 1, 1.4) : k.mid * span(k.rng, 0.8, 1.2);
    const f = forms[i % forms.length];
    const width = span(k.rng, 8, 20) * (near ? 1 : 0.75);
    const height = (f === "low" ? span(k.rng, 0.8, 1.3) : f === "peak" ? span(k.rng, 3.6, 6) : span(k.rng, 2, 3.8)) * (near ? 1 : 0.8);
    const spec: IslandSpec = {
      az,
      dist,
      haze: near ? 0.06 : 0.2,
      width,
      height,
      form: f,
      ground: hex(k.P.grassHigh),
      sand: hex(k.P.sand),
      trees,
      treeCount: k.n(Math.round(width * (f === "low" ? 0.8 : 1.4))),
      leaf: hex(k.P.leaf),
      trunk: hex(k.P.trunk),
      snow: k.snow,
      autumn: k.autumn,
      ...opts,
    };
    const stand = island(p, k.rng, spec);
    out.push({ az, dist, stand, width, height });
  }
  return out;
}

function boats(p: Painter, k: Kit, count: number, kinds: BoatKind[]): void {
  const n = k.n(Math.round(count * (k.rain > 0 ? 0.6 : 1)));
  for (let i = 0; i < n; i++) {
    const near = k.rng() < 0.6;
    boat(p, k.rng, kinds[Math.floor(k.rng() * kinds.length)], k.rng() * 360, near ? k.near * span(k.rng, 0.75, 0.95) : k.mid * 0.7, near ? 0.05 : 0.18, near ? span(k.rng, 0.7, 1) : 0.55, k.light, k.christmas);
  }
}

function birds(p: Painter, k: Kit, count: number, c: string): void {
  if (k.night && !k.halloween) return;
  const bats = k.halloween && (k.night || k.dusk);
  const n = k.n(count);
  for (let i = 0; i < n; i++) flock(p, k.rng, k.rng() * 360, k.near * 0.6, span(k.rng, 3, 9), 3 + Math.floor(k.rng() * 5), span(k.rng, 0.32, 0.45), bats ? hex("#2a2333") : hex(c), bats);
}

function clouds(p: Painter, k: Kit, count: number, stormy = false): void {
  if (k.level === "low") return;
  const top = stormy ? hex("#7d869c") : k.night ? hex("#5a6690") : mix(hex("#ffffff"), hex(k.P.skyHorizon), 0.25);
  const under = stormy ? hex("#5a6176") : mix(top, hex(k.P.skyTop), 0.35);
  for (let i = 0; i < count; i++) {
    cloudBank(p, k.rng, (i / count) * 360 + span(k.rng, -15, 15), span(k.rng, 18, 40), span(k.rng, 3, 7), span(k.rng, 1.6, 3), top, under, stormy ? 0.25 : 0.4, span(k.rng, 0.04, 0.1) * (k.rng() < 0.5 ? -1 : 1));
  }
}

/** Ranges round the whole horizon, with gaps of open sea between. */
function ranges(p: Painter, k: Kit, count: number, spec: Omit<RangeSpec, "az" | "width" | "dist" | "haze">, dist: number, haze: number, offset = 0): void {
  for (let i = 0; i < count; i++) {
    range(p, k.rng, { ...spec, az: offset + (i / count) * 360 + span(k.rng, -8, 8), width: (360 / count) * span(k.rng, 0.45, 0.8), dist, haze });
  }
}

/** A volcanic cone with a crater: green and cloud capped, or glowing and smoking. */
function volcano(p: Painter, k: Kit, az: number, dist: number, haze: number, w: number, h: number, rock: Rgb, foot: Rgb, hot: boolean): void {
  p.shape(az, dist, haze);
  const lip = w * 0.07;
  // Concave slopes: steep near the top, spreading out at the foot.
  const side = (u: number) => h * (1 - u) ** 1.7;
  const steps = 6;
  for (const dir of [-1, 1]) {
    const c = mul(rock, p.side(dir));
    const f = mul(foot, p.side(dir));
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps;
      const u1 = (i + 1) / steps;
      const x0 = dir * (lip + (w / 2 - lip) * u0);
      const x1 = dir * (lip + (w / 2 - lip) * u1);
      const e0 = side(u0);
      const e1 = side(u1);
      p.tri(x0, -0.6, x1, -0.6, x1, e1, f, f, mix(f, c, e1 / h));
      p.tri(x0, -0.6, x1, e1, x0, e0, f, mix(f, c, e1 / h), mix(f, c, e0 / h));
    }
  }
  p.rect(-lip, -0.6, lip, h * 0.97, mix(foot, rock, 0.9));
  if (hot) {
    p.glow = GLOW.always;
    p.phase = k.rng();
    p.poly(
      [
        [-lip, h * 0.97],
        [lip, h * 0.97],
        [lip * 0.6, h * 0.9],
        [-lip * 0.6, h * 0.9],
      ],
      hex("#ffb03a"),
    );
    // Lava running down its sides.
    p.tri(-lip * 0.5, h * 0.92, lip * 0.1, h * 0.92, -w * 0.18, h * 0.3, hex("#ff5a1f"));
    p.tri(lip * 0.2, h * 0.92, lip * 0.6, h * 0.92, w * 0.14, h * 0.45, hex("#ff6a24"));
    p.glow = GLOW.none;
    smoke(p, k.rng, 0, h, w * 0.08, h * 1.3, k.level === "low" ? 3 : 5, hex("#4a3d40"));
  } else if (k.level !== "low") {
    // A cap of cloud on the summit.
    const c = mix(hex("#ffffff"), hex(k.P.skyHorizon), 0.15);
    for (let i = 0; i < 3; i++) p.disc((i - 1) * w * 0.09, h * 1.04 + k.rng() * 0.3, w * 0.1, h * 0.09, c, mul(c, 0.9), 8);
  }
}

/** Rolling foothills between the far mountains and the sea, wooded along their tops. */
function hills(p: Painter, k: Kit, count: number, color: Rgb, forest: Rgb[] | undefined, kind: "round" | "pine" = "round", offset = 20, tall = 1): void {
  ranges(p, k, count, { low: 1.4 * tall, high: 2.8 * tall, color, foot: mul(color, 0.78), soft: true, forest: forest?.length ? forest : undefined, forestKind: kind, snowline: k.snow ? 0.55 : 1, snow: k.snow ?? undefined }, k.far, 0.2, offset);
}

const THEMES: Record<WorldId, Theme> = {
  // Green islands with round trees, a lighthouse and a windmill; sailboats and gulls; blue mountains and green hills far off.
  home(p, k) {
    clouds(p, k, 6);
    ranges(p, k, 4, { low: 3.5, high: 7, color: far(hex("#6f93b0"), k.P, 0.3), foot: far(hex("#5a8a8a"), k.P, 0.3), snowline: k.snow ? 0.55 : 0.85, snow: k.snow ?? hex("#eef4fa") }, 0, 0.45);
    hills(p, k, 5, hex("#6aa35a"), [hex(k.P.leaf), hex("#3f8f55"), hex("#5aa860")]);
    const isl = islands(p, k, 7, ["hill", "hill", "peak"], "round");
    const a = isl[0];
    lighthouse(p, k.rng, a.width * 0.28, a.stand(a.width * 0.28) - 0.05, 1.1, k.light);
    const b = isl[2];
    windmill(p, k.rng, -b.width * 0.15, b.stand(-b.width * 0.15) - 0.05, 1.2, hex("#f1e4c8"), hex("#fbfaf4"));
    for (const c of [isl[1], isl[3]]) for (let i = 0; i < 3; i++) house(p, k.rng, -c.width * 0.3 + i * 0.7, c.stand(-c.width * 0.3 + i * 0.7) - 0.08, 0.5, hex("#f5ead8"), hex("#c8553d"), k.light, k.snow);
    boats(p, k, 8, ["sail", "sail", "fishing", "ferry"]);
    birds(p, k, 4, "#f4f6fa");
  },
  // Low atolls with palms all round, a big green volcano far off, catamarans.
  reef(p, k) {
    clouds(p, k, 7);
    volcano(p, k, k.bearing(140, 20), 0, 0.3, 34, 11, far(hex("#4f8f6a"), k.P, 0.3), far(hex("#3d7f5a"), k.P, 0.3), false);
    hills(p, k, 4, hex("#5aa06a"), [hex("#3f8f55"), hex("#4ea05e")], "round", 200, 0.8);
    islands(p, k, 10, ["low", "low", "hill"], "palm", { haze: 0.05 });
    boats(p, k, 9, ["cat", "sail", "sail", "fishing"]);
    birds(p, k, 4, "#f4f6fa");
  },
  // Golden hills, sea stacks and bluffs with wind turbines turning.
  bluffs(p, k) {
    clouds(p, k, 6);
    ranges(p, k, 4, { low: 3, high: 5.5, color: far(hex("#9a9a7a"), k.P, 0.3), foot: far(hex("#8a8a60"), k.P, 0.3), snowline: k.snow ? 0.6 : 1, snow: k.snow ?? undefined }, 0, 0.45);
    hills(p, k, 5, hex("#c9a95a"), [hex("#8fa64a"), hex("#a3b25a")]);
    const isl = islands(p, k, 7, ["cliff", "cliff", "hill"], "round", { ground: hex(k.P.grassLow), sand: null });
    for (const c of isl.slice(0, 4)) {
      const m = 2 + Math.floor(k.rng() * 3);
      for (let i = 0; i < m; i++) {
        const x = (i - (m - 1) / 2) * c.width * 0.2;
        turbine(p, k.rng, x, c.stand(x) - 0.05, 1.3, hex("#f2f2ee"));
      }
    }
    lighthouse(p, k.rng, isl[5].width * 0.2, isl[5].stand(isl[5].width * 0.2) - 0.05, 1.1, k.light);
    boats(p, k, 7, ["sail", "fishing", "fishing"]);
    birds(p, k, 4, "#f4f6fa");
  },
  // Snowy mountains, icebergs drifting, an icebreaker.
  frost(p, k) {
    clouds(p, k, 5);
    const snow = hex("#f6fbff");
    ranges(p, k, 4, { low: 5, high: 9, color: far(hex("#7f9cc0"), k.P, 0.2), foot: far(hex("#5f7fa4"), k.P, 0.2), snowline: 0.45, snow }, 0, 0.4);
    ranges(p, k, 5, { low: 2.5, high: 4.5, color: hex("#8fb0cf"), foot: hex("#6f90b0"), snowline: 0.3, snow }, k.far, 0.25, 30);
    const bergs = k.n(12);
    for (let i = 0; i < bergs; i++) iceberg(p, k.rng, k.rng() * 360, k.rng() < 0.5 ? k.near : k.mid, k.rng() < 0.5 ? 0.06 : 0.2, span(k.rng, 2.5, 7), span(k.rng, 0.9, 2.6));
    boats(p, k, 3, ["icebreaker", "fishing"]);
    birds(p, k, 2, "#e8eef6");
  },
  // Tall jungle volcanoes and palm islets on a wide open sea, lots of sails.
  lagoon(p, k) {
    clouds(p, k, 8);
    ranges(p, k, 3, { low: 5, high: 9, color: far(hex("#3f8a5c"), k.P, 0.3), foot: far(hex("#2f7a4c"), k.P, 0.3) }, 0, 0.45);
    volcano(p, k, k.bearing(300, 25), 0, 0.3, 30, 12, far(hex("#4a9064"), k.P, 0.3), far(hex("#357a50"), k.P, 0.3), false);
    hills(p, k, 4, hex("#3f9a5a"), [hex("#2f8a4a"), hex("#4fae5e")], "round", 70);
    const isl = islands(p, k, 9, ["peak", "low", "hill", "low"], "palm", { haze: 0.05 });
    for (const c of isl) if (c.height > 3) cloudCap(p, k, c);
    boats(p, k, 12, ["sail", "sail", "cat", "fishing", "ferry"]);
    birds(p, k, 6, "#f4f6fa");
  },
  // Dark jagged spires under storm clouds; lightning lights them up.
  storm(p, k) {
    clouds(p, k, 9, true);
    ranges(p, k, 5, { low: 5, high: 10, color: far(hex("#4a5266"), k.P, 0.2), foot: hex("#353b4a") }, 0, 0.35);
    ranges(p, k, 4, { low: 2, high: 4, color: hex("#424a5c"), foot: hex("#2e3340") }, k.far, 0.2, 45);
    islands(p, k, 6, ["peak", "peak", "cliff"], "dead", { ground: hex("#4a5163"), sand: null, haze: 0.12 });
    boats(p, k, 2, ["fishing"]);
    birds(p, k, 2, "#2d3240");
  },
  // Red mesas and buttes, rolling dunes, vultures overhead.
  dunes(p, k) {
    clouds(p, k, 4);
    ranges(p, k, 4, { low: 3, high: 5.5, color: far(hex("#b8603e"), k.P, 0.25), foot: far(hex("#a04a30"), k.P, 0.25), mesa: true }, 0, 0.4);
    ranges(p, k, 5, { low: 1, high: 2, color: hex(k.P.sand), foot: mul(hex(k.P.sand), 0.85), soft: true }, k.mid, 0.15, 36);
    ranges(p, k, 3, { low: 1.4, high: 3, color: hex("#b4553a"), foot: hex("#8e3f2a"), mesa: true }, k.near * 1.2, 0.08, 80);
    boats(p, k, 2, ["sail"]);
    birds(p, k, 3, "#3b2a26");
  },
  // Volcanoes glowing at their tops, smoking, over a sea of lava.
  lava(p, k) {
    ranges(p, k, 4, { low: 4, high: 7, color: far(hex("#4a3438"), k.P, 0.2), foot: hex("#2e2224") }, 0, 0.3);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const near = k.rng() < 0.5;
      volcano(p, k, (i / n) * 360 + span(k.rng, -15, 15), near ? k.near * 1.2 : k.mid, near ? 0.06 : 0.15, span(k.rng, 12, 20), span(k.rng, 4.5, 7.5), hex("#4a3638"), hex("#2e2224"), true);
    }
  },
  // Autumn hills of red, orange and gold, far blue mountains, a windmill and chimney smoke; geese heading south.
  timberlands(p, k) {
    clouds(p, k, 7, true);
    ranges(p, k, 4, { low: 4, high: 7, color: far(hex("#5a7096"), k.P, 0.35), foot: far(hex("#4a5a76"), k.P, 0.35), snowline: k.snow ? 0.6 : 1, snow: k.snow ?? undefined }, 0, 0.5);
    hills(p, k, 5, hex("#9a6a3a"), k.autumn, "round", 20, 1.1);
    const isl = islands(p, k, 7, "hill", "autumn", { ground: hex("#9a7a3c"), sand: null, treeCount: k.n(18) });
    windmill(p, k.rng, 0, isl[1].stand(0) - 0.05, 1.3, hex("#a8533a"), hex("#f1e4c8"));
    for (const c of [isl[2], isl[4]])
      for (let i = 0; i < 2; i++) {
        const x = (i - 0.5) * 1.1;
        house(p, k.rng, x, c.stand(x) - 0.08, 0.55, hex("#8b4a33"), hex("#5a3a2a"), k.light, k.snow);
        smoke(p, k.rng, x + 0.15, c.stand(x) + 0.5, 0.14, 1.5, 3, hex("#d8d4cc"));
      }
    boats(p, k, 3, ["fishing", "sail"]);
    birds(p, k, 3, "#3a332c");
  },
  // Big alpine peaks with deep snow, pine ridges, chalets with smoke.
  snowpeak(p, k) {
    clouds(p, k, 5);
    const snow = hex("#f8fbff");
    ranges(p, k, 4, { low: 7, high: 12, color: far(hex("#6e86a6"), k.P, 0.25), foot: far(hex("#4f6684"), k.P, 0.25), snowline: 0.4, snow }, 0, 0.4);
    hills(p, k, 5, hex("#dfe8f0"), [hex("#2f5a46"), hex("#3a6a52")], "pine", 20, 1.2);
    const isl = islands(p, k, 6, ["hill", "peak"], "pine", { ground: hex("#e9f1f8"), sand: null, leaf: hex("#2f5a46"), snow, treeCount: k.n(16) });
    for (const c of isl.slice(0, 3))
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.8;
        house(p, k.rng, x, c.stand(x) - 0.08, 0.5, hex("#8b5a3c"), hex("#4a3a33"), k.light, snow);
        smoke(p, k.rng, x + 0.12, c.stand(x) + 0.45, 0.12, 1.4, 3, hex("#e4e6ea"));
      }
    boats(p, k, 2, ["fishing"]);
    birds(p, k, 2, "#2f3540");
  },
  // A city across the bay, cranes and container ships, a lighthouse, ferries and gulls.
  harbor(p, k) {
    clouds(p, k, 6);
    ranges(p, k, 4, { low: 3, high: 6, color: far(hex("#6d8fa8"), k.P, 0.35), foot: far(hex("#5a7f86"), k.P, 0.35), soft: true, snowline: k.snow ? 0.6 : 1, snow: k.snow ?? undefined }, 0, 0.5);
    hills(p, k, 4, hex("#6a9a5a"), [hex("#3f8f55"), hex("#5aa860")], "round", 100);
    const city = k.bearing(30, 40);
    p.shape(city, k.mid, 0.18);
    const ground = hex(k.P.grassLow);
    p.rect(-24, -0.4, 24, 0.5, mul(ground, 0.9));
    skyline(p, k.rng, -22, 22, 0.45, 4, [hex("#d9d4c8"), hex("#b8c4d0"), hex("#8f9fb3"), hex("#e8dcc4"), hex("#a3b1a8")], k.light, k.snow);
    for (let i = 0; i < 4; i++) crane(p, -18 + i * 4.5 + k.rng(), 0.4, 2.2, hex(i % 2 ? "#d8483f" : "#e6b33a"), i % 2 ? 1 : -1);
    const isl = islands(p, k, 5, ["cliff", "hill"], "palm", { sand: hex(k.P.sand) });
    lighthouse(p, k.rng, 0, isl[0].stand(0) - 0.05, 1.4, k.light);
    boats(p, k, 10, ["cargo", "cargo", "ferry", "sail", "fishing"]);
    birds(p, k, 5, "#f4f6fa");
  },
};

/** A little white cloud sitting on a tall island's peak. */
function cloudCap(p: Painter, k: Kit, c: { az: number; dist: number; height: number; width: number }): void {
  if (k.level === "low") return;
  p.shape(c.az, c.dist, 0.3, c.dist - 0.5);
  const w = mix(hex("#ffffff"), hex(k.P.skyHorizon), 0.2);
  for (let i = 0; i < 3; i++) p.disc((i - 1) * c.width * 0.12, c.height * 1.02 + k.rng() * 0.3, c.width * 0.12, 0.45, w, mul(w, 0.9), 8);
}

/** Lay out the far world for a match. Pure: the same input gives the same world. */
export function paintBackdrop(input: BackdropInput, painter = new Painter()): Painter {
  const { world, palette: P, time, holiday, rain, level } = input;
  const seed = [...world.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rng = mulberry32(seed);
  const christmas = holiday === "christmas";
  const snowy = world.id === "frost" || world.id === "snowpeak";
  const reach = Math.max(input.halfX, input.halfZ);
  const busy = level === "low" ? 0.5 : level === "normal" ? 0.8 : 1;
  const kit: Kit = {
    rng,
    P,
    busy,
    level,
    night: time === "night",
    dusk: time === "sunset",
    christmas,
    halloween: holiday === "halloween",
    rain,
    near: reach + 520,
    mid: reach + 1300,
    far: reach + 3500,
    snow: christmas || snowy ? hex("#f6faff") : null,
    light: holiday === "halloween" ? hex("#ff9a3c") : hex("#ffd98a"),
    autumn: [hex("#e8743b"), hex("#d94f30"), hex("#f2b440"), hex("#c4632f"), hex("#9b8a3a")],
    n: (full) => Math.max(1, Math.round(full * busy)),
    bearing: (around, spread) => around + (rng() * 2 - 1) * spread,
  };
  THEMES[world.id](painter, kit);
  return painter;
}

/* -------------------------------------------------------------- material */

export interface BackdropLook {
  /** The sky low on the horizon, and the sea mist at the waterline. */
  sky: string;
  fog: string;
  /** The dome's warm band toward the sun, and how strong. */
  glow: string;
  glowAmount: number;
  time: Daytime;
  /** Extra haze (rain, storms). */
  haze: number;
}

/** How each light of day tints the far world, and how much its lights are on. */
export function lightsFor(time: Daytime): { tint: [number, number, number]; lights: number } {
  if (time === "night") return { tint: [0.5, 0.56, 0.78], lights: 1 };
  if (time === "sunset") return { tint: [0.92, 0.84, 0.86], lights: 0.75 };
  if (time === "morning") return { tint: [1, 0.97, 0.95], lights: 0 };
  return { tint: [1, 1, 1], lights: 0 };
}

export interface Backdrop {
  mesh: THREE.Mesh;
  update(t: number): void;
  /** Lightning: light the far world up for a moment (0 to 1). */
  flash(k: number): void;
  dispose(): void;
}

export function backdropMesh(geo: THREE.BufferGeometry, look: BackdropLook, waterY: number): Backdrop {
  const l = lightsFor(look.time);
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    fog: false,
    // Shapes are laid out flat in any winding.
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Vector3(...l.tint) },
      uSky: { value: new THREE.Color(look.sky) },
      uFog: { value: new THREE.Color(look.fog) },
      uGlow: { value: new THREE.Color(look.glow) },
      uGlowAmt: { value: look.glowAmount },
      uSunDir: { value: SUN_DIR.clone() },
      uLights: { value: l.lights },
      uHazeAdd: { value: look.haze },
      uFlash: { value: 0 },
      uWaterY: { value: waterY },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uSky;
      uniform vec3 uFog;
      uniform vec3 uGlow;
      uniform float uGlowAmt;
      uniform vec3 uSunDir;
      uniform float uLights;
      uniform float uHazeAdd;
      uniform float uFlash;
      uniform float uWaterY;
      attribute vec4 aAnchor;
      attribute vec3 aCol;
      attribute vec4 aFx;
      attribute vec4 aPiv;
      varying vec3 vCol;
      void main() {
        float t = uTime;
        vec2 off = position.xy;
        float life = 0.0;
        if ( aFx.w > 0.0 ) {
          // A puff of smoke: rises and drifts downwind, grows, then shrinks away.
          life = fract( t * aFx.w + aFx.z );
          vec2 c = aPiv.xy + vec2( life * aPiv.w * 0.35, life * aPiv.w );
          float s = ( 0.4 + 1.1 * life ) * ( 1.0 - smoothstep( 0.7, 1.0, life ) );
          off = c + ( off - aPiv.xy ) * s;
        } else if ( aPiv.z != 0.0 ) {
          // Windmill sails and turbine blades.
          float a = t * aPiv.z;
          vec2 d = off - aPiv.xy;
          off = aPiv.xy + vec2( d.x * cos( a ) - d.y * sin( a ), d.x * sin( a ) + d.y * cos( a ) );
        }
        // Boats bob slowly; birds' wing tips beat fast.
        if ( aFx.y > 0.0 ) off.y += aFx.y * sin( t * 1.4 + aFx.z * 6.2832 );
        else if ( aFx.y < 0.0 ) off.y += aFx.y * sin( t * 9.0 + aFx.z * 6.2832 );
        float az = aAnchor.x + aAnchor.z * t;
        float scale = 1.0;
        if ( aAnchor.y > 0.0 ) {
          // Near things shift as the camera moves, and loom a little larger as it nears them.
          vec2 rel = vec2( sin( az ), cos( az ) ) * aAnchor.y - cameraPosition.xz;
          scale = clamp( aAnchor.y / max( length( rel ), 1.0 ), 0.5, 2.0 );
          az = atan( rel.x, rel.y );
        }
        // Standing on the sea's horizon, which sinks as the camera climbs (see globe.ts).
        float dip = atan( 2.0 * sqrt( max( cameraPosition.y - uWaterY, 0.5 ) * ${BEND.toFixed(6)} ) );
        az -= off.x * scale;
        float el = off.y * scale - dip;
        vec3 dir = vec3( cos( el ) * sin( az ), sin( el ), cos( el ) * cos( az ) );
        vec4 clip = projectionMatrix * viewMatrix * vec4( cameraPosition + dir * ${RING.toFixed(1)}, 1.0 );
        // Behind everything real, in front of the sky.
        clip.z = clip.w * 0.99999;
        gl_Position = clip;
        // Night lights are put away by day.
        if ( aFx.x > 0.5 && aFx.x < 3.5 && uLights < 0.02 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );

        vec3 col = aCol * uTint * ( 1.0 + uFlash * 1.4 );
        // Into the sky's own color at this bearing, warmer toward the sun.
        vec2 hz = normalize( dir.xz + 1e-4 );
        float sunAz = max( dot( hz, normalize( uSunDir.xz ) ), 0.0 );
        vec3 sky = mix( uSky, uGlow, clamp( ( 0.3 + 0.7 * sunAz * sunAz ) * uGlowAmt, 0.0, 1.0 ) );
        float haze = clamp( aAnchor.w + uHazeAdd + life * 0.5, 0.0, 1.0 );
        col = mix( col, sky, haze );
        // Misty at the waterline.
        float low = 1.0 - smoothstep( -0.004, 0.02, off.y );
        col = mix( col, uFog, low * ( 0.3 + 0.5 * haze ) );
        if ( aFx.x > 0.5 ) {
          float k = aFx.x;
          float on = k > 3.5 ? 1.0 : uLights;
          float pulse = k > 2.5 && k < 3.5 ? 0.12 + 0.88 * step( 0.55, fract( t * 0.45 + aFx.z ) ) : 0.82 + 0.18 * sin( t * ( k > 1.5 ? 2.3 : 0.8 ) + aFx.z * 40.0 );
          // Lights shine through the haze.
          col = mix( col, aCol * ( k > 3.5 ? 1.5 : 1.9 ) * pulse, on * ( 1.0 - 0.4 * haze ) );
        }
        vCol = col;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        gl_FragColor = vec4( vCol, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // After the sky dome (5), which it paints over, and after everything solid, which hides it.
  mesh.renderOrder = 6;
  mesh.raycast = () => {};
  mesh.matrixAutoUpdate = false;
  return {
    mesh,
    update(t) {
      mat.uniforms.uTime.value = t;
    },
    flash(k) {
      mat.uniforms.uFlash.value = k;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** The far world for a match, ready to add to the scene. */
export function buildBackdrop(input: BackdropInput, look: BackdropLook, waterY: number): Backdrop {
  return backdropMesh(paintBackdrop(input).build(), look, waterY);
}
