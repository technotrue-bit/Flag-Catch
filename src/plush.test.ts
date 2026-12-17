import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { blobOf, contactShade, inkShare, INK_FAR, INK_NEAR, SHADE_FLOOR, SKY_RAYS } from "./plush";

/** A unit ball's blob at (x, y, z), radius r. */
const ballAt = (x: number, y: number, z: number, r: number) =>
  blobOf(new THREE.SphereGeometry(1, 8, 6), new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeScale(r, r, r)));

/** One vertex at `p` facing `n`. */
const point = (p: [number, number, number], n: [number, number, number]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n), 3));
  return g;
};

describe("plush", () => {
  it("the sky's rays all point into the half sky round +z", () => {
    expect(SKY_RAYS).toHaveLength(14);
    for (const [x, y, z] of SKY_RAYS) {
      expect(z).toBeGreaterThan(0);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);
    }
  });

  it("a point in the open is all lit, one under a neighbor darker, a nearer neighbor darker still", () => {
    const id = new THREE.Matrix4();
    const open = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(3, 0, 0, 0.3)])[0];
    const far = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(0, 0.5, 0, 0.2)])[0];
    const near = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(0, 0.25, 0, 0.2)])[0];
    expect(open).toBe(1);
    expect(far).toBeLessThan(1);
    expect(near).toBeLessThan(far);
  });

  it("a point facing away from a neighbor isn't shaded by it", () => {
    const shade = contactShade(point([0, 0, 0], [0, -1, 0]), new THREE.Matrix4(), [ballAt(0, 0.3, 0, 0.2)])[0];
    expect(shade).toBe(1);
  });

  it("a point buried in a neighbor stops at the floor", () => {
    const shade = contactShade(point([0, 0, 0], [0, 1, 0]), new THREE.Matrix4(), [ballAt(0, 0, 0, 0.5)])[0];
    expect(shade).toBeCloseTo(SHADE_FLOOR, 5);
  });

  it("works in the part's own space through toBody", () => {
    // The point is moved up under the ball by toBody.
    const shade = contactShade(point([0, 0, 0], [0, 1, 0]), new THREE.Matrix4().makeTranslation(0, 1, 0), [ballAt(0, 1.25, 0, 0.2)])[0];
    expect(shade).toBeLessThan(0.9);
  });

  it("the outline is gone close up and whole far off", () => {
    expect(inkShare(INK_NEAR - 1)).toBe(0);
    expect(inkShare(INK_FAR + 1)).toBe(1);
    expect(inkShare((INK_NEAR + INK_FAR) / 2)).toBeCloseTo(0.5, 5);
  });
});
