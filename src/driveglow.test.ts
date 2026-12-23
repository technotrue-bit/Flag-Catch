/** Turbo flames, wheel sparks and the ground rushing past (driveglow.ts). */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CLEAR_LANE, DriveGlow, SPARKS, STREAKS, groundStreak, sparkRate } from "./driveglow";

const flat = () => 0;
const cam = () => {
  const c = new THREE.PerspectiveCamera();
  c.position.set(0, 3, -7);
  return c;
};

describe("what sets them off", () => {
  it("sparks fly only in the hardest turns", () => {
    expect(sparkRate(0.2, false, 2)).toBe(0);
    expect(sparkRate(1, true, 0)).toBe(0);
    expect(sparkRate(0.8, false, 2.6)).toBeGreaterThan(20);
    expect(sparkRate(1, true, -2.6)).toBeGreaterThan(20);
  });
  it("the ground streaks near top speed, and most on Turbo", () => {
    expect(groundStreak(8, 15, false)).toBe(0);
    expect(groundStreak(15, 15, false)).toBeGreaterThan(0);
    expect(groundStreak(15, 15, true)).toBeGreaterThan(groundStreak(15, 15, false));
  });
});

describe("the streaks", () => {
  it("sparks burn out, and the pools never overflow", () => {
    const g = new DriveGlow(new THREE.Scene());
    for (let i = 0; i < SPARKS * 2; i++) g.spark(0, 0, 0, 1, 2, 1);
    expect(g.sparking).toBe(SPARKS);
    g.begin(cam());
    for (let i = 0; i < STREAKS; i++) g.flame(i, 0, 0, 0, -1, 1, new THREE.Color("#3d8bff"));
    g.update(1 / 60);
    expect(g.mesh.geometry.drawRange.count).toBeLessThanOrEqual(STREAKS * 12);
    g.begin(cam());
    g.update(1);
    expect(g.sparking).toBe(0);
    expect(g.mesh.visible).toBe(false);
  });
  it("ground streaks keep off your line, and none show standing still", () => {
    const g = new DriveGlow(new THREE.Scene());
    for (let f = 0; f < 200; f++) {
      g.begin(cam());
      g.rushGround(0, f * 0.25, 0, 15, 1, flat);
      g.update(1 / 60);
      const pos = g.mesh.geometry.attributes.position.array;
      const n = (g.mesh.geometry.drawRange.count / 12) * 6;
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) expect(Math.abs(pos[i * 3])).toBeGreaterThan(CLEAR_LANE - 0.1);
    }
    g.begin(cam());
    g.rushGround(0, 0, 0, 0, 0, flat);
    g.update(1 / 60);
    expect(g.mesh.visible).toBe(false);
  });
});
