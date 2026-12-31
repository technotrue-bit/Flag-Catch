/**
 * Sky, air and water: the settings and sums behind the atmosphere, the
 * shoreline sea, the rain and the sky (atmos.ts, sea.ts, rain.ts, sky.ts).
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ATMO, ATMO2, atmosphereFor, cloudShade, installAtmosphere, setAtmosphere } from "./atmos";
import { streakLength } from "./rain";
import { bakeDepth, causticTexture, DEEP, depthCode, depthNorm, FAR_DEEP, seaMaterial, SHORE_UP, shoreDistance, SWELL_FADE, SWELL_PULL, SWELL_WAVES, swellFar, swellLift, swellReach, waveTexture, wetGround } from "./sea";
import { skyLookFor } from "./sky";

describe("the air", () => {
  it("is mistier in the morning and in rain, and has no cloud shadows at night or on Low", () => {
    const day = atmosphereFor("day", 0, false, false, false);
    expect(atmosphereFor("morning", 0, false, false, false).mist).toBeGreaterThan(day.mist);
    expect(atmosphereFor("day", 0.8, false, false, false).mist).toBeGreaterThan(day.mist);
    expect(atmosphereFor("night", 0, false, false, false).cloudShadow).toBe(0);
    expect(atmosphereFor("day", 0, false, false, true).cloudShadow).toBe(0);
    expect(day.cloudShadow).toBeGreaterThan(0);
    // Overcast: the sun's warmth and its crisp shadows fade.
    const wet = atmosphereFor("sunset", 0.9, false, false, false);
    const dry = atmosphereFor("sunset", 0, false, false, false);
    expect(wet.warm).toBeLessThan(dry.warm);
    expect(wet.cloudShadow).toBeLessThan(dry.cloudShadow);
  });

  it("writes its settings where every material reads them", () => {
    setAtmosphere({ mist: 0.3, mistTop: 2, warm: 0.1, cloudShadow: 0.2 }, 2, 0.5);
    expect([ATMO.x, ATMO.y, ATMO.z, ATMO2.y, ATMO2.z, ATMO2.w]).toEqual([0.3, 2, 0.1, 0.2, 2, 0.5]);
  });

  it("shares one settings object with every fogged built-in material", () => {
    installAtmosphere();
    const toon = THREE.ShaderLib.toon.uniforms as Record<string, THREE.IUniform>;
    expect(toon.fogAtmo.value).toBe(ATMO);
    expect(THREE.UniformsUtils.clone(toon).fogAtmo.value).toBe(ATMO);
    expect(THREE.ShaderChunk.fog_fragment).toContain("fogAtmo2");
    expect(THREE.ShaderChunk.fog_vertex).toContain("vFogWorld");
  });

  it("moves its cloud shadows with the wind, in soft patches", () => {
    let shaded = 0;
    let lit = 0;
    for (let i = 0; i < 400; i++) {
      const v = cloudShade((i % 20) * 13, Math.floor(i / 20) * 13, 0, 1, 0);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (v > 0.5) shaded++;
      if (v === 0) lit++;
    }
    expect(shaded).toBeGreaterThan(20);
    expect(lit).toBeGreaterThan(100);
    // After t seconds the pattern has moved driftX * t meters along x.
    expect(cloudShade(50, 20, 10, 2, 0)).toBeCloseTo(cloudShade(30, 20, 0, 2, 0), 9);
  });
});

describe("the shoreline sea", () => {
  it("reads depth from the ground: dry is 0, DEEP or more is 1", () => {
    expect(depthNorm(1, 0)).toBe(0);
    expect(depthNorm(0, 0)).toBe(0);
    expect(depthNorm(-DEEP / 2, 0)).toBeCloseTo(0.5, 9);
    expect(depthNorm(-10, 0)).toBe(1);
  });

  it("keeps the swell out of the play area, so swimmers stay level with the match", () => {
    expect(swellReach(0, 0, 100, 80)).toBe(0);
    expect(swellReach(99, -79, 100, 80)).toBe(0);
    expect(swellReach(100 + SWELL_FADE, 0, 100, 80)).toBe(1);
    expect(swellReach(100 + SWELL_FADE / 2, 0, 100, 80)).toBeCloseTo(0.5, 9);
  });

  it("bakes a depth image covering the island with deep water at its edge", () => {
    const ground = (x: number, z: number) => 3 - Math.hypot(x, z) * 0.1;
    const d = bakeDepth(ground, 0, 50, 50, 32);
    const px = d.texture.image.data as Uint8Array;
    const at = (i: number, j: number) => px[(j * 32 + i) * 4];
    expect(at(16, 16)).toBe(0);
    expect(at(0, 0)).toBe(255);
    expect(d.box.x).toBeLessThan(-50);
    expect(d.box.z).toBeGreaterThan(100);
  });

  it("keeps a little dry ground in the depth image, so the waterline falls where the ground's slope crosses it", () => {
    expect(depthCode(SHORE_UP + 2, 0)).toBe(0);
    expect(depthCode(0, 0)).toBeCloseTo(SHORE_UP / (FAR_DEEP + SHORE_UP), 9);
    expect(depthCode(-FAR_DEEP - 1, 0)).toBe(1);
    // Halfway between a sample 0.4 m up the beach and one 0.4 m under water is the waterline itself.
    expect((depthCode(0.4, 0) + depthCode(-0.4, 0)) / 2).toBeCloseTo(depthCode(0, 0), 9);
  });

  it("measures how far the water lies from the shore in meters, however gently the beach slopes", () => {
    // A beach along x: dry for x < 2.5, getting deeper beyond, gently on one grid and steeply on the other.
    for (const slope of [0.05, 0.5]) {
      const cols = 12;
      const depth = new Float32Array(cols * 3);
      for (let j = 0; j < 3; j++) for (let i = 0; i < cols; i++) depth[j * cols + i] = (i - 2.5) * slope;
      const d = shoreDistance(depth, cols, 3, 1, 1);
      expect(d[1 * cols + 2]).toBe(0);
      expect(d[1 * cols + 3]).toBeCloseTo(0.5, 6);
      expect(d[1 * cols + 9]).toBeCloseTo(6.5, 6);
    }
    // No shore in reach: open sea all the way.
    expect(shoreDistance(new Float32Array(4).fill(5), 2, 2, 1, 1)[0]).toBe(Infinity);
  });

  it("bakes about square samples on a long island", () => {
    const d = bakeDepth(() => -1, 0, 50, 100, 32);
    expect(d.texture.image.width).toBe(32);
    expect(d.texture.image.height).toBe(48);
  });

  it("draws waves that are flat on average, with crests and troughs, and a web of light with dark cells between", () => {
    const w = waveTexture(64).image.data as Uint8Array;
    let slope = 0;
    let lo = 255;
    let hi = 0;
    for (let k = 0; k < 64 * 64; k++) {
      slope += w[k * 4] - 127.5;
      lo = Math.min(lo, w[k * 4 + 3]);
      hi = Math.max(hi, w[k * 4 + 3]);
    }
    expect(Math.abs(slope / (64 * 64))).toBeLessThan(4);
    expect(lo).toBe(0);
    expect(hi).toBe(255);
    const c = causticTexture(64).image.data as Uint8Array;
    let bright = 0;
    for (let k = 0; k < 64 * 64; k++) if (c[k * 4] > 128) bright++;
    expect(bright / (64 * 64)).toBeGreaterThan(0.03);
    expect(bright / (64 * 64)).toBeLessThan(0.4);
  });
});

/** A shader source as the GPU sees it with `on` defined: the other side of `on`'s branches is dropped, all else kept. */
function expand(source: string, on: string, defined: boolean): string {
  const out: string[] = [];
  const keep: boolean[] = [];
  const mine: boolean[] = [];
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t.startsWith("#if")) {
      const own = t === `#ifdef ${on}` || t === `#ifndef ${on}`;
      mine.push(own);
      keep.push(own ? (t === `#ifdef ${on}`) === defined : true);
    } else if (t.startsWith("#else")) {
      if (mine[mine.length - 1]) keep[keep.length - 1] = !keep[keep.length - 1];
    } else if (t.startsWith("#endif")) {
      mine.pop();
      keep.pop();
    } else if (keep.every(Boolean)) out.push(line);
  }
  return out.join("\n");
}

describe("the sea's shader", () => {
  it("declares every value it uses, on High and on Normal alike", () => {
    const depth = bakeDepth(() => -10, 0, 50, 50, 32);
    const look = { deep: "#0a4f7a", foam: "#ffffff", swell: 0.3, caps: 0.3 };
    for (const [mat, lib, rich] of [
      [new THREE.MeshStandardMaterial(), THREE.ShaderLib.standard, true],
      [new THREE.MeshToonMaterial(), THREE.ShaderLib.toon, false],
    ] as const) {
      seaMaterial(mat, depth, look, 50, 50);
      const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      (mat.onBeforeCompile as unknown as (s: typeof shader, r: unknown) => void)(shader, null);
      for (const source of [shader.vertexShader, shader.fragmentShader]) {
        expect(source).not.toContain("${");
        // Comments aside, every local (and global) of the sea's own is named sea…: each needs a type before it somewhere.
        const code = expand(source, "SEA_RICH", rich).replace(/\/\/.*$/gm, "");
        const declared = new Set([...code.matchAll(/\b(?:float|int|bool|[iu]?vec[234]|mat[234])\s+(sea[A-Z]\w*)/g)].map((m) => m[1]));
        const used = new Set([...code.matchAll(/\bsea[A-Z]\w*/g)].map((m) => m[0]));
        expect([...used].filter((n) => !declared.has(n)), rich ? "High" : "Normal").toEqual([]);
      }
    }
  });

  it("declares every value the sand under it uses, with High's caustics and without", () => {
    for (const sun of [new THREE.Color(2, 2, 2), null]) {
      const mat = new THREE.MeshToonMaterial();
      wetGround(mat, 0.2, sun, "#5fd3d6", "#d9f1ff");
      const lib = THREE.ShaderLib.toon;
      const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      (mat.onBeforeCompile as unknown as (s: typeof shader, r: unknown) => void)(shader, null);
      // The sand's own values are named g…
      expect(shader.fragmentShader).not.toContain("${");
      const code = expand(shader.fragmentShader, "G_CAUSTICS", !!sun).replace(/\/\/.*$/gm, "");
      const declared = new Set([...code.matchAll(/\b(?:float|int|bool|vec[234]|mat[234])\s+(g[A-Z]\w*)/g)].map((m) => m[1]));
      const used = new Set([...code.matchAll(/\bg[A-Z]\w*/g)].map((m) => m[0]));
      expect([...used].filter((n) => !declared.has(n)), sun ? "High" : "Normal").toEqual([]);
    }
  });
});

describe("the swell toward the horizon", () => {
  const look = { deep: "#0a4f7a", foam: "#ffffff", swell: 0.3, far: 1.2, caps: 0.3 };
  // Seen from 6 m up the horizon lies 63 m out on the globe.
  const eye = { x: 0, y: 6, z: 0 };
  const deep = swellLift(bakeDepth(() => -10, 0, 50, 50, 32), look, 50, 50, 0);

  it("leaves the water near the camera level, and rises toward the horizon", () => {
    expect(swellFar(20, 10, eye, 0)).toBe(0);
    expect(swellFar(60, 10, eye, 0)).toBe(1);
    expect(deep(12, -8, 2.5, eye)).toBe(0);
    let hi = 0;
    for (let t = 0; t < 20; t += 0.7) hi = Math.max(hi, Math.abs(deep(58, 14, t, eye)));
    expect(hi).toBeGreaterThan(0.6);
    expect(hi).toBeLessThan(1.9 * look.far + 0.01);
  });

  it("puts a rider on the surface the shader draws, where the waves pull the sea toward their crests", () => {
    for (const [px, pz, t] of [
      [40, 30, 1.3],
      [-45, 20, 7.9],
      [10, -60, 4.4],
      [52, -18, 12.2],
    ]) {
      // A point of the sea as the shader moves it (seaSwell): drawn toward the crests and lifted (all deep here).
      const a = Math.max(swellReach(px, pz, 50, 50) * look.swell, swellFar(px, pz, eye, 0) * look.far);
      let y = 0;
      let mx = 0;
      let mz = 0;
      for (const w of SWELL_WAVES) {
        const ph = px * w.kx + pz * w.kz + t * w.speed;
        const k = Math.hypot(w.kx, w.kz);
        y += Math.sin(ph) * w.share * a;
        mx += (w.kx / k) * Math.cos(ph) * w.share;
        mz += (w.kz / k) * Math.cos(ph) * w.share;
      }
      expect(Math.abs(deep(px + SWELL_PULL * a * mx, pz + SWELL_PULL * a * mz, t, eye) - y)).toBeLessThan(0.02);
    }
  });

  it("keeps off shallow water, so far beaches stay dry", () => {
    const shallow = swellLift(bakeDepth(() => -2, 0, 50, 50, 32), look, 50, 50, 0);
    for (let t = 0; t < 10; t += 1.1) expect(shallow(44, 28, t, eye)).toBe(0);
  });

  it("reads the depth where the tide has put it, from the image baked at high water", () => {
    const ground = (x: number, z: number): number => -5 + 0.02 * x + 0.01 * z;
    let sea = 1;
    const tidal = swellLift(bakeDepth(ground, 1, 50, 50, 64, -1), look, 50, 50, 1, () => sea);
    for (sea of [1, 0, -1]) {
      const still = swellLift(bakeDepth(ground, sea, 50, 50, 64), look, 50, 50, sea);
      for (const [x, z, t] of [[44, 28, 1.3], [-45, 20, 7.9], [10, -47, 4.4]]) expect(tidal(x, z, t, eye)).toBeCloseTo(still(x, z, t, eye), 1);
    }
  });
});

describe("rain", () => {
  it("draws streaks about as long as a twentieth of a second's fall", () => {
    expect(streakLength(-22)).toBeCloseTo(1.1, 9);
    expect(streakLength(-2)).toBe(0.4);
    expect(streakLength(-100)).toBe(1.6);
  });
});

describe("the sky", () => {
  it("glows at sunset and in the morning, has stars at night, and no beams in rain or at night", () => {
    expect(skyLookFor("sunset", 0, false).glowAmount).toBeGreaterThan(skyLookFor("day", 0, false).glowAmount);
    expect(skyLookFor("morning", 0, false).beams).toBeGreaterThan(skyLookFor("day", 0, false).beams);
    expect(skyLookFor("night", 0, false).night).toBe(1);
    expect(skyLookFor("night", 0, false).beams).toBe(0);
    expect(skyLookFor("morning", 0.7, false).beams).toBe(0);
    expect(skyLookFor("day", 0, true).beams).toBe(0);
  });
});
