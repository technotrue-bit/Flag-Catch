/**
 * Performance: frame numbers for the overlay, pacing frames on fast screens,
 * the warm-phone watch, the ground and sea in tiles (perf.ts, tiles.ts).
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FrameStats, HeatWatch, Pacer, boundBy, percentile } from "./perf";
import { buildTiles, distToBox, pickLevel, tileGeometry, tileLines } from "./tiles";

describe("frame numbers", () => {
  it("reads percentiles off a sorted list", () => {
    const s = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(s, 0.5)).toBe(50);
    expect(percentile(s, 0.99)).toBe(99);
    expect(percentile(s, 1)).toBe(100);
    expect(percentile([], 0.5)).toBe(0);
  });

  it("gives fps, the slowest frames and the 1% lows", () => {
    const f = new FrameStats();
    for (let i = 0; i < 600; i++) f.push(i % 60 === 0 ? 40 : 16.7, 5);
    const s = f.summary();
    expect(s.fps).toBeGreaterThan(56);
    expect(s.fps).toBeLessThan(60);
    expect(s.p50).toBeCloseTo(16.7, 5);
    // Ten slow frames in 600: past the 99th percentile, and all of the slowest 1%.
    expect(s.p99).toBeCloseTo(40, 5);
    expect(s.low1).toBeCloseTo(25, 5);
    expect(s.cpu).toBe(5);
    expect(s.gpu).toBe(-1);
    expect(s.hitches).toBe(0);
  });

  it("counts a long frame among quick ones as a hitch", () => {
    const f = new FrameStats();
    for (let i = 0; i < 300; i++) f.push(i === 200 ? 120 : 16.7, 4);
    expect(f.summary().hitches).toBe(1);
    expect(f.totalHitches).toBe(1);
    // Steady 30 fps frames are slow, not hitches.
    const g = new FrameStats();
    for (let i = 0; i < 300; i++) g.push(33.3, 4);
    expect(g.summary().hitches).toBe(0);
    expect(g.totalHitches).toBe(0);
  });

  it("says whether the processor or the graphics chip holds the frame back", () => {
    expect(boundBy({ p50: 16.7, cpu: 4, gpu: 6 }, 16.7)).toBe("ok");
    expect(boundBy({ p50: 25, cpu: 4, gpu: 22 }, 16.7)).toBe("gpu");
    expect(boundBy({ p50: 25, cpu: 20, gpu: 6 }, 16.7)).toBe("cpu");
    // No GPU timer: slow frames with little processor work were waiting on the GPU.
    expect(boundBy({ p50: 33, cpu: 5, gpu: -1 }, 16.7)).toBe("gpu");
    expect(boundBy({ p50: 33, cpu: 18, gpu: -1 }, 16.7)).toBe("cpu");
  });
});

/** Ticks of a screen refreshing every `ms`, returning how many were drawn. */
function screen(p: Pacer, ms: number, n: number): number {
  let drawn = 0;
  for (let i = 0; i < n; i++) if (p.tick(i * ms)) drawn++;
  return drawn;
}

describe("frame pacing", () => {
  it("draws every refresh at 60 Hz", () => {
    const p = new Pacer();
    expect(screen(p, 1000 / 60, 600)).toBe(600);
  });

  it("draws an even 60 on a 120 Hz screen, once it has measured it", () => {
    const p = new Pacer();
    screen(p, 1000 / 120, 60);
    expect(p.every()).toBe(2);
    const q = new Pacer();
    const drawn = screen(q, 1000 / 120, 1200);
    // About half, after the first moment of measuring.
    expect(drawn).toBeGreaterThan(600);
    expect(drawn).toBeLessThan(630);
  });

  it("keeps 90 Hz screens at 90 rather than an uneven 45", () => {
    const p = new Pacer();
    screen(p, 1000 / 90, 60);
    expect(p.every()).toBe(1);
  });

  it("holds 30 with battery saver", () => {
    const p = new Pacer();
    p.target = 30;
    screen(p, 1000 / 60, 60);
    expect(p.every()).toBe(2);
    const q = new Pacer();
    q.target = 30;
    screen(q, 1000 / 120, 60);
    expect(q.every()).toBe(4);
  });

  it("isn't fooled by a stall or a hidden tab", () => {
    const p = new Pacer();
    let t = 0;
    for (let i = 0; i < 60; i++) p.tick((t += 1000 / 120));
    p.tick((t += 3000));
    expect(p.every()).toBe(2);
  });
});

describe("the warm-phone watch", () => {
  it("notices the same work getting much slower after the first minute", () => {
    const h = new HeatWatch();
    let t = 0;
    for (let i = 0; i < 60 * 80; i++) h.push((t += 1 / 60), 5);
    expect(h.slowdown()).toBeCloseTo(1, 5);
    expect(h.warm()).toBe(false);
    for (let i = 0; i < 600; i++) h.push((t += 1 / 60), 8);
    expect(h.slowdown()).toBeCloseTo(1.6, 5);
    expect(h.warm()).toBe(true);
  });

  it("says nothing before it knows", () => {
    const h = new HeatWatch();
    for (let i = 0; i < 600; i++) h.push(i / 60, 9);
    expect(h.slowdown()).toBe(0);
  });
});

describe("tiles", () => {
  it("lists every stride-th grid line, ending on the last", () => {
    expect(tileLines(0, 8, 2)).toEqual([0, 2, 4, 6, 8]);
    expect(tileLines(0, 7, 4)).toEqual([0, 4, 7]);
    expect(tileLines(32, 40, 1)).toEqual([32, 33, 34, 35, 36, 37, 38, 39, 40]);
  });

  it("picks a tile's detail with a little give at each line", () => {
    const reaches = [48, 96];
    expect(pickLevel(10, 0, reaches)).toBe(0);
    expect(pickLevel(50, 0, reaches)).toBe(0);
    expect(pickLevel(53, 0, reaches)).toBe(1);
    expect(pickLevel(46, 1, reaches)).toBe(1);
    expect(pickLevel(43, 1, reaches)).toBe(0);
    expect(pickLevel(200, 0, reaches)).toBe(2);
    expect(pickLevel(200, 0, [])).toBe(0);
  });

  it("measures distance to a tile's nearest edge", () => {
    expect(distToBox(5, 5, 0, 0, 10, 10)).toBe(0);
    expect(distToBox(13, 14, 0, 0, 10, 10)).toBe(5);
  });

  /** A small bumpy island grid, flat on the ground like the real one. */
  function grid(seg: number): THREE.PlaneGeometry {
    const g = new THREE.PlaneGeometry(seg, seg, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, Math.sin(pos.getX(i) * 0.7) + Math.cos(pos.getZ(i) * 0.5));
    g.computeVertexNormals();
    return g;
  }

  it("cuts a tile from the grid with its points, faces up, and a skirt below", () => {
    const g = grid(16);
    const t = tileGeometry(g, 17, 0, 8, 0, 8, 1, 1.5);
    // 9 x 9 points, a ring of 32 skirt points.
    expect(t.attributes.position.count).toBe(81 + 32);
    expect(t.attributes.normal.count).toBe(81 + 32);
    // The surface's corner is the grid's own point.
    expect(t.attributes.position.getY(0)).toBeCloseTo(g.attributes.position.getY(0), 6);
    // The skirt hangs 1.5 m below the edge.
    expect(t.attributes.position.getY(81)).toBeCloseTo(g.attributes.position.getY(0) - 1.5, 6);
    // The first surface triangle faces up, like the grid's own.
    const idx = t.index!;
    const p = (k: number) => new THREE.Vector3().fromBufferAttribute(t.attributes.position as THREE.BufferAttribute, idx.getX(k));
    const n = new THREE.Vector3().crossVectors(p(1).sub(p(0)), p(2).sub(p(0)));
    expect(n.y).toBeGreaterThan(0);
    // A coarser level uses every second point: 5 x 5.
    expect(tileGeometry(g, 17, 0, 8, 0, 8, 2, 0).attributes.position.count).toBe(25);
  });

  it("covers the whole grid, and hides tiles past the horizon", () => {
    const g = grid(64);
    const mat = new THREE.MeshBasicMaterial();
    const set = buildTiles(g, 65, 65, { size: 16, strides: [1, 2], reaches: [20], skirt: 1, sea: 0, lift: 0, material: () => mat, receiveShadow: false });
    expect(set.count).toBe(16);
    // Every grid square is in exactly one tile, at full detail.
    let tris = 0;
    set.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.visible) tris += m.geometry.index!.count / 3 - (16 * 4) * 4;
    });
    expect(tris).toBe(64 * 64 * 2);
    // From up close everything's seen; from far out at sea level most is over the horizon.
    set.update(new THREE.Vector3(0, 5, 0));
    expect(set.shown).toBe(16);
    set.update(new THREE.Vector3(400, 1, 0));
    expect(set.shown).toBe(0);
    set.dispose();
  });
});
