import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Surface, TRACK_KEEP, TireCoat, Tracks, coatStep, sprayStyle, trackShare, wheelThrow } from "./spray";
import { shaderKey } from "./warm";

const v = () => ({ x: 0, y: 0, z: 0 });

describe("wheel spray", () => {
  it("throws back behind a ride going straight, and up", () => {
    const out = v();
    // Heading 0 faces +z.
    const share = wheelThrow(out, 0.8, -0.8, 0, 20, 0, 0, 1);
    expect(out.z).toBeLessThan(-3);
    expect(Math.abs(out.x)).toBeLessThan(1e-9);
    expect(out.y).toBeGreaterThan(1);
    expect(share).toBe(1);
  });

  it("throws forward when reversing", () => {
    const out = v();
    wheelThrow(out, 0, 0.8, 0, -8, 0, 0, 1);
    expect(out.z).toBeGreaterThan(1);
  });

  it("throws harder back while speeding up (wheelspin)", () => {
    const rolling = v();
    const spinning = v();
    wheelThrow(rolling, 0, -0.8, 0, 12, 0, 0, 1);
    wheelThrow(spinning, 0, -0.8, 0, 12, 0, 20, 1);
    expect(spinning.z).toBeLessThan(rolling.z - 2);
  });

  it("kicks out away from a turn, mostly off the outer wheels", () => {
    // Heading 0: the ride's left is +x. A left turn (turn > 0) throws to the right (-x).
    const leftWheel = v();
    const rightWheel = v();
    const inner = wheelThrow(leftWheel, 0.8, -0.8, 0, 15, 0.9, 0, 1);
    const outer = wheelThrow(rightWheel, -0.8, -0.8, 0, 15, 0.9, 0, 1);
    expect(leftWheel.x).toBeLessThan(-0.5);
    expect(rightWheel.x).toBeLessThan(-0.5);
    expect(outer).toBeGreaterThan(1.3);
    expect(inner).toBeLessThan(0.7);
    // And the other way for a right turn.
    const r = v();
    const rOuter = wheelThrow(r, 0.8, -0.8, 0, 15, -0.9, 0, 1);
    expect(r.x).toBeGreaterThan(0.5);
    expect(rOuter).toBeGreaterThan(1.3);
  });

  it("turns with the ride's heading", () => {
    // Facing +x (heading pi/2): straight-line spray goes to -x.
    const out = v();
    wheelThrow(out, 0, -0.8, Math.PI / 2, 20, 0, 0, 1);
    expect(out.x).toBeLessThan(-3);
    expect(Math.abs(out.z)).toBeLessThan(1e-6);
  });

  it("picks the spray for the ground: rain makes mud, snow leaves tracks, rock none", () => {
    expect(sprayStyle(Surface.Grass, true)).toBe(sprayStyle(Surface.Dirt, true));
    expect(sprayStyle(Surface.Grass, true)).not.toBe(sprayStyle(Surface.Grass, false));
    expect(sprayStyle(Surface.Snow, false).track).not.toBeNull();
    expect(sprayStyle(Surface.Snow, false).gravity).toBeLessThan(sprayStyle(Surface.Dirt, false).gravity);
    expect(sprayStyle(Surface.Rock, false).track).toBeNull();
    expect(sprayStyle(Surface.Plank, false).rate).toBe(0);
    expect(sprayStyle("water", false).track).toBeNull();
  });
});

describe("tire tracks", () => {
  it("fade back to the ground's own color (white, under multiply) and wrap at the cap", () => {
    const scene = new THREE.Scene();
    const t = new Tracks(scene);
    t.setLevel("low");
    expect(t.mesh.count).toBe(0);
    t.stamp(0, 0, 0, 0, 0, 1, 0.3, 0x606060);
    t.update(0.1);
    expect(t.mesh.count).toBe(1);
    const c = t.mesh.instanceColor!.array as Float32Array;
    expect(c[0]).toBeLessThan(0.5);
    t.update(TRACK_KEEP.low.life);
    expect(c[0]).toBe(1);
    for (let i = 0; i < TRACK_KEEP.low.cap + 10; i++) t.stamp(0, 0, i, 0, 0, i + 1, 0.3, 0x606060);
    t.update(0.01);
    expect(t.mesh.count).toBe(TRACK_KEEP.low.cap);
    t.clear();
    t.update(0.01);
    expect(t.mesh.count).toBe(0);
  });

  it("run on as one even trail, however long or wide the strips, with no dark bands where they meet", () => {
    // A tire's step and width, a helicopter's trail of blown ground, and a very short step.
    for (const [step, width] of [[1.1, 0.25], [0.7, 5.8], [0.3, 0.25]]) {
      const t = new Tracks(new THREE.Scene());
      for (let i = 0; i < 12; i++) t.stamp(0, 0, i * step, 0, 0, (i + 1) * step, width, 0x606060);
      const m = new THREE.Matrix4();
      const at = new THREE.Vector3();
      const size = new THREE.Vector3();
      const strips = Array.from({ length: 12 }, (_, i) => {
        t.mesh.getMatrixAt(i, m);
        m.decompose(at, new THREE.Quaternion(), size);
        return { z: at.z, long: size.z };
      });
      for (let z = 2 * step; z < 10 * step; z += 0.037) {
        const dark = strips.reduce((sum, s) => sum + trackShare(z - s.z, s.long), 0);
        expect(dark, `step ${step}, at ${z.toFixed(2)} m`).toBeCloseTo(1, 5);
      }
    }
  });

  it("lie along the ground they're given, on a hillside too, and as before without one", () => {
    const t = new Tracks(new THREE.Scene());
    const m = new THREE.Matrix4();
    const corner = (i: number, x: number, z: number) => {
      t.mesh.getMatrixAt(i, m);
      return new THREE.Vector3(x, 0, z).applyMatrix4(m);
    };
    // Along a slope that rises 1 in 2 toward +x, straight ahead: both sides stay the same 4 cm or so off it.
    const slope = new THREE.Vector3(-0.5, 1, 0).normalize();
    t.stamp(0, 0, 0, 0, 0, 0.7, 5.8, 0x606060, slope);
    for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
      const p = corner(0, x, z);
      expect(p.y - p.x * 0.5).toBeCloseTo(0.04, 5);
    }
    // A wheel's: level from side to side, and as steep as the way it went.
    t.stamp(0, 0, 0, 0, 0.5, 1, 0.25, 0x606060);
    expect(corner(1, -0.5, 0).y).toBeCloseTo(corner(1, 0.5, 0).y, 6);
    expect(corner(1, 0, 0.5).y - corner(1, 0, -0.5).y).toBeCloseTo(0.5 * (corner(1, 0, 0.5).z - corner(1, 0, -0.5).z), 6);
  });

  it("has a shader of its own kind, so the warm-up builds it", () => {
    const scene = new THREE.Scene();
    const t = new Tracks(scene);
    const plain = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 2);
    plain.setColorAt(0, new THREE.Color());
    expect(shaderKey(t.mesh)).not.toBe(shaderKey(plain));
    expect(t.mesh.parent).toBe(scene);
  });
});

describe("tire coat", () => {
  const white = new THREE.Color(1, 1, 1);
  const brown = new THREE.Color(0.2, 0.12, 0.05);

  it("builds up snow while driving on it, to what snow holds", () => {
    const c = { level: 0, color: new THREE.Color(0, 0, 0) };
    const snow = sprayStyle(Surface.Snow, false);
    for (let i = 0; i < 60; i++) coatStep(c, snow, white, 12, 0.1);
    expect(c.level).toBeGreaterThan(0.6);
    expect(c.level).toBeLessThanOrEqual(snow.stick + 1e-9);
    expect(c.color.r).toBeGreaterThan(0.9);
  });

  it("takes on fresh mud over old snow, and washes clean in water", () => {
    const c = { level: 0.8, color: white.clone() };
    const mud = sprayStyle(Surface.Grass, true);
    for (let i = 0; i < 40; i++) coatStep(c, mud, brown, 12, 0.1);
    expect(c.color.r).toBeLessThan(0.4);
    for (let i = 0; i < 40; i++) coatStep(c, sprayStyle("water", false), white, 12, 0.1);
    expect(c.level).toBe(0);
  });

  it("wears down slowly on hard ground", () => {
    const c = { level: 0.8, color: white.clone() };
    coatStep(c, sprayStyle(Surface.Rock, false), white, 10, 1);
    expect(c.level).toBeLessThan(0.8);
    expect(c.level).toBeGreaterThan(0.6);
  });

  it("paints its own wheels' tires, not their outline, nor other rides sharing the shape", () => {
    const tire = new THREE.Color("#3b3550");
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(18), 3));
    // Two triangles: the tread, then its outline.
    const cols = new Float32Array(18);
    for (let i = 0; i < 6; i++) tire.toArray(cols, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.setAttribute("aInk", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1]), 1));
    const mine = new THREE.Group();
    mine.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
    const theirs = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    const coat = new TireCoat([mine], tire);
    for (let i = 0; i < 80; i++) coat.step(sprayStyle(Surface.Snow, false), white, 12, 0.1);
    coat.paint();
    const painted = (mine.children[0] as THREE.Mesh).geometry;
    expect(painted).not.toBe(geo);
    const out = painted.attributes.color.array as Float32Array;
    expect(out[0]).toBeGreaterThan(0.6);
    expect(out[9]).toBeCloseTo(tire.r, 5);
    expect((theirs.geometry.attributes.color.array as Float32Array)[0]).toBeCloseTo(tire.r, 5);
  });
});
