import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BEND, bentBounds, dip, overHorizon, pinDip } from "./globe";

describe("the globe", () => {
  it("dips with the square of the distance", () => {
    expect(dip(0, 0)).toBe(0);
    expect(dip(10, 0)).toBeCloseTo(BEND * 100);
    expect(dip(30, 40)).toBeCloseTo(4 * dip(15, 20));
  });

  it("never hides what stands nearer than the horizon", () => {
    const eye = 7;
    const horizon = Math.sqrt(eye / BEND);
    for (let d = 0; d <= horizon; d += 5) expect(overHorizon(eye, d, 0)).toBe(false);
  });

  it("hides an animal far past the horizon, and keeps a tall one longer", () => {
    expect(overHorizon(7, 60, 4)).toBe(false);
    expect(overHorizon(7, 220, 4)).toBe(true);
    // Something taller pokes over the horizon from farther out.
    let short = 0;
    let tall = 0;
    for (let d = 1; d < 400; d++) {
      if (!short && overHorizon(7, d, 4)) short = d;
      if (!tall && overHorizon(7, d, 20)) tall = d;
    }
    expect(tall).toBeGreaterThan(short);
    // A higher eye sees farther.
    expect(overHorizon(20, short, 4)).toBe(false);
  });

  it("sinks a near pin with the land, and a far one only to the horizon", () => {
    expect(pinDip(7, 20, 6)).toBeCloseTo(dip(20, 0));
    const far = 300;
    expect(pinDip(7, far, 6)).toBeLessThan(dip(far, 0));
    // Right on the horizon line: as low as the farthest land can be seen.
    const seen = (6 - 7 - pinDip(7, far, 6)) / far;
    expect(seen).toBeCloseTo(-2 * Math.sqrt(7 * BEND));
  });

  it("agrees with drawing it: a hidden top is seen below the horizon line", () => {
    const eye = 6;
    const angle = (d: number, top: number) => (top - eye - BEND * d * d) / d;
    const horizon = Math.max(...Array.from({ length: 400 }, (_, i) => angle(i + 1, 0)));
    for (let d = 5; d < 400; d += 7) {
      for (const top of [0, 3, 8]) if (overHorizon(eye, d, top)) expect(angle(d, top)).toBeLessThan(horizon);
    }
  });
});

describe("culling with the bend", () => {
  it("keeps every bent point of a box inside its bent bounds", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const out = new THREE.Box3();
    for (let n = 0; n < 500; n++) {
      const cx = rnd() * 200;
      const cz = rnd() * 200;
      const box = new THREE.Box3(new THREE.Vector3(rnd() * 300, rnd() * 10, rnd() * 300), new THREE.Vector3());
      box.max.set(box.min.x + Math.abs(rnd()) * 80, box.min.y + Math.abs(rnd()) * 20, box.min.z + Math.abs(rnd()) * 80);
      bentBounds(box, cx, cz, out);
      for (let k = 0; k < 20; k++) {
        const x = box.min.x + ((rnd() + 1) / 2) * (box.max.x - box.min.x);
        const y = box.min.y + ((rnd() + 1) / 2) * (box.max.y - box.min.y);
        const z = box.min.z + ((rnd() + 1) / 2) * (box.max.z - box.min.z);
        const bentY = y - dip(x - cx, z - cz);
        expect(bentY).toBeGreaterThanOrEqual(out.min.y - 1e-9);
        expect(bentY).toBeLessThanOrEqual(out.max.y + 1e-9);
      }
    }
  });

  it("drops a far prop the bend pulls under the view, and never one in plain sight", () => {
    const cam = new THREE.PerspectiveCamera(60, 812 / 375, 0.5, 1000);
    cam.position.set(0, 6, 0);
    cam.lookAt(0, 4, -100);
    cam.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const out = new THREE.Box3();
    // 500 m out a 3 m post is drawn 375 m lower: flat it's in view, bent it's below the bottom of the screen.
    const far = new THREE.Box3(new THREE.Vector3(-1, 0, -501), new THREE.Vector3(1, 3, -499));
    expect(frustum.intersectsBox(far)).toBe(true);
    expect(frustum.intersectsBox(bentBounds(far, 0, 0, out))).toBe(false);
    // 30 m out it's still on screen.
    const near = new THREE.Box3(new THREE.Vector3(-1, 0, -31), new THREE.Vector3(1, 3, -29));
    expect(frustum.intersectsBox(bentBounds(near, 0, 0, out))).toBe(true);
  });
});

describe("the sun's shadow pass", () => {
  // Pull a shader's #include lines in, the way three.js does, to see what it really runs.
  const resolve = (src: string): string =>
    src.replace(/^[ \t]*#include +<(\w+)>/gm, (_, name: string) => resolve((THREE.ShaderChunk as Record<string, string>)[name] ?? ""));

  it("is drawn flat, so every caster stands in its own shadow", async () => {
    const { curveTheWorld, FLAT_PASS } = await import("./globe");
    curveTheWorld();
    for (const lib of [THREE.ShaderLib.depth, THREE.ShaderLib.distance]) {
      const vertex = resolve(lib.vertexShader);
      // The flat switch is defined in the vertex shader itself, ahead of the bend that checks it.
      const defined = vertex.indexOf(`#define ${FLAT_PASS}`);
      const checked = vertex.indexOf(`#ifdef ${FLAT_PASS}`);
      expect(defined).toBeGreaterThanOrEqual(0);
      expect(checked).toBeGreaterThan(defined);
    }
    // Everything else bends: no ordinary material defines the switch.
    for (const name of ["toon", "phong", "standard", "basic"] as const) {
      expect(resolve(THREE.ShaderLib[name].vertexShader)).not.toContain(`#define ${FLAT_PASS}`);
    }
    // And the switch is not three's DEPTH_PACKING, which the vertex shader never sees.
    expect(THREE.ShaderChunk.project_vertex).not.toContain("DEPTH_PACKING");
  });

  it("is patched only once", async () => {
    const { curveTheWorld, FLAT_PASS } = await import("./globe");
    curveTheWorld();
    curveTheWorld();
    expect(THREE.ShaderLib.depth.vertexShader.split(`#define ${FLAT_PASS}`).length).toBe(2);
  });
});
