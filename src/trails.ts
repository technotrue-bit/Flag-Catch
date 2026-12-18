/**
 * Worn trails: the dirt paths the animals have worn from each base to its
 * bridges, and across the middle island from bridge to bridge, on the
 * islands that have no roads of their own. They lead the eye from home to
 * the fight and break up the open grass.
 *
 * Only drawn: the ground is painted with them (see groundpaint.ts and
 * world.ts), and trees, flowers and grass tufts keep off them. Nothing in
 * the match knows they're there.
 *
 * Pure, so the tests can run the sums.
 */

/** One trail: its center line as x, z pairs, how wide it is, and the box round it. */
export interface Trail {
  pts: Float32Array;
  /** Half the trail's width, in meters. */
  half: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Points along a trail's center line. */
const STEPS = 28;

function bezier(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, half: number, pad: number): Trail {
  const pts = new Float32Array((STEPS + 1) * 2);
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const u = 1 - t;
    const x = u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx;
    const z = u * u * u * az + 3 * u * u * t * bz + 3 * u * t * t * cz + t * t * t * dz;
    pts[i * 2] = x;
    pts[i * 2 + 1] = z;
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  return { pts, half, x0: x0 - half - pad, z0: z0 - half - pad, x1: x1 + half + pad, z1: z1 + half + pad };
}

/** How far past its edge a trail's box reaches: the worn rim round it, and room for the paint's wobble. */
export const TRAIL_PAD = 4;

/**
 * The trails of an island: from each base (`bases`, main bases only) out to
 * the land end of each bridge at `bridges` (world x), and across the middle
 * from each bridge's far end to the matching one across, bowed in toward the
 * middle. `edge` is the channels' center line (|z|) and `reach` how far each
 * bridge runs either side of it. `scale` widens the trails on bigger maps.
 */
export function trailsFor(bases: ReadonlyArray<{ x: number; z: number }>, bridges: readonly number[], edge: number, reach: number, scale = 1): Trail[] {
  const out: Trail[] = [];
  if (!bridges.length) return out;
  const half = 1.25 * Math.sqrt(scale / 1.5);
  for (const b of bases) {
    const s = Math.sign(b.z) || 1;
    for (const bx of bridges) {
      // From the base out to where the bridge meets the land, in a lazy S.
      const ez = s * (edge + reach);
      const dz = ez - b.z;
      out.push(bezier(b.x, b.z, b.x + (bx - b.x) * 0.08, b.z + dz * 0.38, bx + (bx - b.x) * 0.22, b.z + dz * 0.64, bx, ez, half, TRAIL_PAD));
    }
  }
  for (const bx of bridges) {
    // Across the middle, bowed in toward the center.
    const z = edge - reach;
    out.push(bezier(bx, z, bx * 0.5, z * 0.5, bx * 0.5, -z * 0.5, bx, -z, half, TRAIL_PAD));
  }
  return out;
}

/**
 * How far (x, z) is from the nearest trail's edge, in meters: below 0 on a
 * trail, Infinity when no trail's box holds the point.
 */
export function trailGap(trails: readonly Trail[], x: number, z: number): number {
  let best = Infinity;
  for (const t of trails) {
    if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1) continue;
    const p = t.pts;
    let d2 = Infinity;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i];
      const az = p[i + 1];
      const vx = p[i + 2] - ax;
      const vz = p[i + 3] - az;
      const len2 = vx * vx + vz * vz;
      let k = len2 > 0 ? ((x - ax) * vx + (z - az) * vz) / len2 : 0;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const ex = ax + vx * k - x;
      const ez = az + vz * k - z;
      const e2 = ex * ex + ez * ez;
      if (e2 < d2) d2 = e2;
    }
    best = Math.min(best, Math.sqrt(d2) - t.half);
  }
  return best;
}

/**
 * The trail's paint weight at a point a gap `gap` from its edge (see
 * trailGap): 1 well inside, exactly 0.5 on the edge, 0 a trail's width out.
 * Kept to a straight ramp so the ground's 1 m grid carries it smoothly and
 * the shader can cut a crisp, wobbly edge at 0.5.
 */
export function trailWeight(gap: number, half: number): number {
  if (!Number.isFinite(gap)) return 0;
  const w = 0.5 - gap / (2.5 * half);
  return w < 0 ? 0 : w > 1 ? 1 : w;
}
