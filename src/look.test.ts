import { describe, expect, it } from "vitest";
import { maxPixelRatio, sceneryFor } from "./look";

describe("graphics levels", () => {
  it("draw Low at 1x, and Normal and High up to 2x", () => {
    expect(maxPixelRatio("low", 3)).toBe(1);
    expect(maxPixelRatio("normal", 3)).toBe(2);
    // High's passes cost as much again per pixel, so it never draws sharper than Normal.
    expect(maxPixelRatio("high", 3)).toBe(2);
    expect(maxPixelRatio("high", 1)).toBe(1);
  });

  it("only High turns on shadows, rich water and grass; Normal and High get the sky dome and the atmosphere", () => {
    for (const level of ["low", "normal"] as const) {
      const s = sceneryFor(level);
      expect([s.shadows, s.richWater, s.grass, s.mottle]).toEqual([false, false, false, false]);
    }
    expect([sceneryFor("low").skyDome, sceneryFor("low").atmosphere]).toEqual([false, false]);
    expect([sceneryFor("normal").skyDome, sceneryFor("normal").atmosphere]).toEqual([true, true]);
    const high = sceneryFor("high");
    expect([high.shadows, high.richWater, high.skyDome, high.grass, high.mottle, high.atmosphere]).toEqual([true, true, true, true, true, true]);
    expect(sceneryFor("low").density).toBeLessThan(1);
    expect(high.density).toBeGreaterThan(1);
  });
});
