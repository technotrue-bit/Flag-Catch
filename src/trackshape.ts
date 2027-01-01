/**
 * A crawler's track: a belt of steel links laid round its wheels, each with two rubber pads, or a bar across it to dig
 * in with. The belt is pulled tight round circles in the plane the ride drives in (z ahead, y up), so its shape comes
 * from where the wheels are.
 *
 * It rolls. Every wheel it runs round has a whole number of teeth to it, a tooth to a link, so when the belt has moved
 * on by one link the whole track looks just as it did, and that one step, over and over, is all of its motion. The step
 * is kept as two more poses of the same shape, half a link on and a whole one, which the graphics chip blends (see
 * `rolling` and `rollTrack`): a track is one draw, moving or not.
 */
import * as THREE from "three";
import { pad } from "./skinshape";
import { Mesher, type Rung, turn } from "./wheelshape";

/** A wheel the belt runs round: where its middle is, and how many links would go round it. */
export type Pulley = readonly [z: number, y: number, teeth: number];

/** A place on a belt: where it is, the way it runs there and the way it faces. */
export interface BeltSpot {
  z: number;
  y: number;
  /** Along the belt: back over the top, forward along the ground. */
  along: readonly [z: number, y: number];
  out: readonly [z: number, y: number];
}

export interface Belt {
  /** From one link to the next (m). */
  pitch: number;
  links: number;
  /** The wheels it runs round, and how far out from their middles it lies. */
  wheels: ReadonlyArray<{ z: number; y: number; r: number; teeth: number }>;
  /** The place `s` meters round it from where it leaves the first wheel. */
  at(s: number): BeltSpot;
}

const TAU = Math.PI * 2;

/**
 * A belt of `links` pulled tight round `pulleys`, which are listed the way it runs: from the front up over the top to
 * the back, and forward along the ground. Their sizes come from how long its links turn out. `riders` are more wheels,
 * which it only runs straight past.
 */
export function beltRound(pulleys: readonly Pulley[], links: number, riders: readonly Pulley[] = []): Belt {
  let pitch = 0.15;
  let round = pulled(pulleys, pitch);
  for (let i = 0; i < 40; i++) {
    pitch = round.length / links;
    round = pulled(pulleys, pitch);
  }
  return { pitch, links, wheels: [...pulleys, ...riders].map(([z, y, teeth]) => ({ z, y, r: (teeth * pitch) / TAU, teeth })), at: round.at };
}

function pulled(pulleys: readonly Pulley[], pitch: number): { length: number; at(s: number): BeltSpot } {
  const n = pulleys.length;
  const wheels = pulleys.map(([z, y, teeth]) => [z, y, (teeth * pitch) / TAU] as const);
  // The way the belt faces along each straight, from wheel i to the next: what touches both of them from outside.
  const facing = wheels.map(([z, y, r], i) => {
    const [z2, y2, r2] = wheels[(i + 1) % n];
    const way = Math.atan2(y2 - y, z2 - z);
    return way - Math.PI / 2 - Math.asin((r2 - r) / Math.hypot(z2 - z, y2 - y));
  });
  const rim = ([z, y, r]: readonly [number, number, number], a: number): [number, number] => [z + Math.cos(a) * r, y + Math.sin(a) * r];
  const pieces: Array<{ length: number; at(s: number): BeltSpot }> = [];
  for (let i = 0; i < n; i++) {
    const [here, next] = [wheels[i], wheels[(i + 1) % n]];
    const a = facing[i];
    const [from, to] = [rim(here, a), rim(next, a)];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [dz, dy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    pieces.push({ length: long, at: (s) => ({ z: from[0] + dz * s, y: from[1] + dy * s, along: [dz, dy], out: [Math.cos(a), Math.sin(a)] }) });
    // Round the next wheel to where the next straight leaves it.
    const bend = (((facing[(i + 1) % n] - a) % TAU) + TAU) % TAU;
    const r = next[2];
    pieces.push({
      length: bend * r,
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

/** How thick a link's steel is, and how far its pads, or its bar, stand up off that (m). */
export const LINK = 0.045;
export const PAD = 0.032;
export const BAR = 0.05;

export interface TrackShapes {
  /** Steel: the links, and the connectors that pin them together down the outside. */
  links: THREE.BufferGeometry;
  /** The dark band they're strung on. */
  band: THREE.BufferGeometry;
  /** What's on each link: two rubber pads, or one steel bar. */
  pads: THREE.BufferGeometry;
  /** The tops of those bars, which the ground keeps bright. */
  tips?: THREE.BufferGeometry;
  /** The teeth of the wheel that drives it, which come up between the connectors. */
  teeth: THREE.BufferGeometry;
  /** The holes through its wheels, as dark spots. */
  holes: THREE.BufferGeometry;
}

/** How far out across the track its wheels' faces are, as a share of half its width. */
const WHEEL_FACE = 0.84;

/**
 * The shapes of the moving parts of a track `wide` across whose belt is `belt`, about the middle of its width, with its
 * outside toward `side`. They've rolled on by `phase` of a link, and are the same shape corner for corner whatever that
 * is. `drive` says which of its wheels drives it. `bar`: one tall bar across each link, a dozer's, instead of two pads.
 */
export function trackShapes(belt: Belt, wide: number, side: number, drive: number, phase = 0, bar = false): TrackShapes {
  const { pitch } = belt;
  const half = wide / 2;
  const point = (at: BeltSpot, x: number, lift: number) => new THREE.Vector3(x * side, at.y + at.out[1] * lift, at.z + at.out[0] * lift);
  const [links, band, pads, tips, teeth] = [new Mesher(), new Mesher(), new Mesher(), new Mesher(), new Mesher()];
  /**
   * A slab on the belt from `s0` to `s1`, from `x0` across to `x1`, standing from `low` up to `high`, its top drawn in
   * by `slope`, and the edge at `x1` `sweep` behind the one at `x0`. Its top can go in a shape of its own.
   */
  const slab = (m: Mesher, s0: number, s1: number, x0: number, x1: number, low: number, high: number, slope: number, foot: number, sweep = 0, on = m) => {
    const inward = Math.sign(x1 - x0);
    const corners = (tuck: number, lift: number) => [
      point(belt.at(s0 + tuck), x0 + tuck * inward, lift), point(belt.at(s0 + tuck + sweep), x1 - tuck * inward, lift),
      point(belt.at(s1 - tuck + sweep), x1 - tuck * inward, lift), point(belt.at(s1 - tuck), x0 + tuck * inward, lift),
    ];
    const [base, top] = [corners(0, low), corners(slope, high)];
    const mid = belt.at((s0 + s1 + sweep) / 2);
    const middle = point(mid, (x0 + x1) / 2, low);
    on.face(top, [1, 1, 1, 1], new THREE.Vector3(0, mid.out[1], mid.out[0]));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      m.face([base[i], base[j], top[j], top[i]], [foot, foot, 1, 1], base[i].clone().add(base[j]).multiplyScalar(0.5).sub(middle));
    }
  };
  for (let k = 0; k < belt.links; k++) {
    // Rolling forward, the top of the belt runs ahead: each link toward the one before it.
    const s = (k - phase) * pitch;
    slab(links, s, s + pitch * 0.86, -half, half * 0.93, 0, LINK, 0.008, 0.3);
    slab(links, s + pitch * 0.62, s + pitch * 1.2, half * 0.9, half * 1.06, -0.008, LINK * 0.8, 0.008, 0.4);
    if (bar) slab(pads, s + pitch * 0.3, s + pitch * 0.58, -half * 1.02, half * 1.02, LINK, LINK + BAR, 0.016, 0.5, 0, tips);
    // Two pads, swept back into an arrow like a tire's tread.
    else for (const way of [-1, 1]) slab(pads, s + pitch * 0.04, s + pitch * 0.56, way * half * 0.07, way * half * 0.9, LINK, LINK + PAD, 0.012, 0.4, pitch * 0.24);
    // What shows between two links, and the inside of the belt.
    const [a, b, mid] = [belt.at(s), belt.at(s + pitch), belt.at(s + pitch / 2)];
    const inner = half * 0.9;
    for (const [lift, way, open] of [[0.016, 1, 0.1], [-0.016, -1, 0.3]] as const) {
      band.face([point(a, -inner, lift), point(a, inner, lift), point(b, inner, lift), point(b, -inner, lift)], [open, open, open, open], new THREE.Vector3(0, mid.out[1] * way, mid.out[0] * way));
    }
  }

  /** The place `out` from a wheel's middle, `a` round it from straight ahead, `x` across. */
  const on = (w: Belt["wheels"][number], a: number, out: number, x: number) => new THREE.Vector3(x * side, w.y + Math.sin(a) * out, w.z + Math.cos(a) * out);
  const holes: THREE.BufferGeometry[] = [];
  const facing = new THREE.Vector3(side, 0, 0);
  belt.wheels.forEach((w, i) => {
    for (let k = 0; k < w.teeth; k++) {
      const a = ((k - phase) / w.teeth) * TAU;
      if (i === drive) {
        // A tooth: wide at its foot, flat across its tip.
        const ring = (out: number, spread: number, x: number) => [on(w, a - spread, out, x), on(w, a + spread, out, x)];
        const step = TAU / w.teeth;
        const [[f0, f1], [t0, t1]] = [ring(w.r - 0.03, step * 0.3, half * 1.1), ring(w.r + LINK * 0.55, step * 0.14, half * 1.1)];
        const [[b0, b1], [c0, c1]] = [ring(w.r - 0.03, step * 0.3, half * 0.9), ring(w.r + LINK * 0.55, step * 0.14, half * 0.9)];
        teeth.face([f0, f1, t1, t0], [0.8, 0.8, 1, 1], facing);
        teeth.face([t0, t1, c1, c0], [1, 1, 1, 1], on(w, a, 1, 0).sub(on(w, a, 0, 0)));
        teeth.face([f0, t0, c0, b0], [0.6, 1, 1, 0.6], f0.clone().sub(f1));
        teeth.face([f1, t1, c1, b1], [0.6, 1, 1, 0.6], f1.clone().sub(f0));
      }
      const b = a + Math.PI / w.teeth;
      const [x, size, out] = [i === drive ? half * 1.02 + 0.003 : WHEEL_FACE * 0.84 * half + 0.003, w.r * 0.13, w.r * 0.55];
      holes.push(pad((u, v) => ({ p: on(w, b + (u * size) / out, out + v * size * 0.9, x), n: facing.clone() }), 2, 7, 1, 0.1, 0.35));
    }
  });
  return { links: links.build(), band: band.build(), pads: pads.build(), tips: bar ? tips.build() : undefined, teeth: teeth.build(), holes: joined(holes) };
}

/** A track's plain shape: the whole loop, pads and all, `lift` off its belt. For its outline, and for the crowd. */
export function trackLoop(belt: Belt, wide: number, steps: number, lift = LINK + PAD * 0.7): THREE.BufferGeometry {
  const m = new Mesher();
  const half = wide / 2;
  const around = Array.from({ length: steps }, (_, k) => belt.at((k / steps) * belt.links * belt.pitch));
  const place = (at: BeltSpot, x: number) => new THREE.Vector3(x, at.y + at.out[1] * lift, at.z + at.out[0] * lift);
  const [mz, my] = [around.reduce((s, a) => s + a.z, 0) / steps, around.reduce((s, a) => s + a.y, 0) / steps];
  const rows = around.map((at) => {
    const n = new THREE.Vector3(0, at.out[1], at.out[0]);
    return [m.corner(place(at, -half), n, 1), m.corner(place(at, half), n, 1)];
  });
  for (let k = 0; k < steps; k++) {
    const [p, q] = [rows[k], rows[(k + 1) % steps]];
    m.tri(p[0], q[0], p[1]);
    m.tri(q[0], q[1], p[1]);
  }
  for (const s of [-1, 1]) {
    const n = new THREE.Vector3(s, 0, 0);
    const middle = m.corner(new THREE.Vector3(s * half, my, mz), n, 1);
    const rim = around.map((at) => m.corner(place(at, s * half), n, 1));
    for (let k = 0; k < steps; k++) m.tri(middle, rim[k], rim[(k + 1) % steps]);
  }
  return m.build();
}

/** A road wheel's rubber, and its dished steel face with a hub cap. */
const RUBBER_RING: readonly Rung[] = [[0.3, 1, 0.5], [0.9, 1, 1], [1, 0.95, 1], [1, 0.84, 1], [0.94, 0.8, 0.4]];
const DISH: readonly Rung[] = [[0.96, 0.84, 0.4], [1.02, 0.79, 1], [0.92, 0.72, 0.7], [0.84, 0.66, 0.6], [0.84, 0.44, 0.75], [1.05, 0.34, 0.9], [1.2, 0.28, 1], [1.22, 0.14, 1], [1.22, 0, 1]];
/** The steel plate that carries the driving wheel's teeth. */
const PLATE: readonly Rung[] = [[0.2, 0.98, 0.3], [1.02, 0.98, 0.9], [1.09, 0.93, 1], [1.09, 0.8, 1], [1.02, 0.76, 0.6], [1.02, 0.44, 0.75], [1.2, 0.34, 0.9], [1.34, 0.28, 1], [1.36, 0.14, 1], [1.36, 0, 1]];

/** The parts of a track's wheels that look the same however far round they've turned, which needn't move: where each is, its rubber and its steel. */
export function trackWheels(belt: Belt, wide: number, side: number, drive: number): Array<{ z: number; y: number; rubber?: THREE.BufferGeometry; steel: THREE.BufferGeometry }> {
  const h = (wide / 2) * WHEEL_FACE;
  const shape = (rungs: readonly Rung[], r: number, across: number, segments: number) => {
    const m = new Mesher();
    turn(m, rungs, r, across, segments);
    const g = m.build();
    if (side < 0) g.rotateY(Math.PI);
    return g;
  };
  return belt.wheels.map(({ z, y, r }, i) => (i === drive
    ? { z, y, steel: shape(PLATE, r - 0.02, wide / 2, 18) }
    : { z, y, rubber: shape(RUBBER_RING, r - 0.016, h, 16), steel: shape(DISH, r - 0.016, h, 14) }));
}

/** Shapes with the same attributes as one. */
function joined(shapes: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "open"]) {
    const parts = shapes.map((s) => s.attributes[name] as THREE.BufferAttribute);
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(parts.flatMap((a) => Array.from(a.array))), parts[0].itemSize));
  }
  let from = 0;
  g.setIndex(shapes.flatMap((s) => {
    const index = Array.from(s.index!.array, (i) => i + from);
    from += s.attributes.position.count;
    return index;
  }));
  return g;
}

/** Give a track's baked shape `now` the two poses it blends through, half a link on and a whole one: the same shape, moved. */
export function rolling(now: THREE.Mesh, half: THREE.Mesh, whole: THREE.Mesh, pitch: number): void {
  const geo = now.geometry;
  for (const name of ["position", "normal"] as const) geo.morphAttributes[name] = [half.geometry.attributes[name], whole.geometry.attributes[name]];
  geo.morphTargetsRelative = false;
  now.updateMorphTargets();
  now.userData.pitch = pitch;
}

/** Roll a track on so its belt has gone `travel` meters round it. False if it isn't one that rolls. */
export function rollTrack(track: THREE.Object3D, travel: number): boolean {
  const mesh = track.children.find((o) => o.userData.pitch !== undefined) as THREE.Mesh | undefined;
  if (!mesh?.morphTargetInfluences) return false;
  const pitch = mesh.userData.pitch as number;
  const t = (((travel / pitch) % 1) + 1) % 1;
  // A curve through the three poses, so a link goes round a wheel rather than cutting its corners.
  mesh.morphTargetInfluences[0] = 4 * t * (1 - t);
  mesh.morphTargetInfluences[1] = 2 * t * (t - 0.5);
  return true;
}
