/** The small crowd grid (spatial.ts PointGrid) finds every point a pair-by-pair check would. */
import { describe, expect, it } from "vitest";
import { mulberry32 } from "./rng";
import { PointGrid } from "./spatial";

describe("PointGrid", () => {
  it("finds every point within a cell's width, from inside and outside its box", () => {
    const rng = mulberry32(7);
    const g = new PointGrid();
    for (let round = 0; round < 40; round++) {
      const cell = 2 + rng() * 14;
      const half = 20 + rng() * 120;
      const cx = (rng() - 0.5) * 200;
      const cz = (rng() - 0.5) * 200;
      // Some points beyond the box, to check they're still found from its edge.
      const pts = Array.from({ length: 1 + Math.floor(rng() * 80) }, () => ({ x: cx + (rng() - 0.5) * half * 2.6, z: cz + (rng() - 0.5) * half * 2.6 }));
      g.build(pts, cx, cz, half, cell);
      for (let q = 0; q < 60; q++) {
        const x = cx + (rng() - 0.5) * half * 3;
        const z = cz + (rng() - 0.5) * half * 3;
        g.near(x, z);
        const got = new Set(Array.from(g.found.subarray(0, g.count)));
        expect(got.size).toBe(g.count);
        pts.forEach((p, i) => {
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < cell * cell) expect(got.has(i)).toBe(true);
        });
      }
    }
  });
});
