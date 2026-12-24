/**
 * The air, for every material at once: three.js's shared fog step is replaced
 * (like the globe's bend in globe.ts), so nothing needs its own shader.
 * - Aerial perspective: distance fog leans warm toward the sun and cool away
 *   from it, so far hills read far.
 * - Height fog: a thin mist hugs the water and the low ground, out past a few
 *   meters, thicker in the morning and in rain.
 * - Cloud shadows: soft patches of shade drift across everything with the wind (where they fall; shade.ts takes the
 *   sunlight away there).
 * - Sunlit haze: the bright clouds' light spills over the far trees and hilltops.
 *
 * The settings live in two small objects that every fogged material shares
 * (three.js copies uniform values that are vectors or colors, but shares plain
 * objects), so one write here reaches the whole scene. Pure apart from the
 * patch, so the tests can check the settings.
 */
import * as THREE from "three";
import type { Daytime } from "./daytime";
import { BEND } from "./globe";
import { mulberry32 } from "./rng";
import { WATER_Y } from "./terrain";

/**
 * Where the sun (or the moon, at night) shines from: about 32 degrees up, so
 * trees, walls and animals cast long shadows (a tree's runs about 1.6 times
 * its height) and slopes take on light and shade, rather than a noon sun
 * straight overhead that leaves only small pools under everything. It stands
 * to the side of the line between the two bases, so both teams see everything
 * modeled by the same side light and neither attacks into the sun.
 */
export const SUN_DIR = new THREE.Vector3(-48, 30, 5).normalize();

/**
 * High's split tone for the hour (see look.ts): how far the light parts of
 * the frame lean to the sun's gold (warm) and the shade to the sky's blue (cool).
 */
export const GRADE = { warm: 0.012, cool: 0 };

/** Below High there is no last pass to warm the sunlit parts of the frame, so there the sun itself takes that warmth. */
export function warmUngraded(sun: THREE.Color): THREE.Color {
  sun.r *= 1 + 0.6 * GRADE.warm;
  sun.b *= 1 - 2 * GRADE.warm;
  return sun;
}

/** x: mist strength, y: how high the mist reaches (meters), z: warmth toward the sun, w: the match's clock (seconds), which the cloud shadows drift by. */
export const ATMO = { x: 0, y: 1.8, z: 0.08, w: 0 };
/** x: how far things turn the air's own hue with distance, y, z and w: that hue (see airHue). */
export const ATMO3 = { x: 0, y: 1, z: 1, w: 1 };
/** An explosion's light on everything around it: where it is, and how strong now (0: none). Set by fx.ts. */
export const BLAST = { x: 0, y: 0, z: 0, w: 0 };
/** How far an explosion's light reaches, in meters. */
export const BLAST_REACH = 11;
/** x: how strongly sunlit haze glows over the distance, y, z and w: its color (see setAtmosphere). */
export const ATMO4 = { x: 0, y: 1, z: 1, w: 1 };
/** x: distance haze strength, y: cloud shadow strength, z and w: how the shadows drift (meters a second). */
export const ATMO2 = { x: 0, y: 0, z: 1.2, w: 0.3 };

export interface Atmosphere {
  mist: number;
  mistTop: number;
  warm: number;
  cloudShadow: number;
  /** How far the distance melts into the air's color (0 for none): aerial perspective, warm at golden hour. */
  haze?: number;
  /** High's split tone: gold in the light parts and blue in the shade (see GRADE). */
  grade?: { warm: number; cool: number };
  /** How far things turn toward the air's own hue with distance (0 for none), keeping their light and shade. */
  drain?: number;
  /** How strongly the bright clouds' light spills over the far treeline and hilltops (0 for none). */
  glow?: number;
}

/** The air for a match: the time of day, how rainy, and whether it's a lava world or Low graphics. */
export function atmosphereFor(time: Daytime, rain: number, storm: boolean, lava: boolean, low: boolean): Atmosphere {
  const base: Record<Daytime, Atmosphere> = {
    morning: { mist: 0.4, mistTop: 2.6, warm: 0.18, cloudShadow: 0.3, haze: 0.4, grade: { warm: 0.04, cool: 0.05 }, drain: 0.5, glow: 0.3 },
    day: { mist: 0.2, mistTop: 2.2, warm: 0.1, cloudShadow: 0.5, haze: 0.45, grade: { warm: 0.08, cool: 0.1 }, drain: 0.66, glow: 0.34 },
    sunset: { mist: 0.24, mistTop: 1.8, warm: 0.28, cloudShadow: 0.25, haze: 0.36, grade: { warm: 0.06, cool: 0.04 }, drain: 0.35, glow: 0.3 },
    night: { mist: 0.26, mistTop: 2, warm: 0, cloudShadow: 0, grade: { warm: 0, cool: 0.03 }, drain: 0.4 },
  };
  const a = { ...base[time] };
  const wet = Math.max(rain, storm ? 0.7 : 0);
  if (wet > 0) {
    // Overcast: more mist, and the light too soft for crisp cloud shadows.
    a.mist = Math.min(0.6, a.mist + 0.22 * wet + 0.05);
    a.mistTop += 0.8;
    a.warm *= 0.4;
    a.cloudShadow *= 0.35;
    if (a.grade) a.grade = { warm: a.grade.warm * 0.3, cool: a.grade.cool * 0.6 };
    a.glow = 0;
  }
  if (lava) {
    a.glow = 0;
    a.mist = Math.max(a.mist, 0.2);
    a.cloudShadow = Math.min(a.cloudShadow, 0.12);
  }
  // Low keeps the mist (it's cheap) but not the shadows.
  if (low) a.cloudShadow = 0;
  return a;
}

/**
 * The air's own hue at even brightness (linear), from a color between the
 * world's fog and its sky, made fuller: blue under a blue sky, mauve at
 * sunset, sand in the desert. Held back where that would be garish (a lava
 * world's air is nearly red).
 */
export function airHue(air: string): THREE.Color {
  const c = new THREE.Color(air);
  c.setRGB(c.r * c.r, c.g * c.g, c.b * c.b);
  c.multiplyScalar(1 / Math.max(1e-4, c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722));
  const full = Math.min(1, 0.6 / Math.max(1e-4, Math.max(c.r, c.g, c.b) - 1));
  return new THREE.Color(1, 1, 1).lerp(c, full);
}

/**
 * Set the air for the island being built: its settings, the wind, the air's color and the color its sunlit haze glows.
 * `onScreen`: drawn straight to the screen (every level but High), where three.js adds the fog after it has turned the
 * colors into the screen's own, so the haze needs its color the same way.
 */
export function setAtmosphere(a: Atmosphere, windX = 1.2, windZ = 0.3, air = "#ffffff", glow = "#ffffff", onScreen = false): void {
  ATMO.x = a.mist;
  ATMO.y = a.mistTop;
  ATMO.z = a.warm;
  ATMO2.x = a.haze ?? 0;
  ATMO3.x = a.drain ?? 0;
  const hue = airHue(air);
  ATMO3.y = hue.r;
  ATMO3.z = hue.g;
  ATMO3.w = hue.b;
  const light = new THREE.Color(glow).getRGB({ r: 0, g: 0, b: 0 }, onScreen ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
  ATMO4.x = a.glow ?? 0;
  ATMO4.y = light.r;
  ATMO4.z = light.g;
  ATMO4.w = light.b;
  GRADE.warm = a.grade?.warm ?? 0.012;
  GRADE.cool = a.grade?.cool ?? 0;
  ATMO2.y = a.cloudShadow;
  ATMO2.z = windX;
  ATMO2.w = windZ;
}

/** The cloud shadows' pattern: how wide its tile is, in meters, and how many texels across. */
const CLOUD_TILE = 190;
const CLOUD_TEXELS = 128;

/**
 * Broken cloud as its shade falls on the land, from 0 (open sun) to 255: soft
 * uneven patches some 15 m across, on a tile that joins up with itself. The
 * little globe curves away within about 40 m, so patches much wider than that
 * leave most views all sun or all shade, and even rows of them (as waves
 * make) look like camouflage from the air.
 */
export function cloudPattern(seed: number): Uint8Array {
  const n = CLOUD_TEXELS;
  const sum = new Float32Array(n * n);
  const rng = mulberry32(seed);
  // Smooth noise in two sizes: slopes picked at the corners of a grid, blended between them.
  for (const [cells, weight] of [
    [10, 1],
    [21, 0.45],
  ]) {
    const slopes = Array.from({ length: cells * cells }, () => rng() * Math.PI * 2);
    const corner = (cx: number, cy: number, dx: number, dy: number) => {
      const a = slopes[(cy % cells) * cells + (cx % cells)];
      return Math.cos(a) * dx + Math.sin(a) * dy;
    };
    const ease = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = (x / n) * cells;
        const v = (y / n) * cells;
        const cx = Math.floor(u);
        const cy = Math.floor(v);
        const dx = u - cx;
        const dy = v - cy;
        const wx = ease(dx);
        const low = corner(cx, cy, dx, dy) * (1 - wx) + corner(cx + 1, cy, dx - 1, dy) * wx;
        const high = corner(cx, cy + 1, dx, dy - 1) * (1 - wx) + corner(cx + 1, cy + 1, dx - 1, dy - 1) * wx;
        sum[y * n + x] += weight * (low + (high - low) * ease(dy));
      }
    }
  }
  // Open sun over half the land, clear shade over a third, and a soft edge several meters wide between them.
  const sorted = Float32Array.from(sum).sort();
  const from = sorted[Math.floor(sorted.length * 0.36)];
  const to = sorted[Math.floor(sorted.length * 0.88)];
  return Uint8Array.from(sum, (v) => {
    const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return Math.round(255 * k * k * (3 - 2 * k));
  });
}

/**
 * Which pattern, and where it lies when a match starts: picked so both teams open with sun round them, about half shade
 * over the hill ahead and mostly sun beyond, in equal shares (held to that in air.test.ts).
 */
const CLOUD_SEED = 1;
export const CLOUD_START = { x: 70, z: 65 } as const;
const CLOUD_DATA = cloudPattern(CLOUD_SEED);
const CLOUD_MAP = new THREE.DataTexture(CLOUD_DATA, CLOUD_TEXELS, CLOUD_TEXELS, THREE.RedFormat);
CLOUD_MAP.wrapS = CLOUD_MAP.wrapT = THREE.RepeatWrapping;
CLOUD_MAP.magFilter = CLOUD_MAP.minFilter = THREE.LinearFilter;
CLOUD_MAP.needsUpdate = true;
// Every material shares the one map: three.js would copy it for each of them, and send every copy to the GPU.
CLOUD_MAP.clone = () => CLOUD_MAP;

/** Cloud shade at a point, 0 to 1 (as the shader reads it, for the tests). */
export function cloudShade(x: number, z: number, t: number, driftX = ATMO2.z, driftZ = ATMO2.w): number {
  const u = ((x + CLOUD_START.x - driftX * t) / CLOUD_TILE) * CLOUD_TEXELS - 0.5;
  const v = ((z + CLOUD_START.z - driftZ * t) / CLOUD_TILE) * CLOUD_TEXELS - 0.5;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const at = (a: number, b: number) => CLOUD_DATA[(((b % CLOUD_TEXELS) + CLOUD_TEXELS) % CLOUD_TEXELS) * CLOUD_TEXELS + (((a % CLOUD_TEXELS) + CLOUD_TEXELS) % CLOUD_TEXELS)] / 255;
  const fu = u - i;
  const fv = v - j;
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
}

let patched = false;
/** Patch the fog step of every material. Called once, before anything is drawn. */
export function installAtmosphere(): void {
  if (patched) return;
  patched = true;
  const sun = SUN_DIR;
  const S = `vec3(${sun.x.toFixed(5)}, ${sun.y.toFixed(5)}, ${sun.z.toFixed(5)})`;
  const along = Math.hypot(sun.x, sun.z);
  const flat = `vec2(${(sun.x / along).toFixed(5)}, ${(sun.z / along).toFixed(5)})`;
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	// Back to the world, with the globe's dip (see globe.ts) taken out again.
	vFogWorld = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
	vec2 fogD = vFogWorld.xz - cameraPosition.xz;
	vFogWorld.y += ${BEND.toFixed(6)} * dot( fogD, fogD );
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorld;
	uniform vec4 fogAtmo;
	uniform vec4 fogAtmo2;
	uniform vec4 fogAtmo3;
	uniform vec4 fogBlast;
	uniform vec4 fogAtmo4;
	uniform sampler2D fogCloudMap;
	// Cloud shade over a spot, 0 to 1, drifting with the wind. It takes the sunlight there (see shade.ts).
	float fogCloud( vec2 p ) {
		return texture2D( fogCloudMap, ( p + vec2( ${CLOUD_START.x.toFixed(1)}, ${CLOUD_START.z.toFixed(1)} ) - fogAtmo2.zw * fogAtmo.w ) * ${(1 / CLOUD_TILE).toFixed(8)} ).r;
	}
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	if ( fogBlast.w > 0.0 ) {
		// A blast's warm light: the ground, karts and animals near it light up for a moment.
		float bl = max( 0.0, 1.0 - distance( vFogWorld, fogBlast.xyz ) / ${BLAST_REACH.toFixed(1)} );
		bl *= bl * fogBlast.w;
		gl_FragColor.rgb = gl_FragColor.rgb * ( 1.0 + bl * vec3( 1.15, 0.3, -0.25 ) ) + bl * vec3( 0.2, 0.05, 0.0 );
	}
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		float fogEnd = 3.0 / max( fogDensity, 0.0001 );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		float fogEnd = fogFar;
	#endif
	// Mist low over the water and the low ground, from a few meters out.
	float fogMist = fogAtmo.x * exp( - max( vFogWorld.y - ${WATER_Y.toFixed(2)}, 0.0 ) / max( fogAtmo.y, 0.1 ) ) * smoothstep( 4.0, fogEnd * 0.55, vFogDepth );
	// Things turn the air's own hue (see airHue) with distance, light and shade kept, so the meadow, the treeline and the
	// hills beyond step back one behind the other: green, then blue green, then blue. It starts close, since this
	// little globe curves away within some 40 m, and farther out the higher you are, so from the air the island under
	// you keeps its color.
	float fogUp = max( cameraPosition.y - ${(WATER_Y + 10).toFixed(2)}, 0.0 );
	float fogDrain = fogAtmo3.x * ( 1.0 - exp( - max( vFogDepth - 10.0 - 1.3 * fogUp, 0.0 ) / ( 28.0 + fogUp ) ) );
	// How much air there is in front of things.
	float fogVeil = 1.0 - exp( - max( vFogDepth - 12.0 - 1.3 * fogUp, 0.0 ) / ( 50.0 + fogUp ) );
	// Warm things (a dirt path, sand, trunks) keep their warmth longer: gold against blue green is what the eye follows.
	fogDrain *= 1.0 - 0.6 * smoothstep( 0.0, 0.25, ( gl_FragColor.r - gl_FragColor.g ) / max( gl_FragColor.r, 0.001 ) );
	#ifdef FC_ACTOR
		// Animals and their rides stand out against it, so a rival across the meadow is easy to see.
		fogDrain *= 0.15;
		fogVeil *= 0.15;
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * fogAtmo3.yzw, fogDrain );
	// Haze: the air itself shows in front of the land, a clear blue before it is a pale one.
	gl_FragColor.rgb = mix( gl_FragColor.rgb, dot( fogColor, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.8 * fogAtmo3.yzw, fogAtmo2.x * fogVeil );
	// The bright clouds' light spills over the far treeline and the tops of the hills, most toward the sun. The sea keeps
	// its own color.
	vec3 fogDir = normalize( vFogWorld - cameraPosition );
	float fogSun = pow( max( dot( fogDir, ${S} ), 0.0 ), 3.0 );
	// By the compass alone, so the haze is as bright under the sun as the sky is there (see buildSkyDome).
	float fogInto = pow( max( dot( normalize( fogDir.xz ), ${flat} ), 0.0 ), 3.0 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogAtmo4.yzw * mix( vec3( 1.0 ), vec3( 1.03, 1.0, 0.9 ), fogInto ), fogAtmo4.x * ( 0.75 + 1.1 * fogInto ) * fogVeil * smoothstep( ${(WATER_Y + 0.4).toFixed(2)}, ${(WATER_Y + 1.6).toFixed(2)}, vFogWorld.y ) );
	fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - fogMist );
	// Aerial perspective: warmer toward the sun, a touch cooler away from it.
	vec3 fogTint = mix( vec3( 1.0 - fogAtmo.z * 0.25, 1.0 - fogAtmo.z * 0.08, 1.0 + fogAtmo.z * 0.3 ), vec3( 1.0 + fogAtmo.z, 1.0 + fogAtmo.z * 0.35, 1.0 - fogAtmo.z * 0.7 ), fogSun );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * fogTint, fogFactor );
#endif`;
  // Every built-in material with fog shares the two setting objects.
  for (const shader of Object.values(THREE.ShaderLib) as Array<{ uniforms: Record<string, THREE.IUniform> }>) {
    if (!("fogColor" in shader.uniforms)) continue;
    shader.uniforms.fogAtmo = { value: ATMO };
    shader.uniforms.fogAtmo2 = { value: ATMO2 };
    shader.uniforms.fogAtmo3 = { value: ATMO3 };
    shader.uniforms.fogBlast = { value: BLAST };
    shader.uniforms.fogAtmo4 = { value: ATMO4 };
    shader.uniforms.fogCloudMap = { value: CLOUD_MAP };
  }
}
