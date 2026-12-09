import { describe, expect, it } from "vitest";
import { CanvasSizer, type Sizable } from "./present";
import { NEAR_FADE } from "./sky";

/** A stand-in renderer that counts canvas wipes (every setSize or setPixelRatio is one). */
function fake(): Sizable & { wipes: number; w: number; h: number; ratio: number } {
  return {
    wipes: 0,
    w: 0,
    h: 0,
    ratio: 1,
    getPixelRatio() {
      return this.ratio;
    },
    setPixelRatio(r) {
      this.ratio = r;
      this.wipes++;
    },
    setSize(w, h) {
      this.w = w;
      this.h = h;
      this.wipes++;
    },
  };
}

describe("CanvasSizer", () => {
  it("asking changes nothing until the frame applies it", () => {
    const r = fake();
    const s = new CanvasSizer();
    s.size(800, 400);
    s.pixelRatio(2);
    expect(r.wipes).toBe(0);
    expect(s.due).toBe(true);
    expect(s.apply(r)).toBe(true);
    expect([r.w, r.h, r.ratio]).toEqual([800, 400, 2]);
    expect(s.due).toBe(false);
  });

  it("a resize to the same size never wipes the canvas", () => {
    const r = fake();
    const s = new CanvasSizer();
    s.size(800, 400);
    s.apply(r);
    const wipes = r.wipes;
    for (let i = 0; i < 10; i++) s.size(800, 400);
    expect(s.due).toBe(false);
    expect(s.apply(r)).toBe(false);
    expect(r.wipes).toBe(wipes);
  });

  it("many asks between frames make one change, with the last values", () => {
    const r = fake();
    const s = new CanvasSizer();
    s.size(800, 400);
    s.apply(r);
    s.pixelRatio(1.5);
    s.pixelRatio(1.375);
    s.size(820, 390);
    s.size(844, 390);
    let told: number[] = [];
    s.apply(r, (w, h, ratio) => (told = [w, h, ratio]));
    expect(told).toEqual([844, 390, 1.375]);
    expect([r.w, r.h, r.ratio]).toEqual([844, 390, 1.375]);
  });
});

describe("sunbeams", () => {
  it("fade out well before the camera reaches them", () => {
    expect(NEAR_FADE[0]).toBeGreaterThanOrEqual(10);
    expect(NEAR_FADE[1]).toBeGreaterThan(NEAR_FADE[0]);
  });
});
