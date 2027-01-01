/**
 * The Dozer Mammoth's bulldozer: a yellow machine on two rolling tracks (see crawler.ts), each run up over a drive wheel
 * held high at the back, as a big bulldozer's are. An engine behind a slatted guard, with an exhaust stack and a grenade
 * launcher on its hood; an open seat with a guard arched over each drive wheel; a ripper's tooth behind; and in front a
 * curved blade on box arms and rams, out of which its wall folds up.
 *
 * Built of ride.ts's materials, and baked with the rest of the animal.
 */
import * as THREE from "three";
import { DARK_STEEL, METAL, block, farOnly, fine, finish, grille, lamp, part, rod } from "./critters";
import { type Crawler, crawlerWheels } from "./crawler";
import { IRON, LAMP, type P3, PAINT, RUBBER, SCRAPED, STEEL, type Slice, hull, loft, worn } from "./ride";
import { type Place, type Quad, type Spot, bent, cord, edge, knit, marks, pad, slabOn, span } from "./skinshape";
import { beltRound } from "./trackshape";
import { scuffed } from "./wear";
import { Mesher, type Rung, turn } from "./wheelshape";

const COLOR = { edge: "#7c889c", yellow: "#fab51c", worn: "#ffdc7e", black: "#23252e", frame: "#343742", steel: "#7c8390", grip: "#353842", olive: "#5f6b3a", seat: "#2a2c36", amber: "#ffb21f", vinyl: "#f2f6ff", seam: "#33270f" } as const;

/** Where things are on it (m): +x its left, +z ahead. */
export const DOZER = {
  /** Where the blade's arms hinge, and the middle of its wall's foot in that space: the wall grows up out of the blade. */
  blade: [0, 0.62, 0.3],
  top: [0, 0.3, 0.92],
  wing: [1.0, -0.6, 0.92],
  /** Half the blade's width, and the sizes of the wall's middle and of each wing. */
  half: 1.03,
  panel: [2.0, 1.76],
  side: [2.5, 2.64],
  /** The tip of its exhaust, and the launcher's mouth (sim's fireGrenade fires from there). */
  exhaust: [0.4, 1.88, 0.8],
  mouth: [-0.4, 1.62, 0.83],
} as const;

/** Its tracks: an idler at each end, the wheel that drives them held up high, and four rollers along the ground. */
export const DOZER_TRACKS: Crawler = {
  belt: beltRound([[0.77, 0.335, 9], [-0.48, 0.73, 11], [-1.08, 0.335, 9]], 32, [[-0.68, 0.226, 5], [-0.33, 0.226, 5], [0.02, 0.226, 5], [0.37, 0.226, 5]]),
  wide: 0.42, out: 0.8, drive: 1, bar: true, steel: "#6b7180", bars: "#454954", tips: "#aab1be", teeth: "#868d9a", face: COLOR.yellow,
};

/** It's worked hard: a little of its paint is gone all over, most along its edges. */
const USED = worn(0.05);

const near = (geo: THREE.BufferGeometry, color: string, soft: number) => fine(finish(part(geo, color, false), soft));
const painted = (geo: THREE.BufferGeometry, color: string, ink = true) => finish(part(geo, color, ink), color === COLOR.yellow ? USED : PAINT);
const cast = (geo: THREE.BufferGeometry, color: string) => finish(part(geo, color, true), IRON);

/** A shape turned round the line from `a` to `b`, `r` across from it: a ram, a pipe, a pin. */
function along(rungs: readonly Rung[], r: number, a: P3, b: P3, segments: number, color: string, soft: number): THREE.Mesh {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const way = to.clone().sub(from);
  const m = new Mesher();
  turn(m, rungs, r, way.length() / 2, segments);
  const mesh = fine(finish(part(m.build(), color, false), soft));
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), way.normalize());
  return mesh;
}
const TUBE: readonly Rung[] = [[-1, 0, 0.5], [-1, 0.86, 0.8], [-0.96, 1, 1], [0.96, 1, 1], [1, 0.86, 0.8], [1, 0, 0.6]];

/** A hydraulic ram from `a` to `b`: a painted barrel for most of it, a collar, and a bright rod. */
const ram = (a: P3, b: P3, r: number): THREE.Mesh[] => {
  const at = (t: number): P3 => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as unknown as P3;
  return [along(TUBE, r, a, at(0.62), 12, COLOR.black, PAINT), along(TUBE, r * 1.18, at(0.57), at(0.66), 12, DARK_STEEL, STEEL), along(TUBE, r * 0.52, at(0.6), b, 10, "#c3cad6", STEEL)];
};

/** Six-sided bolt heads, one at each of `spots`. */
function bolts(spots: readonly Spot[], r: number, high: number): THREE.BufferGeometry {
  const m = new Mesher();
  for (const { p, n } of spots) {
    const x = new THREE.Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
    const y = new THREE.Vector3().crossVectors(n, x);
    const ring = (size: number, lift: number) => Array.from({ length: 6 }, (_, k) => p.clone().addScaledVector(x, Math.cos((k * Math.PI) / 3) * size).addScaledVector(y, Math.sin((k * Math.PI) / 3) * size).addScaledVector(n, lift));
    const [foot, top] = [ring(r, 0), ring(r * 0.84, high)];
    for (let k = 0; k < 6; k++) {
      const j = (k + 1) % 6;
      m.face([foot[k], foot[j], top[j], top[k]], [0.4, 0.4, 1, 1], foot[k].clone().add(foot[j]).multiplyScalar(0.5).sub(p));
    }
    m.face([top[0], top[1], top[2], top[3]], [1, 1, 1, 1], n);
    m.face([top[3], top[4], top[5], top[0]], [1, 1, 1, 1], n);
  }
  return m.build();
}

/** A flat place facing along z (`way` 1 ahead, -1 back), or up, or to a side. */
const facing = (way: number, z: number): Place => (x, y) => ({ p: new THREE.Vector3(x, y, z), n: new THREE.Vector3(0, 0, way) });
/** Part of a place, `cx`, `cy` its middle and `hx`, `hy` half its size. */
const patch = (place: Place, cx: number, cy: number, hx: number, hy: number): Place => (u, v) => place(cx + u * hx, cy + v * hy);
/** A slice across a beam at `z`, `w` and `h` half its size: its corners are cut off, so each of its edges catches a line of light. */
const girder = (x: number, y: number, z: number, w: number, h: number, cut = 0.014): P3[] =>
  ([[w - cut, h], [w, h - cut], [w, cut - h], [w - cut, -h], [cut - w, -h], [-w, cut - h], [-w, h - cut], [cut - w, h]] as const).map(([a, b]) => [x + a, y + b, z] as const);
/** How far round a beam's cut corners its normals turn smoothly. */
const ROUND = 0.9;
/** Slanting warning stripes across a strip from `x0` to `x1`, `low` to `high`, each `wide` and as far apart; `skip` 1 for what's between them. */
const hazard = (x0: number, x1: number, low: number, high: number, wide: number, skip = 0): Quad[] => {
  const lean = high - low;
  const out: Quad[] = [];
  for (let x = x0 - lean - skip * wide; x < x1; x += wide * 2) {
    const cut = (v: number) => THREE.MathUtils.clamp(v, x0, x1);
    if (cut(x + wide + lean) - cut(x) < 0.01) continue;
    out.push([[cut(x), low], [cut(x + wide), low], [cut(x + wide + lean), high], [cut(x + lean), high]]);
  }
  return out;
};

/** The frame between its tracks, front to back. */
const FRAME: readonly Slice[] = [
  { z: 1.0, belly: 0.4, wide: 0.48, deck: 0.44, low: 0.34, line: 0.56, top: 0.8, crown: 0 },
  { z: 0.9, belly: 0.46, wide: 0.54, deck: 0.5, low: 0.28, line: 0.58, top: 0.85, crown: 0 },
  { z: -1.0, belly: 0.46, wide: 0.54, deck: 0.5, low: 0.28, line: 0.62, top: 0.87, crown: 0 },
  { z: -1.14, belly: 0.4, wide: 0.5, deck: 0.46, low: 0.38, line: 0.62, top: 0.82, crown: 0 },
];

/** The bulldozer for `team`: what's fixed goes on `body`; the blade, the panel that slides up out of it and its two wings come back to be moved. */
export function buildDozer(team: string, body: THREE.Group): { blade: THREE.Group; top: THREE.Group; wings: THREE.Group[] } {
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  /** A plate bolted on, its edges worn pale. */
  const plate = (place: Place, across: number, up: number, high: number, slope: number, puff = 0.18, color: string = COLOR.yellow) => {
    const s = slabOn(place, across, up, high, slope, puff);
    add(near(s.top, color, USED), near(s.sides, color === COLOR.yellow ? COLOR.worn : COLOR.steel, USED));
  };

  add(cast(hull(FRAME), COLOR.frame));

  // The hood, over the engine: a little lower at its nose, crowned across, its shoulders rolled over.
  const HOOD: ReadonlyArray<readonly [z: number, half: number, top: number]> = [[0.95, 0.4, 1.25], [0.93, 0.43, 1.28], [0.06, 0.46, 1.335], [0.03, 0.43, 1.32]];
  add(painted(loft(HOOD.map(([z, w, top]): P3[] => {
    const side = ([[w, 0.84], [w, top - 0.12], [w - 0.012, top - 0.075], [w - 0.045, top - 0.035], [w - 0.1, top - 0.01], [0.24, top + 0.012], [0.125, top + 0.022]] as const).map(([x, y]): P3 => [x, y, z]);
    return [...side, [0, top + 0.026, z], ...side.map(([x, y]): P3 => [-x, y, z]).reverse()];
  }), 0.5), COLOR.yellow));
  const hoodTop = (x: number, z: number, lift = 0): Spot => {
    const t = (0.93 - z) / 0.87;
    return { p: new THREE.Vector3(x, 1.28 + 0.055 * t + 0.026 - 0.032 * Math.abs(x) + lift, z), n: new THREE.Vector3(0, 1, 0.063).normalize() };
  };
  // The team's stripe down it, and the lid's seams.
  plate((u, v) => hoodTop(u * 0.125, 0.49 - v * 0.41), 1, 3, 0.014, 0.03, 0.1, team);
  // A heavy guard over the radiator, with slats across it.
  add(cast(loft([[0.93, 0.47, 0.245], [1.0, 0.47, 0.245], [1.025, 0.44, 0.215]].map(([z, w, h]): P3[] => [[w, 1.045 - h * 0.7, z], [w, 1.045 + h * 0.75, z], [w * 0.84, 1.045 + h, z], [-w * 0.84, 1.045 + h, z], [-w, 1.045 + h * 0.75, z], [-w, 1.045 - h * 0.7, z], [-w * 0.84, 1.045 - h * 0.95, z], [w * 0.84, 1.045 - h * 0.95, z]]), 0.4), COLOR.frame));
  add(...grille(0.37, 0.155, 1.05, 1.03, 1, 6, true));
  add(near(bolts([[-0.42, 0.88], [0.42, 0.88], [-0.42, 1.2], [0.42, 1.2]].map(([x, y]) => facing(1, 1.026)(x, y)), 0.02, 0.014), METAL, STEEL));
  for (const s of [-1, 1]) {
    const side: Place = (z, y) => {
      const t = (0.93 - z) / 0.87;
      return { p: new THREE.Vector3(s * (0.43 + 0.03 * t), y, z), n: new THREE.Vector3(s, 0, 0) };
    };
    // A door in each side of the hood, louvered.
    plate(patch(side, 0.49, 1.02, 0.35, 0.14), 3, 2, 0.016, 0.05);
    for (let k = 0; k < 6; k++) {
      const slot: Place = (a, b) => { const at = side(0.27 + k * 0.088 + a * 0.019 - b * 0.02, 1.02 + b * 0.085); return { p: at.p.addScaledVector(at.n, 0.019), n: at.n }; };
      add(near(pad(slot, 3, 10, 1, 0.06, 0.5), "#14171d", RUBBER));
    }
    add(near(bolts([[0.18, 0.92], [0.8, 0.92], [0.18, 1.12], [0.8, 1.12]].map(([z, y]) => { const at = side(z, y); return { p: at.p.addScaledVector(at.n, 0.016), n: at.n }; }), 0.016, 0.012), METAL, STEEL));
    // Work lights on brackets either side of the guard.
    add(...lamp("#fff1c4", 0.07, s * 0.545, 1.16, 0.9));
    add(finish(block(DARK_STEEL, 0.1, 0.05, 0.05, s * 0.49, 1.16, 0.88), STEEL));

    // The beam the track's wheels are held on, and a guard arched over the one that drives it, its edge striped.
    const beam = (w: number, z: number) => girder(s * 0.8, 0.4, z, 0.1 * w, 0.085 * w);
    add(near(loft([beam(0.7, 0.56), beam(1, 0.5), beam(1, -0.82), beam(0.7, -0.88)], ROUND), COLOR.yellow, USED));
    add(near(loft([[[0.72, 0.4, -0.2], [0.88, 0.4, -0.2], [0.88, 0.4, -0.76], [0.72, 0.4, -0.76]], [[0.74, 0.74, -0.38], [0.86, 0.74, -0.38], [0.86, 0.74, -0.58], [0.74, 0.74, -0.58]]].map((r) => r.map(([x, y, z]): P3 => [s * x, y, z])), 0.4), COLOR.frame, IRON));
    const arch = (a: number, x: number, lift = 0): Spot => {
      const n = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
      return { p: new THREE.Vector3(s * x, 0.72, -0.48).addScaledVector(n, 0.455 + lift), n };
    };
    const [from, to] = [0.5, 2.62];
    const round = (k: number) => from + (to - from) * k;
    const under = new Mesher();
    knit(under, span(0, 1, 9).map((k) => [0.5, 1.045].map((x) => { const at = arch(round(k), x, -0.006); return under.corner(at.p, at.n.negate(), 0.3); })));
    const rim = new Mesher();
    knit(rim, span(0, 1, 9).map((k) => [-0.03, 0.022].map((lift) => { const at = arch(round(k), 1.045, lift); return rim.corner(at.p, new THREE.Vector3(s, 0, 0), 1); })));
    add(near(under.build(), COLOR.frame, IRON), near(rim.build(), COLOR.worn, USED));
    for (const [a, b] of [[0, 0.325], [0.34, 0.66], [0.675, 1]]) plate((u, v) => arch(round((a + b) / 2 + ((b - a) / 2) * u), 0.775 + 0.265 * v), 4, 3, 0.022, 0.045, 0.14);
    add(near(marks(hazard(0, 1, 0.965, 1.03, 0.032), (k, x) => arch(round(k), x, 0.027), 1, 1), COLOR.black, PAINT));
    add(farOnly(painted(loft([0, 0.33, 0.67, 1].map((k): P3[] => [[0.5, 0], [1.045, 0], [1.045, 0.03], [0.5, 0.03]].map(([x, lift]) => arch(round(k), x, lift).p.toArray() as unknown as P3)), 0.5), COLOR.yellow, false)));
    add(...crawlerWheels(DOZER_TRACKS, s));
  }

  // The stack: a fat muffler in a slotted heat shield, a pipe and a flap that stands open at its tip.
  const [ex, ey, ez] = DOZER.exhaust;
  const upright = (rungs: readonly Rung[], r: number, low: number, high: number, segments: number, color: string, soft: number, x: number = ex, z: number = ez) => along(rungs, r, [x, low, z], [x, high, z], segments, color, soft);
  add(upright([[-1, 1, 0.5], [0, 0.9, 1], [1, 0.62, 1]], 0.13, 1.26, 1.33, 14, COLOR.black, PAINT));
  add(upright([[-1, 0.6, 0.5], [-0.86, 1, 0.9], [0.86, 1, 1], [1, 0.6, 1]], 0.105, 1.31, 1.6, 16, DARK_STEEL, STEEL));
  add(upright([[-1, 1, 0.6], [0.86, 1, 1], [0.9, 1.16, 1], [1, 1.14, 1], [0.98, 0.84, 0.5], [0.4, 0.8, 0.06], [0.4, 0, 0.03]], 0.066, 1.58, ey - 0.03, 14, "#8f96a3", STEEL));
  // (Hinged at the back of its rim.)
  const [fy, fz] = [ey + 0.035, ez - 0.04];
  add(along([[-1, 0, 1], [-1, 1, 1], [1, 1, 1], [1, 0, 1]], 0.078, [ex, fy - 0.004, fz + 0.007], [ex, fy + 0.004, fz - 0.007], 14, DARK_STEEL, STEEL));
  for (const a of [-1.1, -0.2, 0.7, 1.6]) {
    for (const y of [1.39, 1.455, 1.52]) {
      const slot: Place = (u, v) => {
        const n = new THREE.Vector3(Math.sin(a + u * 0.3), 0, Math.cos(a + u * 0.3));
        return { p: n.clone().multiplyScalar(0.107).add(new THREE.Vector3(ex, y + v * 0.014, ez)), n };
      };
      add(near(pad(slot, 3, 8, 1, 0.05, 0.4), "#14171d", RUBBER));
    }
  }
  add(farOnly(finish(part(new THREE.CylinderGeometry(0.085, 0.1, 0.58, 8).translate(ex, 1.55, ez), DARK_STEEL, false), STEEL)));

  // The launcher, cocked up and forward on the hood's other corner: a tube with a bore, on a mount, with a drum under it.
  const [mx, my, mz] = DOZER.mouth;
  add(along([[-1, 0, 0.5], [-1, 0.8, 0.8], [-0.94, 0.92, 1], [0.72, 0.92, 1], [0.76, 1.08, 1], [0.97, 1.08, 1], [1, 1, 1], [0.97, 0.72, 0.6], [0.2, 0.68, 0.05], [0.2, 0, 0.03]], 0.105, [mx, 1.37, 0.37], [mx, my + 0.01, mz + 0.02], 16, COLOR.olive, PAINT));
  add(along(TUBE, 0.085, [mx - 0.1, 1.4, 0.5], [mx + 0.1, 1.4, 0.5], 12, DARK_STEEL, STEEL));
  add(painted(loft([[0.28, 0.13], [0.3, 0.15], [0.58, 0.15], [0.6, 0.13]].map(([z, w]): P3[] => [[mx + w * 0.7, 1.3, z], [mx + w * 0.55, 1.38, z], [mx - w * 0.55, 1.38, z], [mx - w * 0.7, 1.3, z]]), 0.4), COLOR.black));
  // An amber beacon on the hood's back corner.
  add(upright([[-1, 1, 0.5], [0.5, 1, 1], [1, 0.8, 1]], 0.07, 1.32, 1.36, 12, COLOR.black, PAINT, -0.36, 0.14));
  add(fine(finish(part(new THREE.SphereGeometry(0.058, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.35, 1).translate(-0.36, 1.355, 0.14), COLOR.amber, false), LAMP)));

  // Where the Mammoth sits: a floor with strips to stand on, a seat with a stitched back, and two levers.
  add(near(marks([0, 1, 2, 3, 4, 5].map((k): Quad => [[-0.4, -0.005 - k * 0.042], [0.4, -0.005 - k * 0.042], [0.4, -0.03 - k * 0.042], [-0.4, -0.03 - k * 0.042]]), (x, z) => ({ p: new THREE.Vector3(x, 0.872, z), n: new THREE.Vector3(0, 1, 0) })), COLOR.grip, RUBBER));
  const cushion = (w: number, lows: readonly [number, number], z: readonly [number, number], tip: number): THREE.BufferGeometry => loft([0, 0.1, 0.9, 1].map((k): P3[] => {
    const grow = k === 0 || k === 1 ? 0.86 : 1;
    const y = lows[0] + (lows[1] - lows[0]) * k;
    return ([[1, 0.72], [0.8, 1], [-0.8, 1], [-1, 0.72], [-1, -0.72], [-0.8, -1], [0.8, -1], [1, -0.72]] as const).map(([a, b]) => [a * w * grow, y, (z[0] + z[1]) / 2 + (b * (z[1] - z[0]) * grow) / 2 - tip * k] as const);
  }), 0.9);
  add(finish(part(cushion(0.45, [0.86, 1.12], [-0.9, -0.12], 0), COLOR.seat), RUBBER));
  add(finish(part(cushion(0.45, [1.0, 1.62], [-1.0, -0.86], 0.06), COLOR.seat), RUBBER));
  add(finish(part(cord(bent([[0.47, 1.1, -0.98], [0.47, 1.66, -1.04], [-0.47, 1.66, -1.04], [-0.47, 1.1, -0.98]], [0, 0.1, 1], 0.1), 0.035, 8), COLOR.yellow, false), PAINT));
  for (const s of [-1, 1]) {
    add(finish(rod(METAL, 0.026, [s * 0.3, 0.86, 0.0], [s * 0.34, 1.3, 0.12]), STEEL));
    add(along([[-1, 0.8, 0.6], [-0.6, 1, 1], [0.4, 1, 1], [1, 0.5, 1], [1, 0, 1]], 0.05, [s * 0.337, 1.27, 0.113], [s * 0.346, 1.37, 0.14], 10, "#e8455b", PAINT));
    add(along([[-1, 1, 0.6], [0.4, 0.7, 1], [1, 0.4, 1]], 0.055, [s * 0.3, 0.86, 0], [s * 0.307, 0.93, 0.02], 10, COLOR.seat, RUBBER));
  }

  // The ripper: a beam on two arms and two rams, and a curved shank with a worn steel point.
  const arm = (x: number): P3[][] => [[-1.08, 0.52, 0.09], [-1.4, 0.5, 0.07]].map(([z, y, h]) => girder(x, y, z, 0.05, h));
  for (const s of [-1, 1]) {
    add(near(loft(arm(s * 0.3), ROUND), COLOR.yellow, USED));
    add(...ram([s * 0.17, 0.8, -1.1], [s * 0.17, 0.62, -1.43], 0.045));
  }
  add(painted(loft([[-0.46, 0.8], [-0.43, 1], [0.43, 1], [0.46, 0.8]].map(([x, k]): P3[] => ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([a, b]) => [x, 0.53 + a * 0.085 * k, -1.46 + b * 0.075 * k] as const)), 0.5), COLOR.yellow));
  add(near(marks(hazard(-0.43, 0.43, -0.07, 0.07, 0.07), (x, y) => ({ p: new THREE.Vector3(-x, 0.53 + y, -1.538), n: new THREE.Vector3(0, 0, -1) })), COLOR.black, PAINT));
  const shank = ([[0.68, -1.44, 0.075], [0.45, -1.48, 0.075], [0.24, -1.475, 0.06], [0.1, -1.42, 0.045], [0.035, -1.35, 0.012]] as const).map(([y, z, d]): P3[] => [[0.035, y, z + d], [0.035, y, z - d], [-0.035, y, z - d], [-0.035, y, z + d]]);
  add(finish(part(loft(shank.slice(0, 4), 0.9), COLOR.steel, false), STEEL), finish(part(loft(shank.slice(3), 0.9), "#b7bec9", false), STEEL));
  for (const s of [-1, 1]) add(...lamp("#ff3b3b", 0.05, s * 0.4, 0.74, -1.15, true));
  // What its rivals see of it, and its driver: a plate in the team's color on the back of the seat, over a yellow tank
  // with a filler cap.
  const rear = (x: number, y: number): Spot => ({ p: new THREE.Vector3(-x, y, -1.0 - 0.097 * (y - 1.0)), n: new THREE.Vector3(0, -0.097, -1).normalize() });
  plate(patch(rear, 0, 1.38, 0.35, 0.2), 3, 3, 0.02, 0.06, 0.2, team);
  add(near(bolts([-1, 1].flatMap((a) => [-1, 1].map((b) => { const at = rear(a * 0.29, 1.38 + b * 0.14); return { p: at.p.addScaledVector(at.n, 0.02), n: at.n }; })), 0.02, 0.014), METAL, STEEL));
  add(painted(loft([[-0.44, 0.9], [-0.42, 1], [0.42, 1], [0.44, 0.9]].map(([x, k]): P3[] => ([[1.09, -1.02], [1.09, -1.1], [1.05, -1.14], [0.88, -1.14], [0.86, -1.02]] as const).map(([y, z]) => [x, 0.97 + (y - 0.97) * k, z] as const)), 0.5), COLOR.yellow));
  add(along([[-1, 1, 0.5], [0.2, 1, 1], [0.6, 0.9, 1], [1, 0.7, 1], [1, 0, 1]], 0.05, [0.24, 1.085, -1.07], [0.24, 1.125, -1.07], 12, COLOR.black, PAINT));

  const blade = new THREE.Group();
  blade.position.set(...DOZER.blade);
  moldboard(team, blade);
  const top = new THREE.Group();
  top.position.set(...DOZER.top);
  const [pw, ph] = DOZER.panel;
  wall(team, top, 0, pw, ph, 2, true);
  blade.add(top);
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group();
    const [x, y, z] = DOZER.wing;
    w.position.set(s * x, y, z);
    const [ww, wh] = DOZER.side;
    wall(team, w, (s * ww) / 2, ww, wh, 3, false);
    blade.add(w);
    return w;
  });
  body.add(blade);
  return { blade, top, wings };
}

/** MAMMOTH, in slanted strokes: one letter's height is 1, and it's `wide` from end to end. */
const NAME: { strokes: readonly Quad[]; wide: number } = (() => {
  const bar = (x0: number, y0: number, x1: number, y1: number): Quad => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const sides = (low: number, high: number) => [bar(0, low, 0.2, high), bar(0.5, low, 0.7, high)];
  const M = [bar(0, 0, 0.2, 1), bar(0.66, 0, 0.86, 1), [[0.2, 0.62], [0.43, 0.24], [0.43, 0.58], [0.2, 1]], [[0.43, 0.24], [0.66, 0.62], [0.66, 1], [0.43, 0.58]]] as const;
  const cap: Quad = [[0, 0.83], [0.7, 0.83], [0.57, 1], [0.13, 1]];
  const letters: ReadonlyArray<readonly [number, readonly Quad[]]> = [
    [0.86, M], [0.7, [...sides(0, 0.83), cap, bar(0.2, 0.33, 0.5, 0.5)]], [0.86, M], [0.86, M],
    [0.7, [...sides(0.17, 0.83), cap, [[0.13, 0], [0.57, 0], [0.7, 0.17], [0, 0.17]]]], [0.66, [bar(0, 0.82, 0.66, 1), bar(0.23, 0, 0.43, 0.82)]], [0.7, [...sides(0, 1), bar(0.2, 0.41, 0.5, 0.59)]],
  ];
  const strokes: Quad[] = [];
  let x = 0;
  for (const [w, quads] of letters) {
    for (const q of quads) strokes.push(q.map(([a, b]) => [x + a + 0.16 * b, b] as const) as unknown as Quad);
    x += w + 0.15;
  }
  return { strokes, wide: x - 0.15 + 0.16 };
})();

/** The moldboard's curve, from its foot up: how high, and how far ahead its face is there. It leans back all the way up to its lip, so it holds the horizon across its middle. */
const CURVE: ReadonlyArray<readonly [y: number, z: number]> = [[-0.5, 1.115], [-0.42, 1.06], [-0.3, 1.004], [-0.17, 0.963], [-0.04, 0.938], [0.08, 0.928], [0.2, 0.93], [0.3, 0.944], [0.35, 0.957]];
/** A place on the blade's face, `y` up it. */
const face = (x: number, y: number, lift = 0): Spot => {
  const i = THREE.MathUtils.clamp(CURVE.findIndex(([at]) => at >= y), 1, CURVE.length - 1);
  const [[y0, z0], [y1, z1]] = [CURVE[i - 1], CURVE[i]];
  const slope = (k: number) => {
    const [a, b] = [CURVE[Math.max(0, k - 1)], CURVE[Math.min(CURVE.length - 1, k + 1)]];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const t = (y - y0) / (y1 - y0);
  const n = new THREE.Vector3(0, -(slope(i - 1) + (slope(i) - slope(i - 1)) * t), 1).normalize();
  return { p: new THREE.Vector3(x, y, z0 + (z1 - z0) * t).addScaledVector(n, lift), n };
};

/** A plate on the blade, its middle at `cx`, pressed rather than flat: it rolls away at its sides and leans back at its top and its foot, so each of those holds a band of sky. */
function pressed(plate: THREE.BufferGeometry, cx: number): THREE.BufferGeometry {
  const { position, normal } = plate.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const [s, t] = [(position.getX(i) - cx) / 0.325, (position.getY(i) - 0.06) / 0.255];
    n.fromBufferAttribute(normal as THREE.BufferAttribute, i);
    n.x += 0.3 * s ** 3;
    n.y += t > 0 ? 0.34 * t ** 3 : 0.24 * t * t;
    n.normalize().toArray(normal.array, i * 3);
  }
  return plate;
}

/** The blade itself: a curved face with a steel edge bolted along its foot and a steel bit at each end, stiffened behind, on two box arms and two rams. */
function moldboard(team: string, blade: THREE.Group): void {
  const add = (...m: THREE.Object3D[]) => blade.add(...m);
  const H = DOZER.half;
  const thick = 0.075;
  // The paint is whole along the top and scraped away toward the foot, in the middle most, where the dirt goes up it.
  const scrape = (geo: THREE.BufferGeometry) => scuffed(geo, (x, y) => 0.05 + THREE.MathUtils.clamp((-0.06 - y) / 0.38, 0, 1) ** 1.2 * (0.85 - 0.25 * (x / H) ** 2));
  const shape = (x: number): P3[] => [...CURVE.map(([y, z]): P3 => [x, y, z]), ...[...CURVE].reverse().map(([y, z]): P3 => [x, y, z - thick])];
  add(painted(scrape(loft([shape(-H), shape(0), shape(H)], 0.6)), COLOR.yellow));
  add(near(cord([-H, H].map((x) => ({ p: new THREE.Vector3(x, 0.352, 0.925), n: new THREE.Vector3(0, 1, 0) })), 0.042, 12), COLOR.yellow, USED));
  add(near(marks([[-0.35, -0.322], [0.322, 0.35], [-1.006, -0.99], [0.99, 1.006]].map(([a, b]): Quad => [[a, -0.19], [b, -0.19], [b, 0.31], [a, 0.31]]), (x, y) => face(x, y, 0.003), 1, 6), COLOR.seam, IRON));
  // Three plates on its face with worn edges, the team's band across them, stripes along the foot.
  for (const k of [-1, 0, 1]) {
    const s = slabOn((u, v) => face(k * 0.672 + u * 0.325, 0.06 + v * 0.255), 5, 9, 0.02, 0.05, 0);
    add(near(scrape(pressed(s.top, k * 0.672)), COLOR.yellow, PAINT), near(scrape(s.sides), COLOR.worn, PAINT));
  }
  add(finish(part(marks([-1, 0, 1].map((k): Quad => [[k * 0.672 - 0.31, 0.04], [k * 0.672 + 0.31, 0.04], [k * 0.672 + 0.31, 0.19], [k * 0.672 - 0.31, 0.19]]), (x, y) => face(x, y, 0.025), 1, 2), team, false), USED));
  // Its name on the middle one, cut from vinyl.
  const tall = 0.092;
  add(near(marks(NAME.strokes, (x, y) => face((x - NAME.wide / 2) * tall, 0.115 + (y - 0.5) * tall, 0.027), 1, 1), COLOR.vinyl, 0));
  for (const [skip, color] of [[0, COLOR.black], [1, COLOR.yellow]] as const) add(near(scrape(marks(hazard(-H + 0.02, H - 0.02, -0.37, -0.225, 0.1, skip), (x, y) => face(x, y, 0.005), 1, 3)), color, PAINT));
  add(near(bolts([-1, 0, 1].flatMap((k) => [-1, 1].flatMap((s) => [-0.14, 0.27].map((y) => face(k * 0.672 + s * 0.285, y, 0.02)))), 0.021, 0.014), METAL, STEEL));
  // The cutting edge, in three lengths, and a bit that wraps round each corner, wider at its foot.
  const steel = (w: number, x: number, low: number, high: number): THREE.BufferGeometry => loft([-1, -0.98, 0.98, 1].map((a): P3[] => {
    const k = Math.abs(a) === 1 ? 0.8 : 1;
    const [y, h] = [(low + high) / 2, ((high - low) / 2) * k];
    return [[x + a * w, y + h, 1.076], [x + a * w, y + h * 0.86, 1.096], [x + a * w, y - h * 0.66, 1.146], [x + a * w, y - h * 0.94, 1.142], [x + a * w, y - h, 1.124], [x + a * w, y - h, 1.03], [x + a * w, y + h, 0.985]];
  }), 0.4);
  add(...[-1, 0, 1].map((k) => finish(part(steel(0.303, k * 0.61, -0.6, -0.4), COLOR.edge), SCRAPED)));
  add(near(loft([-0.9, 0.9].map((x): P3[] => [[x, -0.41, 1.06], [x, -0.58, 1.095], [x, -0.58, 1.03], [x, -0.41, 1.0]]), 0.4), COLOR.frame, IRON));
  add(near(bolts(span(-0.84, 0.84, 9).map((x) => ({ p: new THREE.Vector3(x, -0.47, 1.1155), n: new THREE.Vector3(0, 0.33, 1).normalize() })), 0.022, 0.014), DARK_STEEL, STEEL));
  for (const s of [-1, 1]) {
    const wide = (v: number) => 0.055 + 0.035 * (1 - v) ** 2;
    const bit = slabOn((u, v) => face(s * (H - wide(v)) + s * u * wide(v), -0.345 + v * 0.265, 0.012), 2, 6, 0.032, 0.07, 0.12);
    add(near(bit.top, COLOR.edge, SCRAPED), near(bit.sides, "#a4acb9", STEEL));
    add(near(bolts([-0.5, -0.34, -0.18].map((y) => face(s * (H - 0.055), y, 0.043)), 0.02, 0.014), DARK_STEEL, STEEL));
    // A plate closing off its end, standing a little proud of the face all the way up.
    const end = (x: number, by: number): P3[] => {
      const rim = [[-0.6, 1.16], ...CURVE, [0.375, 0.966]];
      return [...rim.map(([y, z]): P3 => [x, y + (y < -0.55 ? by : y > 0.37 ? -by : 0), z + 0.03 - by]), ...[...rim].reverse().map(([y, z]): P3 => [x, y + (y < -0.55 ? by : y > 0.37 ? -by : 0), z - thick - 0.02 + by])];
    };
    const plate = loft([end(s * (H - 0.022), 0.012), end(s * (H - 0.01), 0), end(s * (H + 0.018), 0), end(s * (H + 0.03), 0.012)], ROUND);
    add(finish(part(scrape(plate), COLOR.yellow), PAINT));
    // A box arm down the outside of the track, a brace from it up to the blade, and a ram from beside the engine.
    add(painted(loft([girder(s * 1.085, -0.27, -0.34, 0.035, 0.06), girder(s * 1.085, -0.27, -0.3, 0.045, 0.08), girder(s * 1.085, -0.31, 0.7, 0.045, 0.08), girder(s * 1.0, -0.3, 0.93, 0.05, 0.1)], ROUND), COLOR.yellow));
    add(along(TUBE, 0.06, [s * 1.03, -0.27, -0.24], [s * 1.145, -0.27, -0.24], 12, DARK_STEEL, STEEL));
    add(fine(finish(rod(METAL, 0.035, [s * 1.07, -0.27, 0.4], [s * 0.96, 0.12, 0.86]), STEEL)));
    add(...ram([s * 0.5, 0.42, 0.42], [s * 0.5, 0.06, 0.86], 0.055));
    add(near(loft([[0.33, 0.9, 0.095], [-0.1, 0.89, 0.1], [-0.42, 0.99, 0.13]].map(([y, z, d]): P3[] => [[s * 0.5 + 0.03, y, z], [s * 0.5 - 0.03, y, z], [s * 0.5 - 0.03, y, z - d], [s * 0.5 + 0.03, y, z - d]]), 0.4), COLOR.black, PAINT));
  }
  // (Between the tracks, which come right up behind it.)
  add(near(loft([-0.56, 0.56].map((x): P3[] => [[x, -0.1, 0.88], [x, -0.1, 0.8], [x, -0.24, 0.82], [x, -0.24, 0.9]]), 0.4), COLOR.black, PAINT));
}

/**
 * Part of the wall it raises: a dark steel frame `w` across and `h` high, its foot at the group's own, its middle `cx`
 * across, with armor plates bolted on both its faces, `cols` of them side by side, a band in the team's color and
 * warning stripes along the top. Each grows from its hinge (scale 0 to 1, see main.ts), so it's hidden away inside the
 * blade when down. The hits on it are drawn a little way off its faces (WALL in bladeface.ts).
 */
function wall(team: string, g: THREE.Group, cx: number, w: number, h: number, cols: number, slit: boolean): void {
  const frame = (grow: number): THREE.BufferGeometry => loft([-1, 1].map((a): P3[] => {
    const x = cx + a * (w / 2) * grow;
    return [[x, h, 0.03], [x, h - 0.03, 0.05], [x, 0, 0.05], [x, 0, -0.05], [x, h - 0.03, -0.05], [x, h, -0.03]];
  }), 0.4);
  const under = finish(part(frame(1), COLOR.frame), IRON);
  g.add(fine(under), farOnly(painted(frame(1), COLOR.yellow, false)));
  const near0 = (geo: THREE.BufferGeometry, color: string, soft: number) => g.add(near(geo, color, soft));
  const pitch = (w - 0.12) / cols;
  for (const way of [1, -1]) {
    const at = facing(way, way * 0.05);
    for (let k = 0; k < cols; k++) {
      const x = cx - w / 2 + 0.06 + pitch * (k + 0.5);
      const rows = [[0.05, h * 0.5 - 0.012], [h * 0.5 + 0.012, h - 0.2]];
      for (const [low, high] of rows) {
        const s = slabOn(patch(at, x, (low + high) / 2, pitch / 2 - 0.014, (high - low) / 2), 3, 3, 0.022, 0.035, 0.16);
        near0(s.top, COLOR.yellow, USED);
        near0(s.sides, COLOR.worn, USED);
        if (way > 0) near0(bolts([-1, 1].flatMap((a) => [-1, 1].map((b) => { const p = at(x + a * (pitch / 2 - 0.09), (low + high) / 2 + b * ((high - low) / 2 - 0.08)); return { p: p.p.add(new THREE.Vector3(0, 0, 0.022)), n: p.n }; })), 0.024, 0.016), METAL, STEEL);
      }
      // (A strip of the band for each plate, so it goes over the gaps between them as paint would.)
      const band: Quad = [[x - pitch / 2 + 0.04, h * 0.62], [x + pitch / 2 - 0.04, h * 0.62], [x + pitch / 2 - 0.04, h * 0.62 + 0.18], [x - pitch / 2 + 0.04, h * 0.62 + 0.18]];
      near0(marks([band], (a, b) => { const p = at(a, b); return { p: p.p.add(new THREE.Vector3(0, 0, way * 0.026)), n: p.n }; }), team, PAINT);
    }
    near0(marks(hazard(cx - w / 2 + 0.03, cx + w / 2 - 0.03, h - 0.17, h - 0.04, 0.13), (a, b) => { const p = at(a, b); return { p: p.p.add(new THREE.Vector3(0, 0, way * 0.004)), n: p.n }; }), COLOR.yellow, PAINT);
  }
  // A slit to look out of.
  if (slit) {
    const at = facing(1, 0.05);
    const hole: Place = (u, v) => { const p = at(cx + u * 0.42, h * 0.5 + 0.11 + v * 0.045); return { p: p.p.add(new THREE.Vector3(0, 0, 0.026)), n: p.n }; };
    near0(pad(hole, 5, 16, 1, 0.05, 0.3), "#14171d", RUBBER);
    near0(cord(edge(hole, 5, 16), 0.014, 5, true), METAL, STEEL);
  }
  g.add(farOnly(finish(part(new THREE.BoxGeometry(w * 0.9, 0.18, 0.13).translate(cx, h * 0.62 + 0.09, 0), team, false), PAINT)));
}
