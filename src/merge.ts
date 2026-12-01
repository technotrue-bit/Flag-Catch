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

const plainHook = THREE.Object3D.prototype.onBeforeRender;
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
export function mergeStatic(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D> = new Set()): number {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const sets = new Map<string, { mat: THREE.Material; mesh: THREE.Mesh; list: THREE.Mesh[]; bake: boolean }>();
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (skip.has(c) || !c.visible) continue;
      // A named piece is one the game looks up to move or hide: leave it, and all it carries, alone.
      if (c.name) continue;
      if (mergeable(c)) {
        // The shared palette toons all draw alike but for their color: one
        // draw for all of them, each piece's color carried by its vertices.
        const bake = !!paletteColor(c.material as THREE.Material) && asMade(c.material as THREE.MeshToonMaterial);
        const mat = bake ? bakedToon() : (c.material as THREE.Material);
        const key = `${mat.uuid}|${+c.castShadow}${+c.receiveShadow}|${c.renderOrder}|${+c.frustumCulled}|${c.layers.mask}`;
        let s = sets.get(key);
        if (!s) sets.set(key, (s = { mat, mesh: c, list: [], bake }));
        s.list.push(c);
      } else visit(c);
    }
  };
  visit(root);
  let saved = 0;
  const m = new THREE.Matrix4();
  for (const { mat, mesh, list, bake } of sets.values()) {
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
        for (let i = 0; i < n; i++) {
          col[i * 3] = c.r;
          col[i * 3 + 1] = c.g;
          col[i * 3 + 2] = c.b;
        }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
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
