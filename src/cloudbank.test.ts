import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Puff, STRIP_LOW, STRIP_TALL, cloudPuffs } from "./cloudbank";
import { mulberry32 } from "./rng";
import { buildSkyDome, skyLookFor } from "./sky";
import { WORLDS } from "./worlds";

const TAU = Math.PI * 2;
const fair = cloudPuffs(mulberry32(61), 1);
const storm = cloudPuffs(mulberry32(61), 1.25, true);

/** How much of the way round has cloud at height `y` on the strip. */
function cover(puffs: Puff[], y: number): number {
  let hit = 0;
  for (let i = 0; i < 720; i++) {
    const x = (i / 720) * TAU;
    if (y >= 0 && puffs.some((p) => y > p.base && (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)) hit++;
  }
  return hit / 720;
}

/** The highest cloud between two bearings (degrees from +x toward +z). */
function highest(puffs: Puff[], from: number, to: number): number {
  const deg = (x: number) => (((x * 180) / Math.PI + 540) % 360) - 180;
  return Math.max(0, ...puffs.filter((p) => deg(p.x) >= from && deg(p.x) <= to).map((p) => p.y + p.r));
}

describe("the far cumulus", () => {
  it("heaps the same clouds for the same seed", () => {
    expect(cloudPuffs(mulberry32(61), 1)).toEqual(fair);
  });

  it("joins up all the way round: a puff across one end shows at the other too", () => {
    for (const puffs of [fair, storm]) {
      const across = puffs.filter((p) => p.x < p.r && p.x > -p.r);
      expect(across.length).toBeGreaterThan(0);
      for (const p of across) expect(puffs.some((q) => Math.abs(q.x - p.x - TAU) < 1e-9 && q.y === p.y && q.r === p.r && q.z === p.z)).toBe(true);
    }
  });

  it("never runs off the top of its strip, which would cut a cloud flat", () => {
    for (const p of [...fair, ...storm]) expect(p.y + p.r * 1.15).toBeLessThan(STRIP_LOW + STRIP_TALL);
  });

  it("leaves plenty of blue above the horizon on a fair day, and fills in for a storm", () => {
    // About 8 and 20 degrees up.
    expect(cover(fair, 0.14)).toBeGreaterThan(0.3);
    expect(cover(fair, 0.14)).toBeLessThan(0.8);
    expect(cover(fair, 0.36)).toBeLessThan(0.3);
    expect(cover(storm, 0.36)).toBeGreaterThan(cover(fair, 0.36) + 0.2);
  });

  it("stands a tall heap to each side of the view a match opens on, from either end of the island", () => {
    for (const ahead of [-90, 90]) {
      expect(highest(fair, ahead - 50, ahead - 12)).toBeGreaterThan(0.24);
      expect(highest(fair, ahead + 12, ahead + 50)).toBeGreaterThan(0.24);
    }
  });
});

describe("the sky dome", () => {
  it("turns its colors into the screen's own, as every other sky shape does", () => {
    // High's last pass does this for the whole frame. Normal has no last pass: without it here, white clouds came
    // out dirty brown on phones.
    const mat = buildSkyDome(WORLDS[0].palette, skyLookFor("day", 0, false)).material as THREE.ShaderMaterial;
    expect(mat.fragmentShader).toMatch(/gl_FragColor = vec4\(col, 1\.0\);\s*#include <colorspace_fragment>/);
  });

  it("has no clouds to sculpt for the plain sky reflections are made from", () => {
    const plain = buildSkyDome(WORLDS[0].palette).material as THREE.ShaderMaterial;
    expect(plain.uniforms.uBank.value).toBe(0);
  });
});
