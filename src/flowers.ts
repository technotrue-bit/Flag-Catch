/**
 * The flowers in the grass (see world.ts for where they grow): each a thin
 * stem with two leaves at its foot and a head of five petals round a gold
 * eye. One shape for a whole island, drawn in instanced patches; each
 * flower's petals take its own color.
 */
import * as THREE from "three";

/** What each point of a flower is painted: rgb, and how much of it (0 takes the flower's own petal color). */
const FLOWER_PAINT = "aFlower";

/**
 * A flower: a thin stem with two leaves at its foot and a head of five petals
 * round a gold eye, a third of a meter across and as high. The
 * petals take each flower's own color (its instance color); the stem, leaves
 * and eye are painted on. 39 points, two thirds of the old ball's 60.
 */
export function flowerShape(stem: THREE.Color, eye: THREE.Color): THREE.BufferGeometry {
  const pos: number[] = [];
  const paint: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ca: number[], cb: number[], cc: number[]) => {
    pos.push(...a, ...b, ...c);
    paint.push(...ca, ...cb, ...cc);
  };
  const S = [stem.r, stem.g, stem.b, 1];
  const E = [eye.r, eye.g, eye.b, 1];
  const P = [1, 1, 1, 0];
  const top = 0.3;
  // The stem: three thin sides.
  for (let k = 0; k < 3; k++) {
    const a0 = (k / 3) * Math.PI * 2;
    const a1 = ((k + 1) / 3) * Math.PI * 2;
    const b0 = [Math.cos(a0) * 0.016, 0, Math.sin(a0) * 0.016];
    const b1 = [Math.cos(a1) * 0.016, 0, Math.sin(a1) * 0.016];
    const t0 = [Math.cos(a0) * 0.009, top, Math.sin(a0) * 0.009];
    const t1 = [Math.cos(a1) * 0.009, top, Math.sin(a1) * 0.009];
    tri(b0, t1, t0, S, S, S);
    tri(b0, b1, t1, S, S, S);
  }
  // Two leaves at its foot, reaching out and up.
  for (const side of [1, -1]) {
    const tip = [side * 0.13, 0.09, 0.02];
    tri([0, 0.015, -0.035], tip, [0, 0.06, 0.03], S, S, S);
  }
  // Five petals round the eye, cupped a little: gold at the heart, the flower's color at the tips.
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const l = [Math.cos(a - 0.4) * 0.16, top + 0.04, Math.sin(a - 0.4) * 0.16];
    const r = [Math.cos(a + 0.4) * 0.16, top + 0.04, Math.sin(a + 0.4) * 0.16];
    tri([0, top + 0.012, 0], r, l, E, P, P);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute(FLOWER_PAINT, new THREE.Float32BufferAttribute(paint, 4));
  geo.computeVertexNormals();
  return geo;
}

/** The flowers' material: petals in each flower's color, the stem, leaves and eye painted on, seen from both sides. */
export function flowerMaterial(ramp: THREE.Texture): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: ramp, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 ${FLOWER_PAINT};`)
      .replace("#include <color_vertex>", `#include <color_vertex>\n\tvColor.xyz = mix( vColor.xyz, ${FLOWER_PAINT}.rgb, ${FLOWER_PAINT}.a );`);
  };
  mat.customProgramCacheKey = () => "flower";
  return mat;
}
