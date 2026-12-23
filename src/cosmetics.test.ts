import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { ANIMAL_IDS } from "./animals";
import { buildHat, seatHat } from "./cosmetics";
import { buildAnimal } from "./critters";
import { TEAMS } from "./palette";

/** The heights (m, in the head's own space) of the skin's corners within `reach` of its middle, highest first. */
function crown(head: THREE.Object3D, reach: number): number[] {
  const ys: number[] = [];
  const v = new THREE.Vector3();
  head.updateWorldMatrix(true, true);
  head.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.fur || mesh.name.startsWith("hat")) return;
    const pos = mesh.geometry.attributes.position;
    const ink = mesh.geometry.attributes.aInk;
    for (let i = 0; i < pos.count; i++) {
      if (ink?.getX(i)) continue;
      head.worldToLocal(v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld));
      if (Math.hypot(v.x, v.z) < reach) ys.push(v.y);
    }
  });
  return ys.sort((a, b) => b - a);
}

describe("hats", () => {
  it("sit down on every animal's head, not up in the air over it", () => {
    for (const id of ANIMAL_IDS) {
      const { head } = buildAnimal(id, TEAMS[0].color);
      const top = crown(head, 0.2);
      const hat = buildHat("tophat")!;
      seatHat(hat, head);
      expect(hat.parent, id).toBe(head);
      // The brim is no higher than the highest bit of the head under it (a cowlick or a bobble goes up inside the hat)...
      expect(hat.position.y, id).toBeLessThan(top[0]);
      // ...and not sunk down over the eyes.
      expect(hat.position.y, id).toBeGreaterThan(top[0] - 0.35);
    }
  });

  it("sits the same wherever the animal stands, whichever way it faces, and whatever else is on its head", () => {
    const height = (place: (root: THREE.Object3D) => void, id = "tophat") => {
      const rig = buildAnimal("lion", TEAMS[0].color);
      place(rig.root);
      const hat = buildHat(id)!;
      seatHat(hat, rig.head);
      return hat.position.y;
    };
    const home = height(() => {});
    expect(height((r) => { r.position.set(120, 7, -40); r.rotation.y = 2; })).toBeCloseTo(home, 2);
    // A flower is worn to one side, where the head has curved away a little.
    const flower = height(() => {}, "flower");
    expect(flower).toBeLessThan(home + 0.05);
    expect(flower).toBeGreaterThan(home - 0.2);
  });
});
