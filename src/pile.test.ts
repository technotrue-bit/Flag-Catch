import { describe, expect, it } from "vitest";
import { PILE_CELLS, PILE_RIM, PILE_SIZE, pileTile } from "./pile";

const tile = pileTile();
const at = (x: number, y: number, z: number) => {
  const w = (i: number) => ((i % PILE_SIZE) + PILE_SIZE) % PILE_SIZE;
  const i = (w(x) + PILE_SIZE * (w(y) + PILE_SIZE * w(z))) * 4;
  return { way: [0, 1, 2].map((k) => (tile[i + k] / 255) * 2 - 1), rim: tile[i + 3] / 255 };
};
const VOXEL = PILE_CELLS / PILE_SIZE;

describe("pile", () => {
  it("walking the way it points leads into the middle of a lock", () => {
    for (let s = 0; s < 200; s++) {
      const [x, y, z] = [(s * 7) % PILE_SIZE, (s * 13) % PILE_SIZE, (s * 29) % PILE_SIZE];
      const { way } = at(x, y, z);
      const m = at(x + Math.round(way[0] / VOXEL), y + Math.round(way[1] / VOXEL), z + Math.round(way[2] / VOXEL));
      // Within a voxel of the middle, and clear of any parting.
      expect(Math.hypot(...(m.way as [number, number, number]))).toBeLessThan(VOXEL * 1.05);
      expect(m.rim).toBeGreaterThan(0);
    }
  });

  it("tiles: across its edge, neighbors in one lock agree on where its middle is", () => {
    let same = 0;
    let all = 0;
    for (let y = 0; y < PILE_SIZE; y++)
      for (let z = 0; z < PILE_SIZE; z++) {
        const a = at(PILE_SIZE - 1, y, z);
        const b = at(0, y, z);
        // Over a voxel clear of any parting, so the voxel next to it is in the same lock.
        if (a.rim * PILE_RIM < VOXEL * 1.05 || b.rim * PILE_RIM < VOXEL * 1.05) continue;
        all++;
        if (Math.abs(a.way[0] - VOXEL - b.way[0]) < 0.02 && Math.abs(a.way[1] - b.way[1]) < 0.02) same++;
      }
    expect(all).toBeGreaterThan(50);
    expect(same).toBe(all);
  });

  it("has partings and lock middles all through it", () => {
    let parting = 0;
    let middle = 0;
    for (let i = 3; i < tile.length; i += 4) {
      if (tile[i] < 255 * 0.15) parting++;
      if (tile[i] > 255 * 0.6) middle++;
    }
    const n = tile.length / 4;
    expect(parting / n).toBeGreaterThan(0.1);
    expect(middle / n).toBeGreaterThan(0.05);
  });
});
