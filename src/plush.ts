/**
 * The plush look: what makes the animals read as soft toys you could squeeze,
 * not cel-shaded stickers.
 *
 * - Soft light (PLUSH_LIGHTS): the sun wraps round each form with a smooth but
 *   visible edge between light and shade, in place of the toon ramp's hard
 *   steps. Just past that edge the light comes back warm, as it does through
 *   felt, and fuzz catches the light toward the silhouette, like velvet. The
 *   ride's plastic takes a soft highlight, and eyes and noses a wet one.
 * - Contact shade (contactShade), baked once per kind: each point looks out
 *   over its own half of the sky and counts how much of it the animal's other
 *   parts hide, so a mane darkens where it meets the face and arms where they
 *   press on the body, and darker still right under a part that hangs over
 *   it, like a chest under a chin. One number a vertex; nothing extra to draw.
 * - How soft each part is (aSoft, see critters.ts): 1 for fur, less for
 *   feathers, knits and skin, 0 for the ride's hard plastic, below 0 glossy.
 *
 * Pure apart from the GLSL, so the tests can run the sums.
 */
import * as THREE from "three";

/** How far (m) a part's shade reaches onto its neighbors, fading softly with distance. */
export const SHADE_REACH = 0.55;
/** How dark a point all but buried among other parts gets (1 is black). */
export const SHADE_STRENGTH = 1;
/** The darkest contact shade, so a crease never goes black. */
export const SHADE_FLOOR = 0.32;
/** How far (m) a part's shade reaches down onto what's under it (a chin onto a chest, arms onto a lap). */
export const TOP_REACH = 0.35;
/** How dark the shade right under another part gets (1 is black). */
export const TOP_STRENGTH = 0.6;

/** One part as an occluder: the ellipsoid that fills its box, in the animal's body space. */
export interface Blob {
  /** Body space into the unit sphere of the ellipsoid. */
  inv: THREE.Matrix4;
  /** The linear part of `inv`, for ray directions. */
  lin: THREE.Matrix3;
  /** A sphere round it in body space, for a quick miss. */
  center: THREE.Vector3;
  radius: number;
}

/** The blob of a part with geometry `geo`, placed in body space by `toBody`. */
export function blobOf(geo: THREE.BufferGeometry, toBody: THREE.Matrix4): Blob {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const c = box.getCenter(new THREE.Vector3());
  const h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  h.set(Math.max(h.x, 0.004), Math.max(h.y, 0.004), Math.max(h.z, 0.004));
  const m = toBody.clone().multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeScale(h.x, h.y, h.z));
  const e = m.elements;
  const radius = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
  const inv = m.clone().invert();
  return { inv, lin: new THREE.Matrix3().setFromMatrix4(inv), center: new THREE.Vector3().setFromMatrixPosition(m), radius };
}

/**
 * Directions over the half sky round +z, cosine weighted (each carries an
 * equal share of the light falling on a point), on a golden-angle spiral.
 */
export const SKY_RAYS: ReadonlyArray<readonly [number, number, number]> = Array.from({ length: 14 }, (_, i) => {
  const u = (i + 0.5) / 14;
  const r = Math.sqrt(u);
  const a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)] as const;
});

/** Straight up and a little to each side: the light from overhead, which a part above blocks. */
export const TOP_RAYS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  ...Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    const s = Math.sin(0.35);
    return [s * Math.cos(a), Math.cos(0.35), s * Math.sin(a)] as const;
  }),
];

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _o = new THREE.Vector3();
const _nm = new THREE.Matrix3();

/**
 * How open to the sky each vertex of `geo` is: 1 in the open, down to
 * SHADE_FLOOR where the other parts (`blobs`, never the part itself) crowd
 * round it, nearer ones shading more, and darker still right under another
 * part, out of the light from overhead (TOP_RAYS): a chest under a chin, a
 * lap under the arms. `own` are the parts a sculpted skin is
 * made of: each shades the skin from outside (an arm the side of a body, a
 * mane the rim of a face) but never the skin over itself. `toBody` takes
 * `geo` to body space.
 */
export function contactShade(geo: THREE.BufferGeometry, toBody: THREE.Matrix4, blobs: readonly Blob[], own: readonly Blob[] = []): Float32Array {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const out = new Float32Array(pos.count).fill(1);
  if (!nor || !(blobs.length + own.length)) return out;
  _nm.getNormalMatrix(toBody);
  const near: Blob[] = [];
  const mine = new Set(own);
  const starts: RayStart[] = [];
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(toBody);
    _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
    near.length = 0;
    for (const list of [blobs, own]) for (const b of list) if (b.center.distanceTo(_p) < b.radius + SHADE_REACH) near.push(b);
    if (!near.length) continue;
    // Where the rays start (off the surface along _n), in each blob's unit-sphere space: the same for every ray.
    for (let k = 0; k < near.length; k++) {
      _o.copy(_p).addScaledVector(_n, 0.01).applyMatrix4(near[k].inv);
      const own = mine.has(near[k]);
      const start = (starts[k] ??= { x: 0, y: 0, z: 0, c: 0, own });
      start.x = _o.x;
      start.y = _o.y;
      start.z = _o.z;
      start.c = _o.lengthSq() - 1;
      start.own = own;
    }
    // A frame round the normal, to turn the sky's rays onto it.
    _t.set(Math.abs(_n.y) < 0.9 ? 0 : 1, Math.abs(_n.y) < 0.9 ? 1 : 0, 0).cross(_n).normalize();
    _b.crossVectors(_n, _t);
    let hidden = 0;
    for (const [rx, ry, rz] of SKY_RAYS) {
      _d.set(0, 0, 0).addScaledVector(_t, rx).addScaledVector(_b, ry).addScaledVector(_n, rz);
      hidden += blocked(near, starts, SHADE_REACH);
    }
    // Overhead, each ray counted by how square it falls on the point.
    let over = 0;
    let all = 0;
    for (const [rx, ry, rz] of TOP_RAYS) {
      const cos = _n.x * rx + _n.y * ry + _n.z * rz;
      if (cos <= 0) continue;
      _d.set(rx, ry, rz);
      over += cos * blocked(near, starts, TOP_REACH);
      all += cos;
    }
    const top = all > 0 ? 1 - (TOP_STRENGTH * over) / all : 1;
    out[i] = Math.max(SHADE_FLOOR, (1 - (SHADE_STRENGTH * hidden) / SKY_RAYS.length) * top);
  }
  return out;
}

/** Where a vertex's rays start in one blob's unit-sphere space, how far outside it that is (squared, less 1), and whether the blob is one of its own. */
interface RayStart {
  x: number;
  y: number;
  z: number;
  c: number;
  own: boolean;
}

/**
 * How much the ray from `starts` (one for each of `near`) toward _d is blocked
 * within `reach`: 1 right against a part, fading to 0 at `reach`. Buried in
 * another part is all shade; in one of its own it's the skin over that part,
 * so none, and one of its own shades only half as much from outside, so the
 * creases inside one sculpted skin (between a mane's lobes) stay light.
 * Run a few hundred thousand times for an animal, so it's plain arithmetic.
 */
function blocked(near: readonly Blob[], starts: readonly RayStart[], reach: number): number {
  const { x: dx, y: dy, z: dz } = _d;
  let most = 0;
  for (let i = 0; i < near.length; i++) {
    const o = starts[i];
    let w = 0;
    if (o.c <= 0) w = o.own ? 0 : 1;
    else {
      // In the blob's space the ray keeps its length parameter.
      const e = near[i].lin.elements;
      const x = e[0] * dx + e[3] * dy + e[6] * dz;
      const y = e[1] * dx + e[4] * dy + e[7] * dz;
      const z = e[2] * dx + e[5] * dy + e[8] * dz;
      const bq = o.x * x + o.y * y + o.z * z;
      if (bq < 0) {
        const a = x * x + y * y + z * z;
        const disc = bq * bq - a * o.c;
        if (disc >= 0) {
          const f = (-bq - Math.sqrt(disc)) / a / reach;
          if (f < 1) w = (1 - f * f) * (o.own ? 0.5 : 1);
        }
      }
    }
    if (w > most) most = w;
    if (most >= 1) break;
  }
  return most;
}

/**
 * The plush light, in place of three.js's lights_toon_pars_fragment. Reads
 * the varyings vSoft (how soft: 1 fur, 0 plastic, below 0 glossy), vOcc (the
 * contact shade) and vInk (1 on the outline). Toon materials add up only the
 * diffuse light, so the sheen and highlights go in there too.
 */
export const PLUSH_LIGHTS = /* glsl */ `
varying vec3 vViewPosition;
varying float vSoft;
varying float vOcc;
varying float vInk;
// An eye's catchlight here (see face.ts), added on top of the light like the shine on a glass bead.
float eyeShine = 0.0;
// How soft it is here: vSoft, unless an eye's lid has come down over it.
float plushSoft = 0.0;

struct ToonMaterial {
	vec3 diffuseColor;
};

void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	float plush = clamp( plushSoft, 0.0, 1.0 );
	float gloss = clamp( -plushSoft, 0.0, 1.0 );
	float nl = dot( geometryNormal, directLight.direction );
	// Light wraps further round soft forms, with a smooth edge you can still see.
	float wrap = mix( 0.25, 0.38, plush );
	float w = clamp( ( nl + wrap ) / ( 1.0 + wrap ), 0.0, 1.0 );
	w = w * w * ( 3.0 - 2.0 * w );
	vec3 irradiance = mix( mix( vec3( 0.44, 0.45, 0.58 ), vec3( 0.26, 0.26, 0.38 ), plush ), vec3( 1.0 ), w );
	// Light that went into the felt comes back out warm, just past the edge.
	irradiance += plush * vec3( 0.2, 0.07, 0.02 ) * w * ( 1.0 - w ) * 4.0;
	// Each soft form has a bright, warm core where it faces the sun, falling off toward its edges.
	irradiance += plush * vec3( 0.07, 0.06, 0.05 ) * w * w * w;
	// Deeper toward the creases, so a chin, an armpit or a mane's edge sits in soft shade.
	// The shade there is cool, against the warm sun, so a pale chin and a pale chest stay two shapes.
	float occ = pow( vOcc, 1.5 );
	irradiance *= mix( vec3( 1.0 ), mix( vec3( occ ), occ * vec3( 0.8, 0.88, 1.08 ), plush * ( 1.0 - occ ) ), mix( 0.85, 1.0, plush ) );
	// Pale fur in full sun eases off before it burns out to plain white.
	// Its color shows through the yellow of the sun: soft coats take a third of that tint off.
	vec3 sun = mix( directLight.color, vec3( dot( directLight.color, vec3( 0.3, 0.59, 0.11 ) ) ), plush * 0.35 );
	vec3 felt = irradiance * sun * BRDF_Lambert( material.diffuseColor );
	// (Pale fur only: a strong color, with one channel low, keeps its full glow.)
	float pale = 0.35 * max( felt.r, max( felt.g, felt.b ) ) + 0.65 * min( felt.r, min( felt.g, felt.b ) );
	felt /= 1.0 + plush * 1.5 * max( pale - 0.3, 0.0 );
	reflectedLight.directDiffuse += felt;
	float lit = ( 1.0 - vInk ) * step( 0.0, nl + 0.2 );
	// Fuzz catches the light toward the silhouette, in the coat's own color, paler.
	float nv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
	float edge = pow( 1.0 - nv, 2.2 );
	// (Its own hue, lit up: a white sheen in a yellow sun would turn a dark coat brown.)
	vec3 hue = material.diffuseColor / max( max( material.diffuseColor.r, max( material.diffuseColor.g, material.diffuseColor.b ) ), 0.02 );
	reflectedLight.directDiffuse += plush * edge * ( 0.3 + 0.7 * w ) * vOcc * ( 1.0 - vInk ) * directLight.color * mix( material.diffuseColor, hue, 0.4 ) * 0.13;
	// A soft highlight on plastic, a small wet one on eyes and noses.
	vec3 h = normalize( directLight.direction + geometryViewDir );
	float nh = max( dot( geometryNormal, h ), 0.0 );
	float hard = 1.0 - clamp( abs( plushSoft ), 0.0, 1.0 );
	float spec = gloss * pow( nh, 80.0 ) * 1.4 + hard * pow( nh, 24.0 ) * 0.16;
	reflectedLight.directDiffuse += spec * lit * directLight.color;
	reflectedLight.directDiffuse += eyeShine * 0.2 * directLight.color;
}

void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * pow( vOcc, 1.5 ) * BRDF_Lambert( material.diffuseColor );
	reflectedLight.indirectDiffuse += eyeShine * 0.14 * irradiance;
}

#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
`;

/** How wide the outline is (a share of its full width) `depth` meters from the camera: none close up, all of it far off. */
export function inkShare(depth: number): number {
  const t = Math.min(1, Math.max(0, (depth - INK_NEAR) / (INK_FAR - INK_NEAR)));
  return t * t * (3 - 2 * t);
}
/** Closer than this the outline is gone and the soft light carries the form. */
export const INK_NEAR = 4;
/** Farther than this it's its full width, so an animal still reads against busy ground. */
export const INK_FAR = 12;
