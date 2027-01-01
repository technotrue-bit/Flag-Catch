/**
 * DS mode's liquid glass. The map fills the whole bottom screen and the thumb
 * controls float over it; so they never hide it, each button, the steering
 * stick and every touch shows the map through a little lens: magnified in the
 * middle, squeezed at the rim like real glass, wobbling like a drop of water
 * when pressed, with a ripple running out from each new touch.
 *
 * It all draws on one canvas laid over the map, copying from the map canvas
 * (no DOM filters, which cost a lot on iPhone and can't bend the picture in
 * Safari anyway). A frame costs a few small `drawImage` calls, and nothing at
 * all while the map hasn't changed and nothing is moving.
 */
import type { Rect } from "./ds";
import { settings } from "./settings";

const TAU = Math.PI * 2;

/** A wobbly value that chases a target, overshooting a little (a spring). */
export interface Spring {
  x: number;
  v: number;
}

/** Spring stiffness and damping: about one soft bounce, settled in a third of a second. */
const STIFF = 260;
const DAMP = 15;

/** Step a spring toward `target`. With reduced motion it just snaps. Returns whether it is still moving. */
export function stepSpring(s: Spring, target: number, dt: number, still = false): boolean {
  if (still) {
    s.x = target;
    s.v = 0;
    return false;
  }
  const h = Math.min(dt, 1 / 30);
  s.v += (STIFF * (target - s.x) - DAMP * s.v) * h;
  s.x += s.v * h;
  if (Math.abs(target - s.x) < 0.002 && Math.abs(s.v) < 0.02) {
    s.x = target;
    s.v = 0;
    return false;
  }
  return true;
}

/**
 * The source square for a lens of radius `r` at (cx, cy) magnifying by `mag`, cut to the source's bounds, and the
 * matching part of the destination square (centered on 0, 0). Null when the lens is wholly off the source.
 * Safari draws nothing at all for a source rectangle that pokes outside the image, so this keeps every copy inside.
 */
export function lensBlit(
  cx: number,
  cy: number,
  r: number,
  mag: number,
  srcW: number,
  srcH: number,
): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } | null {
  const sr = r / mag;
  let sx = cx - sr;
  let sy = cy - sr;
  let sx2 = cx + sr;
  let sy2 = cy + sr;
  const k = r / sr;
  let dx = -r;
  let dy = -r;
  if (sx < 0) {
    dx -= sx * k;
    sx = 0;
  }
  if (sy < 0) {
    dy -= sy * k;
    sy = 0;
  }
  sx2 = Math.min(srcW, sx2);
  sy2 = Math.min(srcH, sy2);
  const sw = sx2 - sx;
  const sh = sy2 - sy;
  if (sw < 1 || sh < 1) return null;
  return { sx, sy, sw, sh, dx, dy, dw: sw * k, dh: sh * k };
}

interface ButtonLens {
  el: HTMLElement;
  cx: number;
  cy: number;
  r: number;
  press: Spring;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
}

/** How long a touch's ripple runs, in seconds, and how far it spreads. */
const RIPPLE_TIME = 0.6;
const RIPPLE_REACH = 120;
/** How often the buttons' places are read again (they only move when the layout or the ride changes). */
const REMEASURE = 0.25;

export interface StickState {
  active: boolean;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

export class GlassLens {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private rect: Rect | null = null;
  private dpr = 1;
  private buttons: ButtonLens[] = [];
  private press = new Map<HTMLElement, Spring>();
  private measureIn = 0;
  private ripples: Ripple[] = [];
  /** The stick's lens grows in when a thumb lands and melts away when it lifts. */
  private grow: Spring = { x: 0, v: 0 };
  private base = { x: 0, y: 0 };
  private knob = { x: 0, y: 0 };
  /** The knob's smoothed speed, which stretches its lens like a drop dragged across glass. */
  private vel = { x: 0, y: 0 };
  /** Whether the canvas has something on it to clear. */
  private drawn = false;

  constructor(private readonly map: HTMLCanvasElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "fc-lens";
    map.after(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    // Watching only: never stops or captures a touch, so steering and the buttons work exactly as before.
    window.addEventListener(
      "pointerdown",
      (e) => {
        const r = this.rect;
        if (!r || settings.reduceMotion) return;
        if (e.clientX < r.x || e.clientX > r.x + r.w || e.clientY < r.y || e.clientY > r.y + r.h) return;
        if (this.ripples.length >= 6) this.ripples.shift();
        this.ripples.push({ x: e.clientX - r.x, y: e.clientY - r.y, age: 0 });
      },
      { capture: true, passive: true },
    );
  }

  /** Lay the lens over the map's box (DS mode's bottom screen), or put it away with null. */
  place(rect: Rect | null, dpr: number): void {
    this.rect = rect;
    this.dpr = dpr;
    this.buttons = [];
    this.measureIn = 0;
    this.ripples.length = 0;
    if (!rect) {
      this.canvas.style.display = "none";
      return;
    }
    this.canvas.width = Math.round(rect.w * dpr);
    this.canvas.height = Math.round(rect.h * dpr);
    Object.assign(this.canvas.style, { display: "", left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    this.drawn = false;
  }

  private measure(pad: HTMLElement): void {
    const r = this.rect!;
    const list: ButtonLens[] = [];
    for (const el of pad.querySelectorAll<HTMLElement>(pad.classList.contains("off") ? ".none" : pad.classList.contains("riding") ? ".fc-jump" : ".fc-btn:not(.aside)")) {
      const b = el.getBoundingClientRect();
      if (b.width < 4 || b.height < 4) continue;
      const cx = b.left + b.width / 2 - r.x;
      const cy = b.top + b.height / 2 - r.y;
      if (cx < 0 || cy < 0 || cx > r.w || cy > r.h) continue;
      let press = this.press.get(el);
      if (!press) this.press.set(el, (press = { x: 0, v: 0 }));
      // A hair bigger than the button, so the glass rim shows round its edge.
      list.push({ el, cx, cy, r: Math.min(b.width, b.height) / 2 + 3, press });
    }
    this.buttons = list;
  }

  /**
   * Draw a frame. `fresh` says the map was redrawn since last time; with it false and nothing moving, the lens canvas
   * is left as it is.
   */
  frame(dt: number, stick: StickState, pad: HTMLElement, fresh: boolean): void {
    const r = this.rect;
    if (!r) return;
    const still = settings.reduceMotion;
    if ((this.measureIn -= dt) <= 0) {
      this.measure(pad);
      this.measureIn = REMEASURE;
    }
    let moving = false;
    for (const b of this.buttons) moving = stepSpring(b.press, b.el.classList.contains("down") ? 1 : 0, dt, still) || moving;
    if (stick.active) {
      const kx = stick.x - r.x;
      const ky = stick.y - r.y;
      if (this.grow.x < 0.01) {
        this.knob.x = kx;
        this.knob.y = ky;
        this.vel.x = this.vel.y = 0;
      }
      const h = Math.max(dt, 1 / 240);
      const a = Math.min(1, dt * 14);
      this.vel.x += ((kx - this.knob.x) / h - this.vel.x) * a;
      this.vel.y += ((ky - this.knob.y) / h - this.vel.y) * a;
      this.base.x = stick.ox - r.x;
      this.base.y = stick.oy - r.y;
      this.knob.x = kx;
      this.knob.y = ky;
      moving = true;
    } else {
      this.vel.x *= 0.8;
      this.vel.y *= 0.8;
    }
    moving = stepSpring(this.grow, stick.active ? 1 : 0, dt, still) || moving;
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      if ((this.ripples[i].age += dt) >= RIPPLE_TIME) this.ripples.splice(i, 1);
    }
    if (this.ripples.length) moving = true;
    if (!fresh && !moving && this.drawn) return;
    this.draw();
  }

  private draw(): void {
    const { ctx, canvas, dpr: d } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.drawn = true;
    if (this.map.width < 2 || this.map.height < 2) return;
    for (const rp of this.ripples) this.ripple(rp, d);
    for (const b of this.buttons) {
      const p = b.press.x;
      this.lens(b.cx, b.cy, b.r * (1 + 0.07 * p), 1.12 + 0.14 * p, 0, 0, d);
    }
    const g = this.grow.x;
    if (g > 0.02) {
      this.lens(this.base.x, this.base.y, 60 * g, 1.06, 0, 0, d, 0.7);
      const speed = Math.hypot(this.vel.x, this.vel.y);
      const st = Math.min(0.32, speed / 1800);
      this.lens(this.knob.x, this.knob.y, 30 * (0.55 + 0.45 * g), 1.32, st, Math.atan2(this.vel.y, this.vel.x), d);
    }
  }

  /**
   * One lens at (cx, cy), CSS pixels on the bottom screen: the map magnified by `mag`, a squeezed band round the
   * rim, a soft sheen and a bright edge. `stretch` pulls it into an oval along `ang`, like a dragged drop.
   */
  private lens(cx: number, cy: number, r: number, mag: number, stretch: number, ang: number, d: number, shine = 1): void {
    if (r < 1) return;
    const { ctx, map } = this;
    const R = r * d;
    const mx = cx * d;
    const my = cy * d;
    ctx.save();
    ctx.translate(mx, my);
    if (stretch > 0.01) {
      ctx.rotate(ang);
      ctx.scale(1 + stretch, 1 - stretch * 0.55);
      ctx.rotate(-ang);
    }
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.clip();
    const body = lensBlit(mx, my, R, mag, map.width, map.height);
    if (body) ctx.drawImage(map, body.sx, body.sy, body.sw, body.sh, body.dx, body.dy, body.dw, body.dh);
    // The rim bends the other way: a band that shows a wider ring of map, squeezed, as at the edge of a glass bead.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.arc(0, 0, R * 0.8, 0, TAU, true);
    ctx.clip();
    const rim = lensBlit(mx, my, R, 0.86, map.width, map.height);
    if (rim) ctx.drawImage(map, rim.sx, rim.sy, rim.sw, rim.sh, rim.dx, rim.dy, rim.dw, rim.dh);
    ctx.restore();
    // Light: a sheen from the top left, a bright rim, a faint shade underneath.
    const sheen = ctx.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.05, 0, 0, R);
    sheen.addColorStop(0, `rgba(255,255,255,${0.3 * shine})`);
    sheen.addColorStop(0.45, "rgba(255,255,255,0)");
    sheen.addColorStop(0.82, "rgba(255,255,255,0)");
    sheen.addColorStop(1, `rgba(255,255,255,${0.5 * shine})`);
    ctx.fillStyle = sheen;
    ctx.fillRect(-R, -R, 2 * R, 2 * R);
    ctx.beginPath();
    ctx.arc(0, 0, R - d, Math.PI * 0.15, Math.PI * 0.85);
    ctx.strokeStyle = "rgba(43,35,64,.22)";
    ctx.lineWidth = 1.5 * d;
    ctx.stroke();
    ctx.restore();
  }

  /** A touch's ripple: a ring of bent map running outward and fading, like a drop landing on water. */
  private ripple(rp: Ripple, d: number): void {
    const { ctx, map } = this;
    const t = rp.age / RIPPLE_TIME;
    const ease = 1 - (1 - t) * (1 - t);
    const r0 = (10 + RIPPLE_REACH * ease) * d;
    const band = (14 * (1 - t) + 3) * d;
    const mx = rp.x * d;
    const my = rp.y * d;
    ctx.save();
    ctx.translate(mx, my);
    ctx.beginPath();
    ctx.arc(0, 0, r0 + band, 0, TAU);
    ctx.arc(0, 0, Math.max(0, r0 - band), 0, TAU, true);
    ctx.clip();
    ctx.globalAlpha = 1 - t;
    const R = r0 + band;
    const b = lensBlit(mx, my, R, 1 + 0.09 * (1 - t), map.width, map.height);
    if (b) ctx.drawImage(map, b.sx, b.sy, b.sw, b.sh, b.dx, b.dy, b.dw, b.dh);
    ctx.beginPath();
    ctx.arc(0, 0, r0, 0, TAU);
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.5 * d;
    ctx.stroke();
    ctx.restore();
  }
}
