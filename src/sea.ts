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
 * Bake the water's depth round the island into a small image (see depthCode), `size` samples across and as many
 * along as keep them about square (up to twice as many).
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
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = x0 + ((i + 0.5) / cols) * w;
      const z = z0 + ((j + 0.5) / rows) * l;
      const k = (j * cols + i) * 4;
      data[k] = Math.round(depthCode(ground(x, z), water) * 255);
      data[k + 3] = 255;
    }
  }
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
    uSeaSun: { value: SUN_DIR.clone() },
    uSeaSunCol: { value: look.sun?.clone() ?? new THREE.Color(2.5, 2.4, 2.25) },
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
varying vec3 vSeaW;
varying float vSeaCrest;
// How much foam covers the water here, 0 to 1.
float seaFoamK;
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
uniform vec3 uSeaSun;
uniform vec3 uSeaSunCol;
// The three sizes of wave here: slope in rg, height in a.
vec4 seaW1;
vec4 seaW2;
vec4 seaW3;
#endif`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		// Meters of water here (below zero over dry ground), and how deep that reads.
		float seaDm = texture2D( uSeaDepth, ( vSeaW.xz - uSeaBox.xy ) / uSeaBox.zw ).r * ${span} - ${SHORE_UP.toFixed(1)};
		float seaD = clamp( seaDm / ${DEEP.toFixed(1)}, 0.0, 1.0 );
		float seaFar = smoothstep( ${DEEP.toFixed(1)}, ${FAR_DEEP.toFixed(1)}, seaDm );
#ifdef SEA_RICH
		seaW1 = texture2D( uSeaWaves, vSeaW.xz * 0.11 + vec2( 0.013, 0.008 ) * uSeaTime );
		seaW2 = texture2D( uSeaWaves, mat2( 0.8, -0.6, 0.6, 0.8 ) * vSeaW.xz * 0.29 + vec2( -0.021, 0.026 ) * uSeaTime );
		seaW3 = texture2D( uSeaWaves, mat2( 0.6, 0.8, -0.8, 0.6 ) * vSeaW.xz * 0.034 + vec2( 0.0045, -0.0032 ) * uSeaTime );
		float seaN1 = seaW1.a;
		float seaN2 = seaW2.a;
		float seaClear = 0.12;
#else
		float seaN1 = 0.5 + 0.25 * ( sin( vSeaW.x * 0.35 + uSeaTime * 0.6 ) + sin( vSeaW.z * 0.27 - uSeaTime * 0.4 ) );
		float seaN2 = 0.5 + 0.5 * sin( vSeaW.x * 0.9 - vSeaW.z * 0.7 + uSeaTime * 0.5 );
		float seaClear = 0.32;
#endif
		// Glass-clear over the sand, turquoise over the drop, the deep colour past it, darker still far out.
		vec3 seaShallow = diffuseColor.rgb;
		vec3 seaCol = mix( seaShallow * 1.05, mix( seaShallow, uSeaDeep, 0.5 ), smoothstep( 0.0, 0.4, seaD ) );
		seaCol = mix( seaCol, uSeaDeep * vec3( 0.86, 0.95, 0.93 ), smoothstep( 0.35, 1.0, seaD ) );
		// Deep water swallows the light: darker, and toward teal rather than a bright blue.
		seaCol = mix( seaCol, uSeaDeep * vec3( 0.42, 0.68, 0.7 ), seaFar * 0.85 );
		float seaA = mix( seaClear, 1.0, smoothstep( 0.0, 0.8, seaD ) );
		// Foam: a lacy line where the water meets the sand, lines lapping in, whitecaps far out.
		float seaEdge = 1.0 - smoothstep( 0.0, 0.08 + 0.14 * seaN1, seaDm );
		float seaRoll = sin( seaDm * 6.0 + uSeaTime * 1.7 + ( seaN1 - 0.5 ) * 2.5 );
		float seaLap = smoothstep( 0.55, 0.95, seaRoll ) * ( 1.0 - smoothstep( 0.15, 1.1, seaDm ) ) * smoothstep( 0.35, 0.7, seaN2 );
		float seaCap = vSeaCrest * smoothstep( 0.35, 0.65, seaN1 );
		seaFoamK = clamp( max( seaEdge, seaLap * 0.75 ) + seaCap, 0.0, 1.0 );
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
		float seaK = mix( 1.0, 0.3, smoothstep( 12.0, 160.0, length( vViewPosition ) ) ) * ( 1.0 - 0.8 * seaFoamK );
		// Long, low waves under the ripples, so the open water has shape all the way out.
		vec2 seaBig = ( ( seaW3.rg * 2.0 - 1.0 ) * mat2( 0.6, 0.8, -0.8, 0.6 ) ) * 0.32;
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
		float seaF = 0.02 + 0.98 * pow( 1.0 - clamp( dot( normal, seaV ), 0.0, 1.0 ), 5.0 );
		seaF = min( seaF, 0.9 ) * ( 1.0 - seaFoamK );
		vec3 seaL = normalize( ( viewMatrix * vec4( uSeaSun, 0.0 ) ).xyz );
		float seaRL = max( dot( reflect( - seaV, normal ), seaL ), 0.0 );
		vec3 seaGlint = uSeaSunCol * ( pow( seaRL, 1800.0 ) * 24.0 + pow( seaRL, 90.0 ) * 0.25 ) * ( 1.0 - seaFoamK );
		vec3 seaSky = seaSkyAlong( normalize( ( vec4( reflect( - seaV, normal ), 0.0 ) * viewMatrix ).xyz ) );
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
		vec3 seaOut = seaBody * seaAB * ( 1.0 - seaF ) + seaSky * seaF + seaGlint;
		gl_FragColor = vec4( seaOut / max( seaAO, 0.001 ), seaAO );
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

/** The ground's shader extras: x is time, y is how wet the rain has made it. */
export interface GroundUniforms {
  time: THREE.IUniform<number>;
  wet: THREE.IUniform<number>;
}

/**
 * Wet sand above the waterline that comes and goes with the lapping, and a wet sheen in rain. With `sun` (the sun's
 * linear light, High), the sun's light also ripples over the sea floor under the shallows.
 */
export function wetGround(mat: THREE.MeshToonMaterial, wet: number, sun: THREE.Color | null = null): GroundUniforms {
  const u = {
    uGTime: { value: 0 },
    uGWet: { value: wet },
    uGSun: { value: SUN_DIR.clone() },
    uGSunCol: { value: sun?.clone() ?? new THREE.Color(0, 0, 0) },
    uGCaustic: { value: sun ? causticTexture() : null },
  };
  if (sun) mat.defines = { ...(mat.defines ?? {}), G_CAUSTICS: "" };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvGWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vGWorld;\nuniform float uGTime;\nuniform float uGWet;\nuniform vec3 uGSun;\n#ifdef G_CAUSTICS\nuniform vec3 uGSunCol;\nuniform sampler2D uGCaustic;\n#endif",
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	float gLap = 0.18 + 0.12 * sin( uGTime * 0.9 + vGWorld.x * 0.13 + vGWorld.z * 0.09 );
	float gShore = ( 1.0 - smoothstep( gLap, gLap + 0.25, vGWorld.y ) ) * smoothstep( -0.45, -0.05, vGWorld.y );
	float gWet = max( gShore, uGWet * 0.7 );
	diffuseColor.rgb *= 1.0 - 0.26 * gWet;`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `{
		// Wet ground catches the sun.
		vec3 gS = normalize( ( viewMatrix * vec4( uGSun, 0.0 ) ).xyz );
		vec3 gV = normalize( vViewPosition );
		float gSpec = pow( max( dot( reflect( - gV, normal ), gS ), 0.0 ), 28.0 );
		outgoingLight += vec3( 0.35 ) * gSpec * max( gShore * 0.5, uGWet );
	}
#ifdef G_CAUSTICS
	{
		// The sun's light, focused by the waves, rippling over the sand under the shallows: two drifting webs, bright
		// only where they cross, fading out with depth.
		float gUnder = - vGWorld.y;
		float gK = smoothstep( 0.04, 0.3, gUnder ) * ( 1.0 - smoothstep( 1.2, 4.5, gUnder ) );
		float gC1 = texture2D( uGCaustic, vGWorld.xz * 0.21 + vec2( 0.021, 0.013 ) * uGTime ).r;
		float gC2 = texture2D( uGCaustic, mat2( 0.83, -0.56, 0.56, 0.83 ) * vGWorld.xz * 0.17 - vec2( 0.017, -0.024 ) * uGTime ).r;
		outgoingLight += uGSunCol * min( gC1, gC2 ) * gK * 0.22;
	}
#endif
	#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => (sun ? "wetground-caustics" : "wetground");
  mat.needsUpdate = true;
  return { time: u.uGTime, wet: u.uGWet };
}
