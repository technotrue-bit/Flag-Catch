/**
 * The painted ground: what turns the island's flat colors into a meadow.
 * Over the ground's own colors (see world.ts), in its shader, at every level:
 *
 * - Big soft patches of cooler clover and warmer dry grass, at two sizes
 *   turned against each other, so they never line up. They differ in hue and
 *   hardly in brightness: light and dark are left to the sun and the clouds
 *   (see atmos.ts), since darker patches read as faint, shapeless shadows.
 * - Painted grass: short brush strokes, dark at the root and sunlit at the
 *   tip, lying in tufts that each lean their own way. Below High there are no
 *   real tufts, and on bare, smooth ground the light has nothing to fall on:
 *   a cloud's shade there reads as a stain. Sand, snow and rock take a fine
 *   grit instead. The texture's own mipmaps average both away with distance,
 *   so they never shimmer.
 * - The worn trails (see trails.ts): the ground grid carries a smooth trail
 *   weight, and the shader cuts a crisp, wobbly edge from it at 0.5, packed
 *   dirt inside and a darker, trodden rim round it.
 * - Cliffs: where the ground stands steep it is bare rock, cut crisply from
 *   the grass, in layered bands that follow the height like the strata of a
 *   sea cliff, darker in a line just under the grass lip.
 * - Flowery verges: along the trails' edges the grass is dotted with tiny
 *   flowers in the world's petal colors, a small texture of their own, in
 *   the middle distance where a real flower would be a pixel (close up the
 *   real flowers take over; far off the dots would only blur).
 *
 * Three small tiling textures, five lookups a pixel. (Looking the grass and
 * the flowers up only where they show was slower.)
 */
import * as THREE from "three";
import { mulberry32 } from "./rng";
import { groundTexture, worldTexture } from "./texfilter";

/** The ground grid's paint, a pair a point: how grassy it is (0 to 1), and the trail weight (0.5 on a trail's edge). */
export const PAINT_ATTR = "aFcPaint";

/** How a world's ground is painted. Colors multiply the ground's own (linear), except `dirt`, which replaces it. */
export interface PaintLook {
  cool: THREE.Color;
  warm: THREE.Color;
  /** The trails' packed earth (or packed snow). */
  dirt: THREE.Color;
  /** How strong the fine grain is: 0.1 is about a tenth lighter and darker. */
  grain: number;
  /** How strongly the grass is painted, in the same measure (0 where nothing green grows). */
  blades: number;
  /** The tiny flowers dotted in the meadows (none for none). */
  petals: readonly string[];
  /** Bare rock, on the cliffs. */
  rock: THREE.Color;
}

/** A world's paint: its kind of ground, and its sand for the trails' earth. */
export function paintFor(id: string, sand: string, petals: readonly string[] = [], rockHex = "#9a8f86"): PaintLook {
  const rock = new THREE.Color(rockHex);
  const snowy = id === "frost" || id === "snowpeak";
  if (snowy)
    return { cool: new THREE.Color(0.86, 0.92, 1.0), warm: new THREE.Color(1.03, 1.02, 0.98), dirt: new THREE.Color("#b9c7d6"), grain: 0.05, blades: 0, petals: [], rock };
  if (id === "lava")
    return { cool: new THREE.Color(0.82, 0.82, 0.86), warm: new THREE.Color(1.1, 1.02, 0.94), dirt: new THREE.Color("#5c4b45"), grain: 0.12, blades: 0, petals: [], rock };
  const dirt = new THREE.Color(sand).lerp(new THREE.Color("#a98559"), 0.46);
  if (id === "timberlands" || id === "bluffs" || id === "dunes")
    return { cool: new THREE.Color(0.9, 0.94, 0.84), warm: new THREE.Color(1.14, 1.04, 0.78), dirt, grain: 0.14, blades: id === "dunes" ? 0 : 0.6, petals, rock };
  return { cool: new THREE.Color(0.92, 0.98, 0.92), warm: new THREE.Color(1.08, 1.03, 0.84), dirt, grain: 0.16, blades: 0.75, petals, rock };
}

/**
 * Tiny flowers on a see-through tile, `size` square: round dots a few texels
 * across in the given (linear) colors, about a third of the tile, stored
 * premultiplied so the mipmaps blend them with the grass correctly.
 */
export function bloomData(colors: ReadonlyArray<THREE.Color>, size: number, seed = 5): Uint8Array {
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Uint8Array(size * size * 4);
  if (!colors.length) return out;
  const dots = Math.round(size * size * 0.032);
  for (let d = 0; d < dots; d++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 1.1 + rand() * 1.5;
    const c = colors[Math.floor(rand() * colors.length)];
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const a = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)));
        if (a <= 0) continue;
        const i = ((((y % size) + size) % size) * size + (((x % size) + size) % size)) * 4;
        // Over what is there (premultiplied).
        const keep = 1 - a;
        out[i] = Math.round(out[i] * keep + c.r * a * 255);
        out[i + 1] = Math.round(out[i + 1] * keep + c.g * a * 255);
        out[i + 2] = Math.round(out[i + 2] * keep + c.b * a * 255);
        out[i + 3] = Math.round(out[i + 3] * keep + a * 255);
      }
  }
  return out;
}

/** Cells across the noise tile for each channel's two octaves. */
const OCTAVES: ReadonlyArray<readonly [number, number, number]> = [
  // [cells, second octave's cells, second octave's share]
  [4, 9, 0.38],
  [5, 11, 0.38],
  [7, 15, 0.4],
  [24, 48, 0.42],
];

/**
 * Painted grass, `size` square and tiling: short strokes in tufts, each tuft leaning its own way, dark at the root and
 * light at the tip, over a middling ground. 0 to 255, about 128 on average, so it neither lightens nor darkens the lawn.
 */
export function bladeData(size: number, seed = 3): Uint8Array {
  const rng = mulberry32(seed);
  const span = (a: number, b: number) => a + (b - a) * rng();
  const v = new Float32Array(size * size).fill(0.46);
  const unit = size / 256;
  // From the back forward: each tuft's strokes cover the roots of the ones behind it.
  const tufts = 300;
  for (let t = 0; t < tufts; t++) {
    const [tx, ty] = [rng() * size, rng() * size];
    const lean = rng() * Math.PI * 2;
    const lit = span(0.82, 1);
    for (let b = 0; b < 9; b++) {
      const a = lean + span(-0.65, 0.65);
      const long = span(9, 17) * unit;
      const wide = span(1, 1.7) * unit;
      const [x0, y0] = [tx + span(-5, 5) * unit, ty + span(-5, 5) * unit];
      const bend = span(-0.35, 0.35);
      for (let k = 0; k <= 1; k += 0.4 / Math.max(1, long)) {
        const x = x0 + Math.cos(a + bend * k) * long * k;
        const y = y0 + Math.sin(a + bend * k) * long * k;
        const r = wide * (1 - 0.75 * k);
        const tone = 0.2 + (lit - 0.2) * k ** 0.8;
        for (let j = Math.floor(y - r); j <= y + r; j++) {
          for (let i = Math.floor(x - r); i <= x + r; i++) {
            const cover = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(i - x, j - y)));
            const at = (((j % size) + size) % size) * size + (((i % size) + size) % size);
            v[at] += (tone - v[at]) * cover * 0.85;
          }
        }
      }
    }
  }
  // Even out: the average exactly in the middle.
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Uint8Array.from(v, (x) => Math.round(255 * Math.min(1, Math.max(0, 0.5 + (x - mean)))));
}

/** A tiling value noise, `size` square, one pattern per channel (see OCTAVES), 0 to 255. */
export function noiseData(size: number, seed = 1): Uint8Array {
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Uint8Array(size * size * 4);
  const layer = (cells: number) => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return (x: number, y: number) => {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      let u = fx - i;
      let v = fy - j;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      const at = (a: number, b: number) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
      const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
      return top + (bot - top) * v;
    };
  };
  OCTAVES.forEach(([a, b, share], ch) => {
    const lo = layer(a);
    const hi = layer(b);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const n = lo(x, y) * (1 - share) + hi(x, y) * share;
        out[(y * size + x) * 4 + ch] = Math.round(Math.min(1, Math.max(0, n)) * 255);
      }
  });
  return out;
}

let ramp: THREE.DataTexture | null = null;
/**
 * The ground's light ramp: the same four steps from shade to sun as every
 * toon material's (models.ts), but blended rather than stepped, so gentle
 * hills take soft light and shade across them instead of one flat step.
 */
export function groundRamp(): THREE.DataTexture {
  if (!ramp) {
    const steps = ["#9496b4", "#bdbed3", "#e3e3ee", "#ffffff"].map((c) => new THREE.Color().setStyle(c, THREE.NoColorSpace));
    const data = new Uint8Array(steps.length * 4);
    steps.forEach((c, i) => data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4));
    ramp = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
    ramp.magFilter = ramp.minFilter = THREE.LinearFilter;
    ramp.generateMipmaps = false;
    ramp.colorSpace = THREE.NoColorSpace;
    ramp.needsUpdate = true;
  }
  return ramp;
}

let shared: THREE.DataTexture | null = null;
/** The one noise texture every island's ground shares, made on first use. */
function noiseTexture(aniso: number): THREE.DataTexture {
  if (!shared) {
    const size = 128;
    shared = new THREE.DataTexture(noiseData(size, 7), size, size, THREE.RGBAFormat);
    shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
    shared.magFilter = THREE.LinearFilter;
    shared.minFilter = THREE.LinearMipmapLinearFilter;
    shared.generateMipmaps = true;
    shared.colorSpace = THREE.NoColorSpace;
    shared.needsUpdate = true;
  }
  return groundTexture(shared, aniso);
}

let blades: THREE.DataTexture | null = null;
/** The painted grass every green island shares, made on first use. */
function bladeTexture(): THREE.DataTexture {
  if (!blades) {
    const size = 256;
    blades = new THREE.DataTexture(bladeData(size), size, size, THREE.RedFormat);
    blades.wrapS = blades.wrapT = THREE.RepeatWrapping;
    blades.magFilter = THREE.LinearFilter;
    blades.minFilter = THREE.LinearMipmapLinearFilter;
    blades.generateMipmaps = true;
    blades.colorSpace = THREE.NoColorSpace;
    blades.needsUpdate = true;
  }
  return worldTexture(blades);
}

/**
 * Paint the ground's material. Chains onto whatever it already does (wet
 * sand, the baked shade) and keeps it apart in three.js's program cache.
 * The ground's geometry must carry PAINT_ATTR.
 */
export function paintGround(mat: THREE.Material, look: PaintLook, aniso: number): { dispose(): void } {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  const size = 128;
  const bloom = new THREE.DataTexture(bloomData(look.petals.map((c) => new THREE.Color(c)), size), size, size, THREE.RGBAFormat);
  bloom.wrapS = bloom.wrapT = THREE.RepeatWrapping;
  bloom.magFilter = THREE.LinearFilter;
  bloom.minFilter = THREE.LinearMipmapLinearFilter;
  bloom.generateMipmaps = true;
  bloom.colorSpace = THREE.NoColorSpace;
  bloom.needsUpdate = true;
  groundTexture(bloom, aniso);
  const u = {
    uFcBloom: { value: bloom },
    uFcRock: { value: look.rock.clone() },
    uFcBloomOn: { value: look.petals.length ? 1 : 0 },
    uFcNoise: { value: noiseTexture(aniso) },
    uFcCool: { value: look.cool.clone() },
    uFcWarm: { value: look.warm.clone() },
    uFcDirt: { value: look.dirt.clone() },
    uFcGrain: { value: look.grain },
    uFcBlades: { value: look.blades },
    uFcBlade: { value: bladeTexture() },
  };
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec2 ${PAINT_ATTR};\nvarying vec2 vFcPaint;\nvarying vec2 vFcPaintAt;\nvarying vec2 vFcPaintUp;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\n\tvFcPaint = ${PAINT_ATTR};\n\tvFcPaintAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;\n\t// How upright the ground stands here, and its height.\n\tvFcPaintUp = vec2( normalize( mat3( modelMatrix ) * objectNormal ).y, ( modelMatrix * vec4( transformed, 1.0 ) ).y );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vFcPaint;\nvarying vec2 vFcPaintAt;\nvarying vec2 vFcPaintUp;\nuniform vec3 uFcRock;\nuniform sampler2D uFcNoise;\nuniform vec3 uFcCool;\nuniform vec3 uFcWarm;\nuniform vec3 uFcDirt;\nuniform float uFcGrain;\nuniform float uFcBlades;\nuniform sampler2D uFcBlade;\nuniform sampler2D uFcBloom;\nuniform float uFcBloomOn;",
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	{
		// Patches at two sizes, turned against each other; the fine look warped by the big one.
		vec4 fcBig = texture2D( uFcNoise, vFcPaintAt * 0.0243 );
		vec4 fcMid = texture2D( uFcNoise, mat2( 0.8, -0.6, 0.6, 0.8 ) * vFcPaintAt * 0.0571 + 0.37 );
		vec4 fcFine = texture2D( uFcNoise, vFcPaintAt * 0.137 + fcBig.ba * 0.6 );
		float fcGrass = vFcPaint.x;
		// Narrow steps on soft noise: patches with soft but definite edges, not an all-over haze.
		float fcClover = smoothstep( 0.49, 0.58, fcBig.r * 0.45 + fcMid.g * 0.55 );
		float fcDry = smoothstep( 0.52, 0.58, fcBig.g * 0.4 + fcMid.b * 0.6 ) * ( 1.0 - fcClover );
		vec3 fcC = diffuseColor.rgb;
		fcC = mix( fcC, fcC * uFcCool, fcClover * fcGrass );
		fcC = mix( fcC, fcC * uFcWarm, fcDry * fcGrass );
		fcC *= 1.0 + ( fcFine.a - 0.5 ) * uFcGrain * ( 0.55 + 0.45 * fcGrass );
		// Painted grass, thicker in some places than others so its tile doesn't show, its tips sunnier than its roots.
		float fcTip = ( texture2D( uFcBlade, mat2( 0.94, 0.34, -0.34, 0.94 ) * vFcPaintAt * 0.19 ).r - 0.5 ) * uFcBlades * fcGrass * ( 0.55 + 0.9 * fcMid.r );
		fcC *= 1.0 + fcTip * vec3( 1.15, 1.0, 0.6 );
		fcBladeAt = fcTip;
		// Trails: a crisp edge that wanders, packed earth inside, a trodden rim outside.
		float fcT = vFcPaint.y + ( fcFine.r - 0.5 ) * 0.46 + ( fcMid.a - 0.5 ) * 0.3;
		float fcPath = smoothstep( 0.47, 0.53, fcT );
		float fcRim = smoothstep( 0.2, 0.47, fcT ) * ( 1.0 - fcPath );
		fcC *= 1.0 - 0.16 * fcRim;
		// Packed earth: worn paler down the middle, grittier and darker in patches toward the edges.
		float fcWorn = smoothstep( 0.6, 0.95, vFcPaint.y );
		vec3 fcDirt = uFcDirt * ( 0.86 + 0.22 * fcFine.b + 0.1 * fcWorn ) * ( 0.92 + 0.14 * fcMid.r );
		fcDirt *= 1.0 + ( fcFine.a - 0.5 ) * 0.3;
		fcC = mix( fcC, fcDirt, fcPath );
		// Cliffs: steep ground is rock, cut from the grass along a wandering edge, in bands that follow the height.
		float fcSteep = smoothstep( 0.86, 0.7, vFcPaintUp.x ) * smoothstep( -0.6, 0.2, vFcPaintUp.y );
		float fcCliff = smoothstep( 0.44, 0.56, fcSteep + ( fcFine.g - 0.5 ) * 0.34 );
		float fcBand = fract( vFcPaintUp.y * 1.3 + fcMid.r * 0.7 + fcFine.b * 0.12 );
		vec3 fcRockC = uFcRock * ( 0.9 + 0.16 * fcFine.a ) * mix( 0.72, 1.0, smoothstep( 0.0, 0.16, fcBand ) );
		fcRockC += uFcRock * 0.1 * smoothstep( 0.82, 0.97, fcBand );
		// The lip: a dark line just under the grass, where the turf overhangs the rock.
		float fcLip = smoothstep( 0.3, 0.5, fcSteep ) * ( 1.0 - smoothstep( 0.55, 0.8, fcSteep ) );
		fcRockC *= 1.0 - 0.32 * fcLip;
		fcC = mix( fcC, fcRockC, fcCliff );
		// Flowery verges in a band along the trails' edges (the tile turned off the grid's lines). Painted flowers
		// are for the middle distance: close up the real ones (flowers.ts) take over, and far off they'd only blur.
		float fcVerge = smoothstep( 0.1, 0.3, vFcPaint.y ) * ( 1.0 - smoothstep( 0.36, 0.46, fcT ) );
		float fcSeen = length( vViewPosition );
		float fcBloomAmt = fcVerge * 0.85 * fcGrass * ( 1.0 - fcCliff ) * uFcBloomOn * smoothstep( 5.0, 13.0, fcSeen ) * ( 1.0 - smoothstep( 32.0, 48.0, fcSeen ) );
		vec4 fcFlower = texture2D( uFcBloom, mat2( 0.96, 0.28, -0.28, 0.96 ) * vFcPaintAt * 0.31 );
		diffuseColor.rgb = fcC * ( 1.0 - fcFlower.a * fcBloomAmt ) + fcFlower.rgb * fcBloomAmt;
	}`,
      );
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${beforeKey.call(this)}|painted`;
  };
  mat.needsUpdate = true;
  return bloom;
}
