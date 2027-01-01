import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BITE } from "./bite";
import { type BiteLook, CLAMP, shutJaws, startBite, stepBite } from "./bitelook";
import { BiteSplash, crownGeo, waveGeo } from "./bitesplash";

const DT = 1 / 60;
const SHIP = { x: 30, z: -20, h: 0.7 };

/** What's drawn in `scene`: how many meshes, and how many pieces altogether. */
function drawn(scene: THREE.Scene): { meshes: number; drops: number } {
  let meshes = 0;
  let drops = 0;
  scene.traverseVisible((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || (m.isInstancedMesh && !m.count)) return;
    meshes++;
    if (m.isInstancedMesh) drops += m.count;
  });
  return { meshes, drops };
}

/** A whole bite, its jaws shut 0.3 s after the ship goes; `each` is told the time and the bite. */
function bite(splash: BiteSplash, amount: number, each: (t: number, b: BiteLook | null) => void, far = 3): void {
  let b: BiteLook | null = startBite();
  for (let t = 0; t < far; t += DT) {
    if (b && b.shut < 0 && t >= BITE.gape + 0.3) {
      shutJaws(b);
      splash.snap(SHIP, SHIP.x + 4, SHIP.z + 4, amount);
    }
    if (b && !stepBite(b, DT)) b = null;
    if (b) splash.frame(b, SHIP, DT, amount);
    splash.update(DT);
    each(t, b);
  }
}

describe("the water a bite throws up", () => {
  it("is built of sound shapes: a crown standing on the water, and a wave down both sides of a bow", () => {
    for (const geo of [crownGeo(), waveGeo()]) {
      const at = geo.getAttribute("position").array;
      expect(Array.from(at).every(Number.isFinite)).toBe(true);
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox!;
      expect(min.y).toBeGreaterThan(-0.5);
      expect(max.y).toBeGreaterThan(0.8);
      // As far to one side as to the other, near enough.
      expect(Math.abs(max.x + min.x)).toBeLessThan(0.5);
      expect(Math.max(...geo.index!.array)).toBeLessThan(at.length / 3);
    }
  });

  it("runs off the jaws, stands up as they shut, and is all gone two seconds later", () => {
    const scene = new THREE.Scene();
    const splash = new BiteSplash(scene);
    expect(drawn(scene)).toEqual({ meshes: 0, drops: 0 });
    const seen: Array<{ t: number; meshes: number; drops: number }> = [];
    bite(splash, 1, (t) => seen.push({ t, ...drawn(scene) }));
    const at = (t: number) => seen[Math.round(t / DT)];
    expect(at(0.3).drops).toBeGreaterThan(8);
    // The bow wave while it goes, then the crown with drops flying out of it.
    expect(at(BITE.gape + 0.2).meshes).toBeGreaterThan(1);
    expect(at(BITE.gape + 0.4 + CLAMP).meshes).toBeGreaterThan(1);
    expect(at(BITE.gape + 0.4 + CLAMP).drops).toBeGreaterThan(at(0.3).drops);
    expect(seen[seen.length - 1]).toMatchObject({ meshes: 0, drops: 0 });
  });

  it("keeps out of the way till the jaws have been seen to shut, and stands up where they were then", () => {
    const scene = new THREE.Scene();
    const splash = new BiteSplash(scene);
    const ship = { ...SHIP };
    splash.snap(ship, 7, 9, 1);
    splash.toss(ship, 7, 9, 1, 0);
    // (The ship moves on. The water doesn't.)
    ship.x += 30;
    let t = DT;
    for (; t < CLAMP - DT / 2; t += DT) {
      splash.update(DT);
      expect(drawn(scene), `at ${t}`).toEqual({ meshes: 0, drops: 0 });
    }
    for (; t < CLAMP + 0.1; t += DT) splash.update(DT);
    expect(drawn(scene).meshes).toBeGreaterThan(1);
    expect(drawn(scene).drops).toBeGreaterThan(60);
    const at = new THREE.Vector3();
    scene.traverseVisible((o) => {
      if (!(o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
      o.getWorldPosition(at);
      expect(Math.hypot(at.x - 7, at.z - 9)).toBeLessThan(3);
    });
  });

  it("has no hard edge lying on the water: what's low fades out at its rim", () => {
    const points = (geo: THREE.BufferGeometry) => {
      const at = geo.getAttribute("position");
      const paint = geo.getAttribute("color");
      return Array.from({ length: at.count }, (_, i) => ({ x: at.getX(i), y: at.getY(i), z: at.getZ(i), solid: paint.getW(i) }));
    };
    // The bow wave's tail, where it runs out flat on the sea.
    const wave = points(waveGeo());
    const back = Math.min(...wave.map((p) => p.z));
    for (const p of wave) if (p.z < back + 0.4) expect(p.solid, `wave at ${p.x}, ${p.z}`).toBeLessThan(0.03);
    // The crown's wall beside and behind the jaws, no more than a line from the side.
    const crown = points(crownGeo());
    for (const p of crown) if (p.z < 0 && p.y > 0.03) expect(p.solid, `crown at ${p.x}, ${p.y}, ${p.z}`).toBeLessThan(0.03);
    // And the foam it stands in has no hole in the middle.
    expect(Math.min(...crown.map((p) => Math.hypot(p.x, p.z)))).toBeLessThan(0.05);
  });

  it("throws confetti up with whoever was in the jaws, and none when they shut on nobody", () => {
    const after = (caught: number, t: number, amount = 1, late = 0): number => {
      const scene = new THREE.Scene();
      const splash = new BiteSplash(scene);
      splash.snap(SHIP, 0, 0, amount);
      for (let i = 0; i < caught; i++) splash.toss(SHIP, 0, 0, amount, late);
      let high = 0;
      for (let k = 0; k < t; k += DT) splash.update(DT);
      scene.traverseVisible((o) => {
        const m = o as THREE.InstancedMesh;
        if (m.isInstancedMesh && m.instanceColor) high += m.count;
      });
      return high;
    };
    expect(after(0, 0.3)).toBe(0);
    expect(after(1, 0.3)).toBeGreaterThan(30);
    expect(after(2, 0.3)).toBeGreaterThan(after(1, 0.3));
    expect(after(1, 0.3, 0.4)).toBeLessThan(after(1, 0.3) * 0.7);
    // (On a phone that hears late who it was, it doesn't wait all over again.)
    expect([after(1, 0.05), after(1, 0.05, 1, CLAMP + 0.1)]).toEqual([0, after(1, 0.3)]);
    // It flutters down for a while, longer than the water, and is gone.
    expect(after(1, 1.5)).toBeGreaterThan(15);
    expect(after(1, 5)).toBe(0);
  });

  it("never fills your view: the drops and the confetti that fly at you are drawn smaller", () => {
    const scene = new THREE.Scene();
    const splash = new BiteSplash(scene);
    // Your eye, right where it all comes flying.
    const eye = new THREE.Vector3(SHIP.x + 7, 3, SHIP.z + 7);
    splash.snap(SHIP, SHIP.x + 4, SHIP.z + 4, 1);
    splash.toss(SHIP, SHIP.x + 4, SHIP.z + 4, 1, 0);
    const m = new THREE.Matrix4();
    const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    let near = 0;
    for (let t = 0; t < 1.5; t += DT) {
      splash.update(DT, eye);
      scene.traverseVisible((o) => {
        const batch = o as THREE.InstancedMesh;
        if (!batch.isInstancedMesh) return;
        for (let i = 0; i < batch.count; i++) {
          batch.getMatrixAt(i, m);
          m.decompose(at, turn, size);
          const d = at.distanceTo(eye);
          if (d < 3) near++;
          expect(size.x / d).toBeLessThan(0.09);
        }
      });
    }
    expect(near).toBeGreaterThan(20);
  });

  it("is less with calm effects, and never more than it has room for, whoever bites at once", () => {
    const most = (amount: number, ships: number): number => {
      const scene = new THREE.Scene();
      const splash = new BiteSplash(scene);
      let n = 0;
      const all = Array.from({ length: ships }, () => startBite());
      for (let t = 0; t < 1.2; t += DT) {
        for (const b of all) {
          if (b.shut < 0 && t > 0.8) {
            shutJaws(b);
            splash.snap(SHIP, 0, 0, amount);
          }
          stepBite(b, DT);
          splash.frame(b, SHIP, DT, amount);
        }
        splash.update(DT);
        n = Math.max(n, drawn(scene).drops);
      }
      return n;
    };
    expect(most(0.4, 1)).toBeLessThan(most(1, 1) * 0.65);
    expect(most(1, 30)).toBeLessThanOrEqual(256);
  });
});
