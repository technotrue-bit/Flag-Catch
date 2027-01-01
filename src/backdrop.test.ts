import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import { cloudOver, farAir, farLight, farSea, horizonDip, paintBackdrop, Painter, range, sunOn, type BackdropInput } from "./backdrop";
import { type Daytime, lightFor } from "./daytime";
import { BEND } from "./globe";
import { mulberry32 } from "./rng";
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

const HOURS: readonly Daytime[] = ["morning", "day", "sunset", "night"];
const bright = (c: { r: number; g: number; b: number }) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
/** How warm a color is: its red against its blue, whatever its brightness. */
const warmth = (c: { r: number; b: number }) => c.r / Math.max(1e-6, c.b);
/** The sun's own bearing, in radians. */
const SUN_AZ = Math.atan2(SUN_DIR.x, SUN_DIR.z);

describe("light on the far mountains", () => {
  it("falls where the sun stands: a slope turned to it is bright, one turned away is not", () => {
    for (let d = 0; d < 360; d += 15) {
      const az = SUN_AZ + (d * Math.PI) / 180;
      // Which way to screen right of facing you the sun shines from, for something at this bearing.
      const sun = Math.atan2(-Math.cos(az) * SUN_DIR.x + Math.sin(az) * SUN_DIR.z, -(Math.sin(az) * SUN_DIR.x + Math.cos(az) * SUN_DIR.z));
      const toward = sunOn(az, sun, 0.7);
      expect(toward, `${d} toward`).toBeGreaterThan(0.95);
      expect(sunOn(az, sun + Math.PI, 0.7), `${d} away`).toBeLessThan(0.05);
      expect(sunOn(az, sun + 0.6, 0.7), `${d} between`).toBeLessThan(toward);
    }
  });

  it("warms the sunny side and leaves the shade cool and deep, at every hour, on every map", () => {
    for (const w of WORLDS)
      for (const time of HOURS) {
        const P = lightFor(w.palette, time).palette;
        const light = farLight(P, time, 0);
        for (const c of [new THREE.Color("#6f93b0"), new THREE.Color("#6aa35a"), new THREE.Color("#b8603e")]) {
          const sunny = light(c, 1);
          const shade = light(c, 0);
          expect(bright(sunny), `${w.id} ${time} bright`).toBeGreaterThan(bright(shade) * 1.9);
          // (The moon is no gold sun.)
          if (time !== "night") expect(warmth(sunny), `${w.id} ${time} warm`).toBeGreaterThan(warmth(shade) * 1.5);
          // It keeps its own color through the air, which turns everything out of the sun blue.
          expect(sunny.sun).toBeGreaterThan(0.6);
          expect(shade.sun).toBe(0);
        }
      }
  });

  it("gives every mountain a sunny side and a shaded one, wherever it stands from the sun", () => {
    const P = lightFor(WORLDS[0].palette, "day").palette;
    // (Looking right into the sun there's only shade to see, and the haze glows in front of it.)
    for (let d = 40; d <= 320; d += 20) {
      const p = new Painter();
      p.light = farLight(P, "day", 0);
      for (let i = 0; i < 4; i++) range(p, mulberry32(5 + d + i), { az: (SUN_AZ * 180) / Math.PI + d, width: 60, low: 4, high: 7, dist: 0, haze: 0.4, color: new THREE.Color("#6f93b0") });
      const geo = p.build();
      const at = geo.getAttribute("position").array;
      let sunny = 0;
      let all = 0;
      for (let i = 0; i < at.length; i += 9) {
        // Each triangle by its size, and how sunlit it is.
        const size = Math.abs((at[i + 3] - at[i]) * (at[i + 7] - at[i + 1]) - (at[i + 6] - at[i]) * (at[i + 4] - at[i + 1]));
        all += size;
        if ((at[i + 2] + at[i + 5] + at[i + 8]) / 3 > 0.3) sunny += size;
      }
      expect(sunny / all, `${d} degrees from the sun`).toBeGreaterThan(0.15);
      expect(sunny / all, `${d} degrees from the sun`).toBeLessThan(0.85);
      geo.dispose();
    }
  });

  it("is softer and greyer under cloud, where there's no sun to be gold", () => {
    const P = lightFor(WORLDS[0].palette, "day").palette;
    const c = new THREE.Color("#6f93b0");
    const split = (cloud: number) => bright(farLight(P, "day", cloud)(c, 1)) / bright(farLight(P, "day", cloud)(c, 0));
    expect(split(1)).toBeLessThan(split(0) * 0.8);
    expect(split(1)).toBeGreaterThan(1.2);
    expect(warmth(farLight(P, "day", 1)(c, 1))).toBeLessThan(warmth(farLight(P, "day", 0)(c, 1)) * 0.6);
    const world = (id: string) => WORLDS.find((w) => w.id === id)!;
    expect(cloudOver(world("storm"), 0)).toBe(1);
    expect(cloudOver(world("home"), 0.4)).toBe(1);
    expect(cloudOver(world("home"), 0)).toBe(0);
  });

  it("lets a little of the air into sunny grass, which goes neon without it, and less into rock", () => {
    const light = farLight(lightFor(WORLDS[0].palette, "day").palette, "day", 0);
    const grass = light(new THREE.Color("#6aa35a"), 1).sun!;
    expect(grass).toBeLessThan(0.82);
    expect(grass).toBeGreaterThan(0.6);
    expect(light(new THREE.Color("#6f93b0"), 1).sun!).toBeGreaterThan(0.9);
  });

  it("leaves sunny snow a warm white, never yellow", () => {
    for (const w of WORLDS)
      for (const time of ["morning", "day", "sunset"] as const) {
        const snow = farLight(lightFor(w.palette, time).palette, time, 0)(new THREE.Color("#eef6ff"), 1);
        expect(Math.max(snow.r, snow.g, snow.b), `${w.id} ${time}`).toBeLessThanOrEqual(1.0001);
        expect(snow.r, `${w.id} ${time}`).toBeGreaterThanOrEqual(snow.g);
        expect(snow.g, `${w.id} ${time}`).toBeGreaterThanOrEqual(snow.b);
        // (A lemon has hardly any blue in it, and as much green as red.)
        expect(snow.b, `${w.id} ${time}`).toBeGreaterThan(0.55);
        expect(snow.g, `${w.id} ${time}`).toBeLessThan(0.96);
      }
  });
});

describe("the air between you and the mountains", () => {
  it("steps lighter ridge by ridge, from the near hills to the faint far peaks", () => {
    for (const w of WORLDS) {
      const geo = paintBackdrop(input(w.id)).build();
      const a = geo.getAttribute("aAnchor").array;
      // How hazy each distance is at its clearest (up out of the mist in its valleys).
      const by = new Map<number, number>();
      for (let i = 0; i < a.length; i += 4) if (a[i + 1] >= 3500) by.set(a[i + 1], Math.min(by.get(a[i + 1]) ?? 1, a[i + 3]));
      const steps = [...by].sort((m, n) => m[0] - n[0]).map(([, haze]) => haze);
      expect(steps.length, w.id).toBeGreaterThan(1);
      for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1], `${w.id} step ${i}`).toBeGreaterThan(0.08);
      geo.dispose();
    }
  });

  it("is deeper than a bright sky and paler than a dark one, so dark animals show up on it at night, in rain and over lava", () => {
    for (const w of WORLDS)
      for (const time of HOURS) {
        const P = lightFor(w.palette, time).palette;
        const sky = bright(new THREE.Color(P.skyHorizon));
        const k = bright(farAir(P, time, cloudOver(w, 0)).shade) / sky;
        if (sky > 0.55) expect(k, `${w.id} ${time}`).toBeLessThan(0.95);
        if (sky < 0.3) expect(k, `${w.id} ${time}`).toBeGreaterThan(1.05);
        // (It used to be two and a half times as bright as a night sky: the farthest peaks glowed.)
        expect(k, `${w.id} ${time}`).toBeGreaterThan(0.5);
        expect(k, `${w.id} ${time}`).toBeLessThan(1.8);
      }
  });

  it("is lit where the slope behind it is, so sunny peaks stay warm however far off they are", () => {
    for (const w of WORLDS)
      for (const time of HOURS) {
        const { shade, lit } = farAir(lightFor(w.palette, time).palette, time, 0);
        const k = bright(lit) / bright(shade);
        expect(k, `${w.id} ${time}`).toBeGreaterThan(1.05);
        expect(k, `${w.id} ${time}`).toBeLessThan(2.5);
        // By day it's gold or peach outright, not grey; the moon is no gold sun.
        if (time !== "night") expect(warmth(lit), `${w.id} ${time}`).toBeGreaterThan(1.3);
      }
  });

  it("stands light on a deeper sea, so there's a horizon to see, at every hour on every map with water", () => {
    for (const w of WORLDS) {
      if (w.liquid === "lava") continue;
      for (const time of HOURS) {
        const P = lightFor(w.palette, time).palette;
        const haze = farAir(P, time, cloudOver(w, 0)).shade;
        const sea = new THREE.Color(farSea(P));
        expect(bright(sea), `${w.id} ${time}`).toBeLessThan(bright(haze) * 0.8);
      }
    }
  });
});
