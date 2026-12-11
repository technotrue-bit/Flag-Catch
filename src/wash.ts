/**
 * The blown-dust circle on the ground under a low helicopter: a soft ring of dust racing outward from the spot under
 * its rotor, wide and thick right down low, shrinking and fading as it climbs. One instanced quad per helicopter,
 * lying on the ground and tilted to the slope, drawn by a small shader (no texture): a hazy middle, a thicker rim
 * where the dust piles up, and streaks that wheel round with the rotor. Over grass a second ring shows the grass
 * pressed flat: bright bands rolling outward, as downwash does to a lawn.
 *
 * It is always in the scene with at least one (invisible) quad, so warmShaders builds its shader before a match.
 */
import * as THREE from "three";
import { decal } from "./decal";

const MAX = 24;

const VERT = /* glsl */ `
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
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying float vFade;
varying float vSpin;
varying vec3 vColor;
varying float vKind;
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float a = atan(vUv.y, vUv.x);
  // A thick rim where the blown dust piles up, a thin haze inside it, nothing past the edge.
  float rim = smoothstep(0.35, 0.78, d) * (1.0 - smoothstep(0.78, 1.0, d));
  float haze = 0.35 * (1.0 - d);
  // Streaks that wheel round with the rotor, and break up the rim.
  float streak = 0.65 + 0.35 * sin(a * 7.0 + vSpin + d * 9.0) * sin(a * 3.0 - vSpin * 0.6);
  float alpha = (rim * streak + haze) * vFade;
  if (vKind > 0.5) {
    // Grass pressed flat by the blast catches the light: bright bands that roll outward from under the rotor,
    // brushed into streaks, fading toward the edge.
    float waves = 0.5 + 0.5 * sin(d * 15.0 - vSpin * 2.2);
    float brush = 0.6 + 0.4 * sin(a * 23.0 + d * 4.0);
    alpha = waves * waves * brush * (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(0.05, 0.25, d) * vFade * 0.75;
  }
  gl_FragColor = vec4(vColor, alpha * 0.75);
}
`;

export class DustRings {
  private mesh: THREE.InstancedMesh;
  private fade: THREE.InstancedBufferAttribute;
  private spin: THREE.InstancedBufferAttribute;
  private color: THREE.InstancedBufferAttribute;
  private kind: THREE.InstancedBufferAttribute;
  private dummy = new THREE.Object3D();
  private up = new THREE.Vector3(0, 1, 0);
  private n = 0;
  private rgb = { r: 0, g: 0, b: 0 };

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
    // Laid on the ground, tilted to its slope: decals (see decal.ts).
    const mat = decal(
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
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
   * (how thick the dust is), `spin` the streaks' turn, `col` the dust's color. `grass`: instead of dust, the sheen
   * of grass blown flat, in bands rolling outward.
   */
  add(x: number, y: number, z: number, normal: THREE.Vector3, radius: number, fade: number, spin: number, col: THREE.Color, grass = false): void {
    if (this.n >= MAX || fade <= 0.01) return;
    const i = this.n++;
    const d = this.dummy;
    d.position.set(x, y + 0.06, z);
    d.quaternion.setFromUnitVectors(this.up, normal);
    d.scale.setScalar(radius);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
    this.fade.setX(i, Math.min(1, fade));
    this.spin.setX(i, spin);
    this.kind.setX(i, grass ? 1 : 0);
    // The shader writes its color as is, so hand it the sRGB values the screen shows.
    col.getRGB(this.rgb, THREE.SRGBColorSpace);
    this.color.setXYZ(i, this.rgb.r, this.rgb.g, this.rgb.b);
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
