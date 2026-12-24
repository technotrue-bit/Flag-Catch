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

const GRAIN = Float32Array.from({ length: 4096 }, (_, i) => {
  const n = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return n - Math.floor(n);
});
/** Soft lumps over the ground, 0 to 1, about one per unit. */
const lumps = (x: number, y: number): number => {
  const at = (i: number, j: number) => GRAIN[(j & 63) * 64 + (i & 63)];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - i, y - j];
  const [u, v] = [a * a * (3 - 2 * a), b * b * (3 - 2 * b)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
};
/** 0 below `a`, 1 above `b`, smooth between. */
const ramp = (a: number, b: number, v: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));

export interface Diorama {
  canvas: HTMLCanvasElement;
  /** Where a spot of the world stands in the picture, in canvas pixels. */
  at(x: number, z: number): [number, number];
}

/**
 * Your homeland on the left, the rivals' on the right, seen from the side and above. It hands back control every
 * little while, so a menu can paint it over many frames without a stutter; the terrain must be on this world each
 * time it goes on. A wide one (the loading screen's) is painted finer, with tufts, flowers and ripples.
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

  const fine = w > 700;
  // The ground is read on this grid: along the island (z), and from far to near (x).
  const COLS = fine ? 360 : 240;
  const ROWS = fine ? 160 : 106;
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
    if (fine || r % 3 === 2) yield;
  }
  const cellAt = (u: number, t: number): number => {
    const c = Math.round(Math.max(0, Math.min(1, u)) * (COLS - 1));
    const i = Math.round(t * (ROWS - 1)) * COLS + c;
    if (!fine) return on[i];
    // Bridges have straight edges the grid would break up: ask the ground itself near one.
    const near = on[i] === 1 || on[i - 1] === 1 || on[i + 1] === 1 || on[i - COLS] === 1 || on[i + COLS] === 1;
    if (!near) return on[i];
    if (onBridge((t - 0.5) * 2 * WORLD_HALF_X, (0.5 - u) * 2 * WORLD_HALF_Z)) return 1;
    return on[i] === 1 ? (height(u, t) > 0.2 ? 2 : 0) : on[i];
  };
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

  // Fine pictures are painted twice as wide, then squeezed, which smooths the edges.
  const W = fine ? w * 2 : w;
  const img = ctx.createImageData(W, h);
  const put = (px: number, py: number, c: Rgb, k = 1) => {
    const i = (py * W + px) * 4;
    img.data[i] = c[0] * k;
    img.data[i + 1] = c[1] * k;
    img.data[i + 2] = c[2] * k;
    img.data[i + 3] = 255;
  };
  /** The top pixel of what's painted so far is only partly covered: what's behind shows through the rest. */
  const edge = { py: -1, c: deep, cover: 0 };
  const settle = (px: number, behind: Rgb) => {
    if (edge.py >= 0) put(px, edge.py, mix(behind, edge.c, edge.cover));
    edge.py = -1;
  };
  const STEPS = Math.round(h * 0.9);
  for (let px = 0; px < W; px++) {
    // From near to far, each step paints only what stands above everything before it.
    let free = h;
    let nearer = 1;
    for (let s = STEPS; s >= 0 && free > 0; s--) {
      const t = s / STEPS;
      const u = (px / W - 0.5) / spread(t) + 0.5;
      // Land with no sea round it runs on to the picture's edge.
      const inside = def.ground === "land" || (u > 0 && u < 1);
      const ground = inside ? height(u, t) : -6;
      const cell = inside ? cellAt(u, t) : 0;
      const bridge = cell === 1;
      if (fine && !bridge && ground > 0 && nearer < 0) {
        // The shore lies between this step and the last: stand the cliff on it exactly, so its foot runs smooth.
        const foot = down(t + (ground / (ground - nearer)) / STEPS);
        const at = Math.floor(foot);
        if (at < free) {
          const c: Rgb = lava ? [255, 214, 92] : foam;
          settle(px, c);
          for (let py = at; py < free; py++) put(px, py, c);
          [edge.py, edge.c, edge.cover] = [at, c, 1 - (foot - at)];
          free = at;
        }
      }
      nearer = bridge ? 1 : ground;
      const exact = Math.max(0, down(t) - lift(ground, bridge));
      const y = Math.floor(exact);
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
        const sea = mix(shallow, deep, Math.min(1, Math.max(0, -ground - 0.55) / 4.5));
        top = mix(sea, lava ? [255, 214, 92] : foam, fine ? ramp(-0.42, -0.26, ground) : ramp(-0.7, -0.45, ground));
        side = top;
      } else {
        top = ground > 9 ? mix(high, rock, Math.min(1, (ground - 9) / 5)) : mix(low, high, Math.min(1, Math.max(0, ground - 0.9) / 7));
        // Patches of deeper and brighter ground, and a fine grain.
        const patch = lumps(u * 26, t * 12) * 0.65 + lumps(u * 90, t * 40) * 0.35;
        top = mix(top, patch > 0.5 ? high : low, Math.abs(patch - 0.5) * 0.9);
        const dab = 0.93 + patch * 0.14;
        top = mix(sand, [top[0] * dab, top[1] * dab, top[2] * dab], ramp(0.75, 1.05, ground + (patch - 0.5) * 0.5));
        if (cell > 2.15) top = mix(top, [196, 158, 112], Math.min(0.7, (cell - 2) * 0.7));
        // Light from the far left, so hills and dunes have a bright side.
        const slope = height(u - 0.008, t - 0.012) - ground;
        const k = 1.04 + Math.max(-0.26, Math.min(0.2, -slope * 0.16));
        top = [Math.min(255, top[0] * k), Math.min(255, top[1] * k), Math.min(255, top[2] * k)];
        side = mix(mix(rock, sand, 0.45), [43, 35, 64], 0.2);
      }
      // What this step adds of flat ground is its top; anything taller under that is a cliff facing you.
      const flat = Math.max(1.5, (h * 0.78) / STEPS + 1.2);
      for (let py = from - 1; py >= y; py--) {
        const cliff = ground > 0 && py - y > flat && !(s === STEPS && def.ground === "land");
        // Cliffs darken on the way down, with a lighter band of rock.
        const deepIn = (py - y) / (from - y + 1);
        const c = cliff ? side : top;
        const k = cliff ? (deepIn < 0.35 ? 1.08 : 0.94) - deepIn * 0.26 : 1;
        if (py === from - 1) settle(px, [c[0] * k, c[1] * k, c[2] * k]);
        put(px, py, c, k);
      }
      [edge.py, edge.c, edge.cover] = [y, top, 1 - (exact - y)];
      free = y;
    }
    if (px % (fine ? 6 : 16) === 5) yield;
    const beyond = def.ground === "land" ? mix(low, [255, 236, 200], 0.35) : deep;
    settle(px, beyond);
    for (let py = 0; py < free; py++) put(px, py, beyond);
  }
  if (fine) {
    const wide = document.createElement("canvas");
    wide.width = W;
    wide.height = h;
    wide.getContext("2d")!.putImageData(img, 0, 0);
    yield;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(wide, 0, 0, w, h);
  } else ctx.putImageData(img, 0, 0);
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
  if (fine) yield* dress();
  for (const [n, [u, t, k]] of trees.entries()) {
    if (n % 12 === 11) yield;
    const [x, y] = spot(u, t);
    drawTree(ctx, def, x, y, (6.2 + k * 4.4) * unit * spread(t), k);
  }
  return { canvas, at };

  /** Ripples on the water, and tufts, flowers and pebbles on the ground. */
  function* dress(): Generator<void, void> {
    ctx.lineCap = "round";
    const petals = def.petals.length ? def.petals : ["#fffaf0"];
    for (let n = 0; n < 1500; n++) {
      const [u, t, k] = [next(), next(), next()];
      const ground = height(u, t);
      const cell = cellAt(u, t);
      const [x, y] = spot(u, t);
      const size = unit * (0.7 + k * 0.6);
      if (cell === 1) continue;
      if (ground < -2.2 && n % 9 === 0 && !lava) {
        ctx.strokeStyle = "rgba(255,255,255,.34)";
        ctx.lineWidth = 0.9 * unit;
        ctx.beginPath();
        ctx.moveTo(x - 4 * size, y);
        ctx.quadraticCurveTo(x - 2 * size, y - 1.7 * size, x, y);
        ctx.quadraticCurveTo(x + 2 * size, y + 1.3 * size, x + 4 * size, y);
        ctx.stroke();
      } else if (ground > 1.2 && cell < 2.12) {
        const flower = def.flowers > 0 && n % 5 === 0;
        ctx.strokeStyle = n % 2 ? P.grassHigh : "rgba(43,60,40,.26)";
        ctx.lineWidth = 0.6 * unit;
        ctx.beginPath();
        for (const lean of [-1, 0, 1]) {
          ctx.moveTo(x + lean * 0.5 * size, y);
          ctx.lineTo(x + lean * 1.3 * size, y - (lean ? 1.7 : 2.3) * size);
        }
        ctx.stroke();
        if (flower) {
          ctx.fillStyle = petals[n % petals.length];
          ctx.beginPath();
          ctx.arc(x, y - 2.5 * size, 1.05 * size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ground > 0.25 && ground < 0.8 && n % 4 === 0) {
        ctx.fillStyle = "rgba(120,84,56,.3)";
        ctx.beginPath();
        ctx.ellipse(x, y, 1.1 * size, 0.7 * size, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (n % 60 === 59) yield;
    }
  }
}

/** One tree in the world's own style, standing on (x, y), about `r` round. */
function drawTree(ctx: CanvasRenderingContext2D, def: WorldDef, x: number, y: number, r: number, k = 0.5): void {
  const P = def.palette;
  const blob = (bx: number, by: number, rx: number, ry: number, color: string) => {
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // Its shade falls to the near right, soft at the rim.
  blob(x + r * 0.5, y + r * 0.12, r * 1.15, r * 0.42, "rgba(43,35,64,.13)");
  blob(x + r * 0.4, y + r * 0.08, r * 0.85, r * 0.3, "rgba(43,35,64,.2)");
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
      // The side away from the light.
      ctx.beginPath();
      ctx.moveTo(x + r * wide * 0.15, y - r * up);
      ctx.lineTo(x + r * wide, y - r * up);
      ctx.lineTo(x, y - r * (up + 1.15));
      ctx.closePath();
      ctx.fillStyle = "rgba(30,30,70,.2)";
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
    // A crown of a few round clumps, dark underneath and bright on the side the light comes from. No two the same.
    const lean = (k - 0.5) * 0.5 * r;
    const top = y - r * (1.2 + k * 0.25);
    blob(x, top + r * 0.12, r * 0.86, r * 0.7, P.leaf);
    blob(x, top + r * 0.16, r * 0.86, r * 0.68, "rgba(30,30,70,.24)");
    blob(x - r * 0.36, top, r * 0.52, r * 0.5, P.leaf);
    blob(x + r * 0.38 + lean, top - r * 0.02, r * 0.5, r * 0.46, P.leaf);
    blob(x + lean, top - r * 0.34, r * 0.6, r * 0.5, P.leaf);
    blob(x - r * 0.4, top - r * 0.12, r * 0.34, r * 0.3, P.leafLight);
    blob(x - r * 0.08 + lean, top - r * 0.46, r * 0.42, r * 0.32, P.leafLight);
    blob(x - r * 0.18 + lean, top - r * 0.56, r * 0.2, r * 0.13, "rgba(255,255,255,.28)");
  }
}
