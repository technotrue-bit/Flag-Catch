import { describe, expect, it } from "vitest";
import { Cloth, type Air } from "./cloth";

/** A 1.9 x 1.25 cloth, 10 x 6 points, hanging off the pole at x = 0, as buildFlag lays it. */
function flag(): Cloth {
  const cols = 10;
  const rows = 6;
  const rest: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) rest.push((c / (cols - 1)) * 1.9, -(r / (rows - 1)) * 1.25, 0);
  return new Cloth(rest, cols, rows);
}

const CALM: Air = { windX: 0, windZ: 0, gust: 0 };
const BREEZE: Air = { windX: 4, windZ: 0, gust: 0.4 };

function run(c: Cloth, seconds: number, at: (t: number) => [number, number, number, number], air: Air): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const [x, y, z, yaw] = at(t);
    c.step(1 / 60, x, y, z, yaw, 1, air);
  }
}

const freeEnd = (c: Cloth) => {
  const i = (c.cols - 1) * 3; // top row, free corner
  return { x: c.pos[i], y: c.pos[i + 1], z: c.pos[i + 2] };
};

describe("flag cloth", () => {
  it("keeps the pole edge tied to the pole", () => {
    const c = flag();
    run(c, 3, (t) => [t * 8, 0, 0, t], BREEZE);
    for (let r = 0; r < c.rows; r++) {
      const i = r * c.cols * 3;
      expect(c.pos[i]).toBe(0);
      expect(c.pos[i + 2]).toBe(0);
    }
  });

  it("droops in still air", () => {
    const c = flag();
    run(c, 4, () => [0, 0, 0, 0], CALM);
    expect(freeEnd(c).y).toBeLessThan(-0.4);
  });

  it("flies out with the wind and streams behind a runner", () => {
    const blown = flag();
    run(blown, 4, () => [0, 0, 0, 0], BREEZE);
    expect(freeEnd(blown).x).toBeGreaterThan(1.4);
    // Running along -x with no wind is the same air as standing in wind along +x.
    const runner = flag();
    run(runner, 4, (t) => [-t * 6, 0, 0, 0], CALM);
    expect(freeEnd(runner).x).toBeGreaterThan(1.4);
  });

  it("stays in one piece: no spring stretches far", () => {
    const c = flag();
    run(c, 5, (t) => [Math.sin(t * 3) * 4, Math.abs(Math.sin(t * 9)), t * 5, t * 1.6], { windX: 6, windZ: -3, gust: 1 });
    for (let i = 0; i < c.pos.length; i++) expect(Number.isFinite(c.pos[i])).toBe(true);
    const e = freeEnd(c);
    expect(Math.hypot(e.x, e.y, e.z)).toBeLessThan(1.9 * 1.25);
  });

  it("starts over after a teleport instead of whipping", () => {
    const c = flag();
    run(c, 1, () => [0, 0, 0, 0], BREEZE);
    c.step(1 / 60, 500, 0, 0, 0, 1, BREEZE);
    for (let r = 0; r < c.rows; r++)
      for (let k = 0; k < c.cols; k++) expect(Math.abs(c.pos[(r * c.cols + k) * 3 + 2])).toBeLessThan(0.03);
  });

  it("behaves the same at 30 and 60 frames a second", () => {
    const a = flag();
    const b = flag();
    for (let t = 0; t < 3; t += 1 / 60) a.step(1 / 60, 0, 0, 0, 0, 1, BREEZE);
    for (let t = 0; t < 3; t += 1 / 30) b.step(1 / 30, 0, 0, 0, 0, 1, BREEZE);
    expect(Math.abs(freeEnd(a).x - freeEnd(b).x)).toBeLessThan(0.15);
  });
});
