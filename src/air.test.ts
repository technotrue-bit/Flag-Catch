import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ATMO3, ATMO4, SUN_DIR, airHue, atmosphereFor, installAtmosphere, setAtmosphere } from "./atmos";
import { lightFor, mixHex } from "./daytime";
import { groundRamp } from "./groundpaint";
import { mulberry32 } from "./rng";
import { GROUND_LEVEL, RAMP_DARK, SHADE_SIDE, SHADE_SIDE_ACTOR, installShade, shadeToon } from "./shade";
import { buildSunbeams } from "./sky";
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

  it("glows with the bright clouds' light on a fair day, and not at night, in rain, in storms or over lava", () => {
    for (const time of ["morning", "day", "sunset"] as const) expect(atmosphereFor(time, 0, false, false, false).glow, time).toBeGreaterThan(0);
    expect(atmosphereFor("night", 0, false, false, false).glow ?? 0).toBe(0);
    expect(atmosphereFor("day", 0.6, false, false, false).glow).toBe(0);
    expect(atmosphereFor("day", 0, true, false, false).glow).toBe(0);
    expect(atmosphereFor("day", 0, false, true, false).glow).toBe(0);
    setAtmosphere(atmosphereFor("day", 0, false, false, false), 1, 0, "#7cc4f2", "#fff4e0");
    const c = new THREE.Color("#fff4e0");
    expect([ATMO4.y, ATMO4.z, ATMO4.w]).toEqual([c.r, c.g, c.b]);
    expect(ATMO4.x).toBeGreaterThan(0);
  });

  it("holds back from animals and their rides, so a rival across the meadow stands out", () => {
    installAtmosphere();
    const mat = new THREE.MeshToonMaterial();
    shadeToon(mat, null);
    expect(mat.defines).toHaveProperty("FC_ACTOR");
    const fog = THREE.ShaderChunk.fog_fragment;
    expect(fog).toMatch(/#ifdef FC_ACTOR[\s\S]*fogDrain \*= 0\.\d+;[\s\S]*fogVeil \*= 0\.\d+;[\s\S]*#endif/);
  });
});

describe("the light", () => {
  it("leaves a side turned from the sun in shade, softer on animals, and lets it through thin things", () => {
    installShade();
    const ramp = THREE.ShaderChunk.gradientmap_pars_fragment;
    expect(SHADE_SIDE).toBeLessThan(0.2);
    expect(SHADE_SIDE_ACTOR).toBeGreaterThan(SHADE_SIDE);
    expect(ramp.indexOf("DOUBLE_SIDED")).toBeLessThan(ramp.indexOf("FC_ACTOR"));
    expect(ramp).toContain(`mix( ${SHADE_SIDE.toFixed(3)}, 1.0, fcStep )`);
  });

  it("measures shade from the ramps' real darkest step", () => {
    // If the toon ramps change (models.ts and groundpaint.ts share their steps), RAMP_DARK has to follow.
    expect((groundRamp().image.data as Uint8Array)[0] / 255).toBeCloseTo(RAMP_DARK, 2);
  });

  it("shapes slopes by the sun's angle without changing how bright level ground is", () => {
    // What the ground's ramp (four steps, blended) gives level ground, run down to SHADE_SIDE as the shader does.
    const steps = groundRamp().image.data as Uint8Array;
    const at = (SUN_DIR.y * 0.5 + 0.5) * 4 - 0.5;
    const i = Math.floor(at);
    const ramp = (steps[i * 4] + (steps[(i + 1) * 4] - steps[i * 4]) * (at - i)) / 255;
    const level = SHADE_SIDE + (1 - SHADE_SIDE) * ((ramp - RAMP_DARK) / (1 - RAMP_DARK));
    expect(GROUND_LEVEL).toBeCloseTo(level, 1);
    installShade();
    expect(THREE.ShaderChunk.gradientmap_pars_fragment).toMatch(/#elif defined\( FC_GROUND \)[\s\S]*pow\(/);
  });

  it("comes from the side of the line between the bases, so neither team attacks into the sun", () => {
    expect(Math.abs(SUN_DIR.z / Math.hypot(SUN_DIR.x, SUN_DIR.z))).toBeLessThan(0.2);
  });

  it("puts every sunbeam in its own place, leaning toward the sun", () => {
    const { group } = buildSunbeams(mulberry32(47), 60, 80, () => 0, 0.1, "#ffffff");
    const spots = new Set<string>();
    const up = new THREE.Vector3();
    for (const beam of group.children) {
      expect(up.setFromMatrixColumn(beam.matrixWorld, 1).normalize().dot(SUN_DIR)).toBeCloseTo(1, 5);
      spots.add(`${beam.matrixWorld.elements[12].toFixed(2)},${beam.matrixWorld.elements[14].toFixed(2)}`);
    }
    expect(spots.size).toBe(group.children.length);
  });
});
