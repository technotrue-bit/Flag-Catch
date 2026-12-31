/**
 * Faces: what the animals' shader paints on a head, so its eyes look set into
 * it like a soft toy's glass eyes and its blush looks breathed onto the coat.
 *
 * - An eye is one smooth ball. Its white, its big dark pupil (or a colored
 *   iris round one), the lid's shade and its catchlight are drawn on it pixel
 *   by pixel (eyeball), so they're round and sharp however close the camera is.
 *   So are its lids, in the coat's own color: the upper one just rims the open
 *   eye, and they close to a curved line for a blink, or to an arch for a
 *   happy squint.
 * - The skin round it darkens where the eye sits in, and takes the blush on
 *   each cheek (faceSkin): fur too, so neither is a part stuck on top.
 *
 * Every corner of a head carries where it is from the nearer eye and from the
 * blush (see faced). Those are straight-line sums of its position, so they're
 * exact all the way between corners, even on a head with few of them.
 */
import * as THREE from "three";

/** Where a head's eyes and blush are, in its own space (m): how far to each side, up and forward, and an eye's radius. */
export interface Face {
  eyes: readonly [sep: number, y: number, z: number, r: number];
  blush?: readonly [sep: number, y: number, z: number];
  /** How high its mouth is (m, below 0), if it has one: a stitched crease in the middle of its muzzle. */
  mouth?: number;
  /** Which way the face looks in that space (radians about y), if not straight ahead. */
  turn?: number;
  /** How far each eye looks out to its own side (radians): a fish's. */
  out?: number;
}

/** An eyeball's half width, height and depth, in eye radii. */
export const EYE_SHAPE = [1, 1.15, 0.7] as const;
/** How far a cheek's blush reaches across and up (m), where it has all but faded. */
const BLUSH_SIZE = [0.12, 0.078] as const;
/** The farthest from an eye or a blush that's told apart, in their own sizes; past it there's nothing to paint. */
const SPAN = 8;
const UP = new THREE.Vector3(0, 1, 0);
/** Blush: "#ff8fa3" as the shader sees colors. */
const PINK = new THREE.Color("#ff8fa3");
const PUPIL = new THREE.Color("#231c33");

/** An eyeball's own marks: its corners as a ball half a unit in radius, looking along +z, and the color of its lids. */
export interface EyeMark {
  ball: THREE.BufferAttribute;
  lid: THREE.Color;
}

/**
 * Mark a part's corners with the face they're on (aFace, aBlush), or with none
 * (a body, a wheel). An eyeball (`eye`) is marked by its own middle, not
 * mirrored, so both eyes catch the light on the same side; it has no depth or
 * blush to tell, so those carry its lids' color instead.
 */
export function faced(geo: THREE.BufferGeometry, face: Face | null, eye?: EyeMark): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const at = new Int16Array(pos.count * 4);
  const spot = new Int16Array(pos.count * 2);
  const pack = (v: number) => Math.round(THREE.MathUtils.clamp(v / SPAN, -1, 1) * 32767);
  if (face && eye) {
    for (let i = 0; i < pos.count; i++) {
      at.set([pack(eye.ball.getX(i) * 2 * EYE_SHAPE[0]), pack(eye.ball.getY(i) * 2 * EYE_SHAPE[1]), pack(eye.lid.r), 32767], i * 4);
      spot.set([pack(eye.lid.g), pack(eye.lid.b)], i * 2);
    }
  } else if (face) {
    const [sep, y, z, r] = face.eyes;
    const { blush, mouth = 0, turn = 0, out = 0 } = face;
    // The mark that says it's a face says how high its mouth is too: 1 for none.
    const on = Math.round((1 + mouth) * 32767);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      // Seen from the way the face looks, its two sides folded onto one; then from the eye, the way it looks.
      p.fromBufferAttribute(pos, i).applyAxisAngle(UP, -turn);
      p.x = Math.abs(p.x);
      spot.set(blush ? [pack((p.x - blush[0]) / BLUSH_SIZE[0]), pack((p.y - blush[1]) / BLUSH_SIZE[1])] : [32767, 32767], i * 2);
      p.set(p.x - sep, p.y - y, p.z - z).applyAxisAngle(UP, -out);
      at.set([pack(p.x / r), pack(p.y / r), pack(p.z / r), on], i * 4);
    }
  }
  geo.setAttribute("aFace", new THREE.BufferAttribute(at, 4, true));
  geo.setAttribute("aBlush", new THREE.BufferAttribute(spot, 2, true));
  return geo;
}

/** What `faced` marked corner `i` with, as the shader reads it. */
export function readFace(geo: THREE.BufferGeometry, i: number): { on: boolean; eye: [number, number, number]; blush: [number, number] } {
  const { aFace, aBlush } = geo.attributes;
  return {
    on: aFace.getW(i) > 0.5,
    eye: [aFace.getX(i) * SPAN, aFace.getY(i) * SPAN, aFace.getZ(i) * SPAN],
    blush: [aBlush.getX(i) * SPAN, aBlush.getY(i) * SPAN],
  };
}

const vec3 = (c: THREE.Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

/** The vertex stage's part: declarations, and the lines that hand the marks on, with how far the eyes are shut. */
export const FACE_PARS_VERTEX = /* glsl */ `
attribute vec4 aFace;
attribute vec2 aBlush;
varying vec4 vFace;
varying vec4 vBlush;
varying vec2 vMouth;`;
export const FACE_VERTEX = /* glsl */ `
vFace = vec4(aFace.xyz * ${SPAN.toFixed(1)}, aFace.w);
// From the middle of its mouth, across (not folded, so the line meets in the middle) and up.
vMouth = vec2(position.x, position.y + 1.0 - aFace.w);
vBlush = vec4(aBlush * ${SPAN.toFixed(1)}, 0.0, 0.0);
#ifdef USE_MORPHTARGETS
// A blink and a happy squint (FACE_BLINK and FACE_HAPPY in critters.ts).
vBlush.zw = vec2(morphTargetInfluences[0], morphTargetInfluences[1]);
#endif`;

/** The fragment stage's: the skin of a face, and an eyeball. */
export const FACE_PARS_FRAGMENT = /* glsl */ `
varying vec4 vFace;
varying vec4 vBlush;
varying vec2 vMouth;

// How far (m) from the line of a small mouth: two curves hanging side by side, and a stitch up toward the nose.
float mouthLine(vec2 p) {
  const float half_ = 0.045;
  vec2 q = vec2(abs(p.x) - half_, p.y);
  float curve = q.y < 0.0 ? abs(length(q * vec2(1.0, 1.25)) - half_) : length(vec2(abs(q.x) - half_, q.y));
  return min(curve, length(vec2(p.x, p.y - clamp(p.y, 0.0, 0.05))));
}

// The skin (or fur) of a face: a soft dark line round each eye where it sits in, and blush on the cheeks.
vec3 faceSkin(vec3 col) {
  float k = length(vFace.xyz / vec3(${EYE_SHAPE.map((v) => v.toFixed(2)).join(", ")}));
  col *= mix(0.4, 1.0, smoothstep(0.95, 1.42, k));
  if (vFace.w < 0.98 && vFace.z > 0.5) {
    // Its mouth, pressed into the muzzle: a dark stitch in a soft crease.
    float d = mouthLine(vMouth);
    float fine = max(fwidth(vMouth.y), 0.002);
    float front = smoothstep(0.5, 1.0, vFace.z);
    col *= mix(1.0, 0.72, front * (1.0 - smoothstep(0.004, 0.026, d)));
    col = mix(col, vec3(0.09, 0.03, 0.035), 0.88 * front * (1.0 - smoothstep(0.0055 - fine * 0.5, 0.0065 + fine, d)));
  }
  // On the cheeks, not on whatever's behind them at the same height.
  float cheek = smoothstep(-3.4, -2.2, vFace.z);
  return mix(col, ${vec3(PINK)}, 0.7 * cheek * (1.0 - smoothstep(0.1, 1.15, length(vBlush.xy))));
}

// An eyeball, its iris in the color it was given; px is how much of an eye's radius a pixel spans. Its w is the
// catchlight, for the lights to add: paint would dim in the shade, and a glass eye's doesn't. lidded is 1 where a
// lid covers it.
vec4 eyeball(vec3 iris, float px, out float lidded) {
  vec2 p = vFace.xy;
  float rim = length(p / vec2(${EYE_SHAPE[0].toFixed(2)}, ${EYE_SHAPE[1].toFixed(2)}));
  // The white, warm, shaded round toward its edge.
  vec3 col = vec3(1.0, 0.975, 0.91) * mix(1.0, 0.6, smoothstep(0.6, 1.02, rim));
  // The iris: darker at its edge, and glowing at the bottom, where light that came in at the top comes out.
  vec2 q = (p - vec2(0.0, -0.03)) / vec2(0.86, 1.02);
  float d = length(q);
  vec3 glass = iris * mix(1.0, 0.45, smoothstep(0.7, 1.0, d));
  glass += (iris * 1.3 + vec3(0.07, 0.045, 0.09)) * smoothstep(0.05, -0.95, q.y) * (1.0 - smoothstep(0.6, 0.98, d));
  glass = mix(${vec3(PUPIL)}, glass, smoothstep(1.0 - px * 2.0, 1.0 + px * 2.0, length((p - vec2(0.0, -0.02)) / vec2(0.5, 0.72))));
  col = mix(glass, col, smoothstep(1.0 - px * 1.4, 1.0 + px * 1.4, d));
  // The lid's soft shade across the top.
  col *= mix(0.45, 1.0, smoothstep(1.0, 0.3, p.y + 0.3 * p.x * p.x));
  float shine = 1.0 - smoothstep(0.215 - px, 0.215 + px, length((p - vec2(0.25, 0.34)) / vec2(1.0, 1.12)));
  shine += 0.6 * (1.0 - smoothstep(0.09 - px, 0.09 + px, length(p - vec2(-0.27, -0.42))));
  // Its lids: open, the upper one just rims it. They close from both sides, a blink on a soft curve low down, a happy
  // squint on an arch.
  vec2 shut = vBlush.zw;
  float shutting = smoothstep(0.0, 0.3, max(shut.x, shut.y));
  float rest = 0.93 - 0.3 * p.x * p.x;
  float curve = 0.3 * p.x * p.x - 0.5;
  float arch = 0.36 - 0.72 * p.x * p.x;
  float top = min(mix(rest, curve, shut.x), mix(rest, arch, shut.y));
  float low = max(mix(-1.4, curve, shut.x), mix(-1.4, arch, shut.y));
  float open = smoothstep(-px, px, top - p.y) * smoothstep(-px, px, p.y - low);
  float thick = mix(0.035, 0.06, shutting);
  float lash = 1.0 - smoothstep(thick - px, thick + px, min(abs(p.y - top), abs(p.y - low)));
  lash *= smoothstep(1.0, 0.7, abs(p.x)) * mix(0.75, 1.0, shutting);
  vec3 lid = vec3(vFace.z, vBlush.xy) * mix(1.0, 0.6, smoothstep(0.7, 1.05, rim));
  lidded = 1.0 - open * (1.0 - lash);
  return vec4(mix(mix(lid, col, open), ${vec3(PUPIL)}, lash), shine * (1.0 - lidded));
}`;
