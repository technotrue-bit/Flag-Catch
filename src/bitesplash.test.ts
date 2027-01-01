import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BITE } from "./bite";
import { type BiteLook, shutJaws, startBite, stepBite } from "./bitelook";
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
    expect(at(BITE.gape + 0.4).meshes).toBeGreaterThan(1);
    expect(at(BITE.gape + 0.4).drops).toBeGreaterThan(at(0.3).drops);
    expect(seen[seen.length - 1]).toMatchObject({ meshes: 0, drops: 0 });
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
