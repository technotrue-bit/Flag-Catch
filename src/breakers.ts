/**
 * The waves that break on the beaches, as real shapes: a swell that rises over the shallows, throws its crest forward
 * into a curling lip and falls into whitewater that runs up to the sand.
 *
 * Each stretch of waterline (from the sea's baked depth image, see bakeDepth) gets a ribbon, a row of cross-sections of
 * one wave side by side along the shore. The vertex shader rolls every cross-section in toward the sand on the surf's
 * shared beat (SWASH in sea.ts), so the shape, the foam the sea draws under it and the water running up the sand are
 * one wave, and blends it from SWELL to CURL to BORE as it comes. Where the shore drops away steeply, or the far bank
 * is too close for a wave to run in, there is none.
 *
 * All of an island's breakers are one mesh and one draw. The CPU only builds it; nothing moves it but the clock.
 *
 * On a map with a tide there's a set for each, on its own waterline: one sinks away as the sea starts to move, and the
 * other rises once it stands (see `up`).
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import { BEND } from "./globe";
import { DEEP, FAR_DEEP, SHORE_FAR, SHORE_UP, type SeaDepth, SWASH, WATER_LOOK, waveTexture } from "./sea";

/**
 * One wave seen from the side, from its back foot to its front: how far in front of the crest, and how high, in meters
 * for a wave a meter high. The three stages have the same points, so each turns into the next.
 */
type Side = ReadonlyArray<readonly [number, number]>;
/** Coming in over deeper water: a smooth swell. */
const SWELL: Side = [[-3.4, 0], [-2.6, 0.045], [-1.95, 0.16], [-1.4, 0.36], [-0.9, 0.62], [-0.5, 0.84], [-0.2, 0.965], [0, 1], [0.2, 0.965], [0.42, 0.86], [0.62, 0.72], [0.85, 0.53], [1.15, 0.3], [1.6, 0.1], [2.2, 0]];
/** Over the shallows: its crest thrown forward into a lip, over a hollow face. */
const CURL: Side = [[-3.4, 0], [-2.6, 0.06], [-1.9, 0.2], [-1.3, 0.42], [-0.8, 0.67], [-0.4, 0.87], [-0.1, 0.98], [0.2, 1], [0.5, 0.92], [0.7, 0.75], [0.5, 0.68], [0.2, 0.52], [0.14, 0.3], [0.38, 0.1], [1, 0]];
/** Broken: a tumbling heap of whitewater with a blunt front. */
const BORE: Side = [[-3, 0], [-2.3, 0.16], [-1.7, 0.34], [-1.2, 0.5], [-0.75, 0.66], [-0.35, 0.8], [0, 0.92], [0.3, 1], [0.58, 0.97], [0.8, 0.84], [0.95, 0.66], [1.06, 0.47], [1.15, 0.28], [1.25, 0.12], [1.42, 0]];
/** Points in a cross-section, and which is the crest. */
const SIDE = SWELL.length;
const CREST = 7;
/** Rows of points up through the spray over the crest. */
const SPRAY = 3;
/** How far out from the sand the waves need open water (m), and the shortest stretch of shore that gets them. */
const REACH = 13;
const MIN_LENGTH = 24;

/** A stretch of waterline, sampled evenly: points, the way out to sea at each, and how big the waves are there. */
export interface Shore {
  points: Array<{ x: number; z: number; dx: number; dz: number; size: number }>;
  closed: boolean;
  length: number;
}

/** The sea's depth and shores at one tide: high's are the image's own, low's beside them (see SeaDepth.tide). */
export function atTide(d: SeaDepth, low: boolean): Pick<SeaDepth, "box" | "grid"> {
  return low && d.tide ? { box: d.box, grid: d.tide.low } : d;
}

/** The baked depth and shore distance at a point, between samples as the GPU reads them. */
function sampler(d: Pick<SeaDepth, "box" | "grid">): (data: Float32Array, x: number, z: number) => number {
  const { cols, rows } = d.grid;
  const { x: x0, y: z0, z: w, w: l } = d.box;
  return (data, x, z) => {
    const u = Math.min(cols - 1.001, Math.max(0, ((x - x0) / w) * cols - 0.5));
    const v = Math.min(rows - 1.001, Math.max(0, ((z - z0) / l) * rows - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const at = (a: number, b: number): number => {
      const n = data[b * cols + a];
      return Number.isFinite(n) ? n : 1e3;
    };
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  };
}

/** The waterlines in the baked depth, as chains of points where it crosses zero (marching squares). */
function waterlines(d: Pick<SeaDepth, "box" | "grid">): Array<{ pts: Array<[number, number]>; closed: boolean }> {
  const { cols, rows, depth } = d.grid;
  const { x: x0, y: z0, z: w, w: l } = d.box;
  const at = (i: number, j: number): number => depth[j * cols + i];
  // Each crossing is named by the grid edge it lies on, so neighboring cells share it: even for across, odd for along.
  const place = new Map<number, [number, number]>();
  const edge = (i: number, j: number, down: boolean): number => {
    const id = (j * cols + i) * 2 + (down ? 1 : 0);
    if (!place.has(id)) {
      const a = at(i, j);
      const b = down ? at(i, j + 1) : at(i + 1, j);
      const t = a / (a - b);
      place.set(id, [x0 + ((i + 0.5 + (down ? 0 : t)) / cols) * w, z0 + ((j + 0.5 + (down ? t : 0)) / rows) * l]);
    }
    return id;
  };
  const links = new Map<number, number[]>();
  const join = (a: number, b: number): void => {
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      const n = links.get(p);
      if (n) n.push(q);
      else links.set(p, [q]);
    }
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const w0 = at(i, j) > 0;
      const w1 = at(i + 1, j) > 0;
      const w2 = at(i + 1, j + 1) > 0;
      const w3 = at(i, j + 1) > 0;
      if (w0 === w1 && w1 === w2 && w2 === w3) continue;
      const cut: number[] = [];
      if (w0 !== w1) cut.push(edge(i, j, false));
      if (w1 !== w2) cut.push(edge(i + 1, j, true));
      if (w2 !== w3) cut.push(edge(i, j + 1, false));
      if (w3 !== w0) cut.push(edge(i, j, true));
      if (cut.length === 2) join(cut[0], cut[1]);
      else if (cut.length === 4) {
        // Two corners touch: keep the water joined between them.
        const mid = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 > 0;
        const [a, b, c, e] = cut;
        if (mid === w0) {
          join(a, b);
          join(c, e);
        } else {
          join(e, a);
          join(b, c);
        }
      }
    }
  }
  const used = new Set<number>();
  const chains: Array<{ pts: Array<[number, number]>; closed: boolean }> = [];
  const walk = (start: number): { ids: number[]; closed: boolean } => {
    const ids = [start];
    used.add(start);
    let here = start;
    for (;;) {
      const next = links.get(here)?.find((n) => !used.has(n));
      if (next === undefined) break;
      used.add(next);
      ids.push(next);
      here = next;
    }
    return { ids, closed: ids.length > 2 && !!links.get(here)?.includes(start) };
  };
  // Open chains from their ends first, then the loops.
  for (const [id, n] of links) if (n.length === 1 && !used.has(id)) chains.push(toPoints(walk(id)));
  for (const id of links.keys()) if (!used.has(id)) chains.push(toPoints(walk(id)));
  return chains;

  function toPoints(c: { ids: number[]; closed: boolean }): { pts: Array<[number, number]>; closed: boolean } {
    return { pts: c.ids.map((id) => place.get(id)!), closed: c.closed };
  }
}

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * The stretches of shore the waves break on, sampled about every `step` meters. `sheltered` says where they don't come
 * at all (0) and where they do (1): not up a channel.
 */
export function shores(d: Pick<SeaDepth, "box" | "grid">, step = 1.5, sheltered: ((x: number, z: number) => number) | null = null): Shore[] {
  const read = sampler(d);
  const { depth, shore } = d.grid;
  const out: Shore[] = [];
  for (const line of waterlines(d)) {
    const src = line.closed ? [...line.pts, line.pts[0]] : line.pts;
    const run = [0];
    for (let i = 1; i < src.length; i++) run.push(run[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
    const length = run[run.length - 1];
    if (length < MIN_LENGTH) continue;
    const n = Math.max(8, Math.round(length / step));
    const count = line.closed ? n : n + 1;
    const pts: Shore["points"] = [];
    let k = 0;
    for (let i = 0; i < count; i++) {
      const s = (i / n) * length;
      while (k < run.length - 2 && run[k + 1] < s) k++;
      const t = (s - run[k]) / Math.max(1e-6, run[k + 1] - run[k]);
      const x = src[k][0] + (src[k + 1][0] - src[k][0]) * t;
      const z = src[k][1] + (src[k + 1][1] - src[k][1]) * t;
      // Out to sea is the way the water deepens.
      const gx = read(depth, x + 1.5, z) - read(depth, x - 1.5, z);
      const gz = read(depth, x, z + 1.5) - read(depth, x, z - 1.5);
      const g = Math.hypot(gx, gz) || 1;
      pts.push({ x, z, dx: gx / g, dz: gz / g, size: 1 });
    }
    // The way out, evened along the shore so the crest bends smoothly round headlands and bays.
    const near = (i: number, o: number): number => (line.closed ? (i + o + count) % count : Math.min(count - 1, Math.max(0, i + o)));
    const even = (of: (p: Shore["points"][number]) => number, reach: number): number[] =>
      pts.map((_, i) => {
        let a = 0;
        for (let o = -reach; o <= reach; o++) a += of(pts[near(i, o)]);
        return a / (reach * 2 + 1);
      });
    const wide = Math.max(1, Math.round(6 / step));
    const ex = even((p) => p.dx, wide);
    const ez = even((p) => p.dz, wide);
    pts.forEach((p, i) => {
      const g = Math.hypot(ex[i], ez[i]) || 1;
      p.dx = ex[i] / g;
      p.dz = ez[i] / g;
    });
    // A loop with its water inside is a pond or a pool, not an island's shore: no surf there.
    if (line.closed) {
      let area = 0;
      let facing = 0;
      pts.forEach((p, i) => {
        const q = pts[near(i, 1)];
        area += p.x * q.z - q.x * p.z;
        facing += p.dx * (q.z - p.z) - p.dz * (q.x - p.x);
      });
      if (area * facing < 0) continue;
    }
    pts.forEach((p, i) => {
      const at = (m: number): number => read(depth, p.x + p.dx * m, p.z + p.dz * m);
      // Gently shelving, and open water all the way out to where the waves start.
      const shelf = 1 - smooth(1.4, 3, at(4));
      const open = smooth(0.05, 0.3, Math.min(at(3), at(6), at(9), at(REACH))) * smooth(0.6, 0.85, read(shore, p.x + p.dx * 10, p.z + p.dz * 10) / 10);
      // Inside a tight bay the crest would fold over itself out where it starts: none there.
      const a = pts[near(i, -1)];
      const b = pts[near(i, 1)];
      const along = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const spread = ((b.dx - a.dx) * (b.x - a.x) + (b.dz - a.dz) * (b.z - a.z)) / (along * along);
      p.size = shelf * open * smooth(0.25, 0.6, 1 + spread * 9) * (sheltered ? sheltered(p.x, p.z) : 1);
    });
    const sizes = even((p) => p.size, Math.max(1, Math.round(4.5 / step)));
    pts.forEach((p, i) => (p.size = sizes[i] * (line.closed ? 1 : smooth(0, 4, Math.min(i, count - 1 - i) * step))));
    if (pts.some((p) => p.size > 0.05)) out.push({ points: pts, closed: line.closed, length });
  }
  return out;
}

let froth: THREE.DataTexture | null = null;
/**
 * Meters along the shore after which everything below that varies with them repeats, so a wave right round an island
 * joins up: the froth is read at multiples of 1/100 a meter, and the sines make `cycles` whole turns in that length.
 */
const REPEAT = 100;
const cycles = (n: number): string => ((n * 2 * Math.PI) / REPEAT).toFixed(5);

/**
 * Froth, in a tiling image: heaps of bubbles in three sizes, each a little dome. Red and green are its slope across and
 * along (0.5 is flat), alpha how high it stands (0 its lowest hollow, 1 its highest dome, spread evenly between). Built
 * once, the first time a wave asks for it.
 */
export function frothTexture(N = 128): THREE.DataTexture {
  if (froth && froth.image.width === N) return froth;
  const h = new Float32Array(N * N);
  // Bubbles across, how far each size stands out, and a seed for where they sit (the same every visit).
  for (const [cells, amp, seed] of [
    [7, 0.5, 3],
    [15, 0.32, 7],
    [31, 0.18, 13],
  ]) {
    const domes = new Float32Array(N * N);
    const grid = N / cells;
    const spot = (k: number): number => {
      const v = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let k = 0; k < cells * cells; k++) {
      // One bubble in each cell of a grid, off its middle by chance: raise what lies under its dome.
      const cx = ((k % cells) + spot(k * 3)) * grid;
      const cy = (Math.floor(k / cells) + spot(k * 3 + 1)) * grid;
      const r = (0.6 + 0.38 * spot(k * 3 + 2)) * grid;
      for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
        for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
          const up = r * r - (x - cx) ** 2 - (y - cy) ** 2;
          const at = ((y + N) % N) * N + ((x + N) % N);
          if (up > domes[at]) domes[at] = up;
        }
      }
    }
    for (let k = 0; k < h.length; k++) h[k] += (Math.sqrt(domes[k]) / (0.98 * grid)) * amp;
  }
  const data = new Uint8Array(N * N * 4);
  const at = (x: number, y: number): number => h[((y + N) % N) * N + ((x + N) % N)];
  // Its height is stored as its rank, so foam covering, say, a third of the water shows its highest third.
  const rank = Float32Array.from(h).sort();
  const share = (v: number): number => {
    let lo = 0;
    let hi = rank.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rank[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo / (rank.length - 1);
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      data[k] = Math.round(Math.min(1, Math.max(0, 0.5 + (at(x + 1, y) - at(x - 1, y)) * 2.4)) * 255);
      data[k + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (at(x, y + 1) - at(x, y - 1)) * 2.4)) * 255);
      data[k + 2] = 128;
      data[k + 3] = Math.round(Math.min(1, share(h[y * N + x])) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  froth = tex;
  return tex;
}

/** The wave's vertex shader. `at` is which tide its set belongs to, on a map with one; without, its text has nothing of the tide in it. */
const vertexShader = (at: "low" | "high" | null): string => /* glsl */ `
#include <fog_pars_vertex>
attribute vec2 aOut;
// How big the waves are here (0 to 1), which point of the cross-section, and meters along the shore.
attribute vec3 aAt;
uniform float uTime;
uniform float uRough;${at ? "\n// How far up the waves stand: they sink away as the tide starts to run.\nuniform float uUp;" : ""}
uniform sampler2D uDepth;
uniform vec4 uBox;
// The three stages of the wave from the side: forward, up, and which way its side runs there.
uniform vec4 uSwell[${SIDE}];
uniform vec4 uCurl[${SIDE}];
uniform vec4 uBore[${SIDE}];
// Meters along its side from the crest.
uniform float uArc[${SIDE}];
varying vec3 vN;
varying vec3 vW;
// Where on its side (see SIDE), how high there (0 to 1), how far it has curled over, how far it has fallen, and its height.
varying float vJ;
varying float vUp;
varying float vCurl;
varying float vFall;
varying float vTall;
// Meters of water under it.
varying float vDeep;
// Along the shore, and along its side from the crest (m).
varying vec2 vOn;
// Up through the spray over the crest, 0 to 1; below 0 on the wave itself.
varying float vSpray;
// The foam runs thick here (1), thin there (0).
varying float vHeap;
${SWASH}
// Meters of water at p, and meters from it to the waterline (see bakeDepth).
vec2 bakedAt(vec2 p) {
  return texture2D(uDepth, (p - uBox.xy) / uBox.zw).${at === "low" ? "rb" : "rg"} * vec2(${(FAR_DEEP + SHORE_UP).toFixed(1)}, ${SHORE_FAR.toFixed(1)}) - vec2(${SHORE_UP.toFixed(1)}${at === "low" ? " + DROP" : ""}, 0.0);
}
void main() {
  // The spray's rows stand on the crest.
  vSpray = aAt.y > ${SIDE}.0 - 0.5 ? (aAt.y - ${SIDE}.0) / ${SPRAY - 1}.0 : -1.0;
  int j = vSpray < 0.0 ? int(aAt.y + 0.5) : ${CREST};
  vec2 base = position.xz;
  vec2 drift = vec2(0.11, 0.07);
  // Which wave is coming in here on SWASH's beat, and how far out its crest is: 1 as it starts to rise, 0 as it
  // reaches the sand; then in meters.
  float beat = (1.1708 - uTime * 0.8 - dot(base, drift)) / 6.2832;
  float wave = floor(beat);
  float ph = beat - wave;
  float s = ph * 6.2832 / (0.5 + dot(aOut, drift));
  // Each wave has its own peaks along the shore. They stand high and break sooner; between them it sinks to low shoulders,
  // so it never runs along the beach as one even roll.
  float peak = 0.5 + 0.3 * sin(dot(base, vec2(0.17, 0.21)) + wave * 2.4) + 0.2 * sin(dot(base, vec2(-0.26, 0.19)) + wave * 4.1);
  float uneven = sin(dot(base, vec2(0.23, 0.17)) + 1.3 + wave) + 0.6 * sin(dot(base, vec2(-0.31, 0.42)) + wave * 1.4);
  float stage = s + 0.9 * uneven - 3.0 * (peak - 0.5);
  float size = ${at ? "uUp * " : ""}aAt.x * (0.4 + 0.6 * swashSet(base + aOut * s, uTime)) * (0.3 + 0.85 * smoothstep(0.1, 0.8, peak)) * (1.0 - smoothstep(0.5, 1.0, ph)) * smoothstep(0.2, 2.2, s);
  vFall = 1.0 - smoothstep(1.4, 4.2, stage);
  vCurl = (1.0 - smoothstep(4.8, 8.5, stage)) * smoothstep(0.15, 0.5, size);
  float tall = size * (1.15 + 0.35 * uRough) * (1.0 - 0.42 * vFall);
  float wide = 0.5 + 0.55 * tall;
  // The sea counts its waves by the true distance to the waterline: the crest goes where the sea draws it.
  vec2 crest = base + aOut * s;
  crest += aOut * (clamp(s - bakedAt(crest).y, -2.0, 2.0) + 0.25 * uneven);
  vec4 a = mix(mix(uSwell[j], uCurl[j], vCurl), uBore[j], vFall);
  // Toward the horizon (see swellFar in sea.ts) they sink into the sea: seen edge-on there, they'd be a dashed line.
  tall *= 1.0 - smoothstep(0.55, 0.9, length(crest - cameraPosition.xz) / sqrt(max(cameraPosition.y, 2.0) / ${BEND.toFixed(6)}));
  // Whitewater tumbles in heaps.
  float heap = sin(dot(base, vec2(1.7, 1.1)) + uTime * 1.3) + sin(dot(base, vec2(-1.2, 1.9)) - uTime * 1.7);
  tall *= 1.0 + 0.11 * vFall * heap;
  a.x += 0.16 * vFall * heap * step(${CREST}.0, float(j));
  // The lip reaches further here, less there.
  if (j > ${CREST} && j < ${CREST + 4}) a.xy += vCurl * (1.0 - vFall) * vec2(0.09, -0.05) * (sin(aAt.z * ${cycles(9)}) + sin(aAt.z * ${cycles(14)} + 1.0));
  // Spray torn off the lip hangs over the crest and blows back.
  a.xy += vSpray < 0.0 ? vec2(0.0) : vec2(0.45 - 1.1 * vSpray, 0.62 * vSpray - 0.12);
  vec2 at = crest - aOut * a.x * wide;
  vec4 world = modelMatrix * vec4(at.x, a.y * tall, at.y, 1.0);
  vN = vec3(aOut.x * a.w * tall, a.z * wide, aOut.y * a.w * tall);
  vJ = float(j);
  vUp = a.y;
  vTall = tall;
  vDeep = bakedAt(at).x;
  vOn = vec2(aAt.z, uArc[j] * wide + max(vSpray, 0.0));
  vHeap = 0.5 + 0.25 * sin(aAt.z * ${cycles(8)}) + 0.25 * sin(aAt.z * ${cycles(13)} + 2.0);
  vW = world.xyz;
  // Dipped with the globe (see globe.ts), as the sea is.
  vec2 off = world.xz - cameraPosition.xz;
  world.y -= ${BEND.toFixed(6)} * dot(off, off);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  // No wave here now: not drawn at all.
  if (tall < 0.03) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uRough;
uniform vec3 uSun;
// The sun's light on a side facing it, and the sky's.
uniform vec3 uSunLight;
uniform vec3 uSkyLight;
// How soon a side turning toward the sun is fully lit (below High the sea is toon, lit in steps).
uniform float uToon;
// How strongly the sun glints on the water (less under clouds).
uniform float uGlint;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uZenith;
uniform sampler2D uFroth;
uniform sampler2D uWaves;
varying vec3 vN;
varying vec3 vW;
varying float vJ;
varying float vUp;
varying float vCurl;
varying float vFall;
varying float vTall;
varying float vDeep;
varying vec2 vOn;
varying float vSpray;
varying float vHeap;
#include <fog_pars_fragment>
${WATER_LOOK}
// The light on a side facing n: mostly its brightness and little of its colour, so water stays blue in a gold sun. From
// below comes the sky's light again, off the sea round it.
vec3 lightOn(vec3 n) {
  vec3 l = uSunLight * min(max(dot(n, uSun), 0.0) * uToon, 1.0) + uSkyLight * (0.85 + 0.15 * n.y);
  return mix(vec3(dot(l, vec3(0.3, 0.59, 0.11))), l, 0.35);
}
void main() {
  vec3 v = normalize(cameraPosition - vW);
  vec3 side = normalize(vN);
  float rough = clamp((uRough - 0.3) / 0.7, 0.0, 1.0);
  float front = smoothstep(6.0, 7.6, vJ);
  float face = smoothstep(8.8, 9.8, vJ);
  // What white is lit to here: white at noon, and the hour's colour after it, blue under the moon, rosy at sunset.
  vec3 hour = uSunLight * 0.4 + uSkyLight * 1.6;
  hour = dot(uSunLight * 0.65 + uSkyLight, vec3(0.3, 0.59, 0.11)) * 1.18 * mix(vec3(1.0), hour / max(dot(hour, vec3(0.3, 0.59, 0.11)), 0.001), 0.75);
  // The froth tumbles down its front as it goes; behind the crest it's left lying on the water.
  vec2 roll = vec2(vOn.x, vOn.y - uTime * 1.3);
  vec4 ride = texture2D(uFroth, roll * vec2(0.26, 0.2));
  if (vSpray > -0.5) {
    // Spray: a mist of droplets, thickest where the lip is thrown over; once it has fallen, a ragged brim of froth.
    float mist = texture2D(uFroth, vec2(vOn.x * 0.31 + uTime * 0.09, vSpray * 0.35 - uTime * 0.35)).a * 0.6 + ride.a * 0.4;
    float blown = 0.6 * vCurl * smoothstep(0.35, 0.8, vTall) * (1.0 - vSpray) * smoothstep(0.35 + 0.5 * vSpray, 1.0, mist) * smoothstep(0.0, 0.25, vSpray + 0.05);
    float brim = vFall * smoothstep(0.12, 0.3, vTall) * smoothstep(0.0, 0.35, ride.a * 0.8 + 0.1 * vHeap - 0.25 - 1.3 * vSpray) * smoothstep(0.02, 0.22, vSpray);
    float a = max(blown, 0.85 * brim);
    if (a < 0.02) discard;
    gl_FragColor = vec4(min(mix(vec3(0.8, 0.9, 0.96), vec3(1.0), ride.a) * hour, vec3(0.95)), a);
    #include <fog_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec4 trail = texture2D(uFroth, vec2(vOn.x, vOn.y + uTime * 1.6) * vec2(0.37, 0.24));
  // Foam: along the lip as it curls, then all down the front as it falls, and lace left lying on its back.
  // (It breaks up into strands before the lip's own edge, which is clear water.)
  float lip = vCurl * smoothstep(mix(6.4, 3.2, vHeap), 8.0, vJ) * (1.0 - smoothstep(7.8, 9.2, vJ)) * (0.8 + 0.45 * vHeap);
  // Falling, the lip pours down the face, and churns the water white where it lands.
  float pour = mix(8.6, 14.6, smoothstep(0.0, 0.7, vFall));
  float poured = smoothstep(0.0, 0.18, vFall) * (1.0 - smoothstep(pour - 1.4, pour + 0.4, vJ)) * (0.95 + 0.3 * vHeap);
  float fallen = mix(vFall * 0.72 * smoothstep(0.8, 6.0, vJ), poured, front);
  float churn = smoothstep(0.7, 1.0, vCurl) * smoothstep(11.0, 12.7, vJ) * (1.0 - smoothstep(13.1, 14.0, vJ)) * (0.45 + 0.45 * vHeap);
  float cover = max(max(lip, fallen) * (1.0 - smoothstep(12.0, 14.0, vJ)), churn);
  float grain = ride.a;
  vec2 bump = ride.rg - 0.5;
  // The sea's own ripples run on over it.
  vec2 ripple = (texture2D(uWaves, mat2(0.8, -0.6, 0.6, 0.8) * vW.xz * 0.29 + vec2(-0.021, 0.026) * uTime).rg * 2.0 - 1.0) * mat2(0.8, -0.6, 0.6, 0.8);
#ifdef RICH
  ripple = ripple * 0.4 + (texture2D(uWaves, vW.xz * 0.11 + vec2(0.013, 0.008) * uTime).rg * 2.0 - 1.0) * 0.55;
  // Its froth has a finer grain.
  vec4 fine = texture2D(uFroth, roll * vec2(1.13, 0.9) + 0.37);
  grain = ride.a * 0.6 + fine.a * 0.4;
  bump = bump * 0.7 + (fine.rg - 0.5) * 0.5;
#else
  ripple *= 0.7;
  // (Normal borrows the finer grain from the froth behind the crest.)
  grain = ride.a * 0.6 + trail.a * 0.4;
#endif
  grain = mix(trail.a, grain, front);
  bump = mix(trail.rg - 0.5, bump, front);
  // Thin lace at its edges, thickening to solid froth.
  float over = cover + grain - 1.0;
  float thick = smoothstep(-0.05, 0.45, over);
  float foam = (0.4 * smoothstep(-0.3, 0.05, over) + 0.6 * thick) * smoothstep(0.02, 0.12, cover);
  vec3 n = normalize(side - vec3(ripple.x, 0.0, ripple.y) * 0.8);
  // The lip's underside is lit through from above and off the water below: it never goes dark.
  n = normalize(vec3(n.x, max(n.y, -0.1), n.z));
  // The water, the sea's own colour for its depth, thinning toward the crest until the light comes through it turquoise.
  float dm = max(vDeep, 0.0) + vUp * vTall;
  vec3 body = waterGloom(waterTint(uShallow, uDeep, dm, smoothstep(${DEEP.toFixed(1)}, ${FAR_DEEP.toFixed(1)}, vDeep)), rough);
  float top = smoothstep(0.4, 1.0, vUp);
  float thin = mix(0.3 * top, mix(top, smoothstep(0.3, 0.85, vUp), front), vCurl);
  body = mix(body, mix(waterAqua(uShallow), uSky, 0.18) * vec3(0.95, 0.96, 1.08), 0.75 * thin);
  // Its front stands up dark from its foot, darkest in the hollow under the lip.
  body *= 1.0 - 0.34 * face * (1.0 - smoothstep(0.0, 0.25, vUp));
  body *= 1.0 - 0.5 * vCurl * (1.0 - vFall) * smoothstep(9.2, 10.2, vJ) * (1.0 - smoothstep(11.0, 12.8, vJ));
  // Where it's thin the sun comes through it, whichever way it faces.
  // (Water is lit from inside as much as from outside: but for its curling face, it's lit nearly as the level sea it
  // rises from, or it would stand out as a dark band against the sun.)
  vec3 col = body * (lightOn(normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.3 + 0.5 * front * vCurl))) * BODY + 0.22 * thin * vCurl * dot(uSunLight, vec3(0.3, 0.59, 0.11)));
  // Water drawn up the face in long, soft streaks, and strands of it falling from the lip over the hollow.
  float strand = texture2D(uFroth, vec2(vOn.x * 0.43, vOn.y * 0.09 + uTime * 0.2)).a;
  col *= 1.0 + 0.3 * face * vCurl * (smoothstep(0.3, 0.9, strand) - 0.4);
  float falls = smoothstep(0.5, 1.0, strand) * vCurl * smoothstep(9.0, 9.5, vJ) * (1.0 - smoothstep(10.0, 11.8, vJ));
  col = mix(col, mix(waterAqua(uShallow), vec3(1.0), 0.5) * hour, 0.6 * falls);
  // With the sun behind it, it glows, most where it's thin.
  col += uSunLight * vec3(0.05, 0.3, 0.26) * (0.45 * smoothstep(0.15, 0.9, vUp) + 0.8 * thin) * pow(max(dot(-v, uSun), 0.0), 2.0);
  // The sky mirrored in it, as in the sea; less on its front once it curls, which looks down at the water.
  float glance = min(0.02 + 0.98 * pow(1.0 - clamp(dot(n, v), 0.14, 1.0), 5.0), 0.8) * (1.0 - 0.7 * vCurl * smoothstep(7.4, 9.0, vJ));
  // (A swell shows as much sky in its front as the water round it does.)
  glance = max(glance, 0.22 * (1.0 - vCurl) * face);
#ifndef RICH
  // With fewer ripples to break it up, the mirrored sky would lie along its back as a pale smear.
  glance *= 0.6;
#endif
  col = mix(col, waterSky(reflect(-v, n), uSky, uZenith), glance);
  // The froth is white, heaped up in billows: bright on top and toward the sun, a soft blue in the hollows between them
  // and down at its foot, where its own bulk shades it.
  vec3 dome = normalize(side * 0.8 - vec3(bump.x, 0.0, bump.y) * 3.2);
  float lit = mix(0.25, 1.0, smoothstep(-0.05, 0.8, vUp)) * (0.3 + 0.7 * smoothstep(0.0, 0.8, grain)) * (0.55 + 0.45 * smoothstep(-0.5, 0.7, dot(dome, uSun)));
  vec3 froth = mix(vec3(0.42, 0.66, 0.8), vec3(1.0), lit) * mix(vec3(1.0), uFoam, 0.1) * hour;
  // Under and round it the water is full of air: a milky turquoise, so the white has something to thin out into.
  col = mix(col, mix(waterAqua(uShallow), vec3(1.0), 0.42) * hour * (0.7 + 0.3 * vUp), 0.72 * smoothstep(0.1, 0.8, cover) * smoothstep(-0.9, -0.1, over));
  col = min(mix(col, froth, foam), vec3(0.95));
  // The sun's glints, as on the sea round it. (Not on its hollow face, where they'd line up in a row.)
  float ray = max(dot(reflect(-v, n), uSun), 0.0);
  float bare = uGlint * (1.0 - foam) * (1.0 - smoothstep(0.05, 0.35, cover)) * smoothstep(0.4, 1.0, vJ) * (1.0 - smoothstep(8.4, 9.4, vJ));
#ifdef RICH
  col += uSunLight * 3.1416 * bare * (pow(ray, 900.0) * 2.5 + pow(ray, 90.0) * 0.25);
#else
  col += vec3(dot(uSunLight, vec3(0.3, 0.59, 0.11)) * 3.0) * bare * uGlint * smoothstep(0.988, 0.997, ray);
#endif
  // Its feet melt into the sea it rises from, and thin water over sand stays clear.
  float solid = max(max(face * (1.0 - 0.85 * vFall * smoothstep(11.0, 12.6, vJ)), foam), 1.0 - 0.8 * exp(-1.3 * dm));
  float alpha = solid * smoothstep(0.0, 3.0, vJ) * (1.0 - smoothstep(12.8, 14.0, vJ)) * smoothstep(0.03, 0.2, vTall);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

/** The height of a cross-section `u` meters in front of its crest (0 to 1), for something riding over it. */
function heightAt(side: Side, u: number): number {
  if (u <= side[0][0] || u >= side[side.length - 1][0]) return 0;
  let j = 1;
  while (side[j][0] < u) j++;
  const [a, ya] = side[j - 1];
  const [b, yb] = side[j];
  return ya + ((yb - ya) * (u - a)) / (b - a);
}

/** A cross-section as the shader reads it: forward, up, and the way its side runs at each point. */
function sideUniform(side: Side): THREE.Vector4[] {
  return side.map(([u, y], j) => {
    const a = side[Math.max(0, j - 1)];
    const b = side[Math.min(side.length - 1, j + 1)];
    return new THREE.Vector4(u, y, b[0] - a[0], b[1] - a[1]);
  });
}

export interface BreakerLook {
  /** The sea's colours: over the sand, deep, its foam, and the sky it mirrors at the horizon and overhead. */
  shallow: string;
  deep: string;
  foam: string;
  sky: string;
  zenith: string;
  /** How rough the weather makes it, 0.3 (fair) to 1 (storm), and how strongly the sun glints on it (see SeaLook). */
  rough: number;
  glint: number;
  /** High's water: the sea's ripples run on over the waves. */
  rich: boolean;
}

/** The breaking waves of an island, one draw. Put `mesh` in the sea's own group, so it bobs with it. */
export class Breakers {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  /** Every point of the shores, and which come before and after each (-1 past an end). */
  private readonly points: Shore["points"];
  private readonly beside: Array<readonly [number, number]>;
  /** The nearest point to each 4 m square of water someone has swum in, found the first time. */
  private readonly nearest = new Map<number, number>();
  private readonly off: (x: number, z: number) => number;
  private readonly rough: number;
  /** How far up its waves stand now, 0 to 1. */
  private up = 1;

  /** `tide`: which of the two this set is, on a map with one. */
  constructor(places: Shore[], depth: SeaDepth, look: BreakerLook, tide: "low" | "high" | null = null) {
    this.points = places.flatMap((p) => p.points);
    this.beside = places.flatMap((p, k) => {
      const first = places.slice(0, k).reduce((n, q) => n + q.points.length, 0);
      const n = p.points.length;
      return p.points.map((_, i): readonly [number, number] => [
        i > 0 ? first + i - 1 : p.closed ? first + n - 1 : -1,
        i < n - 1 ? first + i + 1 : p.closed ? first : -1,
      ]);
    });
    const here = atTide(depth, tide === "low");
    const read = sampler(here);
    this.off = (x, z) => read(here.grid.shore, x, z);
    this.rough = look.rough;
    const pos: number[] = [];
    const out: number[] = [];
    const at: number[] = [];
    const index: number[] = [];
    const mist: number[] = [];
    const rowLen = SIDE + SPRAY;
    for (const place of places) {
      const first = pos.length / 3;
      const n = place.points.length;
      // A loop ends on its first point again, a whole number of the froth's image further on, so it joins unseen.
      const rows = place.closed ? n + 1 : n;
      const even = place.closed ? (Math.max(1, Math.round(place.length / REPEAT)) * REPEAT) / place.length : 1;
      for (let i = 0; i < rows; i++) {
        const p = place.points[i % n];
        const along = (place.length * i * even) / (rows - 1);
        for (let j = 0; j < rowLen; j++) {
          pos.push(p.x, 0, p.z);
          out.push(p.dx, p.dz);
          at.push(p.size, j, along);
        }
        if (i === rows - 1 || (p.size < 0.02 && place.points[(i + 1) % n].size < 0.02)) continue;
        const r0 = first + i * rowLen;
        const r1 = r0 + rowLen;
        for (let j = 0; j < rowLen - 1; j++) if (j !== SIDE - 1) (j < SIDE ? index : mist).push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1);
      }
    }
    // The spray last, over the waves it hangs on.
    for (const k of mist) index.push(k);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aOut", new THREE.Float32BufferAttribute(out, 2));
    geo.setAttribute("aAt", new THREE.Float32BufferAttribute(at, 3));
    geo.setIndex(index);
    const arc = [0];
    for (let j = 1; j < SIDE; j++) arc.push(arc[j - 1] + Math.hypot(CURL[j][0] - CURL[j - 1][0], CURL[j][1] - CURL[j - 1][1]));
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uRough: { value: look.rough },
        uSwell: { value: sideUniform(SWELL) },
        uCurl: { value: sideUniform(CURL) },
        uBore: { value: sideUniform(BORE) },
        uArc: { value: arc.map((a) => a - arc[CREST]) },
        uSun: { value: SUN_DIR.clone() },
        uSunLight: { value: new THREE.Color(0.75, 0.75, 0.7) },
        uSkyLight: { value: new THREE.Color(0.4, 0.45, 0.5) },
        uToon: { value: look.rich ? 1 : 1.7 },
        uGlint: { value: look.glint },
        uShallow: { value: new THREE.Color(look.shallow) },
        uDeep: { value: new THREE.Color(look.deep) },
        uFoam: { value: new THREE.Color(look.foam) },
        uSky: { value: new THREE.Color(look.sky) },
        uZenith: { value: new THREE.Color(look.zenith) },
      },
    ]);
    if (tide) uniforms.uUp = { value: 1 };
    uniforms.uDepth = { value: depth.texture };
    uniforms.uBox = { value: depth.box };
    uniforms.uWaves = { value: waveTexture(look.rich ? 256 : 128) };
    uniforms.uFroth = { value: frothTexture() };
    this.uniforms = uniforms;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertexShader(tide),
      fragmentShader: FRAG,
      uniforms,
      defines: { ...(look.rich ? { RICH: "", BODY: "1.15" } : { BODY: "0.95" }), ...(tide === "low" && depth.tide ? { DROP: depth.tide.drop.toFixed(3) } : {}) },
      fog: true,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = "breakers";
  }

  /** The surf's clock (the same as the sea's) and the lights on it this moment, as a matte surface takes them. `up`: see the class. */
  update(t: number, sky: THREE.HemisphereLight, sun: THREE.DirectionalLight, up = 1): void {
    const u = this.uniforms;
    this.up = up;
    this.mesh.visible = up > 0.01;
    if (!this.mesh.visible) return;
    if (u.uUp) u.uUp.value = up;
    u.uTime.value = t;
    u.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    u.uSkyLight.value.copy(sky.color).multiplyScalar(sky.intensity / Math.PI);
  }

  /**
   * How far the wave passing (x, z) at time `t` lifts what floats there (m): the shader's sums again, on a smooth hump in
   * place of the overhanging lip. A swimmer rides a little into the wave, not perched on its top.
   */
  lift(x: number, z: number, t: number): number {
    if (this.up <= 0.01) return 0;
    const d = this.off(x, z);
    if (!(d > 0 && d < REACH + 6)) return 0;
    const p = this.shoreAt(x, z);
    if (!p || p.size < 0.02) return 0;
    const TAU = 6.2832;
    const beat = (1.1708 - t * 0.8 - p.x * 0.11 - p.z * 0.07) / TAU;
    const wave = Math.floor(beat);
    const ph = beat - wave;
    const s = (ph * TAU) / (0.5 + p.dx * 0.11 + p.dz * 0.07);
    const peak = 0.5 + 0.3 * Math.sin(p.x * 0.17 + p.z * 0.21 + wave * 2.4) + 0.2 * Math.sin(p.x * -0.26 + p.z * 0.19 + wave * 4.1);
    const uneven = Math.sin(p.x * 0.23 + p.z * 0.17 + 1.3 + wave) + 0.6 * Math.sin(p.x * -0.31 + p.z * 0.42 + wave * 1.4);
    const fall = 1 - smooth(1.4, 4.2, s + 0.9 * uneven - 3 * (peak - 0.5));
    const cx = p.x + p.dx * s;
    const cz = p.z + p.dz * s;
    const set = 0.55 + 0.45 * Math.sin((t * 0.8 + cx * 0.11 + cz * 0.07) * 0.37 + cx * 0.013 - cz * 0.017);
    const size = this.up * p.size * (0.4 + 0.6 * set) * (0.3 + 0.85 * smooth(0.1, 0.8, peak)) * (1 - smooth(0.5, 1, ph)) * smooth(0.2, 2.2, s);
    const tall = size * (1.15 + 0.35 * this.rough) * (1 - 0.42 * fall);
    const u = (s + 0.25 * uneven - d) / (0.5 + 0.55 * tall);
    return 0.75 * tall * (heightAt(SWELL, u) * (1 - fall) + heightAt(BORE, u) * fall);
  }

  /** The nearest place on the shores to (x, z), between their points, or null with none in reach. */
  private shoreAt(x: number, z: number): Shore["points"][number] | null {
    const { points, beside } = this;
    if (!points.length) return null;
    const gap = (i: number, ax = x, az = z): number => (i < 0 ? Infinity : (points[i].x - ax) ** 2 + (points[i].z - az) ** 2);
    const square = Math.floor(x / 4) * 65536 + Math.floor(z / 4);
    let i = this.nearest.get(square) ?? -1;
    if (i < 0) {
      const mx = (Math.floor(x / 4) + 0.5) * 4;
      const mz = (Math.floor(z / 4) + 0.5) * 4;
      i = 0;
      for (let k = 1; k < points.length; k++) if (gap(k, mx, mz) < gap(i, mx, mz)) i = k;
      this.nearest.set(square, i);
    }
    // From the square's nearest point, along the shore to this spot's own.
    for (let on = true; on; ) {
      const [a, b] = beside[i];
      const to = gap(a) < gap(b) ? a : b;
      on = gap(to) < gap(i);
      if (on) i = to;
    }
    if (gap(i) > (REACH + 8) ** 2) return null;
    const p = points[i];
    const [a, b] = beside[i];
    const j = gap(a) < gap(b) ? a : b;
    if (j < 0) return p;
    const q = points[j];
    const k = Math.min(1, Math.max(0, ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 || 1)));
    const mix = (u: number, v: number): number => u + (v - u) * k;
    return { x: mix(p.x, q.x), z: mix(p.z, q.z), dx: mix(p.dx, q.dx), dz: mix(p.dz, q.dz), size: mix(p.size, q.size) };
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
