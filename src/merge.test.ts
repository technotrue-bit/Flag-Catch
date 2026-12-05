import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { bulbMaterial, fuseParts, mergeStatic } from "./merge";
import { bakedToon, toon } from "./models";

const ID = new THREE.Matrix4();

describe("fusing tree parts", () => {
  it("fuses palette parts with the same look, colored per vertex, and leaves the rest alone", () => {
    const ball = new THREE.SphereGeometry(1, 6, 4);
    const parts = [
      { geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 6), mat: toon("#5c3d28"), offset: new THREE.Matrix4().makeTranslation(0, 1, 0) },
      { geo: ball, mat: toon("#3a8f4a"), offset: ID },
      { geo: ball, mat: toon("#6cc36b"), offset: ID },
    ];
    const out = fuseParts(parts, (i) => (i > 0 ? "sway" : "still"));
    const fused = out.find((o) => o.geo)!;
    expect(fused.members).toEqual([1, 2]);
    expect(out.find((o) => o.members[0] === 0)!.geo).toBeNull();
    const col = fused.geo!.attributes.color;
    const n = ball.attributes.position.count;
    expect(fused.geo!.attributes.position.count).toBe(2 * n);
    expect([col.getX(0), col.getY(0), col.getZ(0)]).toEqual([...toon("#3a8f4a").color.toArray()].map(Math.fround));
    expect([col.getX(n), col.getY(n), col.getZ(n)]).toEqual([...toon("#6cc36b").color.toArray()].map(Math.fround));
  });

  it("fuses bulbs of several colors, each vertex naming its bulb", () => {
    const bulb = new THREE.SphereGeometry(0.2, 6, 5);
    const lights = ["#ff4858", "#e9bf5d", "#43acd1"].map((color) => new THREE.MeshBasicMaterial({ color }));
    const out = fuseParts(lights.map((mat) => ({ geo: bulb, mat, offset: ID })), () => "bulb-sway");
    expect(out).toHaveLength(1);
    expect(out[0].bulbs).toBe(true);
    const b = out[0].geo!.attributes.bulb;
    const n = bulb.attributes.position.count;
    expect([b.getX(0), b.getX(n), b.getX(2 * n)]).toEqual([0, 1, 2]);
  });
});

describe("merging still pieces with bulbs", () => {
  it("draws the bulbs of every color as one mesh, the toon pieces as another", () => {
    const lights = ["#ff4858", "#e9bf5d"].map((color) => new THREE.MeshBasicMaterial({ color }));
    const root = new THREE.Group();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(geo, lights[i % 2]);
      m.position.set(i, 0, 0);
      root.add(m);
      const t = new THREE.Mesh(geo, toon(i % 2 ? "#ffd166" : "#2e3440"));
      t.position.set(i, 2, 0);
      root.add(t);
    }
    expect(mergeStatic(root, undefined, lights)).toBe(6);
    expect(root.children).toHaveLength(2);
    const mats = root.children.map((c) => (c as THREE.Mesh).material);
    expect(mats).toContain(bulbMaterial(lights));
    expect(mats).toContain(bakedToon());
    const lit = root.children.find((c) => (c as THREE.Mesh).material === bulbMaterial(lights)) as THREE.Mesh;
    const b = lit.geometry.attributes.bulb;
    const per = geo.attributes.position.count;
    expect([0, 1, 2, 3].map((i) => b.getX(i * per))).toEqual([0, 1, 0, 1]);
  });
});
