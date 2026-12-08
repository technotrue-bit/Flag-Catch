/**
 * The globe: the island is drawn as if it sat on a small round planet. Every
 * point dips below the flat ground by BEND times the square of its distance
 * from the camera, so the land rolls gently away and a horizon forms a
 * hundred meters or so out, the way it would on a toy world.
 *
 * That horizon is what makes crowds cheap: anything wholly beyond it can't
 * be seen, so it isn't drawn at all (see `overHorizon`).
 *
 * The dip is done in one place for every material, three.js's shared
 * `project_vertex` step, so nothing needs its own shader. It only moves where
 * things are drawn, never where they are: lighting, shadows and the game all
 * still work on the flat island. The sun's shadow pass (the depth shaders,
 * marked with FLAT_PASS) is left flat on purpose, so shadows still line up:
 * each point looks up its shadow from its flat position.
 *
 * Pure apart from the shader patch, so the tests can run the sums.
 */
import * as THREE from "three";

/** How sharply the world curves away: meters of dip per meter squared of distance. */
export const BEND = 0.0015;

/** How far below the flat ground a point this far from the camera is drawn. */
export function dip(dx: number, dz: number): number {
  return BEND * (dx * dx + dz * dz);
}

/**
 * True when something whose top is at height `top`, `d` meters out across
 * the ground, is hidden below the horizon seen from an eye at height `eyeY`.
 *
 * The horizon worked out here is the one the sea would make (the lowest
 * ground there is). Real land stands higher and hides more, so this never
 * hides anything that could have been seen.
 */
export function overHorizon(eyeY: number, d: number, top: number, sea = 0): boolean {
  const h = Math.max(0.5, eyeY - sea);
  // Nothing nearer than the horizon itself is behind it.
  if (d * d <= h / BEND) return false;
  // How far below level the horizon is seen, against how far the top is.
  const horizon = -2 * Math.sqrt(h * BEND);
  const seen = (top - eyeY - BEND * d * d) / d;
  return seen < horizon - 0.004;
}

/**
 * How far to sink a pin at height `y`, `d` meters out: with the globe like
 * everything else, but never below the horizon line, so the pin over a flag
 * past the horizon rides along it and still shows which way to go.
 */
export function pinDip(eyeY: number, d: number, y: number, sea = 0): number {
  const h = Math.max(0.5, eyeY - sea);
  const atHorizon = y - eyeY + 2 * Math.sqrt(h * BEND) * d;
  return Math.max(0, Math.min(BEND * d * d, atHorizon));
}

/**
 * Defined at the top of the depth shaders the sun's shadow pass draws with,
 * so that pass skips the bend. three.js's own DEPTH_PACKING can't be used for
 * this: it is defined for the fragment shader only, so keyed to it the
 * vertex shader bent the shadow pass too, sinking every shadow caster one to
 * ten meters into the ground, out of its own shadow's way.
 */
export const FLAT_PASS = "FC_FLAT_PASS";

let patched = false;
/** Bend every material. Called once, before anything is drawn. */
export function curveTheWorld(): void {
  if (patched) return;
  patched = true;
  // The depth shaders: the sun's shadow pass, and the baked shade's views of the island (see bake.ts).
  for (const lib of [THREE.ShaderLib.depth, THREE.ShaderLib.distance]) lib.vertexShader = `#define ${FLAT_PASS}\n${lib.vertexShader}`;
  THREE.ShaderChunk.project_vertex = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
#ifdef ${FLAT_PASS}
	// The sun's shadow pass stays flat, so shadows line up with the flat lookup.
	mvPosition = modelViewMatrix * mvPosition;
#else
	{
		// The globe: dip by the square of the distance from the camera.
		vec2 globeD = ( modelMatrix * mvPosition ).xz - cameraPosition.xz;
		mvPosition = modelViewMatrix * mvPosition;
		mvPosition.xyz -= ( viewMatrix * vec4( 0.0, ${BEND.toFixed(6)} * dot( globeD, globeD ), 0.0, 0.0 ) ).xyz;
	}
#endif
gl_Position = projectionMatrix * mvPosition;
`;
}

/**
 * Culling that knows about the bend.
 *
 * three.js decides what to draw from each mesh's flat bounding sphere, but the
 * shader above draws every point lower by `dip`. Far props whose flat sphere
 * still touches the view are often drawn entirely below the bottom of the
 * screen, and three.js submits them anyway. This adds a second check, run only
 * for the main pass and only after three.js has already said "draw": the
 * mesh's bounding box (from the same sphere three.js uses), lowered the way the shader lowers it (from the least to the most
 * dip across the box), must still touch the camera's view. If it doesn't, none
 * of its triangles can reach the screen, so it is skipped.
 *
 * It only ever removes draws that three.js would make and that would land
 * nowhere, so what is drawn on screen is unchanged. Shadows are untouched: the
 * sun's pass uses its own frustum and never sees this check.
 */
const bentBox = new THREE.Box3();
const worldBox = new THREE.Box3();
const sphere = new THREE.Sphere();
const eye = new THREE.Vector3();
/** Extra room around each box, in meters, so float rounding on the GPU can never matter. */
const SLACK = 0.5;
let mainFrustum: THREE.Frustum | null = null;
let armed = false;
/** Per main pass: meshes checked and meshes skipped by the bent test. */
export const bentCull = { checked: 0, skipped: 0 };

/**
 * The box `box` (in world space) is drawn within, once the globe has lowered
 * it as seen from a camera at `camX, camZ`. Writes into and returns `out`.
 */
export function bentBounds(box: THREE.Box3, camX: number, camZ: number, out: THREE.Box3): THREE.Box3 {
  const x0 = box.min.x - camX;
  const x1 = box.max.x - camX;
  const z0 = box.min.z - camZ;
  const z1 = box.max.z - camZ;
  const nx = x0 > 0 ? x0 : x1 < 0 ? -x1 : 0;
  const nz = z0 > 0 ? z0 : z1 < 0 ? -z1 : 0;
  const fx = Math.max(-x0, x1);
  const fz = Math.max(-z0, z1);
  out.min.set(box.min.x, box.min.y - BEND * (fx * fx + fz * fz), box.min.z);
  out.max.set(box.max.x, box.max.y - BEND * (nx * nx + nz * nz), box.max.z);
  return out;
}

function hasKeys(obj: Record<string, unknown>): boolean {
  for (const _ in obj) return true;
  return false;
}

/** Meshes drawn with three.js's own vertex path and nothing else, so the bend is the only thing that moves them. */
function plainBend(object: THREE.Object3D): object is THREE.Mesh {
  const mesh = object as THREE.Mesh;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as unknown as { isBatchedMesh?: boolean }).isBatchedMesh) return false;
  const geo = mesh.geometry;
  if (!geo || hasKeys(geo.morphAttributes)) return false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m || (m as THREE.ShaderMaterial).isShaderMaterial || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    if ((m as THREE.MeshStandardMaterial).displacementMap) return false;
  }
  return true;
}

let installed = false;
/** Turn on bent culling for draws of `scene`. Called once, after curveTheWorld. */
export function cullTheBend(scene: THREE.Scene): void {
  if (installed) return;
  installed = true;
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Scene["onBeforeRender"]>) {
    before.apply(this, args);
    const camera = args[2];
    eye.setFromMatrixPosition(camera.matrixWorld);
    bentCull.checked = 0;
    bentCull.skipped = 0;
    // The next frustum three.js fills in is this pass's own view.
    mainFrustum = null;
    armed = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true;
  };
  const setFrom = THREE.Frustum.prototype.setFromProjectionMatrix;
  THREE.Frustum.prototype.setFromProjectionMatrix = function (this: THREE.Frustum, ...args: Parameters<typeof setFrom>) {
    const out = setFrom.apply(this, args);
    if (armed) {
      armed = false;
      mainFrustum = this;
    }
    return out;
  };
  const intersects = THREE.Frustum.prototype.intersectsObject;
  THREE.Frustum.prototype.intersectsObject = function (this: THREE.Frustum, object: THREE.Object3D) {
    const hit = intersects.call(this, object);
    if (!hit || this !== mainFrustum || !plainBend(object)) return hit;
    // The same sphere three.js just tested (its own check computed it if missing), so
    // anything that keeps three.js's culling right keeps this right too.
    sphere.copy(object.geometry.boundingSphere!).applyMatrix4(object.matrixWorld);
    worldBox.min.set(sphere.center.x - sphere.radius, sphere.center.y - sphere.radius, sphere.center.z - sphere.radius);
    worldBox.max.set(sphere.center.x + sphere.radius, sphere.center.y + sphere.radius, sphere.center.z + sphere.radius);
    worldBox.expandByScalar(SLACK);
    bentCull.checked++;
    if (this.intersectsBox(bentBounds(worldBox, eye.x, eye.z, bentBox))) return true;
    bentCull.skipped++;
    return false;
  };
}

