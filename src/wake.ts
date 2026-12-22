/**
 * The wake a flyer skimming low over water leaves on it: a streak of churned white water along exactly where it
 * passed, foamy in the middle where the blast hit, spreading out behind it into two pale lines that drift apart and
 * fade, as a boat's wake does. A rider swimming fast leaves a boat's wake (a `fan` piece): a trail of lacy white water
 * straight behind it, and two bow waves fanning out from it in a V, their crests broken into foam.
 *
 * One instanced quad per stretch of wake (stamped every meter or so, like tire tracks), lying on the water and drawn by
 * a small shader (no texture) in a single draw for every flyer. Each piece times its own fade on the GPU from when it
 * was laid, so the CPU only writes a piece when it's new. It takes the scene's light (`light`, from World.light) and
 * the fog, so the foam is pale in the sun and dim under the moon instead of glowing on the dark sea. It is always in the
 * scene with at least one (invisible) quad, so warmShaders builds its shader before a match.
 */
import * as THREE from "three";
import { decal } from "./decal";
import { BEND } from "./globe";
import { SWELL_FAR_FROM } from "./sea";

/** Pieces of wake kept at once, for every flyer together; the oldest is reused first. */
export const WAKE_MAX = 240;
/** How long a piece of wake takes to fade away (s). */
export const WAKE_LIFE = 5;
/**
 * The distance along a wake (m) that pieces carry for its streaks wraps back to 0 past this: the streak pattern repeats
 * exactly over it (STREAK_LEN m per noise cell), so the wrap never shows, and the numbers stay small for a phone.
 */
export const WAKE_WRAP = 384;
/** How long one streak cell is along the wake (m). */
const STREAK_LEN = 6;

const VERT = /* glsl */ `
#include <fog_pars_vertex>
uniform float uTime;
// When each end was laid (start, end) and how strong it was there: neighboring pieces share the end between them,
// so the wake spreads and fades smoothly along its length with no seam where they meet.
attribute vec2 aBorn;
attribute vec2 aStrength;
// How far along its wake each end lies (m), for the streaks running down it.
attribute vec2 aDist;
// 1 for a swimmer's wake (a V fanning out from its nose), 0 for a flyer's.
attribute float aFan;
varying float vAlong;
varying float vFan;
varying float vHalf;
varying float vNear;
varying vec2 vUv;
varying vec2 vWorld;
varying float vAge;
varying float vStrength;
void main() {
  vUv = uv * 2.0 - 1.0;
  // uv.y is 1 at the piece's start and 0 at its end.
  float k = 1.0 - uv.y;
  float age = clamp((uTime - mix(aBorn.x, aBorn.y, k)) / ${WAKE_LIFE.toFixed(2)}, 0.0, 1.0);
  vAge = age;
  vStrength = mix(aStrength.x, aStrength.y, k);
  vAlong = mix(aDist.x, aDist.y, k) / ${STREAK_LEN.toFixed(1)};
  vec3 p = position;
  // Narrow where it was just laid, spreading out as it ages: a swimmer's from about its own width, quickly at first,
  // as the two waves off its nose fan out.
  float spread = mix(mix(0.4, 1.0, sqrt(age)), mix(0.08, 1.0, sqrt(age)), aFan);
  p.x *= spread;
  vFan = aFan;
  // Half the width it has spread to (m), for the swimmer's foam, which is sized in meters.
  vHalf = length(instanceMatrix[0].xyz) * spread;
  vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vWorld = world.xz;
  // Dipped with the globe (see globe.ts), so a wake far off still lies on the sea there.
  vec2 globeD = world.xz - cameraPosition.xz;
  // Gone before the sea starts to swell toward the horizon (see swellFar in sea.ts), where it would sink and float.
  float horizon = sqrt(max(cameraPosition.y - world.y, 1.5) / ${BEND.toFixed(6)});
  vNear = 1.0 - smoothstep(${(SWELL_FAR_FROM - 0.1).toFixed(2)} * horizon, ${SWELL_FAR_FROM.toFixed(2)} * horizon, length(globeD));
  world.y -= ${BEND.toFixed(6)} * dot(globeD, globeD);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uFoam;
uniform float uTime;
varying vec2 vUv;
varying vec2 vWorld;
varying float vAge;
varying float vStrength;
varying float vAlong;
varying float vFan;
varying float vHalf;
varying float vNear;
#include <fog_pars_fragment>
float wakeHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float wakeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wakeHash(i), wakeHash(i + vec2(1.0, 0.0)), f.x), mix(wakeHash(i + vec2(0.0, 1.0)), wakeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Like wakeNoise, but repeating every per cells, so the streaks meet themselves where the distance wraps.
float wakeNoiseP(vec2 p, vec2 per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = wakeHash(mod(i, per));
  float b = wakeHash(mod(i + vec2(1.0, 0.0), per));
  float c = wakeHash(mod(i + vec2(0.0, 1.0), per));
  float d = wakeHash(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// The bubbles in a swimmer's foam: how bright each patch of it is (see boatWake).
float boatTex;
// A swimmer's wake (see the file's comment): how much white foam (x), and how much churned, bubbly water under it (y).
vec2 boatWake() {
  float m = abs(vUv.x) * vHalf;
  float n1 = wakeNoise(vWorld * 1.3 + vec2(uTime * 0.2, 0.0));
  float n2 = wakeNoise(vWorld * 3.7 - vec2(0.0, uTime * 0.3));
  float n3 = wakeNoise(vWorld * 8.9 + vec2(uTime * 0.5, -uTime * 0.4));
  float n4 = wakeNoise(vWorld * 17.0 - vec2(uTime * 0.7, uTime * 0.5));
  float lace = n1 * 0.4 + n2 * 0.35 + n3 * 0.25;
  float fade = pow(1.0 - vAge, 1.6);
  // The churned trail straight behind, widening as it settles: bubbly water, bright under the surface...
  float sig = 0.55 + 1.9 * vAge;
  float core = exp(-m * m / (sig * sig));
  float bubbles = exp(-m * m / (sig * sig * 2.2)) * fade;
  // ...with clumps of white foam on it, thick right behind, opening into lace as they spread.
  float t = 0.36 + 0.25 * vAge + 0.3 * (1.0 - core);
  // Little holes of dark water open between the bubbles, more toward the edges and as the foam ages.
  float holes = mix(0.45, 1.0, smoothstep(0.22, 0.46, n4 * 0.55 + n3 * 0.45 + core * 0.3 - vAge * 0.3));
  boatTex = 0.9 + 0.1 * smoothstep(0.3, 0.7, n4 * 0.6 + n3 * 0.4);
  float clumps = core * fade * smoothstep(t, t + 0.1, lace) * holes;
  // The two bow waves at its edges: a crest of foam each, broken up unevenly, fading as they spread.
  float beyond = m - vHalf * 0.84;
  float crest = 1.0 - smoothstep(0.0, 0.2 + 0.4 * vAge, abs(beyond));
  float arms = smoothstep(0.0, 0.05, vAge) * pow(1.0 - vAge, 1.3);
  float armFoam = crest * arms * smoothstep(0.45, 0.62, n1 * 0.55 + n3 * 0.45) * holes;
  float armBubbles = (1.0 - smoothstep(0.0, 0.6 + 0.8 * vAge, abs(beyond + 0.25))) * arms * 0.4;
  return vec2(max(clumps, armFoam), max(bubbles, armBubbles));
}

void main() {
  if (vFan > 0.5) {
    vec2 w = boatWake() * smoothstep(0.0, 0.02, vAge) * vStrength * vNear;
    float foam = min(1.0, w.x * 1.7);
    float churn = min(1.0, w.y * 0.55) * (1.0 - foam);
    float a = foam + churn;
    // Foam is white in any light: it takes the light's brightness, and only a little of its tint, so a gold sun doesn't
    // turn it sandy. Kept under the bloom's threshold, like the sea's own foam, so it never glows; the bubbly water
    // under it a bright aqua.
    vec3 lit = mix(vec3(dot(uLight, vec3(0.3, 0.59, 0.11))), uLight, 0.25) * 1.4;
    vec3 white = min(uFoam * lit, vec3(0.95));
    vec3 col = (white * boatTex * foam + white * vec3(0.3, 0.84, 0.8) * churn) / max(a, 0.001);
    gl_FragColor = vec4(col, a);
    #include <fog_fragment>
    #include <colorspace_fragment>
    return;
  }
  float across = abs(vUv.x);
  // Churned foam down the middle, gone soonest; two lines out at the sides that last longer.
  float churn = exp(-across * across * 4.0) * pow(1.0 - vAge, 1.5);
  float lines = (1.0 - smoothstep(0.0, 0.22, abs(across - 0.76))) * smoothstep(0.0, 0.25, vAge) * (1.0 - vAge);
  // Broken up into bubbles and streaks that drift a little, fixed to the water, so pieces join without a seam.
  float n = wakeNoise(vWorld * 1.3 + vec2(uTime * 0.15, 0.0)) * 0.6 + wakeNoise(vWorld * 3.1 - vec2(0.0, uTime * 0.2)) * 0.4;
  // Long streaks of foam running down the wake, a dozen or so lanes across, drawn out thinner as it ages.
  vec2 per = vec2(64.0, ${(WAKE_WRAP / STREAK_LEN).toFixed(1)});
  float lane = vUv.x * 7.0 + 32.0;
  float st = wakeNoiseP(vec2(lane, vAlong), per) * 0.65 + wakeNoiseP(vec2(lane * 2.3 + 5.0, vAlong * 2.0), per * vec2(1.0, 2.0)) * 0.35;
  float streaks = smoothstep(0.42 + 0.2 * vAge, 0.85, st) * (1.0 - smoothstep(0.55, 1.0, across)) * (1.0 - vAge);
  float foam = churn * (0.4 + 0.35 * n + 0.45 * st) + streaks * (0.5 + 0.5 * n) * 0.9 + lines * smoothstep(0.2, 0.7, n) * (0.6 + 0.6 * st);
  // The newest bit comes in quickly rather than popping on.
  float rise = smoothstep(0.0, 0.03, vAge);
  gl_FragColor = vec4(uFoam * uLight, min(1.0, foam * rise * vStrength * 1.4) * vNear);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

export class Wakes {
  /** The scene's light on the foam (see World.light): set it once a frame. */
  readonly light: THREE.Color;
  readonly mesh: THREE.InstancedMesh;
  private born: THREE.InstancedBufferAttribute;
  private strength: THREE.InstancedBufferAttribute;
  private dist: THREE.InstancedBufferAttribute;
  private fan: THREE.InstancedBufferAttribute;
  private clock: THREE.IUniform<number>;
  private dummy = new THREE.Object3D();
  private next = 0;
  private used = 0;
  private now = 0;
  /** The newest piece laid, so the pool can stop drawing once all have faded. */
  private last = -1e9;

  /** `foam`: the wake's color in full midday light (linear). */
  constructor(scene: THREE.Scene, foam: THREE.Color) {
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    geo.deleteAttribute("normal");
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(WAKE_MAX * 2).fill(-1e9), 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(WAKE_MAX * 2), 2);
    this.dist = new THREE.InstancedBufferAttribute(new Float32Array(WAKE_MAX * 2), 2);
    this.fan = new THREE.InstancedBufferAttribute(new Float32Array(WAKE_MAX), 1);
    for (const a of [this.born, this.strength, this.dist, this.fan]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aBorn", this.born);
    geo.setAttribute("aStrength", this.strength);
    geo.setAttribute("aDist", this.dist);
    geo.setAttribute("aFan", this.fan);
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uLight: { value: new THREE.Color(1, 1, 1) }, uFoam: { value: foam.clone() }, uTime: { value: 0 } },
    ]);
    this.light = uniforms.uLight.value as THREE.Color;
    this.clock = uniforms.uTime as THREE.IUniform<number>;
    // Laid on the water: a decal (see decal.ts).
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
    this.mesh = new THREE.InstancedMesh(geo, mat, WAKE_MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    // Over the sea, under the rotor's spray ring.
    this.mesh.renderOrder = 1;
    this.clear();
    scene.add(this.mesh);
  }

  /** The wake's clock (s): pass a mark's time back to stamp() as `t0` when the next piece starts from it. */
  get time(): number {
    return this.now;
  }

  /**
   * A stretch of wake on the water at height `y` from (x0, z0), laid at `t0` (see time) with strength `s0`, to
   * (x1, z1) laid now with `strength`, `width` m across once it has spread. Strengths are 0 to 1 (how hard the water
   * was churned). `d0` is how far along its wake the start lies (0 to WAKE_WRAP); returns the same for the end, to pass
   * as the next piece's `d0`. `fan` lays a swimmer's wake, a V fanning out to `width`, instead of a flyer's.
   */
  stamp(x0: number, z0: number, t0: number, s0: number, x1: number, z1: number, y: number, width: number, strength: number, d0 = 0, fan = false): number {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.sqrt(dx * dx + dz * dz);
    // Past the wrap the end keeps counting on (the shader's streaks repeat over WAKE_WRAP), so this piece has no jump.
    const d1 = d0 + len;
    if (len < 0.05 || Math.max(s0, strength) <= 0.02) return d1 % WAKE_WRAP;
    const i = this.next;
    this.next = (this.next + 1) % WAKE_MAX;
    this.used = Math.max(this.used, i + 1);
    const d = this.dummy;
    d.position.set((x0 + x1) * 0.5, y + 0.05, (z0 + z1) * 0.5);
    d.rotation.set(0, Math.atan2(dx, dz), 0);
    // Half sizes (the quad is 2 across): pieces meet end to end, so they never overlap into a brighter band.
    d.scale.set(width * 0.5, 1, len * 0.5);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
    this.born.setXY(i, Math.min(t0, this.now), this.now);
    this.strength.setXY(i, Math.min(1, s0), Math.min(1, strength));
    this.dist.setXY(i, d0, d1);
    this.dist.needsUpdate = true;
    this.fan.setX(i, fan ? 1 : 0);
    this.fan.needsUpdate = true;
    this.last = this.now;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.born.needsUpdate = true;
    this.strength.needsUpdate = true;
    return d1 % WAKE_WRAP;
  }

  update(dt: number): void {
    this.now += dt;
    // Kept small so the shader's sums stay exact on a phone: every piece's birth moves back with it.
    if (this.now > 600) this.rebase();
    this.clock.value = this.now;
    // Once everything has faded, draw just the one invisible piece.
    this.mesh.count = this.now - this.last > WAKE_LIFE ? 1 : Math.max(1, this.used);
  }

  /** Drop them all (a new island). */
  clear(): void {
    this.born.array.fill(-1e9);
    this.strength.array.fill(0);
    this.dummy.position.set(0, -1000, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    for (let i = 0; i < WAKE_MAX; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.next = 0;
    this.used = 0;
    this.last = -1e9;
    this.mesh.count = 1;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.born.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  private rebase(): void {
    const b = this.born.array as Float32Array;
    for (let i = 0; i < b.length; i++) b[i] = Math.max(-1e9, b[i] - this.now);
    this.last -= this.now;
    this.now = 0;
    this.born.needsUpdate = true;
  }
}
