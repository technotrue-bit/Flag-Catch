/**
 * The sea where it meets the island, and out past it.
 * - Depth: the water's depth is baked once per island into a small image, so
 *   the water shader knows how deep it is everywhere, and exactly where the
 *   ground comes up out of it.
 * - Colour: glass-clear over the sand, turquoise over the drop, the deep
 *   colour past it and darker still far out.
 * - Foam: a lacy white line where the water meets the sand, lines of foam
 *   lapping in toward the beach, and whitecaps on swell crests far out.
 * - Swell: a slow roll out past the island's edge only, so the water the
 *   animals swim in stays level with the match (which keeps the sea flat).
 * - High: small sharp waves in two sizes drifting across each other, the sky
 *   mirrored in them (more at a glance than looking down), the sun glinting
 *   off their crests, and the sun's light rippling over the sand under the
 *   shallows.
 * - Surf: the waves breaking on the beaches stand up out of it as shapes of
 *   their own (see breakers.ts); here is the foam they leave on the water.
 * - Wet sand: a dark band above the waterline that rises and falls with the
 *   lapping, and a wet sheen on the ground in rain.
 *
 * Shader patches on the water's and ground's own materials; the sums that
 * decide where things go are plain functions, for the tests.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import { BEND } from "./globe";
import { type Steps, drain } from "./slices";

/** Depth in meters that reads as fully deep. */
export const DEEP = 3;
/** Past DEEP the water keeps darkening, out to this depth (m). */
export const FAR_DEEP = 8;
/** Meters of dry ground over the waterline the depth image keeps, so the shoreline falls exactly where the ground meets the water. */
export const SHORE_UP = 1;
/** How far out from the waterline (m) the depth image keeps the distance across the water, for the shore's foam. */
export const SHORE_FAR = 24;
/** The swell only rolls this far out past the island's edge, fading in over SWELL_FADE meters. */
export const SWELL_FADE = 40;

/** Depth of water 0 (dry or the waterline) to 1 (DEEP or more), from the ground's height. */
export function depthNorm(ground: number, water: number): number {
  return Math.min(1, Math.max(0, (water - ground) / DEEP));
}

/**
 * What the depth image stores, 0 to 1: SHORE_UP meters of dry ground or more
 * is 0, the waterline SHORE_UP / (FAR_DEEP + SHORE_UP), FAR_DEEP of water or more 1.
 * Dry ground is kept too, so between two samples the waterline falls where the ground's own slope crosses it.
 */
export function depthCode(ground: number, water: number): number {
  return Math.min(1, Math.max(0, (water - ground + SHORE_UP) / (FAR_DEEP + SHORE_UP)));
}

/** How much of the swell a point gets: none inside the play area, all of it SWELL_FADE meters out. */
export function swellReach(x: number, z: number, halfX: number, halfZ: number): number {
  const ox = Math.max(0, Math.abs(x) - halfX);
  const oz = Math.max(0, Math.abs(z) - halfZ);
  const k = Math.min(1, Math.hypot(ox, oz) / SWELL_FADE);
  return k * k * (3 - 2 * k);
}

/**
 * The swell's three long waves: wave vector (rad/m), how fast each rolls (rad/s, a deep-water wave's speed for its
 * length) and its share of the height. The shader's seaSwell and swellLift below are built from the same numbers.
 */
export const SWELL_WAVES = [
  { kx: 0.11, kz: 0.05, speed: 1.1, share: 1 },
  { kx: -0.04, kz: 0.13, speed: 0.8, share: 0.6 },
  { kx: 0.17, kz: 0.12, speed: 1.7, share: 0.3 },
] as const;
/** How far each point of the sea is drawn toward the crest passing it, m per meter of swell (trochoidal waves). */
export const SWELL_PULL = 2;
/** The far swell (see swellFar) starts this far out toward the horizon, and is all there by SWELL_FAR_TO. */
export const SWELL_FAR_FROM = 0.5;
export const SWELL_FAR_TO = 0.9;
/**
 * The sea takes the far air's haze from HAZE_FROM of the way to the horizon (see swellFar) to all of HAZE_AMOUNT a
 * little past it, so its far edge melts into the sky as a far-off sea does.
 */
const HAZE_FROM = 0.3;
const HAZE_TO = 1.05;
const HAZE_AMOUNT = 0.55;
/** The far swell keeps to water at least this deep (m), all of it from SWELL_DEEP_TO. */
export const SWELL_DEEP_FROM = 3;
export const SWELL_DEEP_TO = 6;

function smooth(a: number, b: number, x: number): number {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/**
 * How much of the far swell reaches (x, z), seen from `eye` over water at height `water`: none near the camera, all
 * of it toward the horizon, which lies sqrt(eye height / BEND) out on the globe (see globe.ts). So the sea's far edge
 * rolls against the land beyond, while the water near the camera, where the riders swim, lies level.
 */
export function swellFar(x: number, z: number, eye: { x: number; y: number; z: number }, water: number): number {
  const horizon = Math.sqrt(Math.max(eye.y - water, 1.5) / BEND);
  return smooth(SWELL_FAR_FROM * horizon, SWELL_FAR_TO * horizon, Math.hypot(x - eye.x, z - eye.z));
}

/**
 * The swell as the sea is drawn, for things that ride it (an animal swimming far off): a function giving how far the
 * swell lifts the sea's surface at (x, z) at time `t`, seen from `eye`. It solves for the point of the sea that the
 * trochoidal waves draw over (x, z), so a rider sits on the surface the shader draws there. `water` is the level the
 * depth was baked at, and `now` gives where the sea stands, on a map with a tide.
 */
export function swellLift(depth: SeaDepth, look: SeaLook, halfX: number, halfZ: number, water: number, now: () => number = () => water): (x: number, z: number, t: number, eye: { x: number; y: number; z: number }) => number {
  const data = depth.texture.image.data as Uint8Array;
  const cols = depth.texture.image.width;
  const rows = depth.texture.image.height;
  const box = depth.box;
  const span = FAR_DEEP + SHORE_UP;
  const texel = (i: number, j: number): number => data[(Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))) * 4] / 255;
  // The depth image's red, filtered as the GPU filters it (linear, clamped at the edge), as a share of the far swell.
  const deep = (x: number, z: number): number => {
    const u = ((x - box.x) / box.z) * cols - 0.5;
    const v = ((z - box.y) / box.w) * rows - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const r = (texel(i, j) * (1 - fu) + texel(i + 1, j) * fu) * (1 - fv) + (texel(i, j + 1) * (1 - fu) + texel(i + 1, j + 1) * fu) * fv;
    return smooth(SWELL_DEEP_FROM, SWELL_DEEP_TO, r * span - SHORE_UP - (water - now()));
  };
  const far = look.far ?? 0;
  const height = (x: number, z: number, eye: { x: number; y: number; z: number }): number =>
    Math.max(swellReach(x, z, halfX, halfZ) * look.swell, far > 0 ? swellFar(x, z, eye, now()) * far * deep(x, z) : 0);
  return (x, z, t, eye) => {
    // The point of the sea drawn over (x, z): where the pull toward the crests from there lands on (x, z).
    let px = x;
    let pz = z;
    let y = 0;
    for (let n = 0; n < 10; n++) {
      const a = height(px, pz, eye);
      if (a <= 0 && n === 0) return 0;
      let mx = 0;
      let mz = 0;
      y = 0;
      for (const w of SWELL_WAVES) {
        const ph = px * w.kx + pz * w.kz + t * w.speed;
        const c = Math.cos(ph) * w.share;
        const k = Math.hypot(w.kx, w.kz);
        y += Math.sin(ph) * w.share * a;
        mx += (w.kx / k) * c;
        mz += (w.kz / k) * c;
      }
      const nx = x - SWELL_PULL * a * mx;
      const nz = z - SWELL_PULL * a * mz;
      // Each step lands at least a third closer at the heights used: stop within a centimeter.
      if (Math.abs(nx - px) + Math.abs(nz - pz) < 0.01) break;
      px = nx;
      pz = nz;
    }
    return y;
  };
}

export interface SeaDepth {
  texture: THREE.DataTexture;
  /** The baked area: min x, min z, width, length. */
  box: THREE.Vector4;
  /** The same numbers unrounded, for the CPU: meters of water (below zero over dry ground) and to the waterline. */
  grid: { cols: number; rows: number; depth: Float32Array; shore: Float32Array };
  /**
   * On a map with a tide the image is baked at high water: this is how far below that low water lies (m), and the grid
   * there. The image's blue is then the distance to low tide's shore, and its alpha how steep the ground is.
   */
  tide?: { drop: number; low: SeaDepth["grid"] };
}

/** The steepest ground the image's alpha tells apart, m per m. */
const STEEP = 1;

/**
 * How far each sample of a grid of water depths (m, below zero over dry ground) lies from the waterline, across the
 * water (m; 0 on dry ground, Infinity with no shore in reach). `dx` and `dz` are the grid's spacing. The shoreline is
 * placed between two samples where the depth crosses zero, then the distance spreads out over the water.
 */
export function shoreDistance(depth: Float32Array, cols: number, rows: number, dx: number, dz: number): Float32Array {
  const d = new Float32Array(cols * rows).fill(Infinity);
  for (let k = 0; k < d.length; k++) if (depth[k] <= 0) d[k] = 0;
  // Next to the shore: where between this sample and a dry neighbor the water runs out.
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const a = depth[k];
      if (a <= 0) continue;
      const near = (n: number, step: number) => {
        const b = depth[n];
        if (b <= 0) d[k] = Math.min(d[k], (a / (a - b)) * step);
      };
      if (i > 0) near(k - 1, dx);
      if (i < cols - 1) near(k + 1, dx);
      if (j > 0) near(k - cols, dz);
      if (j < rows - 1) near(k + cols, dz);
    }
  }
  // Two sweeps, each way across the grid, carry the distance out over the water.
  const diag = Math.hypot(dx, dz);
  const pass = (k: number, n: number, step: number) => {
    if (d[n] + step < d[k]) d[k] = d[n] + step;
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      if (d[k] === 0) continue;
      if (i > 0) pass(k, k - 1, dx);
      if (j > 0) {
        pass(k, k - cols, dz);
        if (i > 0) pass(k, k - cols - 1, diag);
        if (i < cols - 1) pass(k, k - cols + 1, diag);
      }
    }
  }
  for (let j = rows - 1; j >= 0; j--) {
    for (let i = cols - 1; i >= 0; i--) {
      const k = j * cols + i;
      if (d[k] === 0) continue;
      if (i < cols - 1) pass(k, k + 1, dx);
      if (j < rows - 1) {
        pass(k, k + cols, dz);
        if (i < cols - 1) pass(k, k + cols + 1, diag);
        if (i > 0) pass(k, k + cols - 1, diag);
      }
    }
  }
  return d;
}

/**
 * Bake the water's depth round the island into a small image, `size` samples across and as many along as keep them
 * about square (up to twice as many): red is the depth (see depthCode), green how far the water there lies from the
 * shore (0 to SHORE_FAR meters), so the foam can keep its width in meters however gently the beach slopes. On a map with
 * a tide `water` is high water and `low` the other: one image serves for both and everything between (see SeaDepth.tide).
 */
export function bakeDepth(ground: (x: number, z: number) => number, water: number, halfX: number, halfZ: number, size = 256, low?: number): SeaDepth {
  const margin = 40;
  const x0 = -halfX - margin;
  const z0 = -halfZ - margin;
  const w = (halfX + margin) * 2;
  const l = (halfZ + margin) * 2;
  const cols = size;
  const rows = Math.max(4, Math.min(size * 2, Math.round((size * l) / w / 4) * 4));
  const data = new Uint8Array(cols * rows * 4);
  const depth = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = x0 + ((i + 0.5) / cols) * w;
      const z = z0 + ((j + 0.5) / rows) * l;
      const k = j * cols + i;
      depth[k] = water - ground(x, z);
      data[k * 4] = Math.round(depthCode(water - depth[k], water) * 255);
      data[k * 4 + 3] = 255;
    }
  }
  const shore = shoreDistance(depth, cols, rows, w / cols, l / rows);
  for (let k = 0; k < shore.length; k++) data[k * 4 + 1] = Math.round(Math.min(1, shore[k] / SHORE_FAR) * 255);
  let tide: SeaDepth["tide"];
  if (low !== undefined) {
    const drop = water - low;
    const at = depth.map((d) => d - drop);
    const far = shoreDistance(at, cols, rows, w / cols, l / rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const gx = (depth[j * cols + Math.min(cols - 1, i + 1)] - depth[j * cols + Math.max(0, i - 1)]) / ((2 * w) / cols);
        const gz = (depth[Math.min(rows - 1, j + 1) * cols + i] - depth[Math.max(0, j - 1) * cols + i]) / ((2 * l) / rows);
        data[k * 4 + 2] = Math.round(Math.min(1, far[k] / SHORE_FAR) * 255);
        data[k * 4 + 3] = Math.round(Math.min(1, Math.hypot(gx, gz) / STEEP) * 255);
      }
    }
    tide = { drop, low: { cols, rows, depth: at, shore: far } };
  }
  const texture = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  // Past the edge of the image the sea is deep: the edge texels are open water.
  texture.needsUpdate = true;
  return { texture, box: new THREE.Vector4(x0, z0, w, l), grid: { cols, rows, depth, shore }, ...(tide ? { tide } : {}) };
}

/** Waves across the wave image: cycles across x, cycles across y (whole numbers, so it tiles), phase, height. */
const WAVES: ReadonlyArray<readonly [number, number, number, number]> = [
  [3, 1, 0.4, 1],
  [-2, 3, 1.9, 0.8],
  [4, -3, 3.1, 0.55],
  [1, 5, 5.2, 0.5],
  [6, 2, 2.2, 0.38],
  [-5, 5, 0.9, 0.3],
  [7, -4, 4.4, 0.26],
  [2, 9, 1.3, 0.22],
  [-9, 3, 3.7, 0.18],
  [11, 5, 5.9, 0.14],
  [-4, 12, 2.8, 0.12],
  [13, -7, 0.2, 0.1],
];
/** How sharp the waves' crests are against their wide, flat troughs. */
const CREST = 2.2;

/** Built once for each size asked for: switching graphics levels back and forth never builds one twice. */
const waves = new Map<number, THREE.DataTexture>();

/**
 * Small, sharp-crested waves in a tiling image, shared by every sea: red and green are the surface's slope across and
 * along (0.5 is flat), alpha its height. Built once, the first time the water asks for it.
 */
export function waveTexture(N = 256): THREE.DataTexture {
  return drain(waveSteps(N));
}

/** The waves a few rows at a time (see slices.ts), ahead of whatever asks for them. */
export function* waveSteps(N = 256): Steps<THREE.DataTexture> {
  const built = waves.get(N);
  if (built) return built;
  const h = new Float32Array(N * N);
  const sx = new Float32Array(N * N);
  const sz = new Float32Array(N * N);
  let lo = Infinity;
  let hi = -Infinity;
  let steep = 0;
  const TAU = Math.PI * 2;
  for (let j = 0; j < N; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const v = j / N;
      let y = 0;
      let dx = 0;
      let dz = 0;
      for (const [a, b, p, amp] of WAVES) {
        const th = TAU * (a * u + b * v) + p;
        const e = Math.exp(CREST * (Math.sin(th) - 1));
        y += amp * e;
        const d = amp * CREST * Math.cos(th) * e * TAU;
        dx += d * a;
        dz += d * b;
      }
      const k = j * N + i;
      h[k] = y;
      sx[k] = dx;
      sz[k] = dz;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      steep = Math.max(steep, Math.abs(dx), Math.abs(dz));
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    data[k * 4] = Math.round((sx[k] / steep) * 127.5 + 127.5);
    data[k * 4 + 1] = Math.round((sz[k] / steep) * 127.5 + 127.5);
    data[k * 4 + 2] = 128;
    data[k * 4 + 3] = Math.round(((h[k] - lo) / (hi - lo)) * 255);
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  waves.set(N, tex);
  return tex;
}

let caustic: THREE.DataTexture | null = null;

/**
 * The bright web of light the waves focus on a shallow sea floor, in a tiling image shared by every island: the edges
 * between neighboring cells of a jittered grid (each cell's nearest point against its second nearest).
 */
export function causticTexture(N = 128, cells = 6): THREE.DataTexture {
  if (caustic && caustic.image.width === N) return caustic;
  // A fixed jitter per cell, the same every visit.
  const hash = (i: number, j: number, s: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const px = (x / N) * cells;
      const py = (y / N) * cells;
      const ci = Math.floor(px);
      const cj = Math.floor(py);
      let f1 = 9;
      let f2 = 9;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const i = ci + di;
          const j = cj + dj;
          const wi = ((i % cells) + cells) % cells;
          const wj = ((j % cells) + cells) % cells;
          const fx = i + 0.15 + 0.7 * hash(wi, wj, 1);
          const fy = j + 0.15 + 0.7 * hash(wi, wj, 2);
          const d = Math.hypot(fx - px, fy - py);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      const edge = Math.max(0, 1 - (f2 - f1) / 0.32);
      const v = Math.round(Math.pow(edge, 2.2) * 255);
      const k = (y * N + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = v;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  caustic = tex;
  return tex;
}

export interface SeaLook {
  deep: string;
  foam: string;
  /** Swell height in meters, out past the island. */
  swell: number;
  /** Swell height in meters toward the horizon, wherever the camera is (see seaFarK): it rolls the sea's far edge. */
  far?: number;
  /** How much of the swell's crests break white, 0 to 1. */
  caps: number;
  /** The sun's light (linear color times intensity), for its glint off the waves on High. */
  sun?: THREE.Color;
  /** How sharply the sun glints off the waves, 0 to 1: less under rain clouds. */
  glint?: number;
  /** The sky's colour at the horizon and overhead, which the water mirrors (more at a glance across it). */
  sky?: string;
  zenith?: string;
  /** The air's colour at the horizon (the fog's), which the sea melts into toward its far edge. */
  haze?: string;
}

/**
 * How the tide stands, for the shaders: meters below high water, the share of the way up from low (0 to 1), and how
 * much the sea is on the move (0 standing, 1 moving), when the shore is wherever the ground's slope puts it.
 */
export function tideNow(level: number, tide: { low: number; high: number }, out = new THREE.Vector3()): THREE.Vector3 {
  const share = Math.min(1, Math.max(0, (level - tide.low) / (tide.high - tide.low)));
  const from = Math.min(share, 1 - share);
  return out.set(tide.high - level, share, smooth(0, 0.04, from));
}

/** Meters across the water to the shore as the tide stands, from the depth image at one spot and the depth there. */
const TIDE_SHORE = /* glsl */ `
uniform vec3 uSeaTide;
float seaShoreOf( vec4 b, float dm ) {
	return mix( mix( b.b, b.g, uSeaTide.y ) * ${SHORE_FAR.toFixed(1)}, min( max( dm, 0.0 ) / max( b.a * ${STEEP.toFixed(1)}, 0.04 ), ${SHORE_FAR.toFixed(1)} ), uSeaTide.z );
}`;

/** The uniforms the sea's shader reads; `time` moves on each frame. */
export interface SeaUniforms {
  time: THREE.IUniform<number>;
  /** On a map with a tide, how it stands (see tideNow). */
  tide?: THREE.IUniform<THREE.Vector3>;
}

/**
 * The surf's beat, shared by the sea's shader and the sand it runs up (see wetGround), so the breakers, the foam at the
 * waterline and the water on the beach all move as one wave.
 */
export const SWASH = /* glsl */ `
// Where in its cycle the wave breaking at p is: 0 as its crest reaches the sand, 1 as the next one does.
float swashAt( vec2 p, float t ) {
	return fract( ( t * 0.8 + p.x * 0.11 + p.y * 0.07 - 1.1708 ) / 6.2832 );
}
// How far up the beach it has run, 0 to 1: up in a rush, then draining back slowly.
float swashRun( float u ) {
	return u < 0.16 ? smoothstep( 0.0, 0.16, u ) : pow( max( 1.0 - ( u - 0.16 ) / 0.6, 0.0 ), 1.4 );
}
// How big this set's waves are, 0.1 to 1.
float swashSet( vec2 p, float t ) {
	return 0.55 + 0.45 * sin( ( t * 0.8 + p.x * 0.11 + p.y * 0.07 ) * 0.37 + p.x * 0.013 - p.y * 0.017 );
}`;

/** The water's own look, shared by the sea's shader and the waves that break on it (see breakers.ts). */
export const WATER_LOOK = /* glsl */ `
// The water's colour where it runs thin, from its shallows'.
vec3 waterAqua( vec3 shallow ) {
	return max( mix( vec3( dot( shallow, vec3( 0.3, 0.59, 0.11 ) ) ), shallow, 1.1 ), 0.0 ) * vec3( 0.86, 0.95, 0.92 );
}
// Its colour over dm meters of water, far (0 to 1) of the way to the deep sea: glass-clear over the sand, turquoise over
// the drop, the deep colour past it. Deep water swallows the light: darker, and toward teal rather than a bright blue.
vec3 waterTint( vec3 shallow, vec3 deep, float dm, float far ) {
	vec3 c = mix( waterAqua( shallow ), mix( shallow, deep, 0.55 ), smoothstep( 0.4, 1.6, dm ) );
	c = mix( c, deep * vec3( 0.86, 0.95, 0.93 ), smoothstep( 1.2, 3.0, dm ) );
	return mix( c, deep * vec3( 0.42, 0.68, 0.7 ), far * 0.85 );
}
// Under rain clouds the sea goes darker and greyer (rough 0 to 1).
vec3 waterGloom( vec3 c, float rough ) {
	return mix( c, vec3( dot( c, vec3( 0.3, 0.59, 0.11 ) ) ), 0.35 * rough ) * ( 1.0 - 0.22 * rough );
}
// The sky mirrored along a world direction. The sea is never glass, so what it mirrors is the sky's lower half blurred
// together: a mid blue, not the thin pale band right on the horizon (mirrored sharply, that band flashes in every
// ripple as white dashes over the whole sea), deepening to the zenith's blue higher up.
vec3 waterSky( vec3 r, vec3 horizon, vec3 zenith ) {
	return mix( mix( horizon, zenith, 0.55 ), zenith, smoothstep( 0.0, 0.55, r.y ) );
}`;

/**
 * Make `mat` (the sea's toon or standard material) into the shoreline sea.
 * `also` are copies of it (the solid one for open deep water) that share its settings.
 * A standard material (High) gets the waves, the sky in them and the sun's glint as well.
 */
export function seaMaterial(mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial, depth: SeaDepth, look: SeaLook, halfX: number, halfZ: number, also: Array<THREE.MeshToonMaterial | THREE.MeshStandardMaterial> = []): SeaUniforms {
  const rich = mat instanceof THREE.MeshStandardMaterial;
  // (With no tide the shader's text is exactly what it was before there was one.)
  const tide = !!depth.tide;
  const u: Record<string, THREE.IUniform> & { uSeaTime: THREE.IUniform<number> } = {
    uSeaTime: { value: 0 },
    uSeaDepth: { value: depth.texture },
    uSeaBox: { value: depth.box },
    uSeaDeep: { value: new THREE.Color(look.deep) },
    uSeaFoam: { value: new THREE.Color(look.foam) },
    uSeaPlay: { value: new THREE.Vector2(halfX, halfZ) },
    uSeaSwell: { value: look.swell },
    uSeaFar: { value: look.far ?? 0 },
    uSeaCaps: { value: look.caps },
    // High draws its ripples from it; Normal only its foam and froth, so a quarter of the image is plenty.
    uSeaWaves: { value: waveTexture(rich ? 256 : 128) },
    uSeaLace: { value: rich ? causticTexture() : null },
    uSeaSun: { value: SUN_DIR.clone() },
    uSeaSunCol: { value: look.sun?.clone() ?? new THREE.Color(2.5, 2.4, 2.25) },
    uSeaGlint: { value: look.glint ?? 1 },
    uSeaSky: { value: new THREE.Color(look.sky ?? "#d9f1ff") },
    uSeaZenith: { value: new THREE.Color(look.zenith ?? "#7cc4f2") },
    uSeaHaze: { value: new THREE.Color(look.haze ?? look.sky ?? "#cbe9fa") },
  };
  const stands: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0, 1, 0) };
  if (tide) u.uSeaTide = stands;
  mat.transparent = true;
  const span = (FAR_DEEP + SHORE_UP).toFixed(1);
  const patch = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, u);
    const pars = /* glsl */ `
uniform float uSeaTime;
uniform vec2 uSeaPlay;
uniform float uSeaSwell;
uniform float uSeaFar;
uniform sampler2D uSeaDepth;
uniform vec4 uSeaBox;
uniform float uSeaCaps;${tide ? "\nuniform vec3 uSeaTide;" : ""}
varying vec3 vSeaW;
varying float vSeaCrest;
varying float vSeaHaze;
// The swell, \`a\` meters high: three long waves, trochoidal (Gerstner), each point drawn toward the crest passing it, so
// the crests come to a peak between wide troughs (and the sea's squares crowd in where the shape needs them). Returns
// how far the point moves, its normal in n, and the height it would have 1 m high in h (for the crests' foam).
vec3 seaSwell( vec2 p, float a, out vec3 n, out float h ) {
${SWELL_WAVES.map((w, i) => `\tvec2 k${i + 1} = vec2( ${w.kx.toFixed(3)}, ${w.kz.toFixed(3)} );\n\tfloat a${i + 1} = dot( p, k${i + 1} ) + uSeaTime * ${w.speed.toFixed(2)};`).join("\n")}
	vec3 s = vec3( sin( a1 ), sin( a2 ), sin( a3 ) );
	vec3 c = vec3( cos( a1 ), cos( a2 ), cos( a3 ) );
	vec3 w = vec3( ${SWELL_WAVES.map((w) => w.share.toFixed(2)).join(", ")} );
	h = dot( w, s );
	// The pull toward the crests (SWELL_PULL m per meter of height), short of folding over at the heights used.
	vec2 pull = ${SWELL_PULL.toFixed(1)} * a * ( normalize( k1 ) * w.x * c.x + normalize( k2 ) * w.y * c.y + normalize( k3 ) * w.z * c.z );
	vec2 g = a * ( k1 * w.x * c.x + k2 * w.y * c.y + k3 * w.z * c.z );
	float up = 1.0 - ${SWELL_PULL.toFixed(1)} * a * dot( vec3( length( k1 ), length( k2 ), length( k3 ) ) * w, s );
	n = normalize( vec3( - g.x, up, - g.y ) );
	return vec3( pull.x, a * h, pull.y );
}
float seaReach( vec2 p ) {
	vec2 o = max( abs( p ) - uSeaPlay, 0.0 );
	return smoothstep( 0.0, ${SWELL_FADE.toFixed(1)}, length( o ) );
}
// The far swell (see swellFar): it rises toward the horizon wherever the camera is, so the sea's far edge rolls
// against the land beyond while the water near the camera, where the riders swim, lies level. Only over deep water.
float seaFarK( vec2 p, float y ) {
	float horizon = sqrt( max( cameraPosition.y - y, 1.5 ) / ${BEND.toFixed(6)} );
	float deep = smoothstep( ${SWELL_DEEP_FROM.toFixed(1)}, ${SWELL_DEEP_TO.toFixed(1)}, texture2D( uSeaDepth, ( p - uSeaBox.xy ) / uSeaBox.zw ).r * ${span} - ${SHORE_UP.toFixed(1)}${tide ? " - uSeaTide.x" : ""} );
	return smoothstep( ${SWELL_FAR_FROM.toFixed(2)} * horizon, ${SWELL_FAR_TO.toFixed(2)} * horizon, length( p - cameraPosition.xz ) ) * deep;
}`;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${pars}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `#include <beginnormal_vertex>
	vec2 seaP = ( modelMatrix * vec4( position, 1.0 ) ).xz;
	float seaFarAt = seaFarK( seaP, ( modelMatrix * vec4( position, 1.0 ) ).y );
	float seaK = max( seaReach( seaP ) * uSeaSwell, seaFarAt * uSeaFar );
	float seaH;
	vec3 seaMove = seaSwell( seaP, seaK, objectNormal, seaH );`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
	transformed += seaMove;
	// How near the horizon this water lies (see seaHazeK): on the globe the horizon is only a stone's throw out, so the
	// sea takes the far air's haze by how close to its edge it is, not by meters.
	vSeaHaze = smoothstep( ${HAZE_FROM.toFixed(2)}, ${HAZE_TO.toFixed(2)}, length( seaP - cameraPosition.xz ) / sqrt( max( cameraPosition.y - ( modelMatrix * vec4( position, 1.0 ) ).y, 1.5 ) / ${BEND.toFixed(6)} ) );
	// Out past the island the crests break white even in fair weather; toward the horizon only as the wind rises.
	vSeaCrest = smoothstep( 1.05, 1.6, seaH ) * max( seaReach( seaP ) * uSeaCaps, seaFarAt * clamp( ( uSeaCaps - 0.3 ) / 0.7, 0.0, 1.0 ) );
	vSeaW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
${SWASH}
${WATER_LOOK}
uniform float uSeaTime;
uniform sampler2D uSeaDepth;
uniform vec4 uSeaBox;
uniform vec3 uSeaDeep;
uniform vec3 uSeaFoam;
uniform vec3 uSeaSky;
uniform vec3 uSeaZenith;
uniform float uSeaCaps;${tide ? TIDE_SHORE : ""}
varying vec3 vSeaW;
varying float vSeaHaze;
uniform vec3 uSeaHaze;
varying float vSeaCrest;
// How much foam covers the water here, 0 to 1.
float seaFoamK;
// How rough the weather makes the sea, 0 (calm) to 1 (storm).
float seaRoughK;
// The water's normal on the globe (see globe.ts): the sea curves away from the camera, so far water is seen at a
// glance, as on a real round world, and mirrors the pale sky at the horizon.
vec3 seaOnGlobe( vec3 n ) {
	return normalize( n + vec3( vSeaW.x - cameraPosition.x, 0.0, vSeaW.z - cameraPosition.z ) * ${(2 * BEND).toFixed(4)} );
}
uniform sampler2D uSeaWaves;
// How far the rows of swell reach here: calm right by the beach.
float seaOpen;
// The rows of swell's slope here.
vec2 seaRowsG;
// The rows of swell's height here, 0 to 1.
float seaRowsH;
// A wave rolling in to the shore here: its height, 0 to 1 (see the surf in color_fragment).
float seaSurfH;
// One wave of the wind's swell along dir: its height (sharp crests over wide troughs, 0 to 1; the higher q, the
// sharper) and, in g, its slope.
float seaRow( vec2 p, vec2 dir, float k, float q, out vec2 g ) {
	float th = dot( p, dir ) * k - uSeaTime * sqrt( 9.8 * k );
	float e = exp( q * ( sin( th ) - 1.0 ) );
	g = dir * ( k * q * cos( th ) * e );
	return e;
}
uniform vec3 uSeaSun;
uniform vec3 uSeaSunCol;
uniform float uSeaGlint;
#ifdef SEA_RICH
uniform sampler2D uSeaLace;
// The three sizes of wave here: slope in rg, height in a.
vec4 seaW1;
// The water's normal with only the long waves (view space): the sky mirrors in it, so the ripples don't fleck it white.
vec3 seaNSoft;
// The slope of a wave rolling in to the shore here, tipping the sky's mirror.
vec2 seaSurfG;
vec4 seaW2;
vec4 seaW3;
#else
// The slope of the ripples here (Normal reads them with its foam's noise).
vec2 seaRip;
#endif`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		// Meters of water here (below zero over dry ground), and how deep that reads.
		${tide ? "vec4" : "vec2"} seaBake = texture2D( uSeaDepth, ( vSeaW.xz - uSeaBox.xy ) / uSeaBox.zw )${tide ? "" : ".rg"};
		float seaDm = seaBake.r * ${span} - ${SHORE_UP.toFixed(1)}${tide ? " - uSeaTide.x" : ""};
		// Meters across the water from the waterline.
		float seaShore = ${tide ? "seaShoreOf( seaBake, seaDm )" : `seaBake.g * ${SHORE_FAR.toFixed(1)}`};
		float seaD = clamp( seaDm / ${DEEP.toFixed(1)}, 0.0, 1.0 );
		float seaFar = smoothstep( ${DEEP.toFixed(1)}, ${FAR_DEEP.toFixed(1)}, seaDm );
		seaRoughK = clamp( ( uSeaCaps - 0.3 ) / 0.7, 0.0, 1.0 );
		seaSurfH = 0.0;
		seaOpen = smoothstep( 0.3, 2.5, seaDm );
#ifdef SEA_RICH
		seaSurfG = vec2( 0.0 );
		{
			vec2 seaG1;
			vec2 seaG2;
			vec2 seaG3;
			vec2 seaG4;
			vec2 seaG5;
			float seaShort = seaRow( vSeaW.xz, vec2( 0.8, 0.6 ), 0.35, 1.6, seaG1 ) * 0.5 + seaRow( vSeaW.xz, vec2( 0.55, 0.835 ), 0.57, 1.6, seaG2 ) * 0.3 + seaRow( vSeaW.xz, vec2( 0.955, 0.296 ), 0.9, 1.6, seaG3 ) * 0.2;
			// Long swells, 31 and 23 m from crest to crest, crossing at an angle so their faces show from any side and their
			// crests run short, as at sea: narrow crests with a steep face to each side over long, flat troughs. Most of the
			// sea's shape is theirs. (The water itself lies level: swimmers ride it.)
			float seaLong = seaRow( vSeaW.xz, vec2( 0.42, 0.907 ), 0.2, 3.5, seaG4 ) * 0.6 + seaRow( vSeaW.xz, vec2( 0.95, 0.312 ), 0.27, 3.5, seaG5 ) * 0.4;
			seaRowsH = seaLong * 0.55 + seaShort * 0.45;
			// Under a clear sky the swell is a little lower; rain and storms raise it.
			seaRowsG = ( ( seaG1 * 0.3 + seaG2 * 0.18 + seaG3 * 0.1 ) * mix( 0.8, 1.0, seaRoughK ) + ( seaG4 * 1.3 + seaG5 * 0.75 ) * mix( 0.9, 1.3, seaRoughK ) ) * seaOpen;
		}
		seaW1 = texture2D( uSeaWaves, vSeaW.xz * 0.11 + vec2( 0.013, 0.008 ) * uSeaTime );
		seaW2 = texture2D( uSeaWaves, mat2( 0.8, -0.6, 0.6, 0.8 ) * vSeaW.xz * 0.29 + vec2( -0.021, 0.026 ) * uSeaTime );
		seaW3 = texture2D( uSeaWaves, mat2( 0.6, 0.8, -0.8, 0.6 ) * vSeaW.xz * 0.034 + vec2( 0.0045, -0.0032 ) * uSeaTime );
		float seaN1 = seaW1.a;
		float seaN2 = seaW2.a;
		float seaClear = 0.16;
		float seaCapN = seaN1;
		// A web of foam strands drifting on the shallows.
		float seaWeb = texture2D( uSeaLace, vSeaW.xz * 0.17 + vec2( 0.011, -0.007 ) * uSeaTime ).r;
		// Froth: lobes of foam a meter or so across, for the edge the surf leaves on the water.
		float seaFroth = texture2D( uSeaWaves, vSeaW.xz * 0.55 + vec2( 0.03, -0.02 ) * uSeaTime ).a;
#else
		// Normal draws the same sea with less, for phones: three small noise reads and the two tall swells alone.
		vec4 seaR1 = texture2D( uSeaWaves, vSeaW.xz * 0.11 + vec2( 0.013, 0.008 ) * uSeaTime );
		vec4 seaR2 = texture2D( uSeaWaves, mat2( 0.8, -0.6, 0.6, 0.8 ) * vSeaW.xz * 0.29 + vec2( -0.021, 0.026 ) * uSeaTime );
		float seaN1 = seaR1.a;
		float seaN2 = seaR2.a;
		seaRip = ( seaR1.rg * 2.0 - 1.0 ) * 0.55 + ( ( seaR2.rg * 2.0 - 1.0 ) * mat2( 0.8, -0.6, 0.6, 0.8 ) ) * 0.4;
		float seaClear = 0.32;
		// Foam on the far crests in soft patches: the noise image, seen far off, would show as a lattice there.
		float seaCapN = 0.5 + 0.25 * ( sin( vSeaW.x * 0.35 + uSeaTime * 0.6 ) + sin( vSeaW.z * 0.27 - uSeaTime * 0.4 ) );
		float seaWeb = smoothstep( 0.45, 0.8, seaN2 * 0.6 + seaN1 * 0.4 );
		float seaFroth = texture2D( uSeaWaves, vSeaW.xz * 0.55 + vec2( 0.03, -0.02 ) * uSeaTime ).a;
		{
			vec2 seaG4;
			vec2 seaG5;
			seaRowsH = seaRow( vSeaW.xz, vec2( 0.42, 0.907 ), 0.2, 3.5, seaG4 ) * 0.6 + seaRow( vSeaW.xz, vec2( 0.95, 0.312 ), 0.27, 3.5, seaG5 ) * 0.4;
			seaRowsG = ( seaG4 * 1.3 + seaG5 * 0.75 ) * mix( 0.9, 1.3, seaRoughK ) * seaOpen;
		}
#endif
		float seaSurfLip = 0.0;
		// Whitewater trailing a crest that has broken, and the steep face of water just ahead of a crest: dark at its foot,
		// lit at its lip (see below).
		float seaSurfFoam = 0.0;
		float seaSurfFace = 0.0;
		float seaSurfFoot = 0.0;
		// Waves rolling in to the shore: a ridge every 12 m or so, in time with the swash (see SWASH: a crest reaches the
		// sand just before the surf surges up it), its face steepening over the shallows and its crest breaking white just
		// before it runs up the beach. They come in sets, some bigger, some hardly there, and reach the shore at a slant,
		// as waves do.
		if ( seaShore < 20.0 && seaDm < 8.0 ) {
			float seaIn = ( 1.0 - smoothstep( 10.0, 20.0, seaShore ) ) * ( 1.0 - smoothstep( 4.0, 8.0, seaDm ) );
#ifdef SEA_RICH
			// Which way is out to sea (the distance from the waterline grows that way), from the baked image a meter either side.
			vec2 seaUV = ( vSeaW.xz - uSeaBox.xy ) / uSeaBox.zw;
			vec2 seaEx = vec2( 1.0 / uSeaBox.z, 0.0 );
			vec2 seaEz = vec2( 0.0, 1.0 / uSeaBox.w );
			${
        tide
          ? // The same at either tide, and by the ground's fall while the sea moves between them.
            `vec4 seaTa = texture2D( uSeaDepth, seaUV + seaEx );
			vec4 seaTb = texture2D( uSeaDepth, seaUV - seaEx );
			vec4 seaTc = texture2D( uSeaDepth, seaUV + seaEz );
			vec4 seaTd = texture2D( uSeaDepth, seaUV - seaEz );
			vec2 seaOut = mix( vec2( mix( seaTa.b - seaTb.b, seaTa.g - seaTb.g, uSeaTide.y ), mix( seaTc.b - seaTd.b, seaTc.g - seaTd.g, uSeaTide.y ) ) * ${(SHORE_FAR / 2).toFixed(1)}, vec2( seaTa.r - seaTb.r, seaTc.r - seaTd.r ) * ${((FAR_DEEP + SHORE_UP) / 2).toFixed(1)} / max( seaBake.a, 0.04 ), uSeaTide.z );`
          : `vec2 seaOut = vec2( texture2D( uSeaDepth, seaUV + seaEx ).g - texture2D( uSeaDepth, seaUV - seaEx ).g, texture2D( uSeaDepth, seaUV + seaEz ).g - texture2D( uSeaDepth, seaUV - seaEz ).g ) * ${(SHORE_FAR / 2).toFixed(1)};`
      }
			float seaOutL = length( seaOut );
			seaIn *= smoothstep( 0.3, 0.6, seaOutL );
#endif
			float seaNear = seaIn * swashSet( vSeaW.xz, uSeaTime );
			float seaSet = seaNear * smoothstep( 0.3, 1.2, seaShore );
			float seaWph = seaShore * 0.5 + uSeaTime * 0.8 + vSeaW.x * 0.11 + vSeaW.z * 0.07 + 0.4 + ( seaN1 - 0.5 ) * 0.6;
			// Peaked: a narrow crest over a long, flat trough, sharper as the water shallows.
			float seaB = 0.5 + 0.5 * sin( seaWph );
			float seaPow = mix( 6.0, 2.5, smoothstep( 2.0, 12.0, seaShore ) );
			float seaPk = pow( seaB, seaPow );
			seaSurfH = seaPk * seaSet;
#ifdef SEA_RICH
			// Its slope: half a meter high (more in rough weather), 0.5 rad of phase per meter toward the shore.
			seaSurfG = seaOut / max( seaOutL, 0.001 ) * ( seaPow * pow( seaB, seaPow - 1.0 ) * 0.25 * cos( seaWph ) ) * 0.5 * seaSet * ( 1.0 + seaRoughK );
#endif
			// Breaking: a lip of foam along the crest as it nears the sand.
			seaSurfLip = smoothstep( 0.75, 0.97, seaPk ) * ( 1.0 - smoothstep( 3.0, 8.0, seaShore ) ) * seaSet * smoothstep( 0.3, 0.62, seaN2 * 0.6 + seaN1 * 0.4 );
			// Once a crest has broken it runs on to the sand as whitewater: a band of foam trailing it a couple of meters,
			// thick at the crest and opening into lace behind. Ahead of it the water stands up in a steep, darker face.
			float seaU = fract( ( seaWph - 1.5708 ) / 6.2832 );
			float seaBehind = seaU * 12.566;
			// Meters behind the nearest crest (ahead of it, below zero), its front edge ragged so the whitewater tumbles
			// forward over the face instead of ending in a cut line.
			float seaFrom = seaU < 0.5 ? seaBehind : seaBehind - 12.566;
			float seaAway = seaFrom + ( seaN2 - 0.5 ) * 0.9 + ( seaN1 - 0.5 ) * 0.5;
			// Broken once that crest is within a few meters of the sand (where breakers.ts drops it into whitewater).
			float seaBroken = 1.0 - smoothstep( 2.5, 5.5, seaShore - seaFrom );
			seaSurfFoam = smoothstep( -0.7, 0.35, seaAway ) * exp( - max( seaAway, 0.0 ) / 2.2 ) * seaBroken * seaNear * smoothstep( 0.3, 0.55, seaN2 * 0.55 + seaN1 * 0.45 + 0.35 * exp( - abs( seaAway ) / 0.8 ) );
			// The whitewater spills ahead over the shallows in lace, thinning as it spreads.
			seaSurfFoam = max( seaSurfFoam, 0.85 * seaBroken * seaNear * ( 1.0 - smoothstep( 0.6, 3.6, - seaFrom ) ) * step( seaFrom, 0.0 ) * smoothstep( 0.5, 0.72, seaFroth * 0.65 + seaN2 * 0.45 - 0.09 * max( - seaFrom - 1.0, 0.0 ) ) );
			// The face standing up ahead of it: from its foot (dark) to its lip (1: thin, lit through).
			float seaAhead = max( - seaAway, 0.0 );
			float seaStand = step( 0.5, seaU ) * seaSet * ( 1.0 - smoothstep( 3.0, 10.0, seaShore ) );
			float seaTop = exp( - seaAhead / 1.1 );
			seaSurfFace = seaTop * seaStand;
			seaSurfFoot = ( 1.0 - smoothstep( 1.2, 3.2, seaAhead ) ) * ( 1.0 - seaTop ) * seaStand;
		}
		// Glass-clear over the sand, turquoise over the drop, the deep colour past it, darker still far out.
		vec3 seaShallow = diffuseColor.rgb;
		// A wave rolling in carries more water over the sand: its band reads deeper, more turquoise.
		seaDm += 0.9 * seaSurfH;
		vec3 seaAqua = waterAqua( seaShallow );
		vec3 seaCol = waterGloom( waterTint( seaShallow, uSeaDeep, seaDm, seaFar ), seaRoughK );
		// The steep face ahead of a breaking wave: dark at its foot, and lit through turquoise where it thins to its lip.
		seaCol = mix( seaCol, seaCol * vec3( 0.55, 0.8, 0.86 ), seaSurfFoot );
		seaCol = mix( seaCol, seaAqua * vec3( 0.95, 1.12, 1.04 ), 0.6 * seaSurfFace );
#ifdef SEA_RICH
		// Light through the waves: their tops glow a lighter, greener teal over darker troughs.
		float seaRise = mix( seaW3.a * 0.6 + seaW1.a * 0.4, seaRowsH * 0.6 + seaW3.a * 0.25 + seaW1.a * 0.15, seaOpen );
		seaCol *= mix( mix( 0.86, 0.74, seaRoughK ), mix( 1.14, 1.2, seaRoughK ), seaRise );
		seaCol = mix( seaCol, seaCol * vec3( 0.86, 1.12, 1.0 ), smoothstep( 0.55, 0.9, seaRise ) * seaD );
		seaCol = mix( seaCol, seaCol * vec3( 0.72, 0.82, 1.04 ), ( 1.0 - smoothstep( 0.15, 0.45, seaRise ) ) * seaD * seaRoughK );
#endif
		// The swells' crests run thin enough for the sun to come through them, a brighter turquoise along their tops.
		seaCol = mix( seaCol, seaAqua * vec3( 0.8, 1.05, 1.0 ), 0.38 * smoothstep( 0.55, 0.95, seaRowsH ) * seaOpen * ( 1.0 - 0.6 * seaRoughK ) );
		// Absorbed exponentially: clear right at the edge, already well coloured a meter out.
		float seaA = 1.0 - ( 1.0 - seaClear ) * exp( - max( seaDm, 0.0 ) * 1.0 );
		// Foam, measured in meters from the waterline so it keeps its width however gently the beach slopes: a thin
		// bright line where the water meets the sand, a little lace trailing behind it, thin lines rolling in parallel
		// to the shore, and whitecaps far out.
		// The surf: a band of foam rolling in to the sand, surging wider and back with the swash (in time with the
		// run-up on the sand, see wetGround), solid at the waterline and breaking into cells toward its sharp outer edge.
		// Rough weather (rain, storm) makes it wider and more broken.
		float seaRough = seaRoughK;
		float seaBand = ( 0.45 + 0.5 * seaN1 ) * ( 0.7 + 0.5 * swashRun( swashAt( vSeaW.xz, uSeaTime ) ) * swashSet( vSeaW.xz, uSeaTime ) ) * ( 1.0 + 1.3 * seaRough );
		// (Against a cliff the water is deep right at the rock, and the surf still breaks white along its foot.)
		// Solid at the waterline, breaking into soft lobes of froth toward its outer edge, with small holes opening in it.
		float seaRim = 1.0 - seaShore / seaBand;
		float seaEdge = smoothstep( 0.0, 0.32, seaRim + ( seaFroth - 0.5 ) * 0.9 ) * mix( 1.0, smoothstep( 0.15, 0.4, seaWeb * 0.4 + seaFroth * 0.7 ), 0.6 * ( 1.0 - clamp( seaRim, 0.0, 1.0 ) ) ) * ( 1.0 - smoothstep( 3.0, 6.0, seaDm ) );
		float seaLace = ( 1.0 - smoothstep( seaBand, seaBand + 0.5 + 0.6 * seaN2, seaShore ) ) * smoothstep( 0.55, 0.8, seaFroth * 0.8 + seaWeb * 0.25 ) * smoothstep( 0.2, 0.6, seaN2 + 0.25 * seaN1 ) * ( 1.0 - smoothstep( 1.0, 4.0, seaDm ) );
		float seaRoll = sin( seaShore * 1.1 + uSeaTime * 1.6 + ( seaN1 - 0.5 ) * 2.0 );
		float seaLap = smoothstep( 0.9, 0.99, seaRoll ) * ( 1.0 - smoothstep( 2.0, 9.0, seaShore ) ) * ( 1.0 - smoothstep( 0.3, 1.4, seaDm ) ) * ( 0.3 + 0.7 * seaWeb );
		seaLap = max( seaLap, max( seaSurfLip, seaSurfFoam ) );
		float seaCap = vSeaCrest * smoothstep( 0.35, 0.65, seaCapN );
#ifdef SEA_RICH
		{
			// Rough weather: the swell's crests break white, and the wind draws streaks of foam along them.
			float seaWhite = smoothstep( 0.7, 0.95, seaRowsH ) * smoothstep( 0.5, 0.78, seaN2 * 0.55 + seaN1 * 0.45 );
			vec2 seaWd = vec2( 0.8, 0.6 );
			float seaStreak = texture2D( uSeaWaves, vec2( dot( vSeaW.xz, seaWd ) * 0.02 - uSeaTime * 0.01, dot( vSeaW.xz, vec2( -seaWd.y, seaWd.x ) ) * 0.45 ) ).a;
			seaStreak = smoothstep( 0.72, 0.9, seaStreak ) * smoothstep( 0.4, 0.8, seaRowsH );
			seaCap = max( seaCap, ( seaWhite * 0.9 + seaStreak * 0.5 ) * seaRough * seaOpen );
			// In fair weather only a few crests break, here and there where the waves run high together.
			float seaGang = texture2D( uSeaWaves, vSeaW.xz * 0.0065 + vec2( 0.0011, -0.0007 ) * uSeaTime ).a;
			seaCap = max( seaCap, smoothstep( 0.84, 0.97, seaRowsH ) * smoothstep( 0.6, 0.78, seaGang ) * smoothstep( 0.35, 0.7, seaN1 ) * 0.8 * seaOpen * ( 1.0 - seaRough ) );
		}
#endif
		seaFoamK = clamp( max( seaEdge, max( seaLace * 0.6, seaLap * 0.7 ) ) + seaCap, 0.0, 1.0 );
#ifdef SEA_RICH
		vec3 seaWhiteC = uSeaFoam;
#else
		// Toon foam is lit by the sun's colour alone, a gold that would stain it cream: its own colour leans the other way.
		vec3 seaWhiteC = uSeaFoam * mix( vec3( 1.0 ), dot( uSeaSunCol, vec3( 0.3, 0.59, 0.11 ) ) / max( uSeaSunCol, vec3( 0.05 ) ), 0.45 );
#endif
		diffuseColor.rgb = mix( seaCol, seaWhiteC, seaFoamK );
		diffuseColor.a = mix( seaA, 1.0, seaFoamK * 0.95 );
	}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
#ifdef SEA_RICH
	{
		// The waves tip the swell's own normal, less far off (where they'd only shimmer) and under foam.
		vec3 seaNW = seaOnGlobe( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
		vec2 seaS = ( seaW1.rg * 2.0 - 1.0 ) * 0.55 + ( ( seaW2.rg * 2.0 - 1.0 ) * mat2( 0.8, -0.6, 0.6, 0.8 ) ) * 0.4;
		float seaK = mix( 1.0, 0.2, smoothstep( 10.0, 90.0, length( vViewPosition ) ) ) * ( 1.0 - 0.8 * seaFoamK );
		// Long, low waves under the ripples, so the open water has shape all the way out.
		vec2 seaBig = ( ( seaW3.rg * 2.0 - 1.0 ) * mat2( 0.6, 0.8, -0.8, 0.6 ) ) * 0.26 * ( 1.0 - 0.7 * seaRoughK ) + seaRowsG * ( 1.0 - 0.45 * smoothstep( 40.0, 250.0, length( vViewPosition ) ) ) + seaSurfG;
		seaNSoft = normalize( ( viewMatrix * vec4( normalize( seaNW - vec3( seaBig.x, 0.0, seaBig.y ) ), 0.0 ) ).xyz );
		seaNW = normalize( seaNW - vec3( seaS.x + seaBig.x, 0.0, seaS.y + seaBig.y ) * seaK - vec3( seaBig.x, 0.0, seaBig.y ) * ( 1.0 - seaK ) );
		normal = normalize( ( viewMatrix * vec4( seaNW, 0.0 ) ).xyz );
	}
#endif`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `#ifdef SEA_RICH
	{
		// The water's own colour lets the sand show through where it's shallow; the sky it mirrors (Fresnel, more at a
		// glance) and the sun's glint cover what's under it as a mirror would.
		vec3 seaV = geometryViewDir;
		// The sky is mirrored in the swells and the ripples on them, less of the ripples far off, so the swells' faces
		// read light and dark all the way out.
		vec3 seaNR = normalize( mix( seaNSoft, normal, mix( mix( 0.75, 0.45, smoothstep( 8.0, 45.0, length( vViewPosition ) ) ), 0.55, seaRoughK ) ) );
		// Seen at a glance, chop shows mostly its faces toward you, so the sea never mirrors as strongly as glass.
		float seaF = 0.02 + 0.98 * pow( 1.0 - clamp( max( dot( seaNR, seaV ), 0.14 ), 0.0, 1.0 ), 5.0 );
		seaF = min( seaF, 0.8 ) * ( 1.0 - seaFoamK );
		vec3 seaL = normalize( ( viewMatrix * vec4( uSeaSun, 0.0 ) ).xyz );
		float seaRL = max( dot( reflect( - seaV, normal ), seaL ), 0.0 );
		// Glints only along the sun's path on the water, not scattered over the whole sea.
		float seaPath = pow( max( dot( reflect( - seaV, seaNSoft ), seaL ), 0.0 ), 6.0 );
		vec3 seaGlint = uSeaSunCol * ( pow( seaRL, 1300.0 ) * 6.0 * seaPath + pow( seaRL, 90.0 ) * 0.22 ) * ( 1.0 - seaFoamK ) * uSeaGlint;
		vec3 seaSky = waterSky( normalize( ( vec4( reflect( - seaV, seaNR ), 0.0 ) * viewMatrix ).xyz ), uSeaSky, uSeaZenith );
		// Back-lit by the sun, the wave tops glow turquoise through.
		float seaBack = pow( max( dot( - seaV, seaL ), 0.0 ), 3.0 ) * max( smoothstep( 0.45, 0.85, mix( seaW3.a, seaRowsH, seaOpen ) ), seaSurfH );
#ifdef USE_ENVMAP
		// The baked sky adds a little of its glow round the sun.
		seaSky = mix( seaSky, radiance, 0.12 );
#endif
		vec3 seaBody = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
		float seaAB = diffuseColor.a;
#ifdef OPAQUE
		seaAB = 1.0;
#endif
		float seaAO = seaAB + ( 1.0 - seaAB ) * seaF;
		// The water's own colour stays under the glow's threshold (see look.ts): only the glints bloom.
		vec3 seaLit = min( seaBody + uSeaSunCol * vec3( 0.03, 0.16, 0.13 ) * seaBack, vec3( 0.9 ) );
		vec3 seaOut = seaLit * seaAB * ( 1.0 - seaF ) + seaSky * seaF + seaGlint;
		vec3 seaC = seaOut / max( seaAO, 0.001 );
		// Foam stays just under the glow's threshold (see look.ts), so its lines stay crisp instead of haloing.
		seaC = mix( seaC, min( seaC, vec3( 0.96 ) ), seaFoamK );
		// The swells' faces toward you lie darker and their backs lighter, so the open sea reads as rolling water.
		vec2 seaToCam = normalize( cameraPosition.xz - vSeaW.xz );
		float seaFace = clamp( - dot( seaRowsG, seaToCam ) * 6.0, -1.0, 1.0 ) * ( 1.0 - seaFoamK );
		seaC *= 1.0 - 0.36 * max( seaFace, 0.0 ) + 0.18 * max( - seaFace, 0.0 );
		// The sun catches the crests' tops, a bright, green-lit line along each swell.
		seaC += uSeaSunCol * vec3( 0.014, 0.04, 0.036 ) * smoothstep( 0.6, 0.95, seaRowsH ) * seaOpen * ( 1.0 - seaFoamK ) * ( 1.0 - 0.7 * seaRoughK );
		// Toward its far edge the sea melts into the air's haze, as a far sea does, instead of staying vivid to the end.
		seaC = mix( seaC, uSeaHaze, vSeaHaze * ${HAZE_AMOUNT.toFixed(2)} );
		gl_FragColor = vec4( seaC, seaAO );
	}
#else
	{
		// Toon water mirrors the sky too, more at a glance across it; the reflection covers what's under it. Its ripples
		// tip the mirror, close by; far off they grow too small to see and the water softens.
		vec3 seaV = normalize( cameraPosition - vSeaW );
		vec2 seaTip = seaRowsG + seaRip * mix( 1.0, 0.07, smoothstep( 6.0, 48.0, length( vViewPosition ) ) );
		vec3 seaN = seaOnGlobe( normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz - vec3( seaTip.x, 0.0, seaTip.y ) ) );
		float seaF = ( 0.02 + 0.98 * pow( 1.0 - clamp( max( dot( seaN, seaV ), 0.1 ), 0.0, 1.0 ), 5.0 ) ) * ( 1.0 - seaFoamK );
		seaF = min( seaF, 0.85 );
		vec3 seaR = reflect( - seaV, seaN );
		outgoingLight = mix( outgoingLight, waterSky( seaR, uSeaSky, uSeaZenith ), seaF );
		diffuseColor.a += ( 1.0 - diffuseColor.a ) * seaF;
		// The swells' faces toward you darker, their backs lighter (see the rich water's).
		float seaFace = clamp( - dot( seaRowsG, normalize( cameraPosition.xz - vSeaW.xz ) ) * 6.0, -1.0, 1.0 ) * ( 1.0 - seaFoamK );
		outgoingLight *= 1.0 - 0.3 * max( seaFace, 0.0 ) + 0.15 * max( - seaFace, 0.0 );
		// The sun on it: a soft shine along its path over the water, and sharp sparkles in it, most along the crests.
		float seaRL = max( dot( seaR, uSeaSun ), 0.0 );
		float seaShine = pow( seaRL, 28.0 ) * 0.08;
		// (Under clouds the sun is too soft to spark: they go faster than the shine.)
		float seaSpark = uSeaGlint * smoothstep( 0.988, 0.997, seaRL ) * ( 0.4 + 0.6 * smoothstep( 0.15, 0.6, seaRowsH ) );
		outgoingLight += ( uSeaSunCol * seaShine + mix( vec3( dot( uSeaSunCol, vec3( 0.3, 0.59, 0.11 ) ) ), uSeaSunCol, 0.4 ) * seaSpark ) * uSeaGlint * ( 1.0 - seaFoamK );
		diffuseColor.a = max( diffuseColor.a, seaSpark * uSeaGlint );
		// Toward its far edge the sea melts into the air's haze (see the rich water's).
		outgoingLight = mix( outgoingLight, uSeaHaze, vSeaHaze * ${HAZE_AMOUNT.toFixed(2)} );
	}
	#include <opaque_fragment>
#endif`,
      );
  };
  for (const m of [mat, ...also]) {
    if (rich) m.defines = { ...(m.defines ?? {}), SEA_RICH: "" };
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => (rich ? "sea-rich" : "sea") + (tide ? "-tide" : "");
    m.needsUpdate = true;
  }
  return { time: u.uSeaTime, ...(tide ? { tide: stands } : {}) };
}

export interface LavaLook {
  /** Molten lava at its hottest, its everyday glow, and the crust that cools on it. */
  hot: string;
  glow: string;
  crust: string;
}

/**
 * Make `mat` (the lava's toon material) into a sea of lava: dark plates of cooled crust drifting on it, split by cracks
 * that glow (two sizes, the fine ones inside the plates), molten pools welling up between, and the crust breaking up
 * hot and bright where the lava laps the rock, with a white-hot line at the shore. The glow breathes with the
 * material's emissive intensity (world.ts pulses it). `depth` is the same baked image the sea uses.
 */
export function lavaMaterial(mat: THREE.MeshToonMaterial, depth: SeaDepth, look: LavaLook): SeaUniforms {
  const u = {
    uLavaTime: { value: 0 },
    uLavaDepth: { value: depth.texture },
    uLavaBox: { value: depth.box },
    uLavaHot: { value: new THREE.Color(look.hot) },
    uLavaGlow: { value: new THREE.Color(look.glow) },
    uLavaCrust: { value: new THREE.Color(look.crust) },
    uLavaCells: { value: causticTexture() },
    uLavaWaves: { value: waveTexture() },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLavaW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvLavaW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vLavaW;
uniform float uLavaTime;
uniform sampler2D uLavaDepth;
uniform vec4 uLavaBox;
uniform vec3 uLavaHot;
uniform vec3 uLavaGlow;
uniform vec3 uLavaCrust;
uniform sampler2D uLavaCells;
uniform sampler2D uLavaWaves;
// How much of the lava here glows, and how brightly.
float lavaHeat;`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		vec2 lavaP = vLavaW.xz;
		// Meters from the rock across the lava (see bakeDepth's shore distance).
		float lavaShore = texture2D( uLavaDepth, ( lavaP - uLavaBox.xy ) / uLavaBox.zw ).g * ${SHORE_FAR.toFixed(1)};
		float lavaDist = length( vViewPosition );
		// Cool and hot zones drifting with the flow: big dark rafts with hairline seams where it's cool, broken crust and
		// open molten channels where it's hot.
		float lavaZone = smoothstep( 0.25, 0.7, texture2D( uLavaWaves, lavaP * 0.006 - vec2( 0.0012, 0.0005 ) * uLavaTime ).a );
		// The crust drifts slowly along the flow (cells drawn out along it); big plates and finer cracks within them,
		// a little warped so no cell is a polygon.
		vec2 lavaF = vec2( lavaP.x * 0.62, lavaP.y );
		vec2 lavaWarp = ( texture2D( uLavaWaves, lavaP * 0.02 + uLavaTime * 0.002 ).rg - 0.5 ) * 0.9;
		float lavaBig = texture2D( uLavaCells, lavaF * 0.035 + lavaWarp * 0.08 + vec2( 0.0021, 0.0013 ) * uLavaTime ).r;
		float lavaFine = texture2D( uLavaCells, mat2( 0.8, -0.6, 0.6, 0.8 ) * lavaF * 0.11 + lavaWarp * 0.15 - vec2( 0.0017, 0.0026 ) * uLavaTime ).r;
		// Seams: thin and tight where it's cool, wider where it's hot; the fine cracks fade out with distance.
		float lavaSeam = smoothstep( mix( 0.72, 0.45, lavaZone ), 0.97, lavaBig );
		float lavaFineSeam = smoothstep( mix( 0.8, 0.6, lavaZone ), 0.98, lavaFine ) * 0.5 * ( 1.0 - smoothstep( 25.0, 110.0, lavaDist ) );
		// Molten pools welling up in the hot zones, and the crust melting away right at the rock.
		float lavaPool = smoothstep( 0.6, 0.85, texture2D( uLavaWaves, lavaP * 0.012 - vec2( 0.003, 0.001 ) * uLavaTime ).a ) * lavaZone;
		float lavaNear = 1.0 - smoothstep( 0.3, 2.2, lavaShore );
		float lavaCrack = max( lavaSeam, lavaFineSeam );
		float lavaMolten = max( lavaPool, lavaNear * 0.8 );
		lavaHeat = max( lavaCrack, lavaMolten );
		// Crust: dark rock, a touch warmer where it's thin; molten: the lava's own hot colour.
		float lavaGrain = texture2D( uLavaWaves, lavaP * 0.3 ).a;
		// Near-black basalt, a little warmer at the edges of the plates where the glow lights them from below.
		vec3 lavaRock = uLavaCrust * ( 0.45 + 0.35 * lavaGrain ) + uLavaGlow * 0.08 * smoothstep( 0.3, 0.7, lavaBig );
		diffuseColor.rgb = mix( lavaRock, uLavaHot, lavaMolten );
		// The white-hot line where the lava laps the rock.
		float lavaRim = 1.0 - smoothstep( 0.0, 0.45, lavaShore );
		lavaHeat = max( lavaHeat, lavaRim );
	}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
	{
		// The glow: cracks and pools shine on their own (past the glow's threshold at High, so they bloom), brightest
		// where hottest, breathing with the material's pulse.
		float lavaPulse = emissive.r;
		float lavaBreath = 0.85 + 0.15 * sin( uLavaTime * 1.3 + vLavaW.x * 0.07 + vLavaW.z * 0.05 );
		vec3 lavaCol = mix( uLavaGlow, uLavaHot * 1.5, smoothstep( 0.45, 0.95, lavaHeat ) );
		totalEmissiveRadiance = lavaCol * pow( lavaHeat, 1.5 ) * 3.2 * lavaPulse * lavaBreath;
	}`,
      );
  };
  mat.customProgramCacheKey = () => "lava";
  mat.needsUpdate = true;
  return { time: u.uLavaTime };
}

/** The ground's shader extras: x is time, y is how wet the rain has made it. */
export interface GroundUniforms {
  time: THREE.IUniform<number>;
  wet: THREE.IUniform<number>;
  /** The sea's level (m), on a map with a tide. */
  level?: THREE.IUniform<number>;
}

/**
 * Wet sand above the waterline that comes and goes with the lapping, and a wet sheen in rain. With `sun` (the sun's
 * linear light, High), the sun's light also ripples over the sea floor under the shallows.
 */
export function wetGround(mat: THREE.MeshToonMaterial, wet: number, sun: THREE.Color | null = null, water: string | null = null, sky: string | null = null, tide = false): GroundUniforms {
  // Heights over the sea: with no tide it always stands at 0.
  const Y = tide ? "( vGWorld.y - uGLevel )" : "vGWorld.y";
  const level: THREE.IUniform<number> = { value: 0 };
  const u = {
    ...(tide ? { uGLevel: level } : {}),
    uGWater: { value: new THREE.Color(water ?? "#5fd3d6") },
    uGSky: { value: new THREE.Color(sky ?? "#d9f1ff") },
    uGTime: { value: 0 },
    uGWet: { value: wet },
    uGSun: { value: SUN_DIR.clone() },
    uGSunCol: { value: sun?.clone() ?? new THREE.Color(0, 0, 0) },
    uGCaustic: { value: sun ? causticTexture() : null },
  };
  if (sun) mat.defines = { ...(mat.defines ?? {}), G_CAUSTICS: "" };
  if (water) mat.defines = { ...(mat.defines ?? {}), G_WATER: "" };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvGWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vGWorld;\nuniform float uGTime;\nuniform float uGWet;\nuniform vec3 uGSun;\nuniform vec3 uGWater;\nuniform vec3 uGSky;\n" + (tide ? "uniform float uGLevel;\n" : "") + SWASH + "\n#ifdef G_CAUSTICS\nuniform vec3 uGSunCol;\nuniform sampler2D uGCaustic;\n#endif",
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	// The beach meets the surf (see SWASH): each wave runs a thin sheet of water up the sand in a rush, foam at its
	// front, then lets it drain back slowly through a web of froth. The sand it reached stays wet: darker, and shining.
	float gSheen = 0.0;
	float gShore = 0.0;
	diffuseColor.rgb *= 1.0 - 0.18 * uGWet;
	// Only the strip of beach the surf can reach pays for it.
	if ( ${Y} > -0.5 && ${Y} < 0.6 ) {
		// Height over the water, which bobs a little (see World.update).
		float gY = ${Y} - 0.05 * sin( uGTime * 0.9 );
		float gU = swashAt( vGWorld.xz, uGTime );
		float gRun = swashRun( gU );
		// The run-up reaches in uneven tongues along the beach, higher with the bigger sets.
		float gTongue = 0.5 + 0.2 * sin( vGWorld.x * 0.9 + vGWorld.z * 0.5 + 1.3 * sin( vGWorld.z * 0.35 ) ) + 0.2 * sin( vGWorld.z * 1.1 - vGWorld.x * 0.37 ) + 0.1 * sin( vGWorld.x * 2.6 + vGWorld.z * 1.9 );
		float gReach = 0.03 + ( 0.06 + 0.2 * swashSet( vGWorld.xz, uGTime ) ) * ( 0.6 + 0.8 * gTongue );
		float gTop = gReach * gRun;
		gShore = ( 1.0 - smoothstep( gReach - 0.02, gReach + 0.07, gY ) ) * smoothstep( -0.45, -0.05, gY );
		diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.66, 0.71 ), gShore * ( 1.0 - 0.5 * uGWet ) );
		// Froth: soft blobs of foam from half a meter down to a hand across, drifting with the water.
		vec2 gP = vGWorld.xz + vec2( 0.12, 0.05 ) * uGTime;
		float gCell = 0.5 + 0.3 * sin( gP.x * 4.1 + 1.7 * sin( gP.y * 3.3 + 1.1 ) ) * sin( gP.y * 4.7 - 1.3 * sin( gP.x * 2.9 ) ) + 0.2 * sin( gP.x * 9.7 + 1.9 * sin( gP.y * 7.1 ) ) * sin( gP.y * 8.9 + 1.6 * sin( gP.x * 6.3 ) );
		float gIs = step( 0.001, gRun );
		float gSheet = ( 1.0 - smoothstep( gTop - 0.02, gTop, gY ) ) * smoothstep( -0.04, 0.0, gY ) * gIs;
		// Foam: a thick line riding up on the front, thinning as it drains, and froth left webbed on the sheet behind.
		float gRush = 1.0 - smoothstep( 0.12, 0.3, gU );
		float gEdge = gTop - gY + ( gCell - 0.4 ) * 0.02;
		float gFoam = smoothstep( -0.012, 0.004, gEdge ) * ( 1.0 - smoothstep( 0.015 + 0.035 * gRush, 0.035 + 0.075 * gRush, gEdge ) ) * smoothstep( 0.2, 0.4, gCell + 0.3 * gRush );
		float gFroth = gSheet * smoothstep( 0.45, 0.75, gCell + 0.3 * gRush ) * ( 1.0 - smoothstep( 0.22, 0.5, gU ) ) * 0.8;
		diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ( 0.7 + 0.35 * uGWater ), gSheet * 0.7 );
		// White against the gold of the sun on the sand. It's gone by the time the water has half drained away: what's left
		// is wet sand, not scraps of white.
		// The foam at the water's edge laps a hand or two up the sand in lobes, so the sea doesn't end in a clean arc.
		float gRim = smoothstep( 0.0, 0.012, 0.062 * ( gCell - 0.22 ) - gY );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.98, 1.03, 1.08 ), clamp( gFoam * ( 1.0 - smoothstep( 0.18, 0.48, gU ) ) + gFroth, 0.0, 1.0 ) * gIs * step( -0.02, gY ) * 0.9 );
		// (As white as the foam on the water beside it, which lies level and catches more of the sun than a beach in shade.)
#ifdef G_CAUSTICS
		vec3 gRimC = vec3( 1.04, 1.06, 1.08 );
#else
		vec3 gRimC = vec3( 1.4, 1.36, 1.3 );
#endif
		diffuseColor.rgb = mix( diffuseColor.rgb, gRimC, gRim * step( -0.06, gY ) * 0.92 );
		gSheen = gSheet;
	}
#ifdef G_WATER
	{
		// Seen through the water, the sea floor takes on its colour and darkens the deeper it lies.
		float gA = smoothstep( 0.0, 2.2, - ${Y} );
		diffuseColor.rgb *= mix( vec3( 1.0 ), uGWater * 1.1, gA * 0.65 ) * ( 1.0 - 0.18 * gA );
	}
#endif`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `{
		// Wet ground catches the sun.
		vec3 gS = normalize( ( viewMatrix * vec4( uGSun, 0.0 ) ).xyz );
		vec3 gV = normalize( vViewPosition );
		float gSpec = pow( max( dot( reflect( - gV, normal ), gS ), 0.0 ), 28.0 );
		outgoingLight += vec3( 0.35 ) * gSpec * max( max( gShore * 0.6, gSheen ), uGWet );
		// Wet sand shines with the sky, more the lower you look across it.
		float gGlance = pow( 1.0 - max( dot( normal, gV ), 0.0 ), 3.0 );
		outgoingLight = mix( outgoingLight, uGSky, clamp( gGlance * 0.5 * gShore + ( 0.12 + 0.7 * gGlance ) * gSheen, 0.0, 0.8 ) );
	}
#ifdef G_CAUSTICS
	{
		// The sun's light, focused by the waves, rippling over the sand under the shallows: two drifting webs, bright
		// only where they cross, fading out with depth.
		float gUnder = - ${Y};
		float gK = smoothstep( 0.04, 0.3, gUnder ) * ( 1.0 - smoothstep( 1.2, 4.5, gUnder ) );
		float gC1 = texture2D( uGCaustic, vGWorld.xz * 0.21 + vec2( 0.021, 0.013 ) * uGTime ).r;
		float gC2 = texture2D( uGCaustic, mat2( 0.83, -0.56, 0.56, 0.83 ) * vGWorld.xz * 0.17 - vec2( 0.017, -0.024 ) * uGTime ).r;
		outgoingLight += diffuseColor.rgb * uGSunCol * min( gC1, gC2 ) * gK * 0.18;
	}
#endif
	#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `wetground${sun ? "-caustics" : ""}${water ? "-tint" : ""}${tide ? "-tide" : ""}`;
  mat.needsUpdate = true;
  return { time: u.uGTime, wet: u.uGWet, ...(tide ? { level } : {}) };
}
