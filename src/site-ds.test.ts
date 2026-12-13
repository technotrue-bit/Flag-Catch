import { describe, expect, it } from "vitest";
import { readDs } from "./site-ds";
import { holdDs, onSettings, savedSettings, setSetting, settings } from "./settings";

describe("DS mode from the site's game page", () => {
  it("reads only a well formed ask for this game", () => {
    expect(readDs({ type: "tag:ds", game: "flag-catch", v: 1, on: true }, "flag-catch")).toBe(true);
    expect(readDs({ type: "tag:ds", game: "flag-catch", v: 1, on: false }, "flag-catch")).toBe(false);
    expect(readDs({ type: "tag:ds", game: "other", on: true }, "flag-catch")).toBeNull();
    expect(readDs({ type: "tag:ds", game: "flag-catch", on: "yes" }, "flag-catch")).toBeNull();
    expect(readDs({ type: "tag:load", game: "flag-catch", on: true }, "flag-catch")).toBeNull();
    expect(readDs(null, "flag-catch")).toBeNull();
    expect(readDs("tag:ds", "flag-catch")).toBeNull();
  });

  it("holds DS mode on for the visit without saving it, then gives back the player's own choice", () => {
    setSetting("dsMode", false);
    let heard = 0;
    onSettings(() => heard++);
    holdDs(true);
    expect(settings.dsMode).toBe(true);
    expect(heard).toBe(1);
    // Any save while it's held keeps the player's own choice.
    expect(savedSettings().dsMode).toBe(false);
    holdDs(true);
    expect(heard).toBe(1);
    holdDs(false);
    expect(settings.dsMode).toBe(false);
    expect(heard).toBe(2);
    holdDs(false);
    expect(heard).toBe(2);
  });

  it("leaves a player who already plays in DS mode in it", () => {
    setSetting("dsMode", true);
    holdDs(true);
    holdDs(false);
    expect(settings.dsMode).toBe(true);
  });

  it("ends the hold when the player switches DS mode by hand", () => {
    setSetting("dsMode", false);
    holdDs(true);
    setSetting("dsMode", true);
    expect(savedSettings().dsMode).toBe(true);
    holdDs(false);
    expect(settings.dsMode).toBe(true);
    setSetting("dsMode", false);
  });
});
