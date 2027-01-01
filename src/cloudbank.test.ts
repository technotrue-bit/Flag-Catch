import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SUN_DIR } from "./atmos";
import { backdropMesh, farAir } from "./backdrop";
import { CARD_KINDS, type Puff, STRIP_LOW, STRIP_TALL, cardPuffs, cloudPuffs } from "./cloudbank";
import { mulberry32 } from "./rng";
import { lightFor } from "./daytime";
import { buildClouds, buildSkyDome, cloudLightFor, skyLookFor, sunHaze } from "./sky";
import { WORLDS, type WorldPalette } from "./worlds";

const TAU = Math.PI * 2;
const fair = cloudPuffs(mulberry32(61), 1);
const storm = cloudPuffs(mulberry32(61), 1.25, true);

/** How much of the way round has cloud at height `y` on the strip. */
function cover(puffs: Puff[], y: number): number {
  let hit = 0;
  for (let i = 0; i < 720; i++) {
    const x = (i / 720) * TAU;
    if (y >= 0 && puffs.some((p) => y > p.base && (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)) hit++;
  }
  return hit / 720;
}

/** The highest cloud between two bearings (degrees from +x toward +z). */
function highest(puffs: Puff[], from: number, to: number): number {
  const deg = (x: number) => (((x * 180) / Math.PI + 540) % 360) - 180;
  return Math.max(0, ...puffs.filter((p) => deg(p.x) >= from && deg(p.x) <= to).map((p) => p.y + p.r));
}

describe("the far cumulus", () => {
  it("heaps the same clouds for the same seed", () => {
    expect(cloudPuffs(mulberry32(61), 1)).toEqual(fair);
  });

  it("joins up all the way round: a puff across one end shows at the other too", () => {
    for (const puffs of [fair, storm]) {
      const across = puffs.filter((p) => p.x < p.r && p.x > -p.r);
      expect(across.length).toBeGreaterThan(0);
      for (const p of across) expect(puffs.some((q) => Math.abs(q.x - p.x - TAU) < 1e-9 && q.y === p.y && q.r === p.r && q.z === p.z)).toBe(true);
    }
  });

  it("never runs off the top of its strip, which would cut a cloud flat", () => {
    for (const p of [...fair, ...storm]) expect(p.y + p.r * 1.15).toBeLessThan(STRIP_LOW + STRIP_TALL);
  });

  it("leaves plenty of blue above the horizon on a fair day, and fills in for a storm", () => {
    // About 8 and 20 degrees up.
    expect(cover(fair, 0.14)).toBeGreaterThan(0.3);
    expect(cover(fair, 0.14)).toBeLessThan(0.8);
    expect(cover(fair, 0.36)).toBeLessThan(0.3);
    expect(cover(storm, 0.36)).toBeGreaterThan(cover(fair, 0.36) + 0.2);
  });

  it("stands a tall heap to each side of the view a match opens on, from either end of the island", () => {
    for (const ahead of [-90, 90]) {
      expect(highest(fair, ahead - 50, ahead - 12)).toBeGreaterThan(0.24);
      expect(highest(fair, ahead + 12, ahead + 50)).toBeGreaterThan(0.24);
    }
  });
});

describe("the clouds by the sun", () => {
  const sun = (Math.atan2(SUN_DIR.z, SUN_DIR.x) * 180) / Math.PI;
  const inside = (off: number, from: number, to: number) => {
    const turn = ((off + 540) % 360) - 180;
    return turn >= from && turn <= to;
  };
  /** The highest cloud on the horizon between two bearings from the sun (degrees). */
  const by = (puffs: Puff[], from: number, to: number) => Math.max(0, ...puffs.filter((p) => p.y < 0.35 && inside((p.x * 180) / Math.PI - sun, from, to)).map((p) => p.y + p.r));

  it("stand tall on both sides of it, and leave its glow open between them", () => {
    const gap = by(fair, -12, 12);
    expect(gap).toBeLessThan(0.17);
    for (const side of [by(fair, -40, -15), by(fair, 15, 40)]) expect(side).toBeGreaterThan(1.6 * gap);
  });

  it("melt into the same warm haze as the sky and the mountains there: gold, never lemon, and fading with no ring", () => {
    for (const world of WORLDS)
      for (const time of ["morning", "day", "sunset"] as const) {
        const haze = sunHaze(lightFor(world.palette, time).palette, time);
        expect(haze.r, world.id).toBeGreaterThan(haze.g);
        expect(haze.g, world.id).toBeGreaterThan(haze.b);
        expect(haze.g, world.id).toBeLessThan(1);
        // Brighter than full, its red would stop at the ceiling partway out, and that edge shows as a ring.
        expect(haze.r, world.id).toBeLessThan(1.0001);
      }
    const P = lightFor(WORLDS[0].palette, "day").palette;
    const look = skyLookFor("day", 0, false);
    const dome = buildSkyDome(P, look).material as THREE.ShaderMaterial;
    const far = backdropMesh(new THREE.BufferGeometry(), { sky: P.skyHorizon, fog: P.fog, air: farAir(P, "day"), glow: look.glow, glowAmount: look.glowAmount, time: "day", haze: 0, sunward: look.sunward, sunHaze: sunHaze(P, "day") }, 0).mesh.material as THREE.ShaderMaterial;
    expect(far.uniforms.uSunHaze.value).toEqual(dome.uniforms.uSunHaze.value);
    expect(far.uniforms.uSunward.value).toBe(dome.uniforms.uSunward.value);
    // Through cream first: gold straight over the mountains' blue is grey.
    expect(far.vertexShader).toMatch(/mix\( mix\( col, vec3\( 1\.0, 1\.0, 0\.96 \), into \), uSunHaze, into \* into \)/);
  });
});

describe("the clouds over the island", () => {
  const cards = cardPuffs(mulberry32(67));

  it("keeps each cloud well inside its own card, so none is cut off straight", () => {
    const wide = TAU / CARD_KINDS;
    for (let i = 0; i < CARD_KINDS; i++) {
      const mine = cards.filter((p) => p.x >= i * wide && p.x < (i + 1) * wide);
      expect(mine.length).toBeGreaterThan(20);
      for (const p of mine) {
        expect(p.x - p.r * 1.13).toBeGreaterThan(i * wide);
        expect(p.x + p.r * 1.13).toBeLessThan((i + 1) * wide);
        expect(p.y + p.r * 1.13).toBeLessThan(STRIP_LOW + STRIP_TALL);
        expect(p.base).toBeGreaterThan(STRIP_LOW + 0.05);
      }
    }
  });

  it("heaps each of them round one broad head, not into chimneys", () => {
    const wide = TAU / CARD_KINDS;
    for (let i = 0; i < CARD_KINDS; i++) {
      const mine = cards.filter((p) => p.x >= i * wide && p.x < (i + 1) * wide);
      // The outline: how high the cloud stands over its base at each step along it.
      const step = 0.01;
      const line = Array.from({ length: Math.floor(wide / step) }, (_, k) => {
        const x = i * wide + k * step;
        return Math.max(0, ...mine.map((p) => (Math.abs(x - p.x) < p.r ? p.y + Math.sqrt(p.r * p.r - (x - p.x) ** 2) - p.base : 0)));
      });
      const top = Math.max(...line);
      // Well up toward its top it is one lump, about as broad as it is high. (Two towers side by side make two.)
      const lumps = line
        .map((h) => (h > top * 0.7 ? "#" : " "))
        .join("")
        .split(/ +/)
        .filter(Boolean);
      expect(lumps, `cloud ${i}`).toHaveLength(1);
      expect(lumps[0].length * step, `cloud ${i}`).toBeGreaterThan(top * 0.6);
    }
  });

  it("is one draw, placed on the GPU: nothing is worked out again each frame but the time", () => {
    const clouds = buildClouds(mulberry32(41), WORLDS[0], { rain: 0, windX: 0, windZ: 0, windVisual: 0.2 } as never, WORLDS[0].palette, "day");
    const places = (clouds.mesh.geometry.attributes.aPlace as THREE.InstancedBufferAttribute).array.slice();
    clouds.update(12.5);
    expect((clouds.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value).toBe(12.5);
    expect((clouds.mesh.geometry.attributes.aPlace as THREE.InstancedBufferAttribute).array).toEqual(places);
    clouds.dispose();
  });
});

describe("the light on clouds", () => {
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  const TIMES = ["morning", "day", "sunset", "night"] as const;
  const fairWorlds = WORLDS.filter((w) => !w.storm && !w.visualStorm && w.liquid !== "lava");

  /** The sky about 14 degrees up, as the dome paints it: most of the way from the horizon to its fuller top color. */
  function skyBehind(P: WorldPalette): THREE.Color {
    const top = new THREE.Color(P.skyTop);
    top.setRGB(top.r ** 1.45, top.g ** 1.45, top.b ** 1.45);
    return new THREE.Color(P.skyHorizon).lerp(top, 0.77);
  }

  it("keeps a fair cloud's shaded side lighter than the sky behind it, in every world at every hour", () => {
    // A darker one turned the tall clouds into dark smudges on the night sky, and into rocks on the day's.
    for (const w of fairWorlds) {
      for (const time of TIMES) {
        const P = lightFor(w.palette, time).palette;
        const light = cloudLightFor(P, time, false, false);
        const darkest = new THREE.Color(light.shade).multiplyScalar(light.deep[0]);
        expect(lum(darkest), `${w.id}, ${time}`).toBeGreaterThan(lum(skyBehind(P)));
      }
    }
  });

  it("still leaves the sunlit side clearly brighter than the shaded one, so clouds keep their form", () => {
    for (const w of fairWorlds) {
      for (const time of TIMES) {
        const light = cloudLightFor(lightFor(w.palette, time).palette, time, false, false);
        expect(lum(new THREE.Color(light.lit)), `${w.id}, ${time}`).toBeGreaterThan(1.2 * lum(new THREE.Color(light.shade).multiplyScalar(light.deep[0])));
      }
    }
  });

  it("keeps storm clouds heavy", () => {
    const storm = WORLDS.find((w) => w.storm)!;
    expect(lum(new THREE.Color(cloudLightFor(storm.palette, "day", true, false).shade))).toBeLessThan(0.25);
  });
});

describe("the sky dome", () => {
  it("turns its colors into the screen's own, as every other sky shape does", () => {
    // High's last pass does this for the whole frame. Normal has no last pass: without it here, white clouds came
    // out dirty brown on phones.
    const mat = buildSkyDome(WORLDS[0].palette, skyLookFor("day", 0, false)).material as THREE.ShaderMaterial;
    expect(mat.fragmentShader).toMatch(/gl_FragColor = vec4\(col, 1\.0\);\s*#include <colorspace_fragment>/);
  });

  it("paints the far clouds and the ones overhead with the same colors", () => {
    const P = WORLDS[0].palette;
    const dome = (buildSkyDome(P, skyLookFor("day", 0, false)).material as THREE.ShaderMaterial).uniforms;
    const near = (buildClouds(mulberry32(41), WORLDS[0], { rain: 0, windVisual: 0.2 } as never, P, "day").mesh.material as THREE.ShaderMaterial).uniforms;
    for (const k of ["uCloudLit", "uCloudShade", "uCloudRim", "uCloudDeep"]) expect(near[k].value, k).toEqual(dome[k].value);
  });

  it("has no clouds to sculpt for the plain sky reflections are made from", () => {
    const plain = buildSkyDome(WORLDS[0].palette).material as THREE.ShaderMaterial;
    expect(plain.uniforms.uBank.value).toBe(0);
  });
});
