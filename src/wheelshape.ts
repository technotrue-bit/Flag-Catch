/**
 * What a wheel is made of: a tire with tread moulded round it in an even,
 * directional pattern and FLAG POP raised on its sidewall, and a deep rim with
 * bevelled spokes standing in front of a brake disc.
 *
 * Every shape is turned round the x axis (the axle), and says how open each of
 * its corners is to the light (`open`, 1 in the open to 0 shut in), so the
 * grooves between the blocks and the back of the rim are dark without a
 * texture or a triangle spent on it. It's the wheel's own shade alone: it
 * spins, so shade from the ride round it would go round with it.
 */
import * as THREE from "three";
import { type P3, loft } from "./ride";

/** A corner of a cross-section: across the wheel (1 its outer face, -1 its inner one), out from the axle (1 the tread), and how open. */
export type Rung = readonly [across: number, out: number, open: number];

/** Gathers corners and triangles, and turns every triangle to face the way its corners' normals do. */
export class Mesher {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly open: number[] = [];
  private readonly tris: number[] = [];

  corner(p: THREE.Vector3, n: THREE.Vector3, open: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.open.push(open);
    return this.open.length - 1;
  }

  tri(a: number, b: number, c: number): void {
    const at = (i: number, from: number[]) => new THREE.Vector3().fromArray(from, i * 3);
    const o = at(a, this.pos);
    const face = at(b, this.pos).sub(o).cross(at(c, this.pos).sub(o));
    // One with two corners in the same place (at the tip of a nose) would only be a line.
    if (face.lengthSq() < 1e-16) return;
    const out = at(a, this.nor).add(at(b, this.nor)).add(at(c, this.nor));
    if (face.dot(out) < 0) this.tris.push(a, c, b);
    else this.tris.push(a, b, c);
  }

  /** A flat four-cornered face, in order round it, looking the same way as `toward`. */
  face(corners: readonly THREE.Vector3[], open: readonly number[], toward: THREE.Vector3): void {
    const [a, b, c, d] = corners;
    // Across its diagonals, so a slightly twisted face gets its average.
    const n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, b)).normalize();
    if (n.dot(toward) < 0) n.negate();
    const [i, j, k, l] = corners.map((p, q) => this.corner(p, n, open[q]));
    this.tri(i, j, k);
    this.tri(i, k, l);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("open", new THREE.BufferAttribute(new Float32Array(this.open), 1));
    g.setIndex(this.tris);
    return g;
  }
}

/** The point `across` and `out` (meters) on a wheel, `a` radians from its top toward the front. */
const spot = (across: number, out: number, a: number) => new THREE.Vector3(across, Math.cos(a) * out, Math.sin(a) * out);

/** The way each rung of a cross-section faces, as (across, out): between its two sides, smooth. */
function facings(rungs: ReadonlyArray<readonly [number, number, ...unknown[]]>, r: number, h: number): Array<[number, number]> {
  const sides = rungs.slice(1).map(([a, o], i) => {
    const [da, dr] = [(a - rungs[i][0]) * h, (o - rungs[i][1]) * r];
    const len = Math.hypot(da, dr) || 1;
    return [-dr / len, da / len];
  });
  return rungs.map((_, i) => {
    const [p, q] = [sides[Math.max(0, i - 1)], sides[Math.min(sides.length - 1, i)]];
    const [a, o] = [p[0] + q[0], p[1] + q[1]];
    const len = Math.hypot(a, o) || 1;
    return [a / len, o / len];
  });
}

/** Turn a cross-section round the axle. Along it, its surface is on the left: a tire's runs from its inner side to its outer. */
export function turn(m: Mesher, rungs: readonly Rung[], r: number, h: number, segments: number): void {
  const way = facings(rungs, r, h);
  const rows = Array.from({ length: segments }, (_, k) => {
    const a = (k / segments) * Math.PI * 2;
    return rungs.map(([across, out, open], i) => m.corner(spot(across * h, out * r, a), spot(way[i][0], way[i][1], a), open));
  });
  for (let k = 0; k < segments; k++) {
    const [p, q] = [rows[k], rows[(k + 1) % segments]];
    for (let i = 0; i + 1 < rungs.length; i++) {
      // At the axle itself there's nothing to go round.
      if (rungs[i][1] > 0) m.tri(p[i], q[i], p[i + 1]);
      if (rungs[i + 1][1] > 0) m.tri(q[i], q[i + 1], p[i + 1]);
    }
  }
}

/** A treaded tire's carcass, inner bead to outer: the floor of its grooves, a rolled shoulder, and a flat band for the lettering. */
const CARCASS: readonly Rung[] = [
  [-0.8, 0.6, 0.3], [-0.98, 0.68, 0.55], [-1, 0.83, 0.6], [-0.8, 0.905, 0.22],
  [0, 0.915, 0.14],
  [0.8, 0.905, 0.22], [0.97, 0.865, 0.6], [1.03, 0.8, 0.95], [1.03, 0.7, 1], [0.97, 0.645, 0.75], [0.8, 0.615, 0.25],
];
/** A racing slick's: round from one sidewall over to the other. */
const SLICK: readonly Rung[] = [
  [-0.8, 0.615, 0.25], [-0.96, 0.645, 0.75], [-1.01, 0.7, 1], [-1.01, 0.8, 1], [-0.88, 0.905, 1], [-0.5, 0.98, 1],
  [0, 1, 1],
  [0.5, 0.98, 1], [0.88, 0.905, 1], [1.01, 0.8, 1], [1.01, 0.7, 1], [0.96, 0.645, 0.75], [0.8, 0.615, 0.25],
];

/** A block of tread from the middle of the tire out: where, how high its top and its foot are, and half its length (a share of the pitch). */
const BLOCK = [
  { across: 0.06, top: 1, foot: 0.9, half: 0.4 },
  { across: 0.55, top: 1, foot: 0.9, half: 0.37 },
  { across: 0.9, top: 0.965, foot: 0.87, half: 0.34 },
  { across: 1.045, top: 0.815, foot: 0.79, half: 0.3 },
] as const;
/** How far a block sweeps back, as a share of the pitch, from the middle of the tire to its shoulder. */
const SWEEP = 0.75;

/**
 * Tread: two rows of `n` blocks swept back from the middle into arrows, one row half a block behind the other, all alike
 * and evenly spaced. Each wraps over the shoulder and dies away down the sidewall.
 */
function tread(m: Mesher, r: number, h: number, n: number): void {
  const pitch = (Math.PI * 2) / n;
  const tops = facings(BLOCK.map((b) => [b.across, b.top] as const), r, h);
  for (const row of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const mid = (k + (row > 0 ? 0.5 : 0)) * pitch;
      const at = BLOCK.map(({ across, top, foot, half }) => {
        const a = mid - SWEEP * across * pitch;
        // Its sides lean out toward the foot, so they catch the light.
        const [t, f] = [half * pitch, (half + 0.05) * pitch];
        const x = row * across * h;
        return { a, t, topA: spot(x, top * r, a - t), topB: spot(x, top * r, a + t), footA: spot(x, foot * r, a - f), footB: spot(x, foot * r, a + f) };
      });
      const over = at.map(({ a, t, topA, topB }, i) => {
        const n0 = (b: number) => spot(row * tops[i][0], tops[i][1], b);
        return [m.corner(topA, n0(a - t), 1), m.corner(topB, n0(a + t), 1)];
      });
      for (let i = 0; i + 1 < at.length; i++) {
        const [p, q] = [at[i], at[i + 1]];
        m.tri(over[i][0], over[i][1], over[i + 1][0]);
        m.tri(over[i][1], over[i + 1][1], over[i + 1][0]);
        const back = spot(0, 0, 0).subVectors(p.topA, p.topB);
        m.face([p.topA, q.topA, q.footA, p.footA], [0.75, 0.75, 0.3, 0.12], back);
        m.face([p.topB, q.topB, q.footB, p.footB], [0.75, 0.75, 0.3, 0.12], back.clone().negate());
      }
      const inner = at[0];
      m.face([inner.topA, inner.topB, inner.footB, inner.footA], [0.6, 0.6, 0.12, 0.12], new THREE.Vector3(-row, 0, 0));
    }
  }
}

/** Letters as strokes on a grid 1 wide and 1 high: [left, bottom, right, top]. */
const GLYPHS: Record<string, ReadonlyArray<readonly [number, number, number, number]>> = {
  F: [[0, 0, 0.32, 1], [0.32, 0.76, 1, 1], [0.32, 0.38, 0.85, 0.62]],
  L: [[0, 0, 0.32, 1], [0.32, 0, 1, 0.24]],
  A: [[0, 0, 0.32, 1], [0.68, 0, 1, 1], [0.32, 0.76, 0.68, 1], [0.32, 0.3, 0.68, 0.52]],
  G: [[0, 0, 0.32, 1], [0.32, 0.76, 1, 1], [0.32, 0, 1, 0.24], [0.68, 0.24, 1, 0.54]],
  P: [[0, 0, 0.32, 1], [0.32, 0.76, 1, 1], [0.68, 0.52, 1, 0.76], [0.32, 0.28, 1, 0.52]],
  O: [[0, 0, 0.32, 1], [0.68, 0, 1, 1], [0.32, 0.76, 0.68, 1], [0.32, 0, 0.68, 0.24]],
};
/** Radians a letter takes along the sidewall, and the gaps between letters and words. */
const LETTER = 0.125;
const GAP = 0.04;

/** The game's name, twice round the outer sidewall, on the flat band `at` across the wheel. */
function lettering(r: number, h: number, at: number): THREE.BufferGeometry {
  const m = new Mesher();
  const text = "FLAG POP";
  const wide = [...text].reduce((sum, c) => sum + (c === " " ? GAP : LETTER) + GAP, -GAP);
  const out = new THREE.Vector3(1, 0, 0);
  for (const middle of [0, Math.PI]) {
    // It reads from the outside, left to right: over the top, that's toward the back.
    let a = middle + wide / 2;
    for (const c of text) {
      for (const [x0, y0, x1, y1] of GLYPHS[c] ?? []) {
        const p = (x: number, y: number) => spot((at + 0.02) * h, (0.704 + 0.092 * y) * r, a - x * LETTER);
        m.face([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], [1, 1, 1, 1], out);
      }
      a -= (c === " " ? GAP : LETTER) + GAP;
    }
  }
  return m.build();
}

/** The rim from where it tucks under the tire: a rolled lip, then a barrel going deep into the wheel, shut off at the back (at `deep`). */
const rim = (deep: number): readonly Rung[] => [[0.8, 0.632, 0.4], [0.955, 0.625, 1], [0.985, 0.6, 1], [0.95, 0.567, 0.85], [0.72, 0.545, 0.32], [deep, 0.525, 0.05]];
/** The hub: a cap standing out of the middle of the spokes. */
const HUB: readonly Rung[] = [[0.34, 0.215, 0.2], [0.68, 0.205, 0.75], [0.74, 0.18, 1], [0.76, 0.105, 0.85], [0.87, 0.09, 1], [0.9, 0, 1]];
/** A spoke from the hub to the lip: how far out, across the wheel at its face and its back, and half its width at each. */
const SPOKE = [
  { out: 0.18, face: 0.66, back: 0.34, half: 0.056, foot: 0.09, open: 0.7 },
  { out: 0.36, face: 0.69, back: 0.4, half: 0.04, foot: 0.068, open: 0.95 },
  { out: 0.56, face: 0.9, back: 0.6, half: 0.066, foot: 0.1, open: 1 },
] as const;

/** Five spokes, bevelled along both edges and dished in toward the hub. */
function spokes(m: Mesher, r: number, h: number): void {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const [up, along] = [spot(0, 1, a), spot(0, 1, a + Math.PI / 2)];
    const at = (across: number, out: number, side: number) => new THREE.Vector3(across * h, 0, 0).addScaledVector(up, out * r).addScaledVector(along, side * r);
    for (let i = 0; i + 1 < SPOKE.length; i++) {
      const [p, q] = [SPOKE[i], SPOKE[i + 1]];
      m.face([at(p.face, p.out, -p.half), at(p.face, p.out, p.half), at(q.face, q.out, q.half), at(q.face, q.out, -q.half)], [p.open, p.open, q.open, q.open], new THREE.Vector3(1, 0, 0));
      for (const s of [-1, 1]) {
        m.face([at(p.face, p.out, s * p.half), at(q.face, q.out, s * q.half), at(q.back, q.out, s * q.foot), at(p.back, p.out, s * p.foot)], [p.open * 0.8, q.open * 0.8, 0.25, 0.2], along.clone().multiplyScalar(s));
      }
    }
  }
}

/** Five six-sided nuts on the hub, between the spokes. */
function nuts(m: Mesher, r: number, h: number): void {
  for (let k = 0; k < 5; k++) {
    const mid = spot(0, 0.145 * r, ((k + 0.5) / 5) * Math.PI * 2);
    const ring = (across: number, size: number) => Array.from({ length: 6 }, (_, i) => spot(0, size * r, (i / 6) * Math.PI * 2).add(mid).setX(across * h));
    const [foot, top] = [ring(0.72, 0.034), ring(0.86, 0.028)];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      m.face([foot[i], foot[j], top[j], top[i]], [0.45, 0.45, 0.9, 0.9], foot[i].clone().add(foot[j]).sub(mid).sub(mid).setX(0));
    }
    const face = new THREE.Vector3(1, 0, 0);
    m.face([top[0], top[1], top[2], top[3]], [1, 1, 1, 1], face);
    m.face([top[3], top[4], top[5], top[0]], [1, 1, 1, 1], face);
  }
}

/** Where a brake disc runs, across the wheel, and how far out it reaches. */
const DISC = { across: 0.1, out: 0.48 };

export interface WheelShapes {
  /** Rubber: the tire and its tread. */
  tire: THREE.BufferGeometry;
  /** A plainer tire, for its outline. */
  outline: THREE.BufferGeometry;
  /** Raised letters on the outer sidewall. */
  letters: THREE.BufferGeometry | null;
  /** The rim, its spokes and hub, facing out along +x. */
  rim: THREE.BufferGeometry;
  /** Bare steel: the brake disc and the nuts. */
  steel: THREE.BufferGeometry;
  /** Dark: what shuts off the back of the rim, and (on a wheel with one face) the wheel's inner side. */
  back: THREE.BufferGeometry;
}

const made = new Map<string, WheelShapes>();

/**
 * The shapes of a wheel of radius `r` and width `w`, made once per kind. A `slick` has no tread. `twoFaced` is for a
 * bike's wheel, whose rim shows on both sides, so each only goes in as far as the middle.
 */
export function wheelShapes(r: number, w: number, slick = false, twoFaced = false): WheelShapes {
  const key = `${r}|${w}|${slick}|${twoFaced}`;
  let s = made.get(key);
  if (s) return s;
  const h = w / 2;
  const big = r > 0.3;
  const segments = big ? 22 : 18;
  const tire = new Mesher();
  turn(tire, slick ? SLICK : CARCASS, r, h, segments);
  if (!slick) tread(tire, r, h, big ? 13 : 11);
  const deep = twoFaced ? 0.04 : -0.1;
  const face = new Mesher();
  turn(face, rim(deep), r, h, segments);
  turn(face, HUB, r, h, 10);
  spokes(face, r, h);
  const steel = new Mesher();
  turn(steel, [[DISC.across, DISC.out, 0.42], [DISC.across, 0.2, 0.2]], r, h, segments);
  if (big) nuts(steel, r, h);
  const back = new Mesher();
  turn(back, [[deep, 0.53, 0.3], [deep, 0, 0.3]], r, h, 11);
  if (!twoFaced) turn(back, [[-0.7, 0, 0.5], [-0.84, 0.61, 0.5]], r, h, 11);
  const outline = new Mesher();
  turn(outline, [[-0.8, 0.6, 1], [-1, 0.8, 1], [-0.7, 0.96, 1], [0.7, 0.96, 1], [1, 0.8, 1], [0.8, 0.6, 1]], r, h, 14);
  s = { tire: tire.build(), outline: outline.build(), letters: big ? lettering(r, h, slick ? 1.01 : 1.03) : null, rim: face.build(), steel: steel.build(), back: back.build() };
  made.set(key, s);
  return s;
}

/** A brake caliper gripping the back of a wheel's disc: it's bolted to the ride, so it stays put while the wheel turns. */
export function caliperGeo(r: number, w: number, side: number): THREE.BufferGeometry {
  const h = (w / 2) * side;
  return loft([-1.95, -1.6, -1.25].map((a, i) => {
    const [low, high] = i === 1 ? [0.31, 0.505] : [0.335, 0.49];
    return ([[0, low], [0.27, low], [0.27, high], [0, high]] as const).map(([across, out]): P3 => {
      const p = spot(across * h, out * r, a);
      return [p.x, p.y, p.z];
    });
  }), 0.5);
}
