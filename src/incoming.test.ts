import { Group, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FlyBys, INCOMING, Incoming, passes } from "./incoming";

describe("a round coming at you", () => {
  it("is one that will go right by you, soon", () => {
    expect(passes(0, 0, 20, 0, 0, -60)).toBeCloseTo(0);
    expect(passes(3, 0, 20, 0, 0, -60)).toBeCloseTo(3);
    expect(passes(0, 2, 20, 0, 0, -60)).toBeCloseTo(2);
    expect(passes(12, 0, 20, 0, 0, -60)).toBeGreaterThan(INCOMING.aim);
  });

  it("isn't one that has gone by, or is too far off to get to you", () => {
    expect(passes(0, 0, -2, 0, 0, -60)).toBe(Number.POSITIVE_INFINITY);
    expect(passes(0, 0, 200, 0, 0, -60)).toBe(Number.POSITIVE_INFINITY);
    expect(passes(0, 0, 20, 0, 0, 0)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("the lines of fire", () => {
  const lens = { x: 0, y: 0, z: 0 };
  const tall = 2 * Math.tan((31 * Math.PI) / 180);
  /** The points of round `i`: its rows from the head back, each its left edge, middle and right edge. */
  const rows = (one: Incoming, i = 0): Vector3[][] => {
    const at = one.mesh.geometry.getAttribute("position");
    return [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => new Vector3().fromBufferAttribute(at as never, i * 12 + r * 3 + c)));
  };

  it("are one mesh, however many rounds there are, and not there at all with none", () => {
    const scene = new Group();
    const one = new Incoming(scene);
    one.show();
    expect(one.mesh.visible).toBe(false);
    for (let i = 0; i < 70; i++) one.add(lens, tall, i * 0.1, 1, -20, 0, 0, 60, 9);
    one.show();
    expect(scene.children).toHaveLength(1);
    expect(one.mesh.visible).toBe(true);
    expect(one.rounds).toBe(40);
    expect(one.mesh.geometry.drawRange.count).toBe(40 * 36);
    one.clear();
    one.show();
    expect(one.mesh.visible).toBe(false);
  });

  it("lie along the round's own path, back from where it is and no further than it has flown", () => {
    const one = new Incoming(new Group());
    one.add(lens, tall, 2, 1, -20, 0, 0, 60, 30);
    one.add(lens, tall, 2, 1, -20, 0, 0, 60, 3);
    const mid = (i: number): Vector3[] => rows(one, i).map((r) => r[1]);
    expect(mid(0)[0].distanceTo(new Vector3(2, 1, -20))).toBeLessThan(1e-5);
    expect(mid(0)[3].distanceTo(new Vector3(2, 1, -20 - INCOMING.long))).toBeLessThan(1e-5);
    expect(mid(1)[3].distanceTo(new Vector3(2, 1, -23))).toBeLessThan(1e-5);
  });

  it("are thin in the picture all the way from the gun to right by the lens, and never too thin to see", () => {
    for (const far of [45, 30, 20, 10, 5, 2, 0.8]) {
      const one = new Incoming(new Group());
      one.add(lens, tall, 0.5, 0.3, -far, 0, 0, 60, 0.3);
      const [, widest] = rows(one);
      const share = widest[0].distanceTo(widest[2]) / (tall * widest[1].length());
      expect(share, `${far} m off`).toBeLessThanOrEqual(INCOMING.most + 1e-6);
      expect(share, `${far} m off`).toBeGreaterThanOrEqual(INCOMING.least - 1e-6);
    }
  });

  it("are all numbers even for one coming straight down the lens", () => {
    const one = new Incoming(new Group());
    one.add(lens, tall, 0, 0, -10, 0, 0, 60, 9);
    for (const r of rows(one)) for (const p of r) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });

  it("hang in the air for a moment after a round lands, fainter and fainter, so you see where it came from", () => {
    const one = new Incoming(new Group());
    const solid = (): number => one.mesh.geometry.getAttribute("color").getW(1);
    one.add(lens, tall, 2, 1, -20, 0, 0, 60, 9);
    const fresh = solid();
    one.land(2, 1, -20, 0, 0, 60, 9);
    const seen: number[] = [];
    for (let t = 0.1; t < 0.55; t += 0.1) {
      one.clear();
      one.fade(lens, tall, 0.1);
      seen.push(one.rounds ? solid() / fresh : 0);
      if (one.rounds) expect(rows(one)[0][1].distanceTo(new Vector3(2, 1, -20))).toBeLessThan(1e-5);
    }
    expect(seen[0]).toBeGreaterThan(0.6);
    expect(seen[1]).toBeGreaterThan(0.25);
    expect(seen[1]).toBeLessThan(seen[0]);
    expect(seen.slice(3)).toEqual([0, 0]);
  });

  it("are fainter with Calm effects", () => {
    const one = new Incoming(new Group());
    one.add(lens, tall, 1, 1, -10, 0, 0, 60, 9);
    one.add(lens, tall, 1, 1, -10, 0, 0, 60, 9, 0.6);
    const col = one.mesh.geometry.getAttribute("color");
    expect(col.getW(13)).toBeCloseTo(col.getW(1) * 0.6, 5);
  });
});

describe("a rival tearing by", () => {
  /** Someone going by the lens at `speed`, `wide` meters off it. Gives every look that said so, and how far off they were. */
  const go = (speed: number, wide: number, hz = 60, watch = new FlyBys()) => {
    const by: { hard: number; gap: number }[] = [];
    for (let i = 0; i < 2 * hz; i++) {
      const gap = Math.hypot(wide, 20 - (speed * i) / hz);
      const hard = watch.see(3, gap, 1 / hz);
      if (hard > 0) by.push({ hard, gap });
    }
    return by;
  };

  it("is told once, as they're at their nearest, at any frame rate", () => {
    for (const hz of [30, 60, 120]) {
      const by = go(25, 4, hz);
      expect(by, `${hz} a second`).toHaveLength(1);
      expect(by[0].gap).toBeLessThan(4.6);
      expect(by[0].hard).toBeGreaterThan(0.6);
    }
  });

  it("is harder the nearer and the faster they are, and nothing for one who's far off or slow", () => {
    const hard = (speed: number, wide: number): number => go(speed, wide)[0]?.hard ?? 0;
    expect(hard(25, 3)).toBeGreaterThan(hard(25, 8));
    expect(hard(25, 6)).toBeGreaterThan(hard(14, 6));
    expect(hard(25, 11)).toBe(0);
    expect(hard(5, 3)).toBe(0);
  });

  it("isn't told of one who was only put there, or again straight after", () => {
    const watch = new FlyBys();
    watch.see(3, 60, 1 / 60);
    watch.see(3, 4, 1 / 60);
    expect(watch.see(3, 4.5, 1 / 60)).toBe(0);
    expect(go(25, 4, 60, watch)).toHaveLength(1);
    expect(watch.see(3, 40, 1 / 60)).toBe(0);
  });
});
