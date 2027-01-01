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

  it("breaks in two bevelled edges: the crease along its crown, and the shoulder where its top turns down into its side", () => {
    const [p, n] = [corners(left.shell), corners(left.shell, "normal")];
    // The bevels are the last things in it: a corner to each side of the edge for each of 12 rows, both facing one way.
    // (The crease softens toward the tail, but never goes.)
    const strips = p.length - 48;
    for (const [from, least] of [[strips, 10], [strips + 24, 25]]) {
      for (let k = from; k < from + 24; k += 2) {
        expect(p[k].distanceTo(p[k + 1])).toBeLessThan(0.03);
        expect(n[k].distanceTo(n[k + 1])).toBeLessThan(1e-6);
        // The two faces it joins meet it where it is, each facing its own way, and it faces halfway between them.
        const [inner, outer] = [k, k + 1].map((c) => n[p.findIndex((q, i) => i < strips && q.distanceTo(p[c]) < 1e-5)]);
        expect(Math.abs(inner.angleTo(n[k]) - outer.angleTo(n[k]))).toBeLessThan(0.01);
        expect(THREE.MathUtils.radToDeg(inner.angleTo(outer)), `bevel ${k - from}`).toBeGreaterThan(least);
      }
    }
  });

  it("climbs from the body to its crown, falls away from there, and turns down hard at its side", () => {
    // Halfway along it, from the body out.
    const [p, n] = [corners(left.shell), corners(left.shell, "normal")];
    const row = p.map((at, i) => ({ x: at.x, a: Math.atan2(at.y, at.z), r: Math.hypot(at.y, at.z), n: n[i] })).filter((c) => Math.abs(c.a - 1.65) < 0.14).sort((a, b) => a.x - b.x);
    const top = row.reduce((a, b) => (b.r > a.r ? b : a));
    expect(top.x).toBeGreaterThan(0.25);
    expect(top.r - row[0].r).toBeGreaterThan(0.1);
    const [first, last] = [row[0], row[row.length - 1]];
    expect(first.n.x).toBeLessThan(-0.2);
    // The side faces out more than up.
    expect(last.n.x).toBeGreaterThan(0.7);
    expect(last.r).toBeLessThan(R);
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

  it("is darkest where it runs into the body, darker down by the wheel than on top, and made only once", () => {
    const open = left.shell.attributes.open as THREE.BufferAttribute;
    const all = corners(left.shell);
    all.forEach((p, i) => p.x < 1e-6 && expect(open.getX(i)).toBeCloseTo(0.25));
    const far = Math.max(...all.map((p) => p.x));
    all.forEach((p, i) => p.x > far - 1e-6 && expect(open.getX(i)).toBeCloseTo(0.65));
    const crown = Math.max(...all.map((p) => p.y));
    expect(open.getX(all.findIndex((p) => p.y === crown))).toBe(1);
    expect(fenderShapes(R, 0.72, 1, 0.45, 2.75)).toBe(left);
  });
});
