/**
 * The shapes the Dash Panther's race motorcycle is made of that the toy box in critters.ts doesn't have: its sharp
 * edged bodywork, the hugger over a fat tire, a swept fin of an ear, and the claw marks down its flanks. All are
 * plain geometry (see ride.ts loft), baked with the rest of the model.
 */
import * as THREE from "three";
import { type P3, loft } from "./ride";

/**
 * A slice across the bodywork at `z`: half its width along the bottom, at the crease along its side and at the
 * shoulder up top, and the heights of the bottom, the crease, the shoulder and the ridge down the middle.
 */
export type Rib = readonly [z: number, low: number, crease: number, shoulder: number, y0: number, y1: number, y2: number, y3: number];

/** Bodywork through `ribs`, front to back: flat panels meeting at a hard crease down each side and a ridge on top. */
export function shellGeo(ribs: readonly Rib[]): THREE.BufferGeometry {
  return loft(ribs.map(([z, low, crease, shoulder, y0, y1, y2, y3]) => {
    const side: P3[] = [
      [low, y0, z],
      [low + (crease - low) * 0.72, y0 + (y1 - y0) * 0.5, z],
      [crease, y1, z],
      [shoulder + (crease - shoulder) * 0.42, y1 + (y2 - y1) * 0.62, z],
      [shoulder, y2, z],
      [shoulder * 0.45, y2 + (y3 - y2) * 0.78, z],
    ];
    return [...side, [0, y3, z] as P3, ...side.map(([x, y, w]) => [-x, y, w] as P3).reverse()];
  }), 0.4);
}

/**
 * A stripe along the side of `ribs`, `s` 1 or -1, standing `lift` out from it: between the shares `a` and `b` of the
 * way from the crease up to the shoulder (or, below 0, down toward the bottom).
 */
export function flankGeo(ribs: readonly Rib[], s: number, a: number, b: number, lift = 0.012): THREE.BufferGeometry {
  const at = ([z, low, crease, shoulder, y0, y1, y2]: Rib, u: number): [number, number, number] => {
    if (u < 0) {
      const v = -u;
      return v < 0.5 ? [crease + (low + (crease - low) * 0.72 - crease) * v * 2, y1 + (y0 + (y1 - y0) * 0.5 - y1) * v * 2, z] : [low + (crease - low) * 0.72 * (1 - (v - 0.5) * 2), y0 + (y1 - y0) * 0.5 * (1 - (v - 0.5) * 2), z];
    }
    const mx = shoulder + (crease - shoulder) * 0.42;
    const my = y1 + (y2 - y1) * 0.62;
    return u < 0.62 ? [crease + ((mx - crease) * u) / 0.62, y1 + ((my - y1) * u) / 0.62, z] : [mx + ((shoulder - mx) * (u - 0.62)) / 0.38, my + ((y2 - my) * (u - 0.62)) / 0.38, z];
  };
  return loft(ribs.map((r) => {
    const [ax, ay, z] = at(r, a);
    const [bx, by] = at(r, b);
    const [mx, my] = at(r, (a + b) / 2);
    return [[s * (ax - 0.03), ay, z], [s * (ax + lift), ay, z], [s * (mx + lift), my, z], [s * (bx + lift), by, z], [s * (bx - 0.03), by, z]] as P3[];
  }), 0.5);
}

/** How far out the side of `ribs` is at (y, z), below the crease. */
function sideAt(ribs: readonly Rib[], y: number, z: number): number {
  let k = 0;
  while (k + 2 < ribs.length && z < ribs[k + 1][0]) k++;
  const [a, b] = [ribs[k], ribs[k + 1]];
  const u = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  const x = ([, low, crease, shoulder, y0, y1, y2]: Rib): number => {
    const knee = low + (crease - low) * 0.72;
    const v = (y - y0) / (y1 - y0);
    if (v <= 0.5) return low + (knee - low) * Math.max(0, v) * 2;
    if (v <= 1) return knee + (crease - knee) * (v - 0.5) * 2;
    return crease + (shoulder - crease) * Math.min(1, (y - y1) / (y2 - y1));
  };
  return x(a) + (x(b) - x(a)) * u;
}

/** One claw mark raked down and back across the side of `ribs`, `s` 1 or -1, from the crease at `z`, `long` meters down. */
export function clawGeo(ribs: readonly Rib[], s: number, z: number, long: number): THREE.BufferGeometry {
  const steps = 6;
  return loft(Array.from({ length: steps + 1 }, (_, k) => {
    const u = k / steps;
    const w = 0.032 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.1)) + 0.002;
    const [y, zz] = [1.04 - u * long, z - u * long * 0.42];
    const x = (d: number) => s * (sideAt(ribs, y, zz + d) + 0.032);
    return [[x(w), y, zz + w], [x(-w), y, zz - w], [x(-w) - s * 0.07, y, zz - w], [x(w) - s * 0.07, y, zz + w]] as P3[];
  }), 0.5);
}

/** A hugger over a tire `r` in radius and `w` wide, round it from angle `from` to `to` (0 is ahead, a quarter turn up). */
export function huggerGeo(r: number, w: number, from: number, to: number): THREE.BufferGeometry {
  const steps = 10;
  const h = w / 2;
  return loft(Array.from({ length: steps + 1 }, (_, k) => {
    const a = from + ((to - from) * k) / steps;
    const thin = 0.72 + 0.28 * Math.sin((k / steps) * Math.PI);
    const at = (x: number, out: number): P3 => [x * thin, Math.sin(a) * (r + out), Math.cos(a) * (r + out)];
    return [at(-h, -0.07), at(-h, 0.02), at(-h * 0.6, 0.055), at(h * 0.6, 0.055), at(h, 0.02), at(h, -0.07), at(h * 0.86, -0.07), at(h * 0.5, 0.02), at(-h * 0.5, 0.02), at(-h * 0.86, -0.07)] as P3[];
  }), 0.7);
}

/** A flat blade through `outline` (y up, z forward), `t` thick at its root and thinner by its top: an ear, a fin, a screen's edge. */
export function bladeGeo(outline: ReadonlyArray<readonly [y: number, z: number]>, t: number, thin = 0.35): THREE.BufferGeometry {
  const ys = outline.map(([y]) => y);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const face = (s: number): P3[] => outline.map(([y, z]) => [(s * t * (1 - ((1 - thin) * (y - lo)) / (hi - lo))) / 2, y, z] as P3);
  return loft([face(1), face(-1)], 0.3);
}
