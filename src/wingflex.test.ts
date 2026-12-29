import { describe, expect, it } from "vitest";
import { tune } from "./sim";
import { FLEX, flexFor, newFlex, stepFlex } from "./wingflex";

/** Fly at climb rates `vy(t)` for `time` seconds at `fps`: the bend and tilt each frame. */
const fly = (vy: (t: number) => number, time: number, fps = 60, down = false) => {
  const f = newFlex();
  return Array.from({ length: Math.round(time * fps) }, (_, i) => {
    stepFlex(f, vy(i / fps), down, 1 / fps);
    return { bend: f.bend.x, tilt: f.tilt.x };
  });
};

describe("the Stealth Eagle's wingtips", () => {
  it("tip their back edge up and bend up in a climb", () => {
    const { bend, tilt } = fly(() => tune.climbRate, 1.5).at(-1)!;
    expect(tilt).toBeCloseTo(FLEX.climbTilt, 1);
    expect(bend).toBeCloseTo(FLEX.climbBend, 1);
  });

  it("tip it down in a dive, by less", () => {
    const { bend, tilt } = fly(() => -tune.diveRate, 1.5).at(-1)!;
    expect(tilt).toBeLessThan(-0.15);
    expect(bend).toBeLessThan(-0.05);
    expect(-tilt).toBeLessThan(FLEX.climbTilt);
  });

  it("hold still in level flight and over gentle ground", () => {
    for (const s of fly((t) => Math.sin(t * 2) * FLEX.still, 5)) {
      expect(s.bend).toBeCloseTo(0, 5);
      expect(s.tilt).toBeCloseTo(0, 5);
    }
  });

  it("settle back once level again, without beating", () => {
    const s = fly((t) => (t < 1 ? 7 : 0), 3).map((q) => q.tilt);
    expect(Math.abs(s.at(-1)!)).toBeLessThan(0.01);
    // Up, back down past level by a touch, and still: it turns round no more than a few times, by very little.
    const past = Math.min(...s.slice(60));
    expect(past).toBeLessThan(0);
    expect(past).toBeGreaterThan(-0.05);
  });

  it("never jump, however quickly the stick is thrown about or however slow the phone", () => {
    for (const fps of [60, 30, 15]) {
      const s = fly((t) => (Math.floor(t / 0.25) % 2 ? -12 : 7), 6, fps);
      const most = Math.max(...s.map((q) => Math.abs(q.tilt)));
      expect(most).toBeLessThan(FLEX.climbTilt * 1.25);
      if (fps === 60) for (let i = 1; i < s.length; i++) expect(Math.abs(s[i].tilt - s[i - 1].tilt)).toBeLessThan(0.05);
    }
  });

  it("droop a little when it's set down", () => {
    expect(fly(() => -9, 2, 60, true).at(-1)!.bend).toBeCloseTo(-FLEX.rest, 2);
    expect(fly(() => -9, 2, 60, true).at(-1)!.tilt).toBeCloseTo(0, 2);
  });

  it("answer more to a harder climb, up to a point", () => {
    expect(flexFor(3).tilt).toBeGreaterThan(0);
    expect(flexFor(5).tilt).toBeGreaterThan(flexFor(3).tilt);
    expect(flexFor(20)).toEqual(flexFor(FLEX.climb));
  });
});
