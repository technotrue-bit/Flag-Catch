/**
 * Capsule shadows: a soft shadow under every animal (and every flag that
 * isn't being carried), at every graphics level, all in one draw.
 *
 * Each is two shapes on one small square laid on the ground:
 * - A contact patch: a dark, soft oval the size of the animal's footprint,
 *   turned with it, right under it. It's what makes an animal stand on the
 *   ground and not float over it.
 * - The sun's shadow: a soft capsule from the feet out along the way the
 *   sun's shadows fall, as long as the body's shadow would be. Gone where
 *   the ground is already in shade (the baked shade says so), and gone for
 *   the few animals that cast real shadows on High.
 *
 * As an animal jumps, its contact patch shrinks and fades, and its sun
 * shadow slides away from under it, as a real one does.
 *
 * Pure apart from the mesh, so the tests can check the shapes.
 */
import * as THREE from "three";
import { decal } from "./decal";
import { SUN_DIR } from "./atmos";

/** Along the ground, the way the sun's shadows fall (away from the sun). */
const FLAT = Math.hypot(SUN_DIR.x, SUN_DIR.z);
export const SHADOW_X = -SUN_DIR.x / FLAT;
export const SHADOW_Z = -SUN_DIR.z / FLAT;
/** How far a shadow falls along the ground for each meter of height. */
export const SHADOW_RUN = FLAT / SUN_DIR.y;
/** The shadows' heading (the way three.js measures a yaw, +x for -z = 0, so rotation.y). */
const SHADOW_YAW = Math.atan2(SHADOW_X, SHADOW_Z) - Math.PI / 2;

/** How dark the contact patch is at its middle, and the sun's shadow, on open ground in full sun. */
export const CONTACT_DARK = 0.5;
export const SUN_DARK = 0.34;

/** A capsule shadow's shape (meters), worked out from the caster's size and how high it is off the ground. */
export interface CapsuleShape {
  /** The contact patch's half-sizes across and along the caster. */
  footX: number;
  footZ: number;
  /** How dark the contact patch is (0 to 1). */
  contact: number;
  /** How far the sun's shadow reaches along the ground from under the caster, and how wide its half is. */
  run: number;
  radius: number;
  /** How dark the sun's shadow is (0 to 1). */
  sun: number;
}

/**
 * The shadow of something `height` tall and `width` by `depth` across, `air`
 * meters off the ground. `sunLeft` is how much of the sun reaches the ground
 * there (the baked shade: none under a tree, so no sun shadow), and `real`
 * how much of a real-time shadow it casts already (High, close by: 1 in the
 * middle of the shadow box, fading to 0 at its edge), which leaves just the
 * contact patch.
 */
export function capsuleShape(height: number, width: number, depth: number, air: number, sunLeft: number, real: number, out: CapsuleShape): CapsuleShape {
  const lift = Math.max(0, air);
  // The patch shrinks and fades out over the first meter or so of a jump.
  const ground = Math.max(0, 1 - lift / 1.4);
  out.footX = Math.max(0.15, width * 0.5) * (0.55 + 0.45 * ground);
  out.footZ = Math.max(0.15, depth * 0.5) * (0.55 + 0.45 * ground);
  out.contact = CONTACT_DARK * ground * ground;
  // The body's middle, as a ball about as wide as the animal, casting along the ground.
  const mid = height * 0.55 + lift;
  out.radius = Math.max(0.2, Math.min(width, depth) * 0.45 + height * 0.08);
  out.run = mid * SHADOW_RUN;
  out.sun = SUN_DARK * Math.min(1, Math.max(0, sunLeft)) * (1 - Math.min(1, Math.max(0, real))) * Math.max(0.35, 1 - lift * 0.08);
  return out;
}

const VERT = /* glsl */ `
#include <common>
attribute vec4 aFoot;
attribute vec4 aSun;
varying vec2 vP;
varying vec4 vFoot;
varying vec4 vSun;
varying float vNear;
void main() {
	// The square, sized to hold both shapes: from behind the feet to past the shadow's tip.
	float m = max( aSun.y, max( aFoot.x, aFoot.y ) ) * 1.1;
	vec3 transformed = vec3( mix( -m, aSun.x + m, position.x + 0.5 ), 0.0, mix( -m, m, position.z + 0.5 ) );
	vP = transformed.xz;
	vFoot = aFoot;
	vSun = aSun;
	#include <project_vertex>
	vec4 fcAt = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
	// Far away a shadow is a speck: it fades out before the fog would turn it into a smudge.
	vNear = 1.0 - smoothstep( 70.0, 120.0, distance( fcAt.xz, cameraPosition.xz ) );
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vP;
varying vec4 vFoot;
varying vec4 vSun;
varying float vNear;
void main() {
	// The contact patch, in the caster's own frame (vFoot.zw: its heading against the shadow's).
	vec2 q = vec2( vP.x * vFoot.z + vP.y * vFoot.w, - vP.x * vFoot.w + vP.y * vFoot.z );
	float e = length( q / max( vFoot.xy, vec2( 0.05 ) ) );
	float contact = 1.0 - smoothstep( 0.05, 1.15, e );
	// The sun's shadow: a capsule from the feet to the shadow of the body's middle.
	float t = clamp( vP.x / max( vSun.x, 1e-3 ), 0.0, 1.0 );
	float d = length( vP - vec2( t * vSun.x, 0.0 ) );
	float sun = 1.0 - smoothstep( vSun.y * 0.35, vSun.y, d );
	float a = 1.0 - ( 1.0 - vSun.z * contact ) * ( 1.0 - vSun.w * sun );
	gl_FragColor = vec4( uColor, a * uStrength * vNear );
}
`;

/** The capsule shadows of everything on the field, one draw. */
export class CapsuleShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly foot: THREE.InstancedBufferAttribute;
  private readonly sun: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private n = 0;
  private readonly shape: CapsuleShape = { footX: 0, footZ: 0, contact: 0, run: 0, radius: 0, sun: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SHADOW_YAW);
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(readonly max: number) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.foot = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.sun = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.foot.setUsage(THREE.DynamicDrawUsage);
    this.sun.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aFoot", this.foot);
    geo.setAttribute("aSun", this.sun);
    // A decal on the ground (see decal.ts).
    this.material = decal(
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uColor: { value: new THREE.Color("#141a2c") }, uStrength: { value: 1 } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh = new THREE.InstancedMesh(geo, this.material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    // Over the ground and the sea, under the team rings.
    this.mesh.renderOrder = 0.9;
  }

  /** How strong the shadows are overall (the sun's power: weaker in rain and at night). */
  set strength(v: number) {
    this.material.uniforms.uStrength.value = v;
  }

  begin(): void {
    this.n = 0;
  }

  /**
   * One shadow, for something standing at (x, z) on ground at `surf`
   * (tilted to `slope`, the ground's up), turned to `heading`, `air` meters
   * up. See capsuleShape for the rest.
   */
  add(x: number, surf: number, z: number, slope: THREE.Vector3, heading: number, height: number, width: number, depth: number, air: number, sunLeft: number, real: number): void {
    if (this.n >= this.max) return;
    const s = capsuleShape(height, width, depth, air, sunLeft, real, this.shape);
    if (s.contact <= 0.005 && s.sun <= 0.005) return;
    const k = this.n++;
    this.q.setFromUnitVectors(UP, slope).multiply(this.turn);
    this.m.compose(this.at.set(x, surf + 0.06, z), this.q, this.one);
    this.mesh.setMatrixAt(k, this.m);
    // Turns the square's frame into the caster's, for its footprint.
    const rel = SHADOW_YAW - heading;
    this.foot.setXYZW(k, s.footX, s.footZ, Math.cos(rel), Math.sin(rel));
    this.sun.setXYZW(k, s.run, s.radius, s.contact, s.sun);
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.foot.needsUpdate = true;
    this.sun.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
