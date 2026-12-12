/** Haptics (haptics.ts): how a buzz turns into iPhone ticks, the rapid-fire gate, and which way each device buzzes. */
import { describe, expect, it } from "vitest";
import { Gate, TICK_GAP, detectWay, isIos, pulses, tickTimes, totalOn } from "./haptics";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

describe("haptics", () => {
  it("reads a buzz's on pulses and total length", () => {
    expect(pulses(40)).toEqual([40]);
    expect(pulses([30, 30, 60])).toEqual([30, 60]);
    expect(pulses(0)).toEqual([]);
    expect(totalOn([40, 30, 40, 30, 90])).toBe(170);
  });

  it("turns a buzz into one iPhone tick per pulse, never closer than a tick apart", () => {
    expect(tickTimes(12)).toEqual([0]);
    expect(tickTimes(140)).toEqual([0, TICK_GAP]);
    expect(tickTimes([30, 30, 60])).toEqual([0, TICK_GAP]);
    expect(tickTimes([40, 60, 40])).toEqual([0, 100]);
    const t = tickTimes([40, 30, 40, 30, 90]);
    expect(t.length).toBe(3);
    for (let i = 1; i < t.length; i++) expect(t[i] - t[i - 1]).toBeGreaterThanOrEqual(TICK_GAP);
  });

  it("spaces out a stream of buzzes but lets separate streams through", () => {
    const g = new Gate();
    expect(g.allow("fire", 0, 120)).toBe(true);
    expect(g.allow("fire", 50, 120)).toBe(false);
    expect(g.allow("tap", 50, 40)).toBe(true);
    expect(g.allow("fire", 130, 120)).toBe(true);
  });

  it("uses the Vibration API where there is one, the switch tick on iPhone, and nothing elsewhere", () => {
    const vibrate = () => true;
    expect(detectWay({ userAgent: ANDROID, vibrate })).toBe("vibrate");
    expect(detectWay({ userAgent: IPHONE })).toBe("switch");
    expect(detectWay({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 })).toBe("switch");
    expect(detectWay({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 })).toBe("none");
    expect(detectWay(undefined)).toBe("none");
    expect(isIos({ userAgent: IPHONE })).toBe(true);
  });
});
