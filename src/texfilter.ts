/**
 * How every texture is sampled, in one place.
 *
 *   World    anything drawn on a surface in the 3D world: mipmaps, read
 *            trilinearly (blended between the two nearest mip levels), so
 *            far surfaces stay smooth instead of shimmering and crawling.
 *   Ground   world textures on floors, roads, terrain and water: also
 *            anisotropic filtering (4x to 8x), so ground seen at a low angle
 *            stays sharp into the distance instead of turning to mush.
 *   Flat     UI drawn on the screen and sprites drawn at their own size
 *            (name tags, flag pins): no mipmaps, plain linear. They are never
 *            shrunk much, so mips would only blur them and cost memory.
 *
 * Lookup tables (the toon ramp) are none of these: they stay nearest, no mips.
 */
import * as THREE from "three";

/** The most anisotropy this phone's GPU allows; three.js clamps again on upload. */
let maxAniso = 1;

/** Read the GPU's anisotropy limit. Call once, when the renderer is made. */
export function readTextureLimits(renderer: THREE.WebGLRenderer): void {
  maxAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy());
}

/** `want` clamped to what the GPU can do (at least 1, which means off). */
export function anisoFor(want: number): number {
  return Math.max(1, Math.min(Math.round(want), maxAniso));
}

/** Mipmaps, sampled trilinearly. For textures on surfaces in the 3D world. */
export function worldTexture<T extends THREE.Texture>(tex: T): T {
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** A world texture on the ground (floors, roads, terrain, water), with anisotropic filtering. */
export function groundTexture<T extends THREE.Texture>(tex: T, aniso: number): T {
  worldTexture(tex);
  tex.anisotropy = anisoFor(aniso);
  return tex;
}

/** No mipmaps, plain linear. For UI and sprites drawn at their native size. */
export function flatTexture<T extends THREE.Texture>(tex: T): T {
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 1;
  return tex;
}
