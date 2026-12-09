import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SHADOW_AHEAD, SHADOW_FADE, SUN_RIGHT, SUN_UP, installShade, shadeFor, shadeToon, shadowBoxCenter, shadowWeight, tokenShade } from "./shade";
import { SUN_DIR } from "./atmos";

describe("the real-time shadow box", () => {
  const texel = 60 / 1024;

  it("sits ahead of you, the way the camera looks, at your height", () => {
    const focus = new THREE.Vector3(10, 7, 40);
    const cam = new THREE.Vector3(10, 11, 49.5);
    const c = shadowBoxCenter(focus, cam, texel, new THREE.Vector3());
    // 14 m ahead (toward -z here), give or take a shadow pixel.
    const want = new THREE.Vector3(10, 7, 40 - SHADOW_AHEAD);
    expect(c.distanceTo(want)).toBeLessThan(texel * 1.5);
  });

  it("steps a whole shadow pixel at a time across the sun's view", () => {
    const cam = new THREE.Vector3(0, 5, 10);
    const c = shadowBoxCenter(new THREE.Vector3(3.21, 2, 4.56), cam, texel, new THREE.Vector3());
    for (const axis of [SUN_RIGHT, SUN_UP]) {
      const steps = c.dot(axis) / texel;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    }
    // A hair's move doesn't move it across the sun's view (only along the sun's
    // own direction, which moves no shadow).
    const d = shadowBoxCenter(new THREE.Vector3(3.2101, 2, 4.5601), cam, texel, new THREE.Vector3());
    for (const axis of [SUN_RIGHT, SUN_UP]) expect(Math.abs(d.dot(axis) - c.dot(axis))).toBeLessThan(1e-9);
  });

  it("matches three.js's own shadow camera axes", () => {
    const cam = new THREE.OrthographicCamera();
    cam.position.copy(SUN_DIR).multiplyScalar(100);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const x = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const y = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    expect(x.distanceTo(SUN_RIGHT)).toBeLessThan(1e-6);
    expect(y.distanceTo(SUN_UP)).toBeLessThan(1e-6);
  });

  it("fades its shadows out over the last stretch to its edge", () => {
    expect(shadowWeight(0.5, 0.5)).toBe(1);
    expect(shadowWeight(SHADOW_FADE, 0.5)).toBe(1);
    expect(shadowWeight(0, 0.5)).toBe(0);
    expect(shadowWeight(1.2, 0.5)).toBe(0);
    let last = 0;
    for (let u = 0; u <= SHADOW_FADE; u += SHADOW_FADE / 10) {
      const w = shadowWeight(u, 0.5);
      expect(w).toBeGreaterThanOrEqual(last);
      last = w;
    }
  });
});

describe("the shade's shader hooks", () => {
  it("fade the real shadows into the baked ones and let a material scale the sun and the sky", () => {
    installShade();
    installShade();
    const C = THREE.ShaderChunk as Record<string, string>;
    expect(C.shadowmap_pars_fragment.split("float fcShadowFar").length).toBe(2);
    expect(C.shadowmap_pars_fragment).toContain("shadow = mix( fcShadowFar, shadow,");
    expect(C.lights_pars_begin).toContain("float fcSunPart(");
    // The sun's light is scaled before it's added, and the sky's fill after.
    const begin = C.lights_fragment_begin;
    expect(begin.indexOf("fcSunPart( directLight.direction )")).toBeGreaterThan(begin.indexOf("getDirectionalLightInfo"));
    expect(begin.split("fcSunPart(").length).toBe(2);
    expect(C.lights_fragment_end).toContain("reflectedLight.indirectDiffuse *= fcAO;");
  });
});

describe("stepping into the shade", () => {
  /** A round patch of shade 2 m across: no sun, and the sky half hidden. */
  const patch = (x: number, z: number) => (Math.hypot(x, z) <= 2 ? { sun: 0, sky: 0.5 } : { sun: 1, sky: 1 });

  it("finds the sun where the body's middle would cast its shadow, and the sky at its feet", () => {
    const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z);
    const run = ((4 * 0.55) / SUN_DIR.y) * flat;
    // Something 4 m tall just sunward of the patch: its shadow falls into it, so it's in the shade too.
    const d = 2 + run * 0.6;
    const x = (SUN_DIR.x / flat) * d;
    const z = (SUN_DIR.z / flat) * d;
    const out = shadeFor(patch, x, z, 4, new THREE.Vector2());
    expect(out.x).toBe(0);
    // Its feet are out in the open.
    expect(out.y).toBe(1);
    // In the middle of the patch: no sun, and the sky softened (only its lower half is hidden).
    shadeFor(patch, 0, 0, 0.1, out);
    expect(out.x).toBe(0);
    expect(out.y).toBeCloseTo(1 - 0.55 * 0.5);
    // Far away in the open: everything.
    expect(shadeFor(patch, 30, 30, 1.6, out).toArray()).toEqual([1, 1]);
  });

  it("chains onto a material's own shader, dims its rim, and keeps it apart in the cache", () => {
    installShade();
    const own = new THREE.MeshToonMaterial();
    own.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += vec3(rim) * 0.2 * (1.0 - vInk);\n#include <opaque_fragment>");
    };
    own.customProgramCacheKey = () => "own";
    const one = own.clone();
    one.onBeforeCompile = own.onBeforeCompile;
    one.customProgramCacheKey = own.customProgramCacheKey;
    const shade = { value: new THREE.Vector2(0.3, 0.6) };
    shadeToon(one, shade);
    const many = own.clone();
    many.onBeforeCompile = own.onBeforeCompile;
    many.customProgramCacheKey = own.customProgramCacheKey;
    shadeToon(many, null, true);

    const compile = (m: THREE.Material) => {
      const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader };
      m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      return sh;
    };
    const a = compile(one);
    expect(a.uniforms.uFcShade).toBe(shade);
    expect(a.fragmentShader.indexOf("fcSun = uFcShade.x;")).toBeLessThan(a.fragmentShader.indexOf("#include <lights_fragment_begin>"));
    expect(a.fragmentShader).toContain("* 0.2 * (1.0 - vInk) * mix( 0.2, 1.0, fcSun )");
    expect(one.defines).toHaveProperty("FC_SHADE");

    // A batch: each one's instance color is its shade, not a tint.
    const b = compile(many);
    expect(b.uniforms.uFcShade).toBeUndefined();
    expect(b.vertexShader).toContain("vFcShade = instanceColor.xy;");
    expect(b.vertexShader).not.toContain("instanceColor.xyz");
    expect(b.fragmentShader).toContain("fcSun = vFcShade.x;");

    const keys = new Set([own, one, many].map((m) => m.customProgramCacheKey()));
    expect(keys.size).toBe(3);
    expect(one.customProgramCacheKey()).toContain("own");
  });

  it("dims a stand-in about as much as the shade dims a body", () => {
    expect(tokenShade(1, 1)).toBe(1);
    expect(tokenShade(0, 1)).toBeLessThan(0.7);
    expect(tokenShade(0, 0.5)).toBeLessThan(tokenShade(0, 1));
    expect(tokenShade(0, 0)).toBeGreaterThan(0.45);
  });
});
