/**
 * What the Shark Carrier's bite does to the sea: water running off its bow as the jaws come up, a wave peeling off both
 * sides of it as it lunges, and as they snap shut a crown of water standing up round them with drops flying out of it, and
 * confetti if somebody was in them. (The ship's own moves are in bitelook.ts.)
 *
 * It's big and close to you, and a big battle keeps the pools other splashes come out of full, so it has its own: a few
 * drawn shapes, thrown up and let fall, a batch of drops and one of confetti. Nothing of it is drawn but while there's a bite.
 */
import * as THREE from "three";
import { BITE } from "./bite";
import { type BiteLook, CLAMP } from "./bitelook";
import { SEA_Y } from "./terrain";

/** Where the ship is drawn: its middle, and the way its bow points. */
interface At {
  x: number;
  z: number;
  h: number;
}

/** The most there can be of each at once: crowns, bow waves and drops. */
const CROWNS = 6;
const WAVES = 3;
const DROPS = 256;
const BITS = 160;
/** Confetti for each rider in the jaws, and its colors. */
const A_RIDER = 70;
const PAPER = ["#ff6b9a", "#ffd166", "#46b4e8", "#7ee36b", "#b3a9ff", "#ffffff"].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color("#ffffff");
const DEEP = new THREE.Color("#86d9ec");
const UP = new THREE.Vector3(0, 1, 0);
const rand = Math.random;
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
/** The same number from 0 to 1 for `i` every time. */
const hash = (i: number): number => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** How big something at `p` is drawn, seen from `lens`: full size from `full` meters on, and less and less nearer than that. */
const small = (p: { x: number; y: number; z: number }, full: number, lens?: THREE.Vector3): number => (lens ? Math.min(1, Math.hypot(p.x - lens.x, p.y - lens.y, p.z - lens.z) / full) ** 1.4 : 1);

/** Collects a shape's points, each with how white (0 to 1) and how solid it is, and its triangles. */
class Sheet {
  private at: number[] = [];
  private paint: number[] = [];
  private index: number[] = [];
  private color = new THREE.Color();

  point(x: number, y: number, z: number, white: number, solid: number): number {
    this.at.push(x, y, z);
    this.color.copy(DEEP).lerp(WHITE, clamp01(white));
    this.paint.push(this.color.r, this.color.g, this.color.b, solid);
    return this.at.length / 3 - 1;
  }

  /** `rows` lines of `across` points each, given by `at(row, i)` from the first point on, joined up. */
  join(first: number, rows: number, across: number): void {
    for (let r = 0; r + 1 < rows; r++) {
      for (let i = 0; i + 1 < across; i++) {
        const a = first + r * across + i;
        this.index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
      }
    }
  }

  /** A drop hanging in the air (it's drawn taller than it's wide, as the crown is). */
  ball(x: number, y: number, z: number, r: number): void {
    const ACROSS = 7;
    const ROWS = 5;
    let first = -1;
    for (let j = 0; j < ROWS; j++) {
      const b = (j / (ROWS - 1) - 0.5) * Math.PI;
      for (let i = 0; i < ACROSS; i++) {
        const a = (i / (ACROSS - 1)) * Math.PI * 2;
        const p = this.point(x + Math.sin(a) * Math.cos(b) * r, y + Math.sin(b) * r * 0.75, z + Math.cos(a) * Math.cos(b) * r, 0.8 + 0.4 * Math.sin(b), 1);
        if (first < 0) first = p;
      }
    }
    this.join(first, ROWS, ACROSS);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.paint, 4));
    g.setIndex(this.index);
    return g;
  }
}

/**
 * A crown of water, a meter across at the foot and about one tall: a wall of it with jets standing up out of its edge, each
 * with drops coming off the tip, in a patch of foam. It's tallest ahead (+z) and gone at the sides and behind, so from the
 * side you still see what it stands up round.
 */
export function crownGeo(): THREE.BufferGeometry {
  const s = new Sheet();
  const JETS = 15;
  const jets = Array.from({ length: JETS }, (_, i) => ({ a: ((i + 0.6 * (hash(i) - 0.5)) / JETS) * Math.PI * 2, tall: 0.62 + 0.5 * hash(i + 40), wide: 0.1 + 0.06 * hash(i + 80) }));
  const front = (a: number): number => 0.36 + 0.64 * Math.max(0, Math.cos(a)) ** 0.8;
  const edge = (a: number): number => Math.max(0.3, ...jets.map((j) => 0.3 + (j.tall - 0.3) * Math.exp(-((Math.abs(Math.atan2(Math.sin(a - j.a), Math.cos(a - j.a))) / j.wide) ** 1.4))));
  // (The higher it is, the farther out it leans.)
  const lean = (y: number): number => 1 + 0.62 * Math.max(0, y) ** 1.35;
  const ROUND = 97;
  const ROWS = 7;
  let first = -1;
  for (let r = 0; r < ROWS; r++) {
    const v = r / (ROWS - 1);
    for (let i = 0; i < ROUND; i++) {
      const a = (i / (ROUND - 1)) * Math.PI * 2;
      const jet = (edge(a) - 0.3) / 0.8;
      const y = edge(a) * front(a) * (1.6 * v - 0.6 * v * v);
      const rad = lean(y) + 0.05 * jet * (1 - v);
      const p = s.point(Math.sin(a) * rad, y, Math.cos(a) * rad, 0.1 + 0.75 * v + 0.45 * jet, (0.74 + 0.24 * v) * ease(Math.cos(a) / 0.4));
      if (first < 0) first = p;
    }
  }
  s.join(first, ROWS, ROUND);
  for (const [i, j] of jets.entries()) {
    const top = j.tall * front(j.a);
    // (Off a low one at the side they'd stand too close together.)
    for (let k = 0; k < 3 && front(j.a) > 0.5; k++) {
      const y = top * (1.02 + 0.17 * k);
      const a = j.a + 0.05 * (hash(i * 7 + k) - 0.5);
      s.ball(Math.sin(a) * lean(y), y, Math.cos(a) * lean(y), (0.062 - 0.015 * k) * (0.75 + 0.6 * hash(i * 5 + k)));
    }
  }
  // The foam it stands in: solid at the foot, ragged and gone at the edge.
  const RIM = 41;
  const foot: Array<readonly [number, number]> = [[0, 0.8], [0.95, 0.95], [1.45, 0.7], [1.95, 0]];
  first = -1;
  foot.forEach(([rad, solid], r) => {
    for (let i = 0; i < RIM; i++) {
      const a = (i / (RIM - 1)) * Math.PI * 2;
      const rag = 1 + (r > 1 ? 0.22 * (hash((i % (RIM - 1)) + r * 50) - 0.5) : 0);
      const p = s.point(Math.sin(a) * rad * rag, 0.02, Math.cos(a) * rad * rag, 0.8, solid);
      if (first < 0) first = p;
    }
  });
  s.join(first, foot.length, RIM);
  return s.build();
}

/** A wave peeling off both sides of a bow, in meters: the stem at the middle, +z ahead. */
export function waveGeo(): THREE.BufferGeometry {
  const s = new Sheet();
  const ALONG = 15;
  const ROWS = 6;
  for (const side of [-1, 1]) {
    let first = -1;
    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      for (let i = 0; i < ALONG; i++) {
        const u = i / (ALONG - 1);
        const top = 1.75 * Math.sin(Math.PI * Math.min(1, 0.04 + u * 0.98)) ** 0.9 * (1 - 0.4 * u);
        const rag = 1 + v * v * 0.4 * (hash(i * 3 + (side > 0 ? 7 : 0)) - 0.5);
        const out = 0.1 + 1.55 * u ** 0.75 + (0.35 + 1.5 * u) * v ** 1.8 * 1.25;
        // (Gone by the time it's run down to nothing, or its tail is a hard corner lying on the sea.)
        const p = s.point(side * out, top * rag * (1.55 * v - 0.55 * v * v), 0.7 - 5.6 * u - 0.5 * v, 0.1 + 1.1 * v, (0.7 + 0.28 * v) * (1 - ease((u - 0.3) / 0.62)));
        if (first < 0) first = p;
      }
    }
    s.join(first, ROWS, ALONG);
  }
  return s.build();
}

interface Crown {
  mesh: THREE.Mesh;
  /** Seconds into it and how long it stands; its foot's radius and its height, in meters. */
  t: number;
  life: number;
  wide: number;
  tall: number;
}

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
}

/** A bit of confetti: it turns over as it falls, `turn` its own way of it. */
interface Bit extends Drop {
  life: number;
  turn: number;
  color: number;
}

export class BiteSplash {
  /** The scene's light on the water: set it once a frame. */
  readonly light = new THREE.Color(1, 1, 1);
  private paint = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide });
  private crowns: Crown[] = [];
  private waves: Array<{ mesh: THREE.Mesh; of: BiteLook | null; seen: boolean }> = [];
  private drops: Drop[] = [];
  private batch: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private bits: Bit[] = [];
  private paper: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** What jaws that have just shut are about to throw up, and in how long (s). */
  private due: Array<{ t: number; run: () => void }> = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private dir = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    // (All made now, so the shader warm-up covers them.)
    const crown = crownGeo();
    const wave = waveGeo();
    const add = (geo: THREE.BufferGeometry, paint: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, paint);
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      return mesh;
    };
    // (Each crown fades on its own.)
    for (let i = 0; i < CROWNS; i++) this.crowns.push({ mesh: add(crown, this.paint.clone()), t: 1, life: 0, wide: 1, tall: 1 });
    for (let i = 0; i < WAVES; i++) this.waves.push({ mesh: add(wave, this.paint), of: null, seen: false });
    const ball = new THREE.SphereGeometry(1, 8, 6);
    const up = ball.getAttribute("position");
    const tint: number[] = [];
    for (let i = 0; i < up.count; i++) {
      this.color.copy(DEEP).lerp(WHITE, clamp01(0.75 + up.getY(i) * 0.6));
      tint.push(this.color.r, this.color.g, this.color.b);
    }
    ball.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    this.batch = new THREE.InstancedMesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true }), DROPS);
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.62), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), BITS);
    // (Colors from the start: adding them later changes the shader, and building one mid match stalls a phone.)
    this.paper.setColorAt(0, PAPER[0]);
    for (const batch of [this.batch, this.paper]) {
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.count = 0;
      batch.frustumCulled = false;
      scene.add(batch);
    }
  }

  /** A drop at `along` the ship and `side` to its left, `up` over the water, thrown `vf` ahead, `vs` to the left and `vu` up. */
  private fling(at: At, along: number, side: number, up: number, vf: number, vs: number, vu: number, size: number): void {
    if (this.drops.length >= DROPS) return;
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    this.drops.push({ x: at.x + s * along + c * side, y: SEA_Y + up, z: at.z + c * along - s * side, vx: s * vf + c * vs, vy: vu, vz: c * vf - s * vs, size: size * (0.5 + 1.1 * rand() ** 2) });
  }

  private stand(x: number, z: number, h: number, wide: number, tall: number, life: number): void {
    // (With none free, the one nearest its end makes way.)
    const c = this.crowns.reduce((a, b) => (b.t / (b.life || 1e-3) > a.t / (a.life || 1e-3) ? b : a));
    c.t = 0;
    c.life = life;
    c.wide = wide;
    c.tall = tall;
    c.mesh.position.set(x, SEA_Y + 0.02, z);
    c.mesh.rotation.y = h + (rand() - 0.5) * 0.5;
  }

  /** Each frame of a bite, `amount` 0 to 1 by how much there should be of it. */
  frame(b: BiteLook, at: At, dt: number, amount: number): void {
    if (amount <= 0.02) return;
    const some = (rate: number): number => {
      const n = rate * amount * dt;
      return Math.floor(n) + (rand() < n % 1 ? 1 : 0);
    };
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    if (b.shut < 0 && b.t < BITE.gape + 0.05) {
      // Up it bursts, and the sea runs off its teeth.
      if (b.t - dt < 0.05 && b.t >= 0.05) this.stand(at.x + s * 4.6, at.z + c * 4.6, at.h, 1.5 + 0.5 * amount, 1.7 * amount, 0.55);
      for (let n = some(95); n > 0; n--) {
        const side = rand() < 0.5 ? -1 : 1;
        this.fling(at, 3.4 + rand() * 2.9, side * (0.3 + rand() * 1.2), 1 + rand() * 2.4, 0.3, side * (0.3 + rand() * 1.1), rand() * 1.2, 0.1);
      }
    }
    // And away: the wave comes up with the ship's way, and goes down again once the jaws are shut.
    const wave = b.shut < 0 ? ease((b.t - BITE.gape) / 0.09) : 1 - ease(b.shut / 0.34);
    if (wave <= 0.01) return;
    const w = this.waves.find((q) => q.of === b) ?? this.waves.find((q) => !q.of);
    if (w) {
      w.of = b;
      w.seen = true;
      w.mesh.position.set(at.x + s * 5.5, SEA_Y, at.z + c * 5.5);
      w.mesh.rotation.y = at.h;
      w.mesh.scale.set(0.7 + 0.35 * wave, wave * (0.55 + 0.45 * amount), 0.75 + 0.25 * wave);
    }
    if (b.shut >= 0) return;
    for (let n = some(190); n > 0; n--) {
      const side = rand() < 0.5 ? -1 : 1;
      this.fling(at, 2.5 + rand() * 3, side * (1 + rand()), 0.5 + rand() * 0.9, 12 + rand() * 10, side * (4 + rand() * 6), 2.5 + rand() * 4.5, 0.09);
    }
  }

  /**
   * SNAP, with its jaws at (x, z). The water it throws up is held back till you've seen them shut (CLAMP), and then goes up
   * where they shut.
   */
  snap(at: At, x: number, z: number, amount: number): void {
    const jaws = { x, z, h: at.h };
    this.due.push({ t: CLAMP, run: () => this.slam(jaws, amount) });
  }

  /** Somebody was in them: confetti goes up with them, as the water does, if the jaws shut `ago` seconds ago. */
  toss(at: At, x: number, z: number, amount: number, ago: number): void {
    const jaws = { x, z, h: at.h };
    this.due.push({ t: CLAMP - ago, run: () => this.confetti(jaws, Math.round(A_RIDER * amount)) });
  }

  /** The bow slams down: the crown stands up round it, and drops fly out of it, most of them the way the ship was going. */
  private slam(jaws: At, amount: number): void {
    const { x, z, h } = jaws;
    const size = 0.62 + 0.38 * amount;
    this.stand(x, z, h, 2.5 * size, 4.6 * size, 0.9);
    // (And a taller one where the snout comes down, just ahead of them.)
    this.stand(x + Math.sin(h) * 1.7, z + Math.cos(h) * 1.7, h, 1.2 * size, 6.2 * size, 0.75);
    for (let n = Math.round(120 * amount); n > 0; n--) {
      const a = (rand() + rand() - 1) * 2.4;
      const out = 3.5 + rand() * 7;
      this.fling(jaws, 1 + Math.cos(a) * 1.4, Math.sin(a) * 2, 0.4 + rand() * 1.2, Math.cos(a) * out + 3, Math.sin(a) * out, (5 + rand() * 9) * (0.6 + 0.4 * Math.max(0, Math.cos(a))), 0.15);
    }
  }

  private confetti(at: At, n: number): void {
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    for (; n > 0 && this.bits.length < BITS; n--) {
      const a = rand() * Math.PI * 2;
      const out = 1 + rand() * 4.5;
      const ahead = 1 + Math.cos(a) * 0.7;
      const side = Math.sin(a) * 0.9;
      this.bits.push({
        x: at.x + s * ahead + c * side,
        y: SEA_Y + 1.6 + rand() * 1.6,
        z: at.z + c * ahead - s * side,
        vx: Math.sin(a) * out + s * 2.5,
        vy: 9 + rand() * 9,
        vz: Math.cos(a) * out + c * 2.5,
        size: 0.24 + rand() * 0.2,
        life: 1.7 + rand() * 1.4,
        turn: (rand() - 0.5) * 22,
        color: Math.floor(rand() * PAPER.length),
      });
    }
  }

  /** Once a frame, after every bite has had its own. `lens`: your eye, which nothing flies at full size into. */
  update(dt: number, lens?: THREE.Vector3): void {
    for (const d of this.due) if ((d.t -= dt) <= 1e-6) d.run();
    this.due = this.due.filter((d) => d.t > 1e-6);
    for (const c of this.crowns) {
      c.t += dt;
      const u = c.t / c.life;
      c.mesh.visible = c.life > 0 && u < 1;
      if (!c.mesh.visible) continue;
      // Up in a blink, and over and down again, wider all the while.
      const up = u < 0.26 ? 1 - (1 - u / 0.26) ** 2 : 1 - ((u - 0.26) / 0.74) ** 1.9;
      const wide = c.wide * (0.62 + 0.75 * (1 - (1 - u) ** 2.4));
      c.mesh.scale.set(wide, Math.max(0.02, c.tall * up), wide);
      const paint = c.mesh.material as THREE.MeshBasicMaterial;
      paint.opacity = 1 - ease((u - 0.55) / 0.45);
      paint.color.copy(this.light);
    }
    for (const w of this.waves) {
      w.mesh.visible = w.seen;
      if (!w.seen) w.of = null;
      w.seen = false;
    }
    this.paint.color.copy(this.light);
    this.batch.material.color.copy(this.light);
    this.paper.material.color.copy(this.light);
    let n = 0;
    const d = this.dummy;
    for (const p of this.drops) {
      p.vy -= 20 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < SEA_Y - p.size) continue;
      d.position.set(p.x, p.y, p.z);
      // Drawn out along the way it flies.
      const pace = Math.hypot(p.vx, p.vy, p.vz);
      d.quaternion.setFromUnitVectors(UP, this.dir.set(p.vx, p.vy, p.vz).divideScalar(Math.max(1e-3, pace)));
      const size = p.size * small(p, 13, lens);
      // The faster it goes the longer and the thinner it is.
      const long = 1 + Math.min(1.8, pace * 0.13);
      d.scale.set(size / Math.sqrt(long), size * long, size / Math.sqrt(long));
      d.updateMatrix();
      this.batch.setMatrixAt(n, d.matrix);
      this.drops[n++] = p;
    }
    this.drops.length = n;
    this.batch.count = n;
    if (n) this.batch.instanceMatrix.needsUpdate = true;
    this.flutter(dt, lens);
  }

  /** The confetti: up fast, then hanging in the air and turning over and over on its way down. */
  private flutter(dt: number, lens?: THREE.Vector3): void {
    const d = this.dummy;
    const slow = Math.exp(-1.9 * dt);
    let n = 0;
    for (const b of this.bits) {
      b.life -= dt;
      b.vy = (b.vy - 11 * dt) * slow;
      b.vx *= slow;
      b.vz *= slow;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.life <= 0 || b.y < SEA_Y) continue;
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(b.turn * b.life, b.turn, b.turn * b.life * 0.6);
      d.scale.setScalar(b.size * Math.min(1, b.life * 3) * small(b, 9, lens));
      d.updateMatrix();
      this.paper.setMatrixAt(n, d.matrix);
      this.paper.setColorAt(n, PAPER[b.color]);
      this.bits[n++] = b;
    }
    this.bits.length = n;
    this.paper.count = n;
    if (!n) return;
    this.paper.instanceMatrix.needsUpdate = true;
    this.paper.instanceColor!.needsUpdate = true;
  }

  /** Put it all away (a new match). */
  clear(): void {
    this.drops.length = this.bits.length = this.due.length = 0;
    for (const c of this.crowns) c.life = 0;
    this.update(0);
  }
}
