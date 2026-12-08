import { describe, expect, it } from "vitest";
import { CONTACT_DARK, type CapsuleShape, SHADOW_RUN, SHADOW_X, SHADOW_Z, SUN_DARK, capsuleShape } from "./capsule";
import { SUN_DIR } from "./atmos";

const shape = (): CapsuleShape => ({ footX: 0, footZ: 0, contact: 0, run: 0, radius: 0, sun: 0 });

describe("capsule shadows", () => {
  it("fall away from the sun, as far as the sun's height makes them", () => {
    expect(SHADOW_X * SUN_DIR.x + SHADOW_Z * SUN_DIR.z).toBeLessThan(0);
    expect(Math.hypot(SHADOW_X, SHADOW_Z)).toBeCloseTo(1);
    // A pole as tall as the sun is high over the ground casts a shadow the length of the sun's run.
    expect(SHADOW_RUN).toBeCloseTo(Math.hypot(SUN_DIR.x, SUN_DIR.z) / SUN_DIR.y);
  });

  it("sit dark under an animal on the ground, its footprint's size", () => {
    const s = capsuleShape(1.6, 1.2, 2, 0, 1, 0, shape());
    expect(s.contact).toBeCloseTo(CONTACT_DARK);
    expect(s.sun).toBeCloseTo(SUN_DARK);
    expect(s.footX).toBeCloseTo(0.6);
    expect(s.footZ).toBeCloseTo(1);
    expect(s.run).toBeCloseTo(1.6 * 0.55 * SHADOW_RUN);
  });

  it("shrink and fade as an animal jumps, its sun shadow sliding away from under it", () => {
    const ground = capsuleShape(1.6, 1.2, 1.2, 0, 1, 0, shape());
    const up = capsuleShape(1.6, 1.2, 1.2, 0.8, 1, 0, shape());
    const high = capsuleShape(1.6, 1.2, 1.2, 3, 1, 0, shape());
    expect(up.contact).toBeLessThan(ground.contact);
    expect(up.footX).toBeLessThan(ground.footX);
    expect(high.contact).toBe(0);
    expect(up.run).toBeGreaterThan(ground.run);
    expect(high.run - ground.run).toBeCloseTo(3 * SHADOW_RUN);
    expect(high.sun).toBeGreaterThan(0);
    expect(high.sun).toBeLessThan(ground.sun);
  });

  it("lose the sun's part in shade, or where a real shadow is cast, but keep the contact", () => {
    const shaded = capsuleShape(1.6, 1.2, 1.2, 0, 0, 0, shape());
    expect(shaded.sun).toBe(0);
    expect(shaded.contact).toBeCloseTo(CONTACT_DARK);
    const real = capsuleShape(1.6, 1.2, 1.2, 0, 1, 1, shape());
    expect(real.sun).toBe(0);
    expect(real.contact).toBeCloseTo(CONTACT_DARK);
    // At the shadow box's edge, half and half.
    expect(capsuleShape(1.6, 1.2, 1.2, 0, 1, 0.5, shape()).sun).toBeCloseTo(SUN_DARK / 2);
  });
});
