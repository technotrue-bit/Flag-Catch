import { describe, expect, it } from "vitest";
import { looksLikePhone } from "./device";
import { loadSettings } from "./settings";

describe("looksLikePhone", () => {
  it("is true for an iPhone 13 Pro Max (428 x 926 at 3x, touch)", () => {
    expect(looksLikePhone({ coarsePointer: true, pixelRatio: 3, shortSide: 428 })).toBe(true);
  });
  it("is false for an iPad, a laptop, and a mouse-driven screen", () => {
    expect(looksLikePhone({ coarsePointer: true, pixelRatio: 2, shortSide: 820 })).toBe(false);
    expect(looksLikePhone({ coarsePointer: false, pixelRatio: 2, shortSide: 900 })).toBe(false);
    expect(looksLikePhone({ coarsePointer: false, pixelRatio: 3, shortSide: 428 })).toBe(false);
  });
  it("is false for a low-density screen or an unknown size", () => {
    expect(looksLikePhone({ coarsePointer: true, pixelRatio: 1, shortSide: 400 })).toBe(false);
    expect(looksLikePhone({ coarsePointer: true, pixelRatio: 3, shortSide: 0 })).toBe(false);
  });
});

describe("phone default graphics", () => {
  const store = (v: string | null) => ({ getItem: () => v, setItem: () => {}, removeItem: () => {} }) as never;
  it("starts a new phone on Normal and a new computer on High", () => {
    expect(loadSettings(store(null), false, true).graphics).toBe("normal");
    expect(loadSettings(store(null), false, false).graphics).toBe("high");
  });
  it("keeps what the player chose, phone or not", () => {
    expect(loadSettings(store(JSON.stringify({ graphics: "high" })), false, true).graphics).toBe("high");
  });
});
