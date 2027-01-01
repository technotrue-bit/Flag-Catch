import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { bootText, Loading, type LoadingView } from "./loading";

function fakeView() {
  const log: string[] = [];
  let up = true;
  const view: LoadingView = {
    show(text) {
      up = true;
      log.push(`show ${text}`);
    },
    hide() {
      up = false;
      log.push("hide");
    },
    visible: () => up,
  };
  return { view, log, isUp: () => up };
}

function fakeRaf() {
  let queue: Array<() => void> = [];
  return {
    raf: (cb: () => void) => queue.push(cb),
    /** Runs one frame's callbacks. */
    step() {
      const now = queue;
      queue = [];
      for (const cb of now) cb();
    },
  };
}

describe("loading screen", () => {
  it("is in the page before any script, on the page's own sky, so the first paint is never blank or white", () => {
    expect(html).toContain('id="fc-loading"');
    expect(html.indexOf('id="fc-loading"')).toBeLessThan(html.indexOf('src="/src/boot.ts"'));
    const rule = html.match(/#fc-loading \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("background: #7cc4f2");
    expect(html).toMatch(/body \{[\s\S]*?background: #7cc4f2/);
  });

  it("covers the game at once and fades only on the way out, so a match being built never shows", () => {
    const up = html.match(/#fc-loading \{[^}]*\}/)?.[0] ?? "";
    const out = html.match(/#fc-loading\.out \{[^}]*\}/)?.[0] ?? "";
    expect(up).toContain("opacity: 1");
    expect(up).not.toMatch(/transition|animation/);
    expect(out).toMatch(/transition: opacity/);
  });

  it("says when it is putting a kept match back", () => {
    expect(bootText(true)).toMatch(/match back/);
    expect(bootText(false)).toBe("Loading…");
  });

  it("lifts only after the game has drawn a few frames", () => {
    const v = fakeView();
    const l = new Loading(v.view, fakeRaf().raf);
    l.done(3);
    l.drew();
    l.drew();
    expect(v.isUp()).toBe(true);
    l.drew();
    expect(v.isUp()).toBe(false);
  });

  it("frames drawn before the work is done do not lift it", () => {
    const v = fakeView();
    const l = new Loading(v.view, fakeRaf().raf);
    for (let i = 0; i < 10; i++) l.drew();
    expect(v.isUp()).toBe(true);
  });

  it("paints the screen before the work, then lifts after the new scene draws", () => {
    const v = fakeView();
    const f = fakeRaf();
    const l = new Loading(v.view, f.raf);
    v.view.hide();
    let ran = false;
    expect(l.loadThen("Loading match…", () => (ran = true))).toBe(true);
    expect(v.isUp()).toBe(true);
    f.step();
    expect(ran).toBe(false);
    f.step();
    expect(ran).toBe(true);
    for (let i = 0; i < 3; i++) l.drew();
    expect(v.isUp()).toBe(false);
  });

  it("a second tap while a load waits to start does nothing", () => {
    const v = fakeView();
    const f = fakeRaf();
    const l = new Loading(v.view, f.raf);
    let runs = 0;
    l.loadThen("a", () => runs++);
    expect(l.loadThen("b", () => runs++)).toBe(false);
    f.step();
    f.step();
    expect(runs).toBe(1);
    expect(l.busy).toBe(false);
  });

  it("waits for slow work that goes first, with the screen up, and goes on without it if it fails", async () => {
    for (const fail of [false, true]) {
      const v = fakeView();
      const f = fakeRaf();
      const l = new Loading(v.view, f.raf);
      let end = () => {};
      const first = () => new Promise<void>((ok, no) => (end = fail ? () => no(new Error("boom")) : ok));
      let ran = false;
      l.loadThen("a", () => (ran = true), undefined, first);
      f.step();
      f.step();
      expect(ran).toBe(false);
      expect(l.showing).toBe(true);
      expect(l.loadThen("b", () => {})).toBe(false);
      end();
      await new Promise((ok) => setTimeout(ok, 0));
      expect(ran).toBe(true);
      expect(l.busy).toBe(false);
    }
  });

  it("still lifts if the work throws", () => {
    const v = fakeView();
    const f = fakeRaf();
    const l = new Loading(v.view, f.raf);
    l.loadThen("x", () => {
      throw new Error("boom");
    });
    f.step();
    expect(() => f.step()).toThrow("boom");
    expect(l.busy).toBe(false);
    for (let i = 0; i < 3; i++) l.drew();
    expect(v.isUp()).toBe(false);
  });
});
