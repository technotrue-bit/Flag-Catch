/**
 * The far cumulus: a bank of cloud all the way round the horizon behind the
 * mountains, with tall heaps rising out of it, lower ones in front, and a few
 * small fair weather ones higher up. They are sculpted once, the first time a
 * world is drawn, into a strip of sky that runs all the way round:
 *
 * 1. a relief of round puffs heaped into towers, each covered in smaller and
 *    smaller bumps, on flat bases;
 * 2. the sun's light on that relief: lit sides and shaded ones, the shadow one
 *    tower throws on the next, and dark creases where puffs meet;
 * 3. the softening that turns it from rock to vapor: light spread over its
 *    neighbors, and an outline that frays into wisps.
 *
 * After that the sky dome (sky.ts) only reads the finished picture, once a
 * pixel. It keeps how lit each part is, not its color, so the same strip takes
 * the light of any hour or weather.
 *
 * The clouds that drift over the island are sculpted the same way, a few side
 * by side on a small strip of their own. They are seen from every side, so
 * theirs keeps which way each part faces, and they are lit as they are drawn.
 */
import * as THREE from "three";
import { SUN_DIR } from "./atmos";

/**
 * The strip's lowest and highest reach. Heights are in Mercator's measure (as
 * on a sea chart), so a round puff stays round wherever it stands: this is
 * from about 3 degrees under the horizon to 38 above it.
 */
export const STRIP_LOW = -0.06;
export const STRIP_TALL = Math.PI / 4;

const TAU = Math.PI * 2;

/** One round puff on the strip, in radians: where it is, its size, how far it stands out, and the cloud it belongs to. */
export interface Puff {
  x: number;
  y: number;
  r: number;
  /** How far toward you it stands. */
  z: number;
  /** The flat base and the top of its cloud. */
  base: number;
  top: number;
  /** 1 for the farthest row, which the air pales, 0 for the nearest. */
  far: number;
}

/** How many different clouds drift over the island, side by side round their own strip. */
export const CARD_KINDS = 4;

/** Heaps puffs into clouds. `heap` adds one: towers side by side, tallest near the middle, over a skirt of low puffs. */
function heaper(rng: () => number) {
  const puffs: Puff[] = [];
  const span = (a: number, b: number) => a + (b - a) * rng();
  const add = (p: Puff) => {
    puffs.push(p);
    // One that crosses the strip's ends shows at both, so there is no seam.
    const reach = p.r * 1.3;
    if (p.x - reach < 0) puffs.push({ ...p, x: p.x + TAU });
    if (p.x + reach > TAU) puffs.push({ ...p, x: p.x - TAU });
  };
  /** Puffs stacked from the base up, smaller toward the top, each with lumps round its upper side. */
  const tower = (x: number, base: number, tall: number, wide: number, z: number, top: number, far: number) => {
    const n = Math.max(1, Math.round(tall / (wide * 0.42)));
    for (let j = 0; j < n; j++) {
      const t = n > 1 ? j / (n - 1) : 0;
      const r = Math.min(wide * (0.56 - 0.2 * t) * span(0.88, 1.12), tall * 0.8);
      const px = (((x + span(-0.3, 0.3) * wide * (1 - 0.4 * t)) % TAU) + TAU) % TAU;
      const py = base + r * 0.25 + t * Math.max(0, tall - r * 1.25);
      const pz = z - t * wide * 0.3;
      add({ x: px, y: py, r, z: pz, base, top, far });
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * span(-0.1, 1.1);
        const d = r * span(0.5, 0.95);
        add({ x: px + Math.cos(a) * d, y: py + Math.sin(a) * d, r: r * span(0.28, 0.5), z: pz + r * span(0.1, 0.55), base, top, far });
      }
    }
  };
  const heap = (x: number, base: number, tall: number, wide: number, towers: number, z: number, far: number, spread = 1) => {
    const peak = span(-0.35, 0.35);
    const top = base + tall;
    for (let i = 0; i < towers; i++) {
      const u = towers > 1 ? (i / (towers - 1)) * 2 - 1 : 0;
      const h = tall * (1 - 0.72 * Math.min(1, Math.abs(u - peak)) ** 1.4) * span(0.82, 1);
      tower(x + (u * wide * spread) / 2 + span(-0.1, 0.1) * (wide / towers), base, h, (wide / towers) * span(1.15, 1.45), z + span(0, 0.03), top, far);
    }
    const skirt = Math.round((wide * spread) / 0.05);
    for (let i = 0; i < skirt; i++) {
      const u = ((i + 0.5) / skirt) * 2 - 1;
      const r = tall * span(0.12, 0.22) * (1 - 0.4 * Math.abs(u));
      add({ x: (((x + u * wide * spread * 0.6) % TAU) + TAU) % TAU, y: base + r * 0.3, r, z: z + 0.05 + span(0, 0.03), base, top, far });
    }
  };
  return { puffs, span, heap };
}

/**
 * The clouds that drift over the island: fair weather heaps, each alone in its own quarter of the strip. One big round head,
 * a lower one to each side and billows over them, flat underneath. (Heaped in towers like the far ones, a cloud this small
 * came out as chimneys on a shelf.)
 */
export function cardPuffs(rng: () => number): Puff[] {
  const puffs: Puff[] = [];
  const span = (a: number, b: number) => a + (b - a) * rng();
  const base = 0.05;
  for (let i = 0; i < CARD_KINDS; i++) {
    const at = ((i + 0.5) / CARD_KINDS) * TAU;
    const half = span(0.54, 0.6);
    const tall = span(0.35, 0.41);
    const side = i % 2 ? 1 : -1;
    const add = (x: number, y: number, r: number, z: number) => puffs.push({ x: at + x * half, y: base + y * tall, r: r * tall, z, base, top: base + tall, far: 0 });
    const head = (x: number, y: number, r: number, z: number) => {
      add(x, y, r, z);
      for (let k = 0; k < 9; k++) {
        const a = Math.PI * (((k + span(0, 1)) / 9) * 1.1 - 0.05);
        const d = r * span(0.62, 0.86);
        add(x + (Math.cos(a) * d * tall) / half, y + Math.sin(a) * d, r * span(0.32, 0.54), z + r * tall * span(0.1, 0.6));
      }
    };
    const mid = side * span(0.02, 0.2);
    const big = span(0.44, 0.5);
    head(mid, 0.9 - big, big, 0.1);
    const left = span(0.3, 0.38);
    head(mid - span(0.44, 0.54), left * span(0.7, 1), left, 0.12);
    const right = span(0.26, 0.34);
    head(mid + span(0.46, 0.56), right * span(0.5, 0.85), right, 0.13);
    // Low puffs along the foot, smaller toward the ends, and a few billows over the front.
    for (let k = 0; k < 11; k++) {
      const u = ((k + 0.5) / 11) * 2 - 1;
      const r = span(0.17, 0.24) * (1 - 0.35 * u * u);
      add(u * 0.86, r * 0.3, r, 0.15 + span(0, 0.03));
    }
    for (let k = 0; k < 7; k++) add(mid + span(-0.5, 0.5), span(0.14, 0.42), span(0.13, 0.21), 0.2 + span(0, 0.04));
  }
  return puffs;
}

/**
 * The far clouds. `amount` is how much cloud there is (1 on a fair day). In a
 * storm the heaps stand taller and the sky above them fills in.
 */
export function cloudPuffs(rng: () => number, amount = 1, storm = false): Puff[] {
  const { puffs, span, heap } = heaper(rng);
  const k = (0.55 + 0.45 * Math.min(1, amount)) * (storm ? 1.45 : 1);
  // A match opens looking along the island (toward -z or +z, a quarter turn either way from +x), so the tallest
  // heaps stand to each side of those two lines.
  const heroes = [-68, -122, 112, 58].map((deg) => ((deg + 360) % 360) * (Math.PI / 180));
  for (const x of heroes) heap(x + span(-0.05, 0.05), -0.03, span(0.34, 0.41) * k, span(0.95, 1.15), 4, 0.08, 0.8);
  // One bank runs all the way round behind them, rolling higher and lower, so they rise out of something. It swells
  // toward the ends of the island, so land and trees stand dark against one bright mass there.
  for (let i = 0; i < 22; i++) {
    const x = ((i + span(0.2, 0.8)) / 22) * TAU;
    heap(x, -0.03, (0.18 + 0.04 * Math.sin(i * 1.7) + span(-0.02, 0.02) + 0.1 * Math.sin(x) ** 6) * k, span(0.56, 0.72), 3, 0, 1);
  }
  // Middling ones stand in front.
  for (let i = 0; i < 6; i++) heap((i / 6) * TAU + span(0.1, 0.5), -0.03, span(0.12, 0.18) * k, span(0.5, 0.75), 5, 0.24, 0.5);
  // The nearest row, low along the horizon.
  for (let i = 0; i < 9; i++) heap((i / 9) * TAU + span(0, 0.45), -0.03, span(0.05, 0.08) * k, span(0.35, 0.6), 5, 0.42, 0.15);
  // Small ones higher up, flat underneath.
  const small = storm ? 22 : Math.round(6 * Math.min(1, amount));
  for (let i = 0; i < small; i++) {
    const wide = span(0.2, 0.34) * (storm ? 1.5 : 1);
    heap(((i + span(0.1, 0.9)) / small) * TAU, storm ? span(0.3, 0.56) : span(0.36, 0.52), wide * span(0.24, 0.32), wide, 5, 0.62, 0.3, 0.72);
  }
  // Two more tall ones, one to each side of the sun, so its glow has something to break against. (Last, so the rest of the
  // sky is the one it always was.)
  const sun = Math.atan2(SUN_DIR.z, SUN_DIR.x);
  for (const [off, tall, wide] of [[-0.52, 0.33, 0.8], [0.6, 0.38, 0.95]]) heap((((sun + off) % TAU) + TAU) % TAU, -0.03, tall * k, wide, 4, 0.1, 0.7);
  return puffs;
}

/** Heights are kept in two bytes, for smooth slopes without a float texture. */
const PACK = /* glsl */ `
  vec2 packHeight(float h) {
    float v = clamp(h, 0.0, 0.9999) * 255.0;
    return vec2(floor(v) / 255.0, fract(v));
  }
  float unpackHeight(vec2 p) {
    return (p.x * 255.0 + p.y) / 255.0;
  }`;

/** Covers the whole target, for the passes that work on a finished picture. */
const FULL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }`;

/** The first pass: each puff a ball with bumps on bumps, the nearest one kept. */
function reliefMaterial(width: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uRound: { value: width / TAU } },
    vertexShader: /* glsl */ `
      attribute vec4 aPuff;
      attribute vec4 aCloud;
      varying vec2 vQ;
      varying vec4 vPuff;
      varying vec4 vCloud;
      varying float vBig;
      uniform float uRound;
      void main() {
        vQ = position.xy * 1.3;
        vBig = aPuff.z * uRound;
        vPuff = aPuff;
        vCloud = aCloud;
        vec2 p = aPuff.xy + vQ * aPuff.z;
        gl_Position = vec4( p.x / ${Math.PI.toFixed(8)} - 1.0, ( p.y - (${STRIP_LOW.toFixed(4)}) ) / ${(STRIP_TALL / 2).toFixed(8)} - 1.0, 0.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ;
      varying vec4 vPuff;
      varying vec4 vCloud;
      varying float vBig;
      ${PACK}
      vec2 hash2(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xx + q.yz) * q.zy);
      }
      // Round bumps packed side by side, creased where they meet, like a cauliflower.
      float bumps(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float near = 4.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 c = vec2(float(x), float(y));
          vec2 d = c + 0.15 + 0.7 * hash2(i + c) - f;
          near = min(near, dot(d, d));
        }
        return 1.0 - min(near, 1.0);
      }
      // Bumps on bumps, the finer ones only where the puff is big enough to show them (vBig: its radius in texels).
      float lumps(vec2 on) {
        return 0.66 * bumps(on * 1.45) + 0.24 * bumps(on * 3.3 + 7.7) * smoothstep(5.0, 14.0, vBig) + 0.1 * bumps(on * 7.0 + 3.1) * smoothstep(14.0, 34.0, vBig);
      }
      void main() {
        // Bumps crowd together toward the ball's edge, as on a real one.
        float l = min(length(vQ), 1.0);
        vec2 on = vQ * (l > 0.001 ? asin(l) / l : 1.0) + vCloud.w;
        float b = lumps(on);
        // The outline is the bumps along the ball's edge alone, so none of them break off as specks.
        float edge = 0.89 + 0.19 * lumps(vQ / max(length(vQ), 0.001) * 1.5708 + vCloud.w);
        float d2 = dot(vQ, vQ);
        if (d2 > edge * edge) discard;
        float r = mix(0.87 + 0.22 * b, edge, smoothstep(0.5, 1.0, length(vQ) / edge));
        // The flat base, a little uneven.
        float y = vPuff.y + vQ.y * vPuff.z;
        if (y < vCloud.x + 0.35 * vPuff.z * (0.5 - b)) discard;
        float h = vPuff.w + vPuff.z * (sqrt(max(r * r - d2, 0.0)) * 0.85 + 0.16 * b);
        gl_FragDepth = 1.0 - clamp(h, 0.0, 0.9999);
        float up = clamp((y - vCloud.x) / max(vCloud.y - vCloud.x, 0.001), 0.0, 1.0);
        // Alpha 0 is open sky; the rest holds how far off the cloud is.
        gl_FragColor = vec4(packHeight(h), up, 1.0 - 0.6 * vCloud.z);
      }`,
  });
}

/**
 * The second pass: the sun on the relief. Red how sunlit, green how open to the sky, blue how thin the edge is, alpha
 * cloud or not. With `form`, red and green are which way it faces (right and up, a half for straight at you) and blue
 * how open it is.
 */
function lightMaterial(relief: THREE.Texture, w: number, h: number, storm: boolean, form: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: form ? { FORM: "" } : {},
    depthTest: false,
    depthWrite: false,
    uniforms: { tRelief: { value: relief }, uTexel: { value: new THREE.Vector2(1 / w, 1 / h) }, uSun: { value: SUN_DIR.clone() }, uHeavy: { value: storm ? 1 : 0 } },
    vertexShader: FULL_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D tRelief;
      uniform vec2 uTexel;
      uniform vec3 uSun;
      // 0 for fair weather vapor, which light gets all through; 1 for storm clouds, dark underneath.
      uniform float uHeavy;
      varying vec2 vUv;
      ${PACK}
      // Radians to strip.
      const vec2 TO_UV = vec2(${(1 / TAU).toFixed(8)}, ${(1 / STRIP_TALL).toFixed(8)});
      float heightAt(vec2 uv) {
        vec4 t = texture2D(tRelief, uv);
        return t.a > 0.0 ? unpackHeight(t.rg) : -1.0;
      }
      // The relief's slope over a step of n texels; past the cloud's edge it falls away.
      vec2 slope(vec2 uv, float h, float n) {
        vec2 o = uTexel * n;
        float drop = h - min(0.03 * n, 0.2);
        float l = max(heightAt(uv - vec2(o.x, 0.0)), drop), r = max(heightAt(uv + vec2(o.x, 0.0)), drop);
        float d = max(heightAt(uv - vec2(0.0, o.y)), drop), u = max(heightAt(uv + vec2(0.0, o.y)), drop);
        // A nearer cloud beside this one is not part of its slope.
        float lim = h + min(0.03 * n, 0.12);
        l = l > lim ? h : l; r = r > lim ? h : r; d = d > lim ? h : d; u = u > lim ? h : u;
        return vec2(r - l, u - d) / (2.0 * n * uTexel.x * ${TAU.toFixed(8)});
      }
      void main() {
        // Soft edges: how much of the texels round this one are cloud, lit as the nearest that is.
        float cover = 0.0;
        float best = 0.0;
        vec2 at = vUv;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 c = vec2(float(x), float(y));
          vec2 uv = vUv + c * uTexel;
          float w = (2.0 - abs(c.x)) * (2.0 - abs(c.y)) / 16.0;
          if (texture2D(tRelief, uv).a > 0.0) {
            cover += w;
            if (w > best) { best = w; at = uv; }
          }
        }
        if (cover <= 0.0) { gl_FragColor = vec4(0.0); return; }
        vec4 t = texture2D(tRelief, at);
        float h = unpackHeight(t.rg);
        float up = t.b;
        float far = (1.0 - t.a) / 0.6;
        // Mostly the big form, then the billows, with only a hint of the small bumps: a cloud is vapor, not rock.
        vec2 g = slope(at, h, 1.5) * 0.04 + slope(at, h, 5.0) * 0.16 + slope(at, h, 15.0) * 0.4 + slope(at, h, 32.0) * 0.52;
        vec3 n = normalize(vec3(-g, 1.0));
        #ifndef FORM
        // The sun as seen from here: how far to the right, up, and behind you it is. Leaned to the side and up a
        // little, so clouds straight across from the sun keep their form.
        float a = at.x * ${TAU.toFixed(8)};
        vec3 sun = normalize(vec3(-uSun.x * sin(a) + uSun.z * cos(a), uSun.y * 1.4, -(uSun.x * cos(a) + uSun.z * sin(a)) * 0.4));
        float lit = smoothstep(-0.05, 0.92, dot(n, sun));
        // The shadow of whatever stands between here and the sun.
        float shadow = 0.0;
        float s = 0.012;
        for (int i = 0; i < 14; i++) {
          float over = heightAt(at + sun.xy * s * TO_UV) - (h + sun.z * s) - 0.002;
          // Something far nearer is another cloud a long way in front, not one that shades this.
          if (over > 0.0 && over < 0.14) shadow = max(shadow, clamp(over / (s * 0.9), 0.0, 1.0) * (1.0 - float(i) / 16.0));
          s *= 1.22;
        }
        lit *= 1.0 - mix(0.45, 0.8, uHeavy) * shadow;
        #endif
        // Creases and undersides see less of the sky.
        float shut = 0.0;
        for (int i = 0; i < 12; i++) {
          float k = float(i);
          vec2 d = vec2(cos(k * 2.4), sin(k * 2.4)) * (0.009 + 0.004 * k);
          float over = heightAt(at + d * TO_UV) - h;
          if (over < 0.14) shut += clamp(over / length(d), 0.0, 1.0);
        }
        float open = 1.0 - min(0.8, shut / mix(10.0, 7.0, uHeavy));
        open *= mix(0.35, 1.0, smoothstep(-0.75, 0.35, n.y)) * mix(mix(0.8, 0.45, uHeavy), 1.0, smoothstep(0.0, 0.5, up));
        #ifdef FORM
        gl_FragColor = vec4(vec3(n.xy * 0.5 + 0.5, open) * cover, cover);
        #else
        lit *= mix(mix(0.62, 0.3, uHeavy), 1.0, smoothstep(0.05, 0.7, up));
        // The air pales the farthest row a little.
        lit = mix(lit, 0.62, 0.12 * far);
        open = mix(open, 0.75, 0.15 * far);
        float thin = pow(1.0 - n.z, 2.0);
        gl_FragColor = vec4(vec3(lit, open, thin) * cover, cover);
        #endif
      }`,
  });
}

/**
 * The last pass: a cloud has no hard lines, so its light is softened over its neighbors, and its outline is pushed
 * about by fine noise and let thin out until it ends in wisps.
 */
function softenMaterial(light: THREE.Texture, w: number, h: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    // Blurred over the same stretch of sky whatever the strip's size.
    uniforms: { tLight: { value: light }, uTexel: { value: new THREE.Vector2(1 / w, 1 / h) }, uWide: { value: w / 2700 } },
    vertexShader: FULL_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D tLight;
      uniform vec2 uTexel;
      uniform float uWide;
      varying vec2 vUv;
      // Smooth noise that repeats after this many cells, so it joins up where the strip does.
      float hash(vec2 p, float cells) {
        vec3 q = fract(vec3(mod(p.x, cells), p.y, mod(p.x, cells)) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 uv, float cells) {
        vec2 p = uv * vec2(cells, cells / 8.0);
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i, cells), hash(i + vec2(1.0, 0.0), cells), f.x), mix(hash(i + vec2(0.0, 1.0), cells), hash(i + vec2(1.0, 1.0), cells), f.x), f.y);
      }
      void main() {
        // The outline wanders a little...
        vec2 push = vec2(noise(vUv, 420.0), noise(vUv + 0.37, 420.0)) - 0.5;
        push += 0.3 * (vec2(noise(vUv + 0.71, 1100.0), noise(vUv + 0.13, 1100.0)) - 0.5);
        vec2 at = vUv + push * vec2(0.0026, 0.0208);
        vec4 sum = vec4(0.0);
        float all = 0.0;
        for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
          vec2 c = vec2(float(x), float(y));
          float w = exp(-dot(c, c) * 0.11);
          sum += texture2D(tLight, at + c * uTexel * uWide) * w;
          all += w;
        }
        // ...and thins out unevenly.
        float fray = noise(vUv + 0.53, 700.0) * 0.6 + noise(vUv + 0.29, 1700.0) * 0.4 - 0.5;
        float a = smoothstep(0.14, 0.82, sum.a / all + fray * 0.3 * (1.0 - sum.a / all));
        gl_FragColor = vec4(sum.rgb / max(sum.a, 0.001) * a, a);
      }`,
  });
}

/** The strip, once sculpted. */
export interface CloudStrip {
  texture: THREE.Texture;
  /** Sculpts it, once. Leaves the renderer as it found it, so this can run in the middle of a frame. */
  bake(renderer: THREE.WebGLRenderer): void;
  dispose(): void;
}

/** A strip for these puffs, `width` texels round (an eighth of that tall). `form` keeps the clouds' shape, to be lit as they are drawn. */
export function cloudStrip(puffs: Puff[], width: number, storm = false, form = false): CloudStrip {
  const h = width / 8;
  // Drifting clouds are seen from near and far, so theirs has smaller copies for the far ones.
  const min = form ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  const target = new THREE.WebGLRenderTarget(width, h, { depthBuffer: false, wrapS: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: min, generateMipmaps: form });
  return {
    texture: target.texture,
    bake(renderer) {
      const near = { wrapS: THREE.RepeatWrapping, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter } as const;
      const relief = new THREE.WebGLRenderTarget(width, h, near);
      const light = new THREE.WebGLRenderTarget(width, h, { ...near, depthBuffer: false });
      const quad = new THREE.PlaneGeometry(2, 2);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = quad.index;
      geo.setAttribute("position", quad.attributes.position);
      geo.setAttribute("aPuff", new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => [p.x, p.y, p.r, p.z])), 4));
      // The last number moves each puff's bumps, so no two look alike (the same at both ends of the strip).
      geo.setAttribute("aCloud", new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => [p.base, p.top, p.far, ((p.r * 7919 + p.y * 104.7) % 1) * 97])), 4));
      geo.instanceCount = puffs.length;
      const passes = [
        { mesh: new THREE.Mesh(geo, reliefMaterial(width)), into: relief },
        { mesh: new THREE.Mesh(quad, lightMaterial(relief.texture, width, h, storm, form)), into: light },
        { mesh: new THREE.Mesh(quad, softenMaterial(light.texture, width, h)), into: target },
      ];
      const camera = new THREE.Camera();
      const was = {
        target: renderer.getRenderTarget(),
        face: renderer.getActiveCubeFace(),
        level: renderer.getActiveMipmapLevel(),
        autoClear: renderer.autoClear,
        alpha: renderer.getClearAlpha(),
        color: renderer.getClearColor(new THREE.Color()),
        shadows: renderer.shadowMap.autoUpdate,
      };
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.setClearColor(0x000000, 0);
      for (const { mesh, into } of passes) {
        mesh.frustumCulled = false;
        renderer.setRenderTarget(into);
        renderer.render(mesh, camera);
        mesh.material.dispose();
      }
      renderer.setClearColor(was.color, was.alpha);
      renderer.autoClear = was.autoClear;
      renderer.shadowMap.autoUpdate = was.shadows;
      renderer.setRenderTarget(was.target, was.face, was.level);
      relief.dispose();
      light.dispose();
      quad.dispose();
      geo.dispose();
    },
    dispose() {
      target.dispose();
    },
  };
}
