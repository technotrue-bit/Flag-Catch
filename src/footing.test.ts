import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Footing, footing, ringLift, settle } from "./footing";

const none = (): Footing => ({ pitch: 0, roll: 0, lift: 0 });
/** Where a ride's four corners are with that footing, standing at (x, z). */
const corners = (f: Footing, ground: (x: number, z: number) => number, x: number, z: number, heading: number, long: number, wide: number) => {
  const turn = new THREE.Matrix4().makeRotationY(heading).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(f.pitch, 0, f.roll)));
  return [[0, long], [0, -long], [wide, 0], [-wide, 0]].map(([a, b]) => new THREE.Vector3(a, 0, b).applyMatrix4(turn).add(new THREE.Vector3(x, ground(x, z) + f.lift, z)));
};

describe("how a ride lies on the ground", () => {
  it("flat on the flat", () => {
    expect(footing(() => 3, 5, -2, 1.2, 0.9, 0.8, none())).toEqual({ pitch: 0, roll: 0, lift: 0 });
  });

  it("with all its wheels on a slope, whichever way it's facing", () => {
    const hill = (x: number, z: number) => 0.3 * x - 0.2 * z + 4;
    for (const heading of [0, 0.7, 1.9, -2.6]) {
      const f = footing(hill, 2, 3, heading, 0.9, 0.8, none());
      for (const p of corners(f, hill, 2, 3, heading, 0.9, 0.8)) expect(Math.abs(p.y - hill(p.x, p.z))).toBeLessThan(0.03);
    }
    // Uphill is nose up: a negative turn about x.
    expect(footing((_, z) => 0.4 * z, 0, 0, 0, 0.9, 0.8, none()).pitch).toBeLessThan(-0.3);
    expect(footing((x) => 0.4 * x, 0, 0, 0, 0.9, 0.8, none()).roll).toBeGreaterThan(0.3);
  });

  it("on its ends across a dip, and on its middle over a crest", () => {
    expect(footing((_, z) => 0.2 * z * z, 0, 0, 0, 1, 0.8, none()).lift).toBeCloseTo(0.2);
    expect(footing((_, z) => -0.2 * z * z, 0, 0, 0, 1, 0.8, none()).lift).toBe(0);
  });

  it("doesn't tip over the edge of a cliff", () => {
    const edge = footing((_, z) => (z > 0.5 ? -40 : 0), 0, 0, 0, 0.9, 0.8, none());
    expect(edge.pitch).toBeGreaterThan(0);
    expect(edge.pitch).toBeLessThan(0.3);
  });

  it("settles onto new ground a step at a time", () => {
    const now = none();
    const to = { pitch: 0.2, roll: -0.1, lift: 0.1 };
    settle(now, to, 0.5);
    expect(now).toEqual({ pitch: 0.1, roll: -0.05, lift: 0.05 });
    settle(now, to, 1);
    expect(now.pitch).toBeCloseTo(0.2);
  });
});

describe("the ring round a ride", () => {
  const up = (dx: number, dz: number) => new THREE.Vector3(-dx, 1, -dz).normalize();

  it("lies just clear of even ground, flat or sloping", () => {
    expect(ringLift(() => 2, 0, 0, up(0, 0), 1.25, 0.1)).toBeCloseTo(0.025);
    expect(ringLift((x, z) => 0.3 * x - 0.5 * z, 4, 1, up(0.3, -0.5), 1.25, 0.1)).toBeCloseTo(0.025);
  });

  it("rises over a bump under its rim, but never by more than it's allowed", () => {
    const bump = (high: number) => (x: number, z: number) => (Math.hypot(x - 1.25, z) < 0.2 ? high : 0);
    expect(ringLift(bump(0.05), 0, 0, up(0, 0), 1.25, 0.1)).toBeCloseTo(0.075);
    expect(ringLift(bump(0.4), 0, 0, up(0, 0), 1.25, 0.1)).toBe(0.1);
    // A hollow doesn't matter: it spans it.
    expect(ringLift(bump(-0.4), 0, 0, up(0, 0), 1.25, 0.1)).toBeCloseTo(0.025);
  });
});
