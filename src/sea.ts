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
 * - Wet sand: a dark band above the waterline that rises and falls with the
 *   lapping, and a wet sheen on the ground in rain.
 *
 * Shader patches on the water's and ground's own materials; the sums that
 * decide where things go are plain functions, for the tests.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import { BEND } from "./globe";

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

export interface SeaDepth {
  texture: THREE.DataTexture;
  /** The baked area: min x, min z, width, length. */
  box: THREE.Vector4;
}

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
 * shore (0 to SHORE_FAR meters), so the foam can keep its width in meters however gently the beach slopes.
 */
export function bakeDepth(ground: (x: number, z: number) => number, water: number, halfX: number, halfZ: number, size = 256): SeaDepth {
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
  const texture = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  // Past the edge of the image the sea is deep: the edge texels are open water.
  texture.needsUpdate = true;
  return { texture, box: new THREE.Vector4(x0, z0, w, l) };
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

let waves: THREE.DataTexture | null = null;

/**
 * Small, sharp-crested waves in a tiling image, shared by every sea: red and green are the surface's slope across and
 * along (0.5 is flat), alpha its height. Built once, the first time High's water asks for it.
 */
export function waveTexture(N = 256): THREE.DataTexture {
  if (waves && waves.image.width === N) return waves;
  const h = new Float32Array(N * N);
  const sx = new Float32Array(N * N);
  const sz = new Float32Array(N * N);
  let lo = Infinity;
  let hi = -Infinity;
  let steep = 0;
  const TAU = Math.PI * 2;
  for (let j = 0; j < N; j++) {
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
  waves = tex;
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
  /** How much of the swell's crests break white, 0 to 1. */
  caps: number;
  /** The sun's light (linear color times intensity), for its glint off the waves on High. */
  sun?: THREE.Color;
  /** How sharply the sun glints off the waves, 0 to 1: less under rain clouds. */
  glint?: number;
  /** The sky's colour at the horizon and overhead, which the water mirrors (more at a glance across it). */
  sky?: string;
  zenith?: string;
}

/** The uniforms the sea's shader reads; `time` moves on each frame. */
export interface SeaUniforms {
  time: THREE.IUniform<number>;
}

/**
 * Make `mat` (the sea's toon or standard material) into the shoreline sea.
 * `also` are copies of it (the solid one for open deep water) that share its settings.
 * A standard material (High) gets the waves, the sky in them and the sun's glint as well.
 */
export function seaMaterial(mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial, depth: SeaDepth, look: SeaLook, halfX: number, halfZ: number, also: Array<THREE.MeshToonMaterial | THREE.MeshStandardMaterial> = []): SeaUniforms {
  const rich = mat instanceof THREE.MeshStandardMaterial;
  const u = {
    uSeaTime: { value: 0 },
    uSeaDepth: { value: depth.texture },
    uSeaBox: { value: depth.box },
    uSeaDeep: { value: new THREE.Color(look.deep) },
    uSeaFoam: { value: new THREE.Color(look.foam) },
    uSeaPlay: { value: new THREE.Vector2(halfX, halfZ) },
    uSeaSwell: { value: look.swell },
    uSeaCaps: { value: look.caps },
    uSeaWaves: { value: rich ? waveTexture() : null },
    uSeaLace: { value: rich ? causticTexture() : null },
    uSeaSun: { value: SUN_DIR.clone() },
    uSeaSunCol: { value: look.sun?.clone() ?? new THREE.Color(2.5, 2.4, 2.25) },
    uSeaGlint: { value: look.glint ?? 1 },
    uSeaSky: { value: new THREE.Color(look.sky ?? "#d9f1ff") },
    uSeaZenith: { value: new THREE.Color(look.zenith ?? "#7cc4f2") },
  };
  mat.transparent = true;
  const span = (FAR_DEEP + SHORE_UP).toFixed(1);
  const patch = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, u);
    const pars = /* glsl */ `
uniform float uSeaTime;
uniform vec2 uSeaPlay;
uniform float uSeaSwell;
uniform float uSeaCaps;
varying vec3 vSeaW;
varying float vSeaCrest;
// The swell: three long waves summed; returns the height and (in g) its slope.
float seaSwell( vec2 p, out vec2 g ) {
	vec2 k1 = vec2( 0.11, 0.05 ); vec2 k2 = vec2( -0.04, 0.13 ); vec2 k3 = vec2( 0.17, 0.12 );
	float a1 = dot( p, k1 ) + uSeaTime * 1.1;
	float a2 = dot( p, k2 ) + uSeaTime * 0.8;
	float a3 = dot( p, k3 ) + uSeaTime * 1.7;
	g = k1 * cos( a1 ) + 0.6 * k2 * cos( a2 ) + 0.3 * k3 * cos( a3 );
	return sin( a1 ) + 0.6 * sin( a2 ) + 0.3 * sin( a3 );
}
float seaReach( vec2 p ) {
	vec2 o = max( abs( p ) - uSeaPlay, 0.0 );
	return smoothstep( 0.0, ${SWELL_FADE.toFixed(1)}, length( o ) );
}`;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${pars}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `#include <beginnormal_vertex>
	vec2 seaP = ( modelMatrix * vec4( position, 1.0 ) ).xz;
	vec2 seaG;
	float seaH = seaSwell( seaP, seaG );
	float seaK = seaReach( seaP ) * uSeaSwell;
	objectNormal = normalize( vec3( - seaG.x * seaK, 1.0, - seaG.y * seaK ) );`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
	transformed.y += seaH * seaK;
	vSeaCrest = smoothstep( 1.05, 1.6, seaH ) * seaReach( seaP ) * uSeaCaps;
	vSeaW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uSeaTime;
uniform sampler2D uSeaDepth;
uniform vec4 uSeaBox;
uniform vec3 uSeaDeep;
uniform vec3 uSeaFoam;
uniform vec3 uSeaSky;
uniform vec3 uSeaZenith;
uniform float uSeaCaps;
varying vec3 vSeaW;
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
// The sky mirrored along a world direction: pale at the horizon, the zenith's blue higher up.
vec3 seaSkyAlong( vec3 r ) {
	return mix( uSeaSky, uSeaZenith, smoothstep( 0.02, 0.5, r.y ) );
}
#ifdef SEA_RICH
uniform sampler2D uSeaWaves;
uniform sampler2D uSeaLace;
uniform vec3 uSeaSun;
uniform vec3 uSeaSunCol;
uniform float uSeaGlint;
// The three sizes of wave here: slope in rg, height in a.
vec4 seaW1;
// The water's normal with only the long waves (view space): the sky mirrors in it, so the ripples don't fleck it white.
vec3 seaNSoft;
// How far the rows of swell reach here: calm right by the beach.
float seaOpen;
// The rows of swell's slope here.
vec2 seaRowsG;
// The rows of swell's height here, 0 to 1.
float seaRowsH;
// One wave of the wind's swell along dir: its height (sharp crests over wide troughs, 0 to 1) and, in g, its slope.
float seaRow( vec2 p, vec2 dir, float k, out vec2 g ) {
	float th = dot( p, dir ) * k - uSeaTime * sqrt( 9.8 * k );
	float e = exp( 1.6 * ( sin( th ) - 1.0 ) );
	g = dir * ( k * 1.6 * cos( th ) * e );
	return e;
}
vec4 seaW2;
vec4 seaW3;
#endif`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		// Meters of water here (below zero over dry ground), and how deep that reads.
		vec2 seaBake = texture2D( uSeaDepth, ( vSeaW.xz - uSeaBox.xy ) / uSeaBox.zw ).rg;
		float seaDm = seaBake.r * ${span} - ${SHORE_UP.toFixed(1)};
		// Meters across the water from the waterline.
		float seaShore = seaBake.g * ${SHORE_FAR.toFixed(1)};
		float seaD = clamp( seaDm / ${DEEP.toFixed(1)}, 0.0, 1.0 );
		float seaFar = smoothstep( ${DEEP.toFixed(1)}, ${FAR_DEEP.toFixed(1)}, seaDm );
		seaRoughK = clamp( ( uSeaCaps - 0.3 ) / 0.7, 0.0, 1.0 );
#ifdef SEA_RICH
		seaOpen = smoothstep( 0.3, 2.5, seaDm );
		{
			vec2 seaG1;
			vec2 seaG2;
			vec2 seaG3;
			seaRowsH = seaRow( vSeaW.xz, vec2( 0.8, 0.6 ), 0.35, seaG1 ) * 0.5 + seaRow( vSeaW.xz, vec2( 0.55, 0.835 ), 0.57, seaG2 ) * 0.3 + seaRow( vSeaW.xz, vec2( 0.955, 0.296 ), 0.9, seaG3 ) * 0.2;
			// Under a clear sky the swell is low; rain and storms raise it.
			seaRowsG = ( seaG1 * 0.3 + seaG2 * 0.18 + seaG3 * 0.1 ) * seaOpen * mix( 0.3, 1.0, seaRoughK );
		}
		seaW1 = texture2D( uSeaWaves, vSeaW.xz * 0.11 + vec2( 0.013, 0.008 ) * uSeaTime );
		seaW2 = texture2D( uSeaWaves, mat2( 0.8, -0.6, 0.6, 0.8 ) * vSeaW.xz * 0.29 + vec2( -0.021, 0.026 ) * uSeaTime );
		seaW3 = texture2D( uSeaWaves, mat2( 0.6, 0.8, -0.8, 0.6 ) * vSeaW.xz * 0.034 + vec2( 0.0045, -0.0032 ) * uSeaTime );
		float seaN1 = seaW1.a;
		float seaN2 = seaW2.a;
		float seaClear = 0.16;
		// A web of foam strands drifting on the shallows.
		float seaWeb = texture2D( uSeaLace, vSeaW.xz * 0.17 + vec2( 0.011, -0.007 ) * uSeaTime ).r;
#else
		float seaN1 = 0.5 + 0.25 * ( sin( vSeaW.x * 0.35 + uSeaTime * 0.6 ) + sin( vSeaW.z * 0.27 - uSeaTime * 0.4 ) );
		float seaN2 = 0.5 + 0.5 * sin( vSeaW.x * 0.9 - vSeaW.z * 0.7 + uSeaTime * 0.5 );
		float seaClear = 0.32;
		float seaWeb = smoothstep( 0.45, 0.8, seaN2 * 0.6 + seaN1 * 0.4 );
#endif
		// Glass-clear over the sand, turquoise over the drop, the deep colour past it, darker still far out.
		vec3 seaShallow = diffuseColor.rgb;
		vec3 seaAqua = max( mix( vec3( dot( seaShallow, vec3( 0.3, 0.59, 0.11 ) ) ), seaShallow, 1.1 ), 0.0 ) * vec3( 0.86, 0.95, 0.92 );
		vec3 seaCol = mix( seaAqua, mix( seaShallow, uSeaDeep, 0.55 ), smoothstep( 0.4, 1.6, seaDm ) );
		seaCol = mix( seaCol, uSeaDeep * vec3( 0.86, 0.95, 0.93 ), smoothstep( 1.2, 3.0, seaDm ) );
		// Deep water swallows the light: darker, and toward teal rather than a bright blue.
		seaCol = mix( seaCol, uSeaDeep * vec3( 0.42, 0.68, 0.7 ), seaFar * 0.85 );
		// Under rain clouds the sea goes darker and greyer.
		seaCol = mix( seaCol, vec3( dot( seaCol, vec3( 0.3, 0.59, 0.11 ) ) ), 0.35 * seaRoughK ) * ( 1.0 - 0.22 * seaRoughK );
#ifdef SEA_RICH
		// Light through the waves: their tops glow a lighter, greener teal over darker troughs.
		float seaRise = mix( seaW3.a * 0.6 + seaW1.a * 0.4, seaRowsH * 0.6 + seaW3.a * 0.25 + seaW1.a * 0.15, seaOpen );
		seaCol *= mix( mix( 0.86, 0.74, seaRoughK ), mix( 1.14, 1.2, seaRoughK ), seaRise );
		seaCol = mix( seaCol, seaCol * vec3( 0.86, 1.12, 1.0 ), smoothstep( 0.55, 0.9, seaRise ) * seaD );
		seaCol = mix( seaCol, seaCol * vec3( 0.72, 0.82, 1.04 ), ( 1.0 - smoothstep( 0.15, 0.45, seaRise ) ) * seaD * seaRoughK );
#endif
		// Absorbed exponentially: clear right at the edge, already well coloured a meter out.
		float seaA = 1.0 - ( 1.0 - seaClear ) * exp( - max( seaDm, 0.0 ) * 1.0 );
		// Foam, measured in meters from the waterline so it keeps its width however gently the beach slopes: a thin
		// bright line where the water meets the sand, a little lace trailing behind it, thin lines rolling in parallel
		// to the shore, and whitecaps far out.
		// The surf: a band of foam rolling in to the sand, surging wider and back with the swash (in time with the
		// run-up on the sand, see wetGround), solid at the waterline and breaking into cells toward its sharp outer edge.
		float seaPh = uSeaTime * 0.8 + vSeaW.x * 0.11 + vSeaW.z * 0.07;
		// Rough weather (rain, storm) makes it wider and more broken.
		float seaRough = seaRoughK;
		float seaBand = ( 0.45 + 0.45 * seaN1 ) * ( 0.75 + 0.35 * max( 0.0, sin( seaPh ) ) ) * ( 1.0 + 1.3 * seaRough );
		// (Against a cliff the water is deep right at the rock, and the surf still breaks white along its foot.)
		float seaEdge = ( 1.0 - smoothstep( seaBand - 0.07, seaBand, seaShore ) ) * smoothstep( 0.15, 0.45, seaWeb + 0.75 * ( 1.0 - seaShore / seaBand ) ) * ( 1.0 - smoothstep( 3.0, 6.0, seaDm ) );
		float seaLace = ( 1.0 - smoothstep( seaBand, seaBand + 0.5 + 0.6 * seaN2, seaShore ) ) * smoothstep( 0.35, 0.75, seaWeb ) * smoothstep( 0.2, 0.6, seaN2 + 0.25 * seaN1 ) * ( 1.0 - smoothstep( 1.0, 4.0, seaDm ) );
		float seaRoll = sin( seaShore * 1.1 + uSeaTime * 1.6 + ( seaN1 - 0.5 ) * 2.0 );
		float seaLap = smoothstep( 0.9, 0.99, seaRoll ) * ( 1.0 - smoothstep( 2.0, 9.0, seaShore ) ) * ( 1.0 - smoothstep( 0.3, 1.4, seaDm ) ) * ( 0.3 + 0.7 * seaWeb );
		float seaCap = vSeaCrest * smoothstep( 0.35, 0.65, seaN1 );
#ifdef SEA_RICH
		{
			// Rough weather: the swell's crests break white, and the wind draws streaks of foam along them.
			float seaWhite = smoothstep( 0.7, 0.95, seaRowsH ) * smoothstep( 0.5, 0.78, seaN2 * 0.55 + seaN1 * 0.45 );
			vec2 seaWd = vec2( 0.8, 0.6 );
			float seaStreak = texture2D( uSeaWaves, vec2( dot( vSeaW.xz, seaWd ) * 0.02 - uSeaTime * 0.01, dot( vSeaW.xz, vec2( -seaWd.y, seaWd.x ) ) * 0.45 ) ).a;
			seaStreak = smoothstep( 0.72, 0.9, seaStreak ) * smoothstep( 0.4, 0.8, seaRowsH );
			seaCap = max( seaCap, ( seaWhite * 0.9 + seaStreak * 0.5 ) * seaRough * seaOpen );
		}
#endif
		seaFoamK = clamp( max( seaEdge, max( seaLace * 0.6, seaLap * 0.7 ) ) + seaCap, 0.0, 1.0 );
		diffuseColor.rgb = mix( seaCol, uSeaFoam, seaFoamK );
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
		vec2 seaBig = ( ( seaW3.rg * 2.0 - 1.0 ) * mat2( 0.6, 0.8, -0.8, 0.6 ) ) * 0.26 * ( 1.0 - 0.7 * seaRoughK ) + seaRowsG * ( 1.0 - 0.45 * smoothstep( 40.0, 250.0, length( vViewPosition ) ) );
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
		// The sky is mirrored in the long waves, with only a little of the ripples in it.
		vec3 seaNR = normalize( mix( seaNSoft, normal, mix( 0.85, 0.6, seaRoughK ) ) );
		float seaF = 0.02 + 0.98 * pow( 1.0 - clamp( dot( seaNR, seaV ), 0.0, 1.0 ), 5.0 );
		seaF = min( seaF, 0.8 ) * ( 1.0 - seaFoamK );
		vec3 seaL = normalize( ( viewMatrix * vec4( uSeaSun, 0.0 ) ).xyz );
		float seaRL = max( dot( reflect( - seaV, normal ), seaL ), 0.0 );
		// Glints only along the sun's path on the water, not scattered over the whole sea.
		float seaPath = pow( max( dot( reflect( - seaV, seaNSoft ), seaL ), 0.0 ), 6.0 );
		vec3 seaGlint = uSeaSunCol * ( pow( seaRL, 1800.0 ) * 24.0 * seaPath + pow( seaRL, 90.0 ) * 0.25 ) * ( 1.0 - seaFoamK ) * uSeaGlint;
		vec3 seaSky = seaSkyAlong( normalize( ( vec4( reflect( - seaV, seaNR ), 0.0 ) * viewMatrix ).xyz ) );
		// Back-lit by the sun, the wave tops glow turquoise through.
		float seaBack = pow( max( dot( - seaV, seaL ), 0.0 ), 3.0 ) * smoothstep( 0.45, 0.85, mix( seaW3.a, seaRowsH, seaOpen ) );
#ifdef USE_ENVMAP
		// The baked sky adds its glow round the sun.
		seaSky = mix( seaSky, radiance, 0.3 );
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
		gl_FragColor = vec4( seaC, seaAO );
	}
#else
	{
		// Toon water mirrors the sky too, more at a glance across it; the reflection covers what's under it.
		vec3 seaV = normalize( vViewPosition );
		vec3 seaN = normalize( ( viewMatrix * vec4( seaOnGlobe( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ), 0.0 ) ).xyz );
		float seaF = ( 0.02 + 0.98 * pow( 1.0 - clamp( dot( seaN, seaV ), 0.0, 1.0 ), 5.0 ) ) * ( 1.0 - seaFoamK );
		seaF = min( seaF, 0.85 );
		vec3 seaSky = seaSkyAlong( normalize( ( vec4( reflect( - seaV, seaN ), 0.0 ) * viewMatrix ).xyz ) );
		outgoingLight = mix( outgoingLight, seaSky, seaF );
		diffuseColor.a += ( 1.0 - diffuseColor.a ) * seaF;
	}
	#include <opaque_fragment>
#endif`,
      );
  };
  for (const m of [mat, ...also]) {
    if (rich) m.defines = { ...(m.defines ?? {}), SEA_RICH: "" };
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => (rich ? "sea-rich" : "sea");
    m.needsUpdate = true;
  }
  return { time: u.uSeaTime };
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
}

/**
 * Wet sand above the waterline that comes and goes with the lapping, and a wet sheen in rain. With `sun` (the sun's
 * linear light, High), the sun's light also ripples over the sea floor under the shallows.
 */
export function wetGround(mat: THREE.MeshToonMaterial, wet: number, sun: THREE.Color | null = null, water: string | null = null): GroundUniforms {
  const u = {
    uGWater: { value: new THREE.Color(water ?? "#5fd3d6") },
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
        "#include <common>\nvarying vec3 vGWorld;\nuniform float uGTime;\nuniform float uGWet;\nuniform vec3 uGSun;\nuniform vec3 uGWater;\n#ifdef G_CAUSTICS\nuniform vec3 uGSunCol;\nuniform sampler2D uGCaustic;\n#endif",
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	float gLap = 0.18 + 0.12 * sin( uGTime * 0.9 + vGWorld.x * 0.13 + vGWorld.z * 0.09 );
	float gShore = ( 1.0 - smoothstep( gLap, gLap + 0.25, vGWorld.y ) ) * smoothstep( -0.45, -0.05, vGWorld.y );
	float gWet = max( gShore, uGWet * 0.7 );
	float gSheen = 0.0;
	diffuseColor.rgb *= 1.0 - 0.26 * gWet;
	{
		// The swash: a thin sheet of water running up the sand and back with each wave (in time with the surf's band in
		// the sea's shader), with foam along its leading edge.
		float gRun = 0.03 + 0.13 * max( 0.0, sin( uGTime * 0.8 + vGWorld.x * 0.11 + vGWorld.z * 0.07 ) );
		float gSheet = ( 1.0 - smoothstep( gRun - 0.015, gRun, vGWorld.y ) ) * step( -0.02, vGWorld.y );
#ifdef G_CAUSTICS
		float gCell = texture2D( uGCaustic, vGWorld.xz * 0.17 + vec2( 0.011, -0.007 ) * uGTime ).r;
#else
		float gCell = 0.5 + 0.5 * sin( vGWorld.x * 2.1 + sin( vGWorld.z * 1.7 ) * 1.3 );
#endif
		float gFront = ( 1.0 - smoothstep( 0.0, 0.03, abs( vGWorld.y - gRun + 0.02 ) ) ) * smoothstep( 0.1, 0.5, gCell + 0.35 ) * step( 0.0, vGWorld.y );
		diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.92 * ( 0.85 + 0.15 * uGWater ), gSheet * 0.5 );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.85 ), gFront * 0.85 );
		gSheen = gSheet;
	}
#ifdef G_WATER
	{
		// Seen through the water, the sea floor takes on its colour and darkens the deeper it lies.
		float gA = smoothstep( 0.0, 2.2, - vGWorld.y );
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
		outgoingLight += vec3( 0.35 ) * gSpec * max( max( gShore * 0.5, gSheen ), uGWet );
	}
#ifdef G_CAUSTICS
	{
		// The sun's light, focused by the waves, rippling over the sand under the shallows: two drifting webs, bright
		// only where they cross, fading out with depth.
		float gUnder = - vGWorld.y;
		float gK = smoothstep( 0.04, 0.3, gUnder ) * ( 1.0 - smoothstep( 1.2, 4.5, gUnder ) );
		float gC1 = texture2D( uGCaustic, vGWorld.xz * 0.21 + vec2( 0.021, 0.013 ) * uGTime ).r;
		float gC2 = texture2D( uGCaustic, mat2( 0.83, -0.56, 0.56, 0.83 ) * vGWorld.xz * 0.17 - vec2( 0.017, -0.024 ) * uGTime ).r;
		outgoingLight += diffuseColor.rgb * uGSunCol * min( gC1, gC2 ) * gK * 0.18;
	}
#endif
	#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `wetground${sun ? "-caustics" : ""}${water ? "-tint" : ""}`;
  mat.needsUpdate = true;
  return { time: u.uGTime, wet: u.uGWet };
}
