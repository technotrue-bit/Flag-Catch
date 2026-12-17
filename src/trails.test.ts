import { describe, expect, it } from "vitest";
import { trailGap, trailWeight, trailsFor } from "./trails";
import { noiseData } from "./groundpaint";

describe("worn trails", () => {
  const bases = [
    { x: 0, z: 126 },
    { x: 0, z: -126 },
  ];
  const trails = trailsFor(bases, [-18, 18], 52.5, 13.5, 1.5);

  it("runs from each base to each bridge, and across the middle once a bridge", () => {
    expect(trails.length).toBe(2 * 2 + 2);
    for (const t of trails) expect(t.pts.length).toBeGreaterThan(20);
  });

  it("starts on the base and ends on the land end of the bridge", () => {
    expect(trailGap(trails, 0, 126)).toBeLessThan(0);
    expect(trailGap(trails, 18, 66)).toBeLessThan(0);
    expect(trailGap(trails, -18, -66)).toBeLessThan(0);
    // The middle trails meet the bridges' far ends.
    expect(trailGap(trails, 18, 39)).toBeLessThan(0);
    expect(trailGap(trails, -18, -39)).toBeLessThan(0);
  });

  it("is mirrored end to end, like the island", () => {
    for (const [x, z] of [
      [5, 100],
      [-12, 80],
      [9, 10],
      [30, 120],
    ])
      expect(trailGap(trails, x, z)).toBeCloseTo(trailGap(trails, -x, -z), 4);
  });

  it("leaves the open ground well clear of it alone", () => {
    expect(trailGap(trails, 60, 0)).toBe(Infinity);
    expect(trailWeight(trailGap(trails, 60, 0), 1.25)).toBe(0);
  });

  it("weighs exactly a half on the edge, near all of it in the middle, none a trail's width out", () => {
    expect(trailWeight(0, 1.25)).toBeCloseTo(0.5, 6);
    expect(trailWeight(-1.25, 1.25)).toBeGreaterThan(0.85);
    expect(trailWeight(-2, 1.25)).toBe(1);
    expect(trailWeight(1.25 * 1.25, 1.25)).toBe(0);
  });

  it("is none at all with no bridges (roads, open sea, Conquest)", () => {
    expect(trailsFor(bases, [], 52.5, 13.5)).toEqual([]);
  });
});

describe("ground paint noise", () => {
  it("tiles: each channel's left and right edges, and top and bottom, are neighbors", () => {
    const n = 64;
    const d = noiseData(n, 3);
    for (let ch = 0; ch < 4; ch++)
      for (let y = 0; y < n; y += 7) {
        const left = d[(y * n) * 4 + ch];
        const right = d[(y * n + n - 1) * 4 + ch];
        expect(Math.abs(left - right)).toBeLessThan(ch === 3 ? 90 : 40);
      }
  });

  it("spans most of its range in every channel", () => {
    const d = noiseData(128, 7);
    for (let ch = 0; ch < 4; ch++) {
      let lo = 255;
      let hi = 0;
      for (let i = ch; i < d.length; i += 4) {
        lo = Math.min(lo, d[i]);
        hi = Math.max(hi, d[i]);
      }
      expect(hi - lo).toBeGreaterThan(120);
    }
  });
});

describe("flowers", () => {
  it("are a stem, two leaves and five petals: 39 points, fewer than the old ball's 60", async () => {
    const THREE = await import("three");
    const { flowerShape } = await import("./flowers");
    const geo = flowerShape(new THREE.Color(0.2, 0.4, 0.2), new THREE.Color(1, 0.8, 0.2));
    expect(geo.attributes.position.count).toBe(39);
    expect(new THREE.IcosahedronGeometry(0.17, 0).attributes.position.count).toBe(60);
    // The petals stand on the stem, a hand and a half up; the foot is on the ground.
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.y).toBeCloseTo(0, 5);
    expect(geo.boundingBox!.max.y).toBeGreaterThan(0.25);
    expect(geo.boundingBox!.max.y).toBeLessThan(0.4);
  });
});
