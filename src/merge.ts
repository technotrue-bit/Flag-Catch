/**
 * Still scenery drawn in fewer pieces. A building, a fairground or a strand
 * of lights is built from dozens of little meshes that never move against
 * each other; each one costs the phone a draw (and the sun's shadow pass
 * another). mergeStatic bakes such pieces, per material, into one mesh in
 * their parent's space, so they look exactly the same but cost one draw.
 *
 * Only plain, opaque, childless, unnamed meshes are merged: transparent ones
 * keep their own back to front sorting, and anything with its own hooks,
 * morphs or skinning is left alone. Hidden meshes are left as they are, so
 * they can still be shown later.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakedToon, paletteColor } from "./models";
import { OCC } from "./occlusion";

const plainHook = THREE.Object3D.prototype.onBeforeRender;
/** How much lighter a bevelled edge is painted than its face, when baked. */
const EDGE_WEAR = 0.22;
const plainAfter = THREE.Object3D.prototype.onAfterRender;

function needsUv(mat: THREE.Material): boolean {
  const m = mat as THREE.Material & Record<string, unknown>;
  return ["map", "alphaMap", "aoMap", "lightMap", "emissiveMap", "bumpMap", "normalMap", "specularMap", "displacementMap"].some((k) => !!m[k]);
}

/** A palette toon still as toon() made it, so the baked one draws it the same. */
function asMade(m: THREE.MeshToonMaterial): boolean {
  return (
    m.side === THREE.FrontSide && m.opacity === 1 && !m.map && !m.alphaMap && m.alphaTest === 0 && m.depthWrite && m.depthTest &&
    m.fog && !m.wireframe && m.emissive.getHex() === 0 && !m.vertexColors && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
  );
}

function mergeable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (Array.isArray(m.material) || m.material.transparent || !m.material.visible || m.children.length || m.name) return false;
  if (m.onBeforeRender !== plainHook || m.onAfterRender !== plainAfter || Object.keys(m.geometry.morphAttributes).length) return false;
  if (m.customDepthMaterial || m.customDistanceMaterial) return false;
  const r = m.geometry.drawRange;
  return r.start === 0 && r.count === Infinity && !!m.geometry.attributes.position;
}

/**
 * Merges the still meshes under `root` (but not under anything in `skip`),
 * per material and shadow setting, into meshes added to `root`. Returns how
 * many draws were saved.
 */
export function mergeStatic(
  root: THREE.Object3D,
  skip: ReadonlySet<THREE.Object3D> = new Set(),
  /** Holiday bulb materials that twinkle each on their own: their pieces are drawn as one (see addBulbs). */
  bulbs: readonly THREE.MeshBasicMaterial[] = [],
): number {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const sets = new Map<string, { mat: THREE.Material; mesh: THREE.Mesh; list: THREE.Mesh[]; bake: boolean; lights: boolean }>();
  const lights = bulbsAlike(bulbs) ? bulbs : [];
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (skip.has(c) || !c.visible) continue;
      // A named piece is one the game looks up to move or hide: leave it, and all it carries, alone.
      if (c.name) continue;
      if (mergeable(c)) {
        // The shared palette toons all draw alike but for their color: one
        // draw for all of them, each piece's color carried by its vertices.
        const bake = !!paletteColor(c.material as THREE.Material) && asMade(c.material as THREE.MeshToonMaterial);
        // The bulbs of every color, likewise: one draw, each piece's bulb picked by its vertices.
        const lit = lights.includes(c.material as THREE.MeshBasicMaterial);
        const mat = bake ? bakedToon() : lit ? bulbMaterial(lights) : (c.material as THREE.Material);
        const key = `${mat.uuid}|${+c.castShadow}${+c.receiveShadow}|${c.renderOrder}|${+c.frustumCulled}|${c.layers.mask}`;
        let s = sets.get(key);
        if (!s) sets.set(key, (s = { mat, mesh: c, list: [], bake, lights: lit }));
        s.list.push(c);
      } else visit(c);
    }
  };
  visit(root);
  let saved = 0;
  const m = new THREE.Matrix4();
  for (const { mat, mesh, list, bake, lights: lit } of sets.values()) {
    if (list.length < 2) continue;
    const keep = ["position", "normal"];
    if (needsUv(mat)) keep.push("uv");
    if (mat.vertexColors && !bake) keep.push("color");
    const usable = list.filter((x) => keep.every((k) => !!x.geometry.attributes[k]));
    if (usable.length < 2) continue;
    // Mixed lists keep their indices: an unindexed piece gets a plain 0, 1, 2... one.
    const indexed = usable.some((x) => !!x.geometry.index);
    const geos = usable.map((x) => {
      let g = x.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
      g.morphAttributes = {};
      g.clearGroups();
      if (indexed && !g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      if (bake) {
        const c = paletteColor(x.material as THREE.Material)!;
        const n = g.attributes.position.count;
        const col = new Float32Array(n * 3);
        // Bevelled edges (see bevelBox) are painted a shade lighter: worn paint.
        const wear = x.geometry.attributes.wear as THREE.BufferAttribute | undefined;
        for (let i = 0; i < n; i++) {
          const lift = wear ? 1 + EDGE_WEAR * wear.getX(i) : 1;
          col[i * 3] = Math.min(1, c.r * lift + (lift - 1) * 0.08);
          col[i * 3 + 1] = Math.min(1, c.g * lift + (lift - 1) * 0.08);
          col[i * 3 + 2] = Math.min(1, c.b * lift + (lift - 1) * 0.08);
        }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      }
      if (lit) {
        const k = lights.indexOf(x.material as THREE.MeshBasicMaterial);
        g.setAttribute("bulb", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1));
      }
      m.multiplyMatrices(toRoot, x.matrixWorld);
      g.applyMatrix4(m);
      // A mirrored piece: put its triangles back the right way round.
      if (m.determinant() < 0) flip(g);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    for (const x of usable) x.parent?.remove(x);
    const one = new THREE.Mesh(merged, mat);
    one.castShadow = mesh.castShadow;
    one.receiveShadow = mesh.receiveShadow;
    one.renderOrder = mesh.renderOrder;
    one.frustumCulled = mesh.frustumCulled;
    one.layers.mask = mesh.layers.mask;
    root.add(one);
    saved += usable.length - 1;
  }
  return saved;
}

function flip(g: THREE.BufferGeometry): void {
  const idx = g.index;
  if (idx) {
    for (let i = 0; i + 2 < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, b);
    }
    return;
  }
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    for (let i = 0; i + 2 < a.count; i += 3) {
      for (let k = 0; k < a.itemSize; k++) {
        const b = a.getComponent(i + 1, k);
        a.setComponent(i + 1, k, a.getComponent(i + 2, k));
        a.setComponent(i + 2, k, b);
      }
    }
  }
}

/**
 * Forest parts (trunk, leaves, top) that would draw alike but for their
 * palette color: fused into one shape that carries each part's color per
 * vertex, so a patch of trees costs one draw for them, not one per part.
 * `look` names the shader a part needs (null: keep it on its own); only
 * parts with the same look and no offset of their own are fused, so every
 * tree stands and sways exactly where it did. Returns the fused groups (a
 * group of one keeps its part as it was: `geo` is null).
 */
export function fuseParts(
  parts: ReadonlyArray<{ geo: THREE.BufferGeometry; mat: THREE.Material; offset: THREE.Matrix4 }>,
  look: (i: number) => string | null,
): Array<{ members: number[]; geo: THREE.BufferGeometry | null; bulbs: boolean }> {
  const id = new THREE.Matrix4();
  const groups = new Map<string, number[]>();
  const out: Array<{ members: number[]; geo: THREE.BufferGeometry | null; bulbs: boolean }> = [];
  parts.forEach((p, i) => {
    const k = look(i);
    // A look starting "bulb" is for plain lights, fused with addBulbs; any other for palette toons.
    const bulbs = !!k && k.startsWith("bulb");
    const fusable = k !== null && (bulbs ? plainBasic(p.mat) : !!paletteColor(p.mat) && asMade(p.mat as THREE.MeshToonMaterial)) && p.offset.equals(id);
    if (!fusable || !p.geo.attributes.position || !p.geo.attributes.normal) {
      out.push({ members: [i], geo: null, bulbs: false });
      return;
    }
    let g = groups.get(k);
    if (!g) {
      groups.set(k, (g = []));
      out.push({ members: g, geo: null, bulbs });
    }
    g.push(i);
  });
  for (const o of out) {
    if (o.members.length < 2 || (o.bulbs && !bulbsAlike(o.members.map((i) => parts[i].mat)))) {
      for (const i of o.members.splice(1)) out.push({ members: [i], geo: null, bulbs: false });
      o.bulbs = false;
      continue;
    }
    const indexed = o.members.some((i) => !!parts[i].geo.index);
    const geos = o.members.map((i, slot) => {
      const g = new THREE.BufferGeometry();
      const src = parts[i].geo;
      g.setAttribute("position", src.attributes.position.clone());
      g.setAttribute("normal", src.attributes.normal.clone());
      if (src.index) g.setIndex(src.index.clone());
      else if (indexed) g.setIndex([...Array(src.attributes.position.count).keys()]);
      const n = src.attributes.position.count;
      if (o.bulbs) {
        g.setAttribute("bulb", new THREE.BufferAttribute(new Float32Array(n).fill(slot), 1));
        return g;
      }
      const c = paletteColor(parts[i].mat)!;
      const col = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        col[v * 3] = c.r;
        col[v * 3 + 1] = c.g;
        col[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      // Each part's own shade comes along (see occlusion.ts), open where it had none.
      const occ = src.attributes[OCC] as THREE.BufferAttribute | undefined;
      g.setAttribute(OCC, occ ? occ.clone() : new THREE.BufferAttribute(new Uint8Array(n).fill(255), 1, true));
      return g;
    });
    o.geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!o.geo) {
      // Couldn't fuse: every part keeps its own draw.
      const members = o.members.splice(1);
      for (const i of members) out.push({ members: [i], geo: null, bulbs: false });
      o.bulbs = false;
    }
  }
  return out;
}

/** Plain bulb materials: opaque, untextured basics alike in everything but color. */
function plainBasic(m: THREE.Material): m is THREE.MeshBasicMaterial {
  const b = m as THREE.MeshBasicMaterial;
  return (
    !!b.isMeshBasicMaterial && !b.transparent && b.opacity === 1 && !b.map && !b.alphaMap && !b.envMap && !b.lightMap && !b.aoMap &&
    !b.specularMap && !b.vertexColors && b.alphaTest === 0 && !b.wireframe && b.visible
  );
}
function basicAlike(a: THREE.MeshBasicMaterial, b: THREE.MeshBasicMaterial): boolean {
  return (
    a.side === b.side && a.fog === b.fog && a.depthWrite === b.depthWrite && a.depthTest === b.depthTest && a.toneMapped === b.toneMapped &&
    a.blending === b.blending && a.colorWrite === b.colorWrite && a.polygonOffset === b.polygonOffset &&
    a.onBeforeCompile === b.onBeforeCompile
  );
}

/**
 * Teaches `mat` to draw each vertex in the live color of one of `lights`,
 * picked by the vertex's `bulb` attribute, so lights of several colors
 * (each twinkling on its own beat) draw as one. The color is read straight
 * from the same numbers the separate materials had, so it looks the same.
 */
export function addBulbs(mat: THREE.MeshBasicMaterial, lights: readonly THREE.MeshBasicMaterial[]): THREE.MeshBasicMaterial {
  const colors = lights.map((l) => l.color);
  const before = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uBulbs = { value: colors };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float bulb;\nflat varying int vBulb;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBulb = int(bulb + 0.5);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uBulbs[${colors.length}];\nflat varying int vBulb;`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( uBulbs[ vBulb ], opacity );");
  };
  mat.customProgramCacheKey = () => `${key()}|bulbs${colors.length}`;
  return mat;
}

const bulbMats = new WeakMap<readonly THREE.MeshBasicMaterial[], THREE.MeshBasicMaterial>();
/** One shared material for a set of bulb colors (see addBulbs). */
export function bulbMaterial(lights: readonly THREE.MeshBasicMaterial[]): THREE.MeshBasicMaterial {
  let m = bulbMats.get(lights);
  if (!m) bulbMats.set(lights, (m = addBulbs(lights[0].clone(), lights)));
  return m;
}

/** Whether `lights` can share one bulb material: plain basics alike but for color. */
export function bulbsAlike(lights: readonly THREE.Material[]): lights is THREE.MeshBasicMaterial[] {
  if (lights.length < 2 || !lights.every(plainBasic)) return false;
  const first = lights[0] as THREE.MeshBasicMaterial;
  return lights.every((l) => basicAlike(first, l as THREE.MeshBasicMaterial));
}
