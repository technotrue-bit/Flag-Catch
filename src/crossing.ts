/**
 * How a CPU finds its way over Harbor City's channels as the tide stands: the quickest of the ways it knows, by how
 * fast it goes on land and in water. Wheels go over a sandbar while it's dry, round the end of a channel, or swim for
 * it when that's still quicker; swimmers go by the channel. It reckons with the sea as it will be when it gets there,
 * so it doesn't set out for a sandbar that's about to go under.
 *
 * The ways run between a few marks (channels.ts). The times between them are worked out once, for each pair of speeds
 * and each tide; a CPU only has to price its way to the first mark and from the last.
 */
import { BAR, channelMarks } from "./channels";
import type { TerrainField } from "./field";
import { nextTurn, tideLevel } from "./tide";

/** The ground is looked at this often along a way (m). */
const STRIDE = 5;
/** Swimming, at the depths of the channels, against an animal's best (see waterDepthFactor in sim.ts). */
const DEEP_PACE = 0.83;
/** Closer than this, it just goes (m). */
const NEAR = 14;
/** The marks nearest each end of a way that are worth a look. */
const LOOK = 9;
/** A way has to save this much over going straight there (s): wheels sooner go round than wade. */
const WORTH = { wheels: 0.1, swimmer: 0.6 } as const;
/** Over a leg this long it reckons with a sea that's about to move (s). */
const AHEAD = 50;

interface Net {
  n: number;
  x: number[];
  z: number[];
  /** Seconds between marks, by speeds and tide. */
  tables: Map<string, Float64Array>;
}

const nets = new Map<string, Net>();

function netOf(field: TerrainField): Net {
  let net = nets.get(field.key);
  if (net) return net;
  const marks = channelMarks(field.sx, field.sz);
  const x: number[] = [];
  const z: number[] = [];
  const add = (p: readonly [number, number]) => {
    x.push(p[0]);
    z.push(p[1]);
  };
  // The west channel's marks, then the east one's in the same order, so both teams choose alike.
  for (const side of [0, 1]) {
    const bars = marks.bars.length / 2;
    for (const [a, b] of marks.bars.slice(side * bars, (side + 1) * bars)) {
      add(a);
      add(b);
    }
    marks.lanes[side].forEach(add);
    marks.heads[side].forEach(add);
  }
  net = { n: x.length, x, z, tables: new Map() };
  nets.set(field.key, net);
  return net;
}

/** Seconds from one spot straight to another, with the sea at `levelAt(seconds from the start)`. */
function legTime(field: TerrainField, x0: number, z0: number, x1: number, z1: number, land: number, water: number, levelAt: (t: number) => number): number {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const k = Math.max(1, Math.ceil(len / STRIDE));
  const step = len / k;
  const swim = water * DEEP_PACE;
  let t = 0;
  let h0 = field.heightAt(x0, z0);
  for (let i = 1; i <= k; i++) {
    const h1 = field.heightAt(x0 + ((x1 - x0) * i) / k, z0 + ((z1 - z0) * i) / k);
    const sea = levelAt(t);
    // How much of this stretch is wet, by where the waterline falls between its ends: a step either way changes the
    // answer by no more than that step, so nobody stands at the water's edge changing their mind.
    const wet = h0 <= sea ? (h1 <= sea ? 1 : (sea - h0) / (h1 - h0)) : h1 <= sea ? (sea - h1) / (h0 - h1) : 0;
    t += step * (wet / swim + (1 - wet) / land);
    h0 = h1;
  }
  return t;
}

/** The quickest times between all the marks with the sea at `level`. */
function table(field: TerrainField, net: Net, land: number, water: number, level: number): Float64Array {
  const key = `${land}:${water}:${level}`;
  const kept = net.tables.get(key);
  if (kept) return kept;
  const { n, x, z } = net;
  const d = new Float64Array(n * n);
  const at = () => level;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) d[i * n + j] = d[j * n + i] = legTime(field, x[i], z[i], x[j], z[j], land, water, at);
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i * n + j] = Math.min(d[i * n + j], d[i * n + k] + d[k * n + j]);
  net.tables.set(key, d);
  return d;
}

/** The marks nearest (x, z), nearest first; those of the channel on this side of the middle first among equals. */
function nearest(net: Net, x: number, z: number): number[] {
  const half = net.n / 2;
  const first = x < 0 || (x === 0 && z < 0) ? 0 : half;
  const out: number[] = [];
  const far: number[] = [];
  for (let k = 0; k < net.n; k++) {
    const i = (k + first) % net.n;
    const d = (net.x[i] - x) ** 2 + (net.z[i] - z) ** 2;
    let at = out.length;
    while (at > 0 && far[at - 1] > d) at--;
    if (at >= LOOK) continue;
    out.splice(at, 0, i);
    far.splice(at, 0, d);
    if (out.length > LOOK) {
      out.pop();
      far.pop();
    }
  }
  return out;
}

const firsts = new Float64Array(LOOK);
const lasts = new Float64Array(LOOK);

/**
 * Where to head for now from (x, z) on the way to (gx, gz), for something that goes `land` meters a second on land and
 * `water` in it, at `time` on the match's clock: the goal itself, or the next mark on a quicker way there.
 */
export function wayThrough(field: TerrainField, time: number, land: number, water: number, x: number, z: number, gx: number, gz: number): [number, number] {
  const tide = field.tide;
  const len = Math.hypot(gx - x, gz - z);
  if (!tide || len < NEAR) return [gx, gz];
  const turn = nextTurn(time);
  const still = turn.in > AHEAD;
  const now = tideLevel(tide, time);
  const levelAt = still ? () => now : (t: number) => tideLevel(tide, time + t);
  const straight = legTime(field, x, z, gx, gz, land, water, levelAt);
  // Nothing in the way, and no quicker element to go by.
  const best = len / Math.max(land, water * DEEP_PACE);
  const worth = land > water ? WORTH.wheels : WORTH.swimmer;
  if (straight <= best + worth) return [gx, gz];

  const net = netOf(field);
  const starts = nearest(net, x, z);
  const ends = nearest(net, gx, gz);
  let quickest = Infinity;
  for (let a = 0; a < starts.length; a++) firsts[a] = legTime(field, x, z, net.x[starts[a]], net.z[starts[a]], land, water, levelAt);
  // The bars count as dry only if they are when it gets to them, and for as long as it takes to be over.
  const barsDry = (t: number): boolean => tideLevel(tide, time + t) < BAR && tideLevel(tide, time + t + 5) < BAR;
  const low = table(field, net, land, water, tide.low);
  const high = table(field, net, land, water, tide.high);
  const settled = still ? now : tideLevel(tide, time + straight * 0.7);
  for (let b = 0; b < ends.length; b++) lasts[b] = legTime(field, net.x[ends[b]], net.z[ends[b]], gx, gz, land, water, () => settled);
  const totals: number[] = [];
  for (let a = 0; a < starts.length; a++) {
    const between = barsDry(firsts[a]) ? low : high;
    let rest = Infinity;
    for (let b = 0; b < ends.length; b++) rest = Math.min(rest, between[starts[a] * net.n + ends[b]] + lasts[b]);
    totals.push(firsts[a] + rest);
    quickest = Math.min(quickest, totals[a]);
  }
  if (straight <= quickest + worth) return [gx, gz];
  // Of the marks on a way as good as the best, the one farthest along: nobody stops at each on the way past.
  let pick = -1;
  for (let a = 0; a < starts.length; a++) if (totals[a] <= quickest + 0.12 && (pick < 0 || firsts[a] > firsts[pick])) pick = a;
  return [net.x[starts[pick]], net.z[starts[pick]]];
}
