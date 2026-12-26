/**
 * The Stealth Eagle's cloak, drawn (see stealth.ts for what it does). Coming on, its paint drops away in little panels
 * from the beak back to the tail, each flaring at its edge as it goes; what's left is a sheet of glass in the plane's
 * shape, with whatever is behind it showing through and light sliding along its edges. Coming off, the panels snap back.
 *
 * The glass is drawn from the same parts as the plane, so it banks and flexes with it. How clear it is depends on who's
 * looking: you and your team see its outline, clear enough to fly by; a rival gets a faint shimmer close by, and nothing farther off.
 */
import * as THREE from "three";
import { keepAnimalLook } from "./critters";

/** Seconds the paint takes to go, and to come back: quickly, so there's time to see it before it can fire. */
export const VEIL_ON = 0.9;
export const VEIL_OFF = 0.4;
/** A rival makes out the shimmer from this close (meters), and best from half that. */
export const VEIL_SEEN = 26;

/** The panels: which one a point is in, when it goes (0 first, 1 last), and how near its own edge the point is. */
const PANELS = /* glsl */ `
uniform float uVeil;
varying vec3 vVeilAt;
float veilHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
// Six-sided panels about a hand across, laid over it from above.
float veilTurn(vec3 at) {
  vec2 q = vec2(at.x, at.z + at.y * 0.7) / 0.21;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(q, r) - r * 0.5;
  vec2 b = mod(q - r * 0.5, r) - r * 0.5;
  vec2 cell = q - (dot(a, a) < dot(b, b) ? a : b);
  float back = clamp((2.0 - at.z) / 4.2, 0.0, 1.0);
  return back * 0.72 + veilHash(floor(cell * 4.0 + 0.5)) * 0.28;
}
`;

const AT = /* glsl */ `
vec3 veilOff = (modelMatrix * vec4(transformed, 1.0)).xyz - uVeilFrom.xyz;
float veilS = sin(uVeilFrom.w);
float veilC = cos(uVeilFrom.w);
vVeilAt = vec3(veilOff.x * veilC - veilOff.z * veilS, veilOff.y, veilOff.x * veilS + veilOff.z * veilC);
#include <project_vertex>`;

interface VeilUniforms {
  uVeil: { value: number };
  /** Where the plane is, and its heading. */
  uVeilFrom: { value: THREE.Vector4 };
  uVeilTime: { value: number };
  /** How strongly the glass shows: face on, at its edges, and how much of the plane's own colors are left in it. */
  uVeilGlass: { value: THREE.Vector3 };
  uVeilTint: { value: THREE.Color };
  uVeilEdge: { value: THREE.Color };
  /** Its outline: how strongly it's drawn, and its color. */
  uVeilLine: { value: number };
  uVeilLit: { value: THREE.Color };
}

/** Add to a material's shader, after whatever it already had done to it. */
function patch(mat: THREE.Material, u: VeilUniforms, key: string, fragment: (src: string) => string): void {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uVeilFrom;\nvarying vec3 vVeilAt;")
      .replace("#include <project_vertex>", AT);
    shader.fragmentShader = fragment(shader.fragmentShader.replace("#include <common>", `#include <common>\n${PANELS}`));
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${beforeKey.call(this)}|${key}`;
  };
}

/** The plane's paint, which goes panel by panel. */
const paint = (src: string): string =>
  src
    .replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      float veilEdge = 0.0;
      if (uVeil > 0.0) {
        float left = veilTurn(vVeilAt) - uVeil * 1.12 + 0.06;
        if (left < 0.0) discard;
        veilEdge = 1.0 - smoothstep(0.0, 0.07, left);
      }`,
    )
    .replace("#include <opaque_fragment>", "outgoingLight += vec3(0.28, 0.75, 1.0) * veilEdge * 0.9;\n#include <opaque_fragment>");

/** The glass where the paint has gone. */
const glass = (src: string): string =>
  src
    .replace("#include <common>", "#include <common>\nuniform float uVeilTime;\nuniform vec3 uVeilGlass;\nuniform vec3 uVeilTint;\nuniform float uVeilLine;\nuniform vec3 uVeilEdge;\nuniform vec3 uVeilLit;")
    .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif ((vInk > 0.5 && uVeilLine <= 0.0) || veilTurn(vVeilAt) - uVeil * 1.12 + 0.06 > 0.0) discard;")
    .replace(
      "#include <opaque_fragment>",
      `float veilFace = abs(dot(normal, normalize(vViewPosition)));
      // (A sliver with no normal of its own counts as face on.)
      if (!(veilFace >= 0.0 && veilFace <= 1.0)) veilFace = 1.0;
      float veilRim = pow(1.0 - veilFace, 2.2);
      // Light sliding back over it, never quite even.
      float veilSlide = 0.5 + 0.5 * sin(vVeilAt.z * 3.2 + uVeilTime * 2.6 + sin(vVeilAt.x * 2.4 - uVeilTime * 1.3) * 1.4);
      vec3 veilTint = mix(uVeilTint, uVeilEdge, veilRim * 0.8);
      outgoingLight = uVeilGlass.z > 0.0 ? mix(veilTint, clamp(outgoingLight, 0.0, 1.0), uVeilGlass.z) : veilTint;
      diffuseColor.a = clamp(uVeilGlass.x * (0.75 + 0.5 * veilSlide) + uVeilGlass.y * veilRim * (0.45 + 0.55 * veilSlide), 0.0, 1.0);
      if (vInk > 0.5) {
        outgoingLight = uVeilLit;
        diffuseColor.a = uVeilLine * (0.6 + 0.4 * veilSlide);
      }
      #include <opaque_fragment>`,
    );

const DAY_TINT = new THREE.Color().setRGB(0.05, 0.24, 0.46);
const DAY_EDGE = new THREE.Color().setRGB(0.3, 0.66, 0.92);
const DAY_LINE = new THREE.Color().setRGB(0.02, 0.14, 0.32);
const DAY_SHIMMER = new THREE.Color().setRGB(0.32, 0.46, 0.56);

/** One plane's cloak. Made with the plane, after its materials are its own (see ownShade in main.ts). */
export class Veil {
  private readonly u: VeilUniforms = {
    uVeil: { value: 0 },
    uVeilFrom: { value: new THREE.Vector4() },
    uVeilTime: { value: 0 },
    uVeilGlass: { value: new THREE.Vector3() },
    uVeilTint: { value: new THREE.Color() },
    uVeilEdge: { value: new THREE.Color() },
    uVeilLine: { value: 0 },
    uVeilLit: { value: new THREE.Color() },
  };
  private readonly parts: Array<{ paint: THREE.Mesh; glass: THREE.Mesh; back: THREE.Mesh }> = [];

  constructor(root: THREE.Object3D) {
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material instanceof THREE.MeshToonMaterial && m.geometry.attributes.aInk) meshes.push(m);
    });
    const made = new Map<THREE.Material, { glass: THREE.Material; back: THREE.Material }>();
    for (const m of meshes) {
      const from = m.material as THREE.MeshToonMaterial;
      let copy = made.get(from);
      if (!copy) {
        const own = (): THREE.MeshToonMaterial => {
          const c = from.clone();
          c.defines = { ...from.defines };
          keepAnimalLook(c, from);
          c.transparent = true;
          patch(c, this.u, "veil-glass", glass);
          return c;
        };
        // The nearest side of the glass is found first, so one feather behind another doesn't show twice.
        const back = own();
        back.colorWrite = false;
        const front = own();
        front.depthWrite = false;
        copy = { glass: front, back };
        made.set(from, copy);
      }
      const add = (mat: THREE.Material, order: number): THREE.Mesh => {
        const g = new THREE.Mesh(m.geometry, mat);
        g.renderOrder = order;
        g.visible = false;
        g.userData.fur = true;
        m.parent!.add(g);
        return g;
      };
      this.parts.push({ paint: m, back: add(copy.back, 5), glass: add(copy.glass, 6) });
    }
    for (const m of made.keys()) patch(m, this.u, "veil", paint);
  }

  /** Show every part, for building the shaders ahead of time. */
  warm(): void {
    for (const p of this.parts) p.glass.visible = p.back.visible = true;
  }

  /**
   * How far the cloak has come on (0 to 1) this frame, where the plane is, and who's looking: a `friend` (you, or your
   * team), or a rival, who sees it by how `near` they are (0 to 1). `day` is how strong the sun is: light glass shows up
   * at night and dark glass by day.
   */
  set(k: number, x: number, y: number, z: number, heading: number, t: number, friend: boolean, near: number, day: number): void {
    const on = k > 0;
    const u = this.u;
    u.uVeil.value = k;
    u.uVeilTime.value = t % 1000;
    u.uVeilFrom.value.set(x, y, z, heading);
    if (friend) {
      u.uVeilGlass.value.set(0.36 + 0.16 * day, 0.5, 0.6);
      u.uVeilTint.value.setRGB(0.2, 0.55, 0.85).lerp(DAY_TINT, day);
      u.uVeilEdge.value.setRGB(0.9, 0.98, 1).lerp(DAY_EDGE, day);
      u.uVeilLit.value.setRGB(0.4, 0.86, 1).lerp(DAY_LINE, day);
      u.uVeilLine.value = 0.7 + 0.25 * day;
    } else {
      u.uVeilGlass.value.set(0.05 * near, 0.48 * near, 0);
      u.uVeilTint.value.setRGB(0.75, 0.86, 0.95).lerp(DAY_SHIMMER, day);
      u.uVeilEdge.value.setRGB(0.9, 0.98, 1).lerp(DAY_SHIMMER, day);
      u.uVeilLine.value = 0;
    }
    for (const p of this.parts) {
      p.paint.visible = k < 1;
      p.glass.visible = p.back.visible = on && (friend || near > 0.01);
      if (!on) continue;
      for (const g of [p.glass, p.back]) {
        g.position.copy(p.paint.position);
        g.quaternion.copy(p.paint.quaternion);
        g.scale.copy(p.paint.scale);
        const morphs = p.paint.morphTargetInfluences;
        if (morphs && g.morphTargetInfluences) for (let i = 0; i < morphs.length; i++) g.morphTargetInfluences[i] = morphs[i];
      }
    }
  }
}
