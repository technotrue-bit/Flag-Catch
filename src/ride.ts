/**
 * What the rides are made of. The animals' own light (plush.ts) draws every
 * hard part as the same matte toy plastic; this adds the materials a vehicle
 * is told apart by, on top of it:
 *
 * - PAINT: clearcoat over color. A tight glint of the sun, and the sky and
 *   ground mirrored in it, stronger toward the edges, with the horizon as a
 *   line that slides over the bodywork as the ride turns.
 * - STEEL: bare metal, mirroring the same sky in its own color.
 * - LAMP: a light that's on.
 * - RUBBER: matte, with a faint broad sheen. Plastic's highlight is brighter
 *   than black rubber itself, and turned the edges of a tread to bronze.
 * - IRON: rough cast iron, matte and pitted: a frame, a housing.
 *
 * Which one a part is rides in aSoft, in the gap between plastic (0) and an
 * eye's gloss (-1), or just short of an animal's skin (0.45) for what's matte,
 * so it costs no memory and no draws. From PAINT to STEEL is paint with more
 * and more of it worn off. The mirrored sky is
 * the scene's own fill light, so it follows the time of day.
 */
import * as THREE from "three";
import { WEAR_SIZE, wearTexture } from "./wear";

export const PAINT = -0.2;
export const STEEL = -0.4;
/** Steel scraped bright by what it's driven into: the edge of a blade. */
export const SCRAPED = -0.42;
/** Steel that slides past the ride, as a track's links do. It has no marks, or they would jump from link to link. */
export const LINKS = -0.44;
export const LAMP = -0.6;
export const RUBBER = 0.35;
export const IRON = 0.22;

/** Paint with `gone` of it (0 to 1) worn away to the metal. */
export const worn = (gone: number): number => PAINT + (STEEL - PAINT) * gone;

const near = (code: number) => `step( abs( vSoft - (${code.toFixed(2)}) ), 0.05 )`;
/** Flakes under the lacquer throw light back in the paint's own color, as bright as it goes; only the lacquer's own glint is white. */
const FLAKES = "mix( vec3( 1.0 ), material.diffuseColor / max( max( material.diffuseColor.r, max( material.diffuseColor.g, material.diffuseColor.b ) ), 0.25 ), 0.7 )";

/**
 * The world as a shiny surface mirrors it along `seen` (in the camera's space): dark ground, brightest sky just over the
 * horizon, a deep blue band above that, and a great soft cloud overhead. A panel that curves goes through all of them,
 * so it rolls from light to dark and back. Round the sun the whole sky glows, so what faces that way is bright and what
 * faces away is deep. `soft` blurs it all, as brushed metal does.
 */
const RIDE_SKY = /* glsl */ `
#if NUM_HEMI_LIGHTS > 0
vec3 rideSky( const in vec3 seen, const in float soft ) {
	vec3 way = inverseTransformDirection( seen, viewMatrix );
	vec2 round = way.xz / max( length( way.xz ), 0.001 );
	float hills = 0.06 + 0.08 * round.x * round.y + 0.03 * round.x * ( 4.0 * round.x * round.x - 3.0 );
	float turns = 1.4 * round.x * round.y + 0.45 * round.y * ( 4.0 * round.y * round.y - 3.0 );
	vec3 sky = hemisphereLights[ 0 ].skyColor * mix( vec3( 3.4, 3.0, 2.7 ), vec3( 0.4, 0.55, 0.85 ), smoothstep( 0.0, 0.5, way.y ) );
	float cloud = smoothstep( 0.84, 0.95, way.y + 0.04 * turns );
	sky += cloud * ( 1.0 - 2.0 * soft ) * ( 2.0 + 1.5 * hemisphereLights[ 0 ].skyColor );
	#if NUM_DIR_LIGHTS > 0
	sky += directionalLights[ 0 ].color * pow( max( dot( way, inverseTransformDirection( directionalLights[ 0 ].direction, viewMatrix ) ), 0.0 ), 5.0 ) * 0.8;
	#endif
	vec3 land = hemisphereLights[ 0 ].groundColor * mix( 0.9, 0.12, smoothstep( -0.8, 0.0, way.y ) );
	return mix( land, sky, smoothstep( hills - 0.03 - soft, hills + 0.03 + soft, way.y ) ) * RECIPROCAL_PI;
}
#endif
`;

/** Tiles of wear to a meter: for blotches, for the scrapes in steel, across them and along, and for the pits in iron. */
const CHIPS = 2.4;
const SCRAPE = [14, 0.5] as const;
const PITS = 8;

/**
 * What the surface is here, worked out before the light (see RIDE_SURFACE): how much of it is paint, bare steel or
 * something matte, how clean the lacquer is, and how freshly scraped the steel.
 */
const RIDE_PARTS = /* glsl */ `
float ridePaint = 0.0;
float rideSteel = 0.0;
float rideMatte = 0.0;
float rideIron = 0.0;
float rideShine = 1.0;
float rideBright = 0.0;
#ifdef WEAR
uniform sampler3D uWear;
#endif
`;

/**
 * Goes where the normal is known. Paint gives way to steel by how much of a part's is worn (see `worn`), and with
 * WEAR there's a surface to it: an edge, which shows as a place where the normal turns quickly across the screen, is
 * paler, and chipped through to the metal in places; steel is scraped along the way the ride goes; iron is pitted;
 * and dirt packs in where little light gets.
 */
export const RIDE_SURFACE = /* glsl */ `{
	float metal = step( -0.45, vSoft ) * step( vSoft, -0.15 );
	float bare = clamp( ( ${PAINT.toFixed(2)} - vSoft ) * ${(1 / (PAINT - STEEL)).toFixed(1)}, 0.0, 1.0 );
	float gone = step( 0.5, bare );
	rideIron = ${near(IRON)};
	rideMatte = rideIron + ${near(RUBBER)};
	#ifdef WEAR
	vec3 across = dFdx( vViewPosition );
	vec3 down = dFdy( vViewPosition );
	float bend = - dot( dFdx( normal ), across ) - dot( dFdy( normal ), down );
	float span = max( dot( across, across ), dot( down, down ) );
	if ( vSoft < 0.4 && vSoft > -0.5 && vInk < 0.5 ) {
		float size = 0.5 * log2( span ) + ${Math.log2(WEAR_SIZE * CHIPS).toFixed(2)};
		// (Turned off the ride's own axes, or its flat panels would show the tile's grid.)
		vec2 chip = textureLod( uWear, vec3( dot( vMade, vec3( 2.0, - 2.0, 1.0 ) ), dot( vMade, vec3( 1.0, 2.0, 2.0 ) ), dot( vMade, vec3( 2.0, 1.0, - 2.0 ) ) ) * ${(CHIPS / 3).toFixed(3)}, size ).rg;
		vec2 scrape = textureLod( uWear, vMade * mix( vec3( ${SCRAPE[0].toFixed(1)}, ${SCRAPE[1].toFixed(1)}, ${SCRAPE[1].toFixed(1)} ), vec3( ${PITS.toFixed(1)} ), rideIron ), size + ${Math.log2(SCRAPE[0] / CHIPS).toFixed(2)} - ${Math.log2(SCRAPE[0] / PITS).toFixed(2)} * rideIron ).rg;
		float edge = smoothstep( 15.0, 45.0, bend / max( dot( across, across ) + dot( down, down ), 1e-9 ) ) * ( 1.0 - smoothstep( 4e-5, 3e-4, span ) );
		// Worn paint goes in flakes and scrapes, new paint only in chips off its edges.
		float held = mix( chip.r, clamp( 0.5 + 1.25 * ( 0.5 * chip.r + 0.5 * scrape.r - 0.5 ), 0.0, 1.0 ), smoothstep( 0.08, 0.3, bare ) );
		// (A little wear shows only along the edges: a flat panel keeps its paint until something has scraped it.)
		float take = bare * 1.1 - 0.08 + edge * ( 0.14 + min( 4.0 * bare, 0.3 ) );
		// A chip's edge is as sharp as a pixel can show; where paint is scraped away, it thins.
		float thin = smoothstep( 0.08, 0.3, bare );
		float blur = mix( clamp( 16.0 * sqrt( span ), 0.01, 0.07 ), 0.16, thin );
		gone = max( smoothstep( held - blur, held + blur, take ), step( 0.99, bare ) );
		// The paint's own thickness shows as a pale rim round what's gone.
		float rim = ( smoothstep( held - blur - 0.035, held - blur, take ) - gone ) * ( 1.0 - thin ) * smoothstep( 0.0, 0.05, take );
		float paint = metal * ( 1.0 - gone );
		float steel = metal * gone;
		// Scrapes where something drags along it, a faint cloudiness on the rest.
		float drawn = steel * ( abs( vSoft - ${SCRAPED.toFixed(2)} ) < 0.005 ? 1.0 : thin * ( 1.0 - step( 0.99, bare ) ) );
		float satin = steel * step( abs( vSoft - ${STEEL.toFixed(2)} ), 0.005 );
		vec3 c = diffuseColor.rgb;
		c = mix( c, c * 1.3 + 0.05, paint * max( 0.6 * edge, 0.4 * rim ) );
		c = mix( c, vec3( 0.25, 0.275, 0.33 ), steel * ( 1.0 - step( 0.99, bare ) ) );
		c *= 1.0 + drawn * ( 0.3 * scrape.r - 0.15 + 0.5 * edge ) + satin * ( 0.24 * chip.r - 0.12 ) + steel * 0.5 * edge + rideIron * ( 0.14 * scrape.r + 0.12 * chip.r - 0.13 + 0.9 * edge );
		// Dirt, down in the seams and round the bolts. (A part that only stands in another's shade is never this dark.)
		float dirt = smoothstep( 0.3, 0.1, vOcc ) * ( 0.4 + 0.6 * chip.g ) * ( 1.0 - ${near(RUBBER)} );
		c = mix( c, vec3( 0.105, 0.075, 0.045 ), 0.7 * dirt );
		diffuseColor.rgb = c;
		// (Lacquer that's worn is smeared, too.)
		rideBright = drawn;
		rideShine = ( 1.0 - 0.8 * dirt ) * ( 1.0 + ( chip.g - 0.5 ) * ( 0.06 + 0.3 * smoothstep( 0.0, 0.05, bare ) ) );
		normal = normalize( normal + normalMatrix * ( drawn * vec3( 0.4 * ( scrape.g - 0.5 ), 0.0, 0.0 ) + satin * 0.07 * vec3( chip - 0.5, 0.0 ) + rideIron * 0.28 * vec3( scrape - 0.5, 0.0 ) ) );
		// What's gone lies a little lower, so a chip has an edge that catches the light and one that's in shade.
		float step0 = 0.0018 * metal * ( 1.0 - thin );
		vec3 r1 = cross( normal, down );
		vec3 r2 = cross( across, normal );
		float det = - dot( across, r1 );
		normal = normalize( abs( det ) * normal + sign( det ) * step0 * ( dFdx( gone ) * r1 + dFdy( gone ) * r2 ) );
	}
	#endif
	rideSteel = metal * gone;
	ridePaint = metal - rideSteel;
}
`;

/**
 * Give the animals' shader the surface of a ride: `made` is the GLSL for where on its mesh a pixel is, for a shader that
 * already knows.
 */
export function rideWear(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, made?: string): void {
  shader.uniforms.uWear = { value: wearTexture() };
  const own = made ? `#define vMade ${made}` : "varying vec3 vMade;\nuniform mat3 normalMatrix;";
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n#ifndef CROWD\n#define WEAR\n${own}\n#endif`);
  if (made) return;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\n#ifndef CROWD\nvarying vec3 vMade;\n#endif")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifndef CROWD\nvMade = position;\n#endif");
}

/** Goes after the plush light's own functions, which it calls. */
export const RIDE_LIGHTS = /* glsl */ `${RIDE_PARTS}${RIDE_SKY}
/** How bright and pure a color is: 1 for yellow or a team's blue, 0 for white, gray or a deep green. In the shade those keep a glow, as enamel does, where plain dimming turns yellow to brown. */
float vivid( const in vec3 c ) {
	float most = max( c.r, max( c.g, c.b ) );
	return ( 1.0 - min( c.r, min( c.g, c.b ) ) / max( most, 0.001 ) ) * smoothstep( 0.4, 0.95, most );
}

void RE_Direct_Ride( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	if ( rideMatte > 0.5 ) {
		float w = smoothstep( -0.2, 1.0, dot( geometryNormal, directLight.direction ) );
		float occ = pow( vOcc, 1.5 );
		float sheen = pow( max( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ), 0.0 ), 10.0 ) * ( 0.035 + 0.03 * rideIron ) * w * occ * ( 1.0 - vInk );
		vec3 warm = mix( directLight.color, vec3( dot( directLight.color, vec3( 0.3, 0.59, 0.11 ) ) ), 0.55 * rideIron );
		reflectedLight.directDiffuse += warm * ( mix( vec3( 0.36, 0.38, 0.5 ), vec3( 1.15 ), w ) * mix( 1.0, occ, 0.85 ) * BRDF_Lambert( material.diffuseColor ) + sheen );
		return;
	}
	// Paint, steel and plastic take half the yellow off the sun, and what's pale eases off before it burns out: a white
	// shell keeps its color and its shape in full sun instead of glowing.
	float hard = step( -0.5, vSoft ) * step( vSoft, 0.1 );
	float paint = ridePaint;
	float steel = rideSteel;
	const vec3 weigh = vec3( 0.3, 0.59, 0.11 );
	IncidentLight sun = directLight;
	sun.color = mix( sun.color, vec3( dot( sun.color, weigh ) ), 0.5 * hard );
	float nl = dot( geometryNormal, directLight.direction );
	float nh = max( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ), 0.0 );
	ReflectedLight own = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	if ( paint > 0.5 ) {
		// Deep in the shade, and brightest where the flakes under the lacquer throw the sun back at you.
		float w = smoothstep( -0.25, 1.0, nl );
		vec3 level = mix( vec3( 0.2, 0.21, 0.3 ) * ( 1.0 + 2.3 * vivid( material.diffuseColor ) ), vec3( 0.68 + 0.5 * pow( nh, 5.0 ) ), w ) * pow( vOcc, 1.3 );
		own.directDiffuse = level * sun.color * BRDF_Lambert( material.diffuseColor );
	} else RE_Direct_Toon( sun, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, own );
	vec3 lit = own.directDiffuse;
	float pale = 0.35 * max( lit.r, max( lit.g, lit.b ) ) + 0.65 * min( lit.r, min( lit.g, lit.b ) );
	// (Bare metal has little color of its own: it's nearly all what it mirrors.)
	reflectedLight.directDiffuse += lit * ( 1.0 - 0.55 * steel ) / ( 1.0 + hard * 1.5 * max( pale - 0.3, 0.0 ) );
	if ( paint + steel > 0.5 ) {
		float shows = ( 1.0 - vInk ) * smoothstep( 0.0, 0.15, nl );
		// A hot core that rolls off over a hand's breadth of a curved panel; less on pale paint, which is near white already.
		float soft = pow( nh, 90.0 ) * 0.25 * ( 1.0 - 0.85 * smoothstep( 0.25, 0.6, dot( material.diffuseColor, weigh ) ) );
		vec3 glint = paint * ( pow( nh, 700.0 ) * 0.9 + soft * ${FLAKES} ) + steel * mix( material.diffuseColor, vec3( 1.0 ), 0.3 ) * ( pow( nh, 45.0 ) * 0.2 + pow( nh, 10.0 ) * 0.09 );
		// (None down in a seam or an intake.)
		reflectedLight.directDiffuse += glint * shows * vOcc * rideShine * sun.color;
	}
}

void RE_IndirectDiffuse_Ride( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	float paint = ridePaint;
	float steel = rideSteel;
	ReflectedLight own = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	RE_IndirectDiffuse_Toon( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, own );
	#if NUM_HEMI_LIGHTS > 0
	// Paint falls off toward its undersides, which see only the ground.
	own.indirectDiffuse *= mix( 1.0, smoothstep( -1.1, 0.7, dot( geometryNormal, hemisphereLights[ 0 ].direction ) ) * ( 1.0 + 1.3 * vivid( material.diffuseColor ) ), paint );
	reflectedLight.indirectDiffuse += own.indirectDiffuse;
	if ( paint + steel > 0.5 ) {
		vec3 mirror = rideSky( reflect( - geometryViewDir, geometryNormal ), ( 0.28 - 0.18 * rideBright ) * steel );
		float edge = pow( 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 ), 4.0 );
		// White mirrors less, or it would burn out; what's bright and pure, as yellow is, mirrors more, in its own color.
		float pale = smoothstep( 0.25, 0.6, dot( material.diffuseColor, vec3( 0.3, 0.59, 0.11 ) ) );
		vec3 hue = material.diffuseColor / max( max( material.diffuseColor.r, max( material.diffuseColor.g, material.diffuseColor.b ) ), 0.25 );
		vec3 share = paint * ( 0.24 * ( 1.0 - 0.55 * pale ) * ${FLAKES} + 0.5 * vivid( material.diffuseColor ) * hue + 0.45 * edge ) + steel * mix( material.diffuseColor, vec3( 1.0 ), edge ) * ( 1.15 + 0.6 * rideBright );
		reflectedLight.indirectDiffuse += share * mirror * ( 0.15 + 0.85 * vOcc ) * rideShine * ( 1.0 - vInk );
	}
	#else
	reflectedLight.indirectDiffuse += own.indirectDiffuse;
	#endif
	reflectedLight.indirectDiffuse += ${near(LAMP)} * material.diffuseColor * 0.85 * ( 1.0 - vInk );
}

#undef RE_Direct
#undef RE_IndirectDiffuse
#define RE_Direct RE_Direct_Ride
#define RE_IndirectDiffuse RE_IndirectDiffuse_Ride
`;

/**
 * Goes after the glow is read. The game warms your own animal with a faint gold glow, so you find yourself. On black
 * rubber and dark steel that was most of the light there is, and turned them brown, and it dulled every other color of
 * paint and stained white yellow: a hard part takes it only as far as its own color is bright, and paint or anything
 * white takes little. A strong glow, like the frost on a frozen animal, still covers everything.
 */
export const RIDE_GLOW = /* glsl */ `
if ( vSoft < 0.4 ) {
	const vec3 weigh = vec3( 0.2126, 0.7152, 0.0722 );
	float own = dot( diffuseColor.rgb, weigh );
	float bright = clamp( 2.2 * own, 0.06, 1.0 ) * ( 1.0 - 0.75 * max( smoothstep( 0.45, 0.75, own ), ridePaint ) );
	totalEmissiveRadiance *= mix( bright, 1.0, smoothstep( 0.1, 0.18, dot( totalEmissiveRadiance, weigh ) ) );
}
`;

/**
 * Clear glass, for a windscreen or a canopy: what's behind it shows through, less and less toward its edges, where the
 * sky is mirrored in it, and the sun glints off it. One draw for both its sides.
 */
export function glass(tint: string, clear = 0.86): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: tint, transparent: true, opacity: 1 - clear, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.onBeforeCompile = glaze;
  m.customProgramCacheKey = () => "ride-glass";
  return m;
}

function glaze(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace("void main() {", `${RIDE_SKY}\nvoid main() {`).replace(
    // None of the glow your own animal wears, only a strong one (see RIDE_GLOW).
    "#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= smoothstep( 0.1, 0.18, dot( totalEmissiveRadiance, vec3( 0.2126, 0.7152, 0.0722 ) ) );",
  ).replace(
    "#include <opaque_fragment>",
    /* glsl */ `{
		vec3 toEye = normalize( vViewPosition );
		float edge = pow( 1.0 - abs( dot( normal, toEye ) ), 3.0 );
		vec3 seen = reflect( - toEye, normal );
		vec3 mirror = vec3( 0.0 );
		#if NUM_HEMI_LIGHTS > 0
		mirror += rideSky( seen, 0.0 );
		#endif
		float glint = 0.0;
		#if NUM_DIR_LIGHTS > 0
		glint = pow( max( dot( seen, directionalLights[ 0 ].direction ), 0.0 ), 180.0 );
		#endif
		float share = 0.12 + 0.75 * edge;
		float cover = opacity + ( 1.0 - opacity ) * max( share, glint );
		outgoingLight = ( outgoingLight * opacity * 0.5 + mirror * share + glint ) / cover;
		diffuseColor.a = cover;
	}
	#include <opaque_fragment>`,
  );
}

export type P3 = readonly [number, number, number];

/**
 * One solid through a row of rings (each the same number of corners, in the
 * same order), closed at both ends: bodywork that tapers, swells and curves.
 * Edges sharper than `crease` radians stay crisp; the rest are smooth.
 */
export function loft(rings: ReadonlyArray<ReadonlyArray<P3>>, crease = 0.6): THREE.BufferGeometry {
  const n = rings[0].length;
  const tris: P3[] = [];
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let k = 0; k < n; k++) {
      const a = rings[r][k];
      const b = rings[r][(k + 1) % n];
      const c = rings[r + 1][(k + 1) % n];
      const d = rings[r + 1][k];
      tris.push(a, b, c, a, c, d);
    }
  }
  const mid = (ring: ReadonlyArray<P3>): P3 => [0, 1, 2].map((i) => ring.reduce((s, p) => s + p[i], 0) / n) as unknown as P3;
  const [first, last] = [rings[0], rings[rings.length - 1]];
  const [m0, m1] = [mid(first), mid(last)];
  for (let k = 0; k < n; k++) {
    tris.push(m0, first[(k + 1) % n], first[k]);
    tris.push(m1, last[k], last[(k + 1) % n]);
  }
  // Rings may run either way: wind it so its faces look out.
  let volume = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (volume < 0) for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]];
  return creased(tris, crease);
}

/** Triangles with a normal per corner: averaged with the faces round that corner that lean less than `crease` from its own. */
function creased(tris: P3[], crease: number): THREE.BufferGeometry {
  const face: THREE.Vector3[] = [];
  const at = new Map<string, number[]>();
  const key = (p: P3) => p.map((v) => Math.round(v * 1e4)).join(",");
  const keep: P3[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < tris.length; t += 3) {
    a.set(...tris[t]);
    b.set(...tris[t + 1]).sub(a);
    c.set(...tris[t + 2]).sub(a);
    // Its length is its area, so bigger faces count for more. Slivers with none are left out.
    const nor = new THREE.Vector3().crossVectors(b, c);
    if (nor.lengthSq() < 1e-14) continue;
    for (let k = 0; k < 3; k++) {
      const id = key(tris[t + k]);
      if (!at.has(id)) at.set(id, []);
      at.get(id)!.push(face.length);
      keep.push(tris[t + k]);
    }
    face.push(nor);
  }
  const cos = Math.cos(crease);
  const normal = new Float32Array(keep.length * 3);
  for (let i = 0; i < keep.length; i++) {
    const own = face[Math.floor(i / 3)];
    a.set(0, 0, 0);
    for (const f of at.get(key(keep[i]))!) if (face[f].dot(own) >= cos * face[f].length() * own.length()) a.add(face[f]);
    a.normalize().toArray(normal, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(keep.flat()), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  return g;
}

/** A slice across a hull at `z`: half its width at the belly, at its widest and at the deck's edge, and the heights of each. */
export interface Slice {
  z: number;
  belly: number;
  wide: number;
  deck: number;
  low: number;
  line: number;
  top: number;
  /** How much higher the middle of the deck is than its edge. */
  crown?: number;
  /** A raised middle: half its width, and how far it stands up. Every slice of a hull needs one, or none. */
  ridge?: number;
  rise?: number;
}

/** How high a slice's deck is, `x` out from its middle. */
export function deckAt({ deck, top, crown = 0.03, ridge = 0, rise = 0 }: Slice, x: number): number {
  const out = Math.abs(x);
  return top + crown * (1 - (out / deck) ** 2) + rise * THREE.MathUtils.clamp(1 - (out - ridge) / Math.max(rise, 1e-6), 0, 1);
}

/** A symmetrical hull through `slices`, front to back, with a hard shoulder line along its widest part. */
export function hull(slices: readonly Slice[]): THREE.BufferGeometry {
  return loft(
    slices.map((s) => {
      // The foot, and both ends of the bevel along the top, of a raised middle's side.
      const { ridge = 0, rise = 0 } = s;
      const deck = s.ridge === undefined ? [s.deck * 0.5] : [ridge + rise, ridge + Math.min(0.6 * BEVEL, rise / 2), ridge - 0.75 * BEVEL];
      const side: P3[] = [...flank(s), ...deck.map((x): P3 => [x, deckAt(s, x), s.z])];
      return [...side, [0, deckAt(s, 0), s.z] as P3, ...side.map(([x, y, z]) => [-x, y, z] as P3).reverse()];
    }),
    0.35,
  );
}

/** How far back from a hard edge its bevel starts (m). */
const BEVEL = 0.012;

/**
 * The left side of a slice, from its belly up to the edge of its deck: a side that leans out to the shoulder, and a
 * plane in from there to the deck. Both edges are bevelled, so each catches a thin line of light.
 */
export const flank = (s: Slice): P3[] => {
  const line: Array<readonly [number, number]> = [[s.belly, s.low], [s.wide * 0.955, s.low + (s.line - s.low) * 0.5], [s.wide, s.line], [s.deck, s.top], [s.deck * 0.5, s.top + (s.crown ?? 0.03) * 0.75]];
  const toward = ([x, y]: readonly [number, number], [a, b]: readonly [number, number]): P3 => {
    const k = Math.min(0.4, BEVEL / Math.max(1e-6, Math.hypot(a - x, b - y)));
    return [x + (a - x) * k, y + (b - y) * k, s.z];
  };
  return line.slice(0, 4).flatMap((p, i): P3[] => (i < 2 ? [[p[0], p[1], s.z]] : [toward(p, line[i - 1]), toward(p, line[i + 1])]));
};

/** The slice across a hull at `z`, between two it was made from. */
export function sliceAt(slices: readonly Slice[], z: number): Slice {
  const i = Math.max(1, slices.findIndex((s) => s.z <= z));
  const [a, b] = [slices[i - 1], slices[i]];
  const t = THREE.MathUtils.clamp((a.z - z) / (a.z - b.z), 0, 1);
  const mix = (k: Exclude<keyof Slice, "z">, none = 0) => (a[k] ?? none) + ((b[k] ?? none) - (a[k] ?? none)) * t;
  return { z, belly: mix("belly"), wide: mix("wide"), deck: mix("deck"), low: mix("low"), line: mix("line"), top: mix("top"), crown: mix("crown", 0.03), ridge: mix("ridge"), rise: mix("rise") };
}

/** A band laid along the middle of a hull's deck, `half` wide each side and `lift` above it. */
export function band(slices: readonly Slice[], half: number, lift: number): THREE.BufferGeometry {
  return loft(slices.map((s, i) => {
    const y = deckAt(s, half);
    // Its ends stand just proud of the hull's, or the two would flicker.
    const z = s.z + (i === 0 ? 0.005 : i === slices.length - 1 ? -0.005 : 0);
    return [[half, y - 0.04, z], [half, y + lift, z], [0, deckAt(s, 0) + lift, z], [-half, y + lift, z], [-half, y - 0.04, z]] as P3[];
  }));
}
