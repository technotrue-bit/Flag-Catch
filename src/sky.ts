/**
 * The sky's extras by time of day, and the soft sunbeams.
 * - The dome (buildSkyDome): a sky that deepens toward the top, a warm glow
 *   on the sun's side, a soft bank of cumulus low along the horizon, a
 *   horizon band toward the sun from `skyLookFor`, and stars and a moon at
 *   night.
 * - Sunbeams: a few faint shafts of light slanting down from the sun across
 *   the island in the morning and at sunset (fainter by day, none in rain or
 *   at night). They're soft glowing shapes, not true light shafts.
 * - Clouds: soft cumulus drifting over the island, lit like real ones (see
 *   buildClouds).
 * - Motes: specks of pollen and dust drifting in the air round the camera,
 *   glowing when the sun is behind them; fireflies at night (see buildMotes).
 */
import * as THREE from "three";
import { ATMO2, SUN_DIR } from "./atmos";
import { BEND } from "./globe";
import type { Daytime } from "./daytime";
import { mixHex } from "./daytime";
import { WATER_Y, WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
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
  /** How much of a cloud bank lies low along the horizon (0 for none, more in rain). */
  bank: number;
}

export function skyLookFor(time: Daytime, rain: number, lava: boolean): SkyLook {
  const overcast = rain > 0 || lava;
  const base: Record<Daytime, SkyLook> = {
    morning: { glow: "#ffc49a", glowAmount: 0.6, night: 0, beams: 0.11, bank: 0.9 },
    day: { glow: "#fff4dc", glowAmount: 0.12, night: 0, beams: 0.045, bank: 1 },
    sunset: { glow: "#ffb054", glowAmount: 0.85, night: 0, beams: 0.13, bank: 1 },
    night: { glow: "#3b4a7a", glowAmount: 0.25, night: 1, beams: 0, bank: 0.6 },
  };
  const k = { ...base[time] };
  if (overcast) {
    k.glowAmount *= 0.4;
    k.beams = 0;
    k.bank = lava ? 0.45 : k.bank * 1.25;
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
  const count = Math.min(48, Math.round((stormy ? 16 : 15) + (WORLD_HALF_X * WORLD_HALF_Z) / 2500));
  for (let i = 0; i < count; i++) {
    // Out past the island as well as over it, so far ones sit small and low toward the horizon.
    const cx = (rng() - 0.5) * 2 * (WORLD_HALF_X + 200);
    const base = 36 + rng() * 22;
    const cz = (rng() - 0.5) * 2 * (WORLD_HALF_Z + 140);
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
  const span = WORLD_HALF_X + 240;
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

/** The sky as seen from a dome with no glow, bank or night: what reflections (the rich water's sky map) are baked from. */
const PLAIN_SKY: SkyLook = { glow: "#ffffff", glowAmount: 0, night: 0, beams: 0, bank: 0 };

/**
 * Normal and High: the sky dome. A pale horizon deepening to a fuller blue at
 * the top, a broad warm glow on the sun's side and the sun itself, a soft bank
 * of cumulus low along the horizon behind the far mountains (lit on top and
 * toward the sun, and blued by the distance like everything that far away),
 * a band of color on the horizon under the sun, and stars and a moon at
 * night. It fades into the fog at the horizon, level with the sea's horizon
 * however high the camera is.
 */
export function buildSkyDome(P: WorldPalette, look: SkyLook = PLAIN_SKY): THREE.Mesh {
  const lit = new THREE.Color(mixHex("#ffffff", P.sun, 0.4));
  const shade = new THREE.Color(mixHex(P.skyTop, "#9aa2b8", 0.45));
  if (look.night > 0.5) {
    lit.lerp(new THREE.Color("#1c2550"), 0.55);
    shade.lerp(new THREE.Color("#0d1230"), 0.35);
  }
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(P.skyTop) },
      uHorizon: { value: new THREE.Color(P.skyHorizon) },
      uFog: { value: new THREE.Color(P.fog) },
      uSun: { value: new THREE.Color(P.sun) },
      uSunDir: { value: SUN_DIR.clone() },
      uGlow: { value: new THREE.Color(look.glow) },
      uGlowAmt: { value: look.glowAmount },
      uNight: { value: look.night },
      uBank: { value: look.bank },
      uCloudLit: { value: lit },
      uCloudShade: { value: shade },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uFog;
      uniform vec3 uSun;
      uniform vec3 uSunDir;
      uniform vec3 uGlow;
      uniform float uGlowAmt;
      uniform float uNight;
      uniform float uBank;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShade;
      uniform float uTime;
      varying vec3 vDir;
      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = p * 2.03 + 17.1;
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        // Level with the sea's horizon, which the globe sinks as the camera climbs (see globe.ts).
        float dipT = 2.0 * sqrt(max(cameraPosition.y - ${WATER_Y.toFixed(2)}, 0.5) * ${BEND.toFixed(6)});
        float y = d.y + dipT / sqrt(1.0 + dipT * dipT);
        vec3 col = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.5, y), 0.7));
        // The blue deepens toward the top, so the pale horizon reads as air.
        col = mix(col, uTop * vec3(0.72, 0.84, 0.98), smoothstep(0.4, 1.0, y) * (1.0 - uNight));
        float s = max(dot(d, uSunDir), 0.0);
        // A warm band low on the horizon, strongest under the sun (morning and sunset most).
        vec2 hz = normalize(d.xz + 1e-4);
        float az = max(dot(hz, normalize(uSunDir.xz)), 0.0);
        float band = exp(-max(y, 0.0) * 7.0) * (0.3 + 0.7 * az * az);
        col = mix(col, uGlow, clamp(band * uGlowAmt, 0.0, 1.0));
        // A broad warm glow over the sun's side of the sky, and the haze round the sun, brighter low down.
        col += uSun * (pow(s, 4.0) * 0.1 + pow(s, 16.0) * 0.1) * (1.0 - uNight);
        col += uSun * pow(s, 8.0) * 0.16 * (1.0 - smoothstep(0.0, 0.7, y)) * (1.0 - uNight);
        // A layer of soft cumulus overhead, painted on a plane so they shrink toward the horizon, lit from the sun's side.
        float bankK = min(uBank, 1.0);
        if (uBank > 0.0 && y > 0.03) {
          vec2 uv = d.xz / (y + 0.12) * 1.4 + vec2(uTime * 0.004, uTime * 0.0015);
          float dens = skyFbm(uv * 1.6);
          float lo = 0.57 - max(uBank - 1.0, 0.0) * 0.4;
          float cover = smoothstep(lo, lo + 0.15, dens);
          if (cover > 0.001) {
            float toSun = skyFbm(uv * 1.6 + normalize(uSunDir.xz) * 0.09);
            vec3 cloud = mix(uCloudShade, uCloudLit, clamp(0.55 + (dens - toSun) * 4.0, 0.0, 1.0));
            cloud = mix(cloud, uHorizon, smoothstep(0.45, 0.05, y) * 0.45);
            col = mix(col, cloud, cover * smoothstep(0.03, 0.14, y) * bankK * 0.92);
          }
        }
        // A bank of soft cumulus low along the horizon, rising over the far mountains: a ragged top, billows inside,
        // lit on top and toward the sun, a little blued by the distance.
        if (uBank > 0.0 && y < 0.45) {
          vec2 around = hz * 3.2;
          float top = 0.07 + 0.22 * uBank * skyFbm(around * 0.8 + vec2(uTime * 0.002, 0.0));
          float billow = skyFbm(around * 3.4 + vec2(0.0, y * 20.0));
          float edge = top + (billow - 0.5) * 0.08;
          float cover = smoothstep(edge, edge - 0.035, y) * smoothstep(-0.03, 0.02, y);
          float up = clamp(y / max(edge, 0.02), 0.0, 1.0);
          float sunSide = pow(az, 2.0);
          vec3 cloud = mix(uCloudShade, uCloudLit, clamp(0.2 + 0.6 * up + 0.15 * sunSide + 0.35 * (billow - 0.5), 0.0, 1.0));
          cloud += uCloudLit * smoothstep(0.65, 1.0, up) * sunSide * 0.22;
          cloud = mix(cloud, uHorizon, 0.22);
          col = mix(col, cloud, cover * bankK);
        }
        col = mix(uFog, col, smoothstep(-0.02, 0.06, y));
        if (uNight > 0.5) {
          // Stars: a few bright points that twinkle, fading toward the horizon.
          vec3 cell = floor(d * 170.0);
          float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          if (h > 0.9935) {
            vec3 c = normalize(cell + 0.5);
            float r = length(d - c) * 170.0;
            float tw = 0.6 + 0.4 * sin(uTime * (2.0 + h * 3.0) + h * 400.0);
            col += vec3(0.92, 0.95, 1.0) * smoothstep(0.55, 0.0, r) * tw * smoothstep(0.02, 0.3, y);
          }
          // The moon: a crisp pale disc with a soft halo.
          float disc = smoothstep(0.99935, 0.9996, s);
          float mottle = 0.88 + 0.12 * sin(d.x * 900.0) * sin(d.z * 700.0);
          col = mix(col, vec3(0.93, 0.95, 1.0) * mottle, disc);
          col += vec3(0.55, 0.62, 0.85) * pow(s, 60.0) * 0.25;
        } else {
          col += uSun * (pow(s, 900.0) * 3.5 + pow(s, 60.0) * 0.35 + pow(s, 6.0) * 0.08);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 20), mat);
  dome.frustumCulled = false;
  // Drawn after the solid scenery, not before: the GPU then skips the sky
  // wherever land, trees or animals already cover it, instead of shading the
  // whole screen as sky and painting over most of it. (See-through things
  // still come after, and blend over it as before.)
  dome.renderOrder = 5;
  return dome;
}

/** Specks drifting in the air round the camera: pollen and dust by day, fireflies at night. */
export interface Motes {
  points: THREE.Points;
  update(t: number, cam: THREE.Vector3): void;
  dispose(): void;
}

/** How the air's specks look at each hour: their color and how brightly they show. Fireflies blink at night. */
export const MOTE_LOOK: Record<Daytime, { color: string; glow: number }> = {
  morning: { color: "#ffe6c4", glow: 1.4 },
  day: { color: "#fff3d0", glow: 1.2 },
  sunset: { color: "#ffc070", glow: 1.7 },
  night: { color: "#d8ff7a", glow: 2.4 },
};

/** The box of air round the camera the specks fill, in meters (wide, tall, deep). */
const MOTE_BOX = [34, 9, 34] as const;

/**
 * Pollen and dust drifting in the air round the camera, so the air between
 * the sky and the meadow is alive: soft specks that drift with the wind and
 * bob, fading in a few meters out and away before the box's edge, and
 * glowing when you look toward the sun through them. At night they're
 * fireflies that blink. One draw, all moved on the GPU; none in rain.
 */
export function buildMotes(time: Daytime, high: boolean, rng: () => number = Math.random): Motes {
  const n = high ? 520 : 260;
  const seeds = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) seeds[i] = rng();
  const geo = new THREE.BufferGeometry();
  // Positions are worked out in the shader; this only gives three.js a count.
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
  const look = MOTE_LOOK[time];
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector2() },
      uScale: { value: 600 },
      uSunDir: { value: SUN_DIR.clone() },
      uColor: { value: new THREE.Color(look.color) },
      uGlow: { value: look.glow },
      uNight: { value: time === "night" ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform vec3 uCam;
      uniform vec2 uWind;
      uniform float uScale;
      uniform vec3 uSunDir;
      varying float vAlpha;
      varying float vBack;
      varying float vTw;
      void main() {
        vec3 box = vec3( ${MOTE_BOX.map((v) => v.toFixed(1)).join(", ")} );
        vec3 p = seed.xyz * box;
        // Drift with the wind, wander and bob.
        p.xz += uWind * uTime * 0.35;
        p.x += sin( uTime * 0.37 + seed.w * 12.0 ) * 0.7;
        p.z += cos( uTime * 0.29 + seed.w * 9.0 ) * 0.7;
        p.y += sin( uTime * 0.6 + seed.w * 6.283 ) * 0.4;
        // Wrapped into the box round the camera.
        vec3 base = uCam - vec3( box.x * 0.5, 2.5, box.z * 0.5 );
        p = base + mod( p - base, box );
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        float dist = - mv.z;
        gl_PointSize = 0.12 * ( 0.6 + 0.8 * fract( seed.w * 7.0 ) ) * uScale / max( dist, 0.5 );
        // In a few meters out, gone before the box's edge, so none pops in or out.
        vAlpha = smoothstep( 1.5, 4.0, dist ) * ( 1.0 - smoothstep( 11.0, 16.0, dist ) );
        // Looking toward the sun through them, they light up.
        vBack = pow( max( dot( normalize( p - cameraPosition ), uSunDir ), 0.0 ), 4.0 );
        vTw = seed.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGlow;
      uniform float uNight;
      uniform float uTime;
      varying float vAlpha;
      varying float vBack;
      varying float vTw;
      void main() {
        float r = length( gl_PointCoord - 0.5 ) * 2.0;
        float a = 1.0 - smoothstep( 0.0, 1.0, r );
        a *= a;
        // Fireflies blink, each in its own time.
        float blink = uNight > 0.5 ? max( 0.0, sin( uTime * ( 1.2 + vTw * 1.8 ) + vTw * 50.0 ) ) : 1.0;
        float k = a * vAlpha * blink * ( 0.35 + 0.9 * vBack ) * uGlow;
        gl_FragColor = vec4( uColor * k, 1.0 );
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  const size = new THREE.Vector2();
  // Point sizes are in pixels: scaled to this frame's height and field of view.
  points.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(size);
    mat.uniforms.uScale.value = size.y * 0.5 * camera.projectionMatrix.elements[5];
  };
  return {
    points,
    update(t, cam) {
      mat.uniforms.uTime.value = t;
      (mat.uniforms.uCam.value as THREE.Vector3).copy(cam);
      (mat.uniforms.uWind.value as THREE.Vector2).set(ATMO2.z, ATMO2.w);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
