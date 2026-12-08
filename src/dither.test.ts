import { describe, expect, it } from "vitest";
import { ditherKept } from "./dither";

describe("dither fade", () => {
  it("keeps about as many pixels as the coverage asks", () => {
    for (const a of [0, 0.26, 0.5, 0.75, 1]) {
      let kept = 0;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) kept += ditherKept(x, y, a) ? 1 : 0;
      expect(Math.abs(kept / 256 - a)).toBeLessThanOrEqual(1 / 16);
    }
  });

  it("drops nothing when solid", () => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(ditherKept(x, y, 1)).toBe(true);
  });
});
