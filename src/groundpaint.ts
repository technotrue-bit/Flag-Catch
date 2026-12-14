/**
 * The painted ground: what turns the island's flat colors into a meadow.
 * Over the ground's own colors (see world.ts), in its shader, at every level:
 *
 * - Big soft patches of darker, cooler clover and lighter, warmer dry grass,
 *   at two sizes turned against each other, so they never line up.
 * - A fine grain close up, like the blades of a lawn or the grit of a beach.
 *   The noise texture's own mipmaps average it away with distance, so it
 *   never shimmers.
 * - The worn trails (see trails.ts): the ground grid carries a smooth trail
 *   weight, and the shader cuts a crisp, wobbly edge from it at 0.5, packed
 *   dirt inside and a darker, trodden rim round it.
 *
 * One small tiling noise texture and three lookups a pixel.
 */
import * as THREE from "three";
import { groundTexture } from "./texfilter";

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
}

/** A world's paint: its kind of ground, and its sand for the trails' earth. */
export function paintFor(id: string, sand: string): PaintLook {
  const snowy = id === "frost" || id === "snowpeak";
  if (snowy)
    return { cool: new THREE.Color(0.86, 0.92, 1.0), warm: new THREE.Color(1.03, 1.02, 0.98), dirt: new THREE.Color("#b9c7d6"), grain: 0.05 };
  if (id === "lava")
    return { cool: new THREE.Color(0.82, 0.82, 0.86), warm: new THREE.Color(1.1, 1.02, 0.94), dirt: new THREE.Color("#5c4b45"), grain: 0.12 };
  const dirt = new THREE.Color(sand).lerp(new THREE.Color("#a98559"), 0.46);
  if (id === "timberlands" || id === "bluffs" || id === "dunes")
    return { cool: new THREE.Color(0.78, 0.8, 0.74), warm: new THREE.Color(1.18, 1.08, 0.8), dirt, grain: 0.14 };
  return { cool: new THREE.Color(0.66, 0.79, 0.74), warm: new THREE.Color(1.2, 1.13, 0.7), dirt, grain: 0.16 };
}

/** Cells across the noise tile for each channel's two octaves. */
const OCTAVES: ReadonlyArray<readonly [number, number, number]> = [
  // [cells, second octave's cells, second octave's share]
  [4, 9, 0.38],
  [5, 11, 0.38],
  [7, 15, 0.4],
  [24, 48, 0.42],
];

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

/**
 * Paint the ground's material. Chains onto whatever it already does (wet
 * sand, the baked shade) and keeps it apart in three.js's program cache.
 * The ground's geometry must carry PAINT_ATTR.
 */
export function paintGround(mat: THREE.Material, look: PaintLook, aniso: number): void {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  const u = {
    uFcNoise: { value: noiseTexture(aniso) },
    uFcCool: { value: look.cool.clone() },
    uFcWarm: { value: look.warm.clone() },
    uFcDirt: { value: look.dirt.clone() },
    uFcGrain: { value: look.grain },
  };
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec2 ${PAINT_ATTR};\nvarying vec2 vFcPaint;\nvarying vec2 vFcPaintAt;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n\tvFcPaint = ${PAINT_ATTR};\n\tvFcPaintAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vFcPaint;\nvarying vec2 vFcPaintAt;\nuniform sampler2D uFcNoise;\nuniform vec3 uFcCool;\nuniform vec3 uFcWarm;\nuniform vec3 uFcDirt;\nuniform float uFcGrain;",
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
		float fcClover = smoothstep( 0.5, 0.56, fcBig.r * 0.45 + fcMid.g * 0.55 );
		float fcDry = smoothstep( 0.52, 0.58, fcBig.g * 0.4 + fcMid.b * 0.6 ) * ( 1.0 - fcClover );
		vec3 fcC = diffuseColor.rgb;
		fcC = mix( fcC, fcC * uFcCool, fcClover * fcGrass );
		fcC = mix( fcC, fcC * uFcWarm, fcDry * fcGrass );
		fcC *= 1.0 + ( fcFine.a - 0.5 ) * uFcGrain * ( 0.55 + 0.45 * fcGrass );
		// Trails: a crisp edge that wanders, packed earth inside, a trodden rim outside.
		float fcT = vFcPaint.y + ( fcFine.r - 0.5 ) * 0.46 + ( fcMid.a - 0.5 ) * 0.3;
		float fcPath = smoothstep( 0.47, 0.53, fcT );
		float fcRim = smoothstep( 0.2, 0.47, fcT ) * ( 1.0 - fcPath );
		fcC *= 1.0 - 0.16 * fcRim;
		// Packed earth: worn paler down the middle, grittier and darker in patches toward the edges.
		float fcWorn = smoothstep( 0.6, 0.95, vFcPaint.y );
		vec3 fcDirt = uFcDirt * ( 0.86 + 0.22 * fcFine.b + 0.1 * fcWorn ) * ( 0.92 + 0.14 * fcMid.r );
		fcDirt *= 1.0 + ( fcFine.a - 0.5 ) * 0.3;
		diffuseColor.rgb = mix( fcC, fcDirt, fcPath );
	}`,
      );
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${beforeKey.call(this)}|painted`;
  };
  mat.needsUpdate = true;
}
