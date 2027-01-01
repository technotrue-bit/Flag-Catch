/**
 * The baked shade: for every square of ground (half a meter on the usual
 * maps, a little coarser on the giants), how much of the sun reaches it and
 * how open it is to the sky. Worked out once, when the island is built, at
 * every graphics level, and read by the ground (one texture lookup a pixel),
 * by the animals as they walk into it, and by the animals' own soft shadows.
 *
 * What's in it:
 * - The sun: the shadows of trees, rocks, buildings, bases and everything
 *   else that stands still, from a view of the island from the sun (three
 *   small renders on the GPU, read back once), and of the hills and cliffs
 *   themselves (marched along the ground toward the sun, here).
 * - The sky: darker around the feet of things, under trees, in creases and
 *   at the feet of cliffs. From a height map of the island seen from
 *   straight above: a square lower than what's around it sees less sky.
 *
 * When a building falls (Conquest), just the ground round it is baked again.
 *
 * The sums on the CPU are pure and tested; only `bakeShade` needs a GPU.
 */
import * as THREE from "three";
import { worldTexture } from "./texfilter";
import { SUN_DIR } from "./atmos";
import { SUN_RIGHT, SUN_UP } from "./shade";
import type { Steps } from "./slices";

/** The layer the bake's views see: everything that stands still and casts a shadow, nothing else. */
export const BAKE_LAYER = 7;

/**
 * Where a shadow's edge falls on the ground, out of the share of a square that's in the sun: from all shade to all sun. The
 * bake's squares are half a meter wide and read smoothly between, so taken as they are every shadow is a soft blot; cut
 * closer about the middle, the same squares give a tree's shadow the shape of its crown.
 */
export const SHADE_EDGE: readonly [number, number] = [0.2, 0.9];

/** The squares of the bake: corner, size of a square, and how many across and along. */
export interface BakeGrid {
  x0: number;
  z0: number;
  texel: number;
  nx: number;
  nz: number;
}

/** The most squares a bake has: about a megabyte, at two bytes a square. */
export const BAKE_SQUARES = 600_000;

/** Squares for ground this big: half a meter, coarser on the giants so the bake stays near a megabyte. */
export function bakeGrid(x0: number, z0: number, w: number, l: number): BakeGrid {
  const texel = Math.max(0.5, Math.sqrt((w * l) / BAKE_SQUARES));
  return { x0, z0, texel, nx: Math.ceil(w / texel), nz: Math.ceil(l / texel) };
}

/** The ground as built: heights on a grid of `cols` by `rows` points from a corner, in steps of dx and dz. */
export interface HeightGrid {
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  cols: number;
  rows: number;
  y: Float32Array;
}

/** The ground's heights out of its grid geometry (a PlaneGeometry laid flat, as buildGround makes it). */
export function heightGridOf(geo: THREE.BufferGeometry, cols: number, rows: number): HeightGrid {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const y = new Float32Array(cols * rows);
  for (let k = 0; k < y.length; k++) y[k] = pos.getY(k);
  const x0 = pos.getX(0);
  const z0 = pos.getZ(0);
  return { x0, z0, dx: pos.getX(1) - x0, dz: pos.getZ(cols) - z0, cols, rows, y };
}

/**
 * The ground's height at (x, z), on the very triangles it's drawn with (a
 * PlaneGeometry cuts each square from its (i, j+1) corner to its (i+1, j)
 * one), so the bake's heights and the drawn ground agree to the millimeter.
 */
export function groundAt(g: HeightGrid, x: number, z: number): number {
  let fx = (x - g.x0) / g.dx;
  let fz = (z - g.z0) / g.dz;
  fx = fx < 0 ? 0 : fx > g.cols - 1 ? g.cols - 1 : fx;
  fz = fz < 0 ? 0 : fz > g.rows - 1 ? g.rows - 1 : fz;
  const i = Math.min(g.cols - 2, Math.floor(fx));
  const j = Math.min(g.rows - 2, Math.floor(fz));
  const u = fx - i;
  const v = fz - j;
  const a = g.y[j * g.cols + i];
  const b = g.y[(j + 1) * g.cols + i];
  const c = g.y[(j + 1) * g.cols + i + 1];
  const d = g.y[j * g.cols + i + 1];
  return u + v <= 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
}

/** Horizontal step toward the sun, and how fast a ray to the sun climbs per meter of it. */
const SUN_FLAT = Math.hypot(SUN_DIR.x, SUN_DIR.z);
const TO_SUN_X = SUN_DIR.x / SUN_FLAT;
const TO_SUN_Z = SUN_DIR.z / SUN_FLAT;
const SUN_RISE = SUN_DIR.y / SUN_FLAT;

/**
 * How much of the sun the hills and cliffs let through to each square (0 to
 * 1), marched toward the sun over the heights `g` (one a square of `grid`).
 * Worked out every `stride` squares and filled in between: hill shadows are
 * broad, and this is the slow part of the bake. The edge softens the farther
 * the shading hill is, as a real shadow's does.
 */
export function terrainSun(g: Float32Array, nx: number, nz: number, texel: number, stride = 2): Float32Array {
  let top = -Infinity;
  for (let k = 0; k < g.length; k++) if (g[k] > top) top = g[k];
  const at = (fi: number, fj: number) => {
    fi = fi < 0 ? 0 : fi > nx - 1 ? nx - 1 : fi;
    fj = fj < 0 ? 0 : fj > nz - 1 ? nz - 1 : fj;
    const i = Math.min(nx - 2, Math.floor(fi));
    const j = Math.min(nz - 2, Math.floor(fj));
    if (i < 0 || j < 0) return g[0];
    const u = fi - i;
    const v = fj - j;
    const r0 = g[j * nx + i] * (1 - u) + g[j * nx + i + 1] * u;
    const r1 = g[(j + 1) * nx + i] * (1 - u) + g[(j + 1) * nx + i + 1] * u;
    return r0 * (1 - v) + r1 * v;
  };
  const cx = Math.ceil((nx - 1) / stride) + 1;
  const cz = Math.ceil((nz - 1) / stride) + 1;
  const coarse = new Float32Array(cx * cz);
  for (let cj = 0; cj < cz; cj++) {
    for (let ci = 0; ci < cx; ci++) {
      const i0 = Math.min(nx - 1, ci * stride);
      const j0 = Math.min(nz - 1, cj * stride);
      // A little above the ground, so the ground it stands on never shades it.
      const h0 = g[j0 * nx + i0] + 0.2;
      let lit = 1;
      let t = 1;
      while (lit > 0) {
        const ray = h0 + t * SUN_RISE;
        if (ray > top) break;
        const ground = at(i0 + (TO_SUN_X * t) / texel, j0 + (TO_SUN_Z * t) / texel);
        const seen = 0.5 + (ray - ground) / (0.3 + 0.1 * t);
        if (seen < lit) lit = seen < 0 ? 0 : seen;
        t += 0.5 + 0.05 * t;
      }
      coarse[cj * cx + ci] = lit;
    }
  }
  const out = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const fj = j / stride;
    const cj = Math.min(cz - 2, Math.floor(fj));
    const v = cz < 2 ? 0 : fj - cj;
    for (let i = 0; i < nx; i++) {
      const fi = i / stride;
      const ci = Math.min(cx - 2, Math.floor(fi));
      const u = cx < 2 ? 0 : fi - ci;
      const a = coarse[Math.max(0, cj) * cx + Math.max(0, ci)];
      const b = coarse[Math.max(0, cj) * cx + Math.min(cx - 1, ci + 1)];
      const c = coarse[Math.min(cz - 1, cj + 1) * cx + Math.max(0, ci)];
      const d = coarse[Math.min(cz - 1, cj + 1) * cx + Math.min(cx - 1, ci + 1)];
      out[j * nx + i] = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }
  }
  return out;
}

/** Average along one line of `f` (n values, `step` apart from `start`) over a window of 2r + 1, edges repeated. */
function boxLine(f: Float32Array, tmp: Float32Array, start: number, step: number, n: number, r: number): void {
  const inv = 1 / (2 * r + 1);
  const last = n - 1;
  let sum = 0;
  for (let k = -r; k <= r; k++) sum += f[start + (k < 0 ? 0 : k > last ? last : k) * step];
  for (let k = 0; k < n; k++) {
    tmp[k] = sum * inv;
    const add = k + r + 1;
    const drop = k - r;
    sum += f[start + (add > last ? last : add) * step] - f[start + (drop < 0 ? 0 : drop) * step];
  }
  for (let k = 0; k < n; k++) f[start + k * step] = tmp[k];
}

/** Average over a square of side 2r + 1 squares, twice (a soft, tent-like blur), in place. Edges repeat. */
export function blurTwice(f: Float32Array, nx: number, nz: number, r: number): Float32Array {
  if (r < 1) return f;
  const tmp = new Float32Array(Math.max(nx, nz));
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < nz; j++) boxLine(f, tmp, j * nx, 1, nx, r);
    for (let i = 0; i < nx; i++) boxLine(f, tmp, i, nx, nz, r);
  }
  return f;
}

/** Anything taller shades the ground at its foot no more than a wall this high (meters) would. */
const AO_CAP = 3;

/**
 * How open to the sky each square is (0 to 1), from the heights `h` of
 * everything seen from straight above and `g` of the ground alone. A square
 * lower than what's around it sees less sky: the near look (a meter or so)
 * darkens the feet of rocks, walls and trunks and the ground under trees,
 * the far one (several meters) creases, hollows and the feet of cliffs.
 * Round anything tall a wider, softer pool: the shade a tree sits in.
 * Slopes and ridges stay open.
 */
export function skyOpen(h: Float32Array, g: Float32Array, nx: number, nz: number, texel: number): Float32Array {
  const n = nx * nz;
  const capped = new Float32Array(n);
  for (let k = 0; k < n; k++) capped[k] = Math.max(g[k], Math.min(h[k], g[k] + AO_CAP));
  const near = blurTwice(capped.slice(), nx, nz, Math.max(1, Math.round(0.6 / texel)));
  const far = blurTwice(capped, nx, nz, Math.max(1, Math.round(2.4 / texel)));
  // Under and round anything tall (a tree's crown, a wall), a soft pool where the canopy hides much of the sky.
  const tall = new Float32Array(n);
  for (let k = 0; k < n; k++) tall[k] = h[k] - g[k] > 1.8 ? 1 : 0;
  const pool = blurTwice(tall, nx, nz, Math.max(1, Math.round(1.9 / texel)));
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const a = Math.min(1, Math.max(0, (near[k] - g[k]) / 1.2));
    const b = Math.min(1, Math.max(0, (far[k] - g[k]) / 3));
    // Deep enough under a crown and round a trunk's foot that trees sit in pools of their own shade.
    out[k] = Math.max(0.2, 1 - 0.6 * a - 0.36 * b - 0.42 * pool[k]);
  }
  return out;
}

/** Height out of three.js's RGBA-packed depth (packDepthToRGBA), as 0 at the camera's near plane to 1 at its far. */
export function unpackDepth(r: number, g: number, b: number, a: number): number {
  const down = 255 / 256;
  return (r / 255) * down + (g / 255) * (down / 256) + (b / 255) * (down / 65536) + (a / 255) / 16777216;
}

/** How much sun and sky a point gets, read out of a bake. */
export interface Shade {
  sun: number;
  sky: number;
}

/** Sun and sky at (x, z) in the bake's squares (two bytes a square), smoothly between square centers. */
export function sampleShade(data: Uint8Array, grid: BakeGrid, x: number, z: number, out: Shade): Shade {
  let fi = (x - grid.x0) / grid.texel - 0.5;
  let fj = (z - grid.z0) / grid.texel - 0.5;
  fi = fi < 0 ? 0 : fi > grid.nx - 1 ? grid.nx - 1 : fi;
  fj = fj < 0 ? 0 : fj > grid.nz - 1 ? grid.nz - 1 : fj;
  const i = Math.min(grid.nx - 2, Math.floor(fi));
  const j = Math.min(grid.nz - 2, Math.floor(fj));
  const u = fi - i;
  const v = fj - j;
  const k00 = (j * grid.nx + i) * 2;
  const k10 = k00 + 2;
  const k01 = k00 + grid.nx * 2;
  const k11 = k01 + 2;
  const w00 = (1 - u) * (1 - v);
  const w10 = u * (1 - v);
  const w01 = (1 - u) * v;
  const w11 = u * v;
  out.sun = (data[k00] * w00 + data[k10] * w10 + data[k01] * w01 + data[k11] * w11) / 255;
  out.sky = (data[k00 + 1] * w00 + data[k10 + 1] * w10 + data[k01 + 1] * w01 + data[k11 + 1] * w11) / 255;
  return out;
}

/** The ground's shade: a texture of the bake for the shaders, and the same numbers for the game. */
export interface Bake {
  grid: BakeGrid;
  /** Sun then sky, a byte each, a square at a time, rows along +z. */
  data: Uint8Array;
  texture: THREE.DataTexture;
  /** For the shaders: the corner (x, z) and one over the width and length, so uv = (xz - corner) * zw. */
  rect: THREE.Vector4;
  /** Sun and sky at (x, z). */
  at(x: number, z: number, out: Shade): Shade;
  /** Bake the ground in this box again (something there changed: a building fell). */
  again(x0: number, z0: number, x1: number, z1: number): void;
  /** Milliseconds the first bake took. */
  ms: number;
  dispose(): void;
}

/** The sun's view of the island, for its shadows: the receivers' view squares and the matrix to them. */
const SUN_VIEW_MAX = 2048;
/** Fewest meters a pixel of the sun's view covers (finer is no use to a half-meter bake). */
const SUN_VIEW_FINEST = 0.2;

const COMPARE_VERT = /* glsl */ `
varying vec3 vW;
varying vec3 vN;
void main() {
	vec4 w = modelMatrix * vec4( position, 1.0 );
	vW = w.xyz;
	vN = normalize( mat3( modelMatrix ) * normal );
	gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const COMPARE_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D uDepth;
uniform mat4 uSun;
uniform vec2 uSpread;
uniform float uBias;
varying vec3 vW;
varying vec3 vN;
void main() {
	// A little off the ground, so the ground's own place never counts as in the way.
	vec4 c = uSun * vec4( vW + normalize( vN ) * 0.1, 1.0 );
	vec3 q = c.xyz / c.w * 0.5 + 0.5;
	float lit = 0.0;
	for ( int i = -2; i <= 2; i ++ ) {
		for ( int j = -2; j <= 2; j ++ ) {
			float d = unpackRGBAToDepth( texture2D( uDepth, q.xy + vec2( float( i ), float( j ) ) * uSpread ) );
			lit += step( q.z - uBias, d );
		}
	}
	gl_FragColor = vec4( lit / 25.0, 0.0, 0.0, 1.0 );
}
`;

/**
 * Bake the ground's shade. `scene` holds the island, its casters on
 * BAKE_LAYER (see markCasters); `ground` is its grid, as built. Draws three
 * small views with `renderer` and reads them back, then works the rest out
 * here. `casters` are shown for each view (some may be hidden by distance
 * when a part is baked again) and put back as they were after.
 *
 * In steps that can be spread out (see slices.ts); `patient` ones let the
 * graphics chip finish in its own time rather than stop the page for it.
 */
export function* bakeShadeSteps(renderer: THREE.WebGLRenderer, scene: THREE.Scene, ground: HeightGrid, casters: THREE.Object3D[], patient = false): Steps<Bake> {
  const t0 = performance.now();
  const w = (ground.cols - 1) * ground.dx;
  const l = (ground.rows - 1) * ground.dz;
  const grid = bakeGrid(ground.x0, ground.z0, w, l);
  const { nx, nz, texel } = grid;
  const data = new Uint8Array(nx * nz * 2);
  // The ground at the middle of every square: the heights everything is measured from.
  const gAll = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) gAll[j * nx + i] = groundAt(ground, grid.x0 + (i + 0.5) * texel, grid.z0 + (j + 0.5) * texel);
  yield;
  // The hills' shadows never change: worked out once for the whole island, and kept (a byte a square).
  const hillsAll = Uint8Array.from(terrainSun(gAll, nx, nz, texel), (v) => Math.round(Math.min(1, Math.max(0, v)) * 255));

  yield;
  // The ground as one mesh, for the bake's views only.
  const geo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(ground.cols * ground.rows * 3);
    for (let j = 0; j < ground.rows; j++)
      for (let i = 0; i < ground.cols; i++) {
        const k = j * ground.cols + i;
        pos[k * 3] = ground.x0 + i * ground.dx;
        pos[k * 3 + 1] = ground.y[k];
        pos[k * 3 + 2] = ground.z0 + j * ground.dz;
      }
    const index: number[] = [];
    for (let j = 0; j < ground.rows - 1; j++)
      for (let i = 0; i < ground.cols - 1; i++) {
        const a = j * ground.cols + i;
        const b = a + ground.cols;
        const c = b + 1;
        const d = a + 1;
        index.push(a, b, d, b, c, d);
      }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
  }
  yield;
  const groundMesh = new THREE.Mesh(geo);
  groundMesh.layers.set(BAKE_LAYER);
  groundMesh.frustumCulled = false;
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const compare = new THREE.ShaderMaterial({
    vertexShader: COMPARE_VERT,
    fragmentShader: COMPARE_FRAG,
    uniforms: { uDepth: { value: null }, uSun: { value: new THREE.Matrix4() }, uSpread: { value: new THREE.Vector2() }, uBias: { value: 0 } },
  });
  const compareScene = new THREE.Scene();
  const compareMesh = new THREE.Mesh(geo, compare);
  compareMesh.frustumCulled = false;
  compareScene.add(compareMesh);

  const texture = new THREE.DataTexture(data, nx, nz, THREE.RGFormat, THREE.UnsignedByteType);
  texture.unpackAlignment = 1;
  // Mipmapped; world.ts adds the ground's anisotropy (see texfilter.ts).
  worldTexture(texture);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;

  /**
   * Render `target` with `camera` (seeing BAKE_LAYER) and read it back: at once (the first bake, behind the
   * loading screen), `later`, when the graphics chip gets to it, so a bake mid-match doesn't hold up the frame,
   * or not at all (the sun's view is only read by the next view, on the graphics chip).
   */
  function draw(target: THREE.WebGLRenderTarget, camera: THREE.Camera, what: THREE.Scene, override: THREE.Material | null, read: "now"): Uint8Array;
  function draw(target: THREE.WebGLRenderTarget, camera: THREE.Camera, what: THREE.Scene, override: THREE.Material | null, read: "later"): Promise<Uint8Array>;
  function draw(target: THREE.WebGLRenderTarget, camera: THREE.Camera, what: THREE.Scene, override: THREE.Material | null, read: "none"): null;
  function draw(target: THREE.WebGLRenderTarget, camera: THREE.Camera, what: THREE.Scene, override: THREE.Material | null, read: "now" | "later" | "none"): Uint8Array | Promise<Uint8Array> | null {
    const out = read === "none" ? null : new Uint8Array(target.width * target.height * 4);
    const prevTarget = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevBg = what.background;
    const prevOverride = what.overrideMaterial;
    what.background = null;
    what.overrideMaterial = override;
    renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(what, camera);
    // Read straight away, or copied aside on the graphics chip now and fetched when it's done (the copy is made in
    // order, so the target can be drawn over or thrown away straight after).
    const later = out && read === "later" ? renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height, out).then(() => out) : null;
    if (out && read === "now") renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, out);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);
    what.background = prevBg;
    what.overrideMaterial = prevOverride;
    return later ?? out;
  }
  const targetOf = (width: number, height: number) =>
    new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });

  let gone = false;
  /** Bake squares i0..i1-1 by j0..j1-1 (with enough round them for the blurs), into `data`: now, or `later` (see draw). */
  const bakeBox = (i0: number, j0: number, i1: number, j1: number, later = false): Promise<void> | void => {
    // The sky's far look reaches about five meters: work out that much more and keep the middle.
    const pad = Math.ceil(6 / texel);
    const a0 = Math.max(0, i0 - pad);
    const b0 = Math.max(0, j0 - pad);
    const a1 = Math.min(nx, i1 + pad);
    const b1 = Math.min(nz, j1 + pad);
    const bw = a1 - a0;
    const bl = b1 - b0;
    if (bw < 2 || bl < 2) return;
    const x0 = grid.x0 + a0 * texel;
    const z0 = grid.z0 + b0 * texel;
    const x1 = x0 + bw * texel;
    const z1 = z0 + bl * texel;
    const g = new Float32Array(bw * bl);
    let gLo = Infinity;
    let gHi = -Infinity;
    for (let j = 0; j < bl; j++)
      for (let i = 0; i < bw; i++) {
        const y = gAll[(b0 + j) * nx + a0 + i];
        g[j * bw + i] = y;
        if (y < gLo) gLo = y;
        if (y > gHi) gHi = y;
      }

    // Show every caster for the views.
    const hidden: THREE.Object3D[] = [];
    for (const o of casters) for (let q: THREE.Object3D | null = o; q && q !== scene; q = q.parent) if (!q.visible) hidden.push(q);
    for (const o of hidden) o.visible = true;

    // 1. The island from the sun: how near the sun each caster is.
    let lx0 = Infinity;
    let lx1 = -Infinity;
    let ly0 = Infinity;
    let ly1 = -Infinity;
    let ld0 = Infinity;
    let ld1 = -Infinity;
    const p = new THREE.Vector3();
    for (const x of [x0, x1])
      for (const z of [z0, z1])
        for (const y of [gLo - 1, gHi + 1]) {
          p.set(x, y, z);
          const lx = p.dot(SUN_RIGHT);
          const ly = p.dot(SUN_UP);
          const ld = p.dot(SUN_DIR);
          lx0 = Math.min(lx0, lx - 1);
          lx1 = Math.max(lx1, lx + 1);
          ly0 = Math.min(ly0, ly - 1);
          ly1 = Math.max(ly1, ly + 1);
          ld0 = Math.min(ld0, ld);
          ld1 = Math.max(ld1, ld);
        }
    const lt = Math.max(SUN_VIEW_FINEST, Math.max(lx1 - lx0, ly1 - ly0) / SUN_VIEW_MAX);
    const sw = Math.max(1, Math.ceil((lx1 - lx0) / lt));
    const sh = Math.max(1, Math.ceil((ly1 - ly0) / lt));
    const cxL = lx0 + (sw * lt) / 2;
    const cyL = ly0 + (sh * lt) / 2;
    // Room for casters up to 60 m over the highest ground.
    const back = ld1 + 60;
    const sunCam = new THREE.OrthographicCamera((-sw * lt) / 2, (sw * lt) / 2, (sh * lt) / 2, (-sh * lt) / 2, 0, back - ld0 + 4);
    sunCam.position.copy(SUN_RIGHT).multiplyScalar(cxL).addScaledVector(SUN_UP, cyL).addScaledVector(SUN_DIR, back);
    sunCam.lookAt(p.copy(sunCam.position).sub(SUN_DIR));
    sunCam.updateMatrixWorld();
    sunCam.updateProjectionMatrix();
    sunCam.layers.set(BAKE_LAYER);
    const sunTarget = targetOf(sw, sh);
    draw(sunTarget, sunCam, scene, depthMat, "none");

    // 2. The ground from above, each square asking the sun's view whether anything stands in its way.
    const top = new THREE.OrthographicCamera(-(bw * texel) / 2, (bw * texel) / 2, (bl * texel) / 2, -(bl * texel) / 2, 0, 1);
    const yTop = gHi + 70;
    const yLow = gLo - 2;
    top.far = yTop - yLow;
    top.position.set((x0 + x1) / 2, yTop, (z0 + z1) / 2);
    top.up.set(0, 0, -1);
    top.lookAt((x0 + x1) / 2, yLow, (z0 + z1) / 2);
    top.updateMatrixWorld();
    top.updateProjectionMatrix();
    top.layers.set(BAKE_LAYER);
    compare.uniforms.uDepth.value = sunTarget.texture;
    compare.uniforms.uSun.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    const step = texel * 0.25;
    compare.uniforms.uSpread.value.set(step / (sw * lt), step / (sh * lt));
    compare.uniforms.uBias.value = 0.05 / sunCam.far;
    compareMesh.layers.set(0);
    const topTarget = targetOf(bw, bl);
    // The compare scene's camera sees layer 0, where its one mesh is.
    top.layers.set(0);
    const sunRead = later ? draw(topTarget, top, compareScene, null, "later") : draw(topTarget, top, compareScene, null, "now");
    sunTarget.dispose();

    // 3. Everything from above, ground and all: the heights for the sky.
    top.layers.set(BAKE_LAYER);
    scene.add(groundMesh);
    const hRead = later ? draw(topTarget, top, scene, depthMat, "later") : draw(topTarget, top, scene, depthMat, "now");
    scene.remove(groundMesh);
    topTarget.dispose();
    for (const o of hidden) o.visible = false;

    if (sunRead instanceof Uint8Array && hRead instanceof Uint8Array) finish(sunRead, hRead);
    else
      return Promise.all([sunRead, hRead]).then(
        ([sunPix, hPix]) => {
          if (!gone) finish(sunPix, hPix);
        },
        // A lost context: the page reloads anyway (see main.ts), and the old shade stands till then.
        () => {},
      );

    function finish(sunPix: Uint8Array, hPix: Uint8Array): void {
      // Rows come back from the bottom of the view, which is the +z end.
      const h = new Float32Array(bw * bl);
      const objSun = new Float32Array(bw * bl);
      for (let r = 0; r < bl; r++) {
        const j = bl - 1 - r;
        for (let i = 0; i < bw; i++) {
          const s = (r * bw + i) * 4;
          h[j * bw + i] = yTop - unpackDepth(hPix[s], hPix[s + 1], hPix[s + 2], hPix[s + 3]) * top.far;
          objSun[j * bw + i] = sunPix[s] / 255;
        }
      }
      const sky = skyOpen(h, g, bw, bl, texel);
      for (let j = j0; j < j1; j++)
        for (let i = i0; i < i1; i++) {
          const k = (j - b0) * bw + (i - a0);
          const sun = Math.min(objSun[k], hillsAll[j * nx + i] / 255);
          data[(j * nx + i) * 2] = Math.round(Math.min(1, Math.max(0, sun)) * 255);
          data[(j * nx + i) * 2 + 1] = Math.round(Math.min(1, Math.max(0, sky[k])) * 255);
        }
      texture.needsUpdate = true;
    }
  };

  yield bakeBox(0, 0, nx, nz, patient);
  const rect = new THREE.Vector4(grid.x0, grid.z0, 1 / (nx * texel), 1 / (nz * texel));
  return {
    grid,
    data,
    texture,
    rect,
    ms: performance.now() - t0,
    at(x, z, out) {
      return sampleShade(data, grid, x, z, out);
    },
    again(x0, z0, x1, z1) {
      const i0 = Math.max(0, Math.floor((x0 - grid.x0) / texel));
      const j0 = Math.max(0, Math.floor((z0 - grid.z0) / texel));
      const i1 = Math.min(nx, Math.ceil((x1 - grid.x0) / texel));
      const j1 = Math.min(nz, Math.ceil((z1 - grid.z0) / texel));
      // Mid-match: the views are drawn now and read back as the graphics chip finishes them, a frame or two on,
      // rather than stopping this frame to wait for everything it had queued (a whole frame's stall on a busy phone).
      if (i1 > i0 && j1 > j0) void bakeBox(i0, j0, i1, j1, true);
    },
    dispose() {
      gone = true;
      texture.dispose();
      geo.dispose();
      depthMat.dispose();
      compare.dispose();
    },
  };
}

/**
 * Mark what the bake sees: every mesh under `root` that casts a shadow and is
 * shown, but nothing under `skip` (things that move, the ground's own tiles,
 * the sea). Returns them, for showing again when a part is baked anew.
 */
export function markCasters(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o) || !o.visible) return;
    if ((o as THREE.Mesh).isMesh && o.castShadow) {
      o.layers.enable(BAKE_LAYER);
      out.push(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return out;
}

/**
 * The ground's material reads the bake: the sun's light is scaled by how
 * much of the sun reaches the square, and the sky's by how open it is. On
 * High, the real-time shadows near you fade into the baked ones (see
 * shade.ts). Chains onto whatever the material already does (wet sand).
 */
export function bakedGround(mat: THREE.Material, bake: Bake): void {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  // FC_GROUND: lit by the sun's real angle, so crests and flanks show (see shade.ts).
  mat.defines = { ...(mat.defines ?? {}), FC_SHADE: "", FC_GROUND: "" };
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    shader.uniforms.uFcBake = { value: bake.texture };
    shader.uniforms.uFcBakeRect = { value: bake.rect };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFcBake;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvFcBake = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFcBake;\nuniform sampler2D uFcBake;\nuniform vec4 uFcBakeRect;")
      .replace(
        "#include <lights_fragment_begin>",
        `vec2 fcShade = texture2D( uFcBake, ( vFcBake - uFcBakeRect.xy ) * uFcBakeRect.zw ).rg;
fcShade.r = smoothstep( ${SHADE_EDGE[0].toFixed(2)}, ${SHADE_EDGE[1].toFixed(2)}, fcShade.r );
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	// The real shadows near you, the baked ones past them.
	fcShadowFar = fcShade.r;
#else
	fcSun = fcShade.r;
#endif
fcAO = fcShade.g;
// Ground in a shadow loses some of the sky's fill too (the thing casting it hides that as well), so shadows read deep and crisp.
fcAO *= 0.6 + 0.4 * fcShade.r;
#include <lights_fragment_begin>`,
      );
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${beforeKey.call(this)}|baked`;
  };
  mat.needsUpdate = true;
}
