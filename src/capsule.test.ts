import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CONTACT_DARK, type CapsuleShape, CapsuleShadows, FLAG_DARK, SHADOW_PULL, SHADOW_RUN, SHADOW_TINT, SHADOW_X, SHADOW_Z, SUN_DARK, capsuleShape } from "./capsule";
import { SUN_DIR } from "./atmos";

const shape = (): CapsuleShape => ({ footX: 0, footZ: 0, contact: 0, run: 0, radius: 0, sun: 0 });

describe("capsule shadows", () => {
  it("fall away from the sun, as far as the sun's height makes them", () => {
    expect(SHADOW_X * SUN_DIR.x + SHADOW_Z * SUN_DIR.z).toBeLessThan(0);
    expect(Math.hypot(SHADOW_X, SHADOW_Z)).toBeCloseTo(1);
    // A pole as tall as the sun is high over the ground casts a shadow the length of the sun's run.
    expect(SHADOW_RUN).toBeCloseTo(Math.hypot(SUN_DIR.x, SUN_DIR.z) / SUN_DIR.y);
  });

  it("sit dark under an animal on the ground, its footprint's size", () => {
    const s = capsuleShape(1.6, 1.2, 2, 0, 1, 0, shape());
    expect(s.contact).toBeCloseTo(CONTACT_DARK);
    expect(s.sun).toBeCloseTo(SUN_DARK);
    expect(s.footX).toBeCloseTo(0.6);
    expect(s.footZ).toBeCloseTo(1);
    expect(s.run).toBeCloseTo(1.6 * 0.55 * SHADOW_RUN);
  });

  it("shrink and fade as an animal jumps, its sun shadow sliding away from under it", () => {
    const ground = capsuleShape(1.6, 1.2, 1.2, 0, 1, 0, shape());
    const up = capsuleShape(1.6, 1.2, 1.2, 0.8, 1, 0, shape());
    const high = capsuleShape(1.6, 1.2, 1.2, 3, 1, 0, shape());
    expect(up.contact).toBeLessThan(ground.contact);
    expect(up.footX).toBeLessThan(ground.footX);
    expect(high.contact).toBe(0);
    expect(up.run).toBeGreaterThan(ground.run);
    expect(high.run - ground.run).toBeCloseTo(3 * SHADOW_RUN);
    expect(high.sun).toBeGreaterThan(0);
    expect(high.sun).toBeLessThan(ground.sun);
  });

  it("lose the sun's part in shade, or where a real shadow is cast, but keep the contact", () => {
    const shaded = capsuleShape(1.6, 1.2, 1.2, 0, 0, 0, shape());
    expect(shaded.sun).toBe(0);
    expect(shaded.contact).toBeCloseTo(CONTACT_DARK);
    const real = capsuleShape(1.6, 1.2, 1.2, 0, 1, 1, shape());
    expect(real.sun).toBe(0);
    expect(real.contact).toBeCloseTo(CONTACT_DARK);
    // At the shadow box's edge, half and half.
    expect(capsuleShape(1.6, 1.2, 1.2, 0, 1, 0.5, shape()).sun).toBeCloseTo(SUN_DARK / 2);
  });

  /** A shadow on the ground given, from an animal at the middle: a point of it, `along` the way it falls and `across`. */
  const laid = (groundAt: ((x: number, z: number) => number) | null, slope: THREE.Vector3) => {
    const shadows = new CapsuleShadows(1);
    shadows.groundAt = groundAt;
    shadows.begin();
    shadows.add(0, groundAt?.(0, 0) ?? 0, 0, slope, 0.4, 1.6, 1.2, 2, 0, 1, 0);
    shadows.end();
    const m = new THREE.Matrix4();
    shadows.mesh.getMatrixAt(0, m);
    return (along: number, across: number) => new THREE.Vector3(along, 0, across).applyMatrix4(m);
  };
  const run = 1.6 * 0.55 * SHADOW_RUN;
  const flat = new THREE.Vector3(0, 1, 0);

  it("lie down the slope at the feet, along the way the sun's shadows fall", () => {
    const at = laid(null, flat);
    expect(at(1, 0).x).toBeCloseTo(SHADOW_X);
    expect(at(1, 0).z).toBeCloseTo(SHADOW_Z);
    const hill = new THREE.Vector3(-0.3, 1, 0.2).normalize();
    const on = laid(null, hill);
    // Every point the same 6 cm or so off the hillside, along it and across.
    for (const [a, b] of [[0, 0], [2, 0], [2, 1], [1, -1]]) expect(on(a, b).dot(hill)).toBeCloseTo(0.06 * hill.y, 5);
  });

  it("reach the ground at their tip, and ride over a rise between rather than sink into it", () => {
    // Level at the feet, then climbing: laid by the feet's slope alone, the tip was buried.
    const climbing = (x: number, z: number) => 0.12 * Math.max(0, x * SHADOW_X + z * SHADOW_Z) ** 2;
    const up = laid(climbing, flat);
    const tip = up(Math.hypot(run, climbing(run * SHADOW_X, run * SHADOW_Z)), 0);
    expect(tip.y).toBeGreaterThan(climbing(tip.x, tip.z));
    expect(tip.y).toBeLessThan(climbing(tip.x, tip.z) + 0.1);
    const bump = (x: number, z: number) => 0.4 * Math.exp(-((x * SHADOW_X + z * SHADOW_Z - run / 2) ** 2));
    const over = laid(bump, flat)(run / 2, 0);
    expect(over.y).toBeGreaterThan(bump(over.x, over.z));
    // Past a cliff's edge it keeps to the ground the animal stands on.
    const cliff = laid((x, z) => (x * SHADOW_X + z * SHADOW_Z > 0.5 ? -20 : 0), flat);
    expect(cliff(run, 0).y).toBeCloseTo(0.06);
  });

  it("are pulled toward the camera at their tip, in depth alone, so a rise to one side doesn't cut them off", () => {
    const { vertexShader } = new CapsuleShadows(1).mesh.material as THREE.ShaderMaterial;
    // Where it lands on the screen is set before, and only its depth after.
    const after = vertexShader.slice(vertexShader.indexOf("#include <project_vertex>"));
    expect(after).toContain("gl_Position.z = fcNearer.z / fcNearer.w * gl_Position.w;");
    expect(after).not.toMatch(/gl_Position(\.[xyw]+)? \*?=(?! fcNearer)/);
    // None at the feet (position.x is -0.5 there), and never through what stands a ride's length in front.
    expect(after).toContain(`${SHADOW_PULL.toFixed(1)} * ( position.x + 0.5 )`);
    expect(SHADOW_PULL).toBeLessThan(1.5);
  });

  it("take the sun's warm light and leave the sky's cool one, as dark as a tree's, and a flag's lighter", () => {
    const left = SHADOW_TINT.map((v) => 1 - SUN_DARK * (1 - v));
    expect(left[0]).toBeLessThan(left[1]);
    expect(left[1]).toBeLessThan(left[2] / 2);
    // In a tree's shadow, grass keeps 17 to 20% of its light.
    const bright = 0.2126 * left[0] + 0.7152 * left[1] + 0.0722 * left[2];
    expect(bright).toBeGreaterThan(0.12);
    expect(bright).toBeLessThan(0.22);
    expect(FLAG_DARK).toBeLessThan(0.8);
  });
});
