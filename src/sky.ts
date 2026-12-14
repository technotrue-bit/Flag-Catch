/**
 * The sky's extras by time of day, and the soft sunbeams.
 * - The dome (built in world.ts) takes a glow and a horizon band toward the
 *   sun from `skyLookFor`, and stars and a moon at night.
 * - Sunbeams: a few faint shafts of light slanting down from the sun across
 *   the island in the morning and at sunset (fainter by day, none in rain or
 *   at night). They're soft glowing shapes, not true light shafts.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import type { Daytime } from "./daytime";

export interface SkyLook {
  /** The horizon band's color toward the sun, and how strong it is (0 for none). */
  glow: string;
  glowAmount: number;
  /** 1 at night: stars come out and the sun is a moon. */
  night: number;
  /** How bright the sunbeams are (0 for none). */
  beams: number;
}

export function skyLookFor(time: Daytime, rain: number, lava: boolean): SkyLook {
  const overcast = rain > 0 || lava;
  const base: Record<Daytime, SkyLook> = {
    morning: { glow: "#ffc6a0", glowAmount: 0.45, night: 0, beams: 0.11 },
    day: { glow: "#fff4dc", glowAmount: 0.12, night: 0, beams: 0.045 },
    sunset: { glow: "#ffb054", glowAmount: 0.85, night: 0, beams: 0.13 },
    night: { glow: "#3b4a7a", glowAmount: 0.25, night: 1, beams: 0 },
  };
  const k = { ...base[time] };
  if (overcast) {
    k.glowAmount *= 0.4;
    k.beams = 0;
  }
  return k;
}

export interface Sunbeams {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
}

/** Beams fade from nothing at the first distance (meters from the camera) to full at the second. */
export const NEAR_FADE: [number, number] = [14, 34];

/** A few faint shafts of sunlight at spots across the island. */
export function buildSunbeams(rng: () => number, halfX: number, halfZ: number, ground: (x: number, z: number) => number, brightness: number, color: string): Sunbeams {
  const group = new THREE.Group();
  const LEN = 70;
  const geo = new THREE.CylinderGeometry(1, 1, LEN, 18, 1, true);
  // From the ground (y = 0) up toward the sun.
  geo.translate(0, LEN / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: brightness } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying float vEdge;
      varying vec3 vView;
      void main() {
        vec3 transformed = position;
        vAlong = position.y / ${LEN.toFixed(1)};
        vec3 n = normalize( normalMatrix * normal );
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vEdge = abs( dot( n, normalize( - mv.xyz ) ) );
        vView = mv.xyz;
        #include <project_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower;
      varying float vAlong;
      varying float vEdge;
      varying vec3 vView;
      void main() {
        // A beam is a far off thing: it fades out as the camera comes near, so
        // walking (or the menu camera sweeping) into one never washes the view white.
        float far = smoothstep( ${NEAR_FADE[0].toFixed(1)}, ${NEAR_FADE[1].toFixed(1)}, length( vView ) );
        if ( far <= 0.0 ) discard;
        // Soft at both ends and at the sides.
        float a = smoothstep( 0.0, 0.12, vAlong ) * ( 1.0 - smoothstep( 0.35, 1.0, vAlong ) ) * pow( vEdge, 1.6 ) * far;
        gl_FragColor = vec4( uColor * a * uPower, 1.0 );
      }`,
  });
  const up = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Quaternion().setFromUnitVectors(up, SUN_DIR);
  const beams: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; phase: number }> = [];
  for (let i = 0; i < 6; i++) {
    const x = (rng() * 2 - 1) * halfX * 0.85;
    const z = (rng() * 2 - 1) * halfZ * 0.85;
    const own = mat.clone();
    const mesh = new THREE.Mesh(geo, own);
    const r = 2.5 + rng() * 3.5;
    mesh.scale.set(r, 1, r);
    mesh.quaternion.copy(tilt);
    mesh.position.set(x, Math.max(0, ground(x, z)) - 1, z);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    beams.push({ mesh, mat: own, phase: rng() * 10 });
  }
  return {
    group,
    update(t) {
      // Each beam swells and fades on its own slow beat, as clouds pass.
      for (const b of beams) {
        const k = Math.max(0, Math.sin(t * 0.12 + b.phase));
        b.mat.uniforms.uPower.value = brightness * k;
        b.mesh.visible = k > 0.02;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      for (const b of beams) b.mat.dispose();
    },
  };
}
