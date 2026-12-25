import { describe, expect, it } from "vitest";
import { isApp, isPortal } from "./portal";

describe("portal build", () => {
  it("turns on from the build flag or ?portal", () => {
    expect(isPortal("1", "")).toBe(true);
    expect(isPortal(undefined, "?portal")).toBe(true);
    expect(isPortal(undefined, "?unlock=all&portal=1")).toBe(true);
  });
  it("stays off for the TrueAIGaming.com build", () => {
    expect(isPortal(undefined, "")).toBe(false);
    expect(isPortal("0", "?dev")).toBe(false);
  });
  it("knows the iPhone app from its build flag, ?app or the native shell", () => {
    expect(isApp("1", "", false)).toBe(true);
    expect(isApp(undefined, "?app", false)).toBe(true);
    expect(isApp(undefined, "", true)).toBe(true);
    expect(isApp(undefined, "?portal", false)).toBe(false);
  });
  it("counts the iPhone app as a portal copy (APP implies PORTAL menus)", () => {
    // PORTAL = APP || isPortal(...). The app hides Multiplayer, Leave and Full screen the same way.
    expect(isApp("1", "", false) || isPortal(undefined, "")).toBe(true);
    expect(isApp(undefined, "?app", false) || isPortal(undefined, "")).toBe(true);
    expect(isApp(undefined, "", false) || isPortal(undefined, "")).toBe(false);
  });
});
