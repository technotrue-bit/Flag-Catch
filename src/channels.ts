/**
 * Harbor City's two sea channels (see the tide, tide.ts): one in from the west coast, one from the east, past the flank
 * zones to a basin short of the middle. Only the west one is written down; the east one is the same turned half a circle
 * round the middle, so neither team gains.
 *
 * Three sandbars lie across each channel: at its mouth, where the quay road meets it, and by the power up station, which
 * stands on a rise of its own. At low tide they're dry and wheels cross on them; at high tide a ship sails over them.
 *
 * Places are in the map's layout units (see terrain.ts), so the channels fit every size Harbor City is played at. Pure
 * math, safe in node.
 */

/** The west channel's middle, from out at sea to the basin at its end, in layout units. */
export const CHANNEL: ReadonlyArray<readonly [number, number]> = [
  [-56, -21.4],
  [-34, -21.4],
  [-26, -21.4],
  [-20, -22.8],
  [-16, -24.4],
  [-12, -22.4],
  [-7.8, -17.9],
];
/** Its sandbars: how far across the map each lies, in layout units. */
export const BARS: readonly number[] = [-36.2, -26, -16];
/** The power up station that stands in the west channel, on the last bar, and stays dry on its own little rise. */
const ISLET: readonly [number, number] = [-16, -20];

/** What the Conquest map multiplies layout units by, along x and z. */
const FULL_X = 6.16;
const FULL_Z = 2.8;
/** The channel's shape across, in meters from its middle on the Conquest map: the flat bed, the low and the high waterline, and where the ground is untouched again. */
export const REACH = { bed: 9, low: 17, high: 26, bank: 40 } as const;
/** The basin at the end is this much wider than the channel (m). */
const BASIN = 5;
/** Heights (m): the bed, the bars' tops, and the station's rise. */
export const BED = -3.3;
export const BAR = -0.55;
const RISE = 1.8;
/** A bar's flat top runs this far each way along the channel, and slopes down to the bed over this much more (m). */
const BAR_TOP = 9;
const BAR_SLOPE = 13;
/** The two ponds by the homes, in layout units: they stay ponds, so the ground there isn't raised. */
const POND: readonly [number, number] = [14, 68];
/** Inland ground is at least this far over high water (m), so the sea never comes up where it has no way in. */
const INLAND = 0.8;

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The higher of the two, rounded off within `r` of where they cross. */
const over = (a: number, b: number, r: number): number => {
  const t = clamp01(0.5 + (a - b) / (2 * r));
  return mix(b, a, t) + r * t * (1 - t);
};

type Spot = readonly [number, number];

/** The places a rider steers by on a map scaled sx by sz, in world meters, both channels alike. */
export interface ChannelMarks {
  /** Each sandbar, from the dry bank at one end of it to the other. */
  bars: ReadonlyArray<readonly [Spot, Spot]>;
  /** Down the middle of each channel, from its mouth to its basin. */
  lanes: ReadonlyArray<readonly Spot[]>;
  /** Dry ground round the end of each basin, on the way from one side of the channel to the other. */
  heads: ReadonlyArray<readonly Spot[]>;
}

/** How far down its own line (z, layout units) the channel's middle lies at `u`. */
function middleAt(u: number): number {
  for (let i = 1; i < CHANNEL.length; i++) {
    const [u0, v0] = CHANNEL[i - 1];
    const [u1, v1] = CHANNEL[i];
    if (u <= u1) return mix(v0, v1, clamp01((u - u0) / (u1 - u0)));
  }
  return CHANNEL[CHANNEL.length - 1][1];
}

export function channelMarks(sx: number, sz: number): ChannelMarks {
  const bars: Array<readonly [Spot, Spot]> = [];
  const lanes: Spot[][] = [];
  const heads: Spot[][] = [];
  const reach = (REACH.high + 5) / FULL_Z;
  const [eu, ev] = CHANNEL[CHANNEL.length - 1];
  for (const side of [1, -1]) {
    const at = (u: number, v: number): Spot => [side * u * sx, side * v * sz];
    for (const u of BARS) bars.push([at(u, middleAt(u) - reach), at(u, middleAt(u) + reach)]);
    // Past the last bar the lane keeps to the far side from the station's rise.
    lanes.push([-46, -40, ...BARS.flatMap((u, i) => (i < BARS.length - 1 ? [u, (u + BARS[i + 1]) / 2] : [u])), -12].map((u) => at(u, middleAt(u) - (u === BARS[BARS.length - 1] ? 2.2 : 0))));
    lanes[lanes.length - 1].push(at(eu, ev));
    const r = REACH.high + BASIN + 7;
    heads.push([-0.9, 0.1, 1.1].map((a) => at(eu + (Math.cos(a) * r) / FULL_X, ev + (Math.sin(a) * r) / FULL_Z)));
  }
  return { bars, lanes, heads };
}

/** Meters from the middle of the nearer channel (its basin's edge pulled in), as the Conquest map has them. */
function fromMiddle(u: number, v: number): number {
  // The west channel serves for both: the east one is asked about turned round the middle. Each stays on its own half.
  const side = u < 0 ? 1 : -1;
  // On a smaller map the channel is drawn smaller, like the rest of it: these are the Conquest map's meters.
  const qx = u * side * FULL_X;
  const qz = v * side * FULL_Z;
  let d = Infinity;
  for (let i = 1; i < CHANNEL.length; i++) {
    const x0 = CHANNEL[i - 1][0] * FULL_X;
    const z0 = CHANNEL[i - 1][1] * FULL_Z;
    const dx = CHANNEL[i][0] * FULL_X - x0;
    const dz = CHANNEL[i][1] * FULL_Z - z0;
    const t = clamp01(((qx - x0) * dx + (qz - z0) * dz) / (dx * dx + dz * dz));
    d = Math.min(d, Math.hypot(qx - x0 - dx * t, qz - z0 - dz * t));
  }
  const end = CHANNEL[CHANNEL.length - 1];
  return Math.min(d, Math.max(0, Math.hypot(qx - end[0] * FULL_X, qz - end[1] * FULL_Z) - BASIN));
}

/** 0 in the shelter of a channel, 1 out on the open coast. */
export function offChannel(x: number, z: number, sx: number, sz: number): number {
  return ease((fromMiddle(x / sx, z / sz) - REACH.bank) / 22);
}

/** The ground at (x, z) with the channels cut into it, where it was `h` without them. `low` and `high` are the tide's levels. */
export function cutChannels(x: number, z: number, sx: number, sz: number, h: number, low: number, high: number): number {
  const u = x / sx;
  const v = z / sz;
  const pond = Math.min(Math.hypot((u - POND[0]) / 1.4, v - POND[1]), Math.hypot((u + POND[0]) / 1.4, v + POND[1]));
  const inland = ease((39.5 - Math.abs(u)) / 3) * ease((104 - Math.abs(v)) / 6) * ease((pond - 4) / 4);
  if (inland > 0) h = mix(h, over(h, high + INLAND, 0.7), inland);

  const d = fromMiddle(u, v);
  if (d >= REACH.bank) return h;

  let bed: number;
  if (d <= REACH.low) bed = mix(BED, low, ease((d - REACH.bed) / (REACH.low - REACH.bed)));
  else if (d <= REACH.high) bed = mix(low, high, (d - REACH.low) / (REACH.high - REACH.low));
  else bed = mix(high, Math.max(h, high), ease((d - REACH.high) / (REACH.bank - REACH.high)));
  // The bars and the station's rise keep more of their size than the map does, so on a small one they aren't walls.
  const side = u < 0 ? 1 : -1;
  const qz = v * side * FULL_Z;
  const long = Math.max(0.45, sx / FULL_X);
  for (const bar of BARS) {
    // A little bend along it, so it isn't a ruled line.
    const off = Math.abs((u * side - bar) * sx - 3 * long * Math.sin(qz * 0.09)) / long;
    if (off < BAR_TOP + BAR_SLOPE) bed = Math.max(bed, mix(BAR, BED, ease((off - BAR_TOP) / BAR_SLOPE)));
  }
  const rise = Math.hypot((u * side - ISLET[0]) * sx, (v * side - ISLET[1]) * sz) / Math.max(0.7, sz / FULL_Z);
  if (rise < 13) bed = Math.max(bed, mix(RISE, BED, ease((rise - 4) / 9)));
  return Math.min(h, bed);
}
