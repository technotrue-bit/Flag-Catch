import { describe, expect, it } from "vitest";
import { LuminosityHighPassShader } from "three/examples/jsm/shaders/LuminosityHighPassShader.js";
import { guardShader, maxPixelRatio, SAFE_LIGHT_GLSL, SHADOW_GAP_MS, sceneryFor, shadowDue, wantsCanvasAA } from "./look";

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

describe("High's glow can't turn the view see-through", () => {
  it("reads the scene through safeLight in three.js's own high pass shader", () => {
    const src = guardShader(LuminosityHighPassShader.fragmentShader);
    expect(src).toContain("safeLight( texture2D( tDiffuse, vUv ) )");
    expect(src.indexOf("vec4 safeLight")).toBeLessThan(src.indexOf("void main()"));
  });

  it("turns NaN into nothing and caps Infinity", () => {
    expect(SAFE_LIGHT_GLSL).toContain("greaterThanEqual");
    expect(SAFE_LIGHT_GLSL).toMatch(/clamp\(c, vec4\(0\.0\), vec4\(64\.0\)\)/);
  });

  it("fails loudly if three.js changes the high pass shader", () => {
    expect(() => guardShader("void main() { gl_FragColor = vec4(1.0); }")).toThrow();
  });
});

describe("the sun's shadows on a phone", () => {
  /** How many of `frames` frames at `fps` redraw the shadow map, with `gap` ms between redraws at least. */
  const redraws = (fps: number, frames: number, gap: number) => {
    let at = -Infinity;
    let n = 0;
    for (let i = 0; i < frames; i++) {
      // A little jitter in when frames come.
      const now = (i * 1000) / fps + (i % 3) * 0.6;
      if (shadowDue(now - at, gap)) {
        at = now;
        n++;
      }
    }
    return n;
  };

  it("redraws every other frame at 60 and every frame at 30", () => {
    expect(redraws(60, 600, SHADOW_GAP_MS)).toBe(300);
    expect(redraws(30, 300, SHADOW_GAP_MS)).toBe(300);
  });

  it("redraws every frame away from phones", () => {
    expect(redraws(60, 600, 0)).toBe(600);
  });
});
