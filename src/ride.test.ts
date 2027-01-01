import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LAMP, PAINT, RIDE_GLOW, RIDE_LIGHTS, RUBBER, STEEL, type Slice, band, flank, glass, hull, loft, sliceAt } from "./ride";
import { PLUSH_LIGHTS } from "./plush";

/** The volume a closed shape holds: positive when its faces look out. */
const volume = (g: THREE.BufferGeometry) => {
  const p = g.attributes.position;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((c, k) => c.fromBufferAttribute(p, i + k));
    sum += v[0].dot(v[1].clone().cross(v[2])) / 6;
  }
  return sum;
};
const slices: Slice[] = [
  { z: 1, belly: 0.3, wide: 0.4, deck: 0.3, low: 0.4, line: 0.6, top: 0.8 },
  { z: -1, belly: 0.4, wide: 0.6, deck: 0.5, low: 0.4, line: 0.6, top: 0.9 },
];

describe("ride bodywork", () => {
  it("lofts face outward whichever way their rings run", () => {
    const square = (z: number) => [[1, 0, z], [1, 1, z], [0, 1, z], [0, 0, z]] as const;
    expect(volume(loft([square(0), square(2)]))).toBeCloseTo(2);
    expect(volume(loft([square(2), square(0)]))).toBeCloseTo(2);
    // Square corners stay crisp: every normal is a face's own.
    const n = loft([square(0), square(2)]).attributes.normal;
    for (let i = 0; i < n.count; i++) expect(Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))).toBeCloseTo(1);
  });

  it("hulls and stripes are solid, with no broken corners", () => {
    for (const g of [hull(slices), band(slices, 0.1, 0.01)]) {
      expect(volume(g)).toBeGreaterThan(0);
      for (const a of [g.attributes.position, g.attributes.normal]) expect([...a.array].every(Number.isFinite)).toBe(true);
    }
  });

  it("a slice taken between two lies on the hull they make, so a seam drawn round it does too", () => {
    const s = sliceAt(slices, 0);
    expect(s.wide).toBeCloseTo(0.5);
    expect(s.top).toBeCloseTo(0.85);
    expect(sliceAt(slices, 1).wide).toBeCloseTo(0.4);
    expect(sliceAt(slices, -1).wide).toBeCloseTo(0.6);
    // Corner for corner halfway between its two ends.
    const [front, back] = slices.map(flank);
    flank(s).forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo((front[i][k] + back[i][k]) / 2)));
  });

  it("a hull's shoulder and deck edge are bevelled: a narrow strip along each, and the planes beside them stay flat", () => {
    for (const s of slices) {
      const side = flank(s);
      // Belly and side, then the two ends of each bevel.
      expect(side).toHaveLength(6);
      for (const [i, x, y] of [[2, s.wide, s.line], [4, s.deck, s.top]] as const) {
        for (const p of [side[i], side[i + 1]]) expect(Math.hypot(p[0] - x, p[1] - y)).toBeCloseTo(0.012);
      }
    }
  });

  it("glass finds both places it changes in the shader it's made from", () => {
    const shader = { fragmentShader: THREE.ShaderLib.toon.fragmentShader };
    const pane = glass("#ffffff");
    (pane.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).toContain("vec3 rideSky(");
    expect(shader.fragmentShader).toContain("diffuseColor.a = cover");
    expect(shader.fragmentShader).toContain("totalEmissiveRadiance *=");
    // Both its sides in one draw, and what's behind it still shows.
    expect([pane.transparent, pane.depthWrite, pane.side, pane.forceSinglePass]).toEqual([true, false, THREE.DoubleSide, true]);
  });

  it("materials sit in the gap between plastic and an eye's gloss, clear of each other", () => {
    const codes = [0, PAINT, STEEL, LAMP, -0.95].sort((a, b) => b - a);
    for (let i = 1; i < codes.length; i++) expect(codes[i - 1] - codes[i]).toBeGreaterThan(0.1);
    // Rubber's on the soft side of plastic, clear of a knit's and an animal's skin.
    expect(RUBBER).toBeGreaterThan(0.1);
    expect(0.45 - RUBBER).toBeGreaterThan(0.05);
    // The glow's guard goes in after the glow it guards against, and reads what's declared by then.
    expect(THREE.ShaderLib.toon.fragmentShader).toContain("#include <emissivemap_fragment>");
    expect(THREE.ShaderLib.toon.fragmentShader.indexOf("#include <color_fragment>")).toBeLessThan(THREE.ShaderLib.toon.fragmentShader.indexOf("#include <emissivemap_fragment>"));
    expect(RIDE_GLOW).toContain("totalEmissiveRadiance");
    // The functions it calls are the plush light's.
    for (const f of ["RE_Direct_Toon", "RE_IndirectDiffuse_Toon"]) {
      expect(PLUSH_LIGHTS).toContain(`void ${f}(`);
      expect(RIDE_LIGHTS).toContain(f);
    }
  });
});
