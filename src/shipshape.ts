/**
 * The shapes the Shark Carrier is made of that the toy box in critters.ts doesn't have: a ship's hull that rises out
 * of the water into a shark's snout, the grin that wraps round its bow with its teeth, a flight deck, and a shark's
 * fins. Plain geometry with clean normals, baked with the rest of the model. The bow is at +z, the water at y = 0.
 */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** One rib of the hull, from the stern forward: how far along, half its width at the deck and at the water, and the height of its deck edge. */
type Rib = readonly [z: number, deck: number, water: number, top: number];

/** The hull's lines: broad and square at the stern, full amidships, and drawn in to a blunt, lifted snout. */
export const RIBS: readonly Rib[] = [
  [-5.0, 1.2, 1.0, 1.55],
  [-4.6, 1.52, 1.28, 1.6],
  [-3.0, 1.7, 1.42, 1.6],
  [0, 1.75, 1.45, 1.6],
  [2.2, 1.7, 1.32, 1.62],
  [3.4, 1.52, 1.05, 1.68],
  [4.3, 1.22, 0.74, 1.76],
  [4.95, 0.86, 0.44, 1.8],
  [5.4, 0.48, 0.2, 1.76],
  [5.62, 0.16, 0.05, 1.66],
];
/** How deep the hull goes under the water. */
const KEEL = -0.7;
/** Where the belly's white meets the back's color, at the water's edge amidships and up under the snout. */
export const beltAt = (z: number): number => 0.62 + 0.24 * THREE.MathUtils.smoothstep(z, 2, 5.4);

/** The hull's half width at `z` along and `y` up, and how high its deck edge is there. */
export function hullAt(z: number, y: number): { half: number; top: number } {
  let i = 0;
  while (i + 2 < RIBS.length && z > RIBS[i + 1][0]) i++;
  const a = RIBS[i];
  const b = RIBS[i + 1];
  const t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  const lerp = (k: 1 | 2 | 3) => a[k] + (b[k] - a[k]) * t;
  const [deck, water, top] = [lerp(1), lerp(2), lerp(3)];
  const u = y / top;
  // Flared above the water, tucked in below it, and rounded over at the deck's edge.
  const half = u >= 0 ? water + (deck - water) * Math.pow(THREE.MathUtils.clamp(u, 0, 1), 0.8) - 0.12 * Math.pow(THREE.MathUtils.clamp(u, 0, 1), 8) * (deck / 1.75) : water * (1 - 0.55 * (y / KEEL) ** 2);
  return { half: Math.max(0, half), top };
}

function build(pos: number[], tri: number[], crease = 0.6): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return crease > 0 ? toCreasedNormals(g, crease) : g;
}

/** A band of the hull's skin between two heights, both sides and closed across the bow and stern. */
function band(lo: (z: number) => number, hi: (z: number) => number, rows: number, cap: "top" | "bottom"): THREE.BufferGeometry {
  // Down one side from the stern to the bow, and back along the other.
  const zs: number[] = [];
  for (let i = 0; i + 1 < RIBS.length; i++) {
    const steps = Math.max(1, Math.round((RIBS[i + 1][0] - RIBS[i][0]) / 0.45));
    for (let k = 0; k < steps; k++) zs.push(RIBS[i][0] + ((RIBS[i + 1][0] - RIBS[i][0]) * k) / steps);
  }
  zs.push(RIBS[RIBS.length - 1][0]);
  const loop: Array<[number, 1 | -1]> = [...zs.map((z) => [z, 1] as [number, 1]), ...zs.slice().reverse().map((z) => [z, -1] as [number, -1])];
  const pos: number[] = [];
  const tri: number[] = [];
  const n = loop.length;
  for (const [z, s] of loop) {
    const a = lo(z);
    const b = hi(z);
    for (let r = 0; r <= rows; r++) {
      const y = a + ((b - a) * r) / rows;
      pos.push(s * hullAt(z, y).half, y, z);
    }
  }
  const w = rows + 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let r = 0; r < rows; r++) tri.push(i * w + r, j * w + r + 1, j * w + r, i * w + r, i * w + r + 1, j * w + r + 1);
  }
  // Closed over at the end that shows (or the one under the water).
  const r = cap === "top" ? rows : 0;
  for (let i = 0; i < zs.length - 1; i++) {
    const [a, b] = [i * w + r, (i + 1) * w + r];
    const [c, d] = [(n - 1 - i) * w + r, (n - 2 - i) * w + r];
    if (cap === "top") tri.push(a, d, b, a, c, d);
    else tri.push(a, b, d, a, d, c);
  }
  return build(pos, tri, 0.9);
}

/** The shark's back: the hull from the belt up to the deck. */
export const backGeo = (): THREE.BufferGeometry => band(beltAt, (z) => hullAt(z, 0).top, 6, "top");
/** Its pale belly: from the belt down under the water. */
export const bellyGeo = (): THREE.BufferGeometry => band(() => KEEL, beltAt, 5, "bottom");
/** A stripe round the hull between two heights over the belt, standing `out` meters off it. */
export function stripeGeo(from: number, to: number, out: number, zBack = -4.95, zFront = 2.4): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri: number[] = [];
  const n = 16;
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const z = zBack + ((zFront - zBack) * i) / n;
      // Tapering to a point toward the bow.
      const k = 1 - THREE.MathUtils.smoothstep(i / n, 0.7, 1) * 0.85;
      for (const y of [beltAt(z) + from, beltAt(z) + from + (to - from) * k]) pos.push(s * (hullAt(z, y).half + out), y, z);
    }
    for (let i = 0; i < n; i++) {
      const a = o + i * 2;
      if (s > 0) tri.push(a, a + 1, a + 3, a, a + 3, a + 2);
      else tri.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
  }
  return build(pos, tri, 0);
}

/** The grin: how high its two lips are, `u` of the way round from one corner (-1) past the snout's tip (0) to the other (1). */
export const lips = (u: number): [lower: number, upper: number] => {
  const a = Math.abs(u);
  const curl = Math.pow(a, 2.2) * 0.42;
  const open = 0.36 * Math.pow(1 - a, 0.5) + 0.02;
  const mid = 0.72 + curl;
  return [mid - open * 0.62, mid + open * 0.62];
};
/** Where the mouth is along the hull, `u` of the way round it. */
export const mouthZ = (u: number): number => 5.6 - 2.15 * Math.pow(Math.abs(u), 1.25);

/** The dark of the open mouth, wrapped round the bow. */
export function mouthGeo(out = 0.035): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri: number[] = [];
  const n = 36;
  const rows = 4;
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    const z = mouthZ(u);
    const [lo, hi] = lips(u);
    for (let r = 0; r <= rows; r++) {
      const y = lo + ((hi - lo) * r) / rows;
      const s = u < 0 ? -1 : 1;
      const flat = 1 - Math.pow(Math.abs(u), 0.7);
      pos.push(s * (hullAt(z, y).half + out * (1 - flat)) * (Math.abs(u) < 1e-6 ? 0 : 1), y, z + out * (0.4 + flat));
    }
  }
  const w = rows + 1;
  for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) tri.push(i * w + r, (i + 1) * w + r, (i + 1) * w + r + 1, i * w + r, (i + 1) * w + r + 1, i * w + r + 1);
  return build(pos, tri, 0);
}

/** Its teeth: big white triangles down from the upper lip and up from the lower one, each a little pyramid. */
export function teethGeo(): THREE.BufferGeometry {
  const pos: number[] = [];
  const at = (u: number, y: number, out: number): [number, number, number] => {
    const z = mouthZ(u);
    const s = u < 0 ? -1 : 1;
    const flat = 1 - Math.pow(Math.abs(u), 0.7);
    return [s * (hullAt(z, y).half + out * (1 - flat * 0.6)), y, z + out * (0.4 + flat)];
  };
  const tooth = (u0: number, u1: number, upper: boolean) => {
    const mid = (u0 + u1) / 2;
    const [lo, hi] = lips(mid);
    const long = (hi - lo) * (upper ? 0.62 : 0.46);
    const root = upper ? hi + 0.02 : lo - 0.02;
    const a = at(u0, upper ? lips(u0)[1] + 0.02 : lips(u0)[0] - 0.02, 0.05);
    const b = at(u1, upper ? lips(u1)[1] + 0.02 : lips(u1)[0] - 0.02, 0.05);
    const tip = at(mid, upper ? root - long : root + long, 0.07);
    const front = at(mid, upper ? root - long * 0.3 : root + long * 0.3, 0.15);
    const face = (p: number[], q: number[], r: number[]) => (upper ? pos.push(...p, ...r, ...q) : pos.push(...p, ...q, ...r));
    face(a, b, front);
    face(b, tip, front);
    face(tip, a, front);
  };
  const N = 13;
  for (let k = 0; k < N; k++) {
    const u0 = -0.9 + (1.8 * k) / N;
    tooth(u0 + 0.006, u0 + 1.8 / N - 0.006, true);
    if (k > 0 && k < N - 1) tooth(u0 + 0.9 / N + 0.012, u0 + 2.7 / N - 0.012, false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The flight deck: a long slab with its corners rounded and a landing deck angled out over the port side. */
export function deckGeo(thick = 0.2, inset = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Drawn from above with x to the left (port) and y forward; the inset draws it in all round.
  const k = inset;
  s.moveTo(-1.62 + k, -4.7 + k);
  s.lineTo(1.5 - k, -4.7 + k);
  s.quadraticCurveTo(1.86 - k, -4.7 + k, 1.88 - k, -4.3 + k);
  s.lineTo(2.3 - k, 0.2);
  s.quadraticCurveTo(2.32 - k, 0.75 - k, 1.92 - k, 1.0 - k);
  s.lineTo(1.66 - k, 1.7);
  s.lineTo(1.2 - k, 4.0 - k);
  s.quadraticCurveTo(1.12 - k, 4.36 - k, 0.75 - k, 4.36 - k);
  s.lineTo(-0.75 + k, 4.36 - k);
  s.quadraticCurveTo(-1.12 + k, 4.36 - k, -1.2 + k, 4.0 - k);
  s.lineTo(-1.72 + k, 1.7);
  s.lineTo(-2.0 + k, 0.9);
  s.lineTo(-2.0 + k, -2.6);
  s.quadraticCurveTo(-2.0 + k, -4.7 + k, -1.62 + k, -4.7 + k);
  const bevel = 0.035;
  const g = new THREE.ExtrudeGeometry(s, { depth: thick - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  // Laid flat: its outline's y runs forward along z, its thickness down from y = 0.
  g.rotateX(Math.PI / 2);
  return toCreasedNormals(g.translate(0, -bevel, 0), 0.6);
}

/**
 * A shark's fin standing on y = 0, `tall` high with its root `root` long, leaning back and hooked at the tip like the
 * real thing; `thick` through. Its front edge is at +z.
 */
export function finGeo(tall: number, root: number, thick: number, hook = 0.55): THREE.BufferGeometry {
  return slab(finLine(tall, root, hook), thick);
}

/** A fin's outline: up its leading edge to the tip and down the trailing one, drawn with forward to the right. */
function finLine(tall: number, root: number, hook: number): THREE.Vector2[] {
  const s = new THREE.Shape();
  s.moveTo(root * 0.5, 0);
  s.bezierCurveTo(root * 0.28, tall * 0.45, -root * 0.08, tall * 0.86, -root * hook, tall);
  s.bezierCurveTo(-root * (hook - 0.1), tall * 0.72, -root * (hook - 0.12), tall * 0.35, -root * 0.5, 0);
  return s.getPoints(9);
}

/** The band of that fin between two shares of its height, a little proud of it all round: a stripe of team color. */
export function finBandGeo(tall: number, root: number, thick: number, hook: number, from: number, to: number): THREE.BufferGeometry {
  const line = finLine(tall, root, hook);
  const tip = line.reduce((b, p, i) => (p.y > line[b].y ? i : b), 0);
  // How far forward an edge is at a height.
  const edge = (pts: THREE.Vector2[], y: number): number => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
    }
    return pts[pts.length - 1].x;
  };
  const front: THREE.Vector2[] = [];
  const back: THREE.Vector2[] = [];
  for (let k = 0; k <= 4; k++) {
    // Slanted with the fin, lower at the back.
    const y = tall * (from + ((to - from) * k) / 4);
    front.push(new THREE.Vector2(edge(line.slice(0, tip + 1), y + tall * 0.04) + 0.02, y + tall * 0.04));
    back.push(new THREE.Vector2(edge(line.slice(tip), y) - 0.02, y));
  }
  return slab([...front, ...back.reverse()], thick + 0.03);
}

function slab(line: THREE.Vector2[], thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape(line);
  const bevel = Math.min(thick * 0.4, 0.06);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick - bevel * 2, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 1, curveSegments: 1 });
  // Drawn facing +z with forward to the right: turn it so forward is +z and its thickness is across.
  return toCreasedNormals(g.translate(0, 0, -(thick - bevel * 2) / 2).rotateY(-Math.PI / 2), 0.8);
}
