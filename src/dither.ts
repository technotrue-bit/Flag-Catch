/**
 * See-through by leaving pixels out, not by blending. A fading tree or
 * banner drops a share of its pixels in a fine fixed pattern (a 4 x 4
 * Bayer grid) instead of being mixed over what's behind it. It still writes
 * depth and draws with the solid scene, so nothing needs sorting back to
 * front, nothing behind it shows through wrongly, and on a phone's GPU it
 * costs no blending. At a phone's pixel density the pattern reads as a
 * soft fade.
 *
 * This works the same with or without multisampling, which alpha to coverage
 * (the GPU's own version of the trick) does not: there it only has as many
 * steps as the target has samples, two on High.
 */

/** GLSL: true when a pixel at `frag` (gl_FragCoord.xy) should be left out at coverage `a` (0..1). */
export const DITHER_GLSL = /* glsl */ `
bool ditherOut(vec2 frag, float a) {
  ivec2 p = ivec2(mod(frag, 4.0));
  int i = p.x + p.y * 4;
  // The 4 x 4 Bayer order: each step lights one more pixel, spread evenly.
  float b;
  if (i == 0) b = 0.0; else if (i == 1) b = 8.0; else if (i == 2) b = 2.0; else if (i == 3) b = 10.0;
  else if (i == 4) b = 12.0; else if (i == 5) b = 4.0; else if (i == 6) b = 14.0; else if (i == 7) b = 6.0;
  else if (i == 8) b = 3.0; else if (i == 9) b = 11.0; else if (i == 10) b = 1.0; else if (i == 11) b = 9.0;
  else if (i == 12) b = 15.0; else if (i == 13) b = 7.0; else if (i == 14) b = 13.0; else b = 5.0;
  return a < (b + 0.5) / 16.0;
}
`;

/** The same pattern on the CPU, for the tests. */
export function ditherKept(x: number, y: number, a: number): boolean {
  const order = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const b = order[(Math.floor(x) % 4) + (Math.floor(y) % 4) * 4];
  return !(a < (b + 0.5) / 16);
}

/**
 * Make `mat` fade by its opacity through the pattern instead of blending: it
 * becomes opaque and writes depth, and `mat.opacity` (0..1) is how many of
 * its pixels are kept. Chains any onBeforeCompile it already had.
 */
export function ditherByOpacity<T extends THREE_Material>(mat: T): T {
  mat.transparent = false;
  mat.depthWrite = true;
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${DITHER_GLSL}`)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nif (ditherOut(gl_FragCoord.xy, diffuseColor.a)) discard;\ndiffuseColor.a = 1.0;",
      );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|dither`;
  return mat;
}

type THREE_Material = import("three").Material;
