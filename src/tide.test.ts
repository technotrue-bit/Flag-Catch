/** The tide (tide.ts): the sea's level from the match's clock, and the rules that follow it. */
import { describe, expect, it } from "vitest";
import { TIDE, TIDE_CYCLE, nextTurn, tideLevel, tideShare, turnCalled, untilLevel } from "./tide";

const RANGE = { low: -1, high: 1 };

describe("the tide's clock", () => {
  it("stands two minutes at low tide, takes 20 seconds to come in, stands two minutes high, and goes out again", () => {
    expect(TIDE).toEqual({ hold: 120, move: 20, warn: 15 });
    expect(TIDE_CYCLE).toBe(280);
    for (const t of [0, 60, 119.9, 280, 330]) expect(tideShare(t), `${t} s`).toBe(0);
    for (const t of [140, 200, 259.9, 420]) expect(tideShare(t), `${t} s`).toBe(1);
    expect(tideShare(130)).toBeCloseTo(0.5, 6);
    expect(tideShare(270)).toBeCloseTo(0.5, 6);
    expect(tideLevel(RANGE, 0)).toBe(-1);
    expect(tideLevel(RANGE, 130)).toBeCloseTo(0, 6);
    expect(tideLevel(RANGE, 200)).toBe(1);
  });

  it("moves smoothly: never more than 3 mm a step", () => {
    let was = tideLevel(RANGE, 0);
    for (let i = 1; i < TIDE_CYCLE * 60 * 2; i++) {
      const now = tideLevel(RANGE, i / 60);
      expect(Math.abs(now - was)).toBeLessThan(0.003);
      was = now;
    }
  });

  it("knows the next turn, and when the ebb takes the sea below a level", () => {
    expect(nextTurn(0)).toEqual({ to: "high", in: 120 });
    expect(nextTurn(200)).toEqual({ to: "low", in: 60 });
    expect(nextTurn(125)).toEqual({ to: "high", in: 0 });
    expect(nextTurn(265)).toEqual({ to: "low", in: 0 });
    expect(nextTurn(281).in).toBeCloseTo(119, 6);
    // Half way down, half way through the ebb.
    expect(untilLevel(RANGE, 0, 200)).toBeCloseTo(70, 3);
    expect(untilLevel(RANGE, 0, 265)).toBeCloseTo(5, 3);
    // Below it already, at low tide and on the way in and out.
    expect(untilLevel(RANGE, 0, 10)).toBe(0);
    expect(untilLevel(RANGE, 0, 125)).toBe(0);
    expect(untilLevel(RANGE, 0, 275)).toBe(0);
    // Over it on the way in, it has the whole of high tide to come.
    expect(untilLevel(RANGE, 0, 135)).toBeCloseTo(135, 3);
    for (const t of [140, 200, 262, 266]) expect(tideLevel(RANGE, t + untilLevel(RANGE, -0.3, t))).toBeCloseTo(-0.3, 4);
  });

  it("reads a broken clock as low tide", () => {
    for (const t of [NaN, -1, -Infinity, Infinity]) {
      expect(tideShare(t), String(t)).toBe(0);
      expect(tideLevel(RANGE, t), String(t)).toBe(-1);
      expect(Number.isFinite(nextTurn(t).in), String(t)).toBe(true);
    }
  });

  it("calls each turn once, 15 seconds ahead, and not one a phone slept through", () => {
    const calls: Array<[number, string]> = [];
    for (let i = 1; i <= TIDE_CYCLE * 60 * 2; i++) {
      const to = turnCalled((i - 1) / 60, i / 60);
      if (to) calls.push([Math.round(i / 60), to]);
    }
    expect(calls).toEqual([
      [105, "high"],
      [245, "low"],
      [385, "high"],
      [525, "low"],
    ]);
    // A new match, a match opened again, a phone catching up after a while away.
    expect(turnCalled(0, 0)).toBeNull();
    expect(turnCalled(90, 107)).toBeNull();
    expect(turnCalled(300, 0)).toBeNull();
    expect(turnCalled(104.9, 105.4)).toBe("high");
  });
});
