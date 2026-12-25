/**
 * Where a big ship can go. The terrain field knows water from land; a ship ten meters long also needs to know how far
 * off the shore is. This works that out once an island (a grid of distances to the nearest land or world's edge) and
 * finds the open sea: the largest stretch of water a ship can sail round without grounding. The Shark Carrier starts,
 * steers, and finds its way about on it.
 *
 * On a map with a tide there are two charts, one for each: at high tide a ship may cross ground that at low tide shuts
 * the way (Harbor City's sandbars). High tide's is in force until the ebb leaves too little water over that ground, and
 * it knows the way out for a ship that has to be gone by then. Both are worked out once.
 */
import type { TerrainField } from "./field";
import { type TideRange, untilLevel } from "./tide";

/** How far from the shore a ship's middle has to stay (m): its hull is about 3.6 m across, its bow 5 m ahead. */
export const HULL_ROOM = 4;

/** The water a ship has to have under it on a map with a tide (m): at low tide, and over the ground it crosses only at high tide. */
const KEEL = { low: 0.5, high: 1.5 } as const;
/** The channels shut to ships while they still have this much water over the ground they cross (m). */
const SPARE = 0.2;
/** A ship coming out of a closing channel is clear once it's this far past where it shuts (m), so the next has room. */
const CLEAR = 18;

/** The sea's level (m) below which only low tide's chart holds. */
export function shutsAt(tide: TideRange): number {
  return tide.high - KEEL.high + SPARE;
}

/** Seconds until the ebb shuts the channels to ships; 0 while they're shut. */
export function untilShut(tide: TideRange, time: number): number {
  return untilLevel(tide, shutsAt(tide), time);
}

/** What the open sea has to be, in square meters, before a ship may play there: anything less is a pond. */
const LEAST_SEA = 900;

export interface SeaRoom {
  /** Size of a grid cell (m). */
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  /** Whether there's a sea here for a ship at all. */
  readonly sailable: boolean;
  /** Meters from (x, z) to the nearest land or the edge of the world; 0 or less on land. */
  room(x: number, z: number): number;
  /** The way to more room from (x, z): a unit vector, or [0, 0] out in the middle. */
  offShore(x: number, z: number): [number, number];
  /** Whether a ship can be at (x, z): on the open sea with room for its hull. */
  open(x: number, z: number): boolean;
  /** The open water nearest to (x, z) where `ok` (if given) has nothing against it; null with no sea. */
  berth(x: number, z: number, ok?: (x: number, z: number) => boolean): [number, number] | null;
  /** The next leg of the way by sea from (x, z) to (tx, tz): a spot to steer straight for, and how far it is in all. */
  course(x: number, z: number, tx: number, tz: number): { x: number; z: number; left: number } | null;
  /** Every open spot, about `apart` meters from the next, for a CPU captain to choose from. */
  spots(apart: number): ReadonlyArray<readonly [number, number]>;
  /**
   * The next leg of the way out for a ship that can't lie at (x, z) through low tide, and how far it is in all; null
   * where it can (and everywhere on a map without a tide).
   */
  wayOut(x: number, z: number): { x: number; z: number; left: number } | null;
}

const rooms = new WeakMap<TerrainField, SeaRoom>();
/** The two charts of a map with a tide, by its field's key: every match on it shares them. */
const tides = new Map<string, { low: SeaRoom; high: SeaRoom }>();

/** The sea room of an island, worked out the first time it's asked for; with a tide, as the sea stands now. */
export function seaRoom(field: TerrainField): SeaRoom {
  let r = rooms.get(field);
  if (!r) rooms.set(field, (r = field.tide ? tidal(field, field.tide) : chart(field, (x, z) => field.isWater(x, z))));
  return r;
}

/** The sea a ship may lie on right through low tide: the same as seaRoom on a map without one. */
export function lowRoom(field: TerrainField): SeaRoom {
  return field.tide ? bothTides(field, field.tide).low : seaRoom(field);
}

function bothTides(field: TerrainField, tide: TideRange): { low: SeaRoom; high: SeaRoom } {
  let both = tides.get(field.key);
  if (!both) {
    const low = chart(field, (x, z) => field.heightAt(x, z) <= tide.low - KEEL.low);
    both = { low, high: chart(field, (x, z) => field.heightAt(x, z) <= tide.high - KEEL.high, low) };
    tides.set(field.key, both);
  }
  return both;
}

/** The chart in force as the sea stands, asked afresh each time. */
function tidal(field: TerrainField, tide: TideRange): SeaRoom {
  const { low, high } = bothTides(field, tide);
  const now = (): SeaRoom => (field.level >= shutsAt(tide) ? high : low);
  return {
    cell: low.cell,
    nx: low.nx,
    nz: low.nz,
    sailable: low.sailable,
    room: (x, z) => now().room(x, z),
    offShore: (x, z) => now().offShore(x, z),
    open: (x, z) => now().open(x, z),
    berth: (x, z, ok) => now().berth(x, z, ok),
    course: (x, z, tx, tz) => now().course(x, z, tx, tz),
    spots: (apart) => now().spots(apart),
    wayOut: high.wayOut,
  };
}

/** Works out a chart where `deep` says there's water enough. `refuge`: low tide's chart, for the way out to it. */
function chart(field: TerrainField, deep: (x: number, z: number) => boolean, refuge?: SeaRoom): SeaRoom {
  const cell = field.mapSize <= 16 ? 2 : 3;
  // Centered on (0, 0), so both teams get the same sea.
  const hx = Math.ceil(field.halfX / cell);
  const hz = Math.ceil(field.halfZ / cell);
  const nx = hx * 2 + 1;
  const nz = hz * 2 + 1;
  const n = nx * nz;
  const X = (i: number) => (i - hx) * cell;
  const Z = (j: number) => (j - hz) * cell;

  // Distance to the nearest dry cell, each cell passing on the nearest one it has heard of.
  const from = new Int32Array(n).fill(-1);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      if (edge || !field.hasWater || !deep(X(i), Z(j))) from[j * nx + i] = j * nx + i;
    }
  }
  const dist = new Float32Array(n).fill(1e6);
  for (let c = 0; c < n; c++) if (from[c] >= 0) dist[c] = 0;
  const hear = (c: number, i: number, j: number, ii: number, jj: number) => {
    if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) return;
    const s = from[jj * nx + ii];
    if (s < 0) return;
    const d = Math.hypot(i - (s % nx), j - Math.floor(s / nx)) * cell;
    if (d < dist[c]) {
      dist[c] = d;
      from[c] = s;
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        hear(c, i, j, i - 1, j);
        hear(c, i, j, i - 1, j - 1);
        hear(c, i, j, i, j - 1);
        hear(c, i, j, i + 1, j - 1);
      }
      for (let i = nx - 1; i >= 0; i--) hear(j * nx + i, i, j, i + 1, j);
    }
    for (let j = nz - 1; j >= 0; j--) {
      for (let i = nx - 1; i >= 0; i--) {
        const c = j * nx + i;
        hear(c, i, j, i + 1, j);
        hear(c, i, j, i + 1, j + 1);
        hear(c, i, j, i, j + 1);
        hear(c, i, j, i - 1, j + 1);
      }
      for (let i = 0; i < nx; i++) hear(j * nx + i, i, j, i - 1, j);
    }
  }

  // The open sea: the biggest run of cells with room for a hull that join up.
  const need = HULL_ROOM + cell * 0.5;
  const area = new Int32Array(n).fill(-1);
  let sea = -1;
  let seaCells = 0;
  const queue = new Int32Array(n);
  for (let s = 0, id = 0; s < n; s++) {
    if (area[s] >= 0 || dist[s] < need) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    area[s] = id;
    while (head < tail) {
      const c = queue[head++];
      for (const d of [1, -1, nx, -nx]) {
        const o = c + d;
        if (o < 0 || o >= n || area[o] >= 0 || dist[o] < need) continue;
        area[o] = id;
        queue[tail++] = o;
      }
    }
    if (tail > seaCells) {
      seaCells = tail;
      sea = id;
    }
    id++;
  }
  const sailable = seaCells * cell * cell >= LEAST_SEA;
  const isSea = (c: number) => sailable && area[c] === sea;

  const at = (i: number, j: number) => dist[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  const room = (x: number, z: number): number => {
    const gx = x / cell + hx;
    const gz = z / cell + hz;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const tx = gx - i;
    const tz = gz - j;
    const a = at(i, j) * (1 - tx) + at(i + 1, j) * tx;
    const b = at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx;
    return a * (1 - tz) + b * tz;
  };
  const cellOf = (x: number, z: number): number => {
    const i = Math.round(x / cell) + hx;
    const j = Math.round(z / cell) + hz;
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const spotOf = (c: number): [number, number] => [X(c % nx), Z(Math.floor(c / nx))];
  const nearest = (x: number, z: number, ok?: (x: number, z: number) => boolean): number => {
    let best = -1;
    let bestD = Infinity;
    for (let c = 0; c < n; c++) {
      if (!isSea(c)) continue;
      const [cx, cz] = spotOf(c);
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d >= bestD || (ok && !ok(cx, cz))) continue;
      bestD = d;
      best = c;
    }
    return best;
  };

  // Ways to a place, counted out from it in cells; the last few asked for are kept.
  const flows = new Map<number, Uint16Array>();
  const flowTo = (goal: number): Uint16Array => {
    const kept = flows.get(goal);
    if (kept) return kept;
    const steps = flowFrom([goal]);
    if (flows.size >= 12) flows.delete(flows.keys().next().value!);
    flows.set(goal, steps);
    return steps;
  };
  const flowFrom = (goals: readonly number[]): Uint16Array => {
    const steps = new Uint16Array(n).fill(65535);
    let head = 0;
    let tail = 0;
    for (const goal of goals) {
      queue[tail++] = goal;
      steps[goal] = 0;
    }
    while (head < tail) {
      const c = queue[head++];
      for (const d of [1, -1, nx, -nx]) {
        const o = c + d;
        if (o < 0 || o >= n || steps[o] !== 65535 || !isSea(o)) continue;
        steps[o] = steps[c] + 1;
        queue[tail++] = o;
      }
    }
    return steps;
  };
  /** Down the way from cell `c` as far as a ship at (x, z) sees a straight run to: round points of land in long smooth legs. */
  const legFrom = (steps: Uint16Array, c: number, x: number, z: number): { x: number; z: number; left: number } => {
    let aim = c;
    let walk = c;
    for (let s = 0; s < 40 && steps[walk] > 0; s++) {
      let next = walk;
      for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, 1 - nx, -nx - 1]) {
        const o = walk + d;
        if (o >= 0 && o < n && steps[o] < steps[next]) next = o;
      }
      if (next === walk) break;
      walk = next;
      const [wx, wz] = spotOf(walk);
      if (!clearRun(x, z, wx, wz)) break;
      aim = walk;
    }
    if (aim === c && walk !== c) aim = walk;
    const [ax, az] = spotOf(aim);
    return { x: ax, z: az, left: steps[c] * cell };
  };
  /** Steps from each spot to low tide's sea, and at the mouth of a channel on past it, out of the next ship's way. */
  let outs: Uint16Array | null = null;
  const outSteps = (low: SeaRoom): Uint16Array => {
    if (outs) return outs;
    const stays: number[] = [];
    for (let c = 0; c < n; c++) if (isSea(c) && low.open(...spotOf(c))) stays.push(c);
    const near = flowFrom(stays);
    // Where ships from far up a channel come out: down the way from each spot there.
    const mouths = new Set<number>();
    const seen = new Uint8Array(n);
    for (let c = 0; c < n; c++) {
      if (near[c] === 65535 || near[c] * cell < 2 * CLEAR) continue;
      let walk = c;
      while (near[walk] > 0 && !seen[walk]) {
        seen[walk] = 1;
        for (const d of [1, -1, nx, -nx]) if (near[walk + d] < near[walk]) walk += d;
      }
      if (near[walk] === 0) mouths.add(walk);
    }
    if (!mouths.size) return (outs = near);
    const past = flowFrom([...mouths]);
    return (outs = flowFrom(stays.filter((c) => past[c] * cell >= CLEAR)));
  };
  /** Whether a ship can sail straight from one spot to another. */
  const clearRun = (ax: number, az: number, bx: number, bz: number): boolean => {
    const len = Math.hypot(bx - ax, bz - az);
    const k = Math.ceil(len / cell);
    for (let s = 1; s <= k; s++) if (room(ax + ((bx - ax) * s) / k, az + ((bz - az) * s) / k) < HULL_ROOM + 0.3) return false;
    return true;
  };

  const spotSets = new Map<number, Array<readonly [number, number]>>();
  return {
    cell,
    nx,
    nz,
    sailable,
    room,
    offShore(x, z) {
      const e = cell;
      const gx = room(x + e, z) - room(x - e, z);
      const gz = room(x, z + e) - room(x, z - e);
      const l = Math.hypot(gx, gz);
      return l < 1e-3 ? [0, 0] : [gx / l, gz / l];
    },
    open(x, z) {
      const c = cellOf(x, z);
      return c >= 0 && isSea(c);
    },
    berth(x, z, ok) {
      if (!sailable) return null;
      let c = nearest(x, z, ok);
      if (c < 0 && ok) c = nearest(x, z);
      return c < 0 ? null : spotOf(c);
    },
    course(x, z, tx, tz) {
      if (!sailable) return null;
      const goal = nearest(tx, tz);
      const steps = flowTo(goal);
      let c = cellOf(x, z);
      if (c < 0 || !isSea(c)) c = nearest(x, z);
      return legFrom(steps, c, x, z);
    },
    wayOut(x, z) {
      if (!refuge || !sailable) return null;
      const steps = outSteps(refuge);
      let c = cellOf(x, z);
      if (c < 0 || !isSea(c)) c = nearest(x, z);
      return steps[c] === 0 || steps[c] === 65535 ? null : legFrom(steps, c, x, z);
    },
    spots(apart) {
      const step = Math.max(1, Math.round(apart / cell));
      let list = spotSets.get(step);
      if (!list) {
        list = [];
        for (let j = hz % step; j < nz; j += step) for (let i = hx % step; i < nx; i += step) if (isSea(j * nx + i)) list.push([X(i), Z(j)]);
        spotSets.set(step, list);
      }
      return list;
    },
  };
}
