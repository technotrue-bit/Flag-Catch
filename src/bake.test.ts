import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BAKE_SQUARES, SHADE_EDGE, bakeGrid, blurTwice, groundAt, heightGridOf, sampleShade, skyOpen, terrainSun, unpackDepth } from "./bake";
import { SUN_DIR } from "./atmos";

/** A ground grid built the way buildGround builds it: a PlaneGeometry laid flat, heights from `f`. */
function groundOf(w: number, l: number, segX: number, segZ: number, f: (x: number, z: number) => number) {
  const geo = new THREE.PlaneGeometry(w, l, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, f(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  return { geo, grid: heightGridOf(geo, segX + 1, segZ + 1) };
}

/** Heights on an nx by nz grid of squares `texel` wide, from `f` at square centers. */
function field(nx: number, nz: number, texel: number, f: (x: number, z: number) => number): Float32Array {
  const out = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) out[j * nx + i] = f((i + 0.5) * texel, (j + 0.5) * texel);
  return out;
}

const SUN_FLAT = Math.hypot(SUN_DIR.x, SUN_DIR.z);

describe("the bake's squares", () => {
  it("are half a meter on the usual maps and coarser on the giants, never past the budget", () => {
    const home = bakeGrid(-90, -186, 180, 372);
    expect(home.texel).toBe(0.5);
    expect(home.nx * home.texel).toBeGreaterThanOrEqual(180);
    const giant = bakeGrid(-320, -345, 640, 690);
    expect(giant.texel).toBeGreaterThan(0.5);
    // Two bytes a square: well under two megabytes even on the biggest map.
    expect(giant.nx * giant.nz).toBeLessThan(BAKE_SQUARES * 1.01);
    expect(giant.nx * giant.nz * 2).toBeLessThan(1.7e6);
  });
});

describe("the ground's height for the bake", () => {
  it("is the drawn ground's, triangle for triangle", () => {
    const { geo, grid } = groundOf(40, 30, 20, 15, (x, z) => 3 * Math.sin(x * 0.4) + 2 * Math.cos(z * 0.5) + (x * z) / 60);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    let worst = 0;
    for (let k = 0; k < 300; k++) {
      const x = -19.5 + ((k * 7.31) % 39);
      const z = -14.5 + ((k * 3.77) % 29);
      ray.set(new THREE.Vector3(x, 50, z), down);
      const hit = ray.intersectObject(mesh)[0];
      worst = Math.max(worst, Math.abs(hit.point.y - groundAt(grid, x, z)));
    }
    expect(worst).toBeLessThan(1e-4);
  });
});

describe("the hills' shadows", () => {
  it("leave flat ground in full sun", () => {
    const g = field(40, 40, 0.5, () => 2);
    expect(Math.min(...terrainSun(g, 40, 40, 0.5))).toBeCloseTo(1);
  });

  it("fall away from the sun, as long as the wall is tall", () => {
    // A wall 6 m tall across the middle, running along the sun's own sideways direction.
    const n = 160;
    const texel = 0.5;
    const along = { x: -SUN_DIR.z / SUN_FLAT, z: SUN_DIR.x / SUN_FLAT };
    const toSun = { x: SUN_DIR.x / SUN_FLAT, z: SUN_DIR.z / SUN_FLAT };
    const mid = (n * texel) / 2;
    const off = (x: number, z: number) => (x - mid) * toSun.x + (z - mid) * toSun.z;
    void along;
    const g = field(n, n, texel, (x, z) => (Math.abs(off(x, z)) < 1 ? 6 : 0));
    const lit = terrainSun(g, n, n, texel, 1);
    const at = (d: number) => {
      const x = mid + toSun.x * d;
      const z = mid + toSun.z * d;
      return lit[Math.floor(z / texel) * n + Math.floor(x / texel)];
    };
    // On the sun's side: sun. Behind the wall: shade, out to about its height over how steeply the sun climbs.
    expect(at(6)).toBeGreaterThan(0.95);
    expect(at(-2)).toBeLessThan(0.1);
    const reach = 6 / (SUN_DIR.y / SUN_FLAT);
    expect(at(-1 - reach * 0.6)).toBeLessThan(0.3);
    expect(at(-1 - reach * 1.6)).toBeGreaterThan(0.9);
  });
});

describe("the sky's reach (ambient occlusion)", () => {
  const n = 80;
  const texel = 0.5;
  const flat = field(n, n, texel, () => 1);

  it("is full over open ground and down an even slope", () => {
    expect(Math.min(...skyOpen(flat.slice(), flat, n, n, texel))).toBeCloseTo(1);
    const slope = field(n, n, texel, (x, z) => 0.3 * x + 0.1 * z);
    const open = skyOpen(slope.slice(), slope, n, n, texel);
    // Away from the grid's edges, which see their own edge repeated.
    let least = 1;
    for (let j = 20; j < 60; j++) for (let i = 20; i < 60; i++) least = Math.min(least, open[j * n + i]);
    expect(least).toBeGreaterThan(0.97);
  });

  it("darkens the ground round the foot of a rock, less the farther from it", () => {
    // A 1.5 m rock, 2 m across, in the middle.
    const h = field(n, n, texel, (x, z) => (Math.hypot(x - 20, z - 20) < 1 ? 2.5 : 1));
    const open = skyOpen(h, flat, n, n, texel);
    const at = (d: number) => open[Math.floor(20 / texel) * n + Math.floor((20 + d) / texel)];
    expect(at(1.25)).toBeLessThan(0.85);
    expect(at(1.25)).toBeLessThan(at(3));
    expect(at(3)).toBeLessThan(at(8));
    expect(at(8)).toBeGreaterThan(0.97);
  });

  it("darkens the bottom of a crease and leaves the ridge open", () => {
    const vee = field(n, n, texel, (x) => 0.8 * Math.abs(x - 20));
    const open = skyOpen(vee.slice(), vee, n, n, texel);
    const row = 40 * n;
    expect(open[row + Math.floor(20 / texel)]).toBeLessThan(0.9);
    const ridge = field(n, n, texel, (x) => -0.8 * Math.abs(x - 20));
    expect(skyOpen(ridge.slice(), ridge, n, n, texel)[row + Math.floor(20 / texel)]).toBeCloseTo(1);
  });

  it("is darkest under a tree's crown, but a tall tree shades no more than a short wall would", () => {
    const tall = field(n, n, texel, (x, z) => (Math.hypot(x - 20, z - 20) < 2 ? 9 : 1));
    const short = field(n, n, texel, (x, z) => (Math.hypot(x - 20, z - 20) < 2 ? 4 : 1));
    const mid = Math.floor(20 / texel) * n + Math.floor(20 / texel);
    const a = skyOpen(tall, flat, n, n, texel)[mid];
    const b = skyOpen(short, flat, n, n, texel)[mid];
    expect(a).toBeLessThan(0.6);
    expect(a).toBeCloseTo(b, 2);
  });
});

describe("the blur", () => {
  it("keeps an even field even and an average where it was", () => {
    const f = new Float32Array(30 * 20).fill(0.7);
    blurTwice(f, 30, 20, 3);
    for (const v of f) expect(v).toBeCloseTo(0.7);
    const spike = new Float32Array(31 * 31);
    spike[15 * 31 + 15] = 1;
    blurTwice(spike, 31, 31, 2);
    expect(spike.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
    expect(spike[15 * 31 + 15]).toBeGreaterThan(spike[15 * 31 + 18]);
  });
});

describe("reading the bake", () => {
  it("unpacks three.js's packed depth", () => {
    // packDepthToRGBA from three.js's packing chunk.
    const pack = (v: number): number[] => {
      let vuf = Math.floor(v * 16777216);
      const af = v * 16777216 - vuf;
      const bf = (vuf / 256) % 1;
      vuf = Math.floor(vuf / 256);
      const gf = (vuf / 256) % 1;
      vuf = Math.floor(vuf / 256);
      return [vuf / 255, (gf * 256) / 255, (bf * 256) / 255, af].map((c) => Math.round(c * 255));
    };
    for (const v of [0.001, 0.25, 0.5, 0.731234, 0.999]) {
      const [r, g, b, a] = pack(v);
      expect(unpackDepth(r, g, b, a)).toBeCloseTo(v, 5);
    }
  });

  it("gives each square's own numbers at its middle, and blends between", () => {
    const grid = { x0: 10, z0: -4, texel: 0.5, nx: 3, nz: 2 };
    const data = new Uint8Array([0, 255, 255, 255, 255, 0, 51, 102, 0, 0, 255, 255]);
    const s = { sun: 0, sky: 0 };
    sampleShade(data, grid, 10.25, -3.75, s);
    expect(s.sun).toBeCloseTo(0);
    expect(s.sky).toBeCloseTo(1);
    sampleShade(data, grid, 10.25, -3.25, s);
    expect(s.sun).toBeCloseTo(0.2);
    expect(s.sky).toBeCloseTo(0.4);
    // Halfway between the first two squares.
    sampleShade(data, grid, 10.5, -3.75, s);
    expect(s.sun).toBeCloseTo(0.5);
    // Off the grid: the nearest square's.
    sampleShade(data, grid, -100, -100, s);
    expect(s.sun).toBeCloseTo(0);
  });

  it("cuts a shadow's edge closer than its squares, and never so close that it shows them", () => {
    const [from, to] = SHADE_EDGE;
    // Evenly about the middle, near enough, so a shadow stays the size of what casts it.
    expect((from + to) / 2).toBeGreaterThan(0.45);
    expect((from + to) / 2).toBeLessThan(0.6);
    expect(to - from).toBeLessThan(0.8);
    expect(to - from).toBeGreaterThan(0.4);
  });
});
