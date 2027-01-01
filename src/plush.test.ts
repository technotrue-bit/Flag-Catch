import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { type Blob, blobOf, contactShade, inkShare, INK_FAR, INK_NEAR, SHADE_FLOOR, SHADE_REACH, SHADE_STRENGTH, SKY_RAYS, TOP_RAYS, TOP_REACH, TOP_STRENGTH } from "./plush";

/** A unit ball's blob at (x, y, z), radius r. */
const ballAt = (x: number, y: number, z: number, r: number) =>
  blobOf(new THREE.SphereGeometry(1, 8, 6), new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeScale(r, r, r)));

/** One vertex at `p` facing `n`. */
const point = (p: [number, number, number], n: [number, number, number]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n), 3));
  return g;
};

/**
 * The contact shade worked out the plain way, a ray at a time, as the game did until 1.2. contactShade takes shortcuts
 * (it is most of the work of building a rider); they must never change what it finds.
 */
function plainShade(geo: THREE.BufferGeometry, toBody: THREE.Matrix4, blobs: readonly Blob[], own: readonly Blob[] = []): number[] {
  const nm = new THREE.Matrix3().getNormalMatrix(toBody);
  const v = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, i);
  const blocked = (p: THREE.Vector3, n: THREE.Vector3, d: THREE.Vector3, reach: number) => {
    let most = 0;
    for (const b of [...blobs, ...own]) {
      const mine = own.includes(b);
      if (b.center.distanceTo(p) >= b.radius + SHADE_REACH) continue;
      const o = p.clone().addScaledVector(n, 0.01).applyMatrix4(b.inv);
      const dd = d.clone().applyMatrix3(b.lin);
      const c = o.lengthSq() - 1;
      const bq = o.dot(dd);
      const disc = bq * bq - dd.lengthSq() * c;
      let w = 0;
      if (c <= 0) w = mine ? 0 : 1;
      else if (bq < 0 && disc >= 0) {
        const f = (-bq - Math.sqrt(disc)) / dd.lengthSq() / reach;
        if (f < 1) w = (1 - f * f) * (mine ? 0.5 : 1);
      }
      most = Math.max(most, w);
    }
    return most;
  };
  return Array.from({ length: geo.attributes.position.count }, (_, i) => {
    const p = v(geo.attributes.position, i).applyMatrix4(toBody);
    const n = v(geo.attributes.normal, i).applyMatrix3(nm).normalize();
    const t = new THREE.Vector3(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
    const b = new THREE.Vector3().crossVectors(n, t);
    let hidden = 0;
    for (const [x, y, z] of SKY_RAYS) hidden += blocked(p, n, new THREE.Vector3().addScaledVector(t, x).addScaledVector(b, y).addScaledVector(n, z), SHADE_REACH);
    let over = 0;
    let all = 0;
    for (const r of TOP_RAYS) {
      const d = new THREE.Vector3(...r);
      const cos = n.dot(d);
      if (cos <= 0) continue;
      over += cos * blocked(p, n, d, TOP_REACH);
      all += cos;
    }
    return Math.max(SHADE_FLOOR, (1 - (SHADE_STRENGTH * hidden) / SKY_RAYS.length) * (all > 0 ? 1 - (TOP_STRENGTH * over) / all : 1));
  });
}

describe("plush", () => {
  it("the quick contact shade finds just what the plain one does, on crowded, stretched and turned parts", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const placed = (spread: number) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3((rnd() - 0.5) * spread, (rnd() - 0.5) * spread, (rnd() - 0.5) * spread),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)),
        new THREE.Vector3(0.05 + rnd() * 0.5, 0.05 + rnd() * 0.5, 0.05 + rnd() * 0.5),
      );
    const ball = new THREE.SphereGeometry(1, 8, 6);
    let shaded = 0;
    for (let k = 0; k < 12; k++) {
      const others = Array.from({ length: 9 }, () => blobOf(ball, placed(1.6)));
      const own = Array.from({ length: k % 4 }, () => blobOf(ball, placed(1.2)));
      const at = placed(1);
      const fast = contactShade(ball, at, others, own);
      const plain = plainShade(ball, at, others, own);
      fast.forEach((f, i) => expect(f).toBeCloseTo(plain[i], 5));
      shaded += plain.filter((s) => s > SHADE_FLOOR && s < 1).length;
    }
    // (And the parts really do crowd each other.)
    expect(shaded).toBeGreaterThan(200);
  });

  it("the sky's rays all point into the half sky round +z", () => {
    expect(SKY_RAYS).toHaveLength(14);
    for (const [x, y, z] of SKY_RAYS) {
      expect(z).toBeGreaterThan(0);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);
    }
  });

  it("a point in the open is all lit, one under a neighbor darker, a nearer neighbor darker still", () => {
    const id = new THREE.Matrix4();
    const open = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(3, 0, 0, 0.3)])[0];
    const far = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(0, 0.5, 0, 0.2)])[0];
    const near = contactShade(point([0, 0, 0], [0, 1, 0]), id, [ballAt(0, 0.25, 0, 0.2)])[0];
    expect(open).toBe(1);
    expect(far).toBeLessThan(1);
    expect(near).toBeLessThan(far);
  });

  it("a point facing away from a neighbor isn't shaded by it", () => {
    const shade = contactShade(point([0, 0, 0], [0, -1, 0]), new THREE.Matrix4(), [ballAt(0, 0.3, 0, 0.2)])[0];
    expect(shade).toBe(1);
  });

  it("a point buried in a neighbor stops at the floor", () => {
    const shade = contactShade(point([0, 0, 0], [0, 1, 0]), new THREE.Matrix4(), [ballAt(0, 0, 0, 0.5)])[0];
    expect(shade).toBeCloseTo(SHADE_FLOOR, 5);
  });

  it("works in the part's own space through toBody", () => {
    // The point is moved up under the ball by toBody.
    const shade = contactShade(point([0, 0, 0], [0, 1, 0]), new THREE.Matrix4().makeTranslation(0, 1, 0), [ballAt(0, 1.25, 0, 0.2)])[0];
    expect(shade).toBeLessThan(0.9);
  });

  it("a skin's own part shades it from outside, but not the skin over that part", () => {
    const id = new THREE.Matrix4();
    // An arm beside a body: a point on the body's side facing the arm is shaded by it.
    const arm = ballAt(0.4, 0, 0, 0.2);
    expect(contactShade(point([0, 0, 0], [1, 0, 0]), id, [], [arm])[0]).toBeLessThan(0.9);
    // On the arm itself (sunk a hair into it), the arm doesn't shade its own skin.
    expect(contactShade(point([0.4, 0.19, 0], [0, 1, 0]), id, [], [arm])[0]).toBe(1);
    // Another part the point is buried in still shades it all the way.
    expect(contactShade(point([0.4, 0.19, 0], [0, 1, 0]), id, [arm])[0]).toBeCloseTo(SHADE_FLOOR, 5);
  });

  it("a point right under another part is darker than one beside it", () => {
    const id = new THREE.Matrix4();
    const chest = () => point([0, 0, 0], [0, 0.3, 0.95]);
    const under = contactShade(chest(), id, [ballAt(0, 0.3, 0.05, 0.12)])[0];
    const beside = contactShade(chest(), id, [ballAt(0.3, 0, 0.05, 0.12)])[0];
    expect(under).toBeLessThan(beside);
    expect(under).toBeGreaterThanOrEqual(SHADE_FLOOR);
  });

  it("the outline is gone close up and whole far off", () => {
    expect(inkShare(INK_NEAR - 1)).toBe(0);
    expect(inkShare(INK_FAR + 1)).toBe(1);
    expect(inkShare((INK_NEAR + INK_FAR) / 2)).toBeCloseTo(0.5, 5);
  });
});
