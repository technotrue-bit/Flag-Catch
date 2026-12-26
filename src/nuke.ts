/**
 * The Night Bat's nuke going off: a flash, a shock dome racing out to exactly where it hits, a skirt of dust along the
 * ground, and a mushroom cloud that climbs and rolls for a good ten seconds, tall enough to be seen from anywhere on the
 * map.
 *
 * Like the other explosions (see fx.ts) it's moved, grown, colored and faded by the GPU from one number, its age, so it
 * costs the phone's processor nothing a frame. Unlike them it isn't lost to the fog or below the horizon: past the
 * horizon it stands on it (see pinDip in globe.ts), so a rival's cloud shows over the hills from your own base.
 */
import * as THREE from "three";
import { BEND } from "./globe";
import { RAMP } from "./models";

/** Seconds a cloud lasts, from the flash to its last wisp. */
export const CLOUD_LIFE = 11;
/** How high (m) its cap rises. */
export const CLOUD_HEIGHT = 38;
/** Seconds the shock dome takes to reach the edge. */
export const DOME_TIME = 0.75;

/** The kinds of puff: the cap's rolling rim, the ball inside it, the stem, the dust along the ground, a pale collar. */
const RIM = 0;
const BALL = 1;
const STEM = 2;
const SKIRT = 3;
const COLLAR = 4;
const COUNTS = [46, 18, 34, 34, 16];

/** GLSL: lowers a world point with the globe, but never below the horizon as seen from here (see pinDip). */
const SINK = /* glsl */ `
  uniform vec3 uBase;
  vec3 sink(vec3 p) {
    float d = distance(p.xz, cameraPosition.xz);
    float pin = uBase.y - cameraPosition.y + 2.0 * sqrt(max(0.5, cameraPosition.y) * ${BEND.toFixed(6)}) * d;
    p.y -= max(0.0, min(${BEND.toFixed(6)} * d * d, pin));
    return p;
  }
  // Never cut off by the far plane: it's meant to be seen from across the map.
  vec4 keep(vec4 c) {
    c.z = min(c.z, c.w * 0.99995);
    return c;
  }
`;

function cloudMaterial(noise: THREE.Texture): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { uAge: { value: 0 }, uReach: { value: 36 }, uScale: { value: 1 }, uBase: { value: new THREE.Vector3() }, uNoise: { value: null } }]),
    vertexShader: /* glsl */ `
      attribute vec4 aPuff; // Its kind, and three numbers of its own (0 to 1).
      uniform float uAge;
      uniform float uReach;
      uniform float uScale;
      varying vec2 vUv;
      varying vec2 vNoiseUv;
      varying float vKind;
      varying float vSeed;
      varying float vHeat;
      varying float vGone;
      varying float vNear;
      ${SINK}
      void main() {
        float kind = aPuff.x;
        float a = aPuff.y * 6.2832;
        float b = aPuff.z;
        float c = aPuff.w;
        vec2 out2 = vec2(cos(a), sin(a));
        // The cap climbs fast, then slower, spreading as it goes.
        float top = 3.0 + ${(CLOUD_HEIGHT - 3).toFixed(1)} * (1.0 - exp(-0.62 * uAge));
        float wide = 2.5 + 11.5 * (1.0 - exp(-0.7 * uAge));
        float fat = 3.0 + 4.0 * (1.0 - exp(-0.8 * uAge));
        float t = uAge;
        float life = ${CLOUD_LIFE.toFixed(1)};
        vec3 pos = uBase;
        float size;
        float heat;
        if (kind < 0.5) {
          // The cap's rim: a ring that rolls over itself, up the inside and down round the outside.
          float roll = b * 6.2832 - t * 1.5;
          pos.xz += out2 * (wide + cos(roll) * fat);
          pos.y += top + sin(roll) * fat * 0.62;
          size = 6.0 + 6.5 * (1.0 - exp(-0.9 * t));
          // Hottest underneath and inside, where the fire is.
          heat = 1.15 - t * 0.2 - 0.3 * sin(roll) - 0.22 * cos(roll);
        } else if (kind < 1.5) {
          pos.xz += out2 * wide * 0.75 * sqrt(b);
          pos.y += top + fat * (0.35 + 0.55 * c) * (1.0 - 0.5 * b);
          size = 7.0 + 7.5 * (1.0 - exp(-0.9 * t));
          heat = 1.3 - t * 0.24;
        } else if (kind < 2.5) {
          // The stem, drawn up into the cap: narrow in the middle, flaring where it leaves the ground.
          float up = fract(b + t * 0.07);
          a += up * 3.0 + t * 0.5;
          out2 = vec2(cos(a), sin(a));
          float r = 1.6 + 5.5 * pow(1.0 - up, 5.0) * min(1.0, t) + 2.4 * smoothstep(0.75, 1.0, up);
          pos.xz += out2 * r * (0.55 + 0.45 * c);
          pos.y += up * top;
          size = (4.2 + 2.2 * c) * (0.6 + 0.4 * min(1.0, t));
          heat = 0.95 - t * 0.24 + 0.35 * up;
        } else if (kind < 3.5) {
          // Dust thrown out along the ground as far as the blast reaches, quick to clear.
          life = 2.4 + 1.2 * c;
          float r = uReach * (1.0 - exp(-2.6 * t)) * (0.72 + 0.26 * b);
          pos.xz += out2 * r;
          pos.y += 0.8 + 1.6 * c + t * 0.5;
          size = 2.4 + 3.2 * min(1.0, t);
          heat = 0.5 - t * 1.4;
        } else {
          // A pale collar of cloud pushed out under the cap as it goes up.
          life = 5.5;
          float r = 4.0 + 13.0 * (1.0 - exp(-0.8 * t));
          pos.xz += out2 * r;
          pos.y += top * 0.6 + b;
          size = (3.2 + 2.0 * c) * min(1.0, t * 1.2);
          heat = -1.0;
        }
        float k = t / life;
        if (t < 0.02 || k >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        // A little fat bomb's is the same cloud, a fraction of the size.
        pos = uBase + (pos - uBase) * uScale;
        size *= uScale;
        vec4 mv = viewMatrix * vec4(sink(pos), 1.0);
        float turn = (b + c) * 6.2832 + t * (c - 0.5) * 0.5;
        vec2 corner = position.xy;
        mat2 rot = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        mv.xy += corner * size * 1.25;
        gl_Position = keep(projectionMatrix * mv);
        vUv = corner * 2.5;
        vNoiseUv = rot * corner + vec2(b * 3.7, c * 5.3);
        vKind = kind;
        vSeed = b;
        vHeat = heat;
        vGone = smoothstep(kind < 2.5 ? 0.62 : 0.3, 1.0, k + (c - 0.5) * 0.12);
        vNear = -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      varying vec2 vUv;
      varying vec2 vNoiseUv;
      varying float vKind;
      varying float vSeed;
      varying float vHeat;
      varying float vGone;
      varying float vNear;
      #include <common>
      #include <lights_pars_begin>
      void main() {
        float d = length(vUv);
        float n = texture2D(uNoise, vNoiseUv * 0.55).r;
        float n2 = texture2D(uNoise, vNoiseUv * 1.3 + 0.5).r;
        float shape = d * 0.8 + (n - 0.5) * 0.55 + (0.5 - n2) * 0.26 + 0.05 + smoothstep(0.85, 1.25, d) * 1.2;
        // Eaten away as it ages, and thinned to rags right at the camera so it never fills the view.
        float limit = 0.88 - vGone * 1.05 - (1.0 - smoothstep(5.0, 13.0, vNear)) * 0.7;
        float rim = limit - shape;
        if (rim < 0.02) discard;
        // Each puff is a ball of smaller lumps, lit in the toon world's bands.
        vec2 q = vUv * 0.85;
        vec2 bu = vUv * 0.3 + vSeed * vec2(3.7, 5.3);
        float b0 = texture2D(uNoise, bu).r;
        vec2 g = vec2(texture2D(uNoise, bu + vec2(0.035, 0.0)).r - b0, texture2D(uNoise, bu + vec2(0.0, 0.035)).r - b0) * 8.0;
        vec3 N = normalize(vec3(q - g, sqrt(max(0.05, 1.0 - dot(q, q)))));
        float crest = smoothstep(0.25, 0.75, b0);
        vec3 irr = ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          irr += getHemisphereLightIrradiance(hemisphereLights[0], N);
        #endif
        #if NUM_DIR_LIGHTS > 0
          float ndl;
          #pragma unroll_loop_start
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
            ndl = dot(N, directionalLights[i].direction) + (n - 0.5) * 0.35;
            irr += directionalLights[i].color * (smoothstep(-0.15, 0.05, ndl) * 0.6 + smoothstep(0.35, 0.5, ndl) * 0.4);
          }
          #pragma unroll_loop_end
        #endif
        vec3 tint = vKind < 2.5 ? vec3(0.27, 0.2, 0.2) : (vKind < 3.5 ? vec3(0.72, 0.58, 0.4) : vec3(0.86, 0.84, 0.82));
        vec3 col = tint * irr * RECIPROCAL_PI * (0.8 + 0.28 * crest);
        // Fire in flat steps of heat, showing through the creases of the smoke longest.
        float heat = vHeat + (0.5 - crest) * 0.5 - max(N.y, 0.0) * 0.25 - d * 0.12;
        vec3 fire = vec3(0.45, 0.06, 0.03);
        fire = mix(fire, vec3(1.15, 0.36, 0.04), smoothstep(0.3, 0.42, heat));
        fire = mix(fire, vec3(1.35, 0.9, 0.14), smoothstep(0.62, 0.74, heat));
        fire = mix(fire, vec3(1.7, 1.55, 1.05), smoothstep(0.95, 1.08, heat));
        col = mix(col, fire, smoothstep(0.08, 0.26, heat));
        // Barely soft at the edge: each puff hides those behind it, so a wide soft rim would show the sky as a pale line.
        gl_FragColor = vec4(col, smoothstep(0.02, 0.07, rim));
        #include <colorspace_fragment>
      }`,
    lights: true,
    transparent: true,
    depthWrite: true,
  });
  mat.uniforms.uNoise.value = noise;
  return mat;
}

/** The shock dome (and, before it lands, the red dome that shows how far it will hit): bright at its rim, clear inside. */
function domeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uBase: { value: new THREE.Vector3() }, uSize: { value: 1 }, uColor: { value: new THREE.Color("#fff1c9") }, uAlpha: { value: 0 }, uBands: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uSize;
      varying vec3 vN;
      varying vec3 vView;
      varying float vUp;
      ${SINK}
      void main() {
        vec4 mv = viewMatrix * vec4(sink(uBase + position * uSize), 1.0);
        gl_Position = keep(projectionMatrix * mv);
        vN = normalize(mat3(viewMatrix) * position);
        vView = normalize(-mv.xyz);
        vUp = position.y;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uBands;
      varying vec3 vN;
      varying vec3 vView;
      varying float vUp;
      void main() {
        float edge = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vView)))), 2.5);
        // Brightest where it meets the ground, so its reach can be read off the grass.
        float foot = 1.0 - smoothstep(0.0, 0.09, vUp);
        float bands = uBands * step(0.5, fract(vUp * 9.0));
        float a = uAlpha * min(1.0, 0.08 + edge * 0.7 + foot * 0.85 + bands * 0.12);
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** The flash and the glow it leaves: light added over everything behind it. */
function flashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uBase: { value: new THREE.Vector3() }, uSize: { value: 1 }, uUp: { value: 0 }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uSize;
      uniform float uUp;
      varying vec2 vUv;
      ${SINK}
      void main() {
        vec4 mv = viewMatrix * vec4(sink(uBase + vec3(0.0, uUp, 0.0)), 1.0);
        // Toward the camera, so the ground doesn't cut it in half.
        mv.xyz *= 1.0 - min(0.4, uSize * 0.4 / max(1.0, -mv.z));
        mv.xy += position.xy * uSize;
        gl_Position = keep(projectionMatrix * mv);
        vUv = position.xy * 2.0;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        float v = pow(max(0.0, 1.0 - d), 2.2) * uPower;
        if (v < 0.004) discard;
        gl_FragColor = vec4(mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.95, 0.8), clamp(v, 0.0, 1.0)) * v, 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
  });
}

interface Cloud {
  puffs: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  flash: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Seconds since it went off; past CLOUD_LIFE it's free for the next one. */
  age: number;
}

/** The puffs of one cloud, evenly round but shuffled in kind, so drawing only the first part of them thins them all. */
function puffSeeds(): { puff: Float32Array; total: number } {
  const total = COUNTS.reduce((a, b) => a + b, 0);
  const puff = new Float32Array(total * 4);
  const kinds: number[] = COUNTS.flatMap((n, kind) => Array.from({ length: n }, () => kind));
  const order = kinds.map((kind, i) => ({ kind, at: (i * 0.618034) % 1 })).sort((a, b) => a.at - b.at);
  const seen = COUNTS.map(() => 0);
  order.forEach(({ kind }, i) => {
    const k = seen[kind]++;
    puff.set([kind, (k * 0.618034) % 1, (k * 0.7548777 + 0.13) % 1, (k * 0.5698403 + 0.41) % 1], i * 4);
  });
  return { puff, total };
}

/** The Stealth Eagle's little fat bombs: how much smaller their clouds are at 6 meters of burst, and how much quicker. */
const MINI = { scale: 0.21, speed: 3.1, slots: 12, share: 0.5 };

/** Little mushroom clouds, a whole line of them standing at once: the nuke's own, small and quick. */
export class MiniNukes {
  private clouds: Array<{ mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; age: number }> = [];
  private total: number;

  constructor(scene: THREE.Scene, noise: THREE.Texture) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const { puff, total } = puffSeeds();
    this.total = total;
    const seeds = new THREE.InstancedBufferAttribute(puff, 4);
    for (let i = 0; i < MINI.slots; i++) {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = quad.index;
      geo.setAttribute("position", quad.getAttribute("position"));
      geo.setAttribute("aPuff", seeds);
      const mesh = new THREE.Mesh(geo, cloudMaterial(noise));
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      this.clouds.push({ mesh, age: Infinity });
    }
  }

  /** One goes off on the ground at (x, y, z), bursting `reach` meters wide. */
  spawn(x: number, y: number, z: number, reach: number): void {
    const cloud = this.clouds.reduce((a, b) => (b.age > a.age ? b : a));
    cloud.age = 0;
    const scale = MINI.scale * (reach / 6);
    const u = cloud.mesh.material.uniforms;
    u.uBase.value.set(x, y, z);
    u.uScale.value = scale;
    u.uReach.value = reach / scale;
  }

  /** `amount` thins them (Calm effects, Low graphics). */
  update(dt: number, amount: number): void {
    for (const c of this.clouds) {
      if (c.age === Infinity) continue;
      c.age += dt * MINI.speed;
      if (c.age >= CLOUD_LIFE) c.age = Infinity;
      c.mesh.visible = c.age < CLOUD_LIFE;
      c.mesh.geometry.instanceCount = Math.round(this.total * MINI.share * Math.max(0.6, amount));
      c.mesh.material.uniforms.uAge.value = Math.min(c.age, CLOUD_LIFE);
    }
  }

  /** Gone at once, for a new match. */
  clear(): void {
    for (const c of this.clouds) {
      c.age = Infinity;
      c.mesh.visible = false;
    }
  }
}

/** Clouds up at once: a second Night Bat can earn its nuke while the first one's still hangs. */
const SLOTS = 2;

export class Nukes {
  private clouds: Cloud[] = [];
  private warning: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(
    scene: THREE.Scene,
    noise: THREE.Texture,
    private reach: number,
  ) {
    const quad = new THREE.PlaneGeometry(1, 1);
    // The half of a ball above ground, and a little below for slopes.
    const half = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const { puff, total } = puffSeeds();
    for (let i = 0; i < SLOTS; i++) {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = quad.index;
      geo.setAttribute("position", quad.getAttribute("position"));
      geo.setAttribute("aPuff", new THREE.InstancedBufferAttribute(puff, 4));
      geo.instanceCount = total;
      const cloud: Cloud = {
        puffs: new THREE.Mesh(geo, cloudMaterial(noise)),
        dome: new THREE.Mesh(half, domeMaterial()),
        flash: new THREE.Mesh(quad, flashMaterial()),
        age: Infinity,
      };
      cloud.puffs.renderOrder = 2;
      cloud.dome.renderOrder = 5;
      cloud.flash.renderOrder = 6;
      for (const m of [cloud.puffs, cloud.dome, cloud.flash]) {
        m.frustumCulled = false;
        m.visible = false;
        scene.add(m);
      }
      this.clouds.push(cloud);
    }
    this.warning = new THREE.Mesh(half, domeMaterial());
    this.warning.material.uniforms.uBands.value = 1;
    this.warning.renderOrder = 5;
    this.warning.frustumCulled = false;
    this.warning.visible = false;
    scene.add(this.warning);
  }

  /** One goes off on the ground at (x, y, z). */
  spawn(x: number, y: number, z: number): void {
    const cloud = this.clouds.reduce((a, b) => (b.age > a.age ? b : a));
    cloud.age = 0;
    for (const m of [cloud.puffs, cloud.dome, cloud.flash]) m.material.uniforms.uBase.value.set(x, y, z);
    cloud.puffs.material.uniforms.uReach.value = this.reach;
  }

  /** Shows where one on its way down will hit, all the way out to its edge, in `color`; `null` when none is. */
  warn(at: { x: number; y: number; z: number } | null, t: number, color = "#ff3b2a"): void {
    this.warning.visible = at !== null;
    if (!at) return;
    const u = this.warning.material.uniforms;
    u.uBase.value.set(at.x, at.y, at.z);
    u.uSize.value = this.reach;
    u.uColor.value.set(color);
    u.uAlpha.value = 0.42 + 0.16 * Math.sin(t * 12);
  }

  /** `amount` thins it (Calm effects, Low graphics); `calm` softens the flash. */
  update(dt: number, amount: number, calm: boolean): void {
    for (const c of this.clouds) {
      const on = c.age < CLOUD_LIFE;
      c.puffs.visible = on;
      if (!on) {
        c.dome.visible = c.flash.visible = false;
        continue;
      }
      c.age += dt;
      const total = (c.puffs.geometry.getAttribute("aPuff") as THREE.InstancedBufferAttribute).count;
      c.puffs.geometry.instanceCount = Math.round(total * Math.max(0.6, amount));
      c.puffs.material.uniforms.uAge.value = c.age;
      const k = Math.min(1, c.age / DOME_TIME);
      const fade = Math.max(0, 1 - Math.max(0, c.age - DOME_TIME * 0.7) / 0.7);
      c.dome.visible = fade > 0;
      c.dome.material.uniforms.uSize.value = Math.max(0.01, this.reach * (1 - (1 - k) ** 3));
      c.dome.material.uniforms.uAlpha.value = 0.95 * fade * fade;
      // A burst of light, then a glow that rides up under the cap and dies.
      const burst = Math.max(0, 1 - c.age / 0.7);
      const glow = Math.max(0, 1 - c.age / 4.5);
      const f = c.flash.material.uniforms;
      c.flash.visible = glow > 0;
      f.uSize.value = 46 + 60 * (1 - burst * burst);
      f.uUp.value = 4 + 22 * (1 - Math.exp(-0.62 * c.age));
      f.uPower.value = (calm ? 0.45 : 1) * (1.5 * burst * burst + 0.5 * glow * glow);
    }
  }

  /** Gone at once, for a new match. */
  clear(): void {
    for (const c of this.clouds) c.age = Infinity;
    this.warning.visible = false;
  }
}

/** The nuke itself, falling nose down: a fat dark casing with a hazard band, a boxed tail, and a red light on top. */
export function buildNuke(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  add(nukeGeos.body, nukeMats.dark);
  add(nukeGeos.nose, nukeMats.red, 0, -1.02);
  add(nukeGeos.band, nukeMats.yellow, 0, 0.12);
  add(nukeGeos.tail, nukeMats.dark, 0, 1.0);
  for (const turn of [0, Math.PI / 2]) add(nukeGeos.fin, nukeMats.yellow, 0, 1.45).rotation.y = turn;
  const lamp = add(nukeGeos.lamp, nukeMats.lamp, 0, 1.95);
  lamp.name = "lamp";
  return g;
}
const nukeGeos = {
  body: new THREE.SphereGeometry(0.78, 18, 14).scale(1, 1.45, 1),
  nose: new THREE.SphereGeometry(0.34, 12, 8).scale(1, 0.9, 1),
  band: new THREE.CylinderGeometry(0.8, 0.8, 0.24, 18, 1, true),
  tail: new THREE.CylinderGeometry(0.5, 0.28, 0.9, 12),
  fin: new THREE.BoxGeometry(1.5, 0.75, 0.07),
  lamp: new THREE.SphereGeometry(0.17, 8, 6),
};
/** Its paint; the lamp glows on its own. */
export const nukeMats = {
  dark: new THREE.MeshToonMaterial({ color: "#363a44", gradientMap: RAMP }),
  red: new THREE.MeshToonMaterial({ color: "#d42a3a", gradientMap: RAMP }),
  yellow: new THREE.MeshToonMaterial({ color: "#ffc93a", gradientMap: RAMP, side: THREE.DoubleSide }),
  lamp: new THREE.MeshBasicMaterial({ color: "#ff3b2a" }),
};
