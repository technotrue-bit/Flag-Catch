import { describe, expect, it } from "vitest";
import { maxPixelRatio, sceneryFor, wantsCanvasAA } from "./look";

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

  it("caps a phone at 1.5x, and leaves Low and non-phones alone", () => {
    expect(maxPixelRatio("normal", 3, true)).toBe(1.5);
    expect(maxPixelRatio("high", 3, true)).toBe(1.5);
    expect(maxPixelRatio("low", 3, true)).toBe(1);
    expect(maxPixelRatio("normal", 1, true)).toBe(1);
    expect(maxPixelRatio("high", 3, false)).toBe(2);
  });

  it("drops the canvas's own multisampling only for High on a dense phone", () => {
    expect(wantsCanvasAA("high", true, 3)).toBe(false);
    expect(wantsCanvasAA("normal", true, 3)).toBe(true);
    expect(wantsCanvasAA("high", false, 3)).toBe(true);
    expect(wantsCanvasAA("high", true, 1)).toBe(true);
  });
});
