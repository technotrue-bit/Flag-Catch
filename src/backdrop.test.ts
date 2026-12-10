import { describe, expect, it } from "vitest";
import { horizonDip, paintBackdrop, type BackdropInput } from "./backdrop";
import { BEND } from "./globe";
import { WORLDS } from "./worlds";

function input(id: string, over: Partial<BackdropInput> = {}): BackdropInput {
  const world = WORLDS.find((w) => w.id === id)!;
  return { world, palette: world.palette, time: "day", holiday: "none", rain: 0, level: "high", halfX: 50, halfZ: 114, ...over };
}

describe("the far world past the island", () => {
  it("stands on the sea's horizon, wherever the camera is", () => {
    for (const h of [1, 5, 14, 40]) expect(Math.tan(horizonDip(h))).toBeCloseTo(2 * Math.sqrt(h * BEND), 6);
    // Higher up, the horizon sinks further.
    expect(horizonDip(30)).toBeGreaterThan(horizonDip(5));
  });

  it("every map has its own, in one modest draw", () => {
    const seen = new Set<string>();
    for (const w of WORLDS) {
      const p = paintBackdrop(input(w.id));
      expect(p.triangles, w.id).toBeGreaterThan(400);
      // A few thousand triangles at most: a hair of a frame's million.
      expect(p.triangles, w.id).toBeLessThan(16000);
      const geo = p.build();
      for (const name of ["position", "aAnchor", "aCol", "aFx", "aPiv"]) {
        const a = geo.getAttribute(name).array as Float32Array;
        expect(a.every(Number.isFinite), `${w.id} ${name}`).toBe(true);
      }
      expect(geo.getAttribute("position").count % 3).toBe(0);
      seen.add(Array.from(geo.getAttribute("aCol").array).join());
      geo.dispose();
    }
    expect(seen.size).toBe(WORLDS.length);
  });

  it("is the same every time for the same match", () => {
    const a = paintBackdrop(input("harbor")).build();
    const b = paintBackdrop(input("harbor")).build();
    expect(Array.from(a.getAttribute("aAnchor").array)).toEqual(Array.from(b.getAttribute("aAnchor").array));
  });

  it("is lighter on Low graphics", () => {
    for (const id of ["home", "harbor", "lagoon"]) expect(paintBackdrop(input(id, { level: "low" })).triangles).toBeLessThan(paintBackdrop(input(id)).triangles);
  });

  it("snows at Christmas and brings out bats at a Halloween dusk", () => {
    expect(paintBackdrop(input("home", { holiday: "christmas" })).triangles).toBeGreaterThan(paintBackdrop(input("home")).triangles);
    const dusk = paintBackdrop(input("home", { holiday: "halloween", time: "sunset" })).build();
    const colors = Array.from(dusk.getAttribute("aCol").array);
    // Bats are near black: some corners are.
    let dark = 0;
    for (let i = 0; i < colors.length; i += 3) if (colors[i] + colors[i + 1] + colors[i + 2] < 0.1) dark++;
    expect(dark).toBeGreaterThan(0);
  });

  it("has lights for the night and puts no birds up in the dark", () => {
    const night = paintBackdrop(input("harbor", { time: "night" })).build();
    const fx = night.getAttribute("aFx").array;
    let lights = 0;
    for (let i = 0; i < fx.length; i += 4) if (fx[i] > 0.5) lights++;
    expect(lights).toBeGreaterThan(100);
    const flap = (t: BackdropInput["time"]) => {
      const a = paintBackdrop(input("home", { time: t })).build().getAttribute("aFx").array;
      let n = 0;
      for (let i = 1; i < a.length; i += 4) if (a[i] < 0) n++;
      return n;
    };
    expect(flap("day")).toBeGreaterThan(0);
    expect(flap("night")).toBe(0);
  });
});
