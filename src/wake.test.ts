import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { WAKE_LIFE, WAKE_MAX, Wakes } from "./wake";

describe("water wakes", () => {
  it("draws one invisible piece until a wake is laid, then stops drawing once it has all faded", () => {
    const w = new Wakes(new THREE.Scene(), new THREE.Color(1, 1, 1));
    w.update(0.016);
    expect(w.mesh.count).toBe(1);
    w.stamp(0, 0, w.time, 1, 0, 1.2, 0, 2, 1);
    w.stamp(0, 1.2, w.time, 1, 0, 2.4, 0, 2, 1);
    w.update(0.016);
    expect(w.mesh.count).toBe(2);
    for (let t = 0; t < WAKE_LIFE + 0.5; t += 0.1) w.update(0.1);
    expect(w.mesh.count).toBe(1);
  });

  it("reuses the oldest pieces once the pool is full, and skips empty ones", () => {
    const w = new Wakes(new THREE.Scene(), new THREE.Color(1, 1, 1));
    w.stamp(0, 0, w.time, 1, 0, 0.01, 0, 2, 1);
    w.stamp(0, 0, w.time, 0, 0, 1, 0, 2, 0);
    w.update(0.016);
    expect(w.mesh.count).toBe(1);
    for (let i = 0; i < WAKE_MAX + 5; i++) w.stamp(0, i, w.time, 1, 0, i + 1, 0, 2, 1);
    w.update(0.016);
    expect(w.mesh.count).toBe(WAKE_MAX);
  });
});
