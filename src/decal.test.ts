import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { DECAL_OFFSET, VIEW_NEAR, decal, viewFar } from "./decal";
import { WORLDS } from "./worlds";
import { buildCandyCane, buildCrater, buildHealPickup } from "./models";
import { Tracks } from "./spray";
import { DustRings } from "./wash";
import { Wakes } from "./wake";

describe("z-fighting: view planes", () => {
  it("keeps the near plane well out, inside the closest the camera gets (photo mode's 2.5 m)", () => {
    expect(VIEW_NEAR).toBeGreaterThanOrEqual(0.3);
    expect(VIEW_NEAR).toBeLessThan(2.5 / 2);
  });

  it("ends the far plane just past each island's fog, never cutting the fogged world short", () => {
    for (const w of WORLDS) {
      const far = viewFar(w.fogFar);
      expect(far, w.id).toBeGreaterThan(w.fogFar);
      expect(far, w.id).toBeLessThanOrEqual(Math.max(220, w.fogFar + 60));
    }
    // Small islands come in from the old fixed 400.
    expect(viewFar(190)).toBeLessThan(400);
  });
});

describe("z-fighting: decals", () => {
  it("draws a decal pulled toward the camera with factor -1 and units -4", () => {
    const m = decal(new THREE.MeshBasicMaterial());
    expect(m.polygonOffset).toBe(true);
    expect(m.polygonOffsetFactor).toBe(DECAL_OFFSET.factor);
    expect(m.polygonOffsetUnits).toBe(DECAL_OFFSET.units);
    expect(DECAL_OFFSET).toEqual({ factor: -1, units: -4 });
  });

  it("makes ground marks decals: tire tracks, rotor dust and grass rings, water wakes, scorch, heal pickup glow", () => {
    const tracks = new Tracks(new THREE.Scene());
    const rings = new DustRings(new THREE.Scene());
    const wakes = new Wakes(new THREE.Scene(), new THREE.Color(1, 1, 1));
    const crater = buildCrater(2);
    const heal = buildHealPickup();
    const flat: THREE.Material[] = [tracks.mesh.material as THREE.Material, (rings as unknown as { mesh: THREE.Mesh }).mesh.material as THREE.Material, wakes.mesh.material as THREE.Material];
    crater.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry.type === "CircleGeometry") flat.push(m.material as THREE.Material);
    });
    heal.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry.type === "RingGeometry") flat.push(m.material as THREE.Material);
    });
    expect(flat.length).toBe(5);
    for (const m of flat) expect([m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits]).toEqual([true, -1, -4]);
  });

  it("never lays a candy cane's red and white stripes in the same surface", () => {
    const cane = buildCandyCane(2.4, 0.4);
    const radii = new Map<string, Set<number>>();
    cane.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.geometry.type !== "TubeGeometry") return;
      const hex = (m.material as THREE.MeshToonMaterial).color.getHexString();
      const r = (m.geometry as THREE.TubeGeometry).parameters.radius;
      (radii.get(hex) ?? radii.set(hex, new Set()).get(hex)!).add(Math.round(r * 1e4));
    });
    const [a, b] = [...radii.values()].map((s) => [...s]);
    expect(a.length).toBe(1);
    expect(b.length).toBe(1);
    expect(a[0]).not.toBe(b[0]);
  });
});
