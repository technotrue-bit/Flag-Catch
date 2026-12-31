import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { audible } from "./audio";
import { BAD_FRAMES, FrameGuard, domErrorScreen } from "./stumble";

function guard() {
  const log: string[] = [];
  const g = new FrameGuard({
    again: () => log.push("next frame"),
    report: (err) => log.push(`report ${(err as Error).message}`),
    up: () => log.push("up"),
    stopped: () => log.push("stopped"),
  });
  const good = () => g.run(() => g.drew(), 0);
  const waited = () => g.run(() => {}, 0);
  const bad = () =>
    g.run(() => {
      throw new Error("oops");
    }, 0);
  return { g, log, good, waited, bad };
}

describe("a frame that goes wrong", () => {
  it("is skipped, and the match goes on: the next frame is asked for, and the error still reported", () => {
    const { log, good, bad } = guard();
    good();
    expect(log).toEqual(["up"]);
    bad();
    expect(log).toEqual(["up", "report oops", "next frame"]);
  });

  it("stops the game only when they keep coming", () => {
    const { log, good, bad } = guard();
    good();
    for (let i = 1; i < BAD_FRAMES; i++) bad();
    expect(log).not.toContain("stopped");
    log.length = 0;
    // The last one goes on up, where the page's error screen hears of it, and nothing more is drawn.
    expect(bad).toThrow("oops");
    expect(log).toEqual(["stopped"]);
    bad();
    expect(log).toEqual(["stopped"]);
  });

  it("is forgotten once one is drawn, but not by a refresh a fast screen only waited out", () => {
    const { log, good, waited, bad } = guard();
    good();
    for (let i = 0; i < 3 * BAD_FRAMES; i++) {
      bad();
      good();
    }
    expect(log).not.toContain("stopped");
    for (let i = 1; i < BAD_FRAMES; i++) {
      bad();
      waited();
    }
    expect(bad).toThrow("oops");
  });

  it("stops it at once before anything was ever drawn, and when a match can't be built", () => {
    const first = guard();
    expect(first.bad).toThrow("oops");
    expect(first.log).toEqual(["stopped"]);

    const { g, log, good } = guard();
    good();
    const build = () =>
      g.must(() => {
        throw new Error("no island");
      });
    expect(build).toThrow("no island");
    good();
    expect(log).toEqual(["up", "stopped"]);
  });
});

/** index.html's error screen, run on a page of stand-ins. */
function page() {
  const code = html.match(/<script id="fc-error-js">([\s\S]*?)<\/script>/)?.[1] ?? "";
  const on: Record<string, (e: unknown) => void> = {};
  const title = { textContent: "" };
  const detail = { textContent: "" };
  let tap = () => {};
  const button = { textContent: "", addEventListener: (_: string, f: () => void) => (tap = f) };
  const parts: Record<string, unknown> = { b: title, small: detail, button };
  const el = { dataset: {} as Record<string, string | undefined>, style: { display: "none" }, querySelector: (s: string) => parts[s] };
  const load = { style: { display: "" } };
  const document = { getElementById: (id: string) => (id === "boot-error" ? el : id === "fc-loading" ? load : null) };
  const waiting: Array<() => void> = [];
  let reloads = 0;
  new Function("document", "window", "setTimeout", "location", code)(
    document,
    { addEventListener: (kind: string, f: (e: unknown) => void) => (on[kind] = f) },
    (f: () => void) => waiting.push(f),
    { reload: () => reloads++ },
  );
  return {
    screen: domErrorScreen(document as unknown as Document),
    error: (message: string, filename: string) => on.error({ message, filename }),
    rejected: (reason: unknown) => on.unhandledrejection({ reason }),
    later: () => waiting.splice(0).forEach((f) => f()),
    tap: () => tap(),
    shown: () => el.style.display !== "none",
    says: () => `${title.textContent} / ${detail.textContent}`,
    reloads: () => reloads,
  };
}

it("the page's own scripts can all be read by a browser: one slip in one of them and it's gone without a word", () => {
  const scripts = [...html.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(scripts.length).toBeGreaterThanOrEqual(3);
  for (const code of scripts) expect(() => new Function(code), code.trim().slice(0, 90)).not.toThrow();
});

const OURS = "https://flag-catch.vercel.app/assets/main-DB849QNl.js";
const THEIRS = "https://flag-catch.vercel.app/";

describe("the error screen", () => {
  it("says so when the game can't start, with a button to try again", () => {
    const p = page();
    p.error("no 3D here", OURS);
    expect(p.shown()).toBe(true);
    expect(p.says()).toBe("Flag Pop could not start / no 3D here");
    p.tap();
    expect(p.reloads()).toBe(1);

    const q = page();
    q.rejected(new TypeError("Importing a module script failed."));
    expect(q.shown()).toBe(true);
  });

  it("never covers a running game for something else's error: a browser's own script, or a share that was canceled", () => {
    const p = page();
    p.screen.up();
    p.error("Can't find variable: _AutofillCallbackHandler", THEIRS);
    p.rejected("AbortError: Share canceled");
    p.error("oops", OURS);
    p.later();
    expect(p.shown()).toBe(false);
  });

  it("gives the game time to come up when another script fails during loading", () => {
    const p = page();
    p.error("undefined is not an object (evaluating '__gCrWeb.autofill')", THEIRS);
    expect(p.shown()).toBe(false);
    p.screen.up();
    p.later();
    expect(p.shown()).toBe(false);

    // It never came up: better a message than a loading screen for good.
    const q = page();
    q.error("Script error.", "");
    q.later();
    expect(q.shown()).toBe(true);
  });

  it("goes away by itself if the game comes up after all", () => {
    const p = page();
    p.rejected("something passing");
    expect(p.shown()).toBe(true);
    p.screen.up();
    expect(p.shown()).toBe(false);
  });

  it("says the game stopped when it did, over the match's own buttons", () => {
    const p = page();
    p.screen.up();
    p.screen.down();
    p.error("oops", OURS);
    expect(p.shown()).toBe(true);
    expect(p.says()).toBe("Flag Pop stopped / oops");
    const style = html.match(/<div id="boot-error" style="([^"]*)"/)?.[1] ?? "";
    expect(Number(style.match(/z-index:\s*(\d+)/)?.[1])).toBeGreaterThan(1e6);
    // Big enough for a thumb.
    expect(Number(html.match(/<div id="boot-error"[\s\S]*?<button[^>]*min-height:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(44);
  });
});

describe("a sound from nowhere", () => {
  it("isn't played, so a bad position can't stop the match", () => {
    expect(audible(0, 0.5)).toBe(true);
    expect(audible(0, 0.001)).toBe(false);
    expect(audible(Number.NaN, 0.5)).toBe(false);
    expect(audible(0, Number.NaN)).toBe(false);
    expect(audible(0, Number.POSITIVE_INFINITY)).toBe(false);
  });
});
