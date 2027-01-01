/**
 * Shader warm-up without the giant frame.
 *
 * warmShaders (main.ts) draws once with hidden, off-screen and shadowless things switched on, so every shader is
 * built before a match needs it. Switching on *everything* meant one frame drew the whole island: in 128v128
 * Conquest about 8,600 draws and 13 million triangles (a normal frame is ~380 draws and ~1 million). An iPhone's GPU
 * gives up on a frame that big and Safari drops the page, which is what restarting a match did.
 *
 * A shader depends on the kind of thing drawn and its material's settings, not on which copy it is: 256 lions with
 * their own copies of the same materials share their shaders. So only the first thing of each kind is switched on.
 * The key below is a cautious stand-in for three.js's own program key: two things share a key only when they'd
 * share their shaders, so the worst a missed case costs is one shader built mid match, never a crash.
 */
import * as THREE from "three";
import type { Steps } from "./slices";

const MAPS = [
  "map",
  "alphaMap",
  "aoMap",
  "bumpMap",
  "normalMap",
  "displacementMap",
  "emissiveMap",
  "envMap",
  "lightMap",
  "gradientMap",
  "matcap",
  "metalnessMap",
  "roughnessMap",
  "specularMap",
  "clearcoatMap",
  "transmissionMap",
] as const;

function materialKey(m: THREE.Material): string {
  const r = m as unknown as Record<string, unknown>;
  const maps = MAPS.filter((k) => r[k]).join(",");
  const defines = m.defines ? JSON.stringify(m.defines) : "";
  const shader = (m as THREE.ShaderMaterial).isShaderMaterial ? m.uuid : "";
  return [
    m.type,
    m.name,
    shader,
    m.customProgramCacheKey(),
    defines,
    maps,
    m.vertexColors ? 1 : 0,
    m.transparent ? 1 : 0,
    m.alphaTest > 0 ? 1 : 0,
    m.side,
    (r.fog as boolean | undefined) ? 1 : 0,
    (r.flatShading as boolean | undefined) ? 1 : 0,
    (r.sizeAttenuation as boolean | undefined) ? 1 : 0,
    (r.wireframe as boolean | undefined) ? 1 : 0,
    m.premultipliedAlpha ? 1 : 0,
    m.dithering ? 1 : 0,
  ].join("|");
}

/**
 * The shaders `o` needs, as one string; null for things that draw nothing themselves (groups, bones). Shadow casting
 * is in the key because the shadow pass builds shaders of its own.
 */
export function shaderKey(o: THREE.Object3D, castShadow = o.castShadow): string | null {
  const mesh = o as THREE.Mesh;
  const kind = (o as THREE.InstancedMesh).isInstancedMesh
    ? "inst"
    : (o as THREE.SkinnedMesh).isSkinnedMesh
      ? "skin"
      : (o as THREE.BatchedMesh).isBatchedMesh
        ? "batch"
        : (o as THREE.Points).isPoints
          ? "points"
          : (o as THREE.LineSegments).isLineSegments
            ? "lines"
            : (o as THREE.Line).isLine
              ? "line"
              : (o as THREE.Sprite).isSprite
                ? "sprite"
                : mesh.isMesh
                  ? "mesh"
                  : null;
  if (!kind) return null;
  const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
  if (!mats.length) return null;
  const geo = mesh.geometry as THREE.BufferGeometry | undefined;
  const attrs = geo ? Object.keys(geo.attributes).sort().join(",") : "";
  const morphs = geo ? Object.keys(geo.morphAttributes).sort().join(",") : "";
  const colors = (o as THREE.InstancedMesh).instanceColor ? "ic" : "";
  return [kind, attrs, morphs, colors, castShadow ? "cast" : "", o.receiveShadow ? "recv" : "", ...mats.map(materialKey)].join("#");
}

/** What `warmUp` changed, so `restore` can put it back. */
export interface WarmUndo {
  hidden: THREE.Object3D[];
  culled: THREE.Object3D[];
  empty: THREE.InstancedMesh[];
  dark: THREE.Object3D[];
  /** Repeats of a kind already warmed, hidden for the draw. */
  spare: THREE.Object3D[];
}

/** Switches `o` on for a warm-up draw: shown (with its parents), not culled, not an empty list, and casting a shadow. */
function bringOut(o: THREE.Object3D, undo: WarmUndo): void {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (p.visible) continue;
    p.visible = true;
    undo.hidden.push(p);
  }
  if (o.frustumCulled) {
    o.frustumCulled = false;
    undo.culled.push(o);
  }
  const inst = o as THREE.InstancedMesh;
  if (inst.isInstancedMesh && inst.count === 0) {
    inst.count = 1;
    undo.empty.push(inst);
  }
  if (!o.castShadow) {
    o.castShadow = true;
    undo.dark.push(o);
  }
}

/**
 * Sets the scene up for one draw of the first thing of each shader kind: shown (with its parents), not culled, an
 * empty instance list given one instance, and casting a shadow. Later things of a kind already met are hidden. Every call starts afresh:
 * three.js frees a shader once no material uses it, so a rebuilt island may need ones warmed before. Call `restore`
 * right after the draw.
 */
export function warmUp(root: THREE.Object3D): WarmUndo {
  const keys = new Set<string>();
  const undo: WarmUndo = { hidden: [], culled: [], empty: [], dark: [], spare: [] };
  const visit = (o: THREE.Object3D) => {
    // Plain draw and shadow draw both count: either may be the one a match first needs.
    const lit = shaderKey(o, false);
    if (lit) {
      const shade = shaderKey(o, true)!;
      const wantLit = !keys.has(lit);
      const wantShade = !keys.has(shade);
      if (wantLit || wantShade) {
        keys.add(lit);
        keys.add(shade);
        bringOut(o, undo);
      } else if (o.visible && !o.children.length) {
        // A repeat adds nothing but work: a just-built crowd at a base in view would draw every animal in full.
        o.visible = false;
        undo.spare.push(o);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return undo;
}

export function restore(undo: WarmUndo): void {
  for (const o of undo.hidden) o.visible = false;
  for (const o of undo.culled) o.frustumCulled = true;
  for (const o of undo.empty) o.count = 0;
  for (const o of undo.dark) o.castShadow = false;
  for (const o of undo.spare) o.visible = true;
}

/** The first thing of each shader kind under `root` that isn't in `met` yet (which it's added to). */
export function newKinds(root: THREE.Object3D, met: Set<string>): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    const lit = shaderKey(o, false);
    if (!lit || met.has(lit)) return;
    met.add(lit);
    out.push(o);
  });
  return out;
}

/** How many kinds one warm-up draw takes when the work is spread out: each may have a shader to wait for. */
const A_DRAW = 2;
/** And how many things whose shaders are built by then: each may still have its shape and pictures to send over. */
const A_LOAD = 16;

/**
 * The warm-up spread out (see slices.ts), for when the game opens: the same kinds as `warmUp`, a couple a draw, with
 * everything else under `root` left out of it, and then the rest of what shows, a handful a draw, so the first full one
 * has nothing left to send to the graphics chip. Nothing else may draw `root` until it's done. `compile` starts a
 * thing's shaders building and `ready` says they have, so the page isn't held up while the graphics chip builds them.
 */
export function* warmSteps(root: THREE.Object3D, draw: () => void, compile: (o: THREE.Object3D) => void, ready: () => Promise<unknown>): Steps<void> {
  const kinds = newKinds(root, new Set());
  yield;
  for (const o of kinds) {
    compile(o);
    yield;
  }
  yield ready();
  const warm = new Set(kinds);
  const rest: THREE.Object3D[] = [];
  root.traverseVisible((o) => {
    if (!warm.has(o) && shaderKey(o) !== null) rest.push(o);
  });
  const masks = new Map<THREE.Object3D, number>();
  root.traverse((o) => {
    // (The lights stay: what a shader is made for depends on them.)
    if (o === root || (o as THREE.Light).isLight) return;
    masks.set(o, o.layers.mask);
    o.layers.mask = 0;
  });
  try {
    for (let i = 0; i < kinds.length; i += A_DRAW) {
      const some = kinds.slice(i, i + A_DRAW);
      const undo: WarmUndo = { hidden: [], culled: [], empty: [], dark: [], spare: [] };
      for (const o of some) {
        o.layers.mask = 1;
        bringOut(o, undo);
      }
      try {
        draw();
      } finally {
        restore(undo);
        for (const o of some) o.layers.mask = 0;
      }
      yield;
    }
    for (let i = 0; i < rest.length; i += A_LOAD) {
      const some = rest.slice(i, i + A_LOAD);
      for (const o of some) o.layers.mask = masks.get(o)!;
      draw();
      for (const o of some) o.layers.mask = 0;
      yield;
    }
  } finally {
    for (const [o, mask] of masks) o.layers.mask = mask;
  }
}
