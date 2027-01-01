import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ANIMALS, flies, isHeli } from "./animals";
import { Contrails, type Flight, OWN, Rush, SKY, WINGTIPS, contrailStrength, diveRush, stepSky } from "./contrail";
import { tune } from "./sim";

const flight = (): Flight => ({ h: 0, y: 0, vy: 0, turn: 0, pull: 0, seen: 0, high: false, sky: 0 });
/** Fly at `height(t)` over `ground(t)` for `time` seconds; the trail's strength each 60th of a second. */
const fly = (f: Flight, time: number, height: (t: number) => number, ground: (t: number) => number = () => 0): number[] =>
  Array.from({ length: Math.round(time * 60) }, (_, i) => {
    stepSky(f, height(i / 60), ground(i / 60), true, 1 / 60);
    return contrailStrength(f);
  });

describe("wingtip trails", () => {
  it("are always there up high, and never down among the others", () => {
    for (const h of [SKY.from, 10, tune.flyCeiling, 18]) expect(fly(flight(), 3, () => h).at(-1)).toBeGreaterThan(0.7);
    // Where a flyer cruises, and as high as one with a flag may go.
    for (const h of [tune.flyHeight, tune.flyCarryCeiling, 6]) expect(Math.max(...fly(flight(), 3, () => h))).toBe(0);
    // The edges are within what every flyer can reach.
    expect(SKY.until).toBeGreaterThan(tune.flyCarryCeiling);
    expect(SKY.from).toBeLessThan(tune.flyCeiling);
  });

  it("come on once going up and off once coming down, however long it hangs about at the edge", () => {
    const f = flight();
    // Bobbing right at the height they start at.
    const bob = fly(f, 20, (t) => SKY.from + Math.sin(t * 3) * 0.6);
    const on = bob.findIndex((s) => s > 0);
    expect(on).toBeGreaterThanOrEqual(0);
    expect(Math.min(...bob.slice(on + 60))).toBeGreaterThan(0.7);
    // And at the height they stop at.
    const low = fly(f, 20, (t) => SKY.until + Math.sin(t * 3) * 0.6);
    const off = low.findIndex((s) => s === 0);
    expect(off).toBeGreaterThanOrEqual(0);
    expect(Math.max(...low.slice(off))).toBe(0);
  });

  it("fade in and out rather than blinking", () => {
    const f = flight();
    const s = [...fly(f, 1, () => 12), ...fly(f, 1, () => 3)];
    for (let i = 1; i < s.length; i++) expect(Math.abs(s[i] - s[i - 1])).toBeLessThan(0.06);
    expect(s.at(-1)).toBe(0);
  });

  it("aren't cut by a cliff or a rooftop passing under", () => {
    // Up at 9 m, a 4 m step in the ground, and the flyer up over it in half a second.
    const s = fly(flight(), 4, (t) => 9 + 4 * Math.max(0, Math.min(1, (t - 2) / 0.5)), (t) => (t < 2 ? 0 : 4));
    expect(Math.min(...s.slice(60))).toBeGreaterThan(0.7);
  });

  it("get no lower down by turning or pulling up hard, and a touch stronger up high", () => {
    const f = { ...flight(), turn: 2.8, pull: 30 };
    expect(Math.max(...fly(f, 2, () => 6))).toBe(0);
    const level = flight();
    fly(level, 2, () => 12);
    fly(f, 2, () => 12);
    expect(contrailStrength(f)).toBeGreaterThan(contrailStrength(level));
  });

  it("stop at once for a flyer knocked out or set down", () => {
    const f = flight();
    fly(f, 2, () => 12);
    stepSky(f, 12, 0, false, 1 / 60);
    expect(contrailStrength(f)).toBe(0);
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

  it("clear away from right by the lens, where one would be a white sheet over the picture", () => {
    /** Each point of a trail flown past a camera `off` meters to the side of it: how far off the lens it is, and how solid. */
    const past = (off: number) => {
      const trails = new Contrails(new THREE.Scene());
      const cam = new THREE.PerspectiveCamera();
      cam.position.set(2 + off, 12, 10);
      for (let i = 0; i < 40; i++) {
        trails.feed(7, new Float32Array([-2, 12, i * 0.5, 2, 12, i * 0.5]), 0.8);
        trails.update(1 / 30, cam);
      }
      const col = trails.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      const pos = trails.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      return Array.from({ length: trails.mesh.geometry.drawRange.count / 6 }, (_, i) => {
        const mid = new THREE.Vector3().fromBufferAttribute(pos, i * 2).add(new THREE.Vector3().fromBufferAttribute(pos, i * 2 + 1)).multiplyScalar(0.5);
        return { far: mid.distanceTo(cam.position), solid: col.getW(i * 2) };
      });
    };
    const by = past(0.5);
    const clear = past(40);
    expect(by.filter((p) => p.far < 1.5).length).toBeGreaterThan(1);
    for (const [i, p] of by.entries()) {
      if (p.far < 1.5) expect(p.solid, `${p.far.toFixed(1)} m off`).toBe(0);
      if (p.far > 5) expect(p.solid, `${p.far.toFixed(1)} m off`).toBe(clear[i].solid);
    }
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

  it("round and round on the spot, are a curl behind the flyer and never a ring hanging over the fight", () => {
    const air = new Contrails(new THREE.Scene());
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(0, 40, -40);
    // Three times round at 15 m/s, 8 m out from the middle.
    for (let a = 0; a < Math.PI * 6; a += 15 / 8 / 60) {
      air.feed(7, new Float32Array([Math.cos(a) * 6.5, 12, Math.sin(a) * 6.5, Math.cos(a) * 9.5, 12, Math.sin(a) * 9.5]), 0.8);
      air.update(1 / 60, cam);
    }
    const pos = air.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = air.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
    // Which tenths of the way round have any trail to see.
    const seen = new Set<number>();
    for (let i = 0; i < col.count; i++) if (col.getW(i) > 0.02) seen.add(Math.floor((Math.atan2(pos.getZ(i), pos.getX(i)) / (Math.PI * 2) + 1) * 10) % 10);
    expect(seen.size).toBeGreaterThanOrEqual(2);
    expect(seen.size).toBeLessThanOrEqual(5);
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

  it("in a crowded sky your own never wait for a ribbon, and the rest go to the nearest", () => {
    const trails = new Contrails(new THREE.Scene());
    trails.setLevel("low");
    const cam = new THREE.PerspectiveCamera();
    const tips = new Float32Array(6);
    // Which of them are trailing: only a trail fed at its strength has a ribbon to its name.
    const live = () => new Set([...(trails as unknown as { live: Map<number, { id: number; attached: boolean }> }).live.values()].filter((t) => t.attached).map((t) => t.id));
    const frame = (f: number, ids: number[], away: (id: number) => number) => {
      for (const id of ids) {
        tips.set([id * 10, 12, f, id * 10 + 4, 12, f]);
        trails.feed(id, tips, 1, away(id));
      }
      trails.update(1 / 30, cam);
    };
    // Twenty others are up first, the farthest of them first; then you climb up there too.
    const others = Array.from({ length: 20 }, (_, i) => 20 - i);
    for (let f = 0; f < 10; f++) frame(f, others, (id) => id * 20);
    expect(live()).toEqual(new Set([1, 2, 3]));
    for (let f = 10; f < 20; f++) frame(f, [...others, 0], (id) => (id === 0 ? OWN : id * 20));
    expect(live()).toEqual(new Set([0, 1, 2, 3]));
    // Knocked out and straight back up somewhere else, with your old ones still fading.
    for (let f = 20; f < 24; f++) {
      tips.set([500, 12, f, 504, 12, f]);
      for (const id of others) {
        const t = new Float32Array([id * 10, 12, f, id * 10 + 4, 12, f]);
        trails.feed(id, t, 1, id * 20);
      }
      trails.feed(0, tips, 1, OWN);
      trails.update(1 / 30, cam);
    }
    expect(live()).toEqual(new Set([0, 1, 2, 3]));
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
