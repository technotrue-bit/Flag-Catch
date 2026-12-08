/**
 * Shade: where the sun doesn't reach, for every material at once (like the
 * globe's bend in globe.ts and the air in atmos.ts).
 *
 * Two kinds of shade meet here:
 * - The baked shade (see bake.ts), at every graphics level: worked out once
 *   when the island is built, for every square of ground. It holds how much
 *   of the sun reaches the ground there, and how open to the sky it is.
 * - High's real-time shadows: a 60 m box of shadow map that rides ahead of
 *   you, the way the camera looks. Its edge fades into the baked shade, so
 *   nowhere does a shadow stop at a line.
 *
 * The shader side is three.js's own lighting chunks, patched once:
 * - The real-time lookup fades to `fcShadowFar` (1, full sun, unless the
 *   material sets it, as the ground does with its baked shade) over the last
 *   few meters of the box.
 * - A material that defines FC_SHADE can set `fcSun` (how much sun) and
 *   `fcAO` (how much sky) before its lights are added up: the sun's light is
 *   scaled by the first and the sky's fill by the second.
 *
 * Pure apart from the patch, so the tests can run the sums.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";

/** Half the side of the real-time shadow box, in meters (High only). */
export const SHADOW_REACH = 30;
/** How far ahead of you, the way the camera looks, the shadow box is centered. */
export const SHADOW_AHEAD = 14;
/** How much of the box, from each edge in, the real shadows fade into the baked ones over (a fraction of its side). */
export const SHADOW_FADE = 0.12;
/** How far back along the sun's direction the shadow camera stands from the middle of its box. */
export const SUN_BACK = 100;

/** The sun's view, as three.js's shadow camera builds it (looking down the sun's direction, up as up). */
export const SUN_RIGHT = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
export const SUN_UP = new THREE.Vector3().crossVectors(SUN_DIR, SUN_RIGHT);

/**
 * The middle of the real-time shadow box: `SHADOW_AHEAD` meters past the
 * focus, the way the camera looks, at the focus's height (so a hilltop is as
 * well covered as the shore). Stepped a whole shadow pixel at a time across
 * the sun's view, so the shadows' edges don't crawl as you move or turn.
 * Writes into and returns `out`.
 */
export function shadowBoxCenter(focus: THREE.Vector3, cam: THREE.Vector3, texel: number, out: THREE.Vector3): THREE.Vector3 {
  let ax = focus.x - cam.x;
  let az = focus.z - cam.z;
  const len = Math.hypot(ax, az);
  if (len > 1e-3) {
    ax /= len;
    az /= len;
  } else ax = az = 0;
  const cx = focus.x + ax * SHADOW_AHEAD;
  const cy = focus.y;
  const cz = focus.z + az * SHADOW_AHEAD;
  const r = Math.round((cx * SUN_RIGHT.x + cy * SUN_RIGHT.y + cz * SUN_RIGHT.z) / texel) * texel;
  const u = Math.round((cx * SUN_UP.x + cy * SUN_UP.y + cz * SUN_UP.z) / texel) * texel;
  const d = cx * SUN_DIR.x + cy * SUN_DIR.y + cz * SUN_DIR.z;
  return out
    .copy(SUN_RIGHT)
    .multiplyScalar(r)
    .addScaledVector(SUN_UP, u)
    .addScaledVector(SUN_DIR, d);
}

/**
 * How much the real-time shadow counts at a point of the box (0 to 1, from
 * where it lands in the shadow map, 0 to 1 across): all of it inside, fading
 * to none at the edge. The same sum as the shader's.
 */
export function shadowWeight(u: number, v: number): number {
  const edge = Math.min(u, 1 - u, v, 1 - v);
  if (edge <= 0) return 0;
  const t = Math.min(1, edge / SHADOW_FADE);
  return t * t * (3 - 2 * t);
}

const glslVec = (v: THREE.Vector3) => `vec3( ${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)} )`;

let patched = false;
/** Patch three.js's lighting chunks. Called once, before anything is drawn. */
export function installShade(): void {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;

  // The real-time lookup: fade into fcShadowFar over the box's last meters.
  let s = C.shadowmap_pars_fragment;
  const open = "#ifdef USE_SHADOWMAP";
  const at = s.indexOf(open);
  if (at < 0) throw new Error("shade: shadowmap_pars_fragment has changed");
  s = `${s.slice(0, at + open.length)}
	// What the real shadows fade into at the box's edge: full sun, unless the material knows better.
	float fcShadowFar = 1.0;
${s.slice(at + open.length)}`;
  const pcf = s.indexOf("float getShadow( sampler2DShadow");
  const ret = "return mix( 1.0, shadow, shadowIntensity );";
  const retAt = s.indexOf(ret, pcf);
  if (pcf < 0 || retAt < 0) throw new Error("shade: the PCF shadow lookup has changed");
  s = `${s.slice(0, retAt)}vec2 fcIn = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
			float fcEdge = frustumTest ? clamp( min( fcIn.x, fcIn.y ) / ${SHADOW_FADE.toFixed(4)}, 0.0, 1.0 ) : 0.0;
			shadow = mix( fcShadowFar, shadow, fcEdge * fcEdge * ( 3.0 - 2.0 * fcEdge ) );
			${s.slice(retAt)}`;
  C.shadowmap_pars_fragment = s;

  // The hooks a shaded material sets: how much sun and how much sky reach this point.
  C.lights_pars_begin = `${C.lights_pars_begin}
#ifdef FC_SHADE
	float fcSun = 1.0;
	float fcAO = 1.0;
	// The sun is the one light along the sun's direction (the rim light comes from elsewhere).
	float fcSunPart( const in vec3 dir ) {
		return dot( dir, normalize( ( viewMatrix * vec4( ${glslVec(SUN_DIR)}, 0.0 ) ).xyz ) ) > 0.999 ? fcSun : 1.0;
	}
#endif
`;
  let b = C.lights_fragment_begin;
  const dirAt = b.indexOf("getDirectionalLightInfo( directionalLight, directLight );");
  const reAt = b.indexOf("RE_Direct(", dirAt);
  if (dirAt < 0 || reAt < 0) throw new Error("shade: lights_fragment_begin has changed");
  b = `${b.slice(0, reAt)}#ifdef FC_SHADE
		directLight.color *= fcSunPart( directLight.direction );
		#endif

		${b.slice(reAt)}`;
  C.lights_fragment_begin = b;
  C.lights_fragment_end = `${C.lights_fragment_end}
#ifdef FC_SHADE
	reflectedLight.indirectDiffuse *= fcAO;
#endif
`;
}
