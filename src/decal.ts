/**
 * Keeping surfaces from flickering through each other (z-fighting).
 *
 * The depth buffer can only tell two surfaces apart if they are far enough
 * apart for its precision at that distance, and that precision is set
 * almost entirely by how close the camera's near plane is. So:
 *
 * - The near plane sits as far out as the cameras ever need (VIEW_NEAR), and
 *   the far plane no further than the island's fog lets anything be seen
 *   (viewFar).
 * - Nothing visible is modelled in the same plane as something else.
 * - Anything laid on a surface (tracks, rings, glows, scorch marks, a snow
 *   mantle on a bough) is a decal: lifted about DECAL_LIFT off it and drawn
 *   with decal() so it always wins the depth test against what it lies on.
 */
import type * as THREE from "three";

/**
 * The cameras' near plane, in meters. The closest the game ever puts the
 * camera to what it looks at is photo mode's 2.5 m and the chase camera's
 * 6 m (zoomed all the way in), so half a meter cuts nothing off, and it
 * holds the depth buffer's precision 1.7 times finer than the old 0.3 (5
 * times finer than 0.1).
 */
export const VIEW_NEAR = 0.5;

/** How far past the end of the fog the far plane sits, for the unfogged clouds. */
const FAR_SLACK = 60;
/** The far plane never comes in closer than this, nor goes further than this. */
const FAR_MIN = 220;
const FAR_MAX = 480;

/**
 * The cameras' far plane for an island whose fog ends at `fogFar`: past
 * that everything is fog colored, except the clouds overhead, which carry
 * no fog. The sky and the far horizon draw at the very back whatever the
 * far plane is (their depth is pinned), so they need no room.
 */
export function viewFar(fogFar: number): number {
  return Math.min(FAR_MAX, Math.max(FAR_MIN, Math.round(fogFar + FAR_SLACK)));
}

/** How far a decal sits off the surface it lies on, along that surface's normal (about 1 cm). */
export const DECAL_LIFT = 0.01;

/** The depth nudge a decal is drawn with: polygonOffset factor -1 (slope), units -4 (depth steps). */
export const DECAL_OFFSET = { factor: -1, units: -4 } as const;

/** Draw `mat` as a decal: pulled toward the camera so it always shows over the surface under it. */
export function decal<M extends THREE.Material>(mat: M): M {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = DECAL_OFFSET.factor;
  mat.polygonOffsetUnits = DECAL_OFFSET.units;
  return mat;
}
