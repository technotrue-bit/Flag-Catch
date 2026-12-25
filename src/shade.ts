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

/**
 * The sky fill's tint where the sun doesn't reach (in a shadow or on a side
 * turned away from it): a cooler blue-violet, since shade is lit by the sky alone, so
 * sunlit and shaded ground part by hue as well as by brightness.
 */
export const SHADE_COOL: readonly [number, number, number] = [0.7, 0.84, 1.16];

/**
 * A little cool sky light added in the shade, whatever the surface's own
 * color (linear): green grass reflects almost no blue, so tinting its fill
 * alone leaves its shade a darker green; this turns it blue green.
 */
export const SHADE_TINT: readonly [number, number, number] = [0.0, 0.014, 0.05];

/**
 * The same for animals and their rides, whose shade the sky lights alone (see plush.ts): cool on a grey or a blue coat,
 * and on a warm one warm, since orange in blue light is mud.
 */
export const SHADE_COOL_ACTOR: readonly [number, number, number] = [0.95, 1.18, 1.4];
export const SHADE_WARM_ACTOR: readonly [number, number, number] = [2.3, 1.25, 0.9];
/**
 * How much less yellow the sun is on them than on the land, and just as bright: on a grey, blue or green coat, so a wolf
 * stays grey and a blue ride blue; on a warm one, which a yellow sun suits (an orange lion fades in a white one); and on
 * a white one, which needs the yellow to stand out from a pale sky.
 */
export const ACTOR_SUN_WHITE: readonly [number, number, number] = [0.6, 0.1, 0.15];
/** How much sky light the underside of a form gets, and its top: what shapes the side of an animal the sun isn't on. */
export const ACTOR_SKY: readonly [number, number] = [0.42, 1.2];

/** The darkest step of the toon ramps (models.ts, groundpaint.ts): 0x94 of 255. */
export const RAMP_DARK = 0.58;
/** How much of the sun a side facing dead away from it still gets: a little, for softness. Animals and rides get more, so they stay easy to read. */
export const SHADE_SIDE = 0.12;
export const SHADE_SIDE_ACTOR = 0.4;
/** How sunlit level ground is: what the ramp gives it, so shaping the slopes leaves the island as bright as it was. */
export const GROUND_LEVEL = 0.9;

/** How far a cloud's shade cools, against a cast shadow's: it is wide and thin, and as blue as those, grass under it goes a murky teal. */
export const CLOUD_COOL = 0.3;

/** How much sun the crown of a tree gets on the side turned from it, and where it faces the sun: it rolls smoothly between. */
export const LEAF_SIDE = 0.1;
export const LEAF_TOP = 1.3;
/** How much of the sun gets down to a crown's underside and into its creases. */
export const LEAF_DEEP = 0.25;
/** How much brighter its sunlit edges are, where the light comes through the outermost leaves. */
export const LEAF_EDGE = 1;
/** How much sun comes through leaves, and through the grass along a hill's crest, when you look toward it. */
export const LEAF_THROUGH = 2.6;
export const GRASS_THROUGH = 1.8;

/**
 * How much further over the land's gentle slopes lean, for the light alone: most are only a few degrees, too little for
 * the sun to shape. The steeper a slope is, the less is added, so hillsides never go black.
 */
export const GROUND_RELIEF = 3;

/** How far from the camera (meters) you still look down between the blades of grass, into their own shade: all of it, and none. */
export const BLADES_NEAR: readonly [number, number] = [9, 20];

/** How much brighter than level ground a crest turned to the sun gets, at most: on grass, and on snow, which is nearly white already. */
export const GROUND_CREST = 0.6;
export const SNOW_CREST = 0.1;

/**
 * Soft swells in the land, for the light alone. An island is one smooth dome, and one smooth dome takes one even light;
 * a meadow rolls, and the sun finds a crest and a hollow every dozen meters. The ground itself, and what drives on it, is
 * as smooth as ever. Several waves crossing, each: meters from crest to crest, which way it runs (radians from x, all
 * within 50 degrees of the sun's, or the light would hardly show them), its share, and where it starts. The starts are
 * picked so that both teams set out in the light they had before, over a hill that rolls (see air.test.ts).
 */
const SWELLS: ReadonlyArray<readonly [number, number, number, number]> = [
  [26, 0.25, 1, 3.4],
  [19, -0.65, 1, 4.93],
  [15.5, 0.8, 0.9, 2.28],
  [12, -0.2, 0.8, 2.92],
  [9.5, 0.5, 0.6, 4.74],
  [7.5, -0.85, 0.4, 3.54],
];
/** How steep the swells are on average (rise over run), before GROUND_RELIEF leans them further. */
export const SWELL_TILT = 0.16;
/** The same waves as the sums want them: how fast each goes round along x and z, how far it climbs along each, and its start. */
const WAVES = SWELLS.map(([long, way, share, start]) => {
  const climb = (SWELL_TILT * share) / Math.sqrt(SWELLS.reduce((sum, wave) => sum + wave[2] ** 2, 0) / 2);
  const round = (Math.PI * 2) / long;
  return [Math.cos(way) * round, Math.sin(way) * round, Math.cos(way) * climb, Math.sin(way) * climb, start];
});

/** How steeply the swells climb at (x, z), along x and along z. */
export function swellSlope(x: number, z: number, out: { x: number; y: number }): void {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    const c = Math.cos(x * w[0] + z * w[1] + w[4]);
    sx += c * w[2];
    sz += c * w[3];
  }
  out.x = sx;
  out.y = sz;
}

/** How much the swells count on ground this upright (its normal's y): in full on a meadow, not at all on what is steep enough to be rock. */
const swellShare = (up: number) => Math.min(1, Math.max(0, (up - 0.87) / 0.09));

const swell = new THREE.Vector2();
const lean = new THREE.Vector3();
/**
 * How sunlit grass is at (x, z), where the land climbs by `climbX` along x and `climbZ` along z, swells and all: the same
 * sum as the shader's (GROUND_LEVEL where it lies level).
 */
export function landLight(x: number, z: number, climbX: number, climbZ: number): number {
  swellSlope(x, z, swell);
  const k = swellShare(1 / Math.hypot(climbX, 1, climbZ));
  lean.set(-climbX - swell.x * k, 1, -climbZ - swell.y * k).normalize();
  const further = GROUND_RELIEF / (1 + (GROUND_RELIEF - 1) * Math.hypot(lean.x, lean.z));
  const facing = Math.max(0, lean.set(lean.x * further, lean.y, lean.z * further).normalize().dot(SUN_DIR)) / SUN_DIR.y;
  const light = facing < 1 ? facing ** 1.6 : 1 + GROUND_CREST * (1 - Math.exp(2 * (1 - facing)));
  return GROUND_LEVEL * (light + (1 - light) * 0.22);
}

/**
 * A tuft's tint (0 to 255, added to `out`) for the light where it grows: as it is on level ground, darker and cooler on a
 * flank (a little less so than the ground there: its roots are dark already).
 */
export function tuftTint(light: number, out: number[]): void {
  const k = Math.min(1, 0.2 + (0.8 * light) / GROUND_LEVEL);
  for (const sky of [0.05, 0.16, 0.55]) out.push(Math.round(255 * (sky + (1 - sky) * k)));
}

/** Roll the ground's normals with the swells, where `rolls` says so (not what is built flat). */
export function rollGround(geo: THREE.BufferGeometry, rolls: (i: number) => boolean): void {
  const pos = geo.attributes.position;
  const normal = geo.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (!rolls(i)) continue;
    n.fromBufferAttribute(normal, i);
    const k = swellShare(n.y);
    if (k <= 0) continue;
    swellSlope(pos.getX(i), pos.getZ(i), swell);
    // As if the ground's own slope and the swell's were added up.
    n.set(n.x - swell.x * k * n.y, n.y, n.z - swell.y * k * n.y).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}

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

  // Sides turned from the sun: the toon ramps' darkest step is over half the sun (RAMP_DARK), so a side facing dead away
  // was nearly as bright as a lit one and nothing had a shadow side. Here the same steps run down to SHADE_SIDE.
  const ramp = "return vec3( texture2D( gradientMap, coord ).r );";
  if (!C.gradientmap_pars_fragment.includes(ramp)) throw new Error("shade: the toon ramp lookup has changed");
  C.gradientmap_pars_fragment = `#ifdef FC_GROUND
	// How warm the ground's own color is here (sand, dirt), set before the lights are added up.
	float fcWarmth = 0.0;
	// Which way the ground faces, its slopes leaned over by GROUND_RELIEF (set with the lights).
	vec3 fcGroundN;
	// How much brighter than level a crest can get here (set with the lights).
	float fcCrest = 0.0;
	// Where between a grass blade's root and its tip (about -0.4 to 0.4, set by the paint, see groundpaint.ts).
	float fcBladeAt = 0.0;
#endif
#if defined( FC_GROUND ) || defined( FC_LEAF )
	// Where the sun stands, as the camera sees it (set with the lights).
	vec3 fcSunView;
#endif
${C.gradientmap_pars_fragment}`.replace(
    ramp,
    `float fcRamp = texture2D( gradientMap, coord ).r;
		float fcStep = clamp( ( fcRamp - ${RAMP_DARK.toFixed(3)} ) / ${(1 - RAMP_DARK).toFixed(3)}, 0.0, 1.0 );
		#if defined( DOUBLE_SIDED )
			// Thin things (grass blades, petals, flags) let the light through, so their far side stays soft.
			return vec3( fcRamp );
		#elif defined( FC_LEAF )
			// A crown takes the sun's real angle too: one soft roll from a sunlit top to a deep underside, not flat steps.
			if ( dot( lightDirection, fcSunView ) > 0.999 ) return vec3( mix( ${LEAF_SIDE.toFixed(3)}, ${LEAF_TOP.toFixed(3)}, smoothstep( 0.22, 0.95, coord.x ) ) );
			return vec3( mix( ${SHADE_SIDE.toFixed(3)}, 1.0, fcStep ) );
		#elif defined( FC_ACTOR )
			return vec3( mix( ${SHADE_SIDE_ACTOR.toFixed(3)}, 1.0, fcStep ) );
		#elif defined( FC_GROUND )
			// The land takes the sun's real angle, not the ramp's steps: just as bright as before where it lies level,
			// brighter on crests turned to the sun, falling off down the flanks turned from it (sand and dirt less far, so
			// a beach on the far side of an island still looks sunny).
			if ( dot( lightDirection, fcSunView ) > 0.999 ) {
				float fcSlope = max( dot( fcGroundN, lightDirection ), 0.0 ) / ${SUN_DIR.y.toFixed(4)};
				fcSlope = fcSlope < 1.0 ? pow( fcSlope, 1.6 ) : 1.0 + fcCrest * ( 1.0 - exp( 2.0 * ( 1.0 - fcSlope ) ) );
				return vec3( ${GROUND_LEVEL.toFixed(2)} * mix( fcSlope, 1.0, mix( 0.22, 0.55, fcWarmth ) ) );
			}
			return vec3( mix( ${SHADE_SIDE.toFixed(3)}, 1.0, fcStep ) );
		#else
			return vec3( mix( ${SHADE_SIDE.toFixed(3)}, 1.0, fcStep ) );
		#endif`,
  );

  // The hooks a shaded material sets: how much sun and how much sky reach this point.
  C.lights_pars_begin = `${C.lights_pars_begin}
#if !defined( FC_GROUND ) && !defined( FC_LEAF )
	// Where the sun stands, as the camera sees it: worked out once a pixel, before the lights are added up.
	vec3 fcSunView;
#endif
// The sun is the one light along the sun's direction (the rim light comes from elsewhere).
bool fcIsSun( const in vec3 dir ) {
	return dot( dir, fcSunView ) > 0.999;
}
#ifdef FC_SHADE
	float fcSun = 1.0;
	float fcAO = 1.0;
	// How much of the sun this point really gets, once shadows and its own facing are counted (set as lights are added).
	float fcLit = 1.0;
	float fcSunPart( const in vec3 dir ) {
		return fcIsSun( dir ) ? fcSun : 1.0;
	}
#endif
`;
  let b = C.lights_fragment_begin;
  const dirAt = b.indexOf("getDirectionalLightInfo( directionalLight, directLight );");
  const reAt = b.indexOf("RE_Direct(", dirAt);
  if (dirAt < 0 || reAt < 0) throw new Error("shade: lights_fragment_begin has changed");
  b = `${b.slice(0, reAt)}#ifdef FC_SHADE
		directLight.color *= fcSunPart( directLight.direction );
		if ( fcIsSun( directLight.direction ) ) {
			// What's left of the sun after its shadow and the baked shade, and none on sides turned from it.
			float fcGot = dot( directLight.color, vec3( 1.0 ) ) / max( dot( directionalLight.color, vec3( 1.0 ) ), 1e-4 );
			#ifdef FC_GROUND
				// Flanks cool as they turn from the sun, well before they're in the dark.
				fcLit = clamp( fcGot, 0.0, 1.0 ) * ( 1.0 - ${CLOUD_COOL.toFixed(2)} * fcCloud ) * smoothstep( 0.1, ${(SUN_DIR.y * 0.96).toFixed(4)}, dot( fcGroundN, directLight.direction ) );
			#else
				fcLit = clamp( fcGot, 0.0, 1.0 ) * ( 1.0 - ${CLOUD_COOL.toFixed(2)} * fcCloud ) * smoothstep( 0.0, 0.25, dot( geometryNormal, directLight.direction ) );
			#endif
		} else {
			// The rim light from the far side is a highlight: it doesn't fill the shade.
			directLight.color *= mix( 0.45, 1.0, fcLit );
		}
		#endif
		#ifdef FC_ACTOR
			directLight.color = mix( directLight.color, vec3( dot( directLight.color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), mix( mix( ${ACTOR_SUN_WHITE[0].toFixed(2)}, ${ACTOR_SUN_WHITE[1].toFixed(2)}, smoothstep( 0.15, 0.6, ( diffuseColor.r - diffuseColor.b ) / max( diffuseColor.r, 0.01 ) ) ), ${ACTOR_SUN_WHITE[2].toFixed(2)}, smoothstep( 0.3, 0.65, min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) ) ) );
		#endif
		// Clouds drifting over (see atmos.ts) take the sunlight and leave the sky's.
		if ( fcIsSun( directLight.direction ) ) directLight.color *= 1.0 - fcCloud;
		#if defined( FC_LEAF ) || defined( FC_GROUND )
			if ( fcIsSun( directLight.direction ) ) fcSunHere = directLight.color;
		#endif

		${b.slice(reAt)}`;
  C.lights_fragment_begin = `fcSunView = normalize( ( viewMatrix * vec4( ${glslVec(SUN_DIR)}, 0.0 ) ).xyz );
#ifdef FC_GROUND
	fcWarmth = smoothstep( 0.0, 0.25, ( diffuseColor.r - diffuseColor.g ) / max( diffuseColor.r, 0.001 ) );
	fcCrest = clamp( ${(GROUND_CREST + 0.25).toFixed(2)} - 1.25 * min( diffuseColor.g, diffuseColor.b ), ${SNOW_CREST.toFixed(2)}, ${GROUND_CREST.toFixed(2)} );
	vec3 fcUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
	vec3 fcTilt = normal - fcUp * dot( normal, fcUp );
	fcGroundN = normalize( normal + fcTilt * ( ${GROUND_RELIEF.toFixed(2)} / ( 1.0 + ${(GROUND_RELIEF - 1).toFixed(2)} * length( fcTilt ) ) - 1.0 ) );
#endif
// How much cloud shade falls here (see atmos.ts), as much on animals and their rides as on the ground. (Measured: with
// less they're harder to spot. Most rides are dark, and stand out by being darker than what's behind them.) Gifts are
// bright, and stand out by staying in the sun.
float fcCloud = 0.0;
#if defined( USE_FOG ) && !defined( FC_GIFT )
	if ( fogAtmo2.y > 0.0 ) fcCloud = fogAtmo2.y * fogCloud( vFogWorld.xz );
#endif
#ifdef FC_LEAF
	fcSun *= mix( ${LEAF_DEEP.toFixed(2)}, 1.0, smoothstep( 0.45, 0.95, fcAO ) );
#endif
#if defined( FC_LEAF ) || defined( FC_GROUND )
	// The sunlight that reaches this point, before which way it faces is counted.
	vec3 fcSunHere = vec3( 0.0 );
#endif
${b}`;
  C.lights_fragment_end = `${C.lights_fragment_end}
#ifdef FC_LEAF
	float fcEdge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
	reflectedLight.directDiffuse *= 1.0 + ${LEAF_EDGE.toFixed(2)} * fcEdge * fcEdge * fcEdge;
#endif
#if defined( FC_LEAF ) || defined( FC_GROUND )
	// Looking toward the sun, its light comes through what is thin: crowns burn at their edges, and grass along a crest.
	float fcInto = max( dot( - geometryViewDir, fcSunView ), 0.0 );
	float fcThin = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
	#ifdef FC_GROUND
		// Grass only: snow, sand and rock are solid.
		float fcGreen = smoothstep( 0.1, 0.35, ( diffuseColor.g - max( diffuseColor.r, diffuseColor.b ) ) / max( diffuseColor.g, 0.001 ) );
		// Close by you look down between the blades, into their own shade, deepest against the light, where their shaded
		// sides face you. Toward a crest, and further off, you see only their sunlit tips.
		float fcDown = fcGreen * clamp( ( 0.95 - fcThin ) * 2.9, 0.0, 1.0 ) * clamp( ( ${BLADES_NEAR[1].toFixed(1)} - dot( vViewPosition, geometryViewDir ) ) * ${(1 / (BLADES_NEAR[1] - BLADES_NEAR[0])).toFixed(4)}, 0.0, 1.0 );
		float fcRoots = clamp( 0.58 - 2.63 * fcBladeAt, 0.0, 1.0 );
		reflectedLight.directDiffuse *= 1.0 - vec3( 0.7, 0.58, 0.4 ) * ( fcDown * ( 0.35 + 0.65 * fcInto ) * ( 0.25 + 0.75 * fcRoots ) );
		float fcThrough = ${GRASS_THROUGH.toFixed(2)} * fcGreen * ( 1.0 - fcDown * ( 0.35 + 0.65 * fcRoots ) );
	#else
		float fcThrough = ${LEAF_THROUGH.toFixed(2)};
	#endif
	reflectedLight.directDiffuse += fcSunHere * BRDF_Lambert( diffuseColor.rgb ) * vec3( 1.1, 1.1, 0.6 ) * fcThrough * fcInto * fcInto * fcThin * fcThin;
#endif
#ifdef FC_SHADE
	reflectedLight.indirectDiffuse *= fcAO;
	// Shade is lit by the blue sky alone (no warm light bounced from sunlit ground): where the sun doesn't reach, the fill cools.
	// Warm things (sand, dirt, bark, brown rock) keep most of their warmth there: cooled like grass, a beach on the far
	// side of an island looked like asphalt.
	float fcWarm = 0.75 * smoothstep( 0.0, 0.25, ( diffuseColor.r - diffuseColor.g ) / max( diffuseColor.r, 0.001 ) );
	#ifdef FC_ACTOR
		vec3 fcOwn = mix( vec3( ${SHADE_COOL_ACTOR.map((v) => v.toFixed(3)).join(", ")} ), vec3( ${SHADE_WARM_ACTOR.map((v) => v.toFixed(3)).join(", ")} ), fcWarm / 0.75 );
		// From above: the top of a head, a back and a fender are bright, and what's under them isn't.
		float fcUpward = dot( geometryNormal, viewMatrix[ 1 ].xyz ) * 0.5 + 0.5;
		reflectedLight.indirectDiffuse *= mix( fcOwn, vec3( 1.0 ), fcLit ) * mix( ${ACTOR_SKY[0].toFixed(2)}, ${ACTOR_SKY[1].toFixed(2)}, fcUpward );
	#else
		reflectedLight.indirectDiffuse *= mix( mix( vec3( ${SHADE_COOL.map((v) => v.toFixed(3)).join(", ")} ), vec3( 1.0 ), fcWarm ), vec3( 1.0 ), fcLit );
		reflectedLight.indirectDiffuse += vec3( ${SHADE_TINT.map((v) => v.toFixed(3)).join(", ")} ) * ( 1.0 - fcLit ) * ( 1.0 - fcWarm ) * fcAO;
	#endif
#endif
`;
}

/** Light a tree's crown softly, by the sun's real angle (see LEAF_SIDE). */
export function leafLit<T extends THREE.Material>(mat: T): T {
  mat.defines = { ...(mat.defines ?? {}), FC_LEAF: "" };
  return mat;
}

/** How much sun (x) and sky (y) reach something that moves about: set each frame from the baked shade. */
export type ShadeUniform = { value: THREE.Vector2 };

/**
 * Let a toon material step into the shade: its sun is scaled by `shade.x`
 * and its sky by `shade.y` (one uniform, which every material of an animal
 * shares, set each frame where it stands), and the animals' rim of light
 * dims with the sun (a rim is a highlight, and shade takes highlights away).
 *
 * `instanced`: a batch of many, each with its own shade in its instance
 * color (x: sun, y: sky) in place of a tint; `shade` is then unused.
 *
 * Chains onto what the material already does, and keeps it apart in
 * three.js's program cache.
 */
export function shadeToon(mat: THREE.Material, shade: ShadeUniform | null, instanced = false): void {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  const ownKey = beforeKey !== THREE.Material.prototype.customProgramCacheKey;
  // FC_ACTOR: the far air holds back from animals and their rides (see atmos.ts).
  mat.defines = { ...(mat.defines ?? {}), FC_SHADE: "", FC_ACTOR: "" };
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    if (instanced) {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFcShade;").replace(
        "#include <color_vertex>",
        `#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	// Not a tint: how much sun and sky reach this one.
	vFcShade = instanceColor.xy;
#else
	vFcShade = vec2( 1.0 );
#endif`,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vFcShade;")
        .replace("#include <lights_fragment_begin>", "fcSun = vFcShade.x;\nfcAO = vFcShade.y;\n#include <lights_fragment_begin>");
    } else {
      shader.uniforms.uFcShade = shade ?? { value: new THREE.Vector2(1, 1) };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec2 uFcShade;")
        .replace("#include <lights_fragment_begin>", "fcSun = uFcShade.x;\nfcAO = uFcShade.y;\n#include <lights_fragment_begin>");
    }
    // The animals' rim of light (see critters.ts) dims in the shade.
    shader.fragmentShader = shader.fragmentShader.replace("* 0.2 * (1.0 - vInk)", "* 0.2 * (1.0 - vInk) * mix( 0.2, 1.0, fcSun )");
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${ownKey ? beforeKey.call(this) : before.toString()}|shade${instanced ? "-i" : ""}`;
  };
  mat.needsUpdate = true;
}

/** The stand-out twin of each material, made once (see standOut). */
const twins = new WeakMap<THREE.Material, THREE.Material>();

/**
 * Keep everything under `root` easy to spot, like a gift: a softer dark side
 * and little of the far air, as the animals have (FC_ACTOR), and no cloud
 * shade (FC_GIFT). Its materials may be shared with other things, so it gets
 * twins of its own.
 */
export function standOut(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    let twin = twins.get(mesh.material);
    if (!twin) {
      twin = mesh.material.clone();
      twin.defines = { ...(twin.defines ?? {}), FC_ACTOR: "", FC_GIFT: "" };
      twins.set(mesh.material, twin);
    }
    mesh.material = twin;
  });
}

/**
 * How much sun and sky reach something `height` tall standing at (x, z),
 * from the baked shade's numbers at two spots: the sun where its body's
 * middle would cast its shadow on the ground (the sun's ray through it
 * meets the ground there), the sky at its feet, softened, since only its
 * lower half is down among what hides the sky.
 */
export function shadeFor(sample: (x: number, z: number) => { sun: number; sky: number }, x: number, z: number, height: number, out: THREE.Vector2): THREE.Vector2 {
  const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z);
  const run = ((height * 0.55) / SUN_DIR.y) * flat;
  const sun = sample(x - (SUN_DIR.x / flat) * run, z - (SUN_DIR.z / flat) * run).sun;
  const sky = sample(x, z).sky;
  return out.set(sun, 1 - 0.55 * (1 - sky));
}

/**
 * How much a stand-in's color (see crowd.ts) dims in the shade: about what
 * the sun and the sky add to a toon body, which is lit mostly by the sun.
 */
export function tokenShade(sun: number, sky: number): number {
  return (0.62 + 0.38 * sun) * (0.8 + 0.2 * sky);
}
