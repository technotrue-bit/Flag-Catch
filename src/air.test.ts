import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ATMO3, airHue, atmosphereFor, installAtmosphere, setAtmosphere } from "./atmos";
import { lightFor, mixHex } from "./daytime";
import { shadeToon } from "./shade";
import { WORLDS } from "./worlds";

const bright = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
const air = (world: number, time: "morning" | "day" | "sunset" | "night") => {
  const P = lightFor(WORLDS[world].palette, time).palette;
  return airHue(mixHex(P.fog, P.skyTop, 0.5));
};

describe("the far air", () => {
  it("is blue at midday on Home Isle and warm at sunset", () => {
    const noon = air(0, "day");
    expect(noon.b).toBeGreaterThan(noon.g);
    expect(noon.g).toBeGreaterThan(noon.r);
    const dusk = air(0, "sunset");
    expect(dusk.r).toBeGreaterThan(dusk.g);
  });

  it("changes hue, not brightness, and is never garish, in every world at every hour", () => {
    WORLDS.forEach((_, i) => {
      for (const time of ["morning", "day", "sunset", "night"] as const) {
        const c = air(i, time);
        expect(bright(c)).toBeCloseTo(1, 5);
        expect(Math.max(c.r, c.g, c.b)).toBeLessThanOrEqual(1.6 + 1e-6);
      }
    });
  });

  it("reaches the shaders with the rest of the air", () => {
    setAtmosphere(atmosphereFor("day", 0, false, false, false), 1, 0, "#7cc4f2");
    const c = airHue("#7cc4f2");
    expect([ATMO3.y, ATMO3.z, ATMO3.w]).toEqual([c.r, c.g, c.b]);
    expect(ATMO3.x).toBeGreaterThan(0);
  });

  it("holds back from animals and their rides, so a rival across the meadow stands out", () => {
    installAtmosphere();
    const mat = new THREE.MeshToonMaterial();
    shadeToon(mat, null);
    expect(mat.defines).toHaveProperty("FC_ACTOR");
    const fog = THREE.ShaderChunk.fog_fragment;
    expect(fog).toMatch(/#ifdef FC_ACTOR[\s\S]*fogDrain \*= 0\.\d+;[\s\S]*fogHaze \*= 0\.\d+;[\s\S]*#endif/);
  });
});
