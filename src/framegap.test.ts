/** The frame clock never runs backwards (latency.ts frameGap), however slowly the game starts. */
import { describe, expect, it } from "vitest";
import { frameGap } from "./latency";
import main from "./main.ts?raw";

describe("the frame clock", () => {
  it("is the time between frames, and 0 for a frame stamped before the last", () => {
    expect(frameGap(1000, 1016.7)).toBeCloseTo(16.7, 6);
    expect(frameGap(3200, 1000)).toBe(0);
  });

  it("is what the frame loop goes by, and the loop never moves its clock back", () => {
    expect(main).toContain("const gap = frameGap(last, now);");
    expect(main).toContain("last = Math.max(last, now);");
    expect(main).not.toMatch(/=\s*now - last;/);
  });
});
