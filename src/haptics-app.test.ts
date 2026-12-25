import { describe, expect, it } from "vitest";
import { buzzLength, hapticImpact, sessionBatterySaver, showVibrateSetting } from "./haptics-app";

describe("iPhone haptics", () => {
  it("adds the on beats of a vibrate pattern", () => {
    expect(buzzLength(40)).toBe(40);
    expect(buzzLength([25, 35, 55])).toBe(80);
  });

  it("maps short, medium and long buzzes to impact styles", () => {
    expect(hapticImpact(12)).toBe("LIGHT");
    expect(hapticImpact(40)).toBe("MEDIUM");
    expect(hapticImpact([40, 40, 40])).toBe("HEAVY");
  });

  it("shows Vibration in the iPhone app even without navigator.vibrate", () => {
    expect(showVibrateSetting({ app: true, vibrateApi: false, padConnected: false })).toBe(true);
    expect(showVibrateSetting({ app: false, vibrateApi: false, padConnected: false })).toBe(false);
    expect(showVibrateSetting({ app: false, vibrateApi: true, padConnected: false })).toBe(true);
  });

  it("starts this visit at 30 fps in Low Power Mode", () => {
    expect(sessionBatterySaver(false, true)).toBe(true);
    expect(sessionBatterySaver(true, false)).toBe(true);
    expect(sessionBatterySaver(false, false)).toBe(false);
  });
});
