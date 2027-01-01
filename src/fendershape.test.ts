import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { fenderShapes } from "./fendershape";

const corners = (g: THREE.BufferGeometry, name = "position") => {
  const a = g.attributes[name] as THREE.BufferAttribute;
  return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i));
};
/** Straight out from the axle, which runs along x through the origin. */
const out = (p: THREE.Vector3) => new THREE.Vector3(0, p.y, p.z).normalize();
const R = 0.52;
const left = fenderShapes(R, 0.72, 1, 0.45, 2.75);
const right = fenderShapes(R, 0.72, -1, 0.45, 2.75);

describe("a fender", () => {
  it("has its paint facing out and its liner facing the wheel, on both sides of the kart", () => {
    for (const f of [left, right]) {
      const [p, n] = [corners(f.shell), corners(f.shell, "normal")];
      p.forEach((at, i) => expect(n[i].dot(out(at)), `shell ${i}`).toBeGreaterThan(0.25));
      const [lp, ln] = [corners(f.liner), corners(f.liner, "normal")];
      lp.forEach((at, i) => expect(ln[i].dot(out(at)), `liner ${i}`).toBeLessThan(-0.25));
    }
  });

  it("the left one mirrors the right one", () => {
    const [a, b] = [left, right].map((f) => corners(f.shell));
    a.forEach((p, i) => expect(p.distanceTo(b[i].clone().setX(-b[i].x))).toBeLessThan(1e-5));
  });

  it("breaks in one hard crease along its crown, which fades toward the tail but never goes", () => {
    const [p, n] = [corners(left.shell), corners(left.shell, "normal")];
    // Where its two halves meet, how far apart they face, from front to back.
    const turns: number[] = [];
    p.forEach((at, i) => {
      const j = p.findIndex((q, k) => k > i && at.distanceTo(q) < 1e-5);
      if (j > 0) turns.push(THREE.MathUtils.radToDeg(n[i].angleTo(n[j])));
    });
    // Once for each row along it.
    expect(turns).toHaveLength(12);
    expect(Math.min(...turns)).toBeGreaterThan(12);
    expect(Math.min(...turns.slice(0, 8))).toBeGreaterThan(25);
  });

  it("clears the tire under it all round, edge and liner too", () => {
    for (const g of [left.shell, left.liner, left.lip, left.bolts, left.vents]) for (const p of corners(g)) expect(Math.hypot(p.y, p.z)).toBeGreaterThan(R * 0.88);
  });

  it("its metal edge runs all round the open sides, and its bolts sit on the paint", () => {
    const shell = corners(left.shell);
    const lip = corners(left.lip);
    const far = Math.max(...shell.map((p) => p.x));
    expect(Math.max(...lip.map((p) => p.x))).toBeGreaterThan(far);
    // At the front, at the back and along the side.
    const ends = [Math.max(...shell.map((p) => p.z)), Math.min(...shell.map((p) => p.z))];
    for (const z of ends) expect(Math.min(...lip.map((p) => Math.abs(p.z - z)))).toBeLessThan(0.03);
    for (const p of corners(left.bolts)) expect(Math.min(...shell.map((q) => q.distanceTo(p)))).toBeLessThan(0.16);
  });

  it("is darkest where it runs into the body, and made only once", () => {
    const open = left.shell.attributes.open as THREE.BufferAttribute;
    corners(left.shell).forEach((p, i) => expect(open.getX(i)).toBeCloseTo(Math.abs(p.x) < 1e-6 ? 0.25 : 1));
    expect(fenderShapes(R, 0.72, 1, 0.45, 2.75)).toBe(left);
  });
});
