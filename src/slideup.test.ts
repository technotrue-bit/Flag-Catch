import { describe, expect, it } from "vitest";
import { SLIDE_UP, SlideUp } from "./slideup";

describe("sliding up off a held button", () => {
  it("fires once per slide, and again only after the thumb comes back down", () => {
    const s = new SlideUp();
    s.press(500);
    expect(s.move(490)).toBe(false);
    expect(s.move(500 - SLIDE_UP)).toBe(true);
    expect([s.move(460), s.move(440)]).toEqual([false, false]);
    expect(s.move(470)).toBe(false);
    expect(s.move(470 - SLIDE_UP)).toBe(true);
  });

  it("counts from the lowest the thumb has been, and starts fresh on each press", () => {
    const s = new SlideUp();
    s.press(500);
    expect(s.move(520)).toBe(false);
    expect(s.move(520 - SLIDE_UP)).toBe(true);
    s.press(480);
    expect(s.move(470)).toBe(false);
    expect(s.move(480 - SLIDE_UP)).toBe(true);
  });
});
