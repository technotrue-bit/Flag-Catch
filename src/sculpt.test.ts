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

  it("a lock narrows from its root to its tip, takes on the tip's color, and says which way it runs", () => {
    const lock: SculptPart = {
      matrix: new THREE.Matrix4(),
      radii: new THREE.Vector3(0.25, 0.6, 0.25),
      capsule: true,
      tip: { radius: 0.1, color: new THREE.Color("#0000ff") },
      color: new THREE.Color("#ff0000"),
      soft: 1,
      fur: 1,
    };
    const field = sculptField([lock]);
    // On its surface at the very ends, inside in the middle, and narrower toward the tip.
    expect(field(new THREE.Vector3(0, -0.55, 0))).toBeCloseTo(0, 5);
    expect(field(new THREE.Vector3(0, 0.4, 0))).toBeCloseTo(0, 5);
    expect(field(new THREE.Vector3(0.2, -0.25, 0))).toBeLessThan(0);
    expect(field(new THREE.Vector3(0.2, 0.25, 0))).toBeGreaterThan(0);
    const out = sculpt([lock]);
    const n = out.position.length / 3;
    const mean = (test: (y: number) => boolean, k: number) => {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < n; i++) {
        if (!test(out.position[i * 3 + 1])) continue;
        sum += out.color[i * 3 + k];
        count++;
      }
      expect(count).toBeGreaterThan(5);
      return sum / count;
    };
    // Red at the root, blue at the tip.
    expect(mean((y) => y < -0.3, 0)).toBeGreaterThan(0.8);
    expect(mean((y) => y > 0.28, 2)).toBeGreaterThan(0.8);
    for (let i = 0; i < n; i++) expect(out.flow[i * 3 + 1]).toBeCloseTo(1, 4);
    // A ball runs no way in particular.
    expect(Math.max(...sculpt([ball(0, 0, 0, 0.3)]).flow)).toBe(0);
  });

  it("a lock's tip comes out round wherever it falls on the grid, and the skin stays closed", () => {
    for (let n = 0; n < 8; n++) {
      // An ear on a head, its tip barely a cell wide.
      const from = new THREE.Vector3(0.2, 0.24 + n * 0.0075, -0.02);
      const to = new THREE.Vector3(0.3, 0.54 + n * 0.0075, -0.05);
      const run = to.clone().sub(from);
      const ear: SculptPart = {
        matrix: new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.clone().normalize()), new THREE.Vector3(1, 1, 1)),
        radii: new THREE.Vector3(0.14, run.length(), 0.14),
        capsule: true,
        tip: { radius: 0.066, color: new THREE.Color("#55576b") },
        color: new THREE.Color("#7b7d92"),
        soft: 1,
        fur: 1,
      };
      const out = sculpt([ball(0, 0, 0, 0.38), ear]);
      // It reaches all the way out to its rounded end: a flat-topped stump falls up to 2 cm short.
      const along = run.normalize();
      const p = new THREE.Vector3();
      let reach = 0;
      for (let i = 0; i < out.position.length / 3; i++) reach = Math.max(reach, p.fromArray(out.position, i * 3).sub(to).dot(along));
      expect(reach).toBeGreaterThan(0.063);
      expect(reach).toBeLessThan(0.068);
      // Every edge is shared by just two triangles: no cracks where the finer mesh meets the rest, nor in the coarse one.
      for (const index of [out.index, out.coarse.index]) {
        const sides = new Map<string, number>();
        for (let t = 0; t < index.length; t += 3) {
          for (let k = 0; k < 3; k++) {
            const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]];
            const key = a < b ? `${a}|${b}` : `${b}|${a}`;
            sides.set(key, (sides.get(key) ?? 0) + 1);
          }
        }
        expect([...sides.values()].every((count) => count === 2)).toBe(true);
      }
      expect(out.coarse.index.length).toBeLessThan(out.index.length);
      expect(out.coarse.index.every((i) => i < out.coarse.corners)).toBe(true);
    }
  });
});
