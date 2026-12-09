import { describe, expect, it } from "vitest";
import { TREE_LIFE, TreeLife, type TreeSpot, hash01 } from "./treelife";

const STEP = 1 / 60;

/** A row of trees 30 m apart, so one mover only ever disturbs one. */
function row(n: number): TreeSpot[] {
  return Array.from({ length: n }, (_, i) => ({ x: i * 30, z: 0, r: 1.7 }));
}

function run(life: TreeLife, seconds: number, movers: Array<{ x: number; z: number; speed: number; out: number }> = []): void {
  for (let t = 0; t < seconds; t += STEP) life.step(STEP, movers);
}

describe("living trees", () => {
  it("are tuned as asked: 4% topple when first brushed, 7% catch fire by dynamite", () => {
    expect(TREE_LIFE.fallChance).toBe(0.04);
    expect(TREE_LIFE.fireChance).toBe(0.07);
  });

  it("shake away from an animal brushing past, then settle", () => {
    const spots = row(200);
    const life = new TreeLife(spots, 11);
    const i = spots.findIndex((_, k) => !life.weak(k));
    const s = spots[i];
    // An animal runs by just west of the trunk.
    life.step(STEP, [{ x: s.x - 1, z: s.z, speed: 6, out: 0 }]);
    const news = life.drain();
    expect(news).toContainEqual({ kind: "rustle", tree: i, strength: 1 });
    let most = 0;
    for (let k = 0; k < 20; k++) {
      life.step(STEP, []);
      const [angle, dx] = life.lean(i);
      most = Math.max(most, Math.abs(angle));
      // It leans east, away from the animal, or springs back west: always along that line.
      expect(Math.abs(dx)).toBeCloseTo(1, 5);
    }
    expect(most).toBeGreaterThan(TREE_LIFE.shakeAngle * 0.5);
    run(life, 3);
    expect(life.lean(i)[0]).toBe(0);
    expect(life.fallen(i)).toBe(false);
  });

  it("leave trees alone when nothing moves, or an animal stands still or is knocked out beside them", () => {
    const spots = row(5);
    const life = new TreeLife(spots, 3);
    life.step(STEP, [
      { x: spots[1].x + 0.5, z: 0, speed: 0, out: 0 },
      { x: spots[2].x + 0.5, z: 0, speed: 8, out: 2 },
    ]);
    expect(life.drain()).toEqual([]);
  });

  it("only rustle (no fall roll) when an animal passes a few meters off", () => {
    const spots = row(400);
    const life = new TreeLife(spots, 5);
    const weak = spots.findIndex((_, k) => life.weak(k));
    expect(weak).toBeGreaterThanOrEqual(0);
    const s = spots[weak];
    const off = TREE_LIFE.brush + s.r * 0.6 + 1.5;
    life.step(STEP, [{ x: s.x, z: s.z + off, speed: 6, out: 0 }]);
    const news = life.drain();
    expect(news.some((n) => n.kind === "rustle" && n.tree === weak && n.strength < 1)).toBe(true);
    expect(life.fallen(weak)).toBe(false);
  });

  it("topple about 1 in 25 trees the first time something brushes them, and only then", () => {
    const spots = row(4000);
    const life = new TreeLife(spots, 2024);
    const movers = spots.map((s) => ({ x: s.x - 1, z: s.z, speed: 5, out: 0 }));
    life.step(STEP, movers);
    const falls = life.drain().filter((n) => n.kind === "fall").map((n) => n.tree);
    const share = falls.length / spots.length;
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.05);
    for (const i of falls) expect(life.fallen(i)).toBe(true);
    // Brushing them all again topples no more: each tree had its one roll.
    run(life, 2);
    life.drain();
    life.step(STEP, movers);
    expect(life.drain().filter((n) => n.kind === "fall")).toEqual([]);
  });

  it("fall away from whoever brushed them, land, and stay down", () => {
    const spots = row(400);
    const life = new TreeLife(spots, 9);
    const i = spots.findIndex((_, k) => life.weak(k));
    const s = spots[i];
    // Brushed from the north (+z): it falls south (-z).
    life.step(STEP, [{ x: s.x, z: s.z + 1, speed: 6, out: 0 }]);
    expect(life.drain()).toContainEqual({ kind: "fall", tree: i });
    run(life, TREE_LIFE.fallTime * 0.5);
    const [mid] = life.lean(i);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(TREE_LIFE.fallAngle * 0.5);
    run(life, TREE_LIFE.fallTime);
    expect(life.drain()).toContainEqual({ kind: "land", tree: i });
    run(life, 5);
    const [angle, dx, dz] = life.lean(i);
    expect(angle).toBeCloseTo(TREE_LIFE.fallAngle, 5);
    expect(dx).toBeCloseTo(0, 5);
    expect(dz).toBeCloseTo(-1, 5);
    // Down trees don't shake any more.
    life.step(STEP, [{ x: s.x, z: s.z + 1, speed: 6, out: 0 }]);
    expect(life.drain()).toEqual([]);
  });

  it("catch fire from about 7 in 100 sticks of dynamite resting by them, burn out, and stay charred", () => {
    const spots = row(1);
    const life = new TreeLife(spots, 77);
    let lit = -1;
    let tries = 0;
    for (let id = 0; id < 5000 && lit < 0; id++, tries++) lit = life.dynamite(spots[0].x + 1.5, spots[0].z, id);
    expect(lit).toBe(0);
    expect(life.drain()).toContainEqual({ kind: "ignite", tree: 0 });
    expect(life.burning(0)).toBe(true);
    run(life, TREE_LIFE.burnTime * 0.5);
    expect(life.burn(0)).toBeGreaterThan(0.4);
    expect(life.burn(0)).toBeLessThan(0.6);
    run(life, TREE_LIFE.burnTime);
    expect(life.drain()).toContainEqual({ kind: "burnt", tree: 0 });
    expect(life.burning(0)).toBe(false);
    expect(life.burn(0)).toBe(1);
    // A burnt tree can't be lit again.
    for (let id = 0; id < 400; id++) expect(life.dynamite(spots[0].x, spots[0].z, 100000 + id)).toBe(-1);

    // Over many sticks, about 7% light a tree.
    const many = new TreeLife(row(3000), 5);
    let fires = 0;
    for (let k = 0; k < 3000; k++) if (many.dynamite(k * 30 + 1, 0, 9000 + k) >= 0) fires++;
    expect(fires / 3000).toBeGreaterThan(0.055);
    expect(fires / 3000).toBeLessThan(0.085);
  });

  it("need the dynamite right by them, and crystal trees never burn", () => {
    const spots = row(1);
    const life = new TreeLife(spots, 1);
    for (let id = 0; id < 600; id++) expect(life.dynamite(spots[0].x + 9, 0, id)).toBe(-1);
    const crystal = new TreeLife(spots, 1, false);
    for (let id = 0; id < 600; id++) expect(crystal.dynamite(spots[0].x, 0, id)).toBe(-1);
  });

  it("roll the same on every screen: the same seed topples and lights the same trees", () => {
    const spots = row(800);
    const a = new TreeLife(spots, 4242);
    const b = new TreeLife(spots, 4242);
    const c = new TreeLife(spots, 4243);
    const weakA = spots.map((_, i) => a.weak(i));
    expect(spots.map((_, i) => b.weak(i))).toEqual(weakA);
    expect(spots.map((_, i) => c.weak(i))).not.toEqual(weakA);
    for (let id = 0; id < 200; id++) expect(a.dynamite(id * 30, 0, id)).toBe(b.dynamite(id * 30, 0, id));
    expect(hash01(1, 2)).toBe(hash01(1, 2));
    expect(hash01(1, 2)).not.toBe(hash01(2, 1));
  });
});
