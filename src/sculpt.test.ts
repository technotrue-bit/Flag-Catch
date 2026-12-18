import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { sculpt, sculptField, SCULPT_CELL, smoothMin, type SculptPart } from "./sculpt";

const ball = (x: number, y: number, z: number, r: number, color = "#ffffff"): SculptPart => ({
  matrix: new THREE.Matrix4().makeTranslation(x, y, z),
  radii: new THREE.Vector3(r, r, r),
  capsule: false,
  color: new THREE.Color(color),
  soft: 1,
  fur: 1,
});

describe("sculpt", () => {
  it("the smooth minimum never exceeds the plain one, and matches it once the two are a fillet apart", () => {
    expect(smoothMin(0.3, 0.1, 0.09)).toBe(0.1);
    expect(smoothMin(0.1, 0.12, 0.09)).toBeLessThan(0.1);
    expect(smoothMin(0, 0, 0.1)).toBeCloseTo(-0.025, 6);
  });

  it("a ball comes out as a closed ball: every vertex on its surface, every normal and face pointing out", () => {
    const out = sculpt([ball(0, 1, 0, 0.5)]);
    const n = out.position.length / 3;
    expect(n).toBeGreaterThan(100);
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromArray(out.position, i * 3).sub(new THREE.Vector3(0, 1, 0));
      expect(Math.abs(p.length() - 0.5)).toBeLessThan(SCULPT_CELL * 0.25);
      expect(q.fromArray(out.normal, i * 3).dot(p)).toBeGreaterThan(0);
    }
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < out.index.length; t += 3) {
      a.fromArray(out.position, out.index[t] * 3);
      b.fromArray(out.position, out.index[t + 1] * 3);
      c.fromArray(out.position, out.index[t + 2] * 3);
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      expect(face.dot(a.sub(new THREE.Vector3(0, 1, 0)))).toBeGreaterThan(0);
    }
  });

  it("two balls that meet are joined by a fillet: the crease between them fills in", () => {
    const parts = [ball(-0.3, 0, 0, 0.35), ball(0.3, 0, 0, 0.35)];
    const field = sculptField(parts);
    // Where the two plain balls cross, the joined shape reaches further out.
    const crease = new THREE.Vector3(0, Math.sqrt(0.35 * 0.35 - 0.3 * 0.3), 0);
    expect(field(crease)).toBeLessThan(-0.005);
  });

  it("each vertex takes the color of the ball it's on, and the crease between two shades itself", () => {
    const out = sculpt([ball(-0.35, 0, 0, 0.35, "#ff0000"), ball(0.35, 0, 0, 0.35, "#0000ff")]);
    let left = 0;
    let lowest = 1;
    for (let i = 0; i < out.position.length / 3; i++) {
      if (out.position[i * 3] < -0.5) left += out.color[i * 3] > 0.9 && out.color[i * 3 + 2] < 0.1 ? 1 : 0;
      lowest = Math.min(lowest, out.occ[i]);
    }
    expect(left).toBeGreaterThan(0);
    expect(lowest).toBeLessThan(0.8);
  });
});
