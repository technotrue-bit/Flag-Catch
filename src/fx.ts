/**
 * Pops, confetti and splashes: a small pool of instanced cubes. And explosions (see Blasts): a white-hot flash, a toon
 * fireball that cools from white to red, smoke that billows up and breaks apart, sparks, a shock ring on the ground
 * and a scorch mark that fades.
 */
import * as THREE from "three";
import { BLAST } from "./atmos";
import { BEND } from "./globe";
import { isWater, surfaceHeight } from "./terrain";

const MAX = 600;

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  spin: number;
  gravity: number;
  /** Air drag per second (0 for pops and confetti). */
  drag: number;
  /** Ground height it lands on and stops at (-Infinity: falls through, as pops always have). */
  floor: number;
}

/** Wheel spray may fill the pool only this far, so pops and confetti always find room. */
const SPRAY_ROOM = MAX - 200;

export class Fx {
  private mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  /** Share of sparks kept; Calm effects in Settings lowers it. */
  amount = 1;

  /** Explosions (see Blasts); made now so the shader warm-up covers them. */
  private blasts: Blasts;

  constructor(scene: THREE.Scene) {
    const cube = new THREE.BoxGeometry(1, 1, 1);
    // Each side a little lighter or darker (right, left, top, bottom, front, back), so a bit reads as solid.
    const shade = [0.86, 0.72, 1, 0.55, 0.92, 0.66];
    cube.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: 72 }, (_, i) => shade[Math.floor(i / 12)]), 3));
    this.mesh = new THREE.InstancedMesh(cube, new THREE.MeshBasicMaterial({ color: "#ffffff", vertexColors: true }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Made now rather than on the first burst: adding colors later changes the
    // shader, and building a shader mid match stalls a phone.
    this.mesh.setColorAt(0, this.color);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.blasts = new Blasts(scene);
  }

  /**
   * A bomb (or, `small`, a grenade) going off at (x, y, z): the flash, fireball, smoke, sparks, shock ring and scorch
   * of Blasts, and a few chunks of dirt and hot embers thrown out.
   */
  blast(x: number, y: number, z: number, small: boolean, reach?: number): void {
    this.blasts.spawn(x, y, z, small, this.amount, reach);
    this.burst(x, y + 0.4, z, ["#4a3d3a", "#6b5646", "#ffb347", "#ffd166"], small ? 10 : 16, small ? 9 : 11, 16, small ? 0.12 : 0.15);
  }

  burst(x: number, y: number, z: number, colors: readonly string[], count: number, speed: number, gravity = 18, size = 0.28): void {
    const n = count <= 1 ? (Math.random() < this.amount ? count : 0) : Math.max(1, Math.round(count * this.amount));
    for (let i = 0; i < n && this.bits.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.3 + Math.random() * 0.9;
      const s = speed * (0.5 + Math.random() * 0.6);
      const life = 0.5 + Math.random() * 0.5;
      this.bits.push({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: up * s,
        vz: Math.sin(a) * s,
        life,
        max: life,
        size: size * (0.6 + Math.random() * 0.8),
        spin: Math.random() * 10,
        gravity,
        drag: 0,
        floor: -Infinity,
      });
      this.mesh.setColorAt(this.bits.length - 1, this.color.set(colors[i % colors.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** A gun going off at (x, y, z), pointing `heading`; `size` 1 for a big gun, less for a small quick one. */
  muzzle(x: number, y: number, z: number, heading: number, size: number): void {
    this.blasts.muzzle(x, y, z, heading, size, this.amount);
  }

  /**
   * A cannon going off at (x, y, z), its shell flying (vx, vy, vz): a tongue of fire down the barrel, flame out of its
   * sides, a smoke ring that opens round the shot and sparks. `size` 1 for a big gun; `open` seen down its own barrel,
   * where everything is thrown out to the sides of what's aimed at.
   */
  cannon(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, open: boolean): void {
    this.blasts.cannon(x, y, z, vx, vy, vz, size, open, this.amount);
  }

  /**
   * A cannon shell bursting at (x, y, z) on everyone within `reach` meters: a blast, and the ground thrown up in a
   * column with it. A `big` one's crater burns on for a moment.
   */
  shell(x: number, y: number, z: number, reach: number, big: boolean): void {
    this.blasts.spawn(x, y, z, true, this.amount, reach);
    this.blasts.column(x, y, z, reach, big, this.amount);
    this.burst(x, y + 0.4, z, ["#4a3d3a", "#6b5646", "#3a302e", "#ffb347"], big ? 26 : 14, big ? 15 : 11, 20, big ? 0.24 : 0.17);
  }

  /**
   * One of the eight bomblets out of a Big Rig Duck's rocket. They all go off within a third of a second, so each is
   * made of fewer pieces: all eight have to fit in what the batches hold (PUFF_CAP), or the last would put out the first.
   */
  bomblet(x: number, y: number, z: number, reach: number): void {
    this.blasts.spawn(x, y, z, true, this.amount * 0.62, reach);
    this.burst(x, y + 0.4, z, ["#4a3d3a", "#6b5646", "#ffb347"], 8, 11, 20, 0.17);
  }

  /** A Shark Carrier's deck gun shell: a bomb's fireball with a column of earth standing up out of it. */
  mortar(x: number, y: number, z: number, reach: number): void {
    this.blasts.spawn(x, y, z, false, this.amount, reach);
    this.blasts.column(x, y, z, reach, true, this.amount);
  }

  /** A shot landing at (x, y, z), flying (dx, dz) when it struck, in the color `css`; `big` for a heavy one. */
  hit(x: number, y: number, z: number, dx: number, dz: number, css: string, big: boolean): void {
    this.blasts.hit(x, y, z, dx, dz, css, big, this.amount);
  }

  /** An item picked up at (x, y, z), in the color `css`. */
  pickup(x: number, y: number, z: number, css: string): void {
    this.blasts.pickup(x, y, z, css, this.amount);
  }

  /** A flag of the color `css` grabbed at (x, y, z). */
  flagGrab(x: number, y: number, z: number, css: string): void {
    this.blasts.flagGrab(x, y, z, css, this.amount);
  }

  /** A rider knocked out at (x, y, z), in their team's color `css`. */
  knockout(x: number, y: number, z: number, css: string): void {
    this.blasts.knockout(x, y, z, css, this.amount);
  }

  /** Smoke behind a missile (see Blasts.trail). Call once a frame, with what it returned last time as `owed`. */
  trail(x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number, css: string, size: number, owed: number): number {
    return this.blasts.trail(x, y, z, vx, vy, vz, dt, css, size, this.amount, owed);
  }

  /**
   * One bit thrown at a set velocity (wheel spray, see spray.ts), give or take
   * `spread` m/s, slowed by `drag`, landing on `floor` and resting there.
   */
  spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, spread: number, color: THREE.Color, size: number, gravity: number, drag: number, life: number, floor: number): void {
    if (this.bits.length >= SPRAY_ROOM) return;
    const l = life * (0.7 + Math.random() * 0.6);
    this.bits.push({
      x,
      y,
      z,
      vx: vx + (Math.random() - 0.5) * 2 * spread,
      vy: vy * (0.6 + Math.random() * 0.6),
      vz: vz + (Math.random() - 0.5) * 2 * spread,
      life: l,
      max: l,
      size: size * (0.6 + Math.random() * 0.8),
      spin: Math.random() * 10,
      gravity,
      drag,
      floor,
    });
    this.mesh.setColorAt(this.bits.length - 1, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** How full the pool is, 0 to 1 (spray thins out as it fills). */
  get load(): number {
    return this.bits.length / SPRAY_ROOM;
  }

  update(dt: number, lens?: THREE.Vector3): void {
    let n = 0;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.vy -= b.gravity * dt;
      if (b.drag > 0) {
        const slow = Math.max(0, 1 - b.drag * dt);
        b.vx *= slow;
        b.vy *= slow;
        b.vz *= slow;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y < b.floor) {
        // Landed: it lies where it fell till it fades.
        b.y = b.floor;
        b.vx = b.vy = b.vz = 0;
      }
      const k = b.life / b.max;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(b.spin * k, b.spin * k * 0.7, 0);
      const near = lens ? Math.hypot(b.x - lens.x, b.y - lens.y, b.z - lens.z) : Infinity;
      this.dummy.scale.setScalar(b.size * (0.4 + 0.6 * k) * Math.max(0.001, Math.min(1, (near - 1.5) / 4)));
      this.dummy.updateMatrix();
      if (n !== i) {
        this.bits[n] = b;
        this.mesh.getColorAt(i, this.color);
        this.mesh.setColorAt(n, this.color);
      }
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      n++;
    }
    this.bits.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.blasts.update(dt);
  }
}

// ---- Explosions ----
//
// Every piece of an explosion is one instance of a quad in one of three batches (one draw each, and none at all once
// the last piece is gone): toon puffs (fire, smoke, dust), glow (flash, halo, sparks) and marks on the ground (shock
// ring, scorch). A piece is written once, when the explosion starts: where it starts, how it's thrown, when, for how
// long and how big. From then on the GPU moves, grows, colors and fades it from the time alone, so a burst costs the
// phone nothing each frame but one number.

/** Pieces each batch holds; the oldest is reused when one fills. */
const PUFF_CAP = 192;
const TRAIL_CAP = 256;
/** Meters of a missile's flight per puff of its smoke. */
const TRAIL_STEP = 0.55;
const GLOW_CAP = 384;
/** Seconds a blast lights up what is around it. */
const LIGHT_LIFE = 0.65;
const MARK_CAP = 24;

/** Kinds of puff, glow and mark (aShape.z). */
const FIRE = 0;
const SMOKE = 1;
const DUST = 2;
const FLASH = 0;
const HALO = 1;
const SPARK = 2;
const TWINKLE = 3;
const LICK = 4;
const BEAM = 5;
const POP = 6;
const RING = 0;
const SCORCH = 1;
const LIT = 2;

/** A small tiling cloud noise (two octaves of smooth value noise), for ragged edges that eat away. */
export function noiseTexture(): THREE.DataTexture {
  const n = 64;
  const lattice = (cells: number, seed: number) => {
    const v = new Float32Array(cells * cells);
    let s = seed;
    for (let i = 0; i < v.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      v[i] = s / 4294967296;
    }
    return (x: number, y: number) => {
      const fx = (x / n) * cells;
      const fy = (y / n) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => v[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const big = lattice(4, 7);
  const small = lattice(8, 31);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = big(x, y) * 0.68 + small(x, y) * 0.32;
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** How each piece is placed: start (x, y, z, start time), throw (vx, vy, vz, life), shape (a, b, kind, seed), color. */
const ATTRS = ["aStart", "aVel", "aShape", "aColor"] as const;

/** One batch of pieces: a ring of instance slots on one quad. */
class Batch {
  readonly mesh: THREE.Mesh;
  private data: Float32Array[];
  private attrs: THREE.InstancedBufferAttribute[];
  private geo: THREE.InstancedBufferGeometry;
  private next = 0;
  private used = 0;
  private dirty = false;
  /** When the last piece written ends (Blasts' time). */
  endsAt = -Infinity;

  constructor(
    scene: THREE.Scene,
    readonly cap: number,
    material: THREE.ShaderMaterial,
    order: number,
  ) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.getAttribute("position"));
    this.data = ATTRS.map(() => new Float32Array(cap * 4));
    this.attrs = ATTRS.map((name, i) => {
      const attr = new THREE.InstancedBufferAttribute(this.data[i], 4);
      attr.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, attr);
      return attr;
    });
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }

  /** Writes one piece. */
  add(start: readonly number[], vel: readonly number[], shape: readonly number[], color: readonly number[]): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.used = Math.max(this.used, i + 1);
    const o = i * 4;
    this.data[0].set(start, o);
    this.data[1].set(vel, o);
    this.data[2].set(shape, o);
    this.data[3].set(color, o);
    this.endsAt = Math.max(this.endsAt, start[3] + vel[3]);
    this.dirty = true;
  }

  /** Before a draw: send what was written, and draw only while something lives. */
  sync(time: number): void {
    if (this.dirty) {
      for (const a of this.attrs) a.needsUpdate = true;
      this.geo.instanceCount = this.used;
      this.dirty = false;
    }
    this.mesh.visible = time < this.endsAt;
  }
}

/** GLSL shared by the batches: the time, life fraction and an off-screen spot for pieces not alive now. */
const PIECE_VERT = /* glsl */ `
  attribute vec4 aStart;
  attribute vec4 aVel;
  attribute vec4 aShape;
  attribute vec4 aColor;
  uniform float uTime;
  varying vec2 vUv;
  varying float vK;
  varying float vSeed;
  varying vec4 vColor;
  // Into view space, lowered with the globe like the ground around it (see globe.ts).
  vec4 toView(vec3 p) {
    vec2 g = p.xz - cameraPosition.xz;
    return viewMatrix * vec4(p.x, p.y - ${BEND.toFixed(6)} * dot(g, g), p.z, 1.0);
  }
  // Off the far plane: a piece not alive now is never drawn.
  #define HIDE { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
`;

/** Toon puffs: fire, smoke and dust. Drawn in the order they were thrown (smoke, then dust, then fire),
 * so the fire burns bright in front of its own dark smoke without any sorting. */
function puffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, { uTime: { value: 0 }, uNoise: { value: null } }]),
    vertexShader: /* glsl */ `
      ${PIECE_VERT}
      varying float vKind;
      varying vec2 vNoiseUv;
      varying float vDepth;
      #include <fog_pars_vertex>
      void main() {
        float age = uTime - aStart.w;
        float k = age / max(aVel.w, 0.001);
        if (age < 0.0 || k >= 1.0) HIDE
        float kind = aShape.z;
        // Thrown out hard and slowed by the air: fire most, dust less, smoke least (it drifts and rises).
        float drag = kind < 0.5 ? 9.0 : (kind < 1.5 ? 1.8 : 3.6);
        vec3 pos = aStart.xyz + aVel.xyz * (1.0 - exp(-drag * age)) / drag;
        if (kind > 0.5 && kind < 1.5) pos.y += 0.55 * age;
        // Swells out fast, then slows.
        float grow = 1.0 - pow(1.0 - min(1.0, k * (kind < 0.5 ? 3.0 : 1.4)), 3.0);
        float size = mix(aShape.x, aShape.y, grow);
        if (kind < 0.5) size *= 1.0 - 0.35 * smoothstep(0.6, 1.0, k);
        float ang = aShape.w * 6.2832 + age * (fract(aShape.w * 7.13) - 0.5) * 1.6;
        float c = cos(ang), s = sin(ang);
        vec2 corner = position.xy;
        vNoiseUv = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) + aShape.w * vec2(3.7, 5.3);
        vec4 mvPosition = toView(pos);
        // The quad is a quarter bigger than the puff, for the lumps that stick out.
        // From far off it's drawn bigger, so on a phone a blast still reads as one.
        size *= 1.0 + 0.45 * smoothstep(9.0, 26.0, -mvPosition.z);
        vec2 off = corner * size * 1.25;
        if (kind < 0.5) {
          // Fire is drawn out along its throw while it still flies, so the ball bursts outward instead of swelling.
          vec2 fly = (mat3(viewMatrix) * aVel.xyz).xy;
          float len = length(fly);
          if (len > 0.01) off += fly / len * dot(off, fly / len) * min(0.8, len * 0.05) * (1.0 - smoothstep(0.35, 1.0, k) * 0.7);
          // Nearer the eye, but the same spot on screen: the ground doesn't slice its underside off flat.
          float near = 1.0 - min(0.3, size * 0.32 / max(0.5, -mvPosition.z));
          mvPosition.xyz *= near;
          off *= near;
        }
        mvPosition.xy += off;
        gl_Position = projectionMatrix * mvPosition;
        vUv = corner * 2.5;
        vK = k;
        vSeed = aShape.w;
        vKind = kind;
        vColor = aColor;
        vDepth = -mvPosition.z;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      varying vec2 vUv;
      varying float vK;
      varying float vSeed;
      varying vec4 vColor;
      varying float vKind;
      varying vec2 vNoiseUv;
      varying float vDepth;
      #include <common>
      #include <fog_pars_fragment>
      #include <lights_pars_begin>
      void main() {
        float d = length(vUv);
        float n = texture2D(uNoise, vNoiseUv * 0.55).r;
        float n2 = texture2D(uNoise, vNoiseUv * 1.3 + 0.5).r;
        // A billowy blob (bumps round its rim), eaten away from its rim and its thin spots as it ages.
        float bumps = 0.07 * sin(atan(vUv.y, vUv.x) * 5.0 + vSeed * 40.0);
        float shape = d * 0.8 + (n - 0.5) * 0.7 + (0.5 - n2) * 0.26 + 0.04 + bumps * d;
        // Gone before the quad's own edge, so no puff is ever cut off straight.
        shape += smoothstep(0.85, 1.25, d) * 1.2;
        float start = vKind < 0.5 ? 0.45 : (vKind < 1.5 ? 0.22 : 0.1);
        float limit = 0.86 - smoothstep(start, 1.0, vK) * 0.98;
        // Right at the camera a puff thins to rags rather than filling the view.
        limit -= (1.0 - smoothstep(2.5, 7.0, vDepth)) * 0.45;
        // Wisps: a finer noise, drawn out upward and streaming up with age, shreds the edge more and more as it burns out.
        float wisp = texture2D(uNoise, vec2(vUv.x * 0.95, vUv.y * 0.42 - vK * 0.55) + vSeed * vec2(9.1, 2.3)).r;
        shape += (0.5 - wisp) * (vKind < 0.5 ? 0.35 + vK * 0.9 : 0.2 + vK * 0.7) * smoothstep(0.25, 0.9, d)
          // Far off they'd be specks: the shapes go bold and simple instead.
          * (1.0 - 0.85 * smoothstep(9.0, 22.0, vDepth));
        if (shape > limit) discard;
        // Old blast smoke turns see-through, so it never hides a rider for long.
        float thin = vKind > 0.5 && vKind < 1.5 && vColor.a < 1.1 ? smoothstep(0.2, 0.6, vK) : 0.0;
        float rim = limit - shape;
        // Every puff is a ball of smaller lumps (cauliflower billows): N is its bumpy face, crest how proud the lump stands.
        vec2 q = vUv * 0.85;
        vec2 bu = vUv * (vKind < 0.5 ? 0.42 : 0.24) + vSeed * vec2(3.7, 5.3);
        float b0 = texture2D(uNoise, bu).r;
        vec2 g = vec2(texture2D(uNoise, bu + vec2(0.035, 0.0)).r - b0, texture2D(uNoise, bu + vec2(0.0, 0.035)).r - b0) * (vKind < 0.5 ? 14.0 : 7.0);
        vec3 N = normalize(vec3(q - g, sqrt(max(0.05, 1.0 - dot(q, q)))));
        float crest = smoothstep(0.25, 0.75, b0);
        vec3 col;
        if (vKind < 0.5) {
          // Fire: white hot only at its heart and only at first. The crests of its billows burn yellow, their sides
          // orange and the creases and tops cool to soot, so it has a body rather than a flat fill.
          float heat = 0.92 - vK * 0.95 - d * d * 0.34 + (crest - 0.5) * 0.42 + (N.z - 0.75) * 0.35 - max(N.y, 0.0) * 0.16;
          // (Not far past white: on High anything brighter blooms, and up close the shapes drown in it.)
          col = vec3(0.16, 0.07, 0.06);
          col = mix(col, vec3(0.75, 0.13, 0.04), smoothstep(0.02, 0.14, heat));
          col = mix(col, vec3(1.2, 0.46, 0.05), smoothstep(0.2, 0.34, heat));
          col = mix(col, vec3(1.35, 1.0, 0.15), smoothstep(0.46, 0.6, heat));
          col = mix(col, vec3(1.8, 1.7, 1.25), smoothstep(0.8, 0.95, heat));
          // Thin flame at the rim: redder, not outlined.
          col *= mix(vec3(0.95, 0.5, 0.3), vec3(1.0), smoothstep(0.0, 0.22, rim));
        } else {
          // Smoke and dust: lit by the scene's own lights in toon bands, a ball of smaller lumps (cauliflower billows).
          vec3 irr = ambientLightColor;
          #if NUM_HEMI_LIGHTS > 0
            irr += getHemisphereLightIrradiance(hemisphereLights[0], N);
          #endif
          #if NUM_DIR_LIGHTS > 0
            float ndl;
            #pragma unroll_loop_start
            for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
              ndl = dot(N, directionalLights[i].direction) + (n - 0.5) * 0.35;
              irr += directionalLights[i].color * (smoothstep(-0.15, 0.05, ndl) * 0.6 + smoothstep(0.35, 0.5, ndl) * 0.4);
            }
            #pragma unroll_loop_end
          #endif
          // Blast smoke frames the fire dark, then pales as it clears.
          col = mix(vColor.rgb, vec3(0.5, 0.48, 0.5), thin * 0.7) * irr * RECIPROCAL_PI;
          // Shade goes cool, as in the toon world around it; the lit side stays warm.
          float lum = dot(col, vec3(0.3, 0.55, 0.15));
          col = mix(col * vec3(0.86, 0.9, 1.12), col, smoothstep(0.1, 0.45, lum));
          // Fresh smoke glows from the fire under it.
          col += vec3(1.4, 0.45, 0.08) * (1.0 - smoothstep(0.0, 0.3, vK)) * clamp(0.6 - N.y, 0.0, 1.0) * vColor.a;
          // Dark in the creases between billows, and no hard rim: smoke, not stone.
          col *= 0.84 + 0.2 * crest;
        }
        // Soft at the edge: flame feathers out, smoke more so.
        gl_FragColor = vec4(col, smoothstep(0.0, (vKind < 0.5 ? 0.2 : 0.32) * (vColor.a > 1.1 ? 1.5 : 1.0 - 0.7 * smoothstep(9.0, 22.0, vDepth)), rim) * (vColor.a > 1.1 ? 0.8 : 1.0 - 0.75 * thin));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    lights: true,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
}

/** Glow: the flash, a halo of heat, and sparks streaked along their flight. Adds light, so nothing to sort. */
function glowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      ${PIECE_VERT}
      varying float vKind;
      varying float vFade;
      uniform float fogNear;
      uniform float fogFar;
      void main() {
        float age = uTime - aStart.w;
        float k = age / max(aVel.w, 0.001);
        if (age < 0.0 || k >= 1.0) HIDE
        float kind = aShape.z;
        vec4 mvPosition;
        vec2 corner = position.xy;
        if (kind > 5.5) {
          // A knockout's starburst: snaps open, a little behind the rider, so they tumble in front of it.
          mvPosition = toView(aStart.xyz);
          mvPosition.xyz += normalize(mvPosition.xyz) * 1.4;
          float size = mix(aShape.x, aShape.y, 1.0 - pow(1.0 - min(1.0, k * 1.6), 4.0));
          size *= 1.0 + 0.6 * smoothstep(9.0, 26.0, -mvPosition.z);
          mvPosition.xy += corner * size;
        } else if (kind > 4.5) {
          // A beam: stands on the ground, shoots up, then narrows away. Set behind the rider, so it never covers them.
          mvPosition = toView(aStart.xyz);
          mvPosition.xyz += normalize(mvPosition.xyz) * 1.2;
          float up = 1.0 - pow(1.0 - min(1.0, k * 4.0), 3.0);
          float wide = aShape.x * (1.0 - smoothstep(0.55, 1.0, k)) * (1.0 + 0.5 * smoothstep(9.0, 26.0, -mvPosition.z));
          mvPosition.xy += vec2(corner.x * wide, (corner.y + 0.5) * aShape.y * up);
        } else if (kind > 3.5) {
          // A lick of flame: a tongue from its root to its tip, stretched along its flight as seen on screen.
          vec3 dir = normalize(aVel.xyz);
          float far = 1.0 + 0.35 * smoothstep(9.0, 26.0, distance(cameraPosition, aStart.xyz));
          float L = aShape.x * far * (0.45 + 0.55 * min(1.0, k * 4.0)) * (1.0 - 0.5 * smoothstep(0.5, 1.0, k));
          float W = aShape.y * far;
          vec3 root = aStart.xyz + aVel.xyz * (1.0 - exp(-5.0 * age)) / 5.0;
          mvPosition = toView(root);
          vec2 axis = (mat3(viewMatrix) * dir).xy * L;
          float len = length(axis);
          axis = len > 0.001 ? axis / len : vec2(0.0, 1.0);
          // Seen end on it still shows a stub.
          len = max(len, W * 0.8);
          mvPosition.xy += axis * (corner.x + 0.5) * len + vec2(-axis.y, axis.x) * corner.y * W;
        } else if (kind > 2.5) {
          // A twinkle: tossed up, slows and hangs, popping in and shrinking away.
          mvPosition = toView(aStart.xyz + aVel.xyz * (1.0 - exp(-4.0 * age)) / 4.0);
          float size = mix(aShape.x, aShape.y, smoothstep(0.0, 0.2, k)) * (1.0 - smoothstep(0.55, 1.0, k));
          // From far off it's drawn bigger, so it still reads on a phone.
          size *= 1.0 + 0.6 * smoothstep(9.0, 26.0, -mvPosition.z);
          mvPosition.xy += corner * size;
        } else if (kind > 1.5) {
          // A spark: thrown, slowed and falling, drawn as a streak along its flight on screen.
          float drag = 1.6;
          float e = exp(-drag * age);
          vec3 pos = aStart.xyz + aVel.xyz * (1.0 - e) / drag - vec3(0.0, 7.0 * age * age, 0.0);
          vec3 vel = aVel.xyz * e - vec3(0.0, 14.0 * age, 0.0);
          mvPosition = toView(pos);
          vec2 v = (mat3(viewMatrix) * vel).xy;
          float len = length(v);
          vec2 axis = len > 0.001 ? v / len : vec2(1.0, 0.0);
          vec2 side = vec2(-axis.y, axis.x);
          float L = aShape.x + len * 0.04;
          float W = aShape.y * (1.0 - 0.5 * k);
          mvPosition.xy += axis * (corner.x - 0.5) * L + side * corner.y * W;
        } else {
          float pop = kind < 0.5 ? 1.0 - pow(1.0 - min(1.0, k * 2.5), 2.0) : 1.0 - pow(1.0 - k, 3.0);
          float size = mix(aShape.x, aShape.y, pop);
          float ang = aShape.w * 6.2832;
          float c = cos(ang), s = sin(ang);
          mvPosition = toView(aStart.xyz);
          // Never so big it whites out the view up close.
          size = min(size, max(0.5, -mvPosition.z) * (kind < 0.5 ? 0.42 : 0.6));
          // Pulled toward the camera, so the ground doesn't cut it in half.
          mvPosition.xyz += normalize(-mvPosition.xyz) * size * 0.35;
          mvPosition.xy += vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * size;
        }
        gl_Position = projectionMatrix * mvPosition;
        vUv = corner * 2.0;
        vK = k;
        vSeed = aShape.w;
        vKind = kind;
        vColor = aColor;
        vFade = 1.0 - smoothstep(fogNear, fogFar, -mvPosition.z);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vK;
      varying float vSeed;
      varying vec4 vColor;
      varying float vKind;
      varying float vFade;
      void main() {
        if (vKind > 5.5) {
          // A jagged comic-book star, no two points the same length: white, then gold, then the team's color at the tips.
          // It hollows out from the middle and is gone.
          float turn = atan(vUv.y, vUv.x) / 6.2832 + vSeed;
          float p = turn * 11.0;
          float tip = 1.0 - abs(fract(p) * 2.0 - 1.0);
          float reach = 0.72 + 0.28 * fract(sin(mod(floor(p), 11.0) * 12.99 + floor(vSeed * 50.0)) * 437.5);
          float edge = mix(0.5, reach, tip);
          float s = length(vUv) / edge;
          float px = max(fwidth(length(vUv)) / edge, 0.01) * 1.5;
          float hole = smoothstep(0.3, 1.0, vK) * 1.05;
          float cover = (1.0 - smoothstep(1.0 - px, 1.0, s)) * smoothstep(hole - px, hole, s + (hole < 0.001 ? 1.0 : 0.0));
          if (cover < 0.01) discard;
          vec3 c = mix(vec3(1.0), vec3(1.0, 0.64, 0.1), smoothstep(0.46 - px, 0.46, s));
          c = mix(c, vColor.rgb, smoothstep(0.7 - px, 0.7, s));
          gl_FragColor = linearToOutputTexel(vec4(c, 1.0)) * cover * vFade;
          return;
        }
        if (vKind > 4.5) {
          // Hard-edged, bright down the sides, with arrowheads streaming up it, thinning out toward the top.
          float h = vUv.y * 0.5 + 0.5;
          float ax = abs(vUv.x);
          float arrow = step(0.5, fract(h * 5.0 + ax * 0.35 - vK * 3.0));
          float side = step(0.8, ax);
          vec3 c = mix(vColor.rgb, vec3(1.0), max(side * 0.45, arrow * 0.14));
          float cover = (0.62 + 0.23 * arrow + 0.38 * side) * (1.0 - smoothstep(0.3, 1.0, h)) * (1.0 - smoothstep(0.7, 1.0, vK)) * vFade;
          gl_FragColor = linearToOutputTexel(vec4(c, 1.0)) * min(cover, 1.0);
          return;
        }
        if (vKind > 3.5) {
          // Flame in flat steps of heat with hard edges: white-yellow at the root, orange, then red, wagging to a point.
          float u = vUv.x * 0.5 + 0.5;
          float y = vUv.y + 0.3 * u * u * sin(u * 5.0 + vSeed * 40.0 - vK * 7.0);
          float wide = 1.5 * sqrt(u + 0.015) * pow(1.0 - u, 0.85) * (1.0 - 0.85 * vK * vK);
          float in_ = 1.0 - abs(y) / max(wide, 0.001);
          float px = max(fwidth(in_), 0.02);
          float cover = smoothstep(0.0, px, in_);
          // The tips thin out to nothing, like flame does, rather than ending in a solid point.
          cover *= 1.0 - 0.8 * smoothstep(0.5, 1.0, u);
          if (cover < 0.01) discard;
          float heat = in_ * 0.75 + (1.0 - u) * 0.45 - vK * 0.7;
          vec3 c = vec3(0.62, 0.07, 0.02);
          c = mix(c, vec3(1.0, 0.27, 0.02), step(0.08, heat));
          c = mix(c, vec3(1.15, 0.68, 0.06), step(0.34, heat));
          c = mix(c, vec3(1.3, 1.15, 0.62), step(0.64, heat));
          gl_FragColor = linearToOutputTexel(vec4(c, 1.0)) * cover * vFade;
          return;
        }
        if (vKind > 2.5) {
          // A solid four-point star, white at heart. It covers what's behind it, as light added to a bright field only turns white.
          float star = sqrt(abs(vUv.x)) + sqrt(abs(vUv.y));
          float cover = (1.0 - smoothstep(0.9, 1.0, star)) * vFade;
          vec3 c = mix(vec3(1.0), vColor.rgb, smoothstep(0.45, 0.65, star));
          gl_FragColor = linearToOutputTexel(vec4(c, 1.0)) * cover;
          return;
        }
        float d = length(vUv);
        float v;
        if (vKind < 0.5) {
          // The flash: a white-hot core with sharp rays, gone in a blink.
          float a = atan(vUv.y, vUv.x) + vSeed * 6.2832;
          float rays = pow(abs(cos(a * 2.5)), 24.0) + 0.7 * pow(abs(cos(a * 3.5 + 1.3)), 40.0);
          float body = 1.0 - smoothstep(0.0, 1.0, d);
          v = body * body * body * 1.4 + rays * (1.0 - smoothstep(0.1, 1.0, d)) * 1.1 + (1.0 - smoothstep(0.16, 0.24, d)) * 1.5;
          v *= 1.0 - vK * vK;
        } else if (vKind < 1.5) {
          v = pow(max(0.0, 1.0 - d), 2.4) * (1.0 - vK) * (1.0 - vK);
        } else {
          // A needle: fat and white at the front, drawn out to nothing behind.
          float along = vUv.x * 0.5 + 0.5;
          float wide = along * along * (1.0 - smoothstep(0.86, 1.0, along)) + 0.02;
          float across = max(0.0, 1.0 - abs(vUv.y) / wide);
          v = across * (0.35 + 1.3 * along) * (1.0 - vK * 0.7);
        }
        // Hotter colors cool as they go.
        vec3 col = mix(vColor.rgb, vColor.rgb * vec3(1.0, 0.55, 0.3), vK * vColor.a);
        // Not turned to screen colors, on purpose: Low and Normal add this straight onto the finished picture, where
        // that step would lift the faint edges into a solid white slab. High adds it to linear light either way.
        // Alpha 0 with this blending: only adds, covers nothing.
        gl_FragColor = vec4(col * v * vFade, 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    fog: true,
  });
}

/** Marks on the ground: the shock ring racing out to the blast's reach, and the scorch left behind. */
function markMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uNoise: { value: null } }]),
    vertexShader: /* glsl */ `
      ${PIECE_VERT}
      varying float vKind;
      #include <fog_pars_vertex>
      void main() {
        float age = uTime - aStart.w;
        float k = age / max(aVel.w, 0.001);
        if (age < 0.0 || k >= 1.0) HIDE
        float kind = aShape.z;
        // Lies on the ground's slope (aVel.xyz is its normal), a hair above it.
        vec3 up = normalize(aVel.xyz);
        vec3 t = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
        vec3 b = cross(t, up);
        float r = kind < 0.5 ? mix(aShape.x, aShape.y, 1.0 - pow(1.0 - k, 3.0)) : aShape.x * (0.75 + 0.25 * min(1.0, age * 12.0));
        vec3 pos = aStart.xyz + up * 0.06 + (t * position.x + b * position.y) * 2.0 * r;
        vec4 mvPosition = toView(pos);
        gl_Position = projectionMatrix * mvPosition;
        vUv = position.xy * 2.0;
        vK = k;
        vSeed = aShape.w;
        vKind = kind;
        vColor = aColor;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      varying vec2 vUv;
      varying float vK;
      varying float vSeed;
      varying vec4 vColor;
      varying float vKind;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float d = length(vUv);
        float a;
        vec3 col = vColor.rgb;
        if (vKind < 0.5) {
          // A bright band, crisp on its outer edge, fading as it spreads.
          a = smoothstep(0.7, 0.95, d) * (1.0 - smoothstep(0.97, 1.0, d));
          a *= (1.0 - vK) * (1.0 - vK);
        } else if (vKind > 1.5) {
          // The fire's light on the ground around it.
          a = pow(max(0.0, 1.0 - d), 1.6) * (1.0 - vK) * (1.0 - vK);
        } else {
          float n = texture2D(uNoise, vUv * 0.42 + vSeed * 3.0).r;
          float ang = atan(vUv.y, vUv.x);
          float rays = pow(abs(sin(ang * 3.5 + vSeed * 20.0)), 4.0) * 0.22;
          float shape = d - rays + (n - 0.5) * 0.5;
          a = 1.0 - smoothstep(0.5, 0.62, shape);
          // Darkest in the middle.
          col *= 0.55 + 0.45 * smoothstep(0.0, 0.6, d);
          a *= 1.0 - smoothstep(0.6, 1.0, vK);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a * vColor.a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    fog: true,
  });
}

const tmpColor = new THREE.Color();
/** Linear RGB of a CSS color, times `boost`. */
function lin(css: string, boost = 1): [number, number, number] {
  tmpColor.set(css);
  return [tmpColor.r * boost, tmpColor.g * boost, tmpColor.b * boost];
}
const SMOKE_TINT = lin("#6f6675");
const DUST_TINT = lin("#ecdcbc");
const EARTH_TINT = lin("#6b5240");

/** Explosions, drawn by the GPU from when and how each piece was thrown (see the note above Batch). */
class Blasts {
  private puffs: Batch;
  /** Missile smoke: apart from the blasts, so a sky full of missiles never cuts an explosion short. */
  private trails: Batch;
  private glow: Batch;
  private marks: Batch;
  private mats: THREE.ShaderMaterial[];
  private time = 0;
  /** How strong the blasts' light was when last lit, and when that was. */
  private light = 0;
  private litAt = -Infinity;
  /** Which this is of the blasts going off together. */
  private chain = 0;

  constructor(scene: THREE.Scene) {
    const noise = noiseTexture();
    const puff = puffMaterial();
    const glow = glowMaterial();
    const mark = markMaterial();
    puff.uniforms.uNoise.value = noise;
    mark.uniforms.uNoise.value = noise;
    this.mats = [puff, glow, mark];
    // Marks after the ground and the sea, then puffs, then glow over both.
    this.marks = new Batch(scene, MARK_CAP, mark, 1);
    this.puffs = new Batch(scene, PUFF_CAP, puff, 2);
    this.trails = new Batch(scene, TRAIL_CAP, puff, 2);
    this.glow = new Batch(scene, GLOW_CAP, glow, 4);
  }

  /** One explosion at (x, y, z); `small` for a grenade's. `amount` thins the pieces (Calm effects, Low graphics). */
  spawn(x: number, y: number, z: number, small: boolean, amount: number, reach = small ? 5 : 6): void {
    const t = this.time;
    // One that reaches less than the usual (the Night Bat's shells) is a smaller, tighter burst.
    const fit = Math.sqrt(reach / (small ? 5 : 6));
    // No two alike: each bursts out its own way, and ones going off together (a volley of grenades) take turns at big,
    // small and between, so they read as one uneven chain and not a row of copies. Looks only: the shock ring always
    // runs out to the real reach.
    this.chain = t - this.litAt < 0.4 ? this.chain + 1 : 0;
    const s = fit * (small ? 1 : 1.3) * [1.3, 0.72, 1][this.chain % 3] * (0.93 + Math.random() * 0.14);
    const lean = Math.random() * Math.PI * 2;
    const leanX = Math.cos(lean) * 2.6 * s;
    const leanZ = Math.sin(lean) * 2.6 * s;
    const many = (n: number) => Math.max(2, Math.round(n * Math.max(0.35, amount)));
    const r = Math.random;
    // The flash and the heat around it.
    this.glow.add([x, y + 0.7 * s, z, t], [0, 0, 0, 0.09], [1.4 * s, 3.4 * s, FLASH, r()], [2, 1.6, 0.85, 0.2]);
    this.glow.add([x, y + 0.8 * s, z, t], [0, 0, 0, 0.34], [3 * s, 6.4 * s, HALO, r()], [0.7, 0.24, 0.05, 0.6]);
    // Smoke: rolls up out of the fire in a column of small billows and hangs, breaking apart.
    const smoke = many(small ? 10 : 14);
    for (let i = 0; i < smoke; i++) {
      const a = (i / smoke) * Math.PI * 2 + r() * 0.8;
      const out = 0.25 + r() * 0.75;
      const lift = r();
      this.puffs.add(
        [x + Math.cos(a) * out * 0.5 * s, y + (0.9 + lift * 1.2) * s, z + Math.sin(a) * out * 0.5 * s, t + 0.03 + r() * 0.1],
        [Math.cos(a) * out * 2.4 * s + leanX * 0.6, (1.6 + lift * 3) * s, Math.sin(a) * out * 2.4 * s + leanZ * 0.6, 0.8 + r() * 0.6],
        [(0.9 + r() * 0.4) * s, (1.7 + r() * 1.2) * s, SMOKE, r()],
        [SMOKE_TINT[0], SMOKE_TINT[1], SMOKE_TINT[2], 1],
      );
    }
    // A ring of dust kicked out low along the ground.
    const dust = many(small ? 10 : 14);
    for (let i = 0; i < dust; i++) {
      const a = (i / dust) * Math.PI * 2 + r() * 0.5;
      const sp = (6.5 + r() * 3.5) * s;
      this.puffs.add(
        [x + Math.cos(a) * 0.8 * s, y + 0.15, z + Math.sin(a) * 0.8 * s, t + 0.02],
        [Math.cos(a) * sp, 0.3 + r() * 0.5, Math.sin(a) * sp, 0.4 + r() * 0.3],
        [0.45 * s, (0.95 + r() * 0.45) * s, DUST, r()],
        [DUST_TINT[0], DUST_TINT[1], DUST_TINT[2], 0],
      );
    }
    // The fireball: hot puffs thrown out and up from the middle.
    const fire = many(small ? 11 : 15);
    for (let i = 0; i < fire; i++) {
      const a = r() * Math.PI * 2;
      const up = 0.08 + r() * 0.87;
      const out = Math.sqrt(1 - up * up);
      // Uneven on purpose: most stay in the ball, a few smaller ones shoot well out of it.
      const wild = r() * r();
      const sp = (6 + wild * 24) * s;
      const big = 1 - wild * 0.45;
      this.puffs.add(
        [x + Math.cos(a) * out * 0.3 * s, y + (0.45 + up * 0.35) * s, z + Math.sin(a) * out * 0.3 * s, t + r() * 0.04],
        [Math.cos(a) * out * sp + leanX, up * sp * 0.9, Math.sin(a) * out * sp + leanZ, 0.36 + r() * 0.24],
        [(0.7 + r() * 0.4) * big * s, (1.7 + r() * 0.8) * big * s, FIRE, r()],
        [0, 0, 0, 0],
      );
    }
    // Sparks, streaking out and falling.
    const sparks = many(small ? 16 : 24);
    for (let i = 0; i < sparks; i++) {
      const a = r() * Math.PI * 2;
      const up = -0.1 + r() * 1.05;
      const out = Math.sqrt(Math.max(0, 1 - up * up));
      const sp = 11 + r() * 13;
      this.glow.add(
        [x, y + 0.6 * s, z, t + r() * 0.05],
        [Math.cos(a) * out * sp, up * sp, Math.sin(a) * out * sp, 0.3 + r() * 0.35],
        [0.3, 0.13, SPARK, r()],
        [3.2, 2.2, 0.9, 1],
      );
    }
    // Its light on everything near (see BLAST in atmos.ts). Blasts going off together share one light, between them.
    const old = this.lightNow();
    const w = 1 / (1 + old);
    BLAST.x += (x - BLAST.x) * w;
    BLAST.y += (y + 1.2 * s - BLAST.y) * w;
    BLAST.z += (z - BLAST.z) * w;
    this.light = Math.min(1.1, old + 0.8 * s);
    this.litAt = t;
    // On the ground (not in the air or over water): the shock ring out to the blast's reach, and a scorch mark.
    const ground = surfaceHeight(x, z);
    if (Math.abs(y - ground) < 0.8 && !isWater(x, z)) {
      const h = 1.2;
      const nx = -(surfaceHeight(x + h, z) - surfaceHeight(x - h, z)) / (2 * h);
      const nz = -(surfaceHeight(x, z + h) - surfaceHeight(x, z - h)) / (2 * h);
      this.marks.add([x, ground, z, t], [nx, 1, nz, 0.6], [(small ? 6 : 8) * fit, 0, LIT, r()], [1.6, 0.62, 0.12, 0.85]);
      this.marks.add([x, ground, z, t], [nx, 1, nz, 0.34], [0.6, reach * 1.05, RING, r()], [1, 0.9, 0.62, 0.9]);
      this.marks.add([x, ground, z, t], [nx, 1, nz, 7], [(small ? 2.8 : 3.6) * fit, 0, SCORCH, r()], [0.07, 0.05, 0.055, 0.72]);
    }
  }

  muzzle(x: number, y: number, z: number, heading: number, size: number, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    // Set back a little from where the shot starts, so it comes out of the shooter rather than hanging in front.
    x -= fx * 0.6 * size;
    z -= fz * 0.6 * size;
    // A white-hot star at the barrel, gone in a blink, never the same twice.
    this.glow.add([x + fx * 0.3 * size, y, z + fz * 0.3 * size, t], [0, 0, 0, 0.075], [0.7 * size, (1.5 + r() * 0.3) * size, FLASH, r()], [1.1, 0.4, 0.06, 0.4]);
    // Licks of flame: a long one down the barrel, shorter ones splayed round it, so it's a shape from every side.
    const n0 = Math.round((size > 0.6 ? 6 : 3) * (0.5 + 0.5 * amount));
    for (let i = 0; i <= n0; i++) {
      const round = ((i + r() * 0.5) / n0) * Math.PI * 2;
      const splay = i === 0 ? 0 : 0.5 + r() * 0.45;
      const side = Math.cos(round) * Math.sin(splay);
      const sp = (i === 0 ? 5 : 3.5) * size;
      const ahead = Math.cos(splay);
      this.glow.add(
        [x + fx * 0.15 * size, y, z + fz * 0.15 * size, t],
        [(fx * ahead + fz * side) * sp, Math.sin(round) * Math.sin(splay) * sp, (fz * ahead - fx * side) * sp, i === 0 ? 0.12 : 0.08 + r() * 0.04],
        [(i === 0 ? 2.3 : 1 + r() * 0.5) * size, (i === 0 ? 0.85 : 0.55) * size, LICK, r()],
        [0, 0, 0, 0],
      );
    }
    // Streaks thrown out ahead of it in a narrow cone.
    const n = Math.max(2, Math.round((3 + 5 * size) * amount));
    for (let i = 0; i < n; i++) {
      const a = heading + (r() - 0.5) * 0.75;
      const sp = (12 + r() * 12) * (0.6 + 0.4 * size);
      this.glow.add([x, y, z, t], [Math.sin(a) * sp, (r() - 0.35) * 5, Math.cos(a) * sp, 0.09 + r() * 0.1], [0.3 * size, 0.16 * size, SPARK, r()], [2.4, 1.2, 0.25, 1]);
    }
    // And a little smoke, for the bigger guns.
    if (size > 0.6) {
      for (let i = 0; i < 3; i++) {
        const sp = 2 + r() * 3;
        this.trails.add([x + fx * 0.4, y, z + fz * 0.4, t + 0.03], [fx * sp + r() - 0.5, 0.5 + r(), fz * sp + r() - 0.5, 0.35 + r() * 0.3], [0.3 * size, (0.8 + r() * 0.4) * size, SMOKE, r()], [0.75, 0.73, 0.7, 1.2]);
      }
    }
  }

  cannon(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, open: boolean, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const l = Math.hypot(vx, vy, vz) || 1;
    const [ux, uy, uz] = [vx / l, vy / l, vz / l];
    // Two ways square to the barrel: level, and up over it.
    const flat = Math.hypot(ux, uz) || 1;
    const [ax, az] = [uz / flat, -ux / flat];
    const [bx, by, bz] = [uy * az, uz * ax - ux * az, -uy * ax];
    // Down its own barrel it all starts a few meters out, clear of the eye.
    const at = open ? 3.4 : 0;
    const [ox, oy, oz] = [x + ux * at, y + uy * at, z + uz * at];
    const round = (a: number): [number, number, number] => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return [ax * c + bx * s, by * s, az * c + bz * s];
    };
    this.glow.add([ox, oy, oz, t], [0, 0, 0, open ? 0.05 : 0.09], [0.9 * size, (open ? 1.5 : 3) * size, FLASH, r()], [1.4, 0.7, 0.2, 0.4]);
    this.glow.add([ox, oy, oz, t], [0, 0, 0, open ? 0.14 : 0.2], [1.6 * size, (open ? 3 : 5) * size, HALO, r()], [0.8, 0.3, 0.06, 0.6]);
    // The tongue down the barrel (not at your own eye), a few licks end to end so it lies along the shot's own way; and
    // jets of flame out round it.
    for (let i = 0; i < 4 && !open; i++) {
      const on = i * 1.15 * size;
      this.glow.add([ox + ux * on, oy + uy * on, oz + uz * on, t + i * 0.012], [ux * 7 * size, uy * 7 * size, uz * 7 * size, 0.15 - i * 0.015], [2.3 * size, (1.3 - i * 0.2) * size, LICK, r()], [0, 0, 0, 0]);
    }
    // No two the same length, or it's a flower and not a blast.
    const jets = Math.round((open ? 11 : 7) * (0.5 + 0.5 * amount));
    const turn = r() * Math.PI * 2;
    for (let i = 0; i < jets; i++) {
      const [sx, sy, sz] = round(turn + ((i + r() * 1.1) / jets) * Math.PI * 2);
      const [out, on] = open ? [6, 1] : [3.2, 3.4];
      const long = open ? 0.35 + r() * r() * 1.5 : 0.75 + r() * 0.6;
      const sp = size * (0.6 + long * 0.6);
      const rim = (open ? 0.35 + r() * 0.35 : 0.1) * size;
      this.glow.add(
        [ox + sx * rim, oy + sy * rim, oz + sz * rim, t],
        [(sx * out + ux * on) * sp, (sy * out + uy * on) * sp, (sz * out + uz * on) * sp, 0.1 + r() * 0.06],
        [(open ? 1.3 : 1.9) * long * size, (open ? 0.3 + 0.2 * long : 0.7) * size, LICK, r()],
        [0, 0, 0, 0],
      );
    }
    // The smoke ring: opens outward round the shot, so it frames what's aimed at and never covers it.
    const ring = Math.max(5, Math.round((open ? 14 : 11) * amount));
    for (let i = 0; i < ring; i++) {
      const [sx, sy, sz] = round(((i + r() * 0.5) / ring) * Math.PI * 2);
      const out = (open ? 5.5 : 3.6) * size * (0.85 + r() * 0.3);
      const on = open ? 0.5 : 2.4 * size;
      const rim = (open ? 0.9 : 0.25) * size;
      this.trails.add(
        [ox + sx * rim, oy + sy * rim, oz + sz * rim, t + 0.02],
        [sx * out + ux * on, sy * out + uy * on, sz * out + uz * on, (open ? 0.28 : 0.55) + r() * 0.2],
        [0.35 * size, (0.8 + r() * 0.4) * size, SMOKE, r()],
        [0.72, 0.66, 0.62, 1.2],
      );
    }
    // Sparks, ahead of it in a cone.
    const sparks = Math.max(3, Math.round(12 * size * amount));
    for (let i = 0; i < sparks; i++) {
      const [sx, sy, sz] = round(r() * Math.PI * 2);
      const wide = open ? 7 + r() * 8 : r() * 7;
      const sp = 14 + r() * 16;
      this.glow.add([ox, oy, oz, t], [ux * sp + sx * wide, uy * sp + sy * wide, uz * sp + sz * wide, 0.14 + r() * 0.16], [0.3 * size, 0.1 * size, SPARK, r()], [2.4, 1.1, 0.25, 1]);
    }
  }

  /** The ground a shell throws up: earth and smoke in a column, and for a `big` one flames left in its crater. */
  column(x: number, y: number, z: number, reach: number, big: boolean, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const s = Math.sqrt(reach / 5);
    if (isWater(x, z)) return;
    const n = Math.max(4, Math.round((big ? 14 : 8) * amount));
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const lean = r() * 1.6 * s;
      const up = (6 + (i / n) * (big ? 13 : 8)) * s;
      this.puffs.add(
        [x + Math.cos(a) * 0.3 * s, y + 0.3, z + Math.sin(a) * 0.3 * s, t + 0.02 + r() * 0.05],
        [Math.cos(a) * lean, up, Math.sin(a) * lean, 0.6 + r() * 0.45],
        [0.6 * s, (1.1 + r() * 0.7) * s, SMOKE, r()],
        [EARTH_TINT[0], EARTH_TINT[1], EARTH_TINT[2], 0.6],
      );
    }
    if (!big) return;
    // Flames licking on round the crater, dying down.
    const fires = Math.round(12 * amount);
    for (let i = 0; i < fires; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * reach * 0.5;
      const [fx, fz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
      const late = r() * 0.8;
      this.glow.add([fx, surfaceHeight(fx, fz) + 0.05, fz, t + 0.25 + late], [0, 0.8, 0, 0.35 + r() * 0.25], [(1.5 - late * 0.8) * s, 0.75 * s, LICK, r()], [0, 0, 0, 0]);
    }
  }

  /** Unlike a shot or a hit, it doesn't burst: a ring spreads on the ground and solid stars float up and hang. */
  pickup(x: number, y: number, z: number, css: string, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const [cr, cg, cb] = lin(css);
    this.glow.add([x, y + 0.9, z, t], [0, 0, 0, 0.45], [1.5, 3, HALO, r()], [cr * 0.9 + 0.1, cg * 0.9 + 0.1, cb * 0.9 + 0.1, 0]);
    const n = Math.max(4, Math.round(10 * amount));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.4;
      const out = 1.1 + r() * 1.1;
      this.glow.add(
        [x + Math.cos(a) * 0.7, y + 0.3 + r() * 0.5, z + Math.sin(a) * 0.7, t + r() * 0.15],
        [Math.cos(a) * out, (5 + r() * 5), Math.sin(a) * out, 0.55 + r() * 0.3],
        [0.2, (0.6 + r() * 0.35), TWINKLE, r()],
        i % 2 ? [1, 0.64, 0.1, 0] : [cr, cg, cb, 0],
      );
    }
    const ground = surfaceHeight(x, z);
    if (Math.abs(y - ground) < 1.5) this.marks.add([x, ground, z, t], [0, 1, 0, 0.6], [0.6, 2.8, RING, r()], [cr, cg, cb, 1]);
  }

  /** A rider popped: one big starburst behind them, and stars thrown out all round. */
  knockout(x: number, y: number, z: number, css: string, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const [cr, cg, cb] = lin(css);
    this.glow.add([x, y + 0.7, z, t], [0, 0, 0, 0.42], [1.2, 6, POP, r()], [cr, cg, cb, 0]);
    const n = Math.max(5, Math.round(10 * amount));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const sp = 9 + r() * 7;
      this.glow.add(
        [x + Math.cos(a) * 0.8, y + 0.7, z + Math.sin(a) * 0.8, t + 0.05],
        [Math.cos(a) * sp, 3 + r() * 9, Math.sin(a) * sp, 0.55 + r() * 0.35],
        [0.3, 0.7 + r() * 0.45, TWINKLE, r()],
        i % 2 ? [1, 0.64, 0.1, 0] : [cr, cg, cb, 0],
      );
    }
    const ground = surfaceHeight(x, z);
    if (Math.abs(y - ground) < 2) this.marks.add([x, ground, z, t], [0, 1, 0, 0.45], [0.8, 4, RING, r()], [cr, cg, cb, 1]);
  }

  /** The biggest moment there is, so it's like nothing else: a tall beam in the flag's color, and stars climbing round it, wide of the rider's face. */
  flagGrab(x: number, y: number, z: number, css: string, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const [cr, cg, cb] = lin(css);
    // From the ground up, even when a flyer took it.
    const ground = surfaceHeight(x, z);
    const foot = Math.min(y, ground);
    this.glow.add([x, foot, z, t], [0, 0, 0, 1], [1.9, 12 + y - foot, BEAM, r()], [cr, cg, cb, 0]);
    const n = Math.max(5, Math.round(12 * amount));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.3;
      this.glow.add(
        [x + Math.cos(a) * 1.9, y + r() * 1.5, z + Math.sin(a) * 1.9, t + r() * 0.3],
        [Math.cos(a) * 1.5, 11 + r() * 13, Math.sin(a) * 1.5, 0.6 + r() * 0.35],
        [0.2, 0.6 + r() * 0.35, TWINKLE, r()],
        [cr, cg, cb, 0],
      );
    }
    if (Math.abs(y - ground) < 1.5) {
      this.marks.add([x, ground, z, t], [0, 1, 0, 0.6], [0.8, 4.2, RING, r()], [cr, cg, cb, 1]);
      this.marks.add([x, ground, z, t + 0.18], [0, 1, 0, 0.6], [0.6, 3, RING, r()], [1, 1, 1, 1]);
    }
  }

  hit(x: number, y: number, z: number, dx: number, dz: number, css: string, big: boolean, amount: number): void {
    const t = this.time;
    const r = Math.random;
    const s = big ? 1.4 : 1;
    const l = Math.hypot(dx, dz) || 1;
    const [cr, cg, cb] = lin(css);
    this.glow.add([x, y, z, t], [0, 0, 0, 0.075], [0.6 * s, 1.35 * s, FLASH, r()], [0.6 + cr, 0.6 + cg, 0.6 + cb, 0]);
    // Sparks burst off it, most of them on along the shot's way.
    const n = Math.max(3, Math.round((big ? 14 : 9) * amount));
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const up = -0.2 + r() * 1.1;
      const out = Math.sqrt(Math.max(0, 1 - up * up));
      const sp = (6 + r() * 8) * s;
      const white = i % 3 === 0;
      this.glow.add(
        [x, y, z, t],
        [Math.cos(a) * out * sp + (dx / l) * 5, up * sp, Math.sin(a) * out * sp + (dz / l) * 5, 0.16 + r() * 0.18],
        [0.22 * s, 0.17 * s, SPARK, r()],
        white ? [2, 1.8, 1.4, 0] : [cr * 2 + 0.15, cg * 2 + 0.15, cb * 2 + 0.15, 0],
      );
    }
  }

  /** How strong the blasts' light is now: full at once, gone in LIGHT_LIFE seconds. */
  private lightNow(): number {
    const k = Math.max(0, 1 - (this.time - this.litAt) / LIGHT_LIFE);
    return this.light * k * k;
  }

  /**
   * Smoke behind a missile at (x, y, z) flying (vx, vy, vz): a puff every TRAIL_STEP meters it covers, so the trail is
   * even at any speed or frame rate. `owed` is the way covered since the last puff; returns what's owed now.
   */
  trail(x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number, css: string, size: number, amount: number, owed: number): number {
    const speed = Math.hypot(vx, vy, vz);
    const step = TRAIL_STEP / Math.max(0.35, amount);
    let way = owed + speed * dt;
    if (speed < 0.1) return way;
    const c = lin(css);
    // At most a few a frame, whatever the frame took.
    for (let i = 0; way >= step && i < 6; i++) {
      way -= step;
      // Back along the flight to where it was then, and out behind the tail.
      const back = (way + 0.7 * size) / speed;
      const r = Math.random;
      this.trails.add(
        [x - vx * back, y - vy * back, z - vz * back, this.time - way / speed],
        [(r() - 0.5) * 0.9 - vx * 0.03, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9 - vz * 0.03, 0.5 + r() * 0.35],
        [0.6 * size, (1 + r() * 0.4) * size, SMOKE, r()],
        // (Over 1 marks missile smoke, a little see-through: you look along your own.)
        [0.3 + c[0] * 0.75, 0.3 + c[1] * 0.75, 0.3 + c[2] * 0.75, 1.3],
      );
    }
    return Math.min(way, step);
  }

  update(dt: number): void {
    this.time += dt;
    for (const m of this.mats) m.uniforms.uTime.value = this.time;
    BLAST.w = this.lightNow();
    this.puffs.sync(this.time);
    this.trails.sync(this.time);
    this.glow.sync(this.time);
    this.marks.sync(this.time);
  }
}
