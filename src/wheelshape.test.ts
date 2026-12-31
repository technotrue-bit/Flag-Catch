import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { caliperGeo, wheelShapes } from "./wheelshape";

const R = 0.44;
const W = 0.38;
const corners = (g: THREE.BufferGeometry) => Array.from({ length: g.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i));
const tris = (g: THREE.BufferGeometry | null) => (g ? g.index!.count / 3 : 0);
const kinds = [wheelShapes(R, W), wheelShapes(0.3, 0.22), wheelShapes(R, 0.3, true, true)];

describe("a wheel's shapes", () => {
  it("are sound: every corner a real place, a way it faces, and how open it is", () => {
    for (const s of kinds) {
      for (const g of [s.tire, s.outline, s.rim, s.steel, s.back, ...(s.letters ? [s.letters] : [])]) {
        const { position, normal, open } = g.attributes;
        for (let i = 0; i < position.count; i++) {
          expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);
          expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4);
          expect(open.getX(i)).toBeGreaterThanOrEqual(0);
          expect(open.getX(i)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("the tire is the size asked for: its tread rolls on the ground and doesn't dig in", () => {
    const out = corners(wheelShapes(R, W).tire).map((p) => Math.hypot(p.y, p.z));
    expect(Math.max(...out)).toBeCloseTo(R, 5);
    const across = corners(wheelShapes(R, W).tire).map((p) => Math.abs(p.x));
    expect(Math.max(...across)).toBeLessThan((W / 2) * 1.06);
  });

  it("tread blocks are all alike and evenly spaced, one row half a block behind the other", () => {
    const h = W / 2;
    // The inner end of each block's top: two corners a block.
    const row = (s: number) => corners(wheelShapes(R, W).tire)
      .filter((p) => Math.abs(p.x - s * 0.06 * h) < 1e-4 && Math.hypot(p.y, p.z) > R * 0.999)
      .map((p) => Math.round(((Math.atan2(p.z, p.y) + Math.PI * 2) % (Math.PI * 2)) * 1e4) / 1e4)
      .filter((a, i, all) => all.indexOf(a) === i)
      .sort((a, b) => a - b);
    const [left, right] = [row(-1), row(1)];
    expect(left).toHaveLength(26);
    expect(right).toHaveLength(26);
    const pitch = (Math.PI * 2) / 13;
    for (const edges of [left, right]) for (let i = 0; i + 2 < edges.length; i++) expect(edges[i + 2] - edges[i]).toBeCloseTo(pitch, 3);
    // There's a groove between each block and the next, and it's narrower than the block.
    const gaps = left.slice(1).map((a, i) => a - left[i]);
    expect(Math.min(...gaps)).toBeCloseTo(pitch * 0.2, 2);
    // Turn one row by half a block and it lies on the other.
    for (const a of left) {
      const on = (a + pitch / 2) % (Math.PI * 2);
      expect(Math.min(...right.map((b) => Math.abs(Math.atan2(Math.sin(b - on), Math.cos(b - on)))))).toBeLessThan(1e-3);
    }
  });

  it("the floor of its grooves is dark, the tops of its blocks in the open", () => {
    const g = wheelShapes(R, W).tire;
    corners(g).forEach((p, i) => {
      const out = Math.hypot(p.y, p.z) / R;
      if (out > 0.999 && Math.abs(p.x) > 0.02 && Math.abs(g.attributes.normal.getX(i)) < 0.3 && g.attributes.open.getX(i) > 0.8) return;
      if (Math.abs(p.x) < 1e-6) expect(g.attributes.open.getX(i)).toBeLessThan(0.2);
    });
  });

  it("the name reads from outside, left to right: over the top, toward the back", () => {
    const g = wheelShapes(R, W).letters!;
    const top = corners(g).filter((p) => p.y > 0);
    // The F's tall stem comes first: four corners as far forward as any letter goes, the full height of the band.
    const front = Math.max(...top.map((p) => Math.atan2(p.z, p.y)));
    const stem = top.filter((p) => Math.abs(Math.atan2(p.z, p.y) - front) < 1e-3).map((p) => Math.hypot(p.y, p.z) / R);
    expect(Math.max(...stem) - Math.min(...stem)).toBeCloseTo(0.092, 3);
    // Nothing of the F reaches along its foot, as an L's would.
    const foot = top.filter((p) => Math.hypot(p.y, p.z) / R < 0.705 && front - Math.atan2(p.z, p.y) < 0.125);
    expect(Math.min(...foot.map((p) => Math.atan2(p.z, p.y)))).toBeGreaterThan(front - 0.05);
    // It stands out of the sidewall, on the outer face only.
    for (const p of top) expect(p.x).toBeGreaterThan((W / 2) * 1.03);
  });

  it("costs less than the wheel it replaced, up close", () => {
    const all = (s: (typeof kinds)[number], faces: number) => tris(s.tire) + tris(s.outline) + faces * (tris(s.letters) + tris(s.rim) + tris(s.steel) + tris(s.back));
    expect(all(kinds[0], 1)).toBeLessThan(1788);
    expect(all(kinds[1], 1)).toBeLessThan(1372);
    expect(all(kinds[2], 2)).toBeLessThan(2156);
  });

  it("the caliper grips the disc from inside the rim, mirrored on the other side", () => {
    const [right, left] = [1, -1].map((s) => new THREE.Box3().setFromPoints(corners(caliperGeo(R, W, s))));
    expect(right.max.x).toBeCloseTo(-left.min.x);
    for (const p of corners(caliperGeo(R, W, 1))) {
      expect(Math.hypot(p.y, p.z)).toBeLessThan(R * 0.52);
      expect(p.x).toBeLessThan((W / 2) * 0.34);
    }
  });
});
