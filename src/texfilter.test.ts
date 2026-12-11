import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { anisoFor, flatTexture, groundTexture, readTextureLimits, worldTexture } from "./texfilter";
import { sceneryFor } from "./look";

const gpu = (max: number) => ({ capabilities: { getMaxAnisotropy: () => max } }) as unknown as THREE.WebGLRenderer;

describe("texture filtering", () => {
  it("world textures get mipmaps read trilinearly", () => {
    const t = worldTexture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
    expect(t.generateMipmaps).toBe(true);
    expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(t.magFilter).toBe(THREE.LinearFilter);
  });

  it("ground textures add anisotropy, clamped to the GPU", () => {
    readTextureLimits(gpu(16));
    expect(groundTexture(new THREE.Texture(), 8).anisotropy).toBe(8);
    readTextureLimits(gpu(4));
    const t = groundTexture(new THREE.Texture(), 8);
    expect(t.anisotropy).toBe(4);
    expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    readTextureLimits(gpu(0));
    expect(anisoFor(8)).toBe(1);
  });

  it("UI and native size sprites have no mipmaps", () => {
    const t = flatTexture(new THREE.Texture());
    expect(t.generateMipmaps).toBe(false);
    expect(t.minFilter).toBe(THREE.LinearFilter);
    expect(t.anisotropy).toBe(1);
  });

  it("asks for 4x to 8x on the ground at every graphics level", () => {
    for (const level of ["low", "normal", "high"] as const) {
      const a = sceneryFor(level).groundAniso;
      expect(a).toBeGreaterThanOrEqual(4);
      expect(a).toBeLessThanOrEqual(8);
    }
  });
});
