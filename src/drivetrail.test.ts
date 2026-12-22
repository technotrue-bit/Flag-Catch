/** The team-color ribbons off the back wheels (drivetrail.ts): when they show, and that they thin away. */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DriveTrails, LIFE, RIBBONS, trailHeat } from "./drivetrail";

const BLUE = new THREE.Color("#3a7dff");

describe("when ribbons show", () => {
  it("is on Turbo and in hard turns at speed, not cruising, crawling or steering gently", () => {
    expect(trailHeat(15, 15, 0, false)).toBe(0);
    expect(trailHeat(15, 15, 1, false)).toBe(0);
    expect(trailHeat(5, 15, 3, false)).toBe(0);
    expect(trailHeat(2, 15, 0, true)).toBe(0);
    expect(trailHeat(15, 15, 0, true)).toBe(1);
    expect(trailHeat(15, 15, -3, false)).toBeGreaterThan(0.5);
    expect(trailHeat(15, 15, -3, false)).toBeLessThan(1);
  });
});

describe("the ribbons", () => {
  it("follow a wheel, then thin away and leave nothing", () => {
    const t = new DriveTrails(new THREE.Scene());
    for (let i = 0; i < 60; i++) {
      t.feed(1, i * 0.25, 0, 0, 1, BLUE);
      t.update(1 / 60);
    }
    expect(t.count).toBe(1);
    expect(t.mesh.geometry.drawRange.count).toBeGreaterThan(0);
    t.update(LIFE + 0.01);
    expect(t.count).toBe(0);
    expect(t.mesh.visible).toBe(false);
  });

  it("don't start cold, don't join up across a respawn, and stay inside their room", () => {
    const t = new DriveTrails(new THREE.Scene());
    t.feed(1, 0, 0, 0, 0, BLUE);
    expect(t.count).toBe(0);
    t.feed(1, 0, 0, 0, 1, BLUE);
    t.feed(1, 1, 0, 0, 1, BLUE);
    t.feed(1, 100, 0, 0, 1, BLUE);
    t.update(0);
    expect(t.mesh.geometry.drawRange.count).toBe(0);
    for (let k = 0; k < RIBBONS * 2; k++) for (let i = 0; i < 80; i++) t.feed(k, i, 0, k, 1, BLUE);
    t.update(1 / 60);
    expect(t.count).toBe(RIBBONS);
  });
});
