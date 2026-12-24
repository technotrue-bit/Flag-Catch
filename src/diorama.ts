/**
 * A little model of an island for the map cards: its real ground, tilted toward you, with chunky cliffs, trees and
 * bridges, painted on a 2D canvas. It reads whichever world the terrain is set to (see drawMapPreview in hud.ts),
 * and costs a fraction of building the whole world in 3D.
 */
import { WORLD_HALF_X, WORLD_HALF_Z, groundHeight, onBridge, roadStrength } from "./terrain";
import type { WorldDef } from "./worlds";

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** The ground is read on this grid: along the island (z), and from far to near (x). */
const COLS = 240;
const ROWS = 106;

export interface Diorama {
  canvas: HTMLCanvasElement;
  /** Where a spot of the world stands in the picture, in canvas pixels. */
  at(x: number, z: number): [number, number];
}

/**
 * Your homeland on the left, the rivals' on the right, seen from the side and above. It hands back control every
 * little while, so a menu can paint it over many frames without a stutter; the terrain must be on this world each
 * time it goes on.
 */
export function* paintDiorama(def: WorldDef, w: number, h: number): Generator<void, Diorama> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const P = def.palette;
  const [low, high, sand, shallow, deep, rock, foam] = [P.grassLow, P.grassHigh, P.sand, P.waterShallow, P.waterDeep, P.rock, P.foam].map(rgb);
  const plank: Rgb = [214, 158, 98];
  const lava = def.liquid === "lava";

  // The ground, once: height, and what's on it (1 a bridge, over 1 a road's strength).
  const g = new Float32Array(COLS * ROWS);
  const on = new Float32Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) {
    const x = (r / (ROWS - 1) - 0.5) * 2 * WORLD_HALF_X;
    for (let c = 0; c < COLS; c++) {
      const z = (0.5 - c / (COLS - 1)) * 2 * WORLD_HALF_Z;
      const i = r * COLS + c;
      g[i] = groundHeight(x, z);
      on[i] = onBridge(x, z) ? 1 : g[i] > 0.2 ? 2 + roadStrength(x, z) : 0;
    }
    if (r % 3 === 2) yield;
  }
  const height = (u: number, t: number): number => {
    const fc = Math.max(0, Math.min(COLS - 1.001, u * (COLS - 1)));
    const fr = Math.max(0, Math.min(ROWS - 1.001, t * (ROWS - 1)));
    const [c, r] = [Math.floor(fc), Math.floor(fr)];
    const [kc, kr] = [fc - c, fr - r];
    const i = r * COLS + c;
    return (g[i] * (1 - kc) + g[i + 1] * kc) * (1 - kr) + (g[i + COLS] * (1 - kc) + g[i + COLS + 1] * kc) * kr;
  };

  // The tilt: far is higher up and a little narrower, near is lower and wider.
  const unit = w / 340;
  const spread = (t: number) => 1.02 + 0.16 * t;
  const down = (t: number) => h * (0.1 + 0.78 * (t * 0.88 + t * t * 0.12));
  const lift = (ground: number, bridge: boolean) => (bridge ? 7 : ground > 0 ? 7.5 + Math.min(16, ground) * 1.5 : 0) * unit;

  const img = ctx.createImageData(w, h);
  const put = (px: number, py: number, c: Rgb, k = 1) => {
    const i = (py * w + px) * 4;
    img.data[i] = c[0] * k;
    img.data[i + 1] = c[1] * k;
    img.data[i + 2] = c[2] * k;
    img.data[i + 3] = 255;
  };
  const STEPS = Math.round(h * 0.9);
  for (let px = 0; px < w; px++) {
    // From near to far, each step paints only what stands above everything before it.
    let free = h;
    for (let s = STEPS; s >= 0 && free > 0; s--) {
      const t = s / STEPS;
      const u = (px / w - 0.5) / spread(t) + 0.5;
      // Land with no sea round it runs on to the picture's edge.
      const inside = def.ground === "land" || (u > 0 && u < 1);
      const ground = inside ? height(u, t) : -6;
      const cell = inside ? on[Math.round(t * (ROWS - 1)) * COLS + Math.round(Math.max(0, Math.min(1, u)) * (COLS - 1))] : 0;
      const bridge = cell === 1;
      const y = Math.max(0, Math.round(down(t) - lift(ground, bridge)));
      const from = s === STEPS ? h : free;
      if (y >= from) continue;
      let top: Rgb;
      let side: Rgb;
      if (bridge) {
        // Planks across the deck.
        top = Math.floor(u * 150) % 2 ? plank : mix(plank, [120, 78, 44], 0.18);
        side = [140, 92, 54];
      } else if (ground <= 0) {
        // A bright line of foam round the shore, then the sea going deep.
        top = ground > -0.55 ? foam : mix(shallow, deep, Math.min(1, (-ground - 0.55) / 4.5));
        if (lava && ground > -0.55) top = [255, 214, 92];
        side = top;
      } else {
        top = ground < 0.9 ? sand : ground > 9 ? mix(high, rock, Math.min(1, (ground - 9) / 5)) : mix(low, high, Math.min(1, (ground - 0.9) / 7));
        if (cell > 2.15) top = mix(top, [196, 158, 112], Math.min(0.7, (cell - 2) * 0.7));
        // Light from the far left, so hills and dunes have a bright side.
        const slope = height(u - 0.008, t - 0.012) - ground;
        const k = 1.04 + Math.max(-0.26, Math.min(0.2, -slope * 0.16));
        top = [Math.min(255, top[0] * k), Math.min(255, top[1] * k), Math.min(255, top[2] * k)];
        side = mix(mix(rock, sand, 0.45), [43, 35, 64], 0.2);
      }
      // What this step adds of flat ground is its top; anything taller under that is a cliff facing you.
      const flat = Math.max(1.5, (h * 0.78) / STEPS + 1.2);
      for (let py = y; py < from; py++) {
        const cliff = ground > 0 && py - y > flat && !(s === STEPS && def.ground === "land");
        put(px, py, cliff ? side : top, cliff ? 1 - Math.min(0.3, ((py - y) / (from - y + 1)) * 0.3) : 1);
      }
      free = y;
    }
    if (px % 16 === 15) yield;
    for (let py = 0; py < free; py++) put(px, py, def.ground === "land" ? mix(low, [255, 236, 200], 0.35) : deep);
  }
  ctx.putImageData(img, 0, 0);
  yield;

  const spot = (u: number, t: number): [number, number] => [(0.5 + (u - 0.5) * spread(t)) * w, down(t) - lift(height(u, t), false)];
  const at = (x: number, z: number) => spot(0.5 - z / (2 * WORLD_HALF_Z), 0.5 + x / (2 * WORLD_HALF_X));

  // Trees on the high ground, far ones first. The same ones every time.
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const trees: Array<[number, number, number]> = [];
  for (let n = 0; n < 400 && trees.length < 38 * def.trees; n++) {
    const [u, t, k] = [next(), next(), next()];
    const ground = height(u, t);
    const cell = on[Math.round(t * (ROWS - 1)) * COLS + Math.round(u * (COLS - 1))];
    // Not on the shore, a road or a bridge, nor round the bases.
    if (ground < 1.3 || cell < 2 || cell > 2.12 || (Math.abs(t - 0.5) < 0.13 && (u < 0.2 || u > 0.8))) continue;
    if (trees.some(([a, b]) => Math.hypot((a - u) * 2.2, b - t) < 0.07)) continue;
    trees.push([u, t, k]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  for (const [u, t, k] of trees) {
    const [x, y] = spot(u, t);
    drawTree(ctx, def, x, y, (7 + k * 2.6) * unit * spread(t));
  }
  return { canvas, at };
}

/** One tree in the world's own style, standing on (x, y), about `r` round. */
function drawTree(ctx: CanvasRenderingContext2D, def: WorldDef, x: number, y: number, r: number): void {
  const P = def.palette;
  const blob = (bx: number, by: number, rx: number, ry: number, color: string) => {
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  blob(x + r * 0.35, y, r * 0.95, r * 0.38, "rgba(43,35,64,.28)");
  ctx.fillStyle = P.trunk;
  ctx.fillRect(x - r * 0.14, y - r * 0.9, r * 0.28, r * 0.95);
  if (def.tree === "pine") {
    for (const [up, wide, color] of [[0.55, 0.85, P.leaf], [1.15, 0.62, P.leafLight]] as const) {
      ctx.beginPath();
      ctx.moveTo(x - r * wide, y - r * up);
      ctx.lineTo(x + r * wide, y - r * up);
      ctx.lineTo(x, y - r * (up + 1.15));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  } else if (def.tree === "palm") {
    ctx.strokeStyle = P.leaf;
    ctx.lineWidth = r * 0.3;
    ctx.lineCap = "round";
    for (const [dx, dy] of [[-1, 0.25], [-0.75, -0.4], [0, -0.7], [0.75, -0.4], [1, 0.25]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - r * 1.25);
      ctx.quadraticCurveTo(x + dx * r * 0.6, y - r * 1.55 + dy * r * 0.4, x + dx * r, y - r * 1.2 + dy * r);
      ctx.stroke();
    }
    blob(x, y - r * 1.25, r * 0.28, r * 0.28, P.leafLight);
  } else if (def.tree === "cactus" || def.tree === "dead") {
    // A cactus with two arms, or a bare burnt tree with two branches.
    const bare = def.tree === "dead";
    ctx.strokeStyle = bare ? P.trunk : P.leaf;
    ctx.lineWidth = r * (bare ? 0.22 : 0.42);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.1);
    ctx.lineTo(x, y - r * 1.9);
    ctx.moveTo(x, y - r * 0.8);
    ctx.lineTo(x + r * 0.62, y - r * (bare ? 1.25 : 0.8));
    ctx.lineTo(x + r * 0.62, y - r * 1.45);
    ctx.moveTo(x, y - r * 1.05);
    ctx.lineTo(x - r * 0.6, y - r * (bare ? 1.45 : 1.05));
    ctx.lineTo(x - r * 0.6, y - r * 1.65);
    ctx.stroke();
  } else {
    blob(x, y - r * 1.25, r * 0.82, r * 0.78, P.leaf);
    blob(x - r * 0.2, y - r * 1.48, r * 0.5, r * 0.42, P.leafLight);
  }
}
