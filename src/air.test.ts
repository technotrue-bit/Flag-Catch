import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ATMO3, ATMO4, SUN_DIR, airHue, atmosphereFor, cloudShade, installAtmosphere, setAtmosphere } from "./atmos";
import { lightFor, mixHex } from "./daytime";
import { groundRamp } from "./groundpaint";
import { mulberry32 } from "./rng";
import { CLOUD_COOL, GRASS_THROUGH, GROUND_LEVEL, GROUND_RELIEF, LEAF_DEEP, LEAF_SIDE, LEAF_THROUGH, LEAF_TOP, RAMP_DARK, SHADE_SIDE, SHADE_SIDE_ACTOR, installShade, leafLit, shadeToon, standOut } from "./shade";
import { buildSkyDome, buildSunbeams, skyLookFor } from "./sky";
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
    // Drawn straight to the screen, three.js adds the fog in the screen's own colors: the haze has to match.
    setAtmosphere(atmosphereFor("day", 0, false, false, false), 1, 0, "#7cc4f2", "#fff4e0", true);
    expect(ATMO4.y).toBeCloseTo(1, 2);
    expect(ATMO4.w).toBeCloseTo(0xe0 / 255, 2);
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

describe("cloud shadows", () => {
  /** Shade at spots spread over what a ground-level view shows: 4 to 38 m ahead, more of them near. */
  const view = (x: number, z: number, facing: number, t = 0) =>
    Array.from({ length: 140 }, (_, i) => {
      const r = 4 * (38 / 4) ** ((i * 0.618034) % 1);
      const a = facing + 1.5 * (((i * 0.381966) % 1) - 0.5);
      return cloudShade(x + r * Math.cos(a), z + r * Math.sin(a), t, 1.5, 0.3);
    });
  const share = (v: number[], of: (s: number) => boolean) => v.filter(of).length / v.length;

  it("puts open sun and clear shade into most views, and leaves hardly any without shade", () => {
    const rng = mulberry32(9);
    let both = 0;
    let none = 0;
    for (let i = 0; i < 400; i++) {
      const v = view((rng() - 0.5) * 300, (rng() - 0.5) * 600, rng() * Math.PI * 2);
      if (share(v, (s) => s < 0.2) >= 0.2 && share(v, (s) => s > 0.6) >= 0.2) both++;
      if (share(v, (s) => s > 0.6) < 0.05) none++;
    }
    // The old pattern, in patches as wide as the view: 22% and 54%.
    expect(both / 400).toBeGreaterThan(0.5);
    expect(none / 400).toBeLessThan(0.2);
  });

  it("opens a match in the same light for both teams: sun round them, half shade over the hill ahead, mostly sun beyond", () => {
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    // Spots round a base (0, 126 or -126), over the hill in front of it, and beyond.
    const spots = (at: (a: number, b: number) => [number, number]) => Array.from({ length: 160 }, (_, i) => at((i * 0.618034) % 1, (i * 0.381966) % 1));
    const zones: Array<[string, Array<[number, number]>, number, number]> = [
      ["base", spots((a, b) => [12 * Math.sqrt(a) * Math.cos(b * 6.2832), 12 * Math.sqrt(a) * Math.sin(b * 6.2832)]), 0, 0.3],
      ["hill", spots((a, b) => [28 * (a - 0.5), -11 - 15 * b]), 0.25, 0.65],
      ["beyond", spots((a, b) => [40 * (a - 0.5), -27 - 16 * b]), 0, 0.35],
    ];
    for (const [name, zone, least, most] of zones) {
      let apart = 0;
      for (const t of [0, 2, 4, 6, 8]) {
        const [blue, red] = [1, -1].map((side) => mean(zone.map(([x, z]) => cloudShade(side * x, side * (126 + z), t, 1.5, 0.3))));
        for (const s of [blue, red]) {
          expect(s, `${name}, ${t} s`).toBeGreaterThanOrEqual(least);
          expect(s, `${name}, ${t} s`).toBeLessThan(most);
        }
        expect(Math.abs(blue - red), `${name}, ${t} s`).toBeLessThan(0.16);
        apart += (blue - red) / 5;
      }
      // And over the opening as a whole, neither side has more shade than the other.
      expect(Math.abs(apart), name).toBeLessThan(0.1);
    }
  });

  it("joins up with itself, so there is no seam", () => {
    for (let i = 0; i < 50; i++) {
      expect(cloudShade(i * 3.7 + 190, i * 5.3 - 380, 0)).toBeCloseTo(cloudShade(i * 3.7, i * 5.3, 0), 6);
      // Soft everywhere, across the edges of the tile too: from sun to full shade takes several meters.
      expect(Math.abs(cloudShade(i * 7.7 + 0.5, 135, 0) - cloudShade(i * 7.7, 135, 0))).toBeLessThan(0.18);
    }
  });

  it("is one map for every material, not a copy each", () => {
    installAtmosphere();
    const toon = THREE.ShaderLib.toon.uniforms as Record<string, THREE.IUniform>;
    expect(THREE.UniformsUtils.clone(toon).fogCloudMap.value).toBe(toon.fogCloudMap.value);
  });

  it("takes only some of the sunlight, and cools its shade only part of the way, so grass under a cloud stays green", () => {
    installShade();
    const begin = THREE.ShaderChunk.lights_fragment_begin;
    const at = begin.indexOf("directLight.color *= 1.0 - fcCloud;");
    expect(at).toBeGreaterThan(begin.indexOf("getDirectionalLightInfo"));
    // After the shade's color is worked out from cast shadows, and before the light is added up.
    expect(at).toBeGreaterThan(begin.lastIndexOf("fcLit = "));
    expect(at).toBeLessThan(begin.indexOf("RE_Direct(", at));
    expect(CLOUD_COOL).toBeLessThan(0.5);
    // At its darkest it leaves well over a cast shadow's light, and still takes enough for the sun to pool between clouds.
    const day = atmosphereFor("day", 0, false, false, false).cloudShadow;
    expect(day).toBeGreaterThan(0.4);
    expect(day).toBeLessThan(0.65);
    // Not in the fog step, where Normal and High would darken by different amounts.
    expect(THREE.ShaderChunk.fog_fragment).not.toContain("fogCloud(");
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

  it("leans gentle slopes well over, and steep ones hardly at all, so hills are shaped but never go black", () => {
    // The same sum as the shader's: how far a slope of so many degrees leans for the light.
    const lean = (deg: number) => {
      const tilt = Math.sin((deg * Math.PI) / 180);
      return (Math.atan2((tilt * GROUND_RELIEF) / (1 + (GROUND_RELIEF - 1) * tilt), Math.cos((deg * Math.PI) / 180)) * 180) / Math.PI;
    };
    expect(lean(0)).toBe(0);
    expect(lean(3)).toBeGreaterThan(2 * 3);
    expect(lean(35) / 35).toBeLessThan(lean(3) / 3 / 1.6);
    for (let d = 1; d <= 60; d++) expect(lean(d)).toBeGreaterThan(lean(d - 1));
    installShade();
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain(GROUND_RELIEF.toFixed(2));
  });

  it("rolls a tree's crown softly from a sunlit top to a deep underside", () => {
    const mat = new THREE.MeshToonMaterial();
    mat.defines = { FC_SHADE: "" };
    expect(leafLit(mat)).toBe(mat);
    expect(mat.defines).toEqual({ FC_SHADE: "", FC_LEAF: "" });
    // Brighter than flat ground where it faces the sun, and far darker beneath and on the far side.
    expect(LEAF_TOP).toBeGreaterThan(1);
    expect(LEAF_SIDE).toBeLessThan(0.3);
    expect(LEAF_DEEP).toBeLessThan(0.3);
    installShade();
    // The sun's direction is worked out once, whatever kind of surface it is: declared by one of the two chunks, never both.
    const declared = (defines: string[]) => {
      let out = "";
      const open: boolean[] = [];
      for (const line of `${THREE.ShaderChunk.gradientmap_pars_fragment}\n${THREE.ShaderChunk.lights_pars_begin}`.split("\n")) {
        const t = line.trim();
        const is = (name: string) => defines.includes(name);
        if (/^#if/.test(t)) {
          const test = t.replace(/^#ifdef (\w+)/, "defined( $1 )").replace(/^#ifndef (\w+)/, "!defined( $1 )").replace(/^#if /, "");
          const known = /^[!\s|&()]*(defined\( FC_\w+ \)[!\s|&()]*)+$/.test(test);
          open.push(!known || test.split("||").some((any) => any.split("&&").every((one) => is(/FC_\w+/.exec(one)![0]) !== one.includes("!"))));
        } else if (/^#endif/.test(t)) open.pop();
        else if (open.every(Boolean)) out += `${t}\n`;
      }
      return out.split("vec3 fcSunView;").length - 1;
    };
    for (const kind of [[], ["FC_GROUND"], ["FC_LEAF"], ["FC_ACTOR"]]) expect(declared(kind), kind.join()).toBe(1);
  });

  it("makes a gift stand out without changing what else is made of the same stuff", () => {
    const shared = new THREE.MeshToonMaterial({ color: "#ff6b9a" });
    const a = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), shared));
    const b = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), shared));
    standOut(a);
    standOut(b);
    const twin = (a.children[0] as THREE.Mesh).material as THREE.Material;
    expect(twin.defines).toHaveProperty("FC_ACTOR");
    // It keeps the sun under a cloud.
    expect(twin.defines).toHaveProperty("FC_GIFT");
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain("!defined( FC_GIFT )");
    expect(shared.defines ?? {}).not.toHaveProperty("FC_ACTOR");
    // Every gift shares the one twin, so they still draw alike.
    expect((b.children[0] as THREE.Mesh).material).toBe(twin);
  });

  it("comes from the side of the line between the bases, so neither team attacks into the sun", () => {
    expect(Math.abs(SUN_DIR.z / Math.hypot(SUN_DIR.x, SUN_DIR.z))).toBeLessThan(0.2);
  });

  it("glows under the sun by day, and not at night, in rain or over lava", () => {
    for (const time of ["morning", "day", "sunset"] as const) expect(skyLookFor(time, 0, false).sunward, time).toBeGreaterThan(0.3);
    expect(skyLookFor("night", 0, false).sunward).toBe(0);
    expect(skyLookFor("day", 0.6, false).sunward).toBe(0);
    expect(skyLookFor("day", 0, true).sunward).toBe(0);
  });

  it("is a pale patch behind rain clouds, not gold over grey, which is brown", () => {
    const P = lightFor(WORLDS[0].palette, "day").palette;
    const spread = (rain: number) => {
      const c = ((buildSkyDome(P, skyLookFor("day", rain, false)).material as THREE.ShaderMaterial).uniforms.uSun.value as THREE.Color).clone();
      return (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / Math.max(c.r, c.g, c.b);
    };
    expect(spread(0.6)).toBeLessThan(0.6 * spread(0));
  });

  it("comes through leaves and grass when you look toward it, and as little for either team on the way to the other's base", () => {
    installShade();
    const end = THREE.ShaderChunk.lights_fragment_end;
    // Leaves and grass alone: an animal lit from behind would sink into a bright sky.
    expect(end).toMatch(/#if defined\( FC_LEAF \) \|\| defined\( FC_GROUND \)[\s\S]*fcSunHere \* BRDF_Lambert/);
    expect(GRASS_THROUGH).toBeLessThan(LEAF_THROUGH);
    // The same sum as the shader's, at an edge seen side on.
    const through = (x: number, z: number) => Math.max(0, (x * SUN_DIR.x + z * SUN_DIR.z) / Math.hypot(x, z)) ** 2 * LEAF_THROUGH;
    expect(through(-1, 0)).toBeGreaterThan(1);
    expect(through(0, -1)).toBeLessThan(0.03);
    expect(through(0, 1)).toBeLessThan(0.03);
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
