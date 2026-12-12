import { describe, expect, it } from "vitest";
import { DS_HINGE, boardReserve, dsLayout, dsWanted, mapRect, mapSpan } from "./ds";

describe("DS mode layout", () => {
  it("only splits the screen with DS mode on and the phone upright", () => {
    expect(dsWanted(true, 390, 664)).toBe(true);
    expect(dsWanted(true, 844, 390)).toBe(false);
    expect(dsWanted(false, 390, 664)).toBe(false);
  });

  // An iPhone held upright in Safari, and from the Home Screen with its notch and home bar.
  for (const [w, h, inset] of [
    [390, 664, { top: 0, right: 0, bottom: 0, left: 0 }],
    [390, 844, { top: 47, right: 0, bottom: 34, left: 0 }],
    [375, 553, { top: 0, right: 0, bottom: 0, left: 0 }],
    [430, 932, { top: 59, right: 0, bottom: 34, left: 0 }],
  ] as const) {
    it(`stacks two screens inside a ${w}x${h} view`, () => {
      const { top, bottom } = dsLayout(w, h, inset);
      expect(top.y).toBeGreaterThanOrEqual(inset.top);
      expect(bottom.y).toBe(top.y + top.h + DS_HINGE);
      expect(bottom.y + bottom.h).toBeLessThanOrEqual(h - inset.bottom);
      expect(top.x + top.w).toBeLessThanOrEqual(w);
      // A wide enough game view, and room on the bottom for the thumbs.
      expect(top.w / top.h).toBeGreaterThanOrEqual(1.1);
      expect(bottom.h).toBeGreaterThanOrEqual(240);
      expect(top.h).toBeGreaterThanOrEqual(220);
    });
  }

  it("keeps the map in the middle of the bottom screen, clear of the button column", () => {
    const { bottom } = dsLayout(390, 664);
    for (const ratio of [0.44, 0.61, 0.7, 0.92]) {
      const r = mapRect(bottom, ratio);
      expect(r.w / r.h).toBeCloseTo(ratio, 5);
      expect(r.y).toBeGreaterThanOrEqual(bottom.y);
      expect(r.y + r.h).toBeLessThanOrEqual(bottom.y + bottom.h);
      // The jump button is 84 wide, 8 in from the right edge.
      expect(r.x + r.w).toBeLessThanOrEqual(bottom.x + bottom.w - 92);
      expect(r.x - bottom.x).toBeCloseTo(bottom.x + bottom.w - (r.x + r.w), 5);
    }
  });

  it("leaves room above the map for the scoreboard when asked", () => {
    const { bottom } = dsLayout(390, 844);
    for (const ratio of [0.44, 0.61, 0.92]) {
      const reserve = boardReserve(bottom, 4);
      const r = mapRect(bottom, ratio, reserve);
      expect(r.y).toBeGreaterThanOrEqual(bottom.y + reserve);
      expect(r.y + r.h).toBeLessThanOrEqual(bottom.y + bottom.h);
      expect(r.w / r.h).toBeCloseTo(ratio, 5);
    }
    // Four rows fit on a phone; a squat screen never gives up more than about a third to it.
    expect(boardReserve(bottom, 4)).toBe(10 + 14 + 12 + 14 * 4 + 6);
    expect(boardReserve({ ...bottom, h: 200 }, 8)).toBe(64);
  });

  it("fills the whole bottom screen with the map, the island at its true shape in the sea", () => {
    const { bottom } = dsLayout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });
    for (const ratio of [0.44, 0.61, 0.92, 1.4]) {
      const span = mapSpan(bottom.w, bottom.h, ratio);
      // One of the two always fits exactly; the other shows extra sea.
      expect(Math.min(span.x, span.z)).toBe(1);
      expect(span.x).toBeGreaterThanOrEqual(1);
      expect(span.z).toBeGreaterThanOrEqual(1);
      // Metres per pixel match across and along, so the island isn't squashed.
      const across = (ratio * span.x) / bottom.w;
      const along = span.z / bottom.h;
      expect(across).toBeCloseTo(along, 8);
    }
    expect(mapSpan(0, 100, 0.5)).toEqual({ x: 1, z: 1 });
  });
});
