import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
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

  it("every plane-like flyer has wingtips; the helicopter doesn't", () => {
    for (const def of Object.values(ANIMALS)) {
      if (!flies(def)) continue;
      if (def.id === "axolotl") expect(WINGTIPS[def.id]).toBeUndefined();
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
