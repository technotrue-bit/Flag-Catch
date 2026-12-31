/**
 * The sky's extras by time of day, and the soft sunbeams.
 * - The dome (buildSkyDome): a sky that deepens toward the top, a warm glow
 *   on the sun's side, great heaps of cumulus standing along the horizon
 *   (sculpted once, in cloudbank.ts), a horizon band toward the sun from
 *   `skyLookFor`, and stars and a moon at night.
 * - Sunbeams: a few faint shafts of light slanting down from the sun across
 *   the island in the morning and at sunset (fainter by day, none in rain or
 *   at night). They're soft glowing shapes, not true light shafts.
 * - Clouds: cumulus drifting over the island, of the same soft vapor as the
 *   ones on the horizon (see buildClouds).
 * - Motes: specks of pollen and dust drifting in the air round the camera,
 *   glowing when the sun is behind them; fireflies at night (see buildMotes).
 */
import * as THREE from "three";
import { ATMO2, SUN_DIR } from "./atmos";
import { BEND } from "./globe";
import type { Daytime } from "./daytime";
import { mixHex } from "./daytime";
import { CARD_KINDS, type CloudStrip, STRIP_LOW, STRIP_TALL, cardPuffs, cloudPuffs, cloudStrip } from "./cloudbank";
import { mulberry32 } from "./rng";
import { WATER_Y, WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";
import type { WeatherState } from "./weather";
import type { WorldDef, WorldPalette } from "./worlds";

export interface SkyLook {
  /** The horizon band's color toward the sun, and how strong it is (0 for none). */
  glow: string;
  glowAmount: number;
  /** 1 at night: stars come out and the sun is a moon. */
  night: number;
  /** How bright the haze is in the sun's quarter of the sky, all the way down to the horizon (0 for none). */
  sunward: number;
  /** How bright the sunbeams are (0 for none). */
  beams: number;
  /** How much cloud is heaped along the horizon (0 for none, 1 on a fair day, more in rain). */
  bank: number;
  /** The hour and weather the clouds are lit for (see cloudLightFor). */
  time: Daytime;
  stormy: boolean;
  lava: boolean;
}

export function skyLookFor(time: Daytime, rain: number, lava: boolean): SkyLook {
  const overcast = rain > 0 || lava;
  const base: Record<Daytime, Omit<SkyLook, "time" | "stormy" | "lava">> = {
    morning: { glow: "#ffc49a", glowAmount: 0.6, night: 0, sunward: 0.72, beams: 0.11, bank: 0.9 },
    day: { glow: "#fff4dc", glowAmount: 0.12, night: 0, sunward: 0.92, beams: 0.045, bank: 1 },
    sunset: { glow: "#ffb054", glowAmount: 0.85, night: 0, sunward: 0.8, beams: 0.13, bank: 1 },
    night: { glow: "#3b4a7a", glowAmount: 0.25, night: 1, sunward: 0, beams: 0, bank: 0.6 },
  };
  const k = { ...base[time], time, stormy: rain > 0, lava };
  if (overcast) {
    k.glowAmount *= 0.4;
    k.sunward = 0;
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
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: brightness }, uSunDir: { value: SUN_DIR.clone() } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying float vEdge;
      varying vec3 vView;
      varying float vToward;
      uniform vec3 uSunDir;
      void main() {
        vec3 transformed = position;
        // A shaft glows when you look toward the sun and all but vanishes the other way, where it would stand
        // straight up over the horizon like a stray white pole.
        vec3 look = normalize( ( modelMatrix * vec4( position, 1.0 ) ).xyz - cameraPosition );
        vToward = smoothstep( -0.1, 0.55, dot( look, uSunDir ) );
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
      varying float vToward;
      void main() {
        // A beam is a far off thing: it fades out as the camera comes near, so
        // walking (or the menu camera sweeping) into one never washes the view white.
        float far = smoothstep( ${NEAR_FADE[0].toFixed(1)}, ${NEAR_FADE[1].toFixed(1)}, length( vView ) );
        if ( far <= 0.0 ) discard;
        // Soft at both ends and at the sides.
        float a = smoothstep( 0.0, 0.12, vAlong ) * ( 1.0 - smoothstep( 0.35, 1.0, vAlong ) ) * pow( vEdge, 1.6 ) * far * vToward;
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
  // Put in place here, once: the world stops placing its still things before these are added (see freezeStill in
  // world.ts), and unplaced they all stood on one spot, upright, as a white pole in the middle of the island.
  group.updateMatrixWorld(true);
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
  mesh: THREE.Mesh;
  update(t: number): void;
  dispose(): void;
}

/**
 * The colors a cloud is painted in: its sunlit side, its shaded side, how strongly its thin edges catch the light, and
 * how dark and how bright its shade runs (fair clouds glow through, storm clouds don't).
 */
export interface CloudLight {
  lit: string;
  shade: string;
  rim: number;
  deep: readonly [number, number];
}

/**
 * Clouds take the light of the hour: white by day, gold at sunset, moonlit at
 * night, grey in a storm and dull red over lava. In fair weather their shaded
 * side is the sky's own color made paler and a little violet, always lighter
 * than the sky behind it: that is what makes a cloud solid and lit from
 * within, where a darker shade reads as rock by day and as a smudge at night.
 */
export function cloudLightFor(P: WorldPalette, time: Daytime, stormy: boolean, lava: boolean): CloudLight {
  if (lava) return { lit: "#b08a84", shade: "#4f3c45", rim: 0.4, deep: [0.5, 0.95] };
  if (stormy) return { lit: mixHex("#c9ced9", P.skyHorizon, 0.25), shade: mixHex("#5c677e", P.skyTop, 0.2), rim: 0.25, deep: [0.5, 0.95] };
  const lit = mixHex("#ffffff", P.sun, time === "day" ? 0.12 : 0.55);
  // The sky as it is behind the clouds, partway up from the horizon.
  const behind = mixHex(P.skyTop, P.skyHorizon, 0.6);
  if (time === "night") {
    const moonlit = mixHex(lit, "#1c2550", 0.5);
    return { lit: moonlit, shade: mixHex(behind, moonlit, 0.35), rim: 0.55, deep: [0.86, 1.05] };
  }
  const shade = { morning: mixHex(behind, "#cfc9e6", 0.5), day: mixHex(behind, "#e3dff0", 0.6), sunset: mixHex(behind, "#a79fd6", 0.5) }[time];
  return { lit, shade, rim: 1, deep: [{ morning: 0.8, day: 0.74, sunset: 0.72 }[time], 1.04] };
}

/** The bright haze the clouds' feet melt into, whose light spills over the far trees and hilltops (see atmos.ts). */
export function cloudGlow(P: WorldPalette, time: Daytime): string {
  return mixHex(P.skyHorizon, cloudLightFor(P, time, false, false).lit, 0.55);
}

/** The warm haze under the sun (linear), shared by the sky, the clouds' feet and the far mountains' (see backdrop.ts), so they melt into one another. */
export function sunHaze(P: WorldPalette, time: Daytime): THREE.Color {
  // No brighter than full: red past it hits its ceiling partway out, and the glow ends in a ring. Any more green turns the
  // gold lemon. Morning and evening it's nearer the sun's own color.
  return new THREE.Color(1, 0.92, 0.63).lerp(new THREE.Color(P.sun), time === "day" ? 0.2 : 0.6);
}

function cloudUniforms(light: CloudLight) {
  return {
    uCloudLit: { value: new THREE.Color(light.lit) },
    uCloudShade: { value: new THREE.Color(light.shade) },
    uCloudRim: { value: light.rim },
    uCloudDeep: { value: new THREE.Vector2(...light.deep) },
  };
}

/**
 * A cloud's color, the same for the far ones and those overhead, from `k` (how sunlit it is, how open to the sky, how
 * thin its edge), `behind` (how nearly the sun is right behind it) and `solid` (how much its body shades with the sun
 * there: the far heaps in full, the small thin ones higher up hardly at all).
 */
const CLOUD_COLOR = /* glsl */ `
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShade;
      uniform float uCloudRim;
      uniform vec2 uCloudDeep;
      vec3 cloudColor(vec3 k, float behind, float solid) {
        // With the sun behind it a cloud turns its shaded side to you, cooler and deeper, and its edges burn.
        float back = smoothstep(0.55, 0.9, behind) * solid * uCloudRim;
        vec3 cloud = uCloudShade * mix(uCloudDeep.x - 0.2 * back, uCloudDeep.y, k.g) * mix(vec3(1.0), vec3(0.6, 0.69, 0.88), back);
        // Curved, so there are as many soft middle tones to the eye as there are in the light.
        float lit = min(k.r * 1.3, 1.0);
        cloud = mix(cloud, uCloudLit, lit * lit * (1.0 - 0.72 * back));
        // A bright rim where an edge catches the sun, and light through thin edges with the sun behind them.
        return cloud + uCloudLit * (0.32 * k.b * k.b * k.b * k.r + k.b * (0.02 + 0.9 * pow(behind, 3.0) + 0.9 * back * k.b)) * uCloudRim;
      }`;

/**
 * Cumulus drifting across the island, of the same vapor as the heaps on the
 * horizon: a few clouds sculpted once (see cloudbank.ts), each drawn as a card
 * that faces the camera and is lit for wherever the sun stands from there. Far
 * ones melt into the horizon's haze. One draw, all moved on the GPU.
 */
export function buildClouds(rng: () => number, def: WorldDef, weather: WeatherState, P: WorldPalette, time: Daytime): Clouds {
  const stormy = !!(def.storm || def.visualStorm) || weather.rain > 0;
  const count = Math.min(48, Math.round((stormy ? 16 : 15) + (WORLD_HALF_X * WORLD_HALF_Z) / 2500));
  const places = new Float32Array(count * 4);
  const looks = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Out past the island as well as over it, so far ones sit small and low toward the horizon.
    const x = (rng() - 0.5) * 2 * (WORLD_HALF_X + 200);
    const y = 42 + rng() * 22;
    const z = (rng() - 0.5) * 2 * (WORLD_HALF_Z + 140);
    const speed = (0.6 + rng() * 0.9) * (def.storm || def.visualStorm ? 3.8 : 1 + weather.windVisual * 1.4);
    places.set([x, y, z, speed], i * 4);
    // How wide its card is, which cloud it shows, and whether that one is turned round.
    looks.set([28 + rng() * 20, Math.floor(rng() * CARD_KINDS), rng() < 0.5 ? -1 : 1], i * 3);
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("aPlace", new THREE.InstancedBufferAttribute(places, 4));
  geo.setAttribute("aLook", new THREE.InstancedBufferAttribute(looks, 3));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      ...cloudUniforms(cloudLightFor(P, time, stormy, def.liquid === "lava")),
      tCards: { value: null as THREE.Texture | null },
      uHorizon: { value: new THREE.Color(P.skyHorizon) },
      uSunDir: { value: SUN_DIR.clone() },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aPlace;
      attribute vec3 aLook;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vSun;
      varying vec4 vCard;
      void main() {
        // Drifts across the island and wraps around the far side.
        const float SPAN = ${(WORLD_HALF_X + 240).toFixed(1)};
        vec3 at = aPlace.xyz;
        at.x = mod( at.x + uTime * aPlace.w + SPAN, 2.0 * SPAN ) - SPAN;
        // Faces the camera from where the globe lets it be seen (see globe.ts), upright.
        vec3 to = cameraPosition - at;
        to.y += ${BEND.toFixed(6)} * dot( to.xz, to.xz );
        float dist = length( to );
        vec3 z = to / dist;
        vec3 x = normalize( vec3( z.z, 0.0, -z.x ) + vec3( 1e-4, 0.0, 0.0 ) );
        vec3 y = cross( z, x );
        vec3 transformed = at + ( x * position.x + y * position.y * 0.5 ) * aLook.x;
        vUv = vec2( ( aLook.y + 0.5 + position.x * aLook.z ) / ${CARD_KINDS.toFixed(1)}, position.y + 0.5 );
        // The sun as the card sees it, leaned to the side and up a little so every cloud keeps its form (as in cloudbank.ts).
        vSun = normalize( vec3( dot( uSunDir, x ) * aLook.z, dot( uSunDir, y ) * 1.4, dot( uSunDir, z ) * 0.4 ) );
        // How far up the cloud this is, how much of the shaded underside shows from below, how far off it is, and how
        // nearly the sun is behind it. (Right at the camera it thins to nothing.)
        vCard = vec4( smoothstep( 0.16, 0.5, position.y + 0.5 ), smoothstep( 0.35, 0.95, -z.y ), smoothstep( 110.0, 380.0, dist ), max( dot( -z, uSunDir ), 0.0 ) );
        #include <project_vertex>
        // No fog, so far ones show past the far plane: pinned just in front of the far horizon (backdrop.ts) instead.
        gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99998 );
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tCards;
      uniform vec3 uHorizon;
      varying vec2 vUv;
      varying vec3 vSun;
      varying vec4 vCard;
      ${CLOUD_COLOR}
      void main() {
        vec4 c = texture2D( tCards, vUv );
        if ( c.a < 0.004 ) discard;
        vec3 k = c.rgb / c.a;
        // Which way this part of the cloud faces.
        vec3 n = vec3( k.xy * 2.0 - 1.0, 0.0 );
        n.z = sqrt( max( 1.0 - dot( n.xy, n.xy ), 0.0 ) );
        float lit = smoothstep( -0.05, 0.92, dot( n, vSun ) ) * mix( 0.62, 1.0, vCard.x ) * ( 1.0 - 0.45 * vCard.y );
        vec3 col = cloudColor( vec3( lit, k.b, pow( 1.0 - n.z, 2.0 ) ), vCard.w, 0.12 );
        // Far ones melt into the horizon's haze.
        gl_FragColor = vec4( mix( col, uHorizon, 0.5 * vCard.z ), c.a );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // Behind everything else that is see-through: the sea, rain, smoke, name tags.
  mesh.renderOrder = -2;
  let strip: CloudStrip | null = null;
  mesh.onBeforeRender = (renderer) => {
    if (strip) return;
    strip = cloudStrip(cardPuffs(mulberry32(67)), 2048, stormy, true);
    strip.bake(renderer);
    mat.uniforms.tCards.value = strip.texture;
  };
  return {
    mesh,
    update(t: number) {
      mat.uniforms.uTime.value = t;
    },
    dispose() {
      mat.dispose();
      strip?.dispose();
    },
  };
}

/** The sky as seen from a dome with no glow, bank or night: what reflections (the rich water's sky map) are baked from. */
const PLAIN_SKY: SkyLook = { glow: "#ffffff", glowAmount: 0, night: 0, sunward: 0, beams: 0, bank: 0, time: "day", stormy: false, lava: false };

/** The world's sky color, deeper and more its own hue: what the pale horizon rises into. */
function fuller(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  return c.setRGB(c.r ** 1.45, c.g ** 1.45, c.b ** 1.45);
}

/**
 * Normal and High: the sky dome. A pale horizon deepening to a fuller blue at
 * the top, a broad warm glow on the sun's side and the sun itself, cumulus
 * heaped along the horizon behind the far mountains (see cloudbank.ts; their
 * tops take the hour's sunlight and their undersides the sky's own color, as
 * the clouds overhead do), a band of color on the horizon under the sun, and
 * stars and a moon at night. It fades into the fog at the horizon, level with
 * the sea's horizon however high the camera is.
 */
export function buildSkyDome(P: WorldPalette, look: SkyLook = PLAIN_SKY): THREE.Mesh {
  const light = cloudLightFor(P, look.time, look.stormy, look.lava);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: fuller(P.skyTop) },
      uHorizon: { value: new THREE.Color(P.skyHorizon) },
      uFog: { value: new THREE.Color(P.fog) },
      // Behind rain clouds the sun is a pale patch: its own gold added over dark grey is brown.
      uSun: { value: new THREE.Color(look.stormy ? mixHex(P.sun, P.skyHorizon, 0.8) : P.sun) },
      uSunDir: { value: SUN_DIR.clone() },
      uGlow: { value: new THREE.Color(look.glow) },
      uGlowAmt: { value: look.glowAmount },
      uNight: { value: look.night },
      uBank: { value: look.bank },
      uSunward: { value: look.sunward },
      uSunHaze: { value: sunHaze(P, look.time) },
      tClouds: { value: null as THREE.Texture | null },
      ...cloudUniforms(light),
      // What their feet melt into: the horizon's haze, bright with sunlight on a fair day.
      uCloudFeet: { value: new THREE.Color(look.stormy || look.lava || look.night ? P.skyHorizon : cloudGlow(P, look.time)).multiplyScalar(1.05) },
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
      uniform float uSunward;
      uniform vec3 uSunHaze;
      uniform sampler2D tClouds;
      uniform vec3 uCloudFeet;
      uniform float uTime;
      varying vec3 vDir;
      ${CLOUD_COLOR}
      void main() {
        vec3 d = normalize(vDir);
        // Level with the sea's horizon, which the globe sinks as the camera climbs (see globe.ts).
        float dipT = 2.0 * sqrt(max(cameraPosition.y - ${WATER_Y.toFixed(2)}, 0.5) * ${BEND.toFixed(6)});
        float y = d.y + dipT / sqrt(1.0 + dipT * dipT);
        vec3 col = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.42, y), 0.6));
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
        // Under the sun the haze is bright and warm right down to the horizon, so you can tell where it stands without it
        // being in view: first white (or the hour's own glow, morning and sunset), then gold in the middle. (Gold straight
        // over blue is lavender, or grey.)
        float up = max(y - 0.08, 0.0);
        float off = 2.0 * (1.0 - az) + 1.7 * up * up;
        float sunward = uSunward * exp(-off * 9.0);
        col = mix(col, mix(vec3(1.0, 1.0, 0.98), uGlow * 1.25, uGlowAmt), uSunward * exp(-off * 3.4));
        col = mix(col, uSunHaze, sunward * 0.92);
        // The heaped clouds (see cloudbank.ts): how sunlit each part is, how open to the sky, how thin its edge.
        float cloudy = 0.0;
        if (uBank > 0.0) {
          float yc = clamp(y, -0.2, 0.9);
          vec2 at = vec2(atan(d.z, d.x) * 0.15915494 + 0.012 * sin(uTime * 0.012), (0.5 * log((1.0 + yc) / (1.0 - yc)) - (${STRIP_LOW.toFixed(4)})) / ${STRIP_TALL.toFixed(8)});
          if (at.y > 0.0 && at.y < 1.0) {
            vec4 c = texture2D(tClouds, at);
            vec3 cloud = cloudColor(c.rgb / max(c.a, 0.004), s, 1.0 - 0.85 * smoothstep(0.16, 0.3, y));
            // Their feet melt into the bright haze, so the whole bank glows behind the hills.
            cloud = mix(cloud, uCloudFeet, 0.85 * exp(-max(y, 0.0) * 11.0));
            cloud = mix(cloud, uSunHaze, 0.75 * sunward * exp(-max(y, 0.0) * 8.0));
            cloudy = c.a * (1.0 - smoothstep(0.95, 1.0, at.y));
            col = mix(col, cloud, cloudy);
          }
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
            col += vec3(0.92, 0.95, 1.0) * smoothstep(0.55, 0.0, r) * tw * smoothstep(0.02, 0.3, y) * (1.0 - cloudy);
          }
          // The moon: a crisp pale disc with a soft halo.
          float disc = smoothstep(0.99935, 0.9996, s);
          float mottle = 0.88 + 0.12 * sin(d.x * 900.0) * sin(d.z * 700.0);
          col = mix(col, vec3(0.93, 0.95, 1.0) * mottle, disc);
          col += vec3(0.55, 0.62, 0.85) * pow(s, 60.0) * 0.25;
        } else {
          col += uSun * (pow(s, 900.0) * 3.5 + pow(s, 60.0) * 0.35 + pow(s, 6.0) * 0.08) * (1.0 - 0.75 * cloudy);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 20), mat);
  if (look.bank > 0) {
    // Sculpted the first time the sky is drawn, as sharp as this screen can show (see cloudbank.ts).
    let strip: CloudStrip | null = null;
    mat.addEventListener("dispose", () => strip?.dispose());
    dome.onBeforeRender = (renderer) => {
      if (strip) return;
      strip = cloudStrip(cloudPuffs(mulberry32(61), look.bank, look.stormy), renderer.getDrawingBufferSize(new THREE.Vector2()).x > 1500 ? 4096 : 2048, look.stormy);
      strip.bake(renderer);
      mat.uniforms.tClouds.value = strip.texture;
    };
  }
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
      uniform float uNight;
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
        vec3 look = normalize( p - cameraPosition );
        // By day they show against the land; up against the bright sky they'd read as snow.
        vAlpha *= 1.0 - 0.7 * smoothstep( -0.02, 0.2, look.y ) * ( 1.0 - uNight );
        // Looking toward the sun through them, they light up.
        vBack = pow( max( dot( look, uSunDir ), 0.0 ), 4.0 );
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
