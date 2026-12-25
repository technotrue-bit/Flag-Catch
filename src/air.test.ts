import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ATMO3, ATMO4, SUN_DIR, airHue, atmosphereFor, cloudShade, installAtmosphere, setAtmosphere } from "./atmos";
import { lightFor, mixHex } from "./daytime";
import { groundRamp } from "./groundpaint";
import { mulberry32 } from "./rng";
import {
  ACTOR_SKY,
  ACTOR_SUN_WHITE,
  BLADES_NEAR,
  CLOUD_COOL,
  GRASS_THROUGH,
  GROUND_CREST,
  GROUND_LEVEL,
  GROUND_RELIEF,
  LEAF_DEEP,
  LEAF_SIDE,
  LEAF_THROUGH,
  LEAF_TOP,
  RAMP_DARK,
  SHADE_COOL_ACTOR,
  SHADE_SIDE,
  SHADE_SIDE_ACTOR,
  SHADE_WARM_ACTOR,
  SNOW_CREST,
  SWELL_TILT,
  installShade,
  landLight,
  leafLit,
  rollGround,
  shadeToon,
  standOut,
  swellSlope,
  tuftTint,
} from "./shade";
import { buildSkyDome, buildSunbeams, skyLookFor } from "./sky";
import { PLUSH_LIGHTS } from "./plush";
import { groundHeight, setWorld } from "./terrain";
import { WORLDS } from "./worlds";

/** Points spread evenly over a square, 0 to 1 each way. (Steps that add up to 1, like 0.618 and 0.382, all fall on one line.) */
const spread = (n: number): Array<[number, number]> => Array.from({ length: n }, (_, i) => [(i * 0.7548776662) % 1, (i * 0.569840291) % 1]);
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
    spread(140).map(([u, v]) => {
      const r = 4 * (38 / 4) ** u;
      const a = facing + 1.5 * (v - 0.5);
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

  it("opens a match in the same light for both teams: sun round them, more shade over the hill ahead, mostly sun beyond", () => {
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    // Spots round a base (0, 126 or -126), over the hill in front of it, and beyond.
    const spots = (at: (a: number, b: number) => [number, number]) => spread(160).map(([a, b]) => at(a, b));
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
        expect(Math.abs(blue - red), `${name}, ${t} s`).toBeLessThan(0.1);
        apart += (blue - red) / 5;
      }
      // And over the opening as a whole, neither side has more shade than the other.
      expect(Math.abs(apart), name).toBeLessThan(0.05);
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

describe("the light on animals and rides", () => {
  /** What lights the side of a coat that's turned from the sun, over its green: what gets round of the sun, and the sky's fill. */
  const inShade = (world: (typeof WORLDS)[number], own: readonly number[]) => {
    const day = lightFor(world.palette, "day");
    const [sun, sky, land] = [day.palette.sun, day.palette.hemiSky, day.palette.hemiGround].map((c) => new THREE.Color(c).toArray());
    const left = Number(/irradiance = mix\( vec3\( mix\( [\d.]+, ([\d.]+), plush \) \)/.exec(PLUSH_LIGHTS)![1]);
    const [r, g, b] = [0, 1, 2].map((i) => sun[i] * 2.5 * day.sunPower * left + ((sky[i] + land[i]) / 2) * 1.45 * day.fillPower * own[i] * ((ACTOR_SKY[0] + ACTOR_SKY[1]) / 2));
    return { r: r / g, b: b / g };
  };

  it("lights their shade with the sky, so a grey wolf's is cool and an orange lion's still warm", () => {
    for (const world of WORLDS) {
      const warm = inShade(world, SHADE_WARM_ACTOR);
      expect(warm.r, world.id).toBeGreaterThan(1.05);
      expect(warm.b, world.id).toBeLessThan(0.9);
      // Under an orange or a lava-lit sky, shade is warm on everything.
      if (["dunes", "lava", "bluffs", "timberlands"].includes(world.id)) continue;
      const cool = inShade(world, SHADE_COOL_ACTOR);
      expect(cool.r, world.id).toBeLessThan(0.95);
      expect(cool.b, world.id).toBeGreaterThan(1);
    }
  });

  it("shapes them from above: a back or a fender gets over twice the sky that what's under it does", () => {
    expect(ACTOR_SKY[1]).toBeGreaterThan(2 * ACTOR_SKY[0]);
  });

  it("puts as bright a sun on them as on the land, less yellow where the coat isn't warm or white", () => {
    installShade();
    const [cool, warm, white] = ACTOR_SUN_WHITE;
    expect(cool).toBeGreaterThan(3 * Math.max(warm, white));
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain("directLight.color = mix( directLight.color, vec3( dot( directLight.color, vec3( 0.2126, 0.7152, 0.0722 ) ) ),");
  });

  it("burns their edges when the light is behind them, and keeps the outline of one far off dark", () => {
    expect(PLUSH_LIGHTS).toMatch(/pow\( 1\.0 - nv, [\d.]+ \) \* into \* into/);
    // In the sun's light and in the sky's.
    expect(PLUSH_LIGHTS.split("( 1.0 - 0.75 * vInk )")).toHaveLength(3);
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

  it("rolls the land in soft swells, for the light alone, and leaves what is built flat", () => {
    const geo = new THREE.PlaneGeometry(120, 120, 60, 60).rotateX(-Math.PI / 2);
    const { position, normal } = geo.attributes;
    const before = Array.from(position.array);
    rollGround(geo, (i) => i >= 600);
    expect(Array.from(position.array)).toEqual(before);
    let tilt = 0;
    for (let i = 0; i < normal.count; i++) {
      const slope = Math.hypot(normal.getX(i), normal.getZ(i)) / normal.getY(i);
      if (i < 600) expect(slope).toBeCloseTo(0, 6);
      else tilt += slope ** 2 / (normal.count - 600);
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 5);
    }
    expect(Math.sqrt(tilt)).toBeCloseTo(SWELL_TILT, 1);
    // Nor what is steep enough to be painted as rock: rolled, a cliff would come out in grassy patches.
    const cliff = new THREE.PlaneGeometry(40, 40, 10, 10).rotateX(-0.9);
    const steep = Array.from(cliff.attributes.normal.array);
    rollGround(cliff, () => true);
    expect(Array.from(cliff.attributes.normal.array)).toEqual(steep);
  });

  it("starts both teams on land as sunlit as it was before it rolled, below a hill with sun and shade on it", () => {
    setWorld(WORLDS[0]);
    const swell = { x: 0, y: 0 };
    // Spots round where a team sets out, and over the hill in front of its base; the other team's are the same, turned about.
    const at = (x0: number, x1: number, z0: number, z1: number) => spread(300).map(([a, b]) => [x0 + (x1 - x0) * a, z0 + (z1 - z0) * b]);
    const light = (side: number, spots: number[][], rolled: boolean) =>
      spots.map(([sx, sz]) => {
        const [x, z] = [side * sx, side * sz];
        const h = groundHeight(x, z);
        if (rolled) swell.x = swell.y = 0;
        else swellSlope(x, z, swell);
        return landLight(x, z, (groundHeight(x + 0.6, z) - h) / 0.6 - swell.x, (groundHeight(x, z + 0.6) - h) / 0.6 - swell.y);
      });
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const range = (v: number[]) => Math.sqrt(mean(v.map((l) => (l - mean(v)) ** 2)));
    const start = at(1.6, 15.6, 117, 134);
    const hill = at(-14, 14, 100, 115);
    const more = [1, -1].map((side) => mean(light(side, start, true)) - mean(light(side, start, false)));
    for (const m of more) expect(m).toBeGreaterThan(-0.03);
    expect(Math.abs(more[0] - more[1])).toBeLessThan(0.1);
    for (const side of [1, -1]) {
      expect(mean(light(side, hill, true)), `${side}`).toBeGreaterThan(mean(light(side, hill, false)) - 0.07);
      expect(range(light(side, hill, true)), `${side}`).toBeGreaterThan(0.25);
    }
  });

  it("lights a tuft of grass as it lights the ground under it", () => {
    installShade();
    // The same sum as the shader's.
    const ramp = THREE.ShaderChunk.gradientmap_pars_fragment;
    expect(ramp).toContain("pow( fcSlope, 1.6 ) : 1.0 + fcCrest * ( 1.0 - exp( 2.0 * ( 1.0 - fcSlope ) ) )");
    const slope = { x: 0, y: 0 };
    swellSlope(5, 9, slope);
    expect(landLight(5, 9, -slope.x, -slope.y)).toBeCloseTo(GROUND_LEVEL, 5);
    expect(landLight(5, 9, 0.4 - slope.x, -slope.y)).toBeGreaterThan(GROUND_LEVEL * 1.2);
    expect(landLight(5, 9, -0.4 - slope.x, -slope.y)).toBeLessThan(GROUND_LEVEL * 0.4);
    const tint: number[] = [];
    tuftTint(GROUND_LEVEL, tint);
    expect(tint).toEqual([255, 255, 255]);
    tuftTint(0.3, tint);
    expect(tint[3]).toBeLessThan(tint[4]);
    expect(tint[4]).toBeLessThan(tint[5]);
  });

  it("brightens a sunlit crest of grass, and hardly one of snow, which is nearly white already", () => {
    installShade();
    expect(GROUND_CREST).toBeGreaterThan(0.4);
    expect(SNOW_CREST).toBeLessThan(GROUND_CREST / 3);
    expect(THREE.ShaderChunk.lights_fragment_begin).toMatch(new RegExp(`fcCrest = clamp\\(.*, ${SNOW_CREST.toFixed(2)}, ${GROUND_CREST.toFixed(2)} \\);`));
  });

  it("looks down between the blades only close by, so a rival further off has bright grass behind it", () => {
    installShade();
    expect(BLADES_NEAR[1]).toBeLessThanOrEqual(20);
    expect(THREE.ShaderChunk.lights_fragment_end).toContain(`clamp( ( ${BLADES_NEAR[1].toFixed(1)} - dot( vViewPosition, geometryViewDir ) ) * ${(1 / (BLADES_NEAR[1] - BLADES_NEAR[0])).toFixed(4)}, 0.0, 1.0 )`);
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
