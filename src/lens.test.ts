import { describe, expect, it } from "vitest";
import { lensBlit, stepSpring } from "./lens";
import { glassBg } from "./hud";

describe("DS mode's liquid glass", () => {
  it("copies a smaller square from under a lens and blows it up to the lens's size", () => {
    const b = lensBlit(100, 100, 30, 1.5, 400, 400)!;
    expect(b.sw).toBeCloseTo(40, 6);
    expect(b.sx).toBeCloseTo(80, 6);
    expect(b.dx).toBeCloseTo(-30, 6);
    expect(b.dw).toBeCloseTo(60, 6);
  });

  it("never reads outside the map, so Safari still draws a lens at the screen's edge", () => {
    for (const [cx, cy] of [[5, 5], [395, 200], [200, 398], [-10, -10]]) {
      const b = lensBlit(cx, cy, 30, 1.2, 400, 400);
      if (!b) continue;
      expect(b.sx).toBeGreaterThanOrEqual(0);
      expect(b.sy).toBeGreaterThanOrEqual(0);
      expect(b.sx + b.sw).toBeLessThanOrEqual(400 + 1e-9);
      expect(b.sy + b.sh).toBeLessThanOrEqual(400 + 1e-9);
      // The part drawn lines up with where those pixels would sit in the whole lens.
      expect(b.dw / b.sw).toBeCloseTo(1.2, 6);
      expect(b.dh / b.sh).toBeCloseTo(1.2, 6);
    }
    expect(lensBlit(-100, -100, 30, 1.2, 400, 400)).toBeNull();
  });

  it("wobbles past a press and settles, or snaps with reduced motion", () => {
    const s = { x: 0, v: 0 };
    let peak = 0;
    let t = 0;
    while (stepSpring(s, 1, 1 / 60) && t < 3) {
      peak = Math.max(peak, s.x);
      t += 1 / 60;
    }
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.3);
    expect(t).toBeLessThan(1);
    expect(s.x).toBe(1);
    const r = { x: 0, v: 0 };
    expect(stepSpring(r, 1, 1 / 60, true)).toBe(false);
    expect(r.x).toBe(1);
  });

  it("turns a button's solid colors to tinted glass and keeps its cooldown sweep", () => {
    expect(glassBg("#ff7847")).toBe("rgba(255,120,71,0.48)");
    expect(glassBg("conic-gradient(#3cbf7a 90deg, #8fa3b8 90deg)")).toBe("conic-gradient(rgba(60,191,122,0.48) 90deg, rgba(143,163,184,0.48) 90deg)");
    expect(glassBg("")).toBe("");
  });
});
