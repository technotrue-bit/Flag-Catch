/**
 * Smooth bodywork: one curved surface through a row of cross-sections (a Skin), cut into panels of different colors that
 * meet without a step, with windows, doors and markings laid on it and thin dark shut lines drawn along it. Everything
 * takes the way it faces from the surface itself, not from its own triangles, so a reflection runs unbroken from one
 * panel to the next.
 *
 * Shapes say how `open` each corner is to the light (see wheelshape.ts), so a groove or the inside of an intake is dark
 * without a triangle spent on it.
 */
import * as THREE from "three";
import type { P3 } from "./ride";
import { Mesher } from "./wheelshape";

/**
 * A cross-section of a body: where along it that is, half its width, the heights of its top, its widest line and its
 * bottom, and how square it is above that line and below it (2 is round).
 */
export type Section = readonly [z: number, half: number, top: number, line: number, low: number, above: number, below: number];

/** A place on a surface, and the way it faces there. */
export interface Spot {
  p: THREE.Vector3;
  n: THREE.Vector3;
}

/** Lays a square, -1 to 1 each way, onto a surface. */
export type Place = (s: number, t: number) => Spot;

const TAU = Math.PI * 2;

export class Skin {
  /** The count of its last cross-section. */
  readonly last: number;

  /** Its `sections` from front to back. One with no width closes that end, rounded over. */
  constructor(private readonly sections: readonly Section[]) {
    this.last = sections.length - 1;
  }

  /** The cross-section at `u`, counting them from the front: between two of them, on a smooth curve that takes in their neighbors. */
  section(u: number): number[] {
    const i = THREE.MathUtils.clamp(Math.floor(u), 0, this.last - 1);
    const t = u - i;
    const [b, c] = [this.sections[i], this.sections[i + 1]];
    // Past an end it carries straight on, or folds back over itself where it's closed.
    const beyond = (end: Section, next: Section) => next.map((v, k) => (k === 0 && end[1] === 0 ? v : 2 * end[k] - v));
    const a = this.sections[i - 1] ?? beyond(b, c);
    const d = this.sections[i + 2] ?? beyond(c, b);
    return b.map((v, k) => v + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + t * (3 * (v - c[k]) + d[k] - a[k]))));
  }

  /** The point at `u` along it, `a` radians round from its top: a quarter turn is its left side (+x), half a turn its bottom. */
  point(u: number, a: number): THREE.Vector3 {
    const [z, half, top, line, low, above, below] = this.section(u);
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const e = 2 / (c >= 0 ? above : below);
    return new THREE.Vector3(Math.sign(s) * half * Math.abs(s) ** e, line + Math.sign(c) * (c >= 0 ? top - line : line - low) * Math.abs(c) ** e, z);
  }

  /** The same place `lift` meters off the surface, and the way it faces. */
  spot(u: number, a: number, lift = 0): Spot {
    const d = 0.01;
    // At the very tip there's no way round it: look from just beside it.
    const at = THREE.MathUtils.clamp(u, 0.03, this.last - 0.03);
    const along = this.point(at + d, a).sub(this.point(at - d, a));
    const n = this.point(at, a + d).sub(this.point(at, a - d)).cross(along).normalize();
    return { p: this.point(u, a).addScaledVector(n, lift), n };
  }

  /** How far along it `z` is, as a count of cross-sections. */
  along(z: number): number {
    return this.find((u) => this.section(u)[0] > z);
  }

  /** The place on its side at height `y`: `side` 1 its left, -1 its right. */
  side(side: number, z: number, y: number, lift = 0): Spot {
    const u = this.along(z);
    const [, , top, line, low, above, below] = this.section(u);
    const up = y >= line;
    const k = Math.min(1, Math.abs(y - line) / (up ? top - line : line - low));
    return this.spot(u, side * Math.acos((up ? 1 : -1) * k ** ((up ? above : below) / 2)), lift);
  }

  /** The place on top of it, `x` across. */
  over(x: number, z: number, lift = 0): Spot {
    const u = this.along(z);
    return this.spot(u, this.round(u, x), lift);
  }

  /** The angle round from its top at which it's `x` across, at `u` along it. */
  round(u: number, x: number): number {
    const [, half, , , , above] = this.section(u);
    return Math.sign(x) * Math.asin(Math.min(1, Math.abs(x) / Math.max(half, 1e-6)) ** (above / 2));
  }

  /** The place on its nose, looked at from the front. */
  front(x: number, y: number, lift = 0): Spot {
    const at = (u: number) => {
      const [, half, top, line, low, above, below] = this.section(u);
      const up = y >= line;
      const e = (up ? above : below) / 2;
      return [(Math.abs(x) / Math.max(half, 1e-6)) ** e * Math.sign(x), (Math.abs(y - line) / Math.max(up ? top - line : line - low, 1e-6)) ** e * (up ? 1 : -1)];
    };
    const u = this.find((v) => Math.hypot(...at(v)) > 1);
    const [s, c] = at(u);
    return this.spot(u, Math.atan2(s, c), lift);
  }

  /** The first `u` that isn't still `before` something, which changes once from front to back. */
  private find(before: (u: number) => boolean): number {
    let [lo, hi] = [0, this.last];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (before(mid)) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
}

/** Rows of corners joined up into a surface; `closed`: each row runs round and meets itself. */
export function knit(m: Mesher, rows: readonly number[][], closed = false): void {
  for (let i = 0; i + 1 < rows.length; i++) {
    const [p, q] = [rows[i], rows[i + 1]];
    for (let k = 0; k + (closed ? 0 : 1) < p.length; k++) {
      const next = (k + 1) % p.length;
      m.tri(p[k], q[k], p[next]);
      m.tri(q[k], q[next], p[next]);
    }
  }
}

/** `steps` even steps from `a` to `b`, both ends included. */
export const span = (a: number, b: number, steps: number): number[] => Array.from({ length: steps + 1 }, (_, i) => a + ((b - a) * i) / steps);

/** A panel of `skin`: a row of corners at each of the counts `along` it, reaching round it between two angles, each of which may change along it. */
export function panel(skin: Skin, along: readonly number[], from: (u: number) => number, to: (u: number) => number, round: number, lift = 0): THREE.BufferGeometry {
  const m = new Mesher();
  knit(m, along.map((u) => span(from(u), to(u), round).map((a) => {
    const at = skin.spot(u, a, lift);
    return m.corner(at.p, at.n, 1);
  })));
  return m.build();
}

/** The edge of an oval, or of a square with rounded corners the more `square` is over 2, laid on a surface; `out` times the size. */
export function edge(place: Place, square: number, segments: number, out = 1): Spot[] {
  return Array.from({ length: segments }, (_, k) => {
    const [c, s] = [Math.cos((k / segments) * TAU), Math.sin((k / segments) * TAU)];
    const r = out * (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
    return place(c * r, s * r);
  });
}

/** The same shape filled in: a window or a marking. `open` in its middle and `rim` at its edge. */
export function pad(place: Place, square: number, segments: number, rings = 2, open = 1, rim = open): THREE.BufferGeometry {
  const m = new Mesher();
  const mid = place(0, 0);
  const middle = m.corner(mid.p, mid.n, open);
  const rows = Array.from({ length: rings }, (_, i) => {
    const out = (i + 1) / rings;
    return edge(place, square, segments, out).map((at) => m.corner(at.p, at.n, i === rings - 1 ? rim : open));
  });
  for (let k = 0; k < segments; k++) m.tri(middle, rows[0][k], rows[0][(k + 1) % segments]);
  knit(m, rows, true);
  return m.build();
}

/**
 * A well sunk into a surface inside a closed path: a cockpit, or an intake. Its walls run `into` it, closing in to `foot`
 * times the size, and darken from `open[0]` at the top to `open[1]` on its floor.
 */
export function well(path: readonly Spot[], into: P3, foot = 0.92, open: readonly [number, number] = [0.5, 0.1]): THREE.BufferGeometry {
  const m = new Mesher();
  const mid = path.reduce((sum, { p }) => sum.add(p), new THREE.Vector3()).divideScalar(path.length);
  const deep = new THREE.Vector3(...into);
  const up = deep.clone().normalize().negate();
  const rows: [number[], number[], number[]] = [[], [], []];
  for (const { p } of path) {
    const out = p.clone().sub(mid);
    const wall = out.clone().addScaledVector(up, -out.dot(up)).normalize().negate();
    const low = out.multiplyScalar(foot).add(mid).add(deep);
    rows[0].push(m.corner(p, wall, open[0]));
    rows[1].push(m.corner(low, wall, open[1]));
    rows[2].push(m.corner(low, up, open[1]));
  }
  knit(m, rows.slice(0, 2), true);
  const middle = m.corner(mid.add(deep), up, open[1]);
  for (let k = 0; k < path.length; k++) m.tri(middle, rows[2][k], rows[2][(k + 1) % path.length]);
  return m.build();
}

/**
 * An armor plate laid on a surface: a square of it in `across` by `up` pieces, standing `high` off it, with sides that
 * slope in by `slope` (a share of half its size). `puff` rolls its top over toward its edges, so the light rolls across
 * it from one to the other. Its sides come separately, to catch the light in a shade of their own.
 */
export function slabOn(place: Place, across: number, up: number, high: number, slope: number, puff = 0.2): { top: THREE.BufferGeometry; sides: THREE.BufferGeometry } {
  const [top, sides] = [new Mesher(), new Mesher()];
  const way = (s: number, t: number, ds: number, dt: number) => place(s + ds, t + dt).p.sub(place(s - ds, t - dt).p).normalize();
  const spot = (s: number, t: number) => ({ ...place(s, t), a: way(s, t, 0.02, 0), b: way(s, t, 0, 0.02) });
  const k = 1 - slope;
  knit(top, span(-1, 1, up).map((t) => span(-1, 1, across).map((s) => {
    const { p, n, a, b } = spot(s * k, t * k);
    return top.corner(p.addScaledVector(n, high), n.clone().addScaledVector(a, puff * s ** 3).addScaledVector(b, puff * t ** 3).normalize(), 1);
  })));
  for (const end of [-1, 1]) {
    for (const along of [true, false]) {
      knit(sides, span(-1, 1, along ? across : up).map((v) => {
        const [s, t] = along ? [v, end] : [end, v];
        const [foot, rim] = [spot(s, t), spot(s * k, t * k)];
        const lean = foot.n.clone().multiplyScalar(0.6).addScaledVector(along ? foot.b : foot.a, 0.8 * end).normalize();
        return [sides.corner(foot.p, lean, 0.35), sides.corner(rim.p.addScaledVector(rim.n, high), lean, 1)];
      }));
    }
  }
  return { top: top.build(), sides: sides.build() };
}

/** A mark's four corners in order round it: the first two run across, the next two back. */
export type Quad = readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];

/** Four-cornered marks laid on a surface by `place`: letters, crosses, stripes. Each is cut in `across` by `up` pieces, to follow it round. */
export function marks(quads: readonly Quad[], place: Place, across = 1, up = 1): THREE.BufferGeometry {
  const m = new Mesher();
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  for (const [a, b, c, d] of quads) {
    knit(m, span(0, 1, up).map((v) => span(0, 1, across).map((u) => {
      const at = place(mix(mix(a[0], b[0], u), mix(d[0], c[0], u), v), mix(mix(a[1], b[1], u), mix(d[1], c[1], u), v));
      return m.corner(at.p, at.n, 1);
    })));
  }
  return m.build();
}

/** The way a path runs at its `i`th place. */
function heading(path: readonly Spot[], i: number, closed: boolean): THREE.Vector3 {
  const n = path.length;
  const [a, b] = closed ? [path[(i + n - 1) % n], path[(i + 1) % n]] : [path[Math.max(0, i - 1)], path[Math.min(n - 1, i + 1)]];
  return new THREE.Vector3().subVectors(b.p, a.p).normalize();
}

/** A flat line `wide` across drawn along a path on a surface: a shut line, a seal or a pinstripe. */
export function groove(path: readonly Spot[], wide: number, closed = false, open = 1): THREE.BufferGeometry {
  const m = new Mesher();
  const rows = path.map(({ p, n }, i) => {
    const across = heading(path, i, closed).cross(n).normalize().multiplyScalar(wide / 2);
    return [m.corner(p.clone().add(across), n, open), m.corner(p.clone().sub(across), n, open)];
  });
  knit(m, closed ? [...rows, rows[0]] : rows);
  return m.build();
}

/**
 * A seam between two panels, drawn along a path on a surface in the panels' own color: each panel's edge rolls over, so
 * one of them catches the light, and between them is a narrow black gap. `wide` is from one panel's flat to the other's.
 */
export function seam(path: readonly Spot[], wide = 0.03, closed = false): THREE.BufferGeometry {
  const m = new Mesher();
  const roll = 0.95;
  const gap = 0.16;
  const rows = path.map(({ p, n }, i) => {
    const across = heading(path, i, closed).cross(n).normalize();
    // Each edge tips toward the gap, and stays as bright as the panel right up to it.
    return ([[-0.5, 0, 1], [-gap, 1, 1], [-gap, 1, 0.06], [gap, -1, 0.06], [gap, -1, 1], [0.5, 0, 1]] as const).map(([at, tip, open]) =>
      m.corner(p.clone().addScaledVector(across, at * wide), n.clone().multiplyScalar(Math.cos(tip * roll)).addScaledVector(across, Math.sin(tip * roll)), open),
    );
  });
  const all = closed ? [...rows, rows[0]] : rows;
  for (const k of [0, 2, 4]) knit(m, all.map((row) => row.slice(k, k + 2)));
  return m.build();
}

/** A path straight from point to point in a plane facing `axis`, whose left is its outside: round a hull, for a seam. */
export function outline(points: readonly P3[], axis: P3): Spot[] {
  const at = points.map((p) => new THREE.Vector3(...p));
  const look = new THREE.Vector3(...axis);
  return at.map((p, i) => {
    const way = at[Math.min(at.length - 1, i + 1)].clone().sub(at[Math.max(0, i - 1)]);
    return { p, n: way.cross(look).normalize() };
  });
}

/** A smooth curve through `points`, as a path for a cord; `up` is roughly the way its top faces. */
export function curve(points: readonly P3[], steps: number, up: P3 = [0, 1, 0]): Spot[] {
  const line = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = line.getTangent(i / steps);
    const n = new THREE.Vector3(...up);
    return { p: line.getPoint(i / steps), n: n.addScaledVector(t, -n.dot(t)).normalize() };
  });
}

/** A path straight from point to point, each corner bent round over `bend` meters either side of it, as a tube is; `up` is square to all of it. */
export function bent(points: readonly P3[], up: P3, bend = 0.07): Spot[] {
  const at = points.map((p) => new THREE.Vector3(...p));
  const path = at.flatMap((p, i) => {
    if (i === 0 || i === at.length - 1) return [p];
    const [a, b] = [at[i - 1], at[i + 1]].map((q) => q.clone().sub(p).normalize().multiplyScalar(bend).add(p));
    return [a, a.clone().add(b).multiplyScalar(0.25).addScaledVector(p, 0.5), b];
  });
  const n = new THREE.Vector3(...up).normalize();
  return path.map((p) => ({ p, n }));
}

/** A round cord along a path: a skid, a pipe, the padding round a cockpit. Its ends are rounded over. */
export function cord(path: readonly Spot[], r: number, sides = 8, closed = false, open = 1): THREE.BufferGeometry {
  const m = new Mesher();
  const ways = path.map((_, i) => heading(path, i, closed));
  const rows = path.map(({ p, n }, i) => {
    const across = new THREE.Vector3().crossVectors(ways[i], n).normalize();
    const out = new THREE.Vector3().crossVectors(across, ways[i]);
    return Array.from({ length: sides }, (_, k) => {
      const f = (k / sides) * TAU;
      const d = out.clone().multiplyScalar(Math.cos(f)).addScaledVector(across, Math.sin(f));
      return m.corner(p.clone().addScaledVector(d, r), d, open);
    });
  });
  knit(m, closed ? [...rows, rows[0]] : rows, true);
  if (!closed) {
    for (const [i, s] of [[0, -1], [path.length - 1, 1]]) {
      const tip = m.corner(path[i].p.clone().addScaledVector(ways[i], s * r * 0.75), ways[i].clone().multiplyScalar(s), open);
      for (let k = 0; k < sides; k++) m.tri(tip, rows[i][k], rows[i][(k + 1) % sides]);
    }
  }
  return m.build();
}
