/**
 * What hits do to the Dozer Mammoth's raised blade, drawn on the wall itself, front and back, so it's plain from either
 * side that it's stopping them: a white-hot spot where each one lands with a ring racing out from it across the steel,
 * a dent left glowing and then black, cracks that spread as the wall wears down, and a bar along its top edge for how
 * much it can still take.
 *
 * One mesh a dozer (a sheet just in front of the wall and one just behind it), hung on its blade, with everything
 * worked out in its shader from the last few hits, so a wall under heavy fire costs one draw and nothing on the
 * processor but the hits themselves.
 */
import * as THREE from "three";

/** The raised wall, in the blade's own space: half its width, its bottom and top edges, and where its faces lie (m). */
export const WALL = { half: 3.5, low: -0.6, high: 2.08, front: 1.035, back: 0.83 };
/** Hits shown at once: a new one takes the place of the oldest. */
const HITS = 8;
/** Seconds a dent takes to fade away. */
const DENT = 7;

const vertexShader = /* glsl */ `
  attribute float aBack;
  varying vec2 vAt;
  varying float vBack;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vAt = position.xy;
    vBack = aBack;
    vec3 transformed = position;
    #include <project_vertex>
    #include <fog_vertex>
  }`;

const fragmentShader = /* glsl */ `
  uniform vec4 uHits[${HITS}];
  uniform float uNow;
  uniform float uLeft;
  uniform float uNotch;
  uniform float uWorn;
  uniform float uLight;
  uniform vec2 uHalf;
  uniform vec3 uBar;
  varying vec2 vAt;
  varying float vBack;
  #include <common>
  #include <fog_pars_fragment>

  vec2 seed(vec2 c) {
    return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
  }
  // How near the edge between two cells of a rough patchwork this is: the lines cracks run along.
  float crack(vec2 p) {
    vec2 c = floor(p);
    vec2 f = fract(p);
    float a = 9.0;
    float b = 9.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 r = g + seed(c + g) - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
    }
    return sqrt(b) - sqrt(a);
  }

  void main() {
    vec3 add = vec3(0.0);
    float dark = 0.0;
    float flash = 0.0;
    float torn = 0.0;
    for (int i = 0; i < ${HITS}; i++) {
      vec4 h = uHits[i];
      float age = uNow - h.z;
      float s = h.w;
      if (s <= 0.0 || age < 0.0 || age > ${DENT.toFixed(1)}) continue;
      vec2 to = vAt - h.xy;
      float d = length(to);
      // The ring: out fast, slowing as it goes.
      float r = 0.12 + (0.5 + 2.3 * s) * (1.0 - exp(-7.0 * age));
      float w = 0.05 + 0.13 * s;
      float ring = exp(-pow((d - r) / w, 2.0)) * (1.0 - smoothstep(0.08, 0.5 + 0.12 * s, age));
      add += mix(vec3(0.35, 0.75, 1.5), vec3(1.3, 1.25, 1.1), ring) * ring * (0.7 + 0.9 * s);
      // The spot it hit: a hard white star for a blink, then glowing metal cooling through gold and orange to red.
      float turn = atan(to.y, to.x);
      float star = 0.55 + 0.45 * abs(cos(turn * 2.5 + h.z * 7.0));
      float burst = 1.0 - smoothstep(0.35, 1.0, d / ((0.2 + 0.5 * s) * star));
      add += vec3(1.9, 1.7, 1.25) * burst * (1.0 - smoothstep(0.05, 0.16, age));
      float hot = exp(-pow(d / (0.14 + 0.34 * s), 2.0)) * s;
      float cool = clamp(age / (0.7 + 1.1 * s), 0.0, 1.0);
      vec3 metal = mix(vec3(1.9, 1.5, 0.8), mix(vec3(1.7, 0.6, 0.08), vec3(0.8, 0.08, 0.02), smoothstep(0.35, 0.9, cool)), smoothstep(0.0, 0.35, cool));
      add += metal * hot * (1.0 - smoothstep(0.55, 1.0, cool));
      // And the dent: a dark, uneven smudge.
      float rough = d * (1.0 + 0.22 * sin(turn * 5.0 + h.x * 9.0) + 0.12 * sin(turn * 9.0 + h.y * 7.0));
      float dent = (1.0 - smoothstep(0.16 + 0.12 * s, 0.24 + 0.42 * s, rough)) * step(0.4, s) * (1.0 - smoothstep(${(DENT - 2).toFixed(1)}, ${DENT.toFixed(1)}, age));
      dark = max(dark, dent * 0.62);
      torn = max(torn, (1.0 - smoothstep(0.2, 1.7, d)) * step(0.4, s));
      flash += s * exp(-9.0 * age);
    }
    // The whole wall lights up a touch with each hit.
    add += vec3(0.5, 0.75, 1.1) * min(0.32, flash * 0.26);

    // Cracks: from the dents first, over the whole wall as it's about to go, with the glow of hot steel in them.
    if (uWorn > 0.01) {
      float e = crack(vAt * 1.15 + 3.7);
      float reach = clamp(torn + (uWorn - 0.45) * 1.6, 0.0, 1.0) * smoothstep(0.0, 0.25, uWorn);
      float line = (1.0 - smoothstep(0.015, 0.05 + 0.03 * uWorn, e)) * reach;
      dark = max(dark, line * 0.85);
      add += vec3(1.5, 0.42, 0.05) * (1.0 - smoothstep(0.0, 0.03, e)) * reach * uWorn * (0.75 + 0.25 * sin(uNow * 9.0));
    }

    // The bar along the top: what it can still take, burning down from both ends to the middle, a notch for each heart.
    vec3 c = vec3(0.0);
    float solid = 0.0;
    float y = (uHalf.y - 0.2 - vAt.y) / 0.13;
    float x = abs(vAt.x) / (uHalf.x - 0.16);
    if (abs(y) < 1.35 && x < 1.02) {
      float lit = step(x, uLeft) * step(abs(y), 0.8) * step(x, 1.0);
      float notch = step(0.035, abs(fract(x * uNotch + 0.5) - 0.5) * 2.0 / uNotch * 1.8);
      solid = 0.92;
      c = mix(vec3(0.035, 0.03, 0.06), uBar * (uLeft < 0.36 ? 0.8 + 0.35 * sin(uNow * 14.0) : 1.0), lit * notch);
      c += vec3(0.9) * lit * notch * min(1.0, flash);
      add *= 0.35;
    }
    // Lit like the wall behind it: marks and cracks are dark whatever the hour, the glow is its own light.
    float cover = max(solid, dark);
    vec3 under = mix(vec3(0.05, 0.035, 0.05) * uLight, c, solid > 0.0 ? 1.0 : 0.0);
    float glow = min(1.0, max(add.r, max(add.g, add.b)));
    float a = max(cover, glow * 0.85);
    if (a < 0.01) discard;
    gl_FragColor = linearToOutputTexel(vec4(under * (cover / max(a, 0.001)) + min(add, vec3(1.6)) / max(a, 0.001) * (a > cover ? 1.0 : 0.6), 1.0));
    gl_FragColor.a = a;
    #include <fog_fragment>
  }`;

/** Two sheets the size of the wall: one in front of it facing out, one behind it facing back. */
function sheets(): THREE.BufferGeometry {
  const { half, low, high, front, back } = WALL;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-half, low, front, half, low, front, half, high, front, -half, high, front, half, low, back, -half, low, back, -half, high, back, half, high, back], 3));
  g.setAttribute("aBack", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}
const GEO = sheets();

const FULL = new THREE.Color("#4fe3ff");
const WORN = new THREE.Color("#ffb21f");
const LAST = new THREE.Color("#ff4438");

function faceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uHits: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, -99, 0)) },
        uNow: { value: 0 },
        uLeft: { value: 1 },
        uNotch: { value: 5 },
        uWorn: { value: 0 },
        uLight: { value: 1 },
        uHalf: { value: new THREE.Vector2(WALL.half, WALL.high) },
        uBar: { value: FULL.clone() },
      },
    ]),
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
}

/** One dozer's wall: its marks, and how it's kicked about by what hits it. */
export class BladeFace {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private now = 0;
  /** How far it's knocked back (m), and twisted by a hit off to one side (radians), each on a spring. */
  push = 0;
  twist = 0;
  private pushV = 0;
  private twistV = 0;
  /** What's left of it as shown (0 to 1): the bar slides down to it. */
  private left = 1;

  constructor() {
    this.mesh = new THREE.Mesh(GEO, faceMaterial());
    this.mesh.name = "bladeFace";
    this.mesh.frustumCulled = false;
    // Over the wall, under the riders' name tags.
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /** Something hits the wall `side` meters along from its middle and `y` meters up the blade: `power` 0 (a small round) to 1. */
  hit(side: number, y: number, power: number): void {
    const s = 0.22 + 0.78 * Math.max(0, Math.min(1, power));
    const x = Math.max(0.1 - WALL.half, Math.min(WALL.half - 0.1, side));
    const v = Math.max(WALL.low + 0.2, Math.min(WALL.high - 0.45, y));
    (this.mesh.material.uniforms.uHits.value as THREE.Vector4[])[this.next].set(x, v, this.now, s);
    this.next = (this.next + 1) % HITS;
    this.pushV -= 1.1 + 3.4 * s * s;
    this.twistV += (x / WALL.half) * (0.5 + 2.2 * s * s);
  }

  /** A new wall: no marks on it. */
  clear(): void {
    for (const h of this.mesh.material.uniforms.uHits.value as THREE.Vector4[]) h.set(0, 0, -99, 0);
    this.left = 1;
  }

  /**
   * This frame, `dt` seconds on: how far up the wall is (0 to 1), and out to its sides; the share of its hearts left, of
   * `hearts` whole ones; and the scene's light on it.
   */
  update(dt: number, up: number, out: number, left: number, hearts: number, light: number): void {
    this.now += dt;
    // The kicks: a stiff spring back to straight, in small steps so a slow frame can't throw it about.
    for (let t = Math.min(dt, 0.1); t > 0; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      this.pushV += (-420 * this.push - 22 * this.pushV) * h;
      this.push += this.pushV * h;
      this.twistV += (-380 * this.twist - 20 * this.twistV) * h;
      this.twist += this.twistV * h;
    }
    this.push = Math.max(-0.35, Math.min(0.2, this.push));
    this.twist = Math.max(-0.16, Math.min(0.16, this.twist));
    this.mesh.visible = up > 0.45 && out > 0.2;
    this.left = left >= this.left ? left : this.left + (left - this.left) * Math.min(1, dt * 14);
    if (!this.mesh.visible) return;
    this.mesh.scale.set(Math.min(1, out), Math.min(1, up), 1);
    const u = this.mesh.material.uniforms;
    u.uNow.value = this.now;
    u.uLeft.value = this.left;
    u.uNotch.value = Math.max(1, hearts);
    u.uWorn.value = Math.max(0, Math.min(1, 1 - left));
    u.uLight.value = light;
    (u.uBar.value as THREE.Color).copy(left > 0.62 ? FULL : left > 0.36 ? WORN : LAST);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
  }
}
