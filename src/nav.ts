/**
 * Moving round the menus with the arrow keys or a pad's d-pad. Anything a
 * finger can tap is marked with `navigable`; the ring goes to the nearest one
 * in the direction pressed, among those a finger could tap right now, so a
 * card over a menu keeps the ring on the card. A (or Enter) chooses, B (or
 * Escape) presses the card's back button, LB and RB flip through tabs.
 *
 * The geometry is pure (`pickNext`, `firstInReadingOrder`) so the tests can
 * run it; `createMenuNav` is the part that touches the page.
 */
import { settings } from "./settings";

export type Dir = "up" | "down" | "left" | "right";
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The rect to move to from `from` in `dir`, as an index into `rects`, or -1
 * when nothing lies that way. Left and right stay in the row (what shares it
 * wins over what's nearer but off to the side). Up and down go to the next
 * row, then to whatever in it is closest across, so a row that has its one
 * button at the far end is not skipped.
 */
export function pickNext(from: Rect, dir: Dir, rects: readonly Rect[]): number {
  const fcx = from.x + from.w / 2;
  const fcy = from.y + from.h / 2;
  const across = dir === "left" || dir === "right";
  const found: Array<{ i: number; gap: number; overlap: number; off: number }> = [];
  rects.forEach((r, i) => {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    if (across) {
      const ahead = dir === "right" ? r.x >= fcx - 1 && cx > fcx + 1 : r.x + r.w <= fcx + 1 && cx < fcx - 1;
      if (!ahead) return;
      found.push({
        i,
        gap: Math.max(0, dir === "right" ? r.x - (from.x + from.w) : from.x - (r.x + r.w)),
        overlap: Math.min(from.y + from.h, r.y + r.h) - Math.max(from.y, r.y),
        off: Math.abs(cy - fcy),
      });
    } else {
      const ahead = dir === "down" ? r.y >= fcy - 1 && cy > fcy + 1 : r.y + r.h <= fcy + 1 && cy < fcy - 1;
      if (!ahead) return;
      found.push({
        i,
        gap: Math.max(0, dir === "down" ? r.y - (from.y + from.h) : from.y - (r.y + r.h)),
        overlap: Math.min(from.x + from.w, r.x + r.w) - Math.max(from.x, r.x),
        off: Math.abs(cx - fcx),
      });
    }
  });
  if (!found.length) return -1;
  let pool = found;
  if (!across) {
    // The next row: everything about as near as the nearest.
    const near = Math.min(...found.map((f) => f.gap));
    pool = found.filter((f) => f.gap <= near + 16);
  }
  let best = pool[0];
  let bestScore = Infinity;
  for (const f of pool) {
    const side = f.overlap > 0 ? 0 : -f.overlap;
    const score = across ? (f.overlap > 0 ? 0 : 10000 + side * 2) + f.gap + f.off * 0.25 : side + f.off * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best.i;
}

/** The rect a reader meets first: the top row, then the left. */
export function firstInReadingOrder(rects: readonly Rect[]): number {
  let best = -1;
  let bestKey = Infinity;
  rects.forEach((r, i) => {
    const key = Math.round((r.y + r.h / 2) / 24) * 100000 + r.x + r.w / 2;
    if (key < bestKey) {
      bestKey = key;
      best = i;
    }
  });
  return best;
}

/** Rects in reading order, for Tab and Shift+Tab. */
export function readingOrder(rects: readonly Rect[]): number[] {
  return rects.map((_, i) => i).sort((a, b) => {
    const ra = rects[a];
    const rb = rects[b];
    const rowA = Math.round((ra.y + ra.h / 2) / 24);
    const rowB = Math.round((rb.y + rb.h / 2) / 24);
    return rowA - rowB || ra.x + ra.w / 2 - (rb.x + rb.w / 2);
  });
}

export interface NavOptions {
  /** "down": the element acts on pointerdown, not click (the HUD's quick buttons). */
  press?: "down";
  /** Pressed by B or Escape: Back, Done, Close, Resume. */
  back?: boolean;
  /** Where the ring starts when a screen opens. */
  primary?: boolean;
}

/** Mark something a finger can tap so the arrow keys and the d-pad reach it too. */
export function navigable<T extends HTMLElement>(node: T, opts: NavOptions = {}): T {
  node.dataset.nav = "";
  if (opts.press) node.dataset.press = opts.press;
  if (opts.back) node.dataset.back = "";
  if (opts.primary) node.dataset.primary = "";
  return node;
}

export interface MenuNav {
  /** Whether the ring is up: a key or the pad moved it since the last touch. */
  readonly on: boolean;
  move(dir: Dir): void;
  /** Tab and Shift+Tab: the next or previous in reading order. */
  step(by: number): void;
  choose(): void;
  /** Press the back button of whatever is on top; false when there is none. */
  back(): boolean;
  /** LB and RB: the next or previous tab of a tab bar. */
  tab(by: number): void;
  /** A key or a pad button was used on a menu: the ring shows. Returns whether it was showing already. */
  wake(): boolean;
  /** Called every frame: keeps the ring on its target and finds a new one when a screen changes. */
  frame(): void;
  /** Whether a text box has the keyboard (so letters type rather than steer). */
  typing(): boolean;
}

interface Clip {
  l: number;
  t: number;
  r: number;
  b: number;
}

const SCROLLS = /(auto|scroll)/;

/**
 * Drives the ring. `active` says whether a menu is up (otherwise the pad and
 * keys are playing, and the ring hides).
 */
export function createMenuNav(active: () => boolean, sounds: { move(): void }): MenuNav {
  const ring = document.createElement("div");
  ring.className = "fc-ring";
  ring.setAttribute("aria-hidden", "true");
  document.body.appendChild(ring);
  let on = false;
  let at: HTMLElement | null = null;
  let lostSig = "";
  let lostRect: Rect | null = null;
  const history: HTMLElement[] = [];
  let tick = 0;
  /** Frames left to check the target every frame, after a choice that may open or close a card. */
  let soon = 0;
  let shownRadius = "";

  // A touch or a click puts the ring away until a key or the pad is used again.
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.isTrusted) on = false;
    },
    { capture: true, passive: true },
  );

  const rectOf = (n: Element): Rect => {
    const r = n.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const sig = (n: HTMLElement) => `${n.className}|${(n.textContent ?? "").trim().slice(0, 40)}`;

  /** Whether a finger could tap `n` now, or reach it by scrolling the box it sits in. */
  function reachable(n: HTMLElement): boolean {
    if (!n.isConnected) return false;
    const r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const vis = n as HTMLElement & { checkVisibility?: (o: object) => boolean };
    if (typeof vis.checkVisibility === "function" && !vis.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return false;
    let clip: Clip = { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight };
    let scroller: HTMLElement | null = null;
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const pr = p.getBoundingClientRect();
      clip = { l: Math.max(clip.l, pr.left), t: Math.max(clip.t, pr.top), r: Math.min(clip.r, pr.right), b: Math.min(clip.b, pr.bottom) };
      if (!scroller && (SCROLLS.test(s.overflowY) || SCROLLS.test(s.overflowX))) scroller = p;
    }
    const l = Math.max(clip.l, r.left);
    const t = Math.max(clip.t, r.top);
    const rr = Math.min(clip.r, r.right);
    const b = Math.min(clip.b, r.bottom);
    if (rr - l >= 2 && b - t >= 2) {
      const hit = document.elementFromPoint((l + rr) / 2, (t + b) / 2);
      return !!hit && (hit === n || n.contains(hit));
    }
    // Scrolled out of sight: reachable when the box it scrolls in is on top.
    if (!scroller) return false;
    const sr = scroller.getBoundingClientRect();
    const sx = (Math.max(0, sr.left) + Math.min(window.innerWidth, sr.right)) / 2;
    const sy = (Math.max(0, sr.top) + Math.min(window.innerHeight, sr.bottom)) / 2;
    const hit = document.elementFromPoint(sx, sy);
    return !!hit && scroller.contains(hit);
  }

  function candidates(): HTMLElement[] {
    const out: HTMLElement[] = [];
    document.querySelectorAll<HTMLElement>("[data-nav]").forEach((n) => {
      if (reachable(n)) out.push(n);
    });
    return out;
  }

  function show(n: HTMLElement): void {
    // Screens can follow the ring (the rider pick shows the rider it's on).
    if (at !== n) n.dispatchEvent(new CustomEvent("fc-focus"));
    at = n;
    lostSig = sig(n);
    n.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    place();
  }

  /** Where the ring goes when its target has gone: back where it was, or the screen's first choice. */
  function recover(list: HTMLElement[]): HTMLElement | null {
    if (!list.length) return null;
    for (let i = history.length - 1; i >= 0; i--) if (list.includes(history[i])) return history[i];
    if (lostSig) {
      const same = list.filter((n) => sig(n) === lostSig);
      if (same.length) {
        if (!lostRect) return same[0];
        const lr = lostRect;
        const d = (n: HTMLElement) => {
          const r = rectOf(n);
          return Math.hypot(r.x - lr.x, r.y - lr.y);
        };
        return same.reduce((a, b) => (d(b) < d(a) ? b : a));
      }
    }
    // A screen's first choice: the one it marks, else what's picked now (a tab, a card), else the top left.
    const pool = list.filter((n) => n.dataset.back === undefined);
    const from = pool.length ? pool : list;
    const pick = list.find((n) => n.dataset.primary !== undefined) ?? from.find((n) => n.classList.contains("on"));
    if (pick) return pick;
    return from[firstInReadingOrder(from.map(rectOf))] ?? null;
  }

  function place(): void {
    if (!at || !on || !active()) {
      ring.style.display = "none";
      return;
    }
    const r = at.getBoundingClientRect();
    ring.style.display = "block";
    ring.style.left = `${r.left - 5}px`;
    ring.style.top = `${r.top - 5}px`;
    ring.style.width = `${r.width + 10}px`;
    ring.style.height = `${r.height + 10}px`;
    const radius = getComputedStyle(at).borderTopLeftRadius;
    if (radius !== shownRadius) {
      shownRadius = radius;
      const px = parseFloat(radius);
      ring.style.borderRadius = radius.endsWith("%") ? radius : `${(Number.isFinite(px) ? px : 0) + 5}px`;
    }
    ring.classList.toggle("still", settings.reduceMotion);
  }

  /** The ring's target, found again if it has gone; null when nothing is tappable. */
  function current(list = candidates()): HTMLElement | null {
    if (at && list.includes(at)) return at;
    if (at) lostRect = rectOf(at);
    const next = recover(list);
    if (next) show(next);
    else at = null;
    return next;
  }

  /** A key or the pad was used: the first press only shows where the ring is. */
  function wake(): boolean {
    if (on) return true;
    on = true;
    const list = candidates();
    if (at && !list.includes(at)) at = null;
    current(list);
    return false;
  }

  function activate(n: HTMLElement): void {
    soon = 30;
    history.push(n);
    if (history.length > 24) history.shift();
    if (n instanceof HTMLInputElement) {
      if (n.type === "range") return;
      n.focus();
      return;
    }
    if (n.dataset.press === "down") {
      const r = n.getBoundingClientRect();
      const init = { bubbles: true, cancelable: true, pointerId: 77, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerType: "mouse" };
      n.dispatchEvent(new PointerEvent("pointerdown", init));
      n.dispatchEvent(new PointerEvent("pointerup", init));
      return;
    }
    n.click();
  }

  const nudge = (n: HTMLInputElement, by: number) => {
    const step = Number(n.step) || 0.05;
    const min = Number(n.min) || 0;
    const max = n.max === "" ? 1 : Number(n.max);
    const v = Math.min(max, Math.max(min, Math.round((Number(n.value) + by * step) / step) * step));
    if (String(v) === n.value) return;
    n.value = String(v);
    n.dispatchEvent(new Event("input", { bubbles: true }));
    n.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return {
    get on() {
      return on;
    },
    move(dir) {
      if (!wake()) return;
      const list = candidates();
      const from = current(list);
      if (!from) return;
      if (from instanceof HTMLInputElement && from.type === "range" && (dir === "left" || dir === "right")) {
        nudge(from, dir === "right" ? 1 : -1);
        return;
      }
      const others = list.filter((n) => n !== from);
      const i = pickNext(rectOf(from), dir, others.map(rectOf));
      if (i < 0) return;
      show(others[i]);
      sounds.move();
    },
    step(by) {
      if (!wake()) return;
      const list = candidates();
      const from = current(list);
      if (!from) return;
      const order = readingOrder(list.map(rectOf));
      const k = order.indexOf(list.indexOf(from));
      show(list[order[(k + by + order.length) % order.length]]);
      sounds.move();
    },
    wake,
    choose() {
      if (!wake()) return;
      const n = current();
      if (n) activate(n);
    },
    back() {
      const list = candidates().filter((n) => n.dataset.back !== undefined);
      const n = list[list.length - 1];
      if (!n) return false;
      activate(n);
      return true;
    },
    tab(by) {
      const tabs = candidates().filter((n) => n.getAttribute("role") === "tab");
      if (tabs.length < 2) return;
      const k = Math.max(0, tabs.findIndex((n) => n.classList.contains("on") || n.getAttribute("aria-selected") === "true"));
      const next = tabs[(k + by + tabs.length) % tabs.length];
      activate(next);
      on = true;
      show(next);
    },
    frame() {
      if (!on || !active()) {
        ring.style.display = "none";
        return;
      }
      // Gone from the page: find a new target now. Covered or hidden: check a few times a second.
      if (!at || !at.isConnected || ((soon > 0 || ++tick % 8 === 0) && !reachable(at))) current();
      if (soon > 0) soon--;
      place();
    },
    typing() {
      const a = document.activeElement as HTMLElement | null;
      if (!a) return false;
      if (a instanceof HTMLInputElement) return a.type !== "range" && a.type !== "checkbox" && a.type !== "button";
      return a instanceof HTMLTextAreaElement || a.isContentEditable;
    },
  };
}
