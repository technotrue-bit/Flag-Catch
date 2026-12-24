/**
 * The shapes the Night Bat's bomber is made of that the toy box in critters.ts doesn't have: a tapered fuselage, a
 * wing panel with a proper airfoil, an arched canopy frame, and the bat-skin wingtip stretched over its fingers.
 * All are plain geometry with smooth normals (so their ink outline has no gaps), baked with the rest of the model.
 */
import * as THREE from "three";

/** One ring of a fuselage: how far along (z), its half width and half height, and the height of its middle. */
export type Ring = readonly [z: number, w: number, h: number, y: number];

function build(pos: number[], tri: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return g;
}

/** A smooth tube through `rings` (from the back forward), closed at both ends: a fuselage, a cowl, a turret. */
export function hullGeo(rings: readonly Ring[], around = 18): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri: number[] = [];
  for (const [z, w, h, y] of rings) {
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      pos.push(Math.cos(a) * w, y + Math.sin(a) * h, z);
    }
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < around; k++) {
      const a = i * around + k;
      const b = i * around + ((k + 1) % around);
      tri.push(a, b, a + around, b, b + around, a + around);
    }
  }
  const back = pos.length / 3;
  pos.push(0, rings[0][3], rings[0][0]);
  const last = rings[rings.length - 1];
  const front = back + 1;
  pos.push(0, last[3], last[0]);
  const top = (rings.length - 1) * around;
  for (let k = 0; k < around; k++) {
    tri.push(back, (k + 1) % around, k);
    tri.push(front, top + k, top + ((k + 1) % around));
  }
  return build(pos, tri);
}

/** One end of a wing panel: where its leading edge is, how far back it runs (chord) and how thick it is. */
export interface WingEnd {
  x: number;
  y: number;
  z: number;
  chord: number;
  thick: number;
}
/** An airfoil's outline, from the trailing edge over the top to the nose and back underneath: [share of chord, height]. */
const FOIL: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [0.7, 0.3], [0.4, 0.5], [0.15, 0.45], [0.03, 0.22], [0, 0], [0.03, -0.18], [0.15, -0.32], [0.4, -0.34], [0.7, -0.18],
];

/** A wing (or tail) panel between two ends. `upright` stands it up as a fin: its thickness goes across. */
export function panelGeo(a: WingEnd, b: WingEnd, upright = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri: number[] = [];
  const n = FOIL.length;
  for (const e of [a, b]) {
    for (const [c, t] of FOIL) {
      if (upright) pos.push(e.x + t * e.thick, e.y, e.z - c * e.chord);
      else pos.push(e.x, e.y + t * e.thick, e.z - c * e.chord);
    }
  }
  // Which way round the skin faces out depends on which way the panel runs.
  const flip = upright ? b.y > a.y : b.x < a.x;
  const face = (i: number, j: number, k: number) => (flip ? tri.push(i, k, j) : tri.push(i, j, k));
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n;
    face(k, n + k, q);
    face(q, n + k, n + q);
  }
  for (let k = 1; k + 1 < n; k++) {
    face(0, k, k + 1);
    face(n, n + k + 1, n + k);
  }
  return build(pos, tri);
}

type P3 = readonly [number, number, number];

/**
 * Where a wingtip's bones go, out from its hinge on the end of the metal wing (x out from the body, y up, z forward),
 * for the left wing: the wrist, the fingers' tips from the leading one back, and where the skin meets the wing's end
 * at the front and back.
 */
export const WING_BONES = {
  front: [0, 0.03, 0.3] as P3,
  back: [0, 0, -0.62] as P3,
  wrist: [0.6, 0.12, 0.42] as P3,
  tips: [
    [1.42, 0.02, 0.02],
    [1.16, -0.05, -0.66],
    [0.56, -0.05, -0.98],
  ] as readonly P3[],
};

/**
 * The bat skin of one wingtip, `side` 1 for the left (+x): stretched between its fingers, sagging a little between
 * them, with the back edge scooped out from tip to tip. Both faces, a skin's thickness apart.
 */
export function skinGeo(side: number, from = 0, to = 1, lift = 0): THREE.BufferGeometry {
  const { front, back, wrist, tips } = WING_BONES;
  const pos: number[] = [];
  const tri: number[] = [];
  const v = (p: P3, k: number, q: P3) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k] as const;
  const [N, M] = [6, 6];
  // Each stretch of skin fans out from the wrist between two bones.
  const spans: Array<readonly [P3, P3, number]> = [
    [tips[0], tips[1], 0.24],
    [tips[1], tips[2], 0.26],
    [tips[2], back, 0.24],
    [back, front, 0],
  ];
  for (const [p, q, scoop] of spans) {
    for (const face of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const edge = v(p, u, q);
        const arch = Math.sin(Math.PI * u);
        for (let j = 0; j <= M; j++) {
          const r = (from + (to - from) * (j / M)) * (1 - scoop * arch);
          const at = v(wrist, r, edge);
          const sag = 0.1 * arch * r;
          pos.push(at[0] * side, at[1] - sag + face * 0.012 + lift * face, at[2]);
        }
      }
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < M; j++) {
          const a = base + i * (M + 1) + j;
          const b = a + M + 1;
          // Up is out on the top face, down on the bottom one.
          if (face * side > 0) tri.push(a, a + 1, b, a + 1, b + 1, b);
          else tri.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  return build(pos, tri);
}

/** A thin round bar along `pts`: a canopy frame, an aerial. */
export function barGeo(pts: readonly P3[], r: number, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed);
  const g = new THREE.TubeGeometry(curve, Math.max(4, pts.length * 2), r, 5, closed);
  g.deleteAttribute("uv");
  return g;
}
