import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { buildAnimal } from "./critters";
import { JAW, cutShape, cutSteps, openJaws, seamAt } from "./jawshape";
import { TEAMS } from "./palette";
import { mouthGeo } from "./shipshape";

const BLUE = TEAMS[0].color;
const V = () => new THREE.Vector3();

/** The corners of each triangle. */
function tris(geo: THREE.BufferGeometry): Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = geo.index ? geo.index.count : pos.count;
  const at = (i: number) => V().fromBufferAttribute(pos, geo.index ? geo.index.getX(i) : i);
  return Array.from({ length: n / 3 }, (_, k) => [at(k * 3), at(k * 3 + 1), at(k * 3 + 2)]);
}
const area = (geo: THREE.BufferGeometry): number => tris(geo).reduce((sum, [a, b, c]) => sum + V().crossVectors(b.sub(a), c.sub(a)).length() / 2, 0);
const drawn = (o: THREE.Object3D): number => {
  let n = 0;
  o.traverseVisible((c) => void (n += (c as THREE.Mesh).isMesh ? 1 : 0));
  return n;
};
/** The box round what's drawn of an object, in the world. */
const box = (o: THREE.Object3D): THREE.Box3 => {
  o.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(o);
};

describe("the Shark Carrier's jaws", () => {
  it("a big shape is cut a little at a time, so the page around the game never waits long for it", () => {
    const big = new THREE.SphereGeometry(2, 200, 100);
    const triangles = big.index!.count / 3;
    const steps = cutSteps(big, (_x, y) => y);
    let n = 0;
    while (!steps.next().done) n++;
    expect(triangles).toBeGreaterThan(30_000);
    expect(triangles / n).toBeLessThan(3000);
  });

  it("a shape cut in two loses nothing, and each half keeps to its side", () => {
    const ball = new THREE.SphereGeometry(1, 14, 10);
    ball.deleteAttribute("uv");
    const paint = new Uint8Array(ball.attributes.position.count * 3).map((_, i) => (i * 37) % 256);
    ball.setAttribute("color", new THREE.BufferAttribute(paint, 3, true));
    const side = (_x: number, y: number, z: number) => y - 0.3 * z - 0.1;
    const [over, under] = cutShape(ball, side);
    expect(area(over) + area(under)).toBeCloseTo(area(ball), 3);
    expect(Math.min(area(over), area(under))).toBeGreaterThan(2);
    for (const [half, sign] of [[over, 1], [under, -1]] as const) {
      for (const t of tris(half)) for (const p of t) expect(side(p.x, p.y, p.z) * sign).toBeGreaterThan(-1e-5);
      // Everything a corner carries comes along, as it was kept.
      expect(Object.keys(half.attributes).sort()).toEqual(["color", "normal", "position"]);
      expect([half.attributes.color.array.constructor, half.attributes.color.normalized]).toEqual([Uint8Array, true]);
      const n = half.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < n.count; i++) expect(V().fromBufferAttribute(n, i).length()).toBeCloseTo(1, 1);
    }
    // All on one side, it's all in that half.
    const [all, none] = cutShape(ball, () => 1);
    expect([area(all), area(none)]).toEqual([area(ball), 0].map((v) => expect.closeTo(v, 4)));
  });

  it("they part along the grin: between its lips all the way round the bow", () => {
    const pos = mouthGeo().attributes.position as THREE.BufferAttribute;
    const lips = new Map<string, [number, number, number]>();
    for (let i = 0; i < pos.count; i++) {
      const key = `${Math.round(pos.getZ(i) * 50)}`;
      const at = lips.get(key) ?? [pos.getZ(i), Infinity, -Infinity];
      lips.set(key, [at[0], Math.min(at[1], pos.getY(i)), Math.max(at[2], pos.getY(i))]);
    }
    let seen = 0;
    for (const [z, lo, hi] of lips.values()) {
      if (z < JAW.hinge[2] + 0.05) continue;
      seen++;
      expect(seamAt(z), `at ${z}`).toBeGreaterThan(lo);
      expect(seamAt(z), `at ${z}`).toBeLessThan(hi);
    }
    expect(seen).toBeGreaterThan(8);
    expect(seamAt(JAW.hinge[2])).toBeCloseTo(JAW.hinge[1], 5);
  });

  it("shut, the ship is drawn just as it was: the same hull, and no more draws", () => {
    const ship = buildAnimal("sharkship", BLUE);
    const jaws = ship.jaws!;
    const whole = jaws.hull.geometry;
    expect([jaws.up.visible, jaws.low.visible]).toEqual([false, false]);
    expect(drawn(ship.root)).toBe(9);
    openJaws(jaws, 1);
    expect(drawn(ship.root)).toBe(11);
    expect(jaws.hull.geometry).not.toBe(whole);
    openJaws(jaws, 0);
    expect(jaws.hull.geometry).toBe(whole);
    expect([jaws.up.visible, jaws.low.visible, drawn(ship.root)]).toEqual([false, false, 9]);
    // The next ship of the team opens its own, and a toy of one has none to open.
    const other = buildAnimal("sharkship", BLUE);
    openJaws(other.jaws!, 1);
    expect([jaws.hull.geometry === whole, jaws.up.visible]).toEqual([true, false]);
    expect(buildAnimal("shark", BLUE).jaws).toBeUndefined();
  });

  it("open, they gape wide enough for a rider, from a bow that was all there when they were shut", () => {
    const ship = buildAnimal("sharkship", BLUE);
    const jaws = ship.jaws!;
    const bow = new THREE.Box3().setFromBufferAttribute(jaws.hull.geometry.attributes.position as THREE.BufferAttribute).max.z;
    openJaws(jaws, 0.001);
    const [up0, low0] = [box(jaws.up), box(jaws.low)];
    // Barely open they make up the bow as it was.
    expect(Math.max(up0.max.z, low0.max.z)).toBeCloseTo(bow, 1);
    openJaws(jaws, 1);
    const [up, low] = [box(jaws.up), box(jaws.low)];
    expect(up.max.y - up0.max.y).toBeGreaterThan(1);
    expect(low0.min.y - low.min.y).toBeGreaterThan(0.3);
    // The hull behind them is cut off clean where they hang.
    const rest = new THREE.Box3().setFromBufferAttribute(jaws.hull.geometry.attributes.position as THREE.BufferAttribute);
    expect(rest.max.z).toBeLessThan(JAW.hinge[2] + 0.9);
    expect(rest.min.z).toBeLessThan(-4.5);
  });
});
