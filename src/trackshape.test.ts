import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LINK, PAD, beltRound, rollTrack, rolling, trackLoop, trackShapes, trackWheels } from "./trackshape";

const belt = beltRound([[1.1, 0.42, 9], [-1.12, 0.42, 10], [-0.66, 0.262, 7], [0.66, 0.262, 7]], 36, [[0, 0.262, 7]]);
const long = belt.links * belt.pitch;
const around = Array.from({ length: 720 }, (_, k) => belt.at((k / 720) * long));
const corners = (g: THREE.BufferGeometry, name = "position") => {
  const a = g.attributes[name] as THREE.BufferAttribute;
  return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i));
};
const pose = (phase: number, side = 1) => trackShapes(belt, 0.42, side, 1, phase);
const KEYS = ["links", "band", "pads", "teeth", "holes"] as const;

describe("a belt", () => {
  it("is one closed loop, pulled tight: it touches every wheel it runs round and passes through none", () => {
    const [a, b] = [belt.at(0), belt.at(long - 1e-6)];
    expect(Math.hypot(a.z - b.z, a.y - b.y)).toBeLessThan(1e-4);
    for (const w of belt.wheels) {
      const near = Math.min(...around.map((p) => Math.hypot(p.z - w.z, p.y - w.y)));
      expect(near).toBeCloseTo(w.r, 2);
      expect(near).toBeGreaterThan(w.r - 1e-4);
    }
    // No gaps or doubling back: each step along it is as long as it says.
    around.forEach((p, i) => {
      const q = around[(i + 1) % around.length];
      expect(Math.hypot(p.z - q.z, p.y - q.y)).toBeLessThan(long / 720 + 1e-6);
      expect(Math.hypot(p.z - q.z, p.y - q.y)).toBeGreaterThan((long / 720) * 0.98);
    });
  });

  it("has a whole number of links to each wheel, so one link on it's back where it was", () => {
    for (const w of belt.wheels) expect(w.r * Math.PI * 2).toBeCloseTo(w.teeth * belt.pitch);
  });

  it("runs back over the top and forward along the ground", () => {
    const [top, low] = [around.reduce((a, b) => (b.y > a.y ? b : a)), around.reduce((a, b) => (b.y < a.y ? b : a))];
    expect(top.along[0]).toBeLessThan(-0.99);
    expect(top.out[1]).toBeGreaterThan(0.99);
    expect(low.along[0]).toBeGreaterThan(0.99);
    expect(low.out[1]).toBeLessThan(-0.99);
  });
});

describe("a track", () => {
  const [now, half, whole] = [0, 0.5, 1].map((p) => pose(p));

  it("looks just the same one link on, and is the same shape corner for corner in between", () => {
    for (const k of KEYS) {
      expect(half[k].index!.array.length, k).toBe(now[k].index!.array.length);
      expect(whole[k].attributes.position.count, k).toBe(now[k].attributes.position.count);
      const spots = new Set(corners(now[k]).map((p) => p.toArray().map((v) => Math.round(v * 500)).join()));
      let missing = 0;
      for (const p of corners(whole[k])) {
        const at = p.toArray().map((v) => v * 500);
        // (Rounding may fall either side.)
        const found = [0, 1, 2, 3, 4, 5, 6, 7].some((m) => spots.has(at.map((v, i) => ((m >> i) & 1 ? Math.floor(v) : Math.ceil(v))).join()));
        if (!found) missing++;
      }
      expect(missing, k).toBe(0);
    }
  });

  it("a bulldozer's has a bar across each link, its bright top a shape of its own that rolls with the rest", () => {
    const [a, b] = [0, 1].map((p) => trackShapes(belt, 0.42, 1, 1, p, true));
    expect(now.tips).toBeUndefined();
    const [tips, feet] = [corners(a.tips!), corners(a.pads)];
    expect(tips).toHaveLength(belt.links * 4);
    // Each top is as far off the belt as the highest of its bar.
    const off = (p: THREE.Vector3) => Math.min(...around.map((q) => Math.hypot(p.z - q.z, p.y - q.y)));
    const high = Math.max(...feet.slice(0, 200).map(off));
    for (const p of tips.slice(0, 40)) expect(off(p)).toBeCloseTo(high, 2);
    // One link on, each is where the next one was.
    for (const p of corners(b.tips!).slice(0, 40)) expect(Math.min(...tips.map((q) => q.distanceTo(p)))).toBeLessThan(1e-3);
  });

  it("the ride going forward, its top runs ahead and its foot stays put on the ground as the ride moves over it", () => {
    const step = belt.pitch / 2;
    corners(now.pads).forEach((p, i) => {
      const q = corners(half.pads)[i];
      if (p.y > 0.7 && Math.abs(p.z) < 0.5) expect(q.z - p.z).toBeCloseTo(step, 2);
      if (p.y < 0.03 && Math.abs(p.z) < 0.4) expect(q.z - p.z).toBeCloseTo(-step, 2);
    });
  });

  it("blended between its poses, what's on a wheel goes round it", () => {
    const [a, b, c] = [now, half, whole].map((s) => corners(s.holes));
    const wheel = belt.wheels[0];
    for (const t of [0.13, 0.25, 0.4, 0.77]) {
      const [l0, l1, l2] = [2 * (t - 0.5) * (t - 1), 4 * t * (1 - t), 2 * t * (t - 0.5)];
      a.slice(0, 40).forEach((p, i) => {
        const at = p.clone().multiplyScalar(l0).addScaledVector(b[i], l1).addScaledVector(c[i], l2);
        const out = (v: THREE.Vector3) => Math.hypot(v.z - wheel.z, v.y - wheel.y);
        expect(Math.abs(out(at) - out(p))).toBeLessThan(out(p) * 0.01);
      });
    }
  });

  it("faces out all round, and the left one mirrors the right", () => {
    const [p, n, open] = [corners(now.pads), corners(now.pads, "normal"), now.pads.attributes.open as THREE.BufferAttribute];
    p.forEach((at, i) => {
      // (The tops of the pads.)
      if (i % 20 >= 4 || open.getX(i) < 1) return;
      const spot = around.reduce((a, b) => (Math.hypot(b.z - at.z, b.y - at.y) < Math.hypot(a.z - at.z, a.y - at.y) ? b : a));
      expect(n[i].y * spot.out[1] + n[i].z * spot.out[0]).toBeGreaterThan(0.9);
    });
    const other = pose(0, -1);
    for (const k of KEYS) corners(other[k]).forEach((q, i) => expect(q.setX(-q.x).distanceTo(corners(now[k])[i])).toBeLessThan(1e-5));
  }, 20_000);

  it("its plain loop goes round all of it but the tips of its teeth, and its wheels stand inside it", () => {
    const loop = corners(trackLoop(belt, 0.42, 72));
    const [front, back] = [Math.max(...loop.map((p) => p.z)), Math.min(...loop.map((p) => p.z))];
    for (const p of corners(now.links)) {
      expect(p.z).toBeLessThan(front);
      expect(p.z).toBeGreaterThan(back);
    }
    for (const w of trackWheels(belt, 0.42, 1, 1)) {
      const r = belt.wheels.find((b) => b.z === w.z && b.y === w.y)!.r;
      for (const g of [w.rubber, w.steel]) if (g) for (const p of corners(g)) expect(Math.hypot(p.y, p.z)).toBeLessThan(r - 0.01);
    }
  });

  it("rolls: a track's blend goes by how far it's gone, either way, and anything else is left alone", () => {
    const meshes = [now, half, whole].map((s) => new THREE.Mesh(s.links));
    rolling(meshes[0], meshes[1], meshes[2], belt.pitch);
    const track = new THREE.Group().add(meshes[0]);
    const at = (links: number) => {
      expect(rollTrack(track, links * belt.pitch)).toBe(true);
      return [...meshes[0].morphTargetInfluences!];
    };
    for (const whole of [0, 7, -3]) at(whole).forEach((v) => expect(v).toBeCloseTo(0));
    at(4.5).forEach((v, i) => expect(v).toBeCloseTo(i ? 0 : 1));
    at(-0.5).forEach((v, i) => expect(v).toBeCloseTo(i ? 0 : 1));
    at(0.999999).forEach((v, i) => expect(v).toBeCloseTo(i ? 1 : 0, 4));
    expect(rollTrack(new THREE.Group().add(new THREE.Mesh(now.band)), 1)).toBe(false);
    expect(LINK + PAD).toBeLessThan(belt.pitch / 2);
  });
});
