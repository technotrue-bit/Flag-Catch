import { describe, expect, it } from "vitest";
import { BITE } from "./bite";
import { BITE_VIEW, BiteCam, type BiteLook, bitePose, biteRing, shutJaws, startBite, stepBite } from "./bitelook";
import type { DeckEye } from "./deckcam";

const DT = 1 / 60;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Plays a bite on a screen that hears the jaws shut after `snap` seconds (never, if it's 0): its pose each frame. */
function play(snap: number, far = 3): Array<{ t: number; on: boolean; open: number; pitch: number; lift: number; along: number }> {
  const b: BiteLook = startBite();
  const out = [];
  for (let t = 0; t < far; t += DT) {
    if (snap && t >= snap && b.shut < 0) shutJaws(b);
    out.push({ t, on: stepBite(b, DT), ...bitePose(b) });
  }
  return out;
}

describe("how a bite looks", () => {
  const snap = BITE.gape + 0.3;
  const all = play(snap);
  const at = (t: number) => all[Math.round(t / DT)];

  it("is a tell you can't miss: wide open a fifth of a second in, the bow reared up, and so till the jaws shut", () => {
    expect(at(0.2).open).toBeGreaterThan(0.9);
    for (const p of all) if (p.t > 0.2 && p.t < snap - DT) expect(p.open, `at ${p.t}`).toBeGreaterThan(0.85);
    expect(at(BITE.gape).pitch).toBeGreaterThan(0.18);
    // It draws back before it goes.
    expect(at(BITE.gape - 0.05).along).toBeLessThan(-0.3);
  });

  it("snaps: shut within a tenth of a second, the bow slammed down, and level again in under a second", () => {
    expect(at(snap + 0.1).open).toBeLessThan(0.15);
    expect(Math.min(...all.filter((p) => p.t > snap && p.t < snap + 0.35).map((p) => p.pitch))).toBeLessThan(-0.06);
    const end = at(snap + 0.95);
    for (const v of [end.open, end.pitch, end.lift, end.along]) expect(Math.abs(v)).toBeLessThan(0.02);
    expect(all[all.length - 1]).toMatchObject({ on: false, open: 0, pitch: 0, lift: 0, along: 0 });
  });

  it("never turns its jaws inside out, and never jumps from one frame to the next but to snap", () => {
    for (const [i, p] of all.entries()) {
      expect(p.open).toBeGreaterThanOrEqual(0);
      expect(p.open).toBeLessThan(1.2);
      if (!i) continue;
      const q = all[i - 1];
      expect(Math.abs(p.pitch - q.pitch), `pitch at ${p.t}`).toBeLessThan(0.07);
      expect(Math.abs(p.along - q.along), `along at ${p.t}`).toBeLessThan(0.3);
      if (p.t < snap - DT || p.t > snap + 0.12) expect(Math.abs(p.open - q.open), `open at ${p.t}`).toBeLessThan(0.16);
    }
  });

  it("shuts by itself on a phone that never hears the snap", () => {
    const lost = play(0);
    expect(lost[Math.round((BITE.gape + BITE.surge / BITE.pace + 0.6) / DT)].open).toBeLessThan(0.1);
    expect(lost[lost.length - 1].on).toBe(false);
  });
});

describe("the ring on whoever a bite is for", () => {
  const ship = { x: 0, z: 0, h: 0 };
  it("stays on its prey while the bow follows them, then holds where the jaws will shut", () => {
    const b = startBite();
    stepBite(b, 0.1);
    expect(biteRing(b, ship, { x: 2, z: 11 })).toMatchObject({ x: 2, z: 11 });
    // (By the time it stops following them, the bow is on them.)
    const onto = { x: 0, z: 0, h: Math.atan2(2, 11) };
    for (let t = 0.1; t < BITE.mark + 0.03; t += DT) {
      stepBite(b, DT);
      biteRing(b, onto, { x: 2, z: 11 });
    }
    const held = biteRing(b, onto, { x: 2, z: 11 })!;
    stepBite(b, DT);
    // They swim off; the ring, and the ship, go where they were.
    const later = biteRing(b, { x: 0, z: 1, h: Math.atan2(2, 11) }, { x: 7, z: 12 })!;
    expect([later.x, later.z]).toEqual([held.x, held.z]);
    expect(Math.hypot(held.x - 2, held.z - 11)).toBeLessThan(1);
    expect(held.r).toBeCloseTo(BITE.width, 1);
  });

  it("is no farther off than the ship can get to, and gone once the jaws are shut", () => {
    const b = startBite();
    stepBite(b, BITE.mark + 0.05);
    const at = biteRing(b, ship, { x: 0, z: 40 })!;
    expect(Math.hypot(at.x, at.z)).toBeLessThanOrEqual(BITE.jaws + BITE.surge + 0.01);
    shutJaws(b);
    stepBite(b, DT);
    expect(biteRing(b, ship, { x: 0, z: 40 })).toBeNull();
  });
});

describe("the view of your own bite", () => {
  /** A bite with the bow swinging `turn` radians round in the first quarter second, its view each frame. */
  function film(turn: number, still = false) {
    const cam = new BiteCam();
    const b = startBite();
    const frames: Array<{ t: number; k: number; eye: DeckEye; off: number }> = [];
    for (let t = 0; t < 2.6; t += DT) {
      if (t >= 0.75 && b.shut < 0) shutJaws(b);
      const on = stepBite(b, DT);
      const h = turn * Math.min(1, t / BITE.mark);
      cam.update(DT, on ? b : undefined, { x: 0, z: 0, h }, 0, 1, still);
      const eye: DeckEye = { x: 0, y: 9, z: -15, tx: 0, ty: 2, tz: 8 };
      cam.place(eye, 0, 1);
      frames.push({ t, k: cam.k, eye, off: Math.abs(wrap(Math.atan2(eye.tx - eye.x, eye.tz - eye.z) - h)) });
    }
    return frames;
  }

  it("slides round to the ship's side, near and low, to see into its mouth, and back again", () => {
    for (const turn of [0, 0.6, -0.6, 1.3, -1.3]) {
      const all = film(turn);
      const snap = all[Math.round(0.75 / DT)];
      expect(snap.k, `turn ${turn}`).toBeGreaterThan(0.95);
      expect(snap.off, `turn ${turn}`).toBeGreaterThan(0.35);
      expect(Math.hypot(snap.eye.x, snap.eye.z)).toBeLessThan(13);
      expect(snap.eye.y).toBeLessThan(8);
      expect(all[all.length - 1]).toMatchObject({ k: 0, eye: { x: 0, y: 9, z: -15 } });
    }
  });

  it("moves smoothly: no frame swings the view more than a few degrees, whichever way the bow whips", () => {
    for (const turn of [0, 0.6, -0.6, 1.3, -1.3]) {
      const all = film(turn);
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1].eye, all[i].eye];
        const dir = (e: DeckEye) => Math.atan2(e.tx - e.x, e.tz - e.z);
        expect(Math.abs(wrap(dir(b) - dir(a))), `turn ${turn} at ${all[i].t}`).toBeLessThan(0.1);
        expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), `turn ${turn} at ${all[i].t}`).toBeLessThan(1.1);
      }
    }
  });

  it("stays where it is with Reduce motion", () => {
    for (const f of film(0.8, true)) expect(f).toMatchObject({ k: 0, eye: { x: 0, y: 9, z: -15 } });
    expect(BITE_VIEW.back).toBeGreaterThan(8);
  });
});
