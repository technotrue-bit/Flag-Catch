import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PAINT, STEEL, worn } from "./ride";
import { WEAR_SIZE, scuffed, wearTile } from "./wear";

const N = WEAR_SIZE;
const tile = wearTile();
const at = (x: number, y: number, z: number, k: number) => tile[((x + N) % N + N * (((y + N) % N) + N * ((z + N) % N))) * 2 + k];

describe("wear", () => {
  it("the tile is spread evenly, so a part that says 0.3 of its paint is gone loses 0.3 of it", () => {
    expect(tile).toHaveLength(N ** 3 * 2);
    for (const k of [0, 1]) {
      for (const share of [0.1, 0.3, 0.5, 0.8]) {
        let below = 0;
        for (let i = k; i < tile.length; i += 2) if (tile[i] < share * 255) below++;
        expect(below / N ** 3).toBeCloseTo(share, 1);
      }
    }
  });

  it("the tile repeats without a seam: it changes no more across its edges than inside", () => {
    for (const k of [0, 1]) {
      const step = (x: number) => {
        let sum = 0;
        for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) sum += Math.abs(at(x, a, b, k) - at(x - 1, a, b, k)) + Math.abs(at(a, x, b, k) - at(a, x - 1, b, k)) + Math.abs(at(a, b, x, k) - at(a, b, x - 1, k));
        return sum / (3 * N * N);
      };
      const inside = Array.from({ length: N - 1 }, (_, i) => step(i + 1));
      expect(step(0)).toBeLessThanOrEqual(Math.max(...inside) * 1.15);
      // And it's smooth: blotches, not static.
      expect(Math.max(...inside)).toBeLessThan(70);
    }
  });

  it("is the same every time, so a ride is chipped in the same places for everyone", () => {
    expect(wearTile()).toEqual(tile);
  });

  it("a shape can say how much of its paint is gone, place by place", () => {
    const g = scuffed(new THREE.BoxGeometry(1, 1, 1), (_, y) => -y * 3);
    const { bare, position } = g.attributes;
    for (let i = 0; i < position.count; i++) expect(bare.getX(i)).toBe(position.getY(i) > 0 ? 0 : 1);
    expect(worn(0)).toBe(PAINT);
    expect(worn(1)).toBeCloseTo(STEEL);
    expect(worn(0.5)).toBeCloseTo((PAINT + STEEL) / 2);
  });
});
