import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Breakers, frothTexture, shores } from "./breakers";
import { bakeDepth } from "./sea";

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

describe("waves from two facing shores", () => {
  it("start short of the middle of the channel, so they never cross", () => {
    // Beaches 24 m apart, the water 12 m wide to its middle.
    const depth = bakeDepth((x) => (Math.abs(x) - 12) * 0.2, 0, 60, 60);
    const places = shores(depth);
    const points = places.flatMap((p) => p.points).filter((p) => p.size > 0.5);
    expect(points.length).toBeGreaterThan(20);
    for (const p of points) {
      expect(p.reach).toBeGreaterThan(9);
      expect(p.reach).toBeLessThan(15);
    }
    // Nothing lifts a swimmer at the middle, where both shores' waves would meet.
    const waves = new Breakers(places, depth, look);
    let nearShore = 0;
    for (let t = 0; t < 40; t += 0.1) {
      expect(waves.lift(0.1, 3, t)).toBeLessThan(0.03);
      nearShore = Math.max(nearShore, waves.lift(8, 3, t));
    }
    expect(nearShore).toBeGreaterThan(0.2);
  });

  it("come from as far out as they like on an open shore", () => {
    for (const p of shores(bakeDepth(round(40, 0.12), 0, 90, 90))[0].points) expect(p.reach).toBe(40);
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
