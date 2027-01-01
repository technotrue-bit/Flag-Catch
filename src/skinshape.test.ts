import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Section, Skin, bent, cord, curve, edge, groove, marks, outline, pad, panel, seam, span, well } from "./skinshape";

const POD: Section[] = [
  [1, 0, 0.8, 0.8, 0.8, 2, 2],
  [0.9, 0.3, 1.05, 0.8, 0.55, 2.1, 2.1],
  [0.5, 0.6, 1.2, 0.8, 0.4, 2.4, 2.6],
  [-0.3, 0.6, 1.2, 0.8, 0.4, 2.4, 2.6],
  [-1, 0.2, 1.1, 0.9, 0.7, 2, 2],
];
const skin = new Skin(POD);
const corners = (g: THREE.BufferGeometry, name = "position") => {
  const a = g.attributes[name] as THREE.BufferAttribute;
  return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i));
};
/** How far off the skin a point beside it is: + outside. */
const clear = (p: THREE.Vector3) => {
  const on = Math.abs(p.x) > 0.02 ? skin.side(Math.sign(p.x), p.z, p.y) : skin.over(p.x, p.z);
  return p.clone().sub(on.p).dot(on.n);
};

describe("a skin", () => {
  it("runs through its cross-sections, and rounds over to a point where one has no width", () => {
    POD.forEach(([z, half, top, line, low], u) => {
      expect(skin.point(u, 0).toArray().map((v) => +v.toFixed(6))).toEqual([0, top, z]);
      expect(skin.point(u, Math.PI / 2).x).toBeCloseTo(half, 6);
      expect(skin.point(u, Math.PI / 2).y).toBeCloseTo(line, 6);
      expect(skin.point(u, Math.PI).y).toBeCloseTo(low, 6);
    });
    // Its very tip looks straight ahead: the nose is round, not a cone.
    for (const a of span(0, 6, 6)) expect(skin.spot(0, a).n.z, `${a}`).toBeGreaterThan(0.93);
  });

  it("faces out all over, evenly from one spot to the next", () => {
    for (const u of span(0.2, skin.last - 0.05, 24)) {
      let last: THREE.Vector3 | null = null;
      for (const a of span(0, Math.PI * 2, 48)) {
        const { p, n } = skin.spot(u, a);
        expect(n.length()).toBeCloseTo(1, 6);
        const line = skin.section(u)[3];
        expect(n.x * p.x + n.y * (p.y - line), `${u} ${a}`).toBeGreaterThan(-0.02);
        if (last) expect(n.angleTo(last), `${u} ${a}`).toBeLessThan(0.45);
        last = n;
      }
    }
  });

  it("finds the same place from its side, from above and from the front", () => {
    for (const side of [1, -1]) {
      const p = skin.side(side, 0.1, 0.95).p;
      expect(p.z).toBeCloseTo(0.1, 3);
      expect(p.y).toBeCloseTo(0.95, 3);
      expect(Math.sign(p.x)).toBe(side);
      const above = skin.over(side * 0.3, -0.2).p;
      expect(above.x).toBeCloseTo(side * 0.3, 3);
      expect(above.z).toBeCloseTo(-0.2, 3);
      expect(above.y).toBeGreaterThan(0.8);
      const nose = skin.front(side * 0.15, 0.9);
      expect(nose.p.x).toBeCloseTo(side * 0.15, 3);
      expect(nose.p.y).toBeCloseTo(0.9, 3);
      expect(nose.n.z).toBeGreaterThan(0.5);
    }
  });
});

describe("what's laid on a skin", () => {
  it("panels cut from it meet exactly, and face the same way where they meet", () => {
    const cut = (u: number) => 1.4 + 0.1 * u;
    const rows = span(0, skin.last, 12);
    const [upper, lower] = [panel(skin, rows, () => 0, cut, 6), panel(skin, rows, cut, () => Math.PI, 6)];
    const [a, b] = [corners(upper), corners(lower)];
    const [an, bn] = [corners(upper, "normal"), corners(lower, "normal")];
    rows.forEach((_, i) => {
      expect(a[i * 7 + 6].distanceTo(b[i * 7])).toBeLessThan(1e-6);
      expect(an[i * 7 + 6].distanceTo(bn[i * 7])).toBeLessThan(1e-6);
    });
  });

  it("letters, crosses and windows lie clear of it all over, not only at their corners", () => {
    const on = (x: number, y: number) => skin.side(1, -x, 0.9 + y, 0.01);
    const shapes = {
      marks: marks([[[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]], on, 4, 5),
      pad: pad((s, t) => on(s * 0.2, t * 0.2), 2, 24, 3),
      groove: groove(edge((s, t) => on(s * 0.3, t * 0.25), 5, 40), 0.02, true),
    };
    for (const [name, g] of Object.entries(shapes)) {
      const at = corners(g);
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const mid = [0, 1, 2].reduce((sum, k) => sum.add(at[index.getX(i + k)]), new THREE.Vector3()).divideScalar(3);
        expect(clear(mid), `${name} ${i / 3}`).toBeGreaterThan(0.001);
        expect(clear(mid), `${name} ${i / 3}`).toBeLessThan(0.02);
      }
    }
  });

  it("a well goes straight in from its edge, faces its own middle and gets darker on the way down", () => {
    const rim = edge((s, t) => skin.over(s * 0.3, t * 0.3), 2.4, 24);
    const g = well(rim, [0, -0.25, 0], 0.9, [0.5, 0.1]);
    const [p, n] = [corners(g), corners(g, "normal")];
    const open = g.attributes.open as THREE.BufferAttribute;
    rim.forEach((at, i) => {
      // Its edge, the foot of its wall, and the floor there.
      const [top, foot, floor] = [i * 3, i * 3 + 1, i * 3 + 2];
      expect(p[top].distanceTo(at.p)).toBeLessThan(1e-6);
      expect(n[top].x * p[top].x + n[top].z * p[top].z).toBeLessThan(0);
      expect(p[foot].y).toBeCloseTo(at.p.y - 0.25, 2);
      expect(p[floor].distanceTo(p[foot])).toBeLessThan(1e-6);
      expect(n[floor].y).toBeCloseTo(1, 6);
      expect([open.getX(top), open.getX(foot)].map((v) => +v.toFixed(3))).toEqual([0.5, 0.1]);
    });
    expect(n[n.length - 1].y).toBeCloseTo(1, 6);
  });

  it("a cord is round, as thick as asked all along a bend, and shut at its ends", () => {
    const path = curve([[0, 0, -1], [0, 0, 0], [0, 0.1, 0.5], [0, 0.5, 0.8]], 20);
    const g = cord(path, 0.05, 8);
    const at = corners(g);
    for (let i = 0; i <= 20; i++) for (let k = 0; k < 8; k++) expect(at[i * 8 + k].distanceTo(path[i].p)).toBeCloseTo(0.05, 6);
    // Shut: no edge has only one triangle on it.
    const edges = new Map<string, number>();
    const index = g.index!;
    for (let i = 0; i < index.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const key = [index.getX(i + k), index.getX(i + ((k + 1) % 3))].sort((a, b) => a - b).join();
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every((c) => c === 2)).toBe(true);
  });

  it("a seam is a narrow black gap between two rolled edges, each as bright as its panel right up to it", () => {
    const path = span(-0.5, 0.5, 4).map((z) => ({ p: new THREE.Vector3(0, 1, z), n: new THREE.Vector3(0, 1, 0) }));
    const g = seam(path, 0.03);
    const [p, n] = [corners(g), corners(g, "normal")];
    const open = g.attributes.open as THREE.BufferAttribute;
    for (let i = 0; i < p.length; i += 6) {
      expect([0, 1, 2, 3, 4, 5].map((k) => +open.getX(i + k).toFixed(2))).toEqual([1, 1, 0.06, 0.06, 1, 1]);
      expect(p[i].distanceTo(p[i + 5])).toBeCloseTo(0.03);
      expect(p[i + 2].distanceTo(p[i + 3])).toBeLessThan(0.012);
      // The edges meet the gap where it is, and lean toward each other; their flats lie with the panels.
      const across = p[i + 5].clone().sub(p[i]).normalize();
      for (const [flat, tip, way] of [[0, 1, 1], [5, 4, -1]]) {
        expect(n[i + flat].y).toBeCloseTo(1);
        expect(n[i + tip].dot(across) * way).toBeGreaterThan(0.5);
      }
      expect(p[i + 1].distanceTo(p[i + 2]) + p[i + 3].distanceTo(p[i + 4])).toBeLessThan(1e-6);
    }
  });

  it("a path round a hull looks out of it, on either side", () => {
    for (const s of [1, -1]) {
      const path = outline([[s * 0.5, 0.4, 0], [s * 0.6, 0.6, 0], [s * 0.4, 0.9, 0]], [0, 0, s]);
      for (const { p, n } of path) expect(n.x * p.x).toBeGreaterThan(0);
    }
  });

  it("a bent tube turns each corner inside the bend, and starts and ends where it's told", () => {
    const path = bent([[0, 0, 0], [0, 1, 0], [0, 1, 1]], [1, 0, 0], 0.1);
    expect(path[0].p.toArray()).toEqual([0, 0, 0]);
    expect(path[path.length - 1].p.toArray()).toEqual([0, 1, 1]);
    const corner = new THREE.Vector3(0, 1, 0);
    const near = Math.min(...path.map((s) => s.p.distanceTo(corner)));
    expect(near).toBeGreaterThan(0.03);
    expect(near).toBeLessThan(0.1);
  });
});
