import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { type AnimalRig, BIKE, buildAnimal } from "./critters";
import { MotoBody, type MotoMoment, motoPose } from "./motopose";
import { TEAMS } from "./palette";

const BLUE = TEAMS[0].color;
const STILL: MotoMoment = { heading: 0, speed: 0, dual: false, reloadT: 0, reload: 1, hover: false, bomb: null, bombed: 0, limp: false, t: 0 };

/** The panther after `seconds` of `moment`, facing `heading`, with these shots just fired (hand, yaw). */
function posed(moment: Partial<MotoMoment>, shots: Array<[number, number]> = [], seconds = 1): { rig: AnimalRig; b: MotoBody } {
  const rig = buildAnimal("panther", BLUE);
  const b = new MotoBody();
  const m = { ...STILL, ...moment };
  for (let i = 0; i < seconds * 60; i++) {
    if (i % 12 === 11) for (const [hand, yaw] of shots) b.shot(hand, yaw);
    b.step({ ...m, t: i / 60 }, 1 / 60);
  }
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  motoPose(rig, b, m.heading, 1);
  rig.root.rotation.y = m.heading;
  rig.root.updateMatrixWorld(true);
  return { rig, b };
}
const paw = (rig: AnimalRig, s: 1 | -1) => (s > 0 ? rig.moto!.armL : rig.moto!.armR).localToWorld(new THREE.Vector3(0, 0, BIKE.reach));
const points = (o: THREE.Object3D) => new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);

describe("the Dash Panther on its motorcycle", () => {
  it("rides with both paws on the grips, its pistols and bomb put away", () => {
    for (const speed of [4, 16]) {
      const { rig } = posed({ speed });
      for (const s of [1, -1] as const) {
        const at = paw(rig, s);
        expect(at.distanceTo(new THREE.Vector3(s * BIKE.grip[0], BIKE.grip[1] + 0.06, BIKE.grip[2]))).toBeLessThan(0.12);
      }
      const { gunL, gunR, bomb, glow } = rig.moto!;
      expect([gunL, gunR, bomb, glow].map((o) => o.visible)).toEqual([false, false, false, false]);
    }
  });

  it("tucks in at speed and sits up when it stops, with both pistols out", () => {
    const [fast, still] = [posed({ speed: 16 }), posed({ dual: true })];
    expect(fast.rig.moto!.rider.rotation.x).toBeGreaterThan(still.rig.moto!.rider.rotation.x + 0.4);
    expect(fast.rig.head.position.y).toBeLessThan(still.rig.head.position.y - 0.1);
    expect([still.rig.moto!.gunL.visible, still.rig.moto!.gunR.visible]).toEqual([true, true]);
  });

  it("riding, it leans out to the side it's shooting and levels that pistol at them", () => {
    for (const s of [1, -1] as const) {
      const { rig } = posed({ speed: 14, heading: 0.7 }, [[s, 0.7 + s * 1.1]]);
      // Left is +x, and going down on the left is a turn below 0.
      expect(Math.sign(rig.body.rotation.z)).toBe(-s);
      expect(Math.sign(rig.head.position.x)).toBe(s);
      const [out, off] = s > 0 ? [rig.moto!.gunL, rig.moto!.gunR] : [rig.moto!.gunR, rig.moto!.gunL];
      expect([out.visible, off.visible]).toEqual([true, false]);
      const way = points(s > 0 ? rig.moto!.armL : rig.moto!.armR);
      expect(Math.abs(Math.atan2(Math.sin(Math.atan2(way.x, way.z) - (0.7 + s * 1.1)), Math.cos(Math.atan2(way.x, way.z) - (0.7 + s * 1.1))))).toBeLessThan(0.25);
    }
  });

  it("standing still, each pistol points at a rival of its own", () => {
    const { rig } = posed({ dual: true }, [[1, 2], [-1, -1.2]]);
    const [l, r] = [points(rig.moto!.armL), points(rig.moto!.armR)];
    expect(Math.atan2(l.x, l.z)).toBeCloseTo(2, 0);
    expect(Math.atan2(r.x, r.z)).toBeCloseTo(-1.2, 0);
  });

  it("over water its wheels fold flat under it and light up, clear of the surface; on land they stand again", () => {
    const wet = posed({ speed: 12, hover: true }).rig;
    const dry = posed({ speed: 12 }).rig;
    const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
    for (let i = 0; i < 2; i++) {
      const [flat, up] = [box(wet.wheels[i]), box(dry.wheels[i])];
      expect(flat.max.x - flat.min.x).toBeGreaterThan(BIKE.wheel * 1.8);
      expect(flat.max.y - flat.min.y).toBeLessThan(BIKE.wheel * 1.4);
      expect(flat.min.y).toBeGreaterThan(0.05);
      expect(up.max.y - up.min.y).toBeGreaterThan(BIKE.wheel * 1.8);
      expect(up.min.y).toBeLessThan(0.06);
    }
    expect([wet.moto!.glow.visible, dry.moto!.glow.visible]).toEqual([true, false]);
  });

  it("holds the sticky bomb out at whoever it's beside, in the paw on that side", () => {
    for (const s of [1, -1] as const) {
      const { rig } = posed({ speed: 10, bomb: s * 1.5, bombed: 0.5 });
      expect(rig.moto!.bomb.visible).toBe(true);
      expect(rig.moto!.bomb.parent).toBe(s > 0 ? rig.moto!.armL : rig.moto!.armR);
      const at = rig.moto!.bomb.getWorldPosition(new THREE.Vector3());
      expect(at.x * s).toBeGreaterThan(0.6);
    }
  });

  it("the crowd far off doesn't show what's put away", () => {
    const { far } = buildAnimal("panther", BLUE);
    far.computeBoundingBox();
    const b = far.boundingBox!;
    // On its wheels, on the ground, about three meters long.
    expect(b.min.y).toBeGreaterThan(-0.06);
    expect(b.min.y).toBeLessThan(0.06);
    expect(b.max.z - b.min.z).toBeGreaterThan(2.6);
    expect(b.max.z - b.min.z).toBeLessThan(3.3);
  });
});
