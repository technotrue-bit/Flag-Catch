/**
 * The dust a low helicopter's rotor blows up.
 *
 * DustRings: the blown circle on the ground under it, a soft ring of dust rolling outward from the spot under its
 * rotor, wide and thick right down low, shrinking and fading as it climbs. One instanced quad per helicopter, lying on
 * the ground and tilted to the slope, drawn by a small shader (no texture): a faint haze in the middle and a thicker,
 * lumpy band further out whose billows roll outward. Over grass a second ring shows the grass pressed flat: pale bands
 * rolling outward, as downwash does to a lawn. Over water it is a frothy patch with rings of ripples running out, also
 * blown by a plane's jet wash as it skims the sea (stretched out behind it).
 *
 * DustPuffs: soft clouds of dust thrown out from under it that swell, drift and thin away.
 *
 * Both take the scene's light (`light`, from World.light): pale in the midday sun, warm at sunset and dim and blue
 * under the moon, and both fade into the fog with distance, so the dust sits in the world instead of glowing on top of
 * it. Both are always in the scene with at least one (invisible) quad, so warmShaders builds their shaders before a
 * match.
 */
import * as THREE from "three";
import { decal } from "./decal";

const MAX = 24;
/**
 * The rings' turn (their `spin`) is kept below this and wraps back to 0: the billows and grass bands are made to
 * repeat exactly over it, so the wrap never shows, and the shader's numbers stay small enough for a phone.
 */
export const SPIN_WRAP = 32;

/** A smooth, lumpy pattern in a ring: `p.x` goes round (repeating every `per.x`), `p.y` outward (every `per.y`). */
const NOISE = /* glsl */ `
float washHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float washNoise(vec2 p, vec2 per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = washHash(mod(i, per));
  float b = washHash(mod(i + vec2(1.0, 0.0), per));
  float c = washHash(mod(i + vec2(0.0, 1.0), per));
  float d = washHash(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

const VERT = /* glsl */ `
#include <fog_pars_vertex>
attribute float aFade;
attribute float aSpin;
attribute vec3 aColor;
attribute float aKind;
varying float vKind;
varying vec2 vUv;
varying float vFade;
varying float vSpin;
varying vec3 vColor;
void main() {
  vUv = uv * 2.0 - 1.0;
  vFade = aFade;
  vSpin = aSpin;
  vColor = aColor;
  vKind = aKind;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vUv;
varying float vFade;
varying float vSpin;
varying vec3 vColor;
varying float vKind;
#include <fog_pars_fragment>
${NOISE}
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  // Round the ring (9 lumps, so it meets itself) and outward, rolling out as the rotor blows; it repeats every 8
  // outward, which is just where the turn wraps (SPIN_WRAP * 0.25), so the wrap never shows.
  vec2 p = vec2((atan(vUv.y, vUv.x) / 6.2831853 + 0.5) * 9.0, d * 3.0 - vSpin * 0.25);
  float n = washNoise(p, vec2(9.0, 8.0)) * 0.65 + washNoise(p * 2.0 + vec2(0.0, 3.0), vec2(18.0, 16.0)) * 0.35;
  float alpha;
  if (vKind > 1.5) {
    // Water: the blast flattens a patch of frothy, roughed-up water right under it, and rings of ripples run out
    // from it (13 pass in one turn, so they meet up at the wrap), broken up where the billows are thin.
    float ripples = smoothstep(0.55, 1.0, sin(d * 22.0 - vSpin * 2.5525440));
    float froth = (1.0 - smoothstep(0.0, 0.5, d)) * (0.4 + 0.6 * smoothstep(0.3, 0.8, n));
    alpha = (ripples * (0.35 + 0.65 * n) * smoothstep(0.12, 0.4, d) * (1.0 - smoothstep(0.55, 1.0, d)) * 0.7 + froth * 0.55);
  } else if (vKind > 0.5) {
    // Grass pressed flat by the blast catches the light: soft pale bands that roll outward from under the rotor
    // (11 of them pass in one turn, so they too meet up at the wrap), broken up by the billows, fading toward the edge.
    float waves = 0.5 + 0.5 * sin(d * 15.0 - vSpin * 2.1598449);
    alpha = waves * waves * (0.55 + 0.45 * n) * (1.0 - smoothstep(0.5, 1.0, d)) * smoothstep(0.05, 0.3, d) * 0.4;
  } else {
    // A thick band out where the blown dust piles up, lumpy and soft edged, a faint haze inside it.
    float band = smoothstep(0.12, 0.66, d) * (1.0 - smoothstep(0.6, 1.0, d));
    float billow = smoothstep(0.28, 0.82, n);
    alpha = (band * (0.35 + 0.65 * billow) + 0.2 * (1.0 - d) * (0.6 + 0.4 * n)) * 1.1;
  }
  gl_FragColor = vec4(vColor * uLight, alpha * vFade);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

/** The material's uniforms: the fog's, and the light the dust takes. */
function washUniforms(): { [k: string]: THREE.IUniform } {
  return THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) } }]);
}

/** What a ring shows: blown dust, grass pressed flat, or water roughed up with ripples running out. */
export const RingKind = { Dust: 0, Grass: 1, Water: 2 } as const;
export type RingKind = (typeof RingKind)[keyof typeof RingKind];

export class DustRings {
  /** The scene's light on the dust (see World.light): set it once a frame. */
  readonly light: THREE.Color;
  private mesh: THREE.InstancedMesh;
  private fade: THREE.InstancedBufferAttribute;
  private spin: THREE.InstancedBufferAttribute;
  private color: THREE.InstancedBufferAttribute;
  private kind: THREE.InstancedBufferAttribute;
  private dummy = new THREE.Object3D();
  private up = new THREE.Vector3(0, 1, 0);
  private yaw = new THREE.Quaternion();
  private n = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.spin = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    for (const a of [this.fade, this.spin, this.color, this.kind]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aFade", this.fade);
    geo.setAttribute("aSpin", this.spin);
    geo.setAttribute("aColor", this.color);
    geo.setAttribute("aKind", this.kind);
    const uniforms = washUniforms();
    this.light = uniforms.uLight.value as THREE.Color;
    // Laid on the ground, tilted to its slope: decals (see decal.ts).
    const mat = decal(
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms,
        fog: true,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.end();
    scene.add(this.mesh);
  }

  /** Start a frame's rings. */
  begin(): void {
    this.n = 0;
  }

  /**
   * One ring `radius` across centered at (x, y, z) on ground whose slope's normal is `normal`, `fade` 0 to 1
   * (how thick the dust is), `spin` the billows' roll (0 to SPIN_WRAP), `col` the dust's color as it would be in full
   * midday light. `kind`: dust, the sheen of grass blown flat, or roughed-up water with ripples running out. `heading`
   * turns it about the normal and `stretch` draws it that many times longer along the heading (a fast flyer's wash).
   */
  add(x: number, y: number, z: number, normal: THREE.Vector3, radius: number, fade: number, spin: number, col: THREE.Color, kind: RingKind = RingKind.Dust, heading = 0, stretch = 1): void {
    if (this.n >= MAX || fade <= 0.01) return;
    const i = this.n++;
    const d = this.dummy;
    d.position.set(x, y + 0.06, z);
    d.quaternion.setFromUnitVectors(this.up, normal);
    if (heading !== 0) d.quaternion.multiply(this.yaw.setFromAxisAngle(this.up, heading));
    d.scale.set(radius, 1, radius * stretch);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
    this.fade.setX(i, Math.min(1, fade));
    this.spin.setX(i, spin);
    this.kind.setX(i, kind);
    // Linear, as the scene's lights work; the shader turns it into the screen's colors at the end.
    this.color.setXYZ(i, col.r, col.g, col.b);
  }

  /** Finish the frame. With none, one invisible quad stays so the shader is always built and ready. */
  end(): void {
    if (this.n === 0) {
      this.dummy.position.set(0, -1000, 0);
      this.dummy.quaternion.identity();
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(0, this.dummy.matrix);
      this.fade.setX(0, 0);
    }
    this.mesh.count = Math.max(1, this.n);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
    this.spin.needsUpdate = true;
    this.color.needsUpdate = true;
    this.kind.needsUpdate = true;
  }
}

/** Puffs at once for every flyer together (helicopter dust and the mist off the sea behind planes). */
const PUFFS = 128;

const PUFF_VERT = /* glsl */ `
#include <fog_pars_vertex>
attribute vec3 aCenter;
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aSeed;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
varying float vSeed;
void main() {
  vUv = uv * 2.0 - 1.0;
  vColor = aColor;
  vSeed = aSeed;
  // Always faces the camera.
  vec4 mvPosition = modelViewMatrix * vec4(aCenter, 1.0);
  mvPosition.xy += position.xy * aSize;
  // One drifting right up to the lens thins away, so it never fills the view.
  vAlpha = aAlpha * smoothstep(1.5, 4.5, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const PUFF_FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
varying float vSeed;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  // A soft round cloud, a little lumpy at its edge, thickest in the middle.
  float a = atan(vUv.y, vUv.x);
  float lump = 0.86 + 0.08 * sin(a * 3.0 + vSeed) + 0.06 * sin(a * 5.0 - vSeed * 1.7);
  float k = 1.0 - smoothstep(0.1, lump, r);
  gl_FragColor = vec4(vColor * uLight, k * k * vAlpha);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  /** Across at first and at the end, in meters. */
  from: number;
  to: number;
  alpha: number;
  r: number;
  g: number;
  b: number;
  seed: number;
}

/** Soft clouds of blown dust, each swelling, slowing and thinning away over its life. */
export class DustPuffs {
  /** The scene's light on the dust (see World.light): set it once a frame. */
  readonly light: THREE.Color;
  private geo: THREE.InstancedBufferGeometry;
  private center: THREE.InstancedBufferAttribute;
  private size: THREE.InstancedBufferAttribute;
  private alpha: THREE.InstancedBufferAttribute;
  private color: THREE.InstancedBufferAttribute;
  private seed: THREE.InstancedBufferAttribute;
  private puffs: Puff[] = [];

  constructor(scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.getAttribute("position"));
    this.geo.setAttribute("uv", quad.getAttribute("uv"));
    this.center = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3);
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3);
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
    for (const a of [this.center, this.size, this.alpha, this.color, this.seed]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("aCenter", this.center);
    this.geo.setAttribute("aSize", this.size);
    this.geo.setAttribute("aAlpha", this.alpha);
    this.geo.setAttribute("aColor", this.color);
    this.geo.setAttribute("aSeed", this.seed);
    const uniforms = washUniforms();
    this.light = uniforms.uLight.value as THREE.Color;
    const mat = new THREE.ShaderMaterial({
      vertexShader: PUFF_VERT,
      fragmentShader: PUFF_FRAG,
      uniforms,
      fog: true,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this.write();
    scene.add(mesh);
  }

  /** How full the pool is, 0 to 1. */
  get load(): number {
    return this.puffs.length / PUFFS;
  }

  /**
   * One puff at (x, y, z) drifting off at (vx, vy, vz), growing from `from` to `to` m across over `life` s, `alpha` at
   * its thickest, `col` its color in full midday light.
   */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number, to: number, life: number, alpha: number, col: THREE.Color): void {
    if (this.puffs.length >= PUFFS) return;
    this.puffs.push({ x, y, z, vx, vy, vz, age: 0, life, from, to, alpha, r: col.r, g: col.g, b: col.b, seed: Math.random() * 6.28 });
  }

  /** Drop them all (a new island). */
  clear(): void {
    this.puffs.length = 0;
    this.write();
  }

  update(dt: number): void {
    let n = 0;
    // Air drag: quick to slow at first, as blown dust does.
    const drag = Math.exp(-1.8 * dt);
    for (const p of this.puffs) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= Math.exp(-1.2 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.puffs[n++] = p;
    }
    this.puffs.length = n;
    this.write();
  }

  private write(): void {
    const n = this.puffs.length;
    for (let i = 0; i < n; i++) {
      const p = this.puffs[i];
      const u = p.age / p.life;
      // Swells fast then slowly; comes in over the first tenth of its life and thins away after.
      const grow = 1 - (1 - u) * (1 - u);
      const s = p.from + (p.to - p.from) * grow;
      const a = p.alpha * Math.min(1, u * 10) * (1 - u) * Math.sqrt(1 - u);
      // Its middle a little off the ground, so most of it shows above.
      this.center.setXYZ(i, p.x, p.y + s * 0.3, p.z);
      this.size.setX(i, s);
      this.alpha.setX(i, a);
      this.color.setXYZ(i, p.r, p.g, p.b);
      this.seed.setX(i, p.seed);
    }
    if (n === 0) {
      this.center.setXYZ(0, 0, -1000, 0);
      this.size.setX(0, 0.001);
      this.alpha.setX(0, 0);
    }
    this.geo.instanceCount = Math.max(1, n);
    this.center.needsUpdate = true;
    this.size.needsUpdate = true;
    this.alpha.needsUpdate = true;
    this.color.needsUpdate = true;
    this.seed.needsUpdate = true;
  }
}
