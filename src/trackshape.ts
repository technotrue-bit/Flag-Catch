/**
 * A crawler's track: a belt of steel links laid round its wheels, each with two rubber pads, or a bar across it to dig
 * in with. The belt is pulled tight round circles in the plane the ride drives in (z ahead, y up), so its shape comes
 * from where the wheels are, and its links are evenly spaced all the way round.
 */
import * as THREE from "three";
import { Mesher } from "./wheelshape";

/** A wheel the belt runs round: where its middle is and how far out the belt lies. */
export type Pulley = readonly [z: number, y: number, r: number];

/** A place on a belt: where it is, the way it runs there and the way it faces. */
export interface BeltSpot {
  z: number;
  y: number;
  /** Along the belt: back over the top, forward along the ground. */
  along: readonly [z: number, y: number];
  out: readonly [z: number, y: number];
}

export interface Belt {
  length: number;
  /** The place `s` meters round it from where it leaves the first wheel. */
  at(s: number): BeltSpot;
}

const TAU = Math.PI * 2;

/** A belt pulled tight round `pulleys`, which are listed the way it runs: from the front up over the top to the back, and forward along the ground. */
export function beltRound(pulleys: readonly Pulley[]): Belt {
  const n = pulleys.length;
  // The way the belt faces along each straight, from wheel i to the next: what touches both of them from outside.
  const facing = pulleys.map(([z, y, r], i) => {
    const [z2, y2, r2] = pulleys[(i + 1) % n];
    const way = Math.atan2(y2 - y, z2 - z);
    return way - Math.PI / 2 - Math.asin((r2 - r) / Math.hypot(z2 - z, y2 - y));
  });
  const rim = ([z, y, r]: Pulley, a: number): [number, number] => [z + Math.cos(a) * r, y + Math.sin(a) * r];
  const pieces: Array<{ length: number; at(s: number): BeltSpot }> = [];
  for (let i = 0; i < n; i++) {
    const [here, next] = [pulleys[i], pulleys[(i + 1) % n]];
    const a = facing[i];
    const [from, to] = [rim(here, a), rim(next, a)];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [dz, dy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    pieces.push({ length: long, at: (s) => ({ z: from[0] + dz * s, y: from[1] + dy * s, along: [dz, dy], out: [Math.cos(a), Math.sin(a)] }) });
    // Round the next wheel to where the next straight leaves it.
    const turn = (((facing[(i + 1) % n] - a) % TAU) + TAU) % TAU;
    const r = next[2];
    pieces.push({
      length: turn * r,
      at: (s) => {
        const b = a + s / r;
        const [z, y] = rim(next, b);
        return { z, y, along: [-Math.sin(b), Math.cos(b)], out: [Math.cos(b), Math.sin(b)] };
      },
    });
  }
  const length = pieces.reduce((sum, p) => sum + p.length, 0);
  return {
    length,
    at(s) {
      let left = ((s % length) + length) % length;
      for (const p of pieces) {
        if (left <= p.length) return p.at(left);
        left -= p.length;
      }
      return pieces[0].at(0);
    },
  };
}

export interface TrackShapes {
  /** The steel links, and the dark band they're strung on. */
  links: THREE.BufferGeometry;
  band: THREE.BufferGeometry;
  /** What's on each link: two rubber pads, or one steel bar. */
  pads: THREE.BufferGeometry;
}

/**
 * The shapes of a track `wide` across whose belt is `belt`, in `count` links: those `keep` says to, if not all of them.
 * `bar`: one tall bar across each link, a dozer's, instead of a pair of pads.
 */
export function trackShapes(belt: Belt, wide: number, count: number, bar = false, keep: (at: BeltSpot) => boolean = () => true): TrackShapes {
  const pitch = belt.length / count;
  const thick = 0.045;
  const point = (at: BeltSpot, x: number, lift: number) => new THREE.Vector3(x, at.y + at.out[1] * lift, at.z + at.out[0] * lift);
  const [links, band, pads] = [new Mesher(), new Mesher(), new Mesher()];
  /** A slab on the belt from `s0` to `s1`, from `x0` across to `x1`, standing from `low` up to `high`, its top drawn in by `slope`. */
  const slab = (m: Mesher, s0: number, s1: number, x0: number, x1: number, low: number, high: number, slope: number, foot: number) => {
    const [a, b] = [belt.at(s0), belt.at(s1)];
    const [ta, tb] = [belt.at(s0 + slope), belt.at(s1 - slope)];
    const base = [point(a, x0, low), point(a, x1, low), point(b, x1, low), point(b, x0, low)];
    const top = [point(ta, x0 + slope, high), point(ta, x1 - slope, high), point(tb, x1 - slope, high), point(tb, x0 + slope, high)];
    const mid = belt.at((s0 + s1) / 2);
    const middle = point(mid, (x0 + x1) / 2, low);
    m.face(top, [1, 1, 1, 1], new THREE.Vector3(0, mid.out[1], mid.out[0]));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      m.face([base[i], base[j], top[j], top[i]], [foot, foot, 1, 1], base[i].clone().add(base[j]).multiplyScalar(0.5).sub(middle));
    }
  };
  const half = wide / 2;
  for (let k = 0; k < count; k++) {
    const s = k * pitch;
    if (!keep(belt.at(s + pitch * 0.45))) continue;
    slab(links, s, s + pitch * 0.9, -half, half, 0, thick, 0.006, 0.35);
    if (bar) slab(pads, s + pitch * 0.3, s + pitch * 0.56, -half * 1.03, half * 1.03, thick, thick + 0.05, 0.016, 0.5);
    else for (const side of [-1, 1]) slab(pads, s + pitch * 0.12, s + pitch * 0.78, side > 0 ? half * 0.14 : -half * 0.95, side > 0 ? half * 0.95 : -half * 0.14, thick, thick + 0.032, 0.014, 0.45);
    // What shows between two links, and the inside of the belt.
    const [a, b] = [belt.at(s), belt.at(s + pitch)];
    const inner = half * 0.9;
    const mid = belt.at(s + pitch / 2);
    for (const [lift, way, open] of [[0.018, 1, 0.12], [-0.02, -1, 0.3]] as const) {
      band.face([point(a, -inner, lift), point(a, inner, lift), point(b, inner, lift), point(b, -inner, lift)], [open, open, open, open], new THREE.Vector3(0, mid.out[1] * way, mid.out[0] * way));
    }
    for (const side of [-1, 1]) {
      band.face([point(a, side * inner, -0.02), point(b, side * inner, -0.02), point(b, side * inner, 0.018), point(a, side * inner, 0.018)], [0.35, 0.35, 0.35, 0.35], new THREE.Vector3(side, 0, 0));
    }
  }
  return { links: links.build(), band: band.build(), pads: pads.build() };
}
