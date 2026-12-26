import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ANIMALS, flies, isHeli } from "./animals";
import { Contrails, Rush, WINGTIPS, coldness, contrailStrength, diveRush } from "./contrail";

describe("how cold the air is", () => {
  it("snowy maps, snow, winter and night are cold; lava never is", () => {
    expect(coldness("frost", "clear", "none", "day")).toBe(1);
    expect(coldness("snowpeak", "clear", "none", "day")).toBe(1);
    expect(coldness("home", "snow", "none", "day")).toBeGreaterThanOrEqual(0.9);
    expect(coldness("home", "clear", "christmas", "day")).toBeGreaterThan(coldness("home", "clear", "none", "day"));
    expect(coldness("home", "clear", "none", "night")).toBeGreaterThan(coldness("home", "clear", "none", "day"));
    expect(coldness("lava", "snow", "christmas", "night")).toBe(0);
    expect(coldness("dunes", "clear", "none", "day")).toBeLessThan(0.2);
  });
});

describe("wingtip trails", () => {
  const frost = coldness("frost", "clear", "none", "day");
  const dunes = coldness("dunes", "clear", "none", "day");
  const home = coldness("home", "clear", "none", "day");

  it("show up high in the cold, not down low cruising", () => {
    expect(contrailStrength(13, 1, 0, 0, frost)).toBeGreaterThan(0.6);
    expect(contrailStrength(2.2, 1, 0, 0, frost)).toBe(0);
    expect(contrailStrength(5, 1, 0, 0, frost)).toBeLessThan(0.05);
  });

  it("start lower the colder it is", () => {
    expect(contrailStrength(9, 1, 0, 0, frost)).toBeGreaterThan(contrailStrength(9, 1, 0, 0, home));
    expect(contrailStrength(13.5, 1, 0, 0, dunes)).toBeLessThan(0.05);
  });

  it("get stronger in hard turns and pull-ups", () => {
    const level = contrailStrength(9, 1, 0, 0, home);
    expect(contrailStrength(9, 1, 2.8, 0, home)).toBeGreaterThan(level);
    expect(contrailStrength(6, 1, 0, 30, frost)).toBeGreaterThan(contrailStrength(6, 1, 0, 0, frost));
  });

  it("need some speed", () => {
    expect(contrailStrength(13, 0.2, 0, 0, frost)).toBe(0);
  });

  it("every plane-like flyer has wingtips; the helicopters don't", () => {
    for (const def of Object.values(ANIMALS)) {
      if (!flies(def)) continue;
      if (isHeli(def)) expect(WINGTIPS[def.id]).toBeUndefined();
      else expect(WINGTIPS[def.id]).toBeDefined();
    }
  });

  it("draw one ribbon per tip while fed, then fade away and give their ribbons back", () => {
    const scene = new THREE.Scene();
    const trails = new Contrails(scene);
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(0, 20, -20);
    const tips = new Float32Array(6);
    for (let i = 0; i < 40; i++) {
      tips.set([-2, 12, i * 1.5, 2, 12, i * 1.5]);
      trails.feed(7, tips, 0.8);
      trails.update(1 / 30, cam);
    }
    expect(trails.trails).toBe(2);
    const col = trails.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
    let most = 0;
    for (let i = 0; i < col.count; i++) most = Math.max(most, col.getW(i));
    expect(most).toBeGreaterThan(0.2);
    // Stops being fed (out of sight, or landed): the trail hangs and fades.
    for (let i = 0; i < 200; i++) trails.update(1 / 30, cam);
    expect(trails.trails).toBe(0);
  });

  it("in a chase, clear away twice as fast, so the loops you've flown don't hang over the fight", () => {
    /** How long a trail is with you flying straight on at 15 m/s, how `brisk` the air is (m). */
    const long = (brisk: number) => {
      const trails = new Contrails(new THREE.Scene());
      const cam = new THREE.PerspectiveCamera();
      cam.position.set(0, 20, -20);
      for (let i = 0; i < 150; i++) {
        trails.feed(7, new Float32Array([-2, 12, i * 0.5, 2, 12, i * 0.5]), 0.8);
        trails.update(1 / 30, cam, brisk);
      }
      const col = trails.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      const pos = trails.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      let from = Infinity;
      for (let i = 0; i < col.count; i++) if (col.getW(i) > 0.01) from = Math.min(from, pos.getZ(i));
      return 149 * 0.5 - from;
    };
    expect(long(0)).toBeGreaterThan(25);
    expect(long(1)).toBeGreaterThan(long(0) * 0.4);
    expect(long(1)).toBeLessThan(long(0) * 0.6);
  });

  it("bend smoothly round a barrel roll instead of in straight pieces", () => {
    const air = new Contrails(new THREE.Scene());
    const camera = new THREE.PerspectiveCamera();
    let x = 0;
    let z = 0;
    // An Eagle's wingtip, flown at 12.5 m/s through a 0.72 s roll that flicks it 7.5 m aside.
    for (let t = 0; t < 0.72; t += 1 / 60) {
      const u = t / 0.72;
      const turn = -u * u * (3 - 2 * u) * Math.PI * 2;
      z += 12.5 / 60;
      x -= (Math.sin(Math.PI * u) * 16.4) / 60;
      const tip = (side: number) => [x + 1.55 * side * Math.cos(turn) - 2 * Math.sin(turn), 8 + 1.55 * side * Math.sin(turn) + 2 * Math.cos(turn), z];
      air.feed(0, [...tip(1), ...tip(-1)], 1);
      air.update(1 / 60, camera);
    }
    // The middle of the first ribbon, piece by piece, as it's drawn.
    const pos = air.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = air.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
    const mid = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i * 2).add(new THREE.Vector3().fromBufferAttribute(pos, i * 2 + 1)).multiplyScalar(0.5);
    let sharpest = 0;
    let pieces = 0;
    for (let i = 2; col.getW(i * 2) > 0; i++) {
      const a = mid(i - 1).sub(mid(i - 2));
      const b = mid(i).sub(mid(i - 1));
      if (a.length() < 0.05 || b.length() < 0.05) continue;
      pieces++;
      sharpest = Math.max(sharpest, a.angleTo(b));
    }
    expect(pieces).toBeGreaterThan(10);
    expect((sharpest * 180) / Math.PI).toBeLessThan(24);
  });

  it("never draw more ribbons than the Graphics setting allows", () => {
    const trails = new Contrails(new THREE.Scene());
    trails.setLevel("low");
    const cam = new THREE.PerspectiveCamera();
    const tips = new Float32Array(6);
    for (let f = 0; f < 10; f++) {
      for (let id = 0; id < 20; id++) {
        tips.set([id * 10, 12, f, id * 10 + 4, 12, f]);
        trails.feed(id, tips, 1);
      }
      trails.update(1 / 30, cam);
    }
    expect(trails.trails).toBeLessThanOrEqual(6);
  });
});

describe("the rush of a dive", () => {
  it("only when diving fast", () => {
    expect(diveRush(0, 1)).toBe(0);
    expect(diveRush(-3, 1)).toBe(0);
    expect(diveRush(-14, 1)).toBeGreaterThan(0.9);
    expect(diveRush(-14, 1)).toBeGreaterThan(diveRush(-14, 0.3));
  });

  it("draws streaks while diving and none once level", () => {
    const rush = new Rush(new THREE.Scene());
    const cam = new THREE.PerspectiveCamera();
    for (let i = 0; i < 30; i++) rush.update(1 / 30, cam, 1, 0, -12, 12, false);
    expect(rush.mesh.geometry.drawRange.count).toBeGreaterThan(0);
    for (let i = 0; i < 90; i++) rush.update(1 / 30, cam, 0, 0, 0, 12, false);
    expect(rush.mesh.geometry.drawRange.count).toBe(0);
  });
});
