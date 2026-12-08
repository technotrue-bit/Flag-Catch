import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SHADOW_AHEAD, SHADOW_FADE, SUN_RIGHT, SUN_UP, installShade, shadowBoxCenter, shadowWeight } from "./shade";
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
