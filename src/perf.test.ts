/**
 * Performance: frame numbers for the overlay, pacing frames on fast screens,
 * the warm-phone watch, the ground and sea in tiles (perf.ts, tiles.ts).
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FrameStats, HeatWatch, IDLE_FPS, Pacer, Steady, STILL_REDRAW, boundBy, frameWork, percentile } from "./perf";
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

  it("draws at most 30 behind a menu, on any screen, and 60 again after", () => {
    expect(IDLE_FPS).toBe(30);
    for (const hz of [60, 120]) {
      const p = new Pacer();
      screen(p, 1000 / hz, 60);
      p.idle = true;
      let drawn = 0;
      for (let i = 60; i < 60 + hz * 10; i++) if (p.tick((i * 1000) / hz)) drawn++;
      expect(drawn).toBeGreaterThan(295);
      expect(drawn).toBeLessThan(305);
      p.idle = false;
      expect(p.aim()).toBe(60);
    }
    // Battery saver's 30 is already as low.
    const q = new Pacer();
    q.target = 30;
    q.idle = true;
    expect(q.aim()).toBe(30);
  });

  it("knows a 60 Hz screen even when most frames run long", () => {
    // A busy phone: three frames in four take two refreshes.
    const p = new Pacer();
    let t = 0;
    for (let i = 0; i < 120; i++) p.tick((t += i % 4 === 0 ? 1000 / 60 : 2000 / 60));
    expect(p.refresh).toBeCloseTo(1000 / 60, 1);
  });

  it("holds an even 30 on a 60 Hz screen when frames take 20 ms", () => {
    // Each drawn frame takes 20 ms, so the next callback comes two refreshes on;
    // skipped refreshes come at once. Every drawn frame should be 33 ms apart.
    const p = new Pacer();
    p.target = 30;
    for (let i = 0; i < 60; i++) p.tick((i * 1000) / 60);
    let t = 1000;
    const drawn: number[] = [];
    for (let i = 0; i < 300; i++) {
      if (p.tick(t)) {
        drawn.push(t);
        t += 2000 / 60;
      } else t += 1000 / 60;
    }
    const gaps = drawn.slice(1).map((d, i) => d - drawn[i]);
    for (const g of gaps) expect(g).toBeCloseTo(2000 / 60, 3);
  });

  it("doesn't skip a refresh after a late frame at 120 Hz", () => {
    const p = new Pacer();
    for (let i = 0; i < 60; i++) p.tick((i * 1000) / 120);
    // A drawn frame ran long: its next callback is three refreshes on (25 ms). Drawn at once, not held for one more.
    let t = 500;
    expect(p.tick(t)).toBe(true);
    t += 3000 / 120;
    expect(p.tick(t)).toBe(true);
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

describe("idle and hidden frame work", () => {
  it("sleeps the whole loop while the tab or app is in the background", () => {
    expect(frameWork({ hidden: true, still: false, sizeDue: false, stillFrames: 0 })).toEqual({
      runLoop: false,
      updateScene: false,
      render: false,
    });
    // A wiped canvas behind a hidden pause still isn't drawn: the OS isn't showing it.
    expect(frameWork({ hidden: true, still: true, sizeDue: true, stillFrames: 0 }).runLoop).toBe(false);
  });

  it("keeps an online match stepping while hidden, and only skips drawing", () => {
    // The host's steps are the match (snapshots every third step). Sleeping that
    // loop would freeze guests, not just match the browser slowing background rAF.
    expect(frameWork({ hidden: true, still: false, sizeDue: false, stillFrames: 0, online: true })).toEqual({
      runLoop: true,
      updateScene: false,
      render: false,
    });
    expect(frameWork({ hidden: true, still: true, sizeDue: true, stillFrames: 0, online: true }).runLoop).toBe(true);
    expect(frameWork({ hidden: true, still: true, sizeDue: true, stillFrames: 0, online: true }).render).toBe(false);
  });

  it("freezes the 3D behind a still pause menu and skips most redraws", () => {
    expect(STILL_REDRAW).toBe(30);
    expect(frameWork({ hidden: false, still: true, sizeDue: false, stillFrames: 0 })).toEqual({
      runLoop: true,
      updateScene: false,
      render: true,
    });
    expect(frameWork({ hidden: false, still: true, sizeDue: false, stillFrames: 2 }).render).toBe(false);
    expect(frameWork({ hidden: false, still: true, sizeDue: false, stillFrames: 30 }).render).toBe(true);
    expect(frameWork({ hidden: false, still: true, sizeDue: true, stillFrames: 7 }).render).toBe(true);
  });

  it("plays and live menus still update and draw", () => {
    expect(frameWork({ hidden: false, still: false, sizeDue: false, stillFrames: 0 })).toEqual({
      runLoop: true,
      updateScene: true,
      render: true,
    });
  });
});

describe("steady frame rate", () => {
  const run = (st: Steady, ms: number, seconds: number) => {
    const seen: Array<30 | 60> = [];
    for (let t = 0; t < seconds * 1000; t += ms) {
      const r = st.frame(ms);
      if (r) seen.push(r);
    }
    return seen;
  };

  it("stays at 60 while frames keep up, even with a few slow ones", () => {
    const st = new Steady();
    let changed = false;
    for (let i = 0; i < 3000; i++) if (st.frame(i % 10 === 0 ? 30 : 16.7)) changed = true;
    expect(changed).toBe(false);
    expect(st.target).toBe(60);
  });

  it("drops to 30 when a fight keeps missing 60", () => {
    const st = new Steady();
    expect(run(st, 28, 5)).toEqual([30]);
    expect(st.target).toBe(30);
  });

  it("tries 60 again later, and waits longer when it still doesn't hold", () => {
    const st = new Steady();
    run(st, 28, 5);
    // 40 s at 30, then a try at 60 that fails.
    expect(run(st, 33.3, 40.2)).toEqual([60]);
    expect(run(st, 28, 5)).toEqual([30]);
    // Next try waits about 80 s, not 40.
    let waited = 0;
    while (st.target === 30 && waited < 200) waited += st.frame(33.3) ? 0 : 0.0333;
    expect(waited).toBeGreaterThan(75);
    expect(waited).toBeLessThan(85);
    // This time 60 holds.
    expect(run(st, 16.7, 20)).toEqual([]);
    expect(st.target).toBe(60);
  });

  it("stays at 30 on a warm phone instead of trying 60 again", () => {
    const st = new Steady();
    st.hold();
    run(st, 28, 5);
    expect(st.target).toBe(30);
    expect(run(st, 33.3, 600)).toEqual([]);
    expect(st.target).toBe(30);
    // A warm phone that still keeps 60 isn't pushed down.
    const ok = new Steady();
    ok.hold();
    expect(run(ok, 16.7, 60)).toEqual([]);
    expect(ok.target).toBe(60);
  });
});
