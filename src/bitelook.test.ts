import { describe, expect, it } from "vitest";
import { BITE } from "./bite";
import { BiteCam, type BiteLook, bitePose, biteRing, shutJaws, startBite, stepBite, viewSide } from "./bitelook";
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
  /** Half the width of the picture, over how far off it is: a computer's or a phone's held sideways, and one held upright. */
  const WIDE = 1.07;
  const UPRIGHT = 0.29;
  interface Frame {
    t: number;
    k: number;
    eye: DeckEye;
    /** Which way the view looks, and how far the ship has gone. */
    yaw: number;
    gone: number;
  }
  /**
   * A bite at somebody `turn` radians to the left of the bow and `far` meters away: the bow swings round to them in the
   * first quarter second, the ship goes and the jaws shut on them. The view each frame.
   */
  function film(turn: number, { side = viewSide(turn, 20, 20), wide = WIDE, still = false, far = 13, hand = 1, caught = true } = {}): Frame[] {
    const cam = new BiteCam();
    const b = startBite();
    const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
    const prey = { x: dx * far, z: dz * far };
    const frames: Frame[] = [];
    for (let t = 0; t < 2.6; t += DT) {
      const gone = Math.min(far - 5, Math.max(0, t - BITE.gape) * BITE.pace);
      const ship = { x: dx * gone, z: dz * gone, h: turn * Math.min(1, t / BITE.mark) };
      if (gone >= far - 5 && b.shut < 0) {
        shutJaws(b, caught);
        b.spot = prey;
      }
      const on = stepBite(b, DT);
      cam.update(DT, on ? b : undefined, ship, on ? biteRing(b, ship, prey) : null, side, still);
      const eye: DeckEye = { x: ship.x, y: 9, z: ship.z - 15, tx: ship.x, ty: 2, tz: ship.z + 8 };
      cam.place(eye, 0, 1, wide, hand);
      frames.push({ t, k: cam.k, eye, yaw: Math.atan2(eye.tx - eye.x, eye.tz - eye.z), gone });
    }
    return frames;
  }
  /** The jaws shut on somebody 13 m away at this time. */
  const SNAP = BITE.gape + 8 / BITE.pace;
  const at = (all: Frame[], t: number): Frame => all[Math.round(t / DT)];
  /** Where (x, z) is across the picture: -1 its left edge, 1 its right. */
  const across = (f: Frame, x: number, z: number, wide: number): number => {
    const [dx, dz] = [x - f.eye.x, z - f.eye.z];
    return (dz * Math.sin(f.yaw) - dx * Math.cos(f.yaw)) / (dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)) / wide;
  };

  it("goes round to the ship's side, low over the water, to see the jaws from the side as they shut, and back again", () => {
    for (const turn of [0, 0.6, -0.6, 1.3, -1.3]) {
      const all = film(turn);
      const snap = at(all, SNAP);
      expect(snap.k, `turn ${turn}`).toBeGreaterThan(0.95);
      // (Square on to it is a quarter turn, 1.57.)
      expect(Math.abs(wrap(snap.yaw - turn)), `turn ${turn}`).toBeGreaterThan(1.1);
      expect(Math.abs(wrap(snap.yaw - turn)), `turn ${turn}`).toBeLessThan(1.7);
      expect(snap.eye.y).toBeLessThan(6);
      // Back where it would have been.
      expect(all[all.length - 1].k).toBe(0);
    }
  });

  it("holds still while the ship goes, so you see it cross the picture, its jaws and its prey in it and clear of the buttons", () => {
    for (const turn of [0, 0.6, -0.6, -1.3]) {
      for (const far of [9, 13, 14.4]) {
        const all = film(turn, { far });
        const go = at(all, BITE.gape + 0.02);
        const snap = at(all, BITE.gape + (far - 5) / BITE.pace);
        expect(snap.gone - go.gone).toBeGreaterThan(far - 6);
        expect(Math.hypot(snap.eye.tx - go.eye.tx, snap.eye.tz - go.eye.tz), `turn ${turn}, ${far} m`).toBeLessThan(0.7);
        const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
        // From the shark's eye, three meters ahead of the ship's middle, to whoever it's after.
        const ends = [across(go, dx * 3, dz * 3, WIDE), across(go, dx * far, dz * far, WIDE)];
        // (The thumb's buttons begin at 0.4. Left-handed they're on the left.)
        expect(Math.max(...ends), `turn ${turn}, ${far} m`).toBeLessThan(0.38);
        expect(Math.min(...ends), `turn ${turn}, ${far} m`).toBeGreaterThan(-0.7);
        const left = at(film(turn, { far, hand: -1 }), BITE.gape + 0.02);
        const others = [across(left, dx * 3, dz * 3, WIDE), across(left, dx * far, dz * far, WIDE)];
        expect(Math.min(...others), `left-handed, turn ${turn}, ${far} m`).toBeGreaterThan(-0.38);
        expect(Math.max(...others), `left-handed, turn ${turn}, ${far} m`).toBeLessThan(0.7);
      }
    }
  });

  it("stays to see them come flying out, and goes back sooner when the jaws shut on nobody", () => {
    // How long after the snap the view is still the bite's.
    const stays = (caught: boolean): number => film(0, { caught }).filter((f) => f.t > SNAP && f.k > 0.99).length * DT;
    expect(stays(true)).toBeGreaterThan(0.5);
    expect(stays(false)).toBeLessThan(0.35);
    expect(stays(false)).toBeGreaterThan(0.15);
  });

  it("has them both in the picture on a phone held upright too", () => {
    for (const turn of [0, -0.8]) {
      const go = at(film(turn, { wide: UPRIGHT }), BITE.gape + 0.02);
      const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
      expect(Math.abs(across(go, dx * 5, dz * 5, UPRIGHT)), `jaws, turn ${turn}`).toBeLessThan(0.95);
      expect(Math.abs(across(go, dx * 13, dz * 13, UPRIGHT)), `prey, turn ${turn}`).toBeLessThan(0.95);
    }
  });

  it("stands on the side that turns the view the least, and with its prey straight ahead, the one with more sea", () => {
    const turning = (turn: number, side: number): number => {
      const all = film(turn, { side });
      let sum = 0;
      for (let i = 1; all[i].t < SNAP; i++) sum += Math.abs(wrap(all[i].yaw - all[i - 1].yaw));
      return sum;
    };
    for (const turn of [0.3, 0.6, 1.3, -0.3, -0.6, -1.3]) {
      const side = viewSide(turn, 20, 20);
      expect(turning(turn, side), `turn ${turn}`).toBeLessThan(turning(turn, -side));
    }
    expect([viewSide(0, 20, 8), viewSide(0, 8, 20)]).toEqual([1, -1]);
    // Ashore on that side, it takes the other when that's not much farther round.
    expect([viewSide(0.3, -2, 20), viewSide(-0.3, 20, -2)]).toEqual([-1, 1]);
  });

  it("moves smoothly: no frame swings the view more than a few degrees, whichever way the bow whips", () => {
    for (const turn of [0, 0.6, -0.6, 1.3, -1.3]) {
      const all = film(turn);
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1].eye, all[i].eye];
        expect(Math.abs(wrap(all[i].yaw - all[i - 1].yaw)), `turn ${turn} at ${all[i].t}`).toBeLessThan(0.1);
        expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), `turn ${turn} at ${all[i].t}`).toBeLessThan(1.8);
      }
    }
  });

  it("stays where it is with Reduce motion", () => {
    for (const f of film(0.8, { still: true })) expect([f.k, f.eye.y, f.eye.ty]).toEqual([0, 9, 2]);
  });
});
