import { describe, expect, it } from "vitest";
import { type Plane, SideAim, groundAlong } from "./sideaim";
import { snipeMount, tune } from "./sim";

const flat = () => 0;
const plane = (): Plane => ({ x: 0, y: 13, z: 0, heading: 0.4 });
/** Flies on straight for a step at the speed it snipes at. */
const on = (p: Plane) => {
  p.x += Math.sin(p.heading) * 6.3 / 60;
  p.z += Math.cos(p.heading) * 6.3 / 60;
};

describe("aiming the Night Bat's side gun", () => {
  it("starts looking down at the ground out of the side it's told", () => {
    for (const side of [1, -1] as const) {
      const p = { ...plane(), y: 13 - tune.snipeRise };
      const aim = new SideAim();
      aim.start(p, side, flat);
      // Its left is (cos, -sin) of its heading.
      const out = aim.x * Math.cos(p.heading) - aim.z * Math.sin(p.heading);
      expect(Math.sign(out)).toBe(side);
      expect(Math.abs(out)).toBeGreaterThan(8);
      expect(aim.y).toBeCloseTo(0, 1);
    }
  });

  it("stays on the place it's aimed at as the bomber flies past, till the gun can't swing further", () => {
    const p = plane();
    const aim = new SideAim();
    aim.start(p, 1, flat);
    const [x, z] = [aim.x, aim.z];
    for (let i = 0; i < 120; i++) {
      const [yaw, pitch] = aim.step(p, 0, 0, 1 / 60, flat);
      expect([aim.x, aim.z]).toEqual([x, z]);
      // Pointed that way, it hits that place.
      const [mx, my, mz] = snipeMount(p, p.heading, 1);
      const [gx, , gz] = groundAlong(mx, my, mz, yaw, pitch, flat);
      expect(Math.hypot(gx - x, gz - z)).toBeLessThan(0.1);
      on(p);
    }
    for (let i = 0; i < 300; i++) {
      aim.step(p, 0, 0, 1 / 60, flat);
      on(p);
    }
    // Long past, it has slid along with the bomber.
    const [yaw] = aim.step(p, 0, 0, 1 / 60, flat);
    expect(yaw - p.heading - Math.PI / 2).toBeCloseTo(tune.snipeArc, 3);
    expect(Math.hypot(aim.x - p.x, aim.z - p.z)).toBeLessThan(40);
  });

  it("goes where the stick pushes it: right is right, up is further off, a light touch is slow", () => {
    const moved = (sx: number, sy: number) => {
      const p = plane();
      const aim = new SideAim();
      aim.start(p, 1, flat);
      const [yaw0, pitch0] = aim.step(p, 0, 0, 1 / 60, flat);
      let [yaw, pitch] = [yaw0, pitch0];
      for (let i = 0; i < 20; i++) [yaw, pitch] = aim.step(p, sx, sy, 1 / 60, flat);
      return [yaw - yaw0, pitch - pitch0];
    };
    // Turning right takes a heading down.
    expect(moved(1, 0)[0]).toBeLessThan(-0.2);
    expect(moved(-1, 0)[0]).toBeGreaterThan(0.2);
    expect(moved(0, 1)[1]).toBeGreaterThan(0.15);
    expect(moved(0, -1)[1]).toBeLessThan(-0.15);
    expect(Math.abs(moved(0.4, 0)[0])).toBeLessThan(Math.abs(moved(1, 0)[0]) * 0.35);
    expect(moved(0.05, 0.05).map((v) => Math.abs(v) < 1e-9)).toEqual([true, true]);
  });

  it("never looks up at the sky", () => {
    const p = plane();
    const aim = new SideAim();
    aim.start(p, -1, flat);
    let pitch = 0;
    for (let i = 0; i < 200; i++) [, pitch] = aim.step(p, 0, 1, 1 / 60, flat);
    expect(pitch).toBeCloseTo(-tune.snipeShallow, 5);
  });
});
