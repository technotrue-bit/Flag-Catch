/**
 * The air, for every material at once: three.js's shared fog step is replaced
 * (like the globe's bend in globe.ts), so nothing needs its own shader.
 * - Aerial perspective: distance fog leans warm toward the sun and cool away
 *   from it, so far hills read far.
 * - Height fog: a thin mist hugs the water and the low ground, out past a few
 *   meters, thicker in the morning and in rain.
 * - Cloud shadows: soft patches of shade drift across everything with the wind.
 *
 * The settings live in two small objects that every fogged material shares
 * (three.js copies uniform values that are vectors or colors, but shares plain
 * objects), so one write here reaches the whole scene. Pure apart from the
 * patch, so the tests can check the settings.
 */
import * as THREE from "three";
import type { Daytime } from "./daytime";
import { BEND } from "./globe";
import { WATER_Y } from "./terrain";

/**
 * Where the sun (or the moon, at night) shines from: about 33 degrees up, so
 * trees, walls and animals cast long shadows (a tree's runs about 1.6 times
 * its height) and slopes take on light and shade, rather than a noon sun
 * straight overhead that leaves only small pools under everything.
 */
export const SUN_DIR = new THREE.Vector3(-40, 32, 30).normalize();

/**
 * High's split tone for the hour (see look.ts): how far the light parts of
 * the frame lean to the sun's gold (warm) and the shade to the sky's blue (cool).
 */
export const GRADE = { warm: 0.012, cool: 0 };

/** x: mist strength, y: how high the mist reaches (meters), z: warmth toward the sun, w: time (seconds). */
export const ATMO = { x: 0, y: 1.8, z: 0.08, w: 0 };
/** x: how far color drains out with distance (aerial perspective that keeps light and shade), y, z, w: unused. */
export const ATMO3 = { x: 0, y: 0, z: 0, w: 0 };
/** An explosion's light on everything around it: where it is, and how strong now (0: none). Set by fx.ts. */
export const BLAST = { x: 0, y: 0, z: 0, w: 0 };
/** How far an explosion's light reaches, in meters. */
export const BLAST_REACH = 11;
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
  /** How much color drains out of the distance (0 for none), keeping its light and shade: things read farther off. */
  drain?: number;
}

/** The air for a match: the time of day, how rainy, and whether it's a lava world or Low graphics. */
export function atmosphereFor(time: Daytime, rain: number, storm: boolean, lava: boolean, low: boolean): Atmosphere {
  const base: Record<Daytime, Atmosphere> = {
    morning: { mist: 0.4, mistTop: 2.6, warm: 0.18, cloudShadow: 0.18, haze: 0.4, grade: { warm: 0.04, cool: 0.05 }, drain: 0.3 },
    day: { mist: 0.2, mistTop: 2.2, warm: 0.1, cloudShadow: 0.42, haze: 0.36, grade: { warm: 0.08, cool: 0.1 }, drain: 0.5 },
    sunset: { mist: 0.24, mistTop: 1.8, warm: 0.28, cloudShadow: 0.12, haze: 0.36, grade: { warm: 0.06, cool: 0.04 } },
    night: { mist: 0.26, mistTop: 2, warm: 0, cloudShadow: 0, grade: { warm: 0, cool: 0.03 } },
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
  }
  if (lava) {
    a.mist = Math.max(a.mist, 0.2);
    a.cloudShadow = Math.min(a.cloudShadow, 0.12);
  }
  // Low keeps the mist (it's cheap) but not the shadows.
  if (low) a.cloudShadow = 0;
  return a;
}

/** Set the air for the island being built. */
export function setAtmosphere(a: Atmosphere, windX = 1.2, windZ = 0.3): void {
  ATMO.x = a.mist;
  ATMO.y = a.mistTop;
  ATMO.z = a.warm;
  ATMO2.x = a.haze ?? 0;
  ATMO3.x = a.drain ?? 0;
  GRADE.warm = a.grade?.warm ?? 0.012;
  GRADE.cool = a.grade?.cool ?? 0;
  ATMO2.y = a.cloudShadow;
  ATMO2.z = windX;
  ATMO2.w = windZ;
}

/** How finely the cloud shadows are patterned (per meter): patches a few tens of meters across, so several cross a field at once. */
export const CLOUD_SCALE = 0.032;

/** Cloud shade at a point, 0 to 1 (the same sums as the shader, for the tests). */
export function cloudShade(x: number, z: number, t: number, driftX = ATMO2.z, driftZ = ATMO2.w): number {
  const qx = (x - driftX * t) * CLOUD_SCALE;
  const qz = (z - driftZ * t) * CLOUD_SCALE;
  const n = Math.sin(qx * 1.7 + Math.sin(qz * 1.3)) * Math.sin(qz * 1.9 - Math.sin(qx * 0.8)) + 0.35 * Math.sin(qx * 3.1 + qz * 2.3);
  const e0 = 0.25;
  const e1 = 0.75;
  const k = Math.min(1, Math.max(0, (n - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
}

let patched = false;
/** Patch the fog step of every material. Called once, before anything is drawn. */
export function installAtmosphere(): void {
  if (patched) return;
  patched = true;
  const sun = SUN_DIR;
  const S = `vec3(${sun.x.toFixed(5)}, ${sun.y.toFixed(5)}, ${sun.z.toFixed(5)})`;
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
	if ( fogAtmo2.y > 0.0 ) {
		// Cloud shadows drifting with the wind: cool blue shade, lit by the sky alone (the warm sun takes the most light away).
		vec2 cq = ( vFogWorld.xz - fogAtmo2.zw * fogAtmo.w ) * ${CLOUD_SCALE.toFixed(4)};
		float cn = sin( cq.x * 1.7 + sin( cq.y * 1.3 ) ) * sin( cq.y * 1.9 - sin( cq.x * 0.8 ) ) + 0.35 * sin( cq.x * 3.1 + cq.y * 2.3 );
		gl_FragColor.rgb *= 1.0 - fogAtmo2.y * smoothstep( 0.25, 0.75, cn ) * vec3( 1.0, 0.9, 0.62 );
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
	// Color drains out with distance, light and shade kept, so the treeline and the hills beyond read as layers.
	float fogDrain = fogAtmo3.x * ( 1.0 - exp( - max( vFogDepth - 15.0, 0.0 ) / 70.0 ) );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), fogDrain );
	// Haze: past a few meters the land melts into the air's color, more the farther it is.
	float fogHaze = fogAtmo2.x * ( 1.0 - exp( - max( vFogDepth - 6.0, 0.0 ) / 85.0 ) );
	fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - fogMist ) * ( 1.0 - fogHaze );
	// Aerial perspective: warmer toward the sun, a touch cooler away from it.
	vec3 fogDir = normalize( vFogWorld - cameraPosition );
	float fogSun = pow( max( dot( fogDir, ${S} ), 0.0 ), 3.0 );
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
  }
}
