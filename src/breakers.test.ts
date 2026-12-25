import { afterAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { atTide, Breakers, frothTexture, shores } from "./breakers";
import { offChannel } from "./channels";
import { bakeDepth, FAR_DEEP, seaMaterial, SHORE_UP, tideNow, wetGround } from "./sea";
import { CONQUEST_MAP, groundHeight, MAPS, setMap, setWorld, WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
import { worldById, WORLDS } from "./worlds";

/** An island (or, turned inside out, a pond) `r` meters across its middle, its shore falling `slope` meters a meter. */
const round = (r: number, slope: number) => (x: number, z: number) => (r - Math.hypot(x, z)) * slope;
const look = { shallow: "#5fd3d6", deep: "#3aa6c9", foam: "#ffffff", sky: "#d9f1ff", zenith: "#7cc4f2", rough: 0.3, glint: 1, rich: true };

describe("where the waves break", () => {
  it("runs them right round a beach, facing out to sea", () => {
    const [loop, ...more] = shores(bakeDepth(round(40, 0.12), 0, 60, 60), 1);
    expect(more).toEqual([]);
    expect(loop.closed).toBe(true);
    expect(loop.length).toBeGreaterThan(2 * Math.PI * 40 * 0.98);
    expect(loop.length).toBeLessThan(2 * Math.PI * 40 * 1.05);
    for (const p of loop.points) {
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(40, 0);
      expect((p.x * p.dx + p.z * p.dz) / Math.hypot(p.x, p.z)).toBeGreaterThan(0.98);
      expect(p.size).toBeGreaterThan(0.95);
    }
  });

  it("leaves cliffs, ponds, islets and narrow channels calm", () => {
    // The water is 4 m deep a meter from the rock.
    expect(shores(bakeDepth(round(40, 4), 0, 60, 60))).toEqual([]);
    // Water inside a ring of land, and past the ring a cliff.
    expect(shores(bakeDepth((x, z) => (Math.hypot(x, z) < 40 ? (Math.hypot(x, z) - 25) * 0.12 : (50 - Math.hypot(x, z)) * 4), 0, 60, 60))).toEqual([]);
    expect(shores(bakeDepth(round(3, 0.12), 0, 60, 60))).toEqual([]);
    // Two beaches 10 m apart.
    expect(shores(bakeDepth((x) => (Math.abs(x) - 5) * 0.3, 0, 60, 60))).toEqual([]);
  });
});

describe("the breaking waves", () => {
  const depth = bakeDepth(round(40, 0.12), 0, 60, 60);
  const waves = new Breakers(shores(depth, 1), depth, look);

  it("joins a wave right round an island without a seam", () => {
    const pos = waves.mesh.geometry.getAttribute("position");
    const at = waves.mesh.geometry.getAttribute("aAt");
    const last = pos.count - 1;
    expect(pos.getX(last)).toBe(pos.getX(0));
    expect(pos.getZ(last)).toBe(pos.getZ(0));
    // Its froth repeats every 100 m along the shore.
    expect(at.getZ(last)).toBeGreaterThan(0);
    expect(at.getZ(last) % 100).toBeCloseTo(0, 3);
  });

  it("lifts a swimmer smoothly over each wave as it rolls in, and nobody ashore or far out", () => {
    let top = 0;
    let least = 1;
    for (const [x, z] of [
      [44, 0],
      [0, 46],
      [-32, -33],
    ]) {
      let was = waves.lift(x, z, 0);
      for (let t = 0; t < 60; t += 1 / 30) {
        const y = waves.lift(x, z, t);
        expect(Math.abs(y - was)).toBeLessThan(0.12);
        was = y;
        top = Math.max(top, y);
        least = Math.min(least, y);
      }
    }
    expect(least).toBe(0);
    expect(top).toBeGreaterThan(0.3);
    expect(top).toBeLessThan(1.1);
    for (let t = 0; t < 10; t += 0.7) {
      expect(waves.lift(20, 0, t)).toBe(0);
      expect(waves.lift(70, 20, t)).toBe(0);
    }
  });

  it("carries a swimmer along the beach without a jolt", () => {
    let top = 0;
    let was = waves.lift(44, 0, 5);
    // Once round the island 4 m out, 10 cm at a time, the clock standing still.
    for (let a = 0; a < 2 * Math.PI; a += 0.1 / 44) {
      const y = waves.lift(Math.cos(a) * 44, Math.sin(a) * 44, 5);
      expect(Math.abs(y - was)).toBeLessThan(0.05);
      was = y;
      top = Math.max(top, y);
    }
    expect(top).toBeGreaterThan(0.3);
  });

  it("moves in toward the sand", () => {
    // When the crest passes 7 m out, and 3 m out, on the same line to the shore.
    const passes = (out: number): number => {
      let best = 0;
      let when = 0;
      for (let t = 0; t < 7.8; t += 0.02) {
        const y = waves.lift(40 + out, 0, t + 20);
        if (y > best) [best, when] = [y, t];
      }
      return when;
    };
    const span = 7.854;
    const lag = (passes(3) - passes(7) + span) % span;
    expect(lag).toBeGreaterThan(1);
    expect(lag).toBeLessThan(4);
  });

  it("declares every value its shaders use, on High and on Normal alike", () => {
    for (const rich of [true, false]) {
      const m = new Breakers(shores(depth, 2), depth, { ...look, rich }).mesh.material as THREE.ShaderMaterial;
      expect("RICH" in m.defines).toBe(rich);
      for (const source of [m.vertexShader, m.fragmentShader]) {
        expect(source).not.toContain("${");
        const code = source.replace(/\/\/.*$/gm, "");
        const declared = new Set([...code.matchAll(/\b(?:uniform|varying|attribute)\s+\w+\s+(\w+)/g)].map((q) => q[1]));
        const used = new Set([...code.matchAll(/\b[uva][A-Z]\w*/g)].map((q) => q[0]));
        expect([...used].filter((n) => !declared.has(n))).toEqual([]);
        for (const n of declared) if (n.startsWith("u")) expect(m.uniforms[n], n).toBeDefined();
      }
      const varyings = (source: string): string[] => [...source.matchAll(/varying (\w+ \w+);/g)].map((q) => q[1]).sort();
      expect(varyings(m.fragmentShader)).toEqual(varyings(m.vertexShader));
    }
  });
});

describe("the froth", () => {
  it("stands evenly between its lowest hollow and its highest dome, and tiles", () => {
    const N = 128;
    const d = frothTexture(N).image.data as Uint8Array;
    let sum = 0;
    let low = 0;
    for (let k = 0; k < N * N; k++) {
      sum += d[k * 4 + 3];
      if (d[k * 4 + 3] < 64) low++;
    }
    expect(sum / (N * N)).toBeCloseTo(127.5, -1);
    expect(low / (N * N)).toBeCloseTo(0.25, 1);
    // No step across its edge that isn't found inside it.
    const step = (x: number): number => {
      let s = 0;
      for (let y = 0; y < N; y++) s += Math.abs(d[(y * N + x) * 4 + 3] - d[(y * N + ((x + 1) % N)) * 4 + 3]);
      return s / N;
    };
    let most = 0;
    for (let x = 0; x < N - 1; x++) most = Math.max(most, step(x));
    expect(step(N - 1)).toBeLessThanOrEqual(most * 1.1);
  });
});

describe("the sea's picture with a tide (Harbor City)", () => {
  const { low, high } = worldById("harbor").tide!;
  const sx = CONQUEST_MAP.scale * CONQUEST_MAP.wide;
  const sz = CONQUEST_MAP.scale;
  const harbor = () => {
    setWorld(worldById("harbor"));
    setMap(CONQUEST_MAP);
    return bakeDepth(groundHeight, high, WORLD_HALF_X, WORLD_HALF_Z, 384, low);
  };
  afterAll(() => {
    setWorld(WORLDS[0]);
    setMap(MAPS[0]);
  });
  /** Meters of water at a sample, read out of the image as the shader reads it. */
  const drawn = (d: ReturnType<typeof bakeDepth>, k: number, now: ReturnType<typeof tideNow>) => ((d.texture.image.data as Uint8Array)[k * 4] / 255) * (FAR_DEEP + SHORE_UP) - SHORE_UP - now.x;

  it("draws the water as deep as the rules have it, at low tide, high tide and between, from one image", () => {
    const d = harbor();
    const { cols, rows } = d.grid;
    for (const level of [low, -0.4, 0.3, high]) {
      const now = tideNow(level, { low, high });
      let checked = 0;
      for (let j = 0; j < rows; j += 7)
        for (let i = 0; i < cols; i += 5) {
          const x = d.box.x + ((i + 0.5) / cols) * d.box.z;
          const z = d.box.y + ((j + 0.5) / rows) * d.box.w;
          const real = level - groundHeight(x, z);
          // (Ground far over high water is kept only as "dry".)
          if (real < level - high - 0.9) continue;
          expect(drawn(d, j * cols + i, now)).toBeCloseTo(real, 1);
          checked++;
        }
      expect(checked).toBeGreaterThan(500);
    }
  });

  it("says how the tide stands: the way up, and whether it's running", () => {
    expect(tideNow(low, { low, high }).toArray()).toEqual([2, 0, 0]);
    expect(tideNow(high, { low, high }).toArray()).toEqual([0, 1, 0]);
    expect(tideNow(0, { low, high }).toArray()).toEqual([1, 0.5, 1]);
  });

  it("breaks the waves of each tide on its own waterline, on the open coast and never up a channel", () => {
    const d = harbor();
    const open = (x: number, z: number) => offChannel(x, z, sx, sz);
    for (const [name, level, at] of [["low", low, atTide(d, true)], ["high", high, atTide(d, false)]] as const) {
      const waves = shores(at, 1.8, open).flatMap((s) => s.points.filter((p) => p.size > 0.05));
      expect(waves.length, name).toBeGreaterThan(100);
      for (const p of waves) {
        expect(Math.abs(groundHeight(p.x, p.z) - level), `${name} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(0.35);
        expect(Math.abs(p.x) > 225 || Math.abs(p.z) > 260, `${name} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(true);
      }
      // Both teams' coasts alike.
      const west = waves.filter((p) => p.x < 0).length;
      expect(Math.abs(west - (waves.length - west))).toBeLessThan(waves.length * 0.1);
    }
  });

  it("leaves nothing of the tide in the shaders of a map without one", () => {
    const flat = bakeDepth(() => -5, 0, 40, 40, 32);
    const text = (depth: ReturnType<typeof bakeDepth>) => {
      const out: string[] = [];
      const grab = (m: { onBeforeCompile: unknown }) => {
        const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <opaque_fragment>" };
        (m.onBeforeCompile as (s: typeof shader, r: null) => void)(shader, null);
        out.push(shader.vertexShader, shader.fragmentShader);
      };
      for (const mat of [new THREE.MeshToonMaterial(), new THREE.MeshStandardMaterial()]) {
        seaMaterial(mat, depth, { deep: "#1b78a8", foam: "#ffffff", swell: 0.4, caps: 0.3 }, 40, 40);
        grab(mat);
      }
      const ground = new THREE.MeshToonMaterial();
      wetGround(ground, 0, new THREE.Color(1, 1, 1), "#3bbcd0", "#d6eeff", !!depth.tide);
      grab(ground);
      return out.join("\n");
    };
    expect(text(flat)).not.toMatch(/uSeaTide|uGLevel/);
    expect(text(bakeDepth(() => -5, 1, 40, 40, 32, -1))).toMatch(/uSeaTide/);
  });
});
