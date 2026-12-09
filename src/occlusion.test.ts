import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { OCC, crownShade, footOpen, groundShade, readsOpenness, setOpenness, standingShade } from "./occlusion";
import { fuseParts } from "./merge";
import { treeParts } from "./models";

const openAt = (geo: THREE.BufferGeometry, i: number) => (geo.attributes[OCC] as THREE.BufferAttribute).getX(i);

describe("a prop's own shade", () => {
  it("is darkest at the foot of a wall, open a meter up, and open on a face that looks at the sky", () => {
    expect(footOpen(0, 0)).toBeCloseTo(0.55);
    expect(footOpen(1.2, 0)).toBe(1);
    expect(footOpen(0.3, 0)).toBeLessThan(footOpen(0.6, 0));
    // The top of a step, however low, sees the sky; its underside sees the ground.
    expect(footOpen(0.1, 1)).toBe(1);
    expect(footOpen(0.1, -1)).toBeLessThan(footOpen(0.1, 0));
    for (const h of [0, 0.4, 2]) for (const ny of [-1, 0, 1]) expect(footOpen(h, ny)).toBeGreaterThan(0.4);
  });

  it("keeps each vertex's openness in a byte", () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    setOpenness(geo, (p) => p.y + 0.5);
    const a = geo.attributes[OCC] as THREE.BufferAttribute;
    expect(a.array).toBeInstanceOf(Uint8Array);
    expect(a.normalized).toBe(true);
    for (let i = 0; i < a.count; i++) expect(a.getX(i)).toBeCloseTo(geo.attributes.position.getY(i) + 0.5, 2);
  });

  it("darkens a rock's sides at its foot, not its top", () => {
    const rock = new THREE.DodecahedronGeometry(0.5, 0);
    standingShade(rock, 0.4);
    const pos = rock.attributes.position;
    const nor = rock.attributes.normal;
    let low = 1;
    let up = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < -0.3 && nor.getY(i) < 0.4) low = Math.min(low, openAt(rock, i));
      if (nor.getY(i) > nor.getY(up)) up = i;
    }
    expect(low).toBeLessThan(0.75);
    // The face that looks most nearly up.
    expect(openAt(rock, up)).toBeGreaterThan(0.95);
  });

  it("measures a part from the ground of the thing it's part of", () => {
    const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    // A trunk 2.2 m tall standing on the ground.
    groundShade(tube, new THREE.Matrix4().compose(new THREE.Vector3(0, 1.1, 0), new THREE.Quaternion(), new THREE.Vector3(0.5, 2.2, 0.5)), 0.8);
    const pos = tube.attributes.position;
    const nor = tube.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.5) continue;
      if (pos.getY(i) < 0) expect(openAt(tube, i)).toBeCloseTo(0.55 * 0.8, 2);
      else expect(openAt(tube, i)).toBeCloseTo(0.8, 2);
    }
    // A flower up on a cactus is nowhere near the ground.
    const ball = new THREE.SphereGeometry(1, 6, 4);
    groundShade(ball, new THREE.Matrix4().compose(new THREE.Vector3(0, 2.6, 0), new THREE.Quaternion(), new THREE.Vector3(0.22, 0.16, 0.22)));
    for (let i = 0; i < ball.attributes.position.count; i++) expect(openAt(ball, i)).toBeGreaterThan(0.99);
  });
});

describe("a tree's crown", () => {
  it("lights as one ball: its normals lean out from its middle, and it's darker beneath and deep inside", () => {
    const left = new THREE.SphereGeometry(1, 10, 7).translate(-0.8, 3, 0);
    const right = new THREE.SphereGeometry(1, 10, 7).translate(0.8, 3, 0);
    const before = right.attributes.normal.clone();
    const { center } = crownShade([left, right], 0.6);
    expect(center.x).toBeCloseTo(0);
    expect(center.y).toBeCloseTo(3);
    // A point high on the inner side of the right ball faced up and toward the
    // left one; now it leans up and out, the way the whole crown's top faces.
    const pos = right.attributes.position;
    const nor = right.attributes.normal;
    let upLeft = 0;
    for (let i = 0; i < pos.count; i++) if (before.getY(i) - before.getX(i) > before.getY(upLeft) - before.getX(upLeft)) upLeft = i;
    expect(before.getX(upLeft)).toBeLessThan(-0.5);
    expect(nor.getX(upLeft)).toBeGreaterThan(before.getX(upLeft) + 0.25);
    expect(nor.getY(upLeft)).toBeGreaterThan(before.getY(upLeft));
    let inner = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getX(i) < pos.getX(inner)) inner = i;
    // Normals stay unit length.
    for (let i = 0; i < nor.count; i++) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 4);
    // The bottom is darker than the top; the crease inside darker than the outside.
    let bottom = 0;
    let top = 0;
    let outer = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < pos.getY(bottom)) bottom = i;
      if (pos.getY(i) > pos.getY(top)) top = i;
      if (pos.getX(i) > pos.getX(outer)) outer = i;
    }
    expect(openAt(right, bottom)).toBeLessThan(openAt(right, top) - 0.25);
    expect(openAt(right, inner)).toBeLessThan(openAt(right, outer) - 0.1);
  });

  it("every toon part of every kind of tree carries its shade, and fusing keeps it", () => {
    for (const style of ["round", "pine", "palm", "cactus", "dead", "autumn"]) {
      const parts = treeParts(style, "#6b4a2b", "#3a8f4a", "#6cc36b", "christmas");
      for (const p of parts) if (p.mat instanceof THREE.MeshToonMaterial) expect(p.geo.attributes[OCC], `${style}`).toBeDefined();
      const toonOnly = (i: number) => (parts[i].mat instanceof THREE.MeshToonMaterial ? (i > 0 ? "sway" : "still") : null);
      for (const f of fuseParts(parts, toonOnly)) {
        if (!f.geo) continue;
        const occ = f.geo.attributes[OCC];
        expect(occ.count).toBe(f.geo.attributes.position.count);
      }
    }
  });
});

describe("reading the shade", () => {
  it("scales the sky's fill by each vertex's openness, after the material's own hooks, apart in the cache", () => {
    const own = new THREE.MeshToonMaterial();
    own.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.x += 1.0;");
    };
    own.customProgramCacheKey = () => "own";
    const mat = own.clone();
    mat.onBeforeCompile = own.onBeforeCompile;
    mat.customProgramCacheKey = own.customProgramCacheKey;
    readsOpenness(mat);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader };
    mat.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(sh.vertexShader).toContain(`attribute float ${OCC};`);
    expect(sh.vertexShader).toContain("transformed.x += 1.0;");
    expect(sh.fragmentShader.indexOf("fcAO *= vFcOcc;")).toBeLessThan(sh.fragmentShader.indexOf("#include <lights_fragment_begin>"));
    expect(mat.defines).toHaveProperty("FC_SHADE");
    expect(mat.customProgramCacheKey()).toBe("own|occ");
  });
});
