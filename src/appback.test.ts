import { describe, expect, it } from "vitest";
import { nativeBackKind } from "./appback";

describe("nativeBackKind", () => {
  it("pauses a live match (like Escape)", () => {
    expect(nativeBackKind(false, false)).toBe("pause");
  });

  it("closes a card when the menu nav consumed back", () => {
    expect(nativeBackKind(true, true)).toBe("nav");
  });

  it("leaves the app from a root menu with nothing to close", () => {
    expect(nativeBackKind(true, false)).toBe("exit");
  });
});
