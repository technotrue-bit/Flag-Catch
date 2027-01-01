import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { buildAnimal } from "./critters";
import { RIG } from "./bigrig";
import { TEAMS } from "./palette";
import { HITCH_MOST, buildBomblet, buildRigRocket, poseTipped, poseTruck, punch, tipSide, truckLook } from "./rigview";

const DT = 1 / 60;

describe("the war semi on the move", () => {
  it("draws its grill back, slams it out, holds it there while it shoves, and lets it back in", () => {
    expect(punch(0)).toBeCloseTo(0);
    expect(punch(0.05)).toBeLessThan(0);
    expect(punch(0.14)).toBeGreaterThan(0.5);
    expect(punch(RIG.bashTime)).toBeGreaterThan(0.5);
    expect(punch(2)).toBe(0);
  });

  it("turns its axles, kicks its guns back, and hides the rocket till the next one is nearly loaded", () => {
    const rig = buildAnimal("bird", TEAMS[0].color);
    const look = truckLook();
    const guns = rig.semi!.guns.position.z;
    look.kick = 1;
    poseTruck(rig, look, 10, 0, RIG.rocketReload, DT);
    expect(rig.axles![0].rotation.x).toBeGreaterThan(0.3);
    expect(rig.semi!.guns.position.z).toBeLessThan(guns);
    expect(rig.semi!.rocket.visible).toBe(false);
    const low = rig.semi!.rocket.position.y;
    for (let i = 0; i < 60; i++) poseTruck(rig, look, 0, 0, 0, DT);
    expect(rig.semi!.guns.position.z).toBeCloseTo(guns);
    expect(rig.semi!.rocket.visible).toBe(true);
    expect(rig.semi!.rocket.position.y).toBeGreaterThan(low + 0.9);
  });

  it("swings the trailer round behind it in a turn, never into the cab, and pulls it straight again", () => {
    const rig = buildAnimal("bird", TEAMS[1].color);
    const look = truckLook();
    // Hard to its left at full speed: the trailer still points a little to the right.
    for (let i = 0; i < 90; i++) poseTruck(rig, look, 14, 2.8 * DT, 0, DT);
    expect(rig.semi!.trailer.rotation.y).toBeLessThan(-0.15);
    for (let i = 0; i < 200; i++) poseTruck(rig, look, 0, 6 * DT, 0, DT);
    expect(rig.semi!.trailer.rotation.y).toBeGreaterThanOrEqual(-HITCH_MOST);
    for (let i = 0; i < 90; i++) poseTruck(rig, look, 10, 0, 0, DT);
    expect(Math.abs(rig.semi!.trailer.rotation.y)).toBeLessThan(0.05);
  });

  it("lays whoever it knocked over flat on their side, on the ground, and gets them up again", () => {
    for (const id of ["lion", "wolf", "turtle", "bird"]) {
      const rig = buildAnimal(id, TEAMS[1].color);
      // (Measured corner by corner: a box round a turned box is bigger than what's in it.)
      const standing = new THREE.Box3().setFromObject(rig.body, true);
      const tip = { k: 0, v: 0, side: 1 as const };
      let left: number = RIG.bashStun;
      const pose = () => {
        rig.body.rotation.set(0, 0, 0);
        rig.body.position.set(0, 0, 0);
        const over = poseTipped(rig, tip, left, DT);
        rig.root.updateMatrixWorld(true);
        left = Math.max(0, left - DT);
        return over;
      };
      for (let i = 0; i < 60; i++) pose();
      const down = new THREE.Box3().setFromObject(rig.body, true);
      // As low as it was wide, near enough, and lying on the ground: neither sunk in it nor floating over it.
      expect(down.max.y, id).toBeLessThan(standing.max.y);
      expect(Math.abs(down.min.y), id).toBeLessThan(0.45);
      expect(rig.body.rotation.z, id).toBeLessThan(-1.3);
      let steps = 0;
      while (pose() && steps++ < 300);
      expect(left, id).toBe(0);
      expect(steps, id).toBeLessThan(120);
      expect(rig.body.position.x).toBe(0);
    }
  });

  it("tips them away from the truck", () => {
    // Facing +z and shoved toward +x (their left): over onto that side.
    expect(tipSide(0, 1, 0, 0)).toBe(1);
    expect(tipSide(0, -1, 0, 0)).toBe(-1);
    // Facing the other way, the same shove is toward their other side.
    expect(tipSide(Math.PI, 1, 0, 0)).toBe(-1);
    // From straight behind it goes by who they are, so a row of them doesn't fall like a wall.
    expect(tipSide(0, 0, 1, 0)).not.toBe(tipSide(0, 0, 1, 1));
  });

  it("sends up a rocket that can be seen, and bomblets smaller than it", () => {
    const tall = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).y;
    expect(tall(buildRigRocket())).toBeGreaterThan(1.5);
    expect(tall(buildBomblet())).toBeLessThan(1);
  });
});
