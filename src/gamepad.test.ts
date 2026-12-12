import { describe, expect, it } from "vitest";
import { padLabel } from "./binds";
import { type PadLike, hatDir, layoutFor, padInfo, radialDeadzone, readPad, styleFor } from "./gamepad";

const pad = (id: string, mapping: string, axes: number[], buttons: number): PadLike => ({
  id,
  mapping,
  axes,
  buttons: Array.from({ length: buttons }, () => ({ pressed: false, value: 0 })),
});
const press = (gp: PadLike, i: number, value = 1) => {
  (gp.buttons as Array<{ pressed: boolean; value: number }>)[i] = { pressed: value > 0.5, value };
};

describe("controller families", () => {
  const cases: Array<[string, string, string]> = [
    ["Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", "xbox", "Xbox controller"],
    ["Xbox 360 Controller (XInput STANDARD GAMEPAD)", "xbox", "Xbox controller"],
    ["Xbox Wireless Controller Extended Gamepad", "xbox", "Xbox controller"],
    ["DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", "playstation", "DualSense"],
    ["054c-0ce6-DualSense Wireless Controller", "playstation", "DualSense"],
    ["DUALSHOCK 4 Wireless Controller Extended Gamepad", "playstation", "DualShock"],
    ["Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)", "playstation", "DualShock"],
    ["054c-05c4-Wireless Controller", "playstation", "DualShock"],
    ["Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", "nintendo", "Switch Pro Controller"],
    ["Pro Controller Extended Gamepad", "nintendo", "Switch Pro Controller"],
    ["Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)", "nintendo", "Joy-Con"],
    ["Joy-Con (L) Extended Gamepad", "nintendo", "Joy-Con"],
    ["8BitDo Pro 2 (Vendor: 2dc8 Product: 6006)", "nintendo", "8BitDo controller"],
    ["Backbone One Extended Gamepad", "xbox", "Controller"],
    ["Razer Kishi V2 Extended Gamepad", "xbox", "Controller"],
    ["USB Gamepad (Vendor: 0079 Product: 0011)", "generic", "Controller"],
  ];
  for (const [id, style, name] of cases) {
    it(`knows ${id}`, () => {
      const info = padInfo(id);
      expect(info.style).toBe(style);
      expect(info.name).toBe(name);
    });
  }

  it("reads the USB numbers Chrome and Firefox give", () => {
    expect(padInfo("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)")).toMatchObject({ vendor: "045e", product: "0b13" });
    expect(padInfo("54c-ce6-DualSense Wireless Controller")).toMatchObject({ vendor: "054c", product: "0ce6", style: "playstation" });
    expect(padInfo("Pro Controller Extended Gamepad").vendor).toBeNull();
  });

  it("lets Settings pick the names", () => {
    expect(styleFor("auto", "playstation")).toBe("playstation");
    expect(styleFor("nintendo", "xbox")).toBe("nintendo");
  });

  it("names each family's buttons where they sit", () => {
    expect(padLabel(0)).toBe("A");
    expect(padLabel(0, "playstation")).toBe("✕");
    expect(padLabel(3, "playstation")).toBe("△");
    expect(padLabel(4, "playstation")).toBe("L1");
    // Nintendo's bottom button is B and the right one A: the other way round from Xbox.
    expect(padLabel(0, "nintendo")).toBe("B");
    expect(padLabel(1, "nintendo")).toBe("A");
    expect(padLabel(7, "nintendo")).toBe("ZR");
    expect(padLabel(30, "nintendo")).toBe("B30");
  });
});

describe("reading any pad", () => {
  it("leaves a standard pad as it is", () => {
    const gp = pad("Xbox Wireless Controller", "standard", [0.5, -0.25, 0.1, 0.9], 17);
    press(gp, 0);
    press(gp, 13);
    const f = readPad(gp, layoutFor(gp));
    expect(f.pressed[0]).toBe(true);
    expect(f.pressed[13]).toBe(true);
    expect([f.lx, f.ly, f.rx, f.ry]).toEqual([0.5, -0.25, 0.1, 0.9]);
  });

  it("puts a raw PlayStation pad's face buttons where they belong, its d-pad from the hat and its right stick past the triggers", () => {
    // Firefox on a Mac: axes 0/1 left stick, 2 right x, 3/4 L2/R2 (resting at -1), 5 right y; hat on 9.
    const rest = [0, 0, 0, -1, -1, 0, 0, 0, 0, 3.2857];
    const gp = pad("054c-05c4-Wireless Controller", "", [...rest], 14);
    const layout = layoutFor(gp, rest);
    expect(layout.right).toEqual([2, 5]);
    expect(layout.hat).toBe(9);
    press(gp, 1); // Cross
    (gp.axes as number[])[9] = -1; // hat up
    (gp.axes as number[])[5] = 0.8;
    const f = readPad(gp, layout);
    expect(f.pressed[0]).toBe(true);
    expect(f.pressed[2]).toBe(false);
    expect(f.pressed[12]).toBe(true);
    expect(f.ry).toBeCloseTo(0.8);
  });

  it("finds the right stick on Linux's order too (triggers on 2 and 5)", () => {
    const rest = [0, 0, -1, 0, 0, -1, 0, 0];
    const gp = pad("054c-09cc-Sony Interactive Entertainment Wireless Controller", "", [...rest], 13);
    const layout = layoutFor(gp, rest);
    expect(layout.right).toEqual([3, 4]);
    expect(layout.dpadAxes).toEqual([6, 7]);
    (gp.axes as number[])[6] = -1;
    (gp.axes as number[])[7] = 1;
    const f = readPad(gp, layout);
    expect(f.pressed[14]).toBe(true);
    expect(f.pressed[13]).toBe(true);
  });

  it("maps the common cheap USB pad's face buttons by position", () => {
    const gp = pad("USB Gamepad (Vendor: 0079 Product: 0006)", "", [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857], 12);
    const layout = layoutFor(gp);
    press(gp, 2); // its bottom button, printed "3"
    expect(readPad(gp, layout).pressed[0]).toBe(true);
  });

  it("reads a hat's eight steps and lets go outside them", () => {
    expect(hatDir(-1)).toEqual([0, 1]);
    expect(hatDir(-0.714)).toEqual([1, 1]);
    expect(hatDir(-0.428)).toEqual([1, 0]);
    expect(hatDir(0.142)).toEqual([0, -1]);
    expect(hatDir(0.714)).toEqual([-1, 0]);
    expect(hatDir(1)).toEqual([-1, 1]);
    expect(hatDir(3.2857)).toEqual([0, 0]);
    expect(hatDir(Number.NaN)).toEqual([0, 0]);
  });

  it("holds a trigger pulled until it's let well back, so it never chatters", () => {
    const gp = pad("Xbox Wireless Controller", "standard", [0, 0, 0, 0], 17);
    const layout = layoutFor(gp);
    press(gp, 7, 0.25);
    let f = readPad(gp, layout);
    expect(f.pressed[7]).toBe(false);
    press(gp, 7, 0.35);
    f = readPad(gp, layout, f.pressed);
    expect(f.pressed[7]).toBe(true);
    press(gp, 7, 0.2);
    f = readPad(gp, layout, f.pressed);
    expect(f.pressed[7]).toBe(true);
    press(gp, 7, 0.1);
    f = readPad(gp, layout, f.pressed);
    expect(f.pressed[7]).toBe(false);
  });

  it("gives sticks a round dead zone that starts soft and reaches full before the rim", () => {
    expect(radialDeadzone(0.1, 0.1, 0.17)).toEqual([0, 0]);
    const [x, y] = radialDeadzone(0.3, 0, 0.17);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(0.25);
    expect(y).toBe(0);
    const [fx, fy] = radialDeadzone(0.7, 0.7, 0.17);
    expect(Math.hypot(fx, fy)).toBeCloseTo(1);
    // Diagonals keep their direction.
    expect(fx).toBeCloseTo(fy);
  });
});
