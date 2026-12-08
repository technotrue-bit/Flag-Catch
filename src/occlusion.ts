/**
 * Props with their own shade, worked out once when the island is built.
 *
 * - How open to the sky each point of a tree, rock or wall is, kept on its
 *   vertices (a byte each) and scaling the sky's fill there (fcAO, see
 *   shade.ts): the foot of a trunk, a rock or a wall, down in the corner the
 *   ground makes with it, and the underside and the inner creases of a
 *   tree's crown, which the rest of the crown hides from the sky. The sun's
 *   light is left as it is: it comes from one way, and the shadows (baked or
 *   real) already take it away where it's hidden.
 * - A crown's normals bent part way toward pointing out from its middle, so
 *   its leaf balls light as one big ball, lit on top and on the sun's side
 *   and dark beneath, while each keeps its own facets.
 *
 * Pure but for the material hook, so the tests can run the sums.
 */
import * as THREE from "three";

/** The attribute holding a vertex's openness to the sky, 0 to 1. */
export const OCC = "aOcc";

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * How open the sky is to a surface `h` meters up from the ground, facing
 * `ny` up (1) or down (-1): half hidden at the foot of a wall, open from
 * about a meter up. A face that looks up at the sky is open however low
 * it is (the top of a step), and one that looks down at the ground there
 * is hidden a little more.
 */
export function footOpen(h: number, ny: number): number {
  const foot = 0.55 + 0.45 * smooth(0, 1.1, h);
  const up = smooth(0.45, 0.9, ny);
  return foot + (1 - foot) * up - (1 - foot) * 0.3 * smooth(0, -0.8, ny);
}

/** Store `open(position, normal)` (0 to 1) as each vertex's openness. */
export function setOpenness(geo: THREE.BufferGeometry, open: (p: THREE.Vector3, n: THREE.Vector3, i: number) => number): void {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const n = pos.count;
  const out = new Uint8Array(n);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    if (nor) q.fromBufferAttribute(nor, i);
    out[i] = Math.round(Math.min(1, Math.max(0, open(p, q, i))) * 255);
  }
  geo.setAttribute(OCC, new THREE.BufferAttribute(out, 1, true));
}

/**
 * A prop that stands on the ground at its lowest point, its own height up
 * (a rock, a crystal, a bone): its foot shade, for a prop about `tall`
 * meters high.
 */
export function standingShade(geo: THREE.BufferGeometry, tall: number): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const span = Math.max(1e-6, box.max.y - box.min.y);
  setOpenness(geo, (p, n) => footOpen(((p.y - box.min.y) / span) * tall, n.y));
}

/**
 * A part of something whose own origin is on the ground (a tree's trunk):
 * its foot shade, positions taken through `offset` (where the part sits in
 * the whole), and all of it `under` as open (a trunk under its crown).
 */
export function groundShade(geo: THREE.BufferGeometry, offset: THREE.Matrix4 | null, under = 1): void {
  const at = new THREE.Vector3();
  const normal = offset ? new THREE.Matrix3().getNormalMatrix(offset) : null;
  const up = new THREE.Vector3();
  setOpenness(geo, (p, n) => {
    at.copy(p);
    up.copy(n);
    if (offset) {
      at.applyMatrix4(offset);
      up.applyMatrix3(normal!).normalize();
    }
    return footOpen(at.y, up.y) * under;
  });
}

/**
 * A tree's crown, from its leafy parts (in the tree's own space): their
 * normals bent toward pointing out from the crown's middle by `bend`, and
 * their openness, lowest on the underside and in the creases deep inside.
 * Returns the crown's middle and reach.
 */
export function crownShade(geos: readonly THREE.BufferGeometry[], bend: number): { center: THREE.Vector3; radius: number } {
  const box = new THREE.Box3();
  for (const g of geos) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  const center = box.getCenter(new THREE.Vector3());
  // Squashed to the crown's shape, so a wide crown's sides still face out.
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(1e-3, 1e-3, 1e-3));
  let radius = 0;
  const p = new THREE.Vector3();
  for (const g of geos) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) radius = Math.max(radius, p.fromBufferAttribute(pos, i).sub(center).divide(half).length());
  }
  const out = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const g of geos) {
    const pos = g.attributes.position;
    const nor = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      out.fromBufferAttribute(pos, i).sub(center).divide(half).normalize();
      n.fromBufferAttribute(nor, i).lerp(out, bend).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    nor.needsUpdate = true;
    setOpenness(g, (q) => {
      const t = (q.y - box.min.y) / (2 * half.y);
      const r = p.copy(q).sub(center).divide(half).length() / Math.max(1e-6, radius);
      return (0.6 + 0.4 * smooth(0.05, 0.75, t)) * (0.7 + 0.3 * smooth(0.45, 0.9, r));
    });
  }
  return { center, radius };
}

/** The same shape, wide open everywhere (for a part drawn alongside shaded ones). */
export function openEverywhere(geo: THREE.BufferGeometry): void {
  geo.setAttribute(OCC, new THREE.BufferAttribute(new Uint8Array(geo.attributes.position.count).fill(255), 1, true));
}

/**
 * Teach `mat` to read its shapes' openness: the sky's fill is scaled by it.
 * Every shape drawn with it must carry OCC. Chains onto what the material
 * already does, and keeps it apart in three.js's program cache.
 */
export function readsOpenness<T extends THREE.Material>(mat: T): T {
  const before = mat.onBeforeCompile;
  const beforeKey = mat.customProgramCacheKey;
  const ownKey = beforeKey !== THREE.Material.prototype.customProgramCacheKey;
  mat.defines = { ...(mat.defines ?? {}), FC_SHADE: "" };
  mat.onBeforeCompile = function (this: THREE.Material, shader, r) {
    before.call(this, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float ${OCC};\nvarying float vFcOcc;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvFcOcc = ${OCC};`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFcOcc;")
      .replace("#include <lights_fragment_begin>", "fcAO *= vFcOcc;\n#include <lights_fragment_begin>");
  };
  mat.customProgramCacheKey = function (this: THREE.Material) {
    return `${ownKey ? beforeKey.call(this) : before.toString()}|occ`;
  };
  mat.needsUpdate = true;
  return mat;
}
