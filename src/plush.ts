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
import { type Steps, drain } from "./slices";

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
  return drain(contactShadeSteps(geo, toBody, blobs, own));
}

/** The shading a few corners at a time (see slices.ts). */
export function* contactShadeSteps(geo: THREE.BufferGeometry, toBody: THREE.Matrix4, blobs: readonly Blob[], own: readonly Blob[] = []): Steps<Float32Array> {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const out = new Float32Array(pos.count).fill(1);
  const parts = blobs.length + own.length;
  if (!nor || !parts) return out;
  // This runs for every corner of every rider, and it was most of the time the game took to start, with the page
  // standing still meanwhile. So it is plain sums on flat numbers, and what doesn't depend on the ray (where the
  // point is as each part sees it) is worked out once a point rather than once a ray.
  const inv = new Float64Array(parts * 12);
  const mid = new Float64Array(parts * 4);
  const mine = new Uint8Array(parts);
  for (let k = 0; k < parts; k++) {
    const b = k < blobs.length ? blobs[k] : own[k - blobs.length];
    const e = b.inv.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) inv[k * 12 + r * 4 + c] = e[c * 4 + r];
    mid[k * 4] = b.center.x;
    mid[k * 4 + 1] = b.center.y;
    mid[k * 4 + 2] = b.center.z;
    mid[k * 4 + 3] = (b.radius + SHADE_REACH) ** 2;
    mine[k] = k < blobs.length ? 0 : 1;
  }
  const rays = SKY_RAYS.length + TOP_RAYS.length;
  const dir = new Float64Array(rays * 3);
  /** How much each ray is hidden so far: 1 right against a part, fading to 0 at its reach. */
  const most = new Float64Array(rays);
  TOP_RAYS.forEach((r, i) => dir.set(r, (SKY_RAYS.length + i) * 3));
  const m = toBody.elements;
  const nm = [..._nm.getNormalMatrix(toBody).elements];
  for (let i = 0; i < pos.count; i++) {
    if (i % 128 === 127) yield;
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const px = m[0] * vx + m[4] * vy + m[8] * vz + m[12];
    const py = m[1] * vx + m[5] * vy + m[9] * vz + m[13];
    const pz = m[2] * vx + m[6] * vy + m[10] * vz + m[14];
    let any = false;
    for (let k = 0; k < parts && !any; k++) any = (mid[k * 4] - px) ** 2 + (mid[k * 4 + 1] - py) ** 2 + (mid[k * 4 + 2] - pz) ** 2 < mid[k * 4 + 3];
    if (!any) continue;
    const wx = nor.getX(i);
    const wy = nor.getY(i);
    const wz = nor.getZ(i);
    let nx = nm[0] * wx + nm[3] * wy + nm[6] * wz;
    let ny = nm[1] * wx + nm[4] * wy + nm[7] * wz;
    let nz = nm[2] * wx + nm[5] * wy + nm[8] * wz;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    // A frame round the normal, to turn the sky's rays onto it: t square to it, and b square to both.
    const side = Math.abs(ny) < 0.9;
    let tx = side ? nz : 0;
    let ty = side ? 0 : -nz;
    let tz = side ? -nx : ny;
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;
    for (let r = 0; r < SKY_RAYS.length; r++) {
      const [x, y, z] = SKY_RAYS[r];
      dir[r * 3] = tx * x + bx * y + nx * z;
      dir[r * 3 + 1] = ty * x + by * y + ny * z;
      dir[r * 3 + 2] = tz * x + bz * y + nz * z;
    }
    most.fill(0);
    // The rays start a hair off the surface.
    const sx = px + nx * 0.01;
    const sy = py + ny * 0.01;
    const sz = pz + nz * 0.01;
    for (let k = 0; k < parts; k++) {
      if ((mid[k * 4] - px) ** 2 + (mid[k * 4 + 1] - py) ** 2 + (mid[k * 4 + 2] - pz) ** 2 >= mid[k * 4 + 3]) continue;
      // In the part's unit-sphere space the rays keep their length parameter.
      const j = k * 12;
      const ox = inv[j] * sx + inv[j + 1] * sy + inv[j + 2] * sz + inv[j + 3];
      const oy = inv[j + 4] * sx + inv[j + 5] * sy + inv[j + 6] * sz + inv[j + 7];
      const oz = inv[j + 8] * sx + inv[j + 9] * sy + inv[j + 10] * sz + inv[j + 11];
      const c = ox * ox + oy * oy + oz * oz - 1;
      if (c <= 0) {
        // Buried in another part is all shade; in one of its own it's the skin over that part, so none.
        if (mine[k]) continue;
        most.fill(1);
        break;
      }
      // Which way the part lies: a ray heading off from it can't meet it.
      const gx = inv[j] * ox + inv[j + 4] * oy + inv[j + 8] * oz;
      const gy = inv[j + 1] * ox + inv[j + 5] * oy + inv[j + 9] * oz;
      const gz = inv[j + 2] * ox + inv[j + 6] * oy + inv[j + 10] * oz;
      // One of its own shades only half as much from outside, so the creases inside one sculpted skin (between a
      // mane's lobes) stay light.
      const deep = mine[k] ? 0.5 : 1;
      for (let r = 0; r < rays; r++) {
        if (most[r] >= deep) continue;
        const dx = dir[r * 3];
        const dy = dir[r * 3 + 1];
        const dz = dir[r * 3 + 2];
        const bq = gx * dx + gy * dy + gz * dz;
        if (bq >= 0) continue;
        const ex = inv[j] * dx + inv[j + 1] * dy + inv[j + 2] * dz;
        const ey = inv[j + 4] * dx + inv[j + 5] * dy + inv[j + 6] * dz;
        const ez = inv[j + 8] * dx + inv[j + 9] * dy + inv[j + 10] * dz;
        const a = ex * ex + ey * ey + ez * ez;
        const disc = bq * bq - a * c;
        if (disc < 0) continue;
        const f = (-bq - Math.sqrt(disc)) / a / (r < SKY_RAYS.length ? SHADE_REACH : TOP_REACH);
        if (f >= 1) continue;
        const w = (1 - f * f) * deep;
        if (w > most[r]) most[r] = w;
      }
    }
    let hidden = 0;
    for (let r = 0; r < SKY_RAYS.length; r++) hidden += most[r];
    // Overhead, each ray counted by how square it falls on the point.
    let over = 0;
    let all = 0;
    for (let r = SKY_RAYS.length; r < rays; r++) {
      const cos = nx * dir[r * 3] + ny * dir[r * 3 + 1] + nz * dir[r * 3 + 2];
      if (cos <= 0) continue;
      over += cos * most[r];
      all += cos;
    }
    const top = all > 0 ? 1 - (TOP_STRENGTH * over) / all : 1;
    out[i] = Math.max(SHADE_FLOOR, (1 - (SHADE_STRENGTH * hidden) / SKY_RAYS.length) * top);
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
