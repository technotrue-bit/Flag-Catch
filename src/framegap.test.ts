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

  it("asks frameWork so a hidden tab and a still pause skip 3D work", () => {
    expect(main).toContain("frameWork({ hidden: document.hidden, still: stillView()");
    expect(main).toContain("online: !!net");
    expect(main).toContain("if (!work.runLoop)");
    expect(main).toContain("if (work.updateScene)");
    expect(main).toContain("else if (work.render || resized) look.render");
  });
});
