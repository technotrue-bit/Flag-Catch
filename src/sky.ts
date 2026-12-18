/**
 * The sky's extras by time of day, and the soft sunbeams.
 * - The dome (built in world.ts) takes a glow and a horizon band toward the
 *   sun from `skyLookFor`, and stars and a moon at night.
 * - Sunbeams: a few faint shafts of light slanting down from the sun across
 *   the island in the morning and at sunset (fainter by day, none in rain or
 *   at night). They're soft glowing shapes, not true light shafts.
 * - Clouds: soft cumulus drifting over the island, lit like real ones (see
 *   buildClouds).
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";
import type { Daytime } from "./daytime";
import { mixHex } from "./daytime";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
import type { WeatherState } from "./weather";
import type { WorldDef, WorldPalette } from "./worlds";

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

/** Soft cumulus over the island, in one instanced batch. */
export interface Clouds {
  mesh: THREE.InstancedMesh;
  update(t: number): void;
}

/** How far down a puff's round underside is cut flat (a fraction of its height), so a cloud sits on one level base. */
export const CLOUD_BASE = 0.3;

/** The colors a cloud is painted in: its sunlit side, its shaded side and how strongly its thin edges catch the light. */
export interface CloudLight {
  lit: string;
  shade: string;
  rim: number;
}

/**
 * Clouds take the light of the hour: white tops and sky-blue shade by day,
 * gold tops and rose shade at sunset, dim moonlit blue at night, grey in a
 * storm and dull red over lava.
 */
export function cloudLightFor(P: WorldPalette, time: Daytime, stormy: boolean, lava: boolean): CloudLight {
  if (lava) return { lit: "#b08a84", shade: "#4f3c45", rim: 0.4 };
  if (stormy) return { lit: mixHex("#c9ced9", P.skyHorizon, 0.25), shade: mixHex("#5c677e", P.skyTop, 0.2), rim: 0.25 };
  const lit = mixHex("#ffffff", P.sun, time === "day" ? 0.25 : 0.55);
  const shade = mixHex(P.skyTop, "#9aa2b8", time === "night" ? 0.15 : 0.45);
  if (time === "night") return { lit: mixHex(lit, "#1c2550", 0.55), shade: mixHex(shade, "#0d1230", 0.35), rim: 0.55 };
  return { lit, shade, rim: 1 };
}

/**
 * Cumulus drifting across the island: each a tall round tower with smaller
 * puffs falling away to its sides, all on one flat base. Lit softly, as
 * clouds are: light wraps far round them, the shade takes the sky's color,
 * undersides sit in shadow and thin edges glow, most of all with the sun
 * behind them (a silver lining). Far ones melt into the horizon's haze.
 * One draw; smooth puffs on High, simpler ones below it.
 */
export function buildClouds(rng: () => number, def: WorldDef, weather: WeatherState, P: WorldPalette, time: Daytime, high: boolean): Clouds {
  const puffs: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }> = [];
  const stormy = !!(def.storm || def.visualStorm) || weather.rain > 0;
  const count = Math.min(44, Math.round((stormy ? 14 : 10) + (WORLD_HALF_X * WORLD_HALF_Z) / 2500));
  for (let i = 0; i < count; i++) {
    const cx = (rng() - 0.5) * 2 * (WORLD_HALF_X + 120);
    const base = 36 + rng() * 22;
    const cz = (rng() - 0.5) * 2 * (WORLD_HALF_Z + 60);
    const speed = (0.6 + rng() * 0.9) * (def.storm || def.visualStorm ? 3.8 : 1 + weather.windVisual * 1.4);
    // The tower in the middle, then smaller puffs out to each side, every one standing on the same base.
    const big = 4.2 + rng() * 2.8;
    const tower = { sx: big * 1.25, sy: big * (1 + rng() * 0.35), sz: big };
    puffs.push({ x: cx, y: base + CLOUD_BASE * tower.sy, z: cz, ...tower, speed });
    const n = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1;
      const step = 1 + Math.floor(k / 2);
      const r = big * (0.86 - 0.18 * step) * (0.85 + rng() * 0.3);
      const sy = r * (0.8 + rng() * 0.25);
      puffs.push({ x: cx + side * big * (0.55 + 0.7 * step) + (rng() - 0.5) * 1.2, y: base + CLOUD_BASE * sy, z: cz + (rng() - 0.5) * big * 0.9, sx: r * 1.3, sy, sz: r, speed });
    }
  }
  const light = cloudLightFor(P, time, stormy, def.liquid === "lava");
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uLit: { value: new THREE.Color(light.lit) },
      uShade: { value: new THREE.Color(light.shade) },
      uHorizon: { value: new THREE.Color(P.skyHorizon) },
      uSunDir: { value: SUN_DIR.clone() },
      uRim: { value: light.rim },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vWorld;
      void main() {
        // A round puff with its underside cut flat.
        vec3 transformed = position;
        float cut = -${CLOUD_BASE.toFixed(3)};
        vec3 n = normal;
        if ( transformed.y < cut ) {
          transformed.y = cut;
          n = vec3( 0.0, -1.0, 0.0 );
        }
        // Each puff is a stretched sphere (no turn), so its normal leans by the inverse of its stretch.
        vec3 stretch = vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );
        vNormalW = normalize( mat3( modelMatrix ) * ( n / stretch ) );
        vWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
        #include <project_vertex>
        // No fog, so far ones show past the far plane: pinned just in front of the far horizon (backdrop.ts) instead.
        gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99998 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLit;
      uniform vec3 uShade;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform float uRim;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      void main() {
        vec3 n = normalize( vNormalW );
        vec3 v = normalize( cameraPosition - vWorld );
        // Light wraps far round a cloud: lit tops, shade in the sky's color.
        float lit = smoothstep( -0.45, 0.8, dot( n, uSunDir ) );
        vec3 col = mix( uShade, uLit, lit );
        // Undersides in their own shadow.
        col *= mix( 0.82, 1.0, smoothstep( -0.95, -0.15, n.y ) );
        // Thin edges glow, most with the sun behind the cloud.
        float edge = pow( 1.0 - clamp( dot( n, v ), 0.0, 1.0 ), 3.0 );
        float behind = pow( max( dot( -v, uSunDir ), 0.0 ), 3.0 );
        col += uLit * edge * ( 0.16 + 0.75 * behind ) * uRim;
        // Far ones melt into the horizon's haze.
        col = mix( col, uHorizon, 0.5 * smoothstep( 110.0, 380.0, distance( vWorld.xz, cameraPosition.xz ) ) );
        gl_FragColor = vec4( col, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, high ? 2 : 1), mat, puffs.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const span = WORLD_HALF_X + 160;
  return {
    mesh,
    update(t: number) {
      puffs.forEach((p, i) => {
        // Drift across the island and wrap around the far side.
        const x = ((((p.x + t * p.speed + span) % (span * 2)) + span * 2) % (span * 2)) - span;
        mesh.setMatrixAt(i, m.compose(pos.set(x, p.y, p.z), q, scale.set(p.sx, p.sy, p.sz)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
