/**
 * What the Patrol Python does, as it's seen: the slipstream behind it at a cruise, its strips of spikes, the strap of its
 * grapple, the brackets that close on whoever it's locking on to, the red mark over whoever it has marked, and the
 * ripple in the air where a hidden one has been hit. The rules are in patrol.ts; main.ts says where everything is, once a
 * frame, and what this phone is to see of it.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DECAL_LIFT, decal } from "./decal";
import { RAMP } from "./models";
import { COP } from "./patrol";
import { BEACONS, STRIP_LINKS, loopGeo, stripGeo } from "./patrolmodel";

/** The most of each drawn at once. */
const MAX_STREAKS = 180;
const MAX_ARROWS = 48;
const MAX_STRIPS = 24;
const MAX_STRAPS = 16;
const MAX_MARKS = 24;
const MAX_BRACKETS = 8;
const MAX_BEACONS = 8;
/** Streaks and arrows to each slipstream. */
const STREAKS = 36;
const ARROWS = 7;
/** Seconds a strip takes to unroll, the strap to reach them, and a ripple to die away. */
const UNROLL = 0.32;
const THROW = 0.14;
const RIPPLE = 0.95;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A slipstream: the truck's place and heading, whose team's it is, and how plainly it shows (its own team sees it best). */
export interface LaneSpot {
  x: number;
  z: number;
  h: number;
  color: string;
  ours: boolean;
}
export interface StripSpot {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: string;
  /** Seconds till it's gone. */
  left: number;
}
/** A strap from the truck's frame to a rival's wheel, and how far along its length the throw is (seconds since). */
export interface StrapSpot {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** The wheel's size, and which way it faces. */
  r: number;
  h: number;
  age: number;
}
/** A rival marked for your team: where the top of their head is, and seconds left of it. */
export interface MarkSpot {
  x: number;
  y: number;
  z: number;
  wide: number;
  left: number;
}
/** Somebody being locked on to: how far along it is (0 to 1), and whether that's the grapple or the scan. */
export interface LockSpot {
  x: number;
  y: number;
  z: number;
  size: number;
  k: number;
  grapple: boolean;
  /** Where the scanner's light comes from. */
  from?: THREE.Vector3;
}

/** A truck with its lights on: where it is, which way it faces, its two lights on the roof, and how far round their flashing is (0 to 1). */
export interface BeaconSpot {
  x: number;
  z: number;
  h: number;
  red: THREE.Vector3;
  blue: THREE.Vector3;
  f: number;
}

/** A soft round glow a meter in radius, facing +z: solid in the middle and nothing at its edge. */
function glowGeo(around = 28): THREE.BufferGeometry {
  const at: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  const rings = [[0, 1], [0.3, 0.62], [0.62, 0.2], [1, 0]];
  rings.forEach(([r, a]) => {
    for (let i = 0; i < around; i++) {
      const w = (i / around) * Math.PI * 2;
      at.push(Math.cos(w) * r, Math.sin(w) * r, 0);
      tint.push(1, 1, 1, a);
    }
  });
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < around; i++) {
      const [a, b] = [k * around + i, k * around + ((i + 1) % around)];
      index.push(a, a + around, b + around, a, b + around, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 4));
  g.setIndex(index);
  return g;
}

/** An arrowhead flat on the ground, pointing along +z, a meter and a half across. */
function arrowGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.55);
  s.lineTo(0.75, -0.2);
  s.lineTo(0.75, -0.55);
  s.lineTo(0, 0.2);
  s.lineTo(-0.75, -0.55);
  s.lineTo(-0.75, -0.2);
  // (Laid flat: its up is the ground's.)
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI);
}

/** Four corners of a square a meter across, facing +z. */
function bracketGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      parts.push(new THREE.PlaneGeometry(0.26, 0.06).translate(sx * 0.37, sy * 0.5, 0));
      parts.push(new THREE.PlaneGeometry(0.06, 0.32).translate(sx * 0.5, sy * 0.37, 0));
    }
  return mergeGeometries(parts)!;
}

/** The mark over somebody's head: a ring with a wedge under it that points down at them. */
function markGeo(): THREE.BufferGeometry {
  const wedge = new THREE.Shape();
  wedge.moveTo(0, -0.62);
  wedge.lineTo(0.3, -0.12);
  wedge.lineTo(-0.3, -0.12);
  const dot = new THREE.CircleGeometry(0.1, 14).translate(0, 0.2, 0);
  const parts = [new THREE.RingGeometry(0.22, 0.34, 24).translate(0, 0.2, 0), dot, new THREE.ShapeGeometry(wedge)];
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))!;
}

/** The ripple: a bubble of six-sided panels that flares where the hit landed and runs away from there. Seen edge on it's brightest. */
const rippleMat = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uK: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vAt;
      varying float vRim;
      void main() {
        vAt = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying vec3 vAt;
      varying float vRim;
      void main() {
        vec2 q = vec2(atan(vAt.x, vAt.z) * 3.2, vAt.y * 5.0) * 1.5;
        vec2 r = vec2(1.0, 1.7320508);
        vec2 a = mod(q, r) - r * 0.5;
        vec2 b = mod(q - r * 0.5, r) - r * 0.5;
        vec2 c = dot(a, a) < dot(b, b) ? a : b;
        float edge = smoothstep(0.34, 0.48, max(abs(c.x), dot(abs(c), vec2(0.5, 0.8660254))));
        // A band that runs up over it as it dies away.
        float band = exp(-pow((vAt.y + 0.5 - uK * 1.3) / 0.2, 2.0));
        float show = (1.0 - uK) * (0.1 + 0.5 * edge * (0.3 + band) + 0.55 * band * vRim + 0.25 * vRim);
        gl_FragColor = vec4(mix(vec3(0.62, 0.8, 0.7), vec3(0.93, 1.0, 0.96), band), clamp(show, 0.0, 0.85));
        #include <colorspace_fragment>
      }`,
  });

interface Ripple {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  t: number;
}

export class PatrolFx {
  private readonly streaks: THREE.InstancedMesh;
  private readonly arrows: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh[];
  private readonly straps: THREE.InstancedMesh;
  private readonly loops: THREE.InstancedMesh;
  private readonly marks: THREE.InstancedMesh;
  private readonly pools: THREE.InstancedMesh;
  private readonly brackets: THREE.InstancedMesh;
  private readonly beams: THREE.InstancedMesh;
  private readonly washes: THREE.InstancedMesh;
  private readonly flares: THREE.InstancedMesh;
  private readonly ripples: Ripple[] = [];
  private readonly bubble = new THREE.SphereGeometry(0.5, 28, 18);
  private readonly born = new Map<number, number>();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly up = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();

  constructor(private readonly scene: THREE.Scene) {
    const many = (geo: THREE.BufferGeometry, mat: THREE.Material, max: number, order: number, tinted = false): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (tinted) m.setColorAt(0, this.color);
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = order;
      scene.add(m);
      return m;
    };
    const glow = (opacity: number, over = false) => new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, depthTest: !over });
    const flat = (color: string, over = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false, depthTest: !over, side: THREE.DoubleSide });
    this.streaks = many(new THREE.BoxGeometry(0.045, 0.045, 1), glow(0.7), MAX_STREAKS, 3, true);
    this.arrows = many(arrowGeo(), decal(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false })), MAX_ARROWS, 1, true);
    const shape = stripGeo((COP.spikeHalf * 2) / STRIP_LINKS, COP.spikeDeep);
    const toon = (color: string) => new THREE.MeshToonMaterial({ color, gradientMap: RAMP });
    this.strips = [many(shape.mat, toon("#2b2f3b"), MAX_STRIPS * STRIP_LINKS, 0), many(shape.spikes, toon("#dfe6f2"), MAX_STRIPS * STRIP_LINKS, 0), many(shape.trim, new THREE.MeshBasicMaterial({ color: "#ffffff" }), MAX_STRIPS * STRIP_LINKS, 0, true)];
    this.straps = many(new THREE.BoxGeometry(0.11, 0.035, 1).translate(0, 0, 0.5), toon("#ff8a1f"), MAX_STRAPS * 2, 0);
    this.loops = many(loopGeo(1), toon("#ff8a1f"), MAX_STRAPS, 0);
    this.marks = many(markGeo(), flat("#ff2b3c", true), MAX_MARKS, 11);
    this.pools = many(new THREE.RingGeometry(0.78, 1, 32).rotateX(-Math.PI / 2), decal(flat("#ff2b3c")), MAX_MARKS, 1);
    this.brackets = many(bracketGeo(), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }), MAX_BRACKETS * 2, 11, true);
    this.beams = many(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), glow(0.5), MAX_BRACKETS, 4, true);
    this.washes = many(glowGeo().rotateX(-Math.PI / 2), decal(new THREE.MeshBasicMaterial({ color: "#ffffff", vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false })), MAX_BEACONS * 2, 1, true);
    this.flares = many(glowGeo(), new THREE.MeshBasicMaterial({ color: "#ffffff", vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), MAX_BEACONS * 4, 6, true);
    for (let k = 0; k < 4; k++) {
      const mesh = new THREE.Mesh(this.bubble, rippleMat());
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.ripples.push({ mesh, t: -1 });
    }
  }

  /** The materials whose meshes may not be showing yet, for shader warm-up. */
  get materials(): THREE.Material[] {
    return [this.ripples[0].mesh.material];
  }

  /** A new island, or a new match: all of it goes. */
  clear(): void {
    this.born.clear();
    for (const r of this.ripples) {
      r.t = -1;
      r.mesh.visible = false;
    }
    for (const m of [this.streaks, this.arrows, ...this.strips, this.straps, this.loops, this.marks, this.pools, this.brackets, this.beams, this.washes, this.flares]) m.count = 0;
  }

  /** Something hidden at (x, y, z) was hit: the air over it ripples. */
  ripple(x: number, y: number, z: number): void {
    const r = this.ripples.reduce((a, b) => (b.t < 0 || (a.t >= 0 && b.t > a.t) ? b : a));
    r.t = 0;
    r.mesh.position.set(x, y + 0.9, z);
    r.mesh.visible = true;
  }

  /** Everything where it is this frame. `ground` is how high the ground (or the water) is at a spot. */
  update(
    lanes: readonly LaneSpot[], strips: readonly StripSpot[], straps: readonly StrapSpot[], marks: readonly MarkSpot[], locks: readonly LockSpot[], beacons: readonly BeaconSpot[],
    ground: (x: number, z: number) => number, camera: THREE.Camera, t: number, dt: number,
  ): void {
    this.slipstreams(lanes, ground, t);
    this.spikes(strips, ground, t);
    this.lines(straps);
    this.marked(marks, ground, camera, t);
    this.locking(locks, camera, t);
    this.lights(beacons, ground, camera);
    for (const r of this.ripples) {
      if (r.t < 0) continue;
      r.t += dt;
      if (r.t >= RIPPLE) {
        r.t = -1;
        r.mesh.visible = false;
        continue;
      }
      const k = r.t / RIPPLE;
      r.mesh.material.uniforms.uK.value = k;
      const grow = 1 + 0.18 * k;
      // (Round, and bigger than the truck, so it says something's there and not which way it's facing.)
      r.mesh.scale.set(4.9 * grow, 3.4 * grow, 4.9 * grow);
    }
  }

  private put(m: THREE.InstancedMesh, i: number, tint?: THREE.Color): void {
    this.dummy.updateMatrix();
    m.setMatrixAt(i, this.dummy.matrix);
    if (tint) m.setColorAt(i, tint);
  }

  private done(m: THREE.InstancedMesh, n: number): void {
    m.count = n;
    if (!n) return;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** Lay `dummy` on the ground at (x, z), its +z the way `h` goes along the slope. */
  private layFlat(x: number, z: number, h: number, ground: (x: number, z: number) => number, lift: number): void {
    const y = ground(x, z);
    this.up.set(ground(x - 0.6, z) - ground(x + 0.6, z), 1.2, ground(x, z - 0.6) - ground(x, z + 0.6)).normalize();
    this.ahead.set(Math.sin(h), 0, Math.cos(h)).addScaledVector(this.up, -(Math.sin(h) * this.up.x + Math.cos(h) * this.up.z)).normalize();
    this.side.crossVectors(this.up, this.ahead);
    this.dummy.quaternion.setFromRotationMatrix(this.basis.makeBasis(this.side, this.up, this.ahead));
    this.dummy.position.set(x, y, z).addScaledVector(this.up, lift);
  }

  private slipstreams(lanes: readonly LaneSpot[], ground: (x: number, z: number) => number, t: number): void {
    let n = 0;
    let a = 0;
    const d = this.dummy;
    for (const c of lanes) {
      const [s, k] = [Math.sin(c.h), Math.cos(c.h)];
      const at = (back: number, side: number): [number, number] => [c.x - s * back + k * side, c.z - k * back - s * side];
      // Streaks of wind down both sides of it, and a few up the middle, racing back.
      for (let i = 0; i < STREAKS && n < MAX_STREAKS; i++) {
        const run = (i * 0.618034 + t * (1.05 + (i % 5) * 0.09)) % 1;
        const back = 2 + run * (COP.draftFar - 2);
        const edge = COP.draftHalf + back * COP.draftOpen;
        const side = i % 3 === 2 ? (((i * 0.381966) % 1) - 0.5) * edge * 1.4 : (i % 2 ? 1 : -1) * edge * (0.84 + ((i * 0.27) % 1) * 0.16);
        const [x, z] = at(back, side);
        const fade = Math.sin(Math.min(1, run * 4) * (Math.PI / 2)) * (1 - run);
        d.position.set(x, ground(x, z) + 0.35 + ((i * 0.733) % 1) * 1.5, z);
        d.rotation.set(0, c.h, 0);
        d.scale.set(1, 1, 1.3 + 1.6 * fade);
        this.put(this.streaks, n++, this.color.set(i % 4 ? "#dff3ff" : c.color).multiplyScalar(fade * (c.ours ? 1 : 0.55)));
      }
      // Arrows on the ground for its own team: this way in.
      for (let i = 0; c.ours && i < ARROWS && a < MAX_ARROWS; i++) {
        const run = (i / ARROWS + 1 - ((t * 0.55) % 1) / ARROWS) % 1;
        const back = 3.2 + run * (COP.draftFar - 3.2);
        const [x, z] = at(back, 0);
        this.layFlat(x, z, c.h, ground, DECAL_LIFT * 3);
        const size = (0.9 + run * 0.35) * Math.min(1, run * 7, (1 - run) * 7);
        d.scale.set(size * 1.25, 1, size * 1.25);
        this.put(this.arrows, a++, this.color.set(c.color).lerp(WHITE, 0.45));
      }
    }
    this.done(this.streaks, n);
    this.done(this.arrows, a);
  }

  private spikes(strips: readonly StripSpot[], ground: (x: number, z: number) => number, t: number): void {
    let n = 0;
    const wide = (COP.spikeHalf * 2) / STRIP_LINKS;
    for (const s of strips) {
      if (n + STRIP_LINKS > MAX_STRIPS * STRIP_LINKS) break;
      if (!this.born.has(s.id)) this.born.set(s.id, t);
      const open = clamp01((t - this.born.get(s.id)!) / UNROLL);
      const out = Math.max(0.1, 1 - (1 - open) ** 3);
      this.color.set(s.color);
      // It unrolls from the middle, and each link lies along the ground it's on.
      for (let k = 0; k < STRIP_LINKS; k++) {
        const side = (k - (STRIP_LINKS - 1) / 2) * wide * out;
        this.layFlat(s.x + Math.cos(s.yaw) * side, s.z - Math.sin(s.yaw) * side, s.yaw, ground, 0.03);
        // (Its last second, it sinks away.)
        this.dummy.scale.set(1, 0.2 + 0.8 * clamp01(s.left), 1);
        for (const m of this.strips.slice(0, 2)) this.put(m, n);
        this.put(this.strips[2], n++, this.color);
      }
    }
    for (const m of this.strips) this.done(m, n);
    if (this.born.size > 60) for (const id of this.born.keys()) if (!strips.some((s) => s.id === id)) this.born.delete(id);
  }

  private lines(straps: readonly StrapSpot[]): void {
    let n = 0;
    let l = 0;
    const d = this.dummy;
    for (const s of straps) {
      if (l >= MAX_STRAPS) break;
      const k = clamp01(s.age / THROW);
      // Two webs, from each side of the frame in to the wheel.
      for (const w of [-1, 1]) {
        const [fx, fz] = [Math.cos(s.h), -Math.sin(s.h)];
        d.position.set(s.from.x + fx * w * 0.4, s.from.y, s.from.z + fz * w * 0.4);
        this.ahead.set(s.to.x + fx * w * 0.1, s.to.y, s.to.z + fz * w * 0.1).sub(d.position);
        const long = this.ahead.length() * k;
        d.quaternion.setFromUnitVectors(Z, this.ahead.normalize());
        d.scale.set(1, 1, Math.max(0.01, long));
        this.put(this.straps, n++);
      }
      if (k < 1) continue;
      d.position.copy(s.to);
      d.rotation.set(0, s.h, 0);
      d.scale.setScalar(s.r);
      this.put(this.loops, l++);
    }
    this.done(this.straps, n);
    this.done(this.loops, l);
  }

  private marked(marks: readonly MarkSpot[], ground: (x: number, z: number) => number, camera: THREE.Camera, t: number): void {
    let n = 0;
    const d = this.dummy;
    for (const m of marks) {
      if (n >= MAX_MARKS) break;
      const far = Math.hypot(m.x - camera.position.x, m.y - camera.position.y, m.z - camera.position.z);
      // Its last two seconds it blinks.
      const on = m.left > 2 || Math.sin(t * 13) > -0.2 ? 1 : 0.01;
      const size = Math.max(1, far * 0.042) * on;
      d.position.set(m.x, m.y + 0.75 * size + Math.sin(t * 5) * 0.1, m.z);
      d.quaternion.copy(camera.quaternion);
      d.scale.setScalar(size);
      this.put(this.marks, n);
      const pulse = m.wide * (1.06 + 0.1 * Math.sin(t * 6));
      this.layFlat(m.x, m.z, 0, ground, 0.09);
      d.scale.set(pulse, 1, pulse);
      this.put(this.pools, n++);
    }
    this.done(this.marks, n);
    this.done(this.pools, n);
  }

  /**
   * Police lights: a glow at whichever lamp is on, and its color washing over the ground on that side. The glow swells
   * and fades about once a second, never a hard flash, so it's easy on anyone who minds those.
   */
  private lights(beacons: readonly BeaconSpot[], ground: (x: number, z: number) => number, camera: THREE.Camera): void {
    let n = 0;
    let k = 0;
    const d = this.dummy;
    for (const b of beacons) {
      if (n + 2 > MAX_BEACONS * 2) break;
      for (const side of [1, -1]) {
        const on = Math.max(0, Math.cos((b.f - (side > 0 ? 0.25 : 0.75)) * Math.PI * 2)) ** 0.7;
        if (on < 0.03) continue;
        this.color.set(side > 0 ? BEACONS.red : BEACONS.blue);
        const [x, z] = [b.x + Math.cos(b.h) * 2.3 * side + Math.sin(b.h) * 0.6, b.z - Math.sin(b.h) * 2.3 * side + Math.cos(b.h) * 0.6];
        this.layFlat(x, z, b.h, ground, DECAL_LIFT * 4);
        d.scale.set(4.2 * on, 1, 5 * on);
        this.put(this.washes, n++, this.color);
        const from = side > 0 ? b.red : b.blue;
        const near = Math.min(2.2, 1 + camera.position.distanceTo(from) * 0.03);
        d.position.copy(from);
        d.quaternion.copy(camera.quaternion);
        d.scale.set(0.95 * near * on, 0.95 * near * on, 1);
        this.put(this.flares, k++, this.color.multiplyScalar(0.75));
        // (And a thin streak across it, the way a camera sees a bright lamp.)
        d.scale.set(2.3 * near * on, 0.13 * near, 1);
        this.put(this.flares, k++, this.color);
      }
    }
    this.done(this.washes, n);
    this.done(this.flares, k);
  }

  private locking(locks: readonly LockSpot[], camera: THREE.Camera, t: number): void {
    let n = 0;
    let b = 0;
    const d = this.dummy;
    for (const l of locks) {
      if (n >= MAX_BRACKETS) break;
      const color = l.grapple ? "#ffb02e" : "#ff3545";
      // Corners that close in on them, turning square as the lock comes on.
      const wide = l.size * (1.9 - 0.9 * l.k);
      d.position.set(l.x, l.y, l.z);
      d.quaternion.copy(camera.quaternion);
      d.rotateZ((1 - l.k) * 1.2);
      d.scale.setScalar(wide);
      this.put(this.brackets, n++, this.color.set(color).lerp(WHITE, 0.25 + 0.25 * Math.sin(t * 22) * l.k));
      if (!l.from) continue;
      // The scanner's light, sweeping up and down them.
      this.ahead.set(l.x, l.y + Math.sin(t * 9) * l.size * 0.42, l.z).sub(l.from);
      d.position.copy(l.from);
      d.quaternion.setFromUnitVectors(Z, this.up.copy(this.ahead).normalize());
      d.scale.set(0.05, 0.05, this.ahead.length());
      this.put(this.beams, b++, this.color.set(color).multiplyScalar(0.5 + 0.5 * l.k));
    }
    this.done(this.brackets, n);
    this.done(this.beams, b);
  }
}

const WHITE = new THREE.Color("#ffffff");
const Z = new THREE.Vector3(0, 0, 1);
