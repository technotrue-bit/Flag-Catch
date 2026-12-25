/**
 * Island height fields. Pure math so the sim, the renderer and the tests
 * all read the same ground. Water sits at y = 0.
 *
 * Three lands in a row: your homeland in the south (+z), the middle land,
 * and the enemy's homeland in the north (-z). Water channels split them,
 * with bridges across each channel. The map is point symmetric, so (x, z)
 * and (-x, -z) are always the same ground and neither team is favored.
 *
 * Every map is the same layout drawn at a different size: bigger team sizes
 * get a bigger island, and Conquest Control uses a huge 128-per-side scale
 * with 5 capture points, destructible buildings, caves, and dirt paths.
 */
import { type BuildingSpot, type CaveSpot, type WorldDef, WORLDS } from "./worlds";

export const WATER_Y = 0;
/**
 * Where the sea stands in the match on screen: WATER_Y, but on a map with a tide, which moves it (see tide.ts). This and
 * the questions below that go by it are for drawing. The rules ask the match's own field instead (Match.field), since
 * a match keeps its own time.
 */
export let SEA_Y = WATER_Y;
export function setSeaLevel(y: number): void {
  SEA_Y = y;
}

export interface MapDef {
  /** Animals per team this map is made for. */
  size: number;
  name: string;
  gigantic: boolean;
  /** Everything but height grows by this. */
  scale: number;
  /** Extra stretch across the island (x), on top of scale. */
  wide: number;
  /** Bridge centers across each channel, in layout units (|u| <= 12 stays on land). */
  bridges: number[];
  /** Capture match length in seconds. */
  duration: number;
  flagsPerTeam: number;
  /** Radius of each base pad; carry a flag inside it to bank. */
  baseRadius: number;
}

/**
 * Capture, Hoard, Playful and Horde presets (v1.1 "bigger maps"): each team size gets about 1,100 m2 of
 * land per player on Home-type islands, so the runway between bases grows with the team. 32 and 64 a
 * side also get wider base pads so the starting crowd fits on them.
 */
export const MAPS: readonly MapDef[] = [
  { size: 8, name: "Home Isle", gigantic: false, scale: 1.5, wide: 1, bridges: [-12, 12], duration: 216, flagsPerTeam: 5, baseRadius: 4.2 },
  { size: 16, name: "Wide Isle", gigantic: false, scale: 1.8, wide: 1.4, bridges: [-12, 0, 12], duration: 288, flagsPerTeam: 7, baseRadius: 5 },
  { size: 32, name: "Gigantic Isle", gigantic: true, scale: 2.35, wide: 1.6, bridges: [-12, -4, 4, 12], duration: 300, flagsPerTeam: 10, baseRadius: 8 },
  { size: 64, name: "Colossal Isle", gigantic: true, scale: 2.9, wide: 2.1, bridges: [-12, -6, 0, 6, 12], duration: 360, flagsPerTeam: 14, baseRadius: 10 },
];

/**
 * Team Deathmatch keeps the tighter v1.0 presets, unchanged, so knockouts stay frequent: there is no
 * flag to run to, so it does not need the runway the flag modes get.
 */
export const DEATHMATCH_MAPS: readonly MapDef[] = [
  { size: 8, name: "Home Isle", gigantic: false, scale: 1.2, wide: 1, bridges: [-12, 12], duration: 180, flagsPerTeam: 5, baseRadius: 4.2 },
  { size: 16, name: "Wide Isle", gigantic: false, scale: 1.25, wide: 1.4, bridges: [-12, 0, 12], duration: 240, flagsPerTeam: 7, baseRadius: 5 },
  { size: 32, name: "Gigantic Isle", gigantic: true, scale: 1.9, wide: 1.6, bridges: [-12, -4, 4, 12], duration: 300, flagsPerTeam: 10, baseRadius: 6 },
  { size: 64, name: "Colossal Isle", gigantic: true, scale: 2.3, wide: 2.1, bridges: [-12, -6, 0, 6, 12], duration: 360, flagsPerTeam: 14, baseRadius: 7 },
];

/** Dedicated huge 128v128 Conquest Control scale. */
export const CONQUEST_MAP: MapDef = {
  size: 128,
  name: "Conquest Frontier",
  gigantic: true,
  scale: 2.8,
  wide: 2.2,
  bridges: [-12, -6, 0, 6, 12],
  duration: 900,
  flagsPerTeam: 3,
  baseRadius: 9,
};

/** The smallest map made for at least `perTeam` animals a side (flag-mode presets). */
export function mapFor(perTeam: number): MapDef {
  if (perTeam > 64) return CONQUEST_MAP;
  return MAPS.find((m) => m.size >= perTeam) ?? MAPS[MAPS.length - 1];
}

/**
 * The map preset a mode plays on. Conquest always uses its own preset; Deathmatch keeps the v1.0 sizes;
 * Horde is sized by its defenders (team 0), never by the enemy cap; the flag modes use `mapFor`.
 */
export function presetFor(mode: string, perTeam: number): MapDef {
  if (mode === "conquest") return CONQUEST_MAP;
  if (mode === "deathmatch") {
    if (perTeam > 64) return CONQUEST_MAP;
    return DEATHMATCH_MAPS.find((m) => m.size >= perTeam) ?? DEATHMATCH_MAPS[DEATHMATCH_MAPS.length - 1];
  }
  if (mode === "horde") return mapFor(Math.max(4, Math.min(32, perTeam)));
  return mapFor(perTeam);
}

// The layout in its own units: 100 wide, 228 long, channels at v = +-35.
const LAYOUT_HALF_X = 50;
const LAYOUT_HALF_Z = 114;
const LAYOUT_EDGE = 35;
const LAYOUT_BASE_Z = 84;
const DOME = 6.2;
const OUTPOSTS: ReadonlyArray<readonly [number, number]> = [
  [-18, 56],
  [18, 56],
  [18, -56],
  [-18, -56],
];
const HOME_V = 70;

/** Gift station pads, in layout units; the gigantic maps add a few more. */
export const STATION_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [16, 20],
  [-16, -20],
  [-18, 16],
  [18, -16],
  [-12, 52],
  [12, -52],
];
export const GIGANTIC_STATION_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 22],
  [0, -22],
  [-24, 60],
  [24, -60],
];

let map: MapDef = MAPS[0];
let world: WorldDef = WORLDS[0];
let sx = 1;
let sz = 1;
let bridgeXs: number[] = [];
let bridgeWidth = 20;

/**
 * The ground is asked for the same few spots over and over in a step (an
 * animal's move, its water check, its ring, its shadow): the last answers are
 * kept in a small table, exactly as worked out, and the table is cleared
 * whenever the island changes.
 */
const MEMO = 4096;
const memoX = new Float64Array(MEMO).fill(NaN);
const memoZ = new Float64Array(MEMO);
const memoH = new Float64Array(MEMO);
const bits = new Float64Array(2);
const words = new Int32Array(bits.buffer);
function clearMemo(): void {
  memoX.fill(NaN);
  sightW = Math.ceil((2 * WORLD_HALF_X) / SIGHT_CELL) + 2;
  sightD = Math.ceil((2 * WORLD_HALF_Z) / SIGHT_CELL) + 2;
  sightGrid = new Float32Array(sightW * sightD).fill(NaN);
}

/**
 * The lie of the land on a coarse grid, for asking whether a rise of ground stands between two animals: far cheaper than
 * the exact ground, and plenty for a hill's shape. Each corner is worked out the first time it's needed.
 */
const SIGHT_CELL = 4;
let sightW = 0;
let sightD = 0;
let sightGrid = new Float32Array(0);

function sightCorner(i: number, j: number): number {
  const k = j * sightW + i;
  let h = sightGrid[k];
  if (h !== h) {
    h = heightAt(i * SIGHT_CELL - WORLD_HALF_X, j * SIGHT_CELL - WORLD_HALF_Z);
    sightGrid[k] = h;
  }
  return h;
}

/** The ground's height near (x, z), smoothed over a few metres. */
export function sightHeight(x: number, z: number): number {
  const u = Math.min(sightW - 1.001, Math.max(0, (x + WORLD_HALF_X) / SIGHT_CELL));
  const v = Math.min(sightD - 1.001, Math.max(0, (z + WORLD_HALF_Z) / SIGHT_CELL));
  const i = u | 0;
  const j = v | 0;
  const fu = u - i;
  const fv = v - j;
  const k = j * sightW + i;
  let h00 = sightGrid[k];
  let h10 = sightGrid[k + 1];
  let h01 = sightGrid[k + sightW];
  let h11 = sightGrid[k + sightW + 1];
  if (h00 !== h00) h00 = sightCorner(i, j);
  if (h10 !== h10) h10 = sightCorner(i + 1, j);
  if (h01 !== h01) h01 = sightCorner(i, j + 1);
  if (h11 !== h11) h11 = sightCorner(i + 1, j + 1);
  const a = h00 + (h10 - h00) * fu;
  const b = h01 + (h11 - h01) * fu;
  return a + (b - a) * fv;
}

export let WORLD_HALF_X = 0;
export let WORLD_HALF_Z = 0;
/** Channel centers between the lands; past these lines you are in a homeland. */
export let ZONE_EDGE = 0;
/** Where each team's base sits, as +-z. */
export let BASE_Z = 0;
/** Bridge centers in world x, the same across both channels. */
export let BRIDGES: readonly number[] = [];
/** The outermost bridge, for tests and scenery. */
export let BRIDGE_X = 0;

export function setMap(def: MapDef): void {
  map = def;
  sz = def.scale;
  sx = def.scale * def.wide;
  WORLD_HALF_X = LAYOUT_HALF_X * sx;
  WORLD_HALF_Z = LAYOUT_HALF_Z * sz;
  ZONE_EDGE = LAYOUT_EDGE * sz;
  BASE_Z = LAYOUT_BASE_Z * sz;
  bridgeXs = world.ground === "isles" && !world.conquest ? def.bridges.map((u) => u * sx) : [];
  BRIDGES = bridgeXs;
  BRIDGE_X = bridgeXs.length ? Math.max(...bridgeXs) : 0;
  bridgeWidth = 20 * (1 + (def.scale - 1) * 0.35) ** 2 * world.bridgeWidth;
  SEA_Y = WATER_Y;
  clearMemo();
}
setMap(MAPS[0]);

/** Reshape and repaint the island; call before setMap so bridge widths follow. */
export function setWorld(def: WorldDef): void {
  world = def;
  setMap(map);
}

export function currentWorld(): WorldDef {
  return world;
}

/** True where the liquid is lava rather than water. */
export function isLava(x: number, z: number): boolean {
  return world.liquid === "lava" && groundHeight(x, z) <= SEA_Y;
}

export function currentMap(): MapDef {
  return map;
}

/** How much bigger than the layout the current map is along z; CPU ranges scale with it. */
export function mapScale(): number {
  return sz;
}

export function groundHeight(x: number, z: number): number {
  bits[0] = x;
  bits[1] = z;
  const slot = (Math.imul(words[0] ^ Math.imul(words[1], 0x27d4eb2d), 0x165667b1) ^ Math.imul(words[2] ^ Math.imul(words[3], 0x9e3779b1), 0x85ebca77)) >>> 20;
  if (memoX[slot] === x && memoZ[slot] === z) return memoH[slot];
  const h = heightAt(x, z);
  memoX[slot] = x;
  memoZ[slot] = z;
  memoH[slot] = h;
  return h;
}

/**
 * A level footing under each thing built on the ground (base pads, gift stations, Conquest houses), so it reads as built
 * into the hillside rather than dropped onto it: flat out to just past its edge at the height the ground had under its
 * middle, then easing back into the hillside. The middle keeps its height, so spawns, flags and pads stay exactly where
 * they were.
 */
interface Footing {
  x: number;
  z: number;
  /** Flat out to here (meters)... */
  r0: number;
  /** ...and back to the natural ground by here. */
  r1: number;
  h: number;
}
const footingCache = new Map<string, Footing[]>();

/** The last island asked about and its footings: every height on it asks again, and naming it each time (below) cost a third of a second per island built. */
let lastFooting: { w: WorldDef; m: MapDef; scaleX: number; scaleZ: number; bXs: readonly number[]; bWidth: number; out: Footing[] } | null = null;

function footingsFor(w: WorldDef, m: MapDef, scaleX: number, scaleZ: number, bXs: readonly number[], bWidth: number): Footing[] {
  const last = lastFooting;
  if (last && last.w === w && last.m === m && last.scaleX === scaleX && last.scaleZ === scaleZ && last.bXs === bXs && last.bWidth === bWidth) return last.out;
  const key = `${w.id}|${m.name}|${m.size}|${scaleX}|${scaleZ}|${bWidth}|${bXs.join(",")}`;
  let out = footingCache.get(key);
  if (out) {
    lastFooting = { w, m, scaleX, scaleZ, bXs, bWidth, out };
    return out;
  }
  out = [];
  // The ground is drawn as a grid of this size (world.ts buildGround): the flat stays flat for a cell and a half past
  // the pad's edge, so no square of the drawn ground that touches the pad leans up into it.
  const cell = Math.max(1, Math.sqrt(((LAYOUT_HALF_X * 2 * scaleX + 30) * (LAYOUT_HALF_Z * 2 * scaleZ + 30)) / 90000));
  const add = (x: number, z: number, radius: number) => {
    let h = rawBaseHeight(w, m, scaleX, scaleZ, bXs, bWidth, x, z);
    // Pads out in the water float on it; nothing to level. One on the shoreline gets a little beach to stand on.
    if (h < WATER_Y - 0.5) return;
    // (With a tide, dry at high water too.)
    h = Math.max(h, w.tide ? w.tide.high + 0.5 : WATER_Y + 0.05);
    const r0 = radius + Math.max(0.8, cell * 1.5);
    out!.push({ x, z, h, r0, r1: r0 + Math.max(5, radius * 0.9) });
  };
  const baseR = m.baseRadius + 0.4;
  add(0, LAYOUT_BASE_Z * scaleZ, baseR);
  add(0, -LAYOUT_BASE_Z * scaleZ, baseR);
  if (m.gigantic) for (const [ou, ov] of OUTPOSTS) add(ou * scaleX, ov * scaleZ, baseR);
  const stations = m.gigantic ? [...STATION_SPOTS, ...GIGANTIC_STATION_SPOTS] : STATION_SPOTS;
  // Horde puts its defended base on the middle spot, so that one is graded to a base's size.
  for (const [u, v] of stations) add(u * scaleX, v * scaleZ, u === 0 && v === 0 ? baseR : 2.5);
  if (w.buildings) for (const b of w.buildings) add(b.u * scaleX, b.v * scaleZ, Math.hypot(b.w, b.d) * 0.5);
  // Conquest flag plinths (the middle one is already the middle station's).
  if (w.conquest) for (const [u, v] of [[-24, 52], [24, -52], [-CONQUEST_FLANK_U, 0], [CONQUEST_FLANK_U, 0]]) add(u * scaleX, v * scaleZ, 3.6);
  footingCache.set(key, out);
  lastFooting = { w, m, scaleX, scaleZ, bXs, bWidth, out };
  return out;
}

/** Pure base island height (without bridge decks), safe for off-singleton baking. */
export function evalBaseHeight(
  w: WorldDef,
  m: MapDef,
  scaleX: number,
  scaleZ: number,
  bXs: readonly number[],
  bWidth: number,
  x: number,
  z: number,
): number {
  let h = rawBaseHeight(w, m, scaleX, scaleZ, bXs, bWidth, x, z);
  for (const f of footingsFor(w, m, scaleX, scaleZ, bXs, bWidth)) {
    const dx = x - f.x;
    const dz = z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= f.r1 * f.r1) continue;
    const d = Math.sqrt(d2);
    const k = d <= f.r0 ? 1 : smooth(1 - (d - f.r0) / (f.r1 - f.r0));
    h += (f.h - h) * k;
  }
  return h;
}

function rawBaseHeight(
  w: WorldDef,
  m: MapDef,
  scaleX: number,
  scaleZ: number,
  bXs: readonly number[],
  bWidth: number,
  x: number,
  z: number,
): number {
  const u = x / scaleX;
  const v = z / scaleZ;
  let f = Math.max(lobe(u, v, 0, 0, 40, 32), lobe(u, v, 0, HOME_V, 34, 32), lobe(u, v, 0, -HOME_V, 34, 32));
  const allLand = w.ground === "land";
  const openConquest = !!w.conquest;
  const inside = allLand
    ? smooth(clamp01((LAYOUT_HALF_X - 1 - Math.abs(u)) / 4)) * smooth(clamp01((LAYOUT_HALF_Z - 1 - Math.abs(v)) / 4))
    : openConquest
      ? smooth(clamp01((LAYOUT_HALF_X - 4 - Math.abs(u)) / 7)) * smooth(clamp01((LAYOUT_HALF_Z - 6 - Math.abs(v)) / 10))
      : 0;
  if (allLand) f = Math.max(f, 0.45 * inside - 0.4 * (1 - inside));
  else if (openConquest) f = Math.max(f, 0.64 * inside - 0.35 * (1 - inside));
  const land = clamp01((f - 0.08) * 3);
  const rolls = 1.3 * Math.cos(u * 0.13) * Math.cos(v * 0.1) + 0.8 * Math.cos((u - v) * 0.07);
  const lagoons = 5.5 * w.lagoons * (bump(u - 13, v + 6, 55) + bump(u + 13, v - 6, 55));
  const hills = 3.2 * (bump(u + 20, v - 66, 90) + bump(u - 20, v + 66, 90));
  let h = DOME * f + (rolls + hills) * land - lagoons - 1.2;
  let still = NaN;
  if (w.id !== "home") h += w.shape(u, v, land) * (still = calmAt(w, m, bXs, bWidth, x, u, v));
  if (m.gigantic) {
    const lakes = w.liquid === "lava" || allLand || openConquest ? 0 : 1;
    h -= 6 * lakes * (bump(u + 26, v + 14, 70) + bump(u - 26, v - 14, 70));
    h -= 5 * lakes * (bump(u - 22, v - 82, 40) + bump(u + 22, v + 82, 40));
    h += 3 * land * (bump(u + 24, v - 46, 60) + bump(u - 24, v + 46, 60));
    let pad = 0;
    for (const [ou, ov] of OUTPOSTS) pad = Math.max(pad, bump(u - ou, v - ov, 40));
    h = Math.max(h, h * (1 - pad) + 2.6 * pad);
  }
  if (w.fill) {
    const k = w.fill(u, v) * (still === still ? still : calmAt(w, m, bXs, bWidth, x, u, v));
    if (k > 0) h += (Math.max(h, 1.6) - h) * Math.min(1, k);
  }
  // Keep diagonal Conquest control flag pads dry and level.
  if (openConquest) {
    const cPad = Math.max(
      bump(u + 24, v - 52, 72),
      bump(u, v, 76),
      bump(u - 24, v + 52, 72),
      bump(u + CONQUEST_FLANK_U, v, 72),
      bump(u - CONQUEST_FLANK_U, v, 72),
    );
    if (cPad > 0.01) h = Math.max(h, h * (1 - cPad) + 2.4 * cPad);
  }
  if (allLand) h = Math.max(h, 0.5 * inside - 4 * (1 - inside));
  if (w.cut) h = w.cut(x, z, scaleX, scaleZ, h);
  return Math.max(h, -6);
}

/** Pure analytic bridge deck height at (x, z), or -Infinity when clear of bridge channels. */
export function evalBridgeHeight(scaleZ: number, bXs: readonly number[], bWidth: number, x: number, z: number): number {
  if (!bXs.length) return -Infinity;
  const v = z / scaleZ;
  const b = bridgeAt(bXs, bWidth, x, v);
  return b > 0.01 ? DOME * b - 1.2 : -Infinity;
}

function heightAt(x: number, z: number): number {
  const h = evalBaseHeight(world, map, sx, sz, bridgeXs, bridgeWidth, x, z);
  const bh = evalBridgeHeight(sz, bridgeXs, bridgeWidth, x, z);
  return bh > h ? bh : h;
}

/** Where an animal rests: the ground, or the water surface over water. */
export function surfaceHeight(x: number, z: number): number {
  return Math.max(groundHeight(x, z), SEA_Y);
}

export function isWater(x: number, z: number): boolean {
  return groundHeight(x, z) <= SEA_Y;
}

/** True on a bridge deck, for drawing planks. */
export function onBridge(x: number, z: number): boolean {
  const v = z / sz;
  return bridge(x, v) > 0.19 && Math.abs(Math.abs(v) - LAYOUT_EDGE) < 9;
}

/** 0..1 mask for dirt paths / snowy roads / harbor quays on maps that define them. */
export function roadStrength(x: number, z: number): number {
  // (No paving where the tide comes in: a road stops at the sandbar.)
  if (!world.road || groundHeight(x, z) <= (world.tide ? world.tide.high : WATER_Y) + 0.2) return 0;
  return world.road(x / sx, z / sz);
}

/**
 * Capture zone radius (in meters) around each Conquest Control flag. v1.1 widened it from 16 m to 26 m.
 * Headless 128v128 sweep on the 5-point layout (3 worlds x 2 seeds, 240 s each; 16 / 20 / 26 / 30 m):
 * at 16 m the Center circle averaged 16.6 animals, about 0.021 per m², twice the open-field fight density
 * (about 0.010 per m²), so the middle fight was a pile on one spot. At 26 m it holds 26.6 (about 0.0125 per m²),
 * the home flags are occupied 83% of the time instead of 66%, and first capture comes at 15 s instead of 18 s.
 * Knockouts per player-minute (0.46 to 0.50) and flips per minute (14 to 15) don't move across the sweep,
 * and 30 m adds little over 26 m. The Axolotl healing flag keeps its own 16 m (tune.healFlagRadius).
 */
export const CONQUEST_CAP_RADIUS = 26;
/** The two v1.1 flank points sit this far from the center, across the map (layout units, +-209 m on the Conquest map). */
export const CONQUEST_FLANK_U = 34;

/**
 * Five Conquest Control points (point-symmetric). Indices 0-2 keep their v1.0 meaning (home flag of
 * team 0, center, home flag of team 1) so old logic that picks them by index still works; 3 and 4 are
 * the v1.1 flank points on the center line, west (team 0's side) and east (team 1's side).
 */
export function conquestFlagSpots(): Array<{ name: string; x: number; z: number; homeOf: 0 | 1 | -1 }> {
  return [
    { name: "Flag One", x: -24 * sx, z: 52 * sz, homeOf: 0 },
    { name: "Center Flag", x: 0, z: 0, homeOf: -1 },
    { name: "North Flag", x: 24 * sx, z: -52 * sz, homeOf: 1 },
    { name: "West Flank", x: -CONQUEST_FLANK_U * sx, z: 0, homeOf: -1 },
    { name: "East Flank", x: CONQUEST_FLANK_U * sx, z: 0, homeOf: -1 },
  ];
}

/** Destructible buildings scaled into world meters for the current map/world. */
export function worldBuildingSpots(): Array<BuildingSpot & { x: number; z: number; y: number }> {
  if (!world.buildings) return [];
  return world.buildings
    .map((b) => {
      const x = b.u * sx;
      const z = b.v * sz;
      return { ...b, x, z, y: groundHeight(x, z) };
    })
    .filter((b) => b.y > WATER_Y + 0.3);
}

/** Enterable rock caves / tunnels scaled into world meters. */
export function worldCaveSpots(): Array<CaveSpot & { x: number; z: number; y: number }> {
  if (!world.caves) return [];
  return world.caves
    .map((c) => {
      const x = c.u * sx;
      const z = c.v * sz;
      return { ...c, x, z, y: groundHeight(x, z) };
    })
    .filter((c) => c.y > WATER_Y + 0.2);
}

/** Whose homeland a spot is in: team 0 (south), team 1 (north), or -1 for the middle. */
export function landOf(z: number): 0 | 1 | -1 {
  return z > ZONE_EDGE ? 0 : z < -ZONE_EDGE ? 1 : -1;
}

export function inWorld(x: number, z: number): boolean {
  return Math.abs(x) <= WORLD_HALF_X && Math.abs(z) <= WORLD_HALF_Z;
}

/** Outpost bases on the current map as [x, z, team]; none on the smaller maps. */
export function outposts(): Array<[number, number, 0 | 1]> {
  if (!map.gigantic) return [];
  return OUTPOSTS.map(([u, v]) => [u * sx, v * sz, v > 0 ? 0 : 1]);
}

/** A point given in layout units, placed on the current map. */
export function fromLayout(u: number, v: number): [number, number] {
  return [u * sx, v * sz];
}

/** 1 on open ground, falling to 0 on each base pad and where a bridge lands, so worlds never tilt them. */
function calmAt(w: WorldDef, m: MapDef, bXs: readonly number[], bWidth: number, x: number, u: number, v: number): number {
  let c = (1 - bump(u, v - LAYOUT_BASE_Z, 110)) * (1 - bump(u, v + LAYOUT_BASE_Z, 110));
  if (m.gigantic) for (const [ou, ov] of OUTPOSTS) c *= 1 - bump(u - ou, v - ov, 60);
  if (w.conquest) {
    c *= (1 - bump(u + 24, v - 52, 85)) * (1 - bump(u, v, 85)) * (1 - bump(u - 24, v + 52, 85));
    c *= (1 - bump(u + CONQUEST_FLANK_U, v, 85)) * (1 - bump(u - CONQUEST_FLANK_U, v, 85));
  }
  const landing = 1 - smooth(clamp01((Math.abs(Math.abs(v) - LAYOUT_EDGE) - 6) / 8));
  if (landing > 0) {
    let near = 0;
    for (const bx of bXs) near = Math.max(near, Math.exp(-((x - bx) ** 2) / (bWidth * 3)));
    c *= 1 - landing * near;
  }
  return c;
}

function lobe(u: number, v: number, cu: number, cv: number, ru: number, rv: number): number {
  const du = (u - cu) / ru;
  const dv = (v - cv) / rv;
  return 1 - du * du - dv * dv;
}

/** Bridge decks: laid out along the channel in layout units, but a fixed width in meters. */
function bridgeAt(bXs: readonly number[], bWidth: number, x: number, v: number): number {
  const along = 1 - smooth(clamp01((Math.abs(Math.abs(v) - LAYOUT_EDGE) - 8) / 5));
  if (along <= 0) return 0;
  let across = 0;
  for (const bx of bXs) across = Math.max(across, Math.exp(-((x - bx) ** 2) / bWidth));
  return 0.45 * across * along;
}

function bridge(x: number, v: number): number {
  return bridgeAt(bridgeXs, bridgeWidth, x, v);
}

function bump(du: number, dv: number, spread: number): number {
  return Math.exp(-(du * du + dv * dv) / spread);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
