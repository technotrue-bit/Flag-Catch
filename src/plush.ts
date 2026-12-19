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
 *   press on the body. One number a vertex; nothing extra to draw.
 * - How soft each part is (aSoft, see critters.ts): 1 for fur, less for
 *   feathers, knits and skin, 0 for the ride's hard plastic, below 0 glossy.
 *
 * Pure apart from the GLSL, so the tests can run the sums.
 */
import * as THREE from "three";

/** How far (m) a part's shade reaches onto its neighbors. */
export const SHADE_REACH = 0.55;
/** How dark a point all but buried among other parts gets (1 is black). */
export const SHADE_STRENGTH = 1;
/** The darkest contact shade, so a crease never goes black. */
export const SHADE_FLOOR = 0.32;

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

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _o = new THREE.Vector3();
const _dd = new THREE.Vector3();
const _nm = new THREE.Matrix3();

/**
 * How open to the sky each vertex of `geo` is: 1 in the open, down to
 * SHADE_FLOOR where the other parts (`blobs`, never the part itself) crowd
 * round it, nearer ones shading more. `toBody` takes `geo` to body space.
 */
export function contactShade(geo: THREE.BufferGeometry, toBody: THREE.Matrix4, blobs: readonly Blob[]): Float32Array {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const out = new Float32Array(pos.count).fill(1);
  if (!nor || !blobs.length) return out;
  _nm.getNormalMatrix(toBody);
  const near: Blob[] = [];
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(toBody);
    _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
    near.length = 0;
    for (const b of blobs) if (b.center.distanceTo(_p) < b.radius + SHADE_REACH) near.push(b);
    if (!near.length) continue;
    // A frame round the normal, to turn the sky's rays onto it.
    _t.set(Math.abs(_n.y) < 0.9 ? 0 : 1, Math.abs(_n.y) < 0.9 ? 1 : 0, 0).cross(_n).normalize();
    _b.crossVectors(_n, _t);
    let hidden = 0;
    for (const [rx, ry, rz] of SKY_RAYS) {
      _d.set(0, 0, 0).addScaledVector(_t, rx).addScaledVector(_b, ry).addScaledVector(_n, rz);
      let most = 0;
      for (const b of near) {
        // In the blob's unit-sphere space the ray keeps its length parameter.
        _o.copy(_p).addScaledVector(_n, 0.01).applyMatrix4(b.inv);
        _dd.copy(_d).applyMatrix3(b.lin);
        const c = _o.lengthSq() - 1;
        let w = 0;
        if (c <= 0) w = 1;
        else {
          const bq = _o.dot(_dd);
          if (bq < 0) {
            const a = _dd.lengthSq();
            const disc = bq * bq - a * c;
            if (disc >= 0) {
              const hit = (-bq - Math.sqrt(disc)) / a;
              if (hit < SHADE_REACH) w = 1 - hit / SHADE_REACH;
            }
          }
        }
        if (w > most) most = w;
        if (most >= 1) break;
      }
      hidden += most;
    }
    out[i] = Math.max(SHADE_FLOOR, 1 - (SHADE_STRENGTH * hidden) / SKY_RAYS.length);
  }
  return out;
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

struct ToonMaterial {
	vec3 diffuseColor;
};

void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	float plush = clamp( vSoft, 0.0, 1.0 );
	float gloss = clamp( -vSoft, 0.0, 1.0 );
	float nl = dot( geometryNormal, directLight.direction );
	// Light wraps further round soft forms, with a smooth edge you can still see.
	float wrap = mix( 0.25, 0.38, plush );
	float w = clamp( ( nl + wrap ) / ( 1.0 + wrap ), 0.0, 1.0 );
	w = w * w * ( 3.0 - 2.0 * w );
	vec3 irradiance = mix( mix( vec3( 0.44, 0.45, 0.58 ), vec3( 0.26, 0.26, 0.38 ), plush ), vec3( 1.0 ), w );
	// Light that went into the felt comes back out warm, just past the edge.
	irradiance += plush * vec3( 0.2, 0.07, 0.02 ) * w * ( 1.0 - w ) * 4.0;
	// Deeper toward the creases, so a chin, an armpit or a mane's edge sits in soft shade.
	float occ = pow( vOcc, 1.5 );
	irradiance *= mix( 1.0, occ, 0.85 );
	reflectedLight.directDiffuse += irradiance * directLight.color * BRDF_Lambert( material.diffuseColor );
	float lit = ( 1.0 - vInk ) * step( 0.0, nl + 0.2 );
	// Fuzz catches the light toward the silhouette, in the coat's own color, paler.
	float nv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
	float edge = pow( 1.0 - nv, 2.2 );
	reflectedLight.directDiffuse += plush * edge * ( 0.3 + 0.7 * w ) * vOcc * ( 1.0 - vInk ) * directLight.color * mix( material.diffuseColor, vec3( 1.0 ), 0.4 ) * 0.16;
	// A soft highlight on plastic, a small wet one on eyes and noses.
	vec3 h = normalize( directLight.direction + geometryViewDir );
	float nh = max( dot( geometryNormal, h ), 0.0 );
	float hard = 1.0 - clamp( abs( vSoft ), 0.0, 1.0 );
	float spec = gloss * pow( nh, 80.0 ) * 1.4 + hard * pow( nh, 24.0 ) * 0.16;
	reflectedLight.directDiffuse += spec * lit * directLight.color;
}

void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * pow( vOcc, 1.5 ) * BRDF_Lambert( material.diffuseColor );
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
