/**
 * The sea where it meets the island, and out past it.
 * - Depth: the water's depth is baked once per island into a small image, so
 *   the water shader knows how deep it is everywhere.
 * - Absorption: shallows are clear and bright, deep water dark and solid.
 * - Foam: a white edge on the waterline and lines of foam lapping in toward the
 *   beach; whitecaps on swell crests far out.
 * - Swell: a slow roll out past the island's edge only, so the water the
 *   animals swim in stays level with the match (which keeps the sea flat).
 * - Wet sand: a dark band above the waterline that rises and falls with the
 *   lapping, and a wet sheen on the ground in rain.
 *
 * Shader patches on the water's and ground's own materials; the sums that
 * decide where things go are plain functions, for the tests.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";

/** Depth in meters that reads as fully deep. */
export const DEEP = 3;
/** The swell only rolls this far out past the island's edge, fading in over SWELL_FADE meters. */
export const SWELL_FADE = 40;

/** Depth of water 0 (dry or the waterline) to 1 (DEEP or more), from the ground's height. */
export function depthNorm(ground: number, water: number): number {
  return Math.min(1, Math.max(0, (water - ground) / DEEP));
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

/** Bake the water's depth round the island into a small image. */
export function bakeDepth(ground: (x: number, z: number) => number, water: number, halfX: number, halfZ: number, size = 256): SeaDepth {
  const margin = 40;
  const x0 = -halfX - margin;
  const z0 = -halfZ - margin;
  const w = (halfX + margin) * 2;
  const l = (halfZ + margin) * 2;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = x0 + ((i + 0.5) / size) * w;
      const z = z0 + ((j + 0.5) / size) * l;
      const d = depthNorm(ground(x, z), water);
      const k = (j * size + i) * 4;
      data[k] = Math.round(d * 255);
      data[k + 1] = 0;
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  // Past the edge of the image the sea is deep: the edge texels are open water.
  texture.needsUpdate = true;
  return { texture, box: new THREE.Vector4(x0, z0, w, l) };
}

export interface SeaLook {
  deep: string;
  foam: string;
  /** Swell height in meters, out past the island. */
  swell: number;
  /** How much of the swell's crests break white, 0 to 1. */
  caps: number;
}

/** The uniforms the sea's shader reads; `time` moves on each frame. */
export interface SeaUniforms {
  time: THREE.IUniform<number>;
}

/**
 * Make `mat` (the sea's toon or standard material) into the shoreline sea.
 * `also` are copies of it (the solid one for open deep water) that share its settings.
 */
export function seaMaterial(mat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial, depth: SeaDepth, look: SeaLook, halfX: number, halfZ: number, also: Array<THREE.MeshToonMaterial | THREE.MeshStandardMaterial> = []): SeaUniforms {
  const u = {
    uSeaTime: { value: 0 },
    uSeaDepth: { value: depth.texture },
    uSeaBox: { value: depth.box },
    uSeaDeep: { value: new THREE.Color(look.deep) },
    uSeaFoam: { value: new THREE.Color(look.foam) },
    uSeaPlay: { value: new THREE.Vector2(halfX, halfZ) },
    uSeaSwell: { value: look.swell },
    uSeaCaps: { value: look.caps },
  };
  mat.transparent = true;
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
varying vec3 vSeaW;
varying float vSeaCrest;`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		float seaD = texture2D( uSeaDepth, ( vSeaW.xz - uSeaBox.xy ) / uSeaBox.zw ).r;
		// Clear, bright shallows; dark, solid deep water.
		vec3 seaCol = mix( diffuseColor.rgb * 1.08, uSeaDeep, smoothstep( 0.05, 0.75, seaD ) );
		float seaA = mix( 0.4, 0.94, smoothstep( 0.0, 0.55, seaD ) );
		// Foam: a white edge on the waterline, and lines lapping in toward the beach.
		float seaNear = 1.0 - smoothstep( 0.0, 0.18, seaD );
		float seaWob = sin( vSeaW.x * 0.35 + uSeaTime * 0.6 ) + sin( vSeaW.z * 0.27 - uSeaTime * 0.4 );
		float seaBands = smoothstep( 0.6, 0.85, sin( seaD * 70.0 + uSeaTime * 1.8 + seaWob * 0.9 ) ) * seaNear * seaNear;
		float seaEdge = 1.0 - smoothstep( 0.0, 0.03, seaD + 0.01 * seaWob );
		float seaFoam = max( max( seaEdge, seaBands * 0.85 ), vSeaCrest );
		diffuseColor.rgb = mix( seaCol, uSeaFoam, seaFoam );
		diffuseColor.a = mix( seaA, 1.0, seaFoam * 0.9 );
	}`,
      );
  };
  for (const m of [mat, ...also]) {
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => "sea";
    m.needsUpdate = true;
  }
  return { time: u.uSeaTime };
}

/** The ground's shader extras: x is time, y is how wet the rain has made it. */
export interface GroundUniforms {
  time: THREE.IUniform<number>;
  wet: THREE.IUniform<number>;
}

/** Wet sand above the waterline that comes and goes with the lapping, and a wet sheen in rain. */
export function wetGround(mat: THREE.MeshToonMaterial, wet: number): GroundUniforms {
  const u = {
    uGTime: { value: 0 },
    uGWet: { value: wet },
    uGSun: { value: SUN_DIR.clone() },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvGWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGWorld;\nuniform float uGTime;\nuniform float uGWet;\nuniform vec3 uGSun;")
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
	#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => "wetground";
  mat.needsUpdate = true;
  return { time: u.uGTime, wet: u.uGWet };
}
