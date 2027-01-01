/**
 * How the game is drawn at each Graphics setting.
 *
 *   Low     drawn at 1x, fewer sparks and scenery, for older phones.
 *   Normal  the classic look, as sharp as the screen allows up to 2x.
 *   High    soft sun shadows, a glow on bright things (the sun, lava, your
 *           arrow), a gentle color grade and vignette, a sky dome with a sun,
 *           reflective water, swaying grass and patchy ground.
 *
 * The scenery side of High (water, grass, sky, tree detail) is in world.ts,
 * which reads `sceneryFor`; this file owns the renderer and the passes.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { GRADE } from "./atmos";
import { isPhone } from "./device";
import type { Graphics } from "./settings";

/** What the scenery builds at a Graphics level. */
export interface Scenery {
  level: Graphics;
  /** Trees, flowers and props compared with Normal. */
  density: number;
  /** Soft patches of lighter and darker ground. */
  mottle: boolean;
  /** Reflective, rippling water and glowing, flowing lava. */
  richWater: boolean;
  /** A sky dome with a sun in place of the flat backdrop. */
  skyDome: boolean;
  /** Swaying grass tufts on green worlds. */
  grass: boolean;
  /** The shoreline sea (depth, foam, swell), wet sand, cloud shadows and sunbeams. */
  atmosphere: boolean;
  /** Sun shadows: things cast and receive them. */
  shadows: boolean;
  /** Anisotropic filtering on the ground and water (see texfilter.ts), before the GPU's own limit. */
  groundAniso: number;
}

export function sceneryFor(level: Graphics): Scenery {
  const high = level === "high";
  return {
    level,
    density: level === "low" ? 0.55 : high ? 1.15 : 1,
    mottle: high,
    richWater: high,
    // The dome is one sphere: cheap enough for Normal too.
    skyDome: level !== "low",
    grass: high,
    atmosphere: level !== "low",
    shadows: high,
    // Sharp ground into the distance; Low keeps it lighter for older phones.
    groundAniso: level === "low" ? 4 : 8,
  };
}

/** The sharpest pixel ratio each level draws at, before the frame rate safety net. */
export function maxPixelRatio(level: Graphics, device: number, phone = false): number {
  const d = device || 1;
  // High spends its time on shadows and glow, not on more pixels than Normal:
  // every full screen pass costs as much again at each step of sharpness.
  // A phone is capped at 1.5: a 3x screen drawn at 2x is 78% more pixels than
  // at 1.5, which is most of the heat, and at that density the eye can't tell.
  return level === "low" ? 1 : Math.min(phone ? PHONE_MAX_RATIO : 2, d);
}

/** The sharpest a phone draws, before the frame rate safety net. */
export const PHONE_MAX_RATIO = 1.5;

/**
 * Whether the canvas itself asks for multisampling. High draws into its own
 * multisampled target and finishes with one flat pass, so on a dense phone the
 * canvas's own multisampling is paid for every frame and never used.
 */
export function wantsCanvasAA(level: Graphics, phone: boolean, device: number): boolean {
  return !(level === "high" && phone && device >= 2);
}

/**
 * The brightest linear light a pixel may carry into the glow and the grade.
 * Far above anything the world lights (the sun's glint on rich water peaks in
 * the tens), so it never dims a real highlight.
 */
export const LIGHT_CAP = 64;

/**
 * GLSL: a pixel made safe for High's passes. High draws the world into a half
 * float target, which holds nothing past 65504: past that a pixel is Infinity,
 * and blurring it into the glow, or a 0/0 anywhere in a shader, gives NaN. The
 * glow is a blur down to 1/32 size, so one such pixel spreads across the whole
 * view, and an iPhone shows a NaN pixel as see-through: the 3D view goes the
 * page's pale color (white, or lavender in DS mode) under the HUD and flickers
 * as the bad pixel comes and goes. Here NaN becomes 0 and Infinity the cap.
 * Comparisons rather than isnan(), which some compilers optimize away; the
 * min/max after them catch Infinity, and NaN too on GPUs that pick the number.
 */
export const SAFE_LIGHT_GLSL = /* glsl */ `
  vec4 safeLight(vec4 c) {
    // NaN fails every comparison.
    vec4 ok = vec4(greaterThanEqual(c, vec4(-1e30)));
    c = mix(vec4(0.0), c, ok);
    return clamp(c, vec4(0.0), vec4(${LIGHT_CAP.toFixed(1)}));
  }`;

/**
 * The last pass: from the scene's linear light to screen colors, then a soft
 * color grade and vignette. One pass in place of two, which matters at 2x.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    uBloom: { value: 0 },
    uVignette: { value: 0.2 },
    uSaturation: { value: 1.06 },
    uContrast: { value: 1.05 },
    uWarm: { value: 0.012 },
    uCool: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform float uBloom;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarm;
    uniform float uCool;
    varying vec2 vUv;
    ${SAFE_LIGHT_GLSL}
    void main() {
      vec4 c = safeLight(texture2D(tDiffuse, vUv));
      // The glow, added here rather than in a pass of its own over the whole screen.
      if (uBloom > 0.5) c.rgb += safeLight(texture2D(tBloom, vUv)).rgb;
      vec3 lin = max(c.rgb, 0.0);
      c.rgb = mix(lin * 12.92, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lin));
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 col = mix(vec3(l), c.rgb, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      // The hour's split tone (see atmos.ts GRADE): its sunlight in the light parts, the sky's blue in the shade.
      // The brightest whites (cloud tops) stay white.
      col += uWarm * smoothstep(0.35, 0.95, l) * (1.0 - 0.8 * smoothstep(0.82, 0.97, l)) * vec3(1.0, 0.45, -0.6);
      col += uCool * (1.0 - smoothstep(0.05, 0.45, l)) * vec3(-0.5, -0.1, 0.9);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.2, length(d * vec2(1.15, 1.0)));
      col *= mix(1.0 - uVignette, 1.0, v);
      // Always solid: the glow's own alpha (its brightness, NaN if anything upstream went wrong) never reaches the
      // canvas, where a see-through pixel shows the page behind the game.
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export interface Look {
  readonly level: Graphics;
  /** Switch levels: shadows, passes and sharpness. Returns the new top pixel ratio. */
  set(level: Graphics): number;
  setSize(w: number, h: number): void;
  setPixelRatio(r: number): void;
  /** Snowy worlds are bright all over: only the brightest things glow there. */
  setBright(bright: boolean): void;
  /**
   * The phone can't keep 60 even at High's lowest sharpness: give up the next
   * costliest extra (the glow, then drawing shadows every frame). False when
   * there is nothing left to give up.
   */
  trim(): boolean;
  render(scene: THREE.Scene, camera: THREE.Camera, now?: number): void;
  /** Starts building the shaders `o` needs to be drawn in `scene`, without waiting for them (see compiled). */
  compile(o: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera): void;
  /** Once every shader asked for with compile is built, or after a few seconds in any case: one still missing is waited for when it's drawn. */
  compiled(): Promise<void>;
}

/**
 * The fewest ms between redraws of the sun's shadow map on a phone at High
 * (or anywhere once the frame rate net has given up the glow): about 30 a
 * second. At 60 frames a second the map is drawn every other frame, the
 * whole island's shadow casters again, for a lag of one frame (16 ms) in a
 * moving shadow; still scenery's shadows don't move at all. At 30 it's every
 * frame, as before. A little early, so a 30 Hz frame that comes in a hair
 * quick never skips one.
 */
export const SHADOW_GAP_MS = 1000 / 30 - 4;

/** Whether the shadow map is due, `since` ms after it was last drawn. `gap` 0 draws it every frame. */
export function shadowDue(since: number, gap: number): boolean {
  return !(gap > 0) || since >= gap;
}

/**
 * UnrealBloomPass ends by adding its glow over the whole full size scene, a
 * full screen pass of its own (on a phone's tiled GPU, a reload and resolve of
 * the scene). The grade pass reads the scene anyway, so the glow is added
 * there instead: the same sum, one full screen pass fewer.
 */
function foldBloom(bloom: UnrealBloomPass, grade: ShaderPass): void {
  const pass = bloom as unknown as { blendMaterial: THREE.ShaderMaterial; renderTargetsHorizontal: THREE.WebGLRenderTarget[] };
  const u = grade.uniforms as typeof GradeShader.uniforms;
  u.tBloom.value = pass.renderTargetsHorizontal[0].texture;
  const run = bloom.render.bind(bloom);
  const quad = (bloom as unknown as { _fsQuad: { material: THREE.Material; render: (r: THREE.WebGLRenderer) => void } })._fsQuad;
  const realRender = quad.render.bind(quad);
  // What goes into the glow is made safe first, so one bad or blinding pixel can't flood the whole view.
  guardHighPass(bloom);
  bloom.render = (renderer, writeBuffer, readBuffer, delta, mask) => {
    // Everything up to the last step (the blend over the scene), which is skipped.
    quad.render = (r) => {
      if (quad.material !== pass.blendMaterial) realRender(r);
    };
    try {
      run(renderer, writeBuffer, readBuffer, delta, mask);
    } finally {
      quad.render = realRender;
    }
  };
  // The grade adds the glow only while the bloom pass runs (the frame rate net can turn it off).
  const gradeRender = grade.render.bind(grade);
  grade.render = (renderer, writeBuffer, readBuffer, delta, mask) => {
    u.uBloom.value = bloom.enabled ? 1 : 0;
    u.uWarm.value = GRADE.warm;
    u.uCool.value = GRADE.cool;
    gradeRender(renderer, writeBuffer, readBuffer, delta, mask);
  };
}

/** Make the glow's first step (picking out the bright parts) read the scene through safeLight. */
export function guardHighPass(bloom: UnrealBloomPass): void {
  const m = bloom.materialHighPassFilter;
  if (m.fragmentShader.includes("safeLight")) return;
  m.fragmentShader = guardShader(m.fragmentShader);
  m.needsUpdate = true;
}

/** The high pass shader with its scene read made safe (see SAFE_LIGHT_GLSL). Throws if three.js changed the shader. */
export function guardShader(src: string): string {
  const read = "texture2D( tDiffuse, vUv )";
  if (!src.includes(read)) throw new Error("bloom high pass: scene read not found");
  return src.replace("void main()", `${SAFE_LIGHT_GLSL}\n\t\tvoid main()`).replace(read, `safeLight( ${read} )`);
}

export function createLook(renderer: THREE.WebGLRenderer, phone = isPhone()): Look {
  let level: Graphics = "normal";
  let composer: EffectComposer | null = null;
  let renderPass: RenderPass | null = null;
  let bloom: UnrealBloomPass | null = null;
  let grade: ShaderPass | null = null;
  const size = new THREE.Vector2(1, 1);
  let bright = false;
  const threshold = () => (bright ? 2.2 : 1.02);
  /** How many of High's extras have been given up to hold 60 (see trim). */
  let trims = 0;
  /** When the shadow map was last drawn (performance.now ms). */
  let shadowAt = -Infinity;
  // Plain PCF with a blur radius: soft enough, at a fraction of PCFSoft's taps.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const build = () => {
    renderer.getSize(size);
    // Lightly multisampled, so edges stay smooth with the passes on.
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2 });
    composer = new EffectComposer(renderer, target);
    renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    composer.addPass(renderPass);
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.35, threshold());
    // The glow is soft anyway, so it's worked out at half the size it would
    // be: a quarter of the pixels in each of its blur passes.
    const bloomSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => bloomSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
    composer.addPass(bloom);
    grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    foldBloom(bloom, grade);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
  };

  /** The materials whose shaders have been asked for and weren't ready when last looked at. */
  const building = new Set<THREE.Material>();
  const built = (m: THREE.Material): boolean => {
    const { currentProgram } = renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } };
    // (None: the material has been thrown away since.)
    return !currentProgram || currentProgram.isReady();
  };

  return {
    compile(o, scene, camera) {
      // A shader also depends on what it draws to: on High that's the passes' own picture, not the screen.
      const was = renderer.getRenderTarget();
      if (composer) renderer.setRenderTarget(composer.readBuffer);
      try {
        for (const m of renderer.compile(o, camera, scene)) building.add(m);
      } finally {
        renderer.setRenderTarget(was);
      }
    },
    async compiled() {
      const giveUp = performance.now() + 5000;
      for (;;) {
        for (const m of building) if (built(m)) building.delete(m);
        if (!building.size || performance.now() > giveUp) break;
        await new Promise((ok) => setTimeout(ok, 15));
      }
      building.clear();
    },
    get level() {
      return level;
    },
    set(next) {
      level = next;
      const high = next === "high";
      trims = 0;
      renderer.shadowMap.enabled = high;
      // Shadows are drawn when render() says so (see SHADOW_GAP_MS).
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      shadowAt = -Infinity;
      if (high && !composer) build();
      if (!high && composer) {
        composer.dispose();
        composer.renderTarget1.dispose();
        composer.renderTarget2.dispose();
        bloom?.dispose();
        grade?.dispose();
        composer = null;
        renderPass = null;
        bloom = null;
        grade = null;
      }
      return maxPixelRatio(next, window.devicePixelRatio, isPhone());
    },
    setSize(w, h) {
      composer?.setSize(w, h);
    },
    setPixelRatio(r) {
      renderer.setPixelRatio(r);
      if (composer) {
        renderer.getSize(size);
        composer.setPixelRatio(r);
        composer.setSize(size.x, size.y);
      }
    },
    setBright(next) {
      bright = next;
      if (bloom) bloom.threshold = threshold();
    },
    trim() {
      if (level !== "high" || trims >= 2) return false;
      trims++;
      if (trims === 1 && bloom) bloom.enabled = false;
      // Shadows drawn every other frame (see SHADOW_GAP_MS): half the sun's
      // work, and at 60 a frame's lag in a shadow is hard to see. A phone
      // does this from the start, so the step is free there.
      return true;
    },
    render(scene, camera, now = performance.now()) {
      if (renderer.shadowMap.enabled) {
        const gap = phone || trims >= 2 ? SHADOW_GAP_MS : 0;
        // A clock that went back (a new page time origin) draws it at once.
        if (now < shadowAt || shadowDue(now - shadowAt, gap)) {
          renderer.shadowMap.needsUpdate = true;
          shadowAt = now;
        }
      }
      if (!composer || !renderPass) {
        renderer.render(scene, camera);
        return;
      }
      renderPass.scene = scene;
      renderPass.camera = camera;
      composer.render();
    },
  };
}
