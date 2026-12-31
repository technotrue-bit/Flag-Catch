/**
 * Worlds of Flag Pop v0.5: the eight classic islands plus three huge
 * Conquest Control battlegrounds:
 *   - Autumn Timberlands (fall forest, distant fairgrounds, stormy windy look, caves, dirt paths, water, destructible buildings)
 *   - Snow Peak Village  (alpine snow resort, frozen streams, stone tunnels, destructible lodges)
 *   - Coastal Harbor City (seaside port town, piers, canals, sea caves, destructible warehouses)
 *
 * Every terrain shape is point symmetric at (u, v) and (-u, -v) so neither
 * team gets the better ground. Pure data and math: safe in node.
 */
import { cutChannels } from "./channels";

export type WorldId =
  | "home"
  | "reef"
  | "bluffs"
  | "frost"
  | "lagoon"
  | "storm"
  | "dunes"
  | "lava"
  | "timberlands"
  | "snowpeak"
  | "harbor";

export type TreeStyle = "round" | "palm" | "pine" | "cactus" | "crystal" | "dead" | "autumn";
export type BuildingTheme = "cabin" | "lodge" | "warehouse";

export interface WorldPalette {
  skyTop: string;
  skyHorizon: string;
  fog: string;
  sand: string;
  grassLow: string;
  grassHigh: string;
  rock: string;
  waterShallow: string;
  waterDeep: string;
  seabed: string;
  foam: string;
  trunk: string;
  leaf: string;
  leafLight: string;
  /** Sky and ground colors of the soft fill light. */
  hemiSky: string;
  hemiGround: string;
  sun: string;
}

export interface BuildingSpot {
  /** Layout units (u, v). */
  u: number;
  v: number;
  /** Yaw in radians. */
  rot: number;
  /** Width & depth in world meters. */
  w: number;
  d: number;
  h: number;
  maxHp: number;
}

export interface CaveSpot {
  /** Layout units (u, v). */
  u: number;
  v: number;
  /** Arch orientation in radians. */
  rot: number;
  /** Span width and arch height in meters. */
  span: number;
  height: number;
}

export interface WorldDef {
  id: WorldId;
  name: string;
  /** One line for the world pick. */
  blurb: string;
  /** Best animals & best modes displayed on the Map Picker. */
  bestAnimals: readonly string[];
  bestModes: readonly string[];
  /** Dedicated Conquest Control map (playable in Conquest and also inspectable/selectable). */
  conquest?: boolean;
  /** Dramatic stormy & windy visuals without physical wind push (e.g. Autumn Timberlands). */
  visualStorm?: boolean;
  /** Distant fairgrounds horizon landmark (Autumn Timberlands). */
  fairgrounds?: boolean;
  /** Theme for destructible buildings on this map. */
  buildingTheme?: BuildingTheme;
  /** Destructible buildings in layout units. */
  buildings?: readonly BuildingSpot[];
  /** Enterable caves / rock tunnels in layout units. */
  caves?: readonly CaveSpot[];
  /** Optional dirt-path / road mask (0..1) in layout units. */
  road?: (u: number, v: number) => number;
  palette: WorldPalette;
  tree: TreeStyle;
  /** Tree count compared with Home Isle. */
  trees: number;
  /** Flower patch count compared with Home Isle; 0 for none. */
  flowers: number;
  petals: string[];
  fogNear: number;
  fogFar: number;
  /** How deep the two middle lagoons are cut; 1 is Home Isle. */
  lagoons: number;
  /** Bridge deck width compared with Home Isle. */
  bridgeWidth: number;
  /** The channels and sea: water you swim in, or lava that burns. */
  liquid: "water" | "lava";
  /** Land slides like ice. */
  ice: boolean;
  /** Swirling wind and lightning strikes (with wind physics). */
  storm: boolean;
  /**
   * The ground's overall shape: three islands split by channels (with bridges), all land with no water to cross, or
   * open sea with only a sand bar under each base and power up station (no bridges either).
   */
  ground: "isles" | "land" | "sea";
  /**
   * How much of each spot, channels and sea included, is filled in as flat land (0 to 1): land necks across the
   * channels, frozen sheets. Kept off the bases and where bridges land.
   */
  fill?: (u: number, v: number) => number;
  /** Extra height in layout units, already masked off the bases and bridges. */
  shape: (u: number, v: number, land: number) => number;
  /** The sea's level at low and at high tide, in meters, on a map with a tide (see tide.ts). */
  tide?: { low: number; high: number };
  /** Cuts into the finished ground, in world meters (see channels.ts): the height at (x, z) where it was `h`, on a map scaled sx by sz. */
  cut?: (x: number, z: number, sx: number, sz: number, h: number) => number;
}

const HOME_PALETTE: WorldPalette = {
  skyTop: "#7cc4f2",
  skyHorizon: "#d9f1ff",
  fog: "#cbe9fa",
  sand: "#f2dca4",
  grassLow: "#97d45b",
  grassHigh: "#72c24d",
  rock: "#b7a99a",
  waterShallow: "#5fd3d6",
  waterDeep: "#3aa6c9",
  seabed: "#2f8fa8",
  foam: "#fffbea",
  trunk: "#a8754f",
  leaf: "#5fb84a",
  leafLight: "#74c451",
  hemiSky: "#ffffff",
  hemiGround: "#9fd3a8",
  sun: "#fff6e6",
};

const bump = (du: number, dv: number, spread: number) => Math.exp(-(du * du + dv * dv) / spread);
/** The same bump at (u, v) and (-u, -v), so a shape stays fair. */
const pair = (u: number, v: number, cu: number, cv: number, spread: number) => bump(u - cu, v - cv, spread) + bump(u + cu, v + cv, spread);
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Symmetric building pairs for Conquest maps. */
function symBuildings(list: Array<[number, number, number, number, number, number, number]>): BuildingSpot[] {
  const out: BuildingSpot[] = [];
  for (const [u, v, rot, w, d, h, maxHp] of list) {
    out.push({ u, v, rot, w, d, h, maxHp });
    if (u !== 0 || v !== 0) out.push({ u: -u, v: -v, rot: rot + Math.PI, w, d, h, maxHp });
  }
  return out;
}

function symCaves(list: Array<[number, number, number, number, number]>): CaveSpot[] {
  const out: CaveSpot[] = [];
  for (const [u, v, rot, span, height] of list) {
    out.push({ u, v, rot, span, height });
    if (u !== 0 || v !== 0) out.push({ u: -u, v: -v, rot: rot + Math.PI, span, height });
  }
  return out;
}

/** Smooth 0..1 ribbon along segment (u1, v1) -> (u2, v2) in layout units. */
function roadSeg(u: number, v: number, u1: number, v1: number, u2: number, v2: number, spread: number): number {
  const du = u2 - u1;
  const dv = v2 - v1;
  const len2 = du * du + dv * dv || 1;
  const t = Math.max(0, Math.min(1, ((u - u1) * du + (v - v1) * dv) / len2));
  const px = u1 + du * t;
  const py = v1 + dv * t;
  return Math.exp(-((u - px) ** 2 + (v - py) ** 2) / spread);
}

/** Point-symmetric road segment pair so road(u, v) === road(-u, -v). */
function symRoad(u: number, v: number, u1: number, v1: number, u2: number, v2: number, spread = 12): number {
  return Math.max(roadSeg(u, v, u1, v1, u2, v2, spread), roadSeg(-u, -v, u1, v1, u2, v2, spread));
}

/** Harbor City's low and high water (m). */
const HARBOR_TIDE = { low: -1, high: 1 };

export const WORLDS: readonly WorldDef[] = [
  {
    id: "home",
    name: "Home Isle",
    blurb: "Gentle grass, sandy coves, and balanced twin bridges",
    bestAnimals: ["Rally Lion", "Turbo Wolf", "Dozer Mammoth"],
    bestModes: ["Capture", "Hoard", "Horde"],
    palette: HOME_PALETTE,
    tree: "round",
    trees: 1,
    flowers: 1,
    petals: ["#ff8fb1", "#ffd166", "#ffffff", "#b3a9ff", "#ff9f6b"],
    fogNear: 80,
    fogFar: 220,
    lagoons: 1,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    shape: () => 0,
  },
  {
    id: "reef",
    name: "Ring Reef",
    blurb: "Coral water rings carve fast lanes through the islands",
    bestAnimals: ["Shark Carrier", "Dash Panther", "Mech Frog"],
    bestModes: ["Capture", "Hoard"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#6fb8f0",
      skyHorizon: "#e2f4ff",
      sand: "#f7e4b8",
      grassLow: "#a2dd69",
      grassHigh: "#7ec75b",
      rock: "#d9a38f",
      waterShallow: "#4fe0d2",
      waterDeep: "#2a9fc2",
      seabed: "#3fb2b6",
      leaf: "#48b159",
      leafLight: "#82d56d",
    },
    tree: "palm",
    trees: 0.8,
    flowers: 0.6,
    petals: ["#ff7aa8", "#ffffff", "#ffd166"],
    fogNear: 90,
    fogFar: 240,
    lagoons: 1.9,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    shape(u, v, land) {
      const ring = (cu: number, cv: number, r: number) => {
        const du = u - cu;
        const dv = (v - cv) * 0.8;
        const d = Math.hypot(du, dv);
        const a = Math.atan2(dv, du);
        const gaps = smooth((Math.abs(Math.cos(2 * a)) - 0.25) / 0.2);
        return Math.exp(-((d - r) ** 2) / 8) * gaps;
      };
      const dry = 1 - Math.min(1, pair(u, v, 16, 20, 24) + pair(u, v, -18, 16, 24));
      const rings = (ring(0, 0, 21) + ring(0, 70, 17) + ring(0, -70, 17)) * dry;
      const coral = 2.2 * (pair(u, v, 28, 10, 8) + pair(u, v, -30, 52, 10) + pair(u, v, 8, 30, 6));
      return land * (coral - 5.5 * rings);
    },
  },
  {
    id: "bluffs",
    name: "Bumpy Bluffs",
    blurb: "Rolling golden hills, lookout bluffs, and flank land necks",
    bestAnimals: ["Dash Panther", "Big Rig Duck", "Turbo Wolf"],
    bestModes: ["Deathmatch", "Horde", "Capture"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#f5b38a",
      skyHorizon: "#ffe6cc",
      fog: "#ffe0c4",
      sand: "#f0d39a",
      grassLow: "#b4d468",
      grassHigh: "#8fbf55",
      rock: "#c79b72",
      waterShallow: "#6ccfd0",
      waterDeep: "#4aa0b8",
      trunk: "#9b6a45",
      leaf: "#d98a3c",
      leafLight: "#f2b45a",
      hemiGround: "#d7c08a",
      sun: "#ffe2c0",
    },
    tree: "round",
    trees: 0.8,
    flowers: 0.8,
    petals: ["#ffd166", "#ff9f6b", "#ffffff"],
    fogNear: 80,
    fogFar: 220,
    lagoons: 0.7,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    fill: (u, v) => {
      const neck = (cu: number, cv: number) => Math.exp(-((u - cu) ** 2) / 45 - ((v - cv) ** 2) / 260);
      return Math.min(1, 1.6 * (neck(26, 36) + neck(-26, 36) + neck(26, -36) + neck(-26, -36)));
    },
    shape(u, v, land) {
      const bumps = 1.5 * Math.cos(u * 0.32) * Math.cos(v * 0.27) + 0.9 * Math.cos(u * 0.19 + v * 0.23) * Math.cos(u * 0.19 - v * 0.23);
      const bluffs = 4.2 * (pair(u, v, 30, 12, 50) + pair(u, v, -26, 58, 45));
      return land * (bumps + bluffs);
    },
  },
  {
    id: "frost",
    name: "Frost Floe",
    blurb: "Frozen channels and slippery ice sheets; drift every corner",
    bestAnimals: ["Sled Penguin", "Dozer Mammoth", "Stealth Eagle"],
    bestModes: ["Capture", "Deathmatch"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#9cc9ec",
      skyHorizon: "#eef7ff",
      fog: "#e4f1fb",
      sand: "#dfe9f2",
      grassLow: "#f4f8fc",
      grassHigh: "#e3edf7",
      rock: "#a9b8c9",
      waterShallow: "#7fc3e0",
      waterDeep: "#3f86b8",
      seabed: "#3a6f99",
      foam: "#ffffff",
      trunk: "#7a5a46",
      leaf: "#3f7f6a",
      leafLight: "#e9f3f8",
      hemiSky: "#f2f8ff",
      hemiGround: "#c4d6e6",
      sun: "#f4f8ff",
    },
    tree: "pine",
    trees: 0.9,
    flowers: 0,
    petals: [],
    fogNear: 60,
    fogFar: 190,
    lagoons: 1,
    bridgeWidth: 1,
    liquid: "water",
    ice: true,
    storm: false,
    ground: "isles",
    fill: (u, v) => {
      const dv = (Math.abs(v) - 35) / 17;
      const du = u / 42;
      const band = smooth((1 - dv * dv - du * du) / 0.35);
      const holes = Math.min(1, 1.4 * (pair(u, v, 30, 34, 30) + pair(u, v, -2, 38, 22) + pair(u, v, -32, 33, 26)));
      return band * (1 - holes);
    },
    shape(u, v, land) {
      const ridges = 1.6 * (pair(u, v, 34, 20, 60) + pair(u, v, 20, 100, 70));
      return land * (ridges - 0.6 * Math.cos(u * 0.13) * Math.cos(v * 0.1));
    },
  },
  {
    id: "lagoon",
    name: "Deep Lagoon",
    blurb: "Wide open turquoise sea with sandbars; swimmers & flyers shine",
    bestAnimals: ["Shark Carrier", "Glide Fish", "Stealth Eagle"],
    bestModes: ["Capture", "Hoard"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#5aa9ea",
      skyHorizon: "#d6f0ff",
      waterShallow: "#3fd0e0",
      waterDeep: "#1f7fbf",
      seabed: "#1e6f9f",
      leaf: "#36a656",
      leafLight: "#69ce6d",
    },
    tree: "palm",
    trees: 0.6,
    flowers: 0.5,
    petals: ["#ff8fb1", "#ffffff"],
    fogNear: 90,
    fogFar: 250,
    lagoons: 2,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "sea",
    shape(u, v, land) {
      const keep = bump(u, v, 26) + pair(u, v, 16, 20, 26) + pair(u, v, -18, 16, 26) + pair(u, v, -12, 52, 26) + pair(u, v, 0, 22, 26) + pair(u, v, -24, 60, 26);
      return land * (-6 + 6.4 * Math.min(1, keep));
    },
  },
  {
    id: "storm",
    name: "Storm Spire",
    blurb: "Swirling gale gusts and lightning craters that uncover power-ups",
    bestAnimals: ["Dozer Mammoth", "Rally Lion", "Ski Croc"],
    bestModes: ["Deathmatch", "Capture", "Horde"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#6f7fa6",
      skyHorizon: "#c3cbe0",
      fog: "#b9c3d9",
      sand: "#d8cfb4",
      grassLow: "#85b671",
      grassHigh: "#649d61",
      rock: "#8f8aa0",
      waterShallow: "#5fb3c0",
      waterDeep: "#3a7f9f",
      seabed: "#2f6a86",
      leaf: "#488d4d",
      leafLight: "#69a964",
      hemiSky: "#dfe4f2",
      hemiGround: "#7f9a8a",
      sun: "#e8ecff",
    },
    tree: "round",
    trees: 0.6,
    flowers: 0.4,
    petals: ["#b3a9ff", "#ffffff"],
    fogNear: 70,
    fogFar: 210,
    lagoons: 0.6,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: true,
    ground: "isles",
    shape(u, v, land) {
      const d = Math.hypot(u, v);
      const spire = 11 * smooth(1 - (d - 2) / 5);
      return land * (spire - 0.7 * Math.cos(u * 0.13) * Math.cos(v * 0.1));
    },
  },
  {
    id: "dunes",
    name: "Rust Dunes",
    blurb: "All-land red sandstone dunes and flat mesas with zero water",
    bestAnimals: ["Turbo Wolf", "Dash Panther", "Rally Lion"],
    bestModes: ["Horde", "Deathmatch", "Capture"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#f0a36f",
      skyHorizon: "#ffe1c2",
      fog: "#f6cfa8",
      sand: "#f0b47a",
      grassLow: "#e39a5f",
      grassHigh: "#cf7f4a",
      rock: "#b5603f",
      waterShallow: "#5fc9c9",
      waterDeep: "#3a9aa8",
      seabed: "#a8704f",
      foam: "#fff1dc",
      trunk: "#8a5a3b",
      leaf: "#6faf5a",
      leafLight: "#9fd47a",
      hemiSky: "#fff0e0",
      hemiGround: "#d98f5f",
      sun: "#ffe0bf",
    },
    tree: "cactus",
    trees: 0.5,
    flowers: 0.25,
    petals: ["#ff6b9a", "#ffd166"],
    fogNear: 60,
    fogFar: 190,
    lagoons: 0,
    bridgeWidth: 1,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "land",
    shape(u, v, land) {
      const dunes = 1.1 * Math.cos(u * 0.42 + v * 0.18) * Math.cos(u * 0.42 - v * 0.18);
      const mesa = (cu: number, cv: number, r: number) => {
        const a = smooth((r - Math.hypot(u - cu, v - cv)) / 3);
        const b = smooth((r - Math.hypot(u + cu, v + cv)) / 3);
        return a + b;
      };
      const mesas = 5 * (mesa(28, 14, 7) + mesa(-30, 56, 8) + mesa(-12, 24, 4));
      return land * (dunes + mesas);
    },
  },
  {
    id: "lava",
    name: "Lava Loop",
    blurb: "Molten channels and narrow bridges; high-stakes traversal",
    bestAnimals: ["Night Bat", "Stealth Eagle", "Big Rig Duck"],
    bestModes: ["Capture", "Deathmatch"],
    palette: {
      ...HOME_PALETTE,
      skyTop: "#4a3550",
      skyHorizon: "#c9785a",
      fog: "#8f5a52",
      sand: "#5a4a50",
      grassLow: "#6f6066",
      grassHigh: "#5a4d55",
      rock: "#3f3540",
      waterShallow: "#ff7a2f",
      waterDeep: "#e8452c",
      seabed: "#ff9f1c",
      foam: "#ffd166",
      trunk: "#3a2f36",
      leaf: "#2f2730",
      leafLight: "#4a3f48",
      hemiSky: "#ffd2b0",
      hemiGround: "#ff7a4a",
      sun: "#ffc79a",
    },
    tree: "dead",
    trees: 0.5,
    flowers: 0,
    petals: [],
    fogNear: 60,
    fogFar: 200,
    lagoons: 0,
    bridgeWidth: 0.55,
    liquid: "lava",
    ice: false,
    storm: false,
    ground: "isles",
    shape(u, v, land) {
      const crags = 1.2 * Math.cos(u * 0.3) * Math.cos(v * 0.22) + 2.6 * (pair(u, v, 26, 16, 20) + pair(u, v, -28, 54, 24));
      return land * crags;
    },
  },

  // ── CONQUEST CONTROL MAPS (3 Huge Dedicated Worlds) ─────────────────────

  {
    id: "timberlands",
    name: "Autumn Timberlands",
    blurb: "Wide stormy fall forest with diagonal roads, flank caves, creeks & destructible cabin towns",
    bestAnimals: ["Rally Lion", "Dozer Mammoth", "Turbo Wolf"],
    bestModes: ["Conquest", "Horde"],
    conquest: true,
    visualStorm: true,
    fairgrounds: true,
    buildingTheme: "cabin",
    buildings: symBuildings([
      // Flag One / North Flag cabin towns
      [-31, 44, 0.3, 8, 5.8, 4.8, 6],
      [-15, 60, -0.35, 7.5, 5.5, 4.6, 5],
      [-17, 38, 0.15, 7, 5.2, 4.5, 5],
      // Center crossroads outpost
      [11, 10, -0.25, 8.2, 5.8, 5.0, 6],
      [-12, 8, 1.2, 7.2, 5.2, 4.6, 5],
      // Opposite flank hamlet for wide squad fights
      [22, 34, 0.4, 8.5, 6.0, 5.2, 6],
      [28, 18, -0.2, 7.2, 5.2, 4.6, 5],
    ]),
    caves: symCaves([
      [-34, 14, 0.25, 11.5, 7.2],
      [32, 40, -0.45, 10.5, 6.8],
    ]),
    road(u, v) {
      // Main diagonal highway: Home Base -> Flag One (-24, 52) -> Center (0, 0) -> North Flag (24, -52) -> Enemy Base
      const homeToF1 = symRoad(u, v, 0, 84, -24, 52, 13);
      const diag = symRoad(u, v, -24, 52, 0, 0, 14);
      // Wide outer flank trails looping through caves and opposite hamlets
      const eastFlank = symRoad(u, v, 0, 84, 24, 38, 11);
      const eastMid = symRoad(u, v, 24, 38, 32, -8, 11);
      const westFlank = symRoad(u, v, -24, 52, -34, 10, 10);
      const cross = symRoad(u, v, -34, 10, 0, 0, 10);
      return Math.min(1, Math.max(homeToF1, diag, eastFlank * 0.85, eastMid * 0.8, westFlank * 0.8, cross * 0.75));
    },
    palette: {
      skyTop: "#495870",
      skyHorizon: "#a89f96",
      fog: "#8b8992",
      sand: "#a67c52",
      grassLow: "#7b8a3f",
      grassHigh: "#5e7032",
      rock: "#6c6460",
      waterShallow: "#4d8a8c",
      waterDeep: "#2c5a68",
      seabed: "#30484c",
      foam: "#dce5e8",
      trunk: "#5c3d28",
      leaf: "#c85a24",
      leafLight: "#e89a2c",
      hemiSky: "#cbd3e0",
      hemiGround: "#6c593c",
      sun: "#f4d0a4",
    },
    tree: "autumn",
    trees: 1.75,
    flowers: 0.7,
    petals: ["#e8832a", "#f2c14e", "#c84b31", "#f4e3c1"],
    fogNear: 120,
    fogFar: 420,
    lagoons: 0.45,
    bridgeWidth: 1.25,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    shape(u, v, land) {
      const hills = 1.7 * Math.cos(u * 0.14) * Math.cos(v * 0.1) + 1.0 * Math.sin((u + v) * 0.08) * Math.sin((u - v) * 0.08);
      const ridges = 3.4 * (pair(u, v, -34, 14, 48) + pair(u, v, 32, 40, 52));
      const ponds = -4.2 * pair(u, v, 20, -40, 26);
      return land * (hills + ridges + ponds);
    },
  },
  {
    id: "snowpeak",
    name: "Snow Peak Village",
    blurb: "Open alpine valley with pine ridges, mountain tunnels, frozen ponds & destructible lodges",
    bestAnimals: ["Dozer Mammoth", "Sled Penguin", "Stealth Eagle"],
    bestModes: ["Conquest", "Horde"],
    conquest: true,
    buildingTheme: "lodge",
    buildings: symBuildings([
      [-30, 48, 0.2, 8.4, 6.0, 5.4, 6],
      [-16, 62, -0.25, 7.6, 5.6, 5.0, 5],
      [-14, 36, 0.1, 7.8, 5.8, 5.2, 6],
      [12, 12, 0.3, 8.6, 6.2, 5.6, 6],
      [-14, 6, -0.35, 7.4, 5.4, 4.8, 5],
      [24, 32, -0.2, 8.8, 6.2, 5.6, 7],
      [28, 12, 0.25, 7.4, 5.4, 5.0, 5],
    ]),
    caves: symCaves([
      [34, 18, -0.25, 11.5, 7.2],
      [-32, 34, 0.35, 10.5, 6.8],
    ]),
    road(u, v) {
      const homeToF1 = symRoad(u, v, 0, 84, -24, 52, 14);
      const diag = symRoad(u, v, -24, 52, 0, 0, 15);
      const ridgeEast = symRoad(u, v, 0, 84, 24, 32, 11);
      const ridgeRun = symRoad(u, v, 24, 32, 34, -14, 11);
      const westPass = symRoad(u, v, -24, 52, -32, 16, 10);
      const villageCross = symRoad(u, v, 24, 32, 0, 0, 10);
      return Math.min(1, Math.max(homeToF1, diag, ridgeEast * 0.85, ridgeRun * 0.8, westPass * 0.8, villageCross * 0.75));
    },
    palette: {
      skyTop: "#7bb3e0",
      skyHorizon: "#e7f3ff",
      fog: "#d8eaf7",
      sand: "#c7d6e6",
      grassLow: "#ebf3fa",
      grassHigh: "#d7e6f5",
      rock: "#7d8fa3",
      waterShallow: "#6ec4e2",
      waterDeep: "#2c6d9c",
      seabed: "#265173",
      foam: "#ffffff",
      trunk: "#694a36",
      leaf: "#2b634f",
      leafLight: "#dfeef7",
      hemiSky: "#eef6ff",
      hemiGround: "#a8bfd4",
      sun: "#fff7ea",
    },
    tree: "pine",
    trees: 1.45,
    flowers: 0,
    petals: [],
    fogNear: 110,
    fogFar: 400,
    lagoons: 0.35,
    bridgeWidth: 1.3,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    shape(u, v, land) {
      const alpine = 2.0 * Math.cos(u * 0.13) * Math.cos(v * 0.09) + 4.0 * (pair(u, v, 34, 18, 52) + pair(u, v, -32, 34, 50));
      const tarn = -4.2 * pair(u, v, 20, -42, 24);
      return land * (alpine + tarn);
    },
  },
  {
    id: "harbor",
    name: "Coastal Harbor City",
    blurb: "A seaside port with a tide: sandbars for wheels, then channels for ships & swimmers",
    bestAnimals: ["Shark Carrier", "Turbo Wolf", "Glide Fish"],
    bestModes: ["Conquest", "Capture"],
    conquest: true,
    buildingTheme: "warehouse",
    buildings: symBuildings([
      [-32, 46, 0, 9.2, 6.0, 5.2, 6],
      [-15, 58, 0, 8.6, 5.8, 5.0, 6],
      [-16, 36, Math.PI * 0.5, 8.4, 5.8, 5.0, 5],
      [13, 10, Math.PI * 0.5, 9.0, 6.0, 5.2, 6],
      [-13, 10, Math.PI * 0.5, 9.0, 6.0, 5.2, 6],
      [22, 34, 0, 9.4, 6.2, 5.4, 6],
      // On the quay by the flank, clear of the channel.
      [29.5, 9, 0, 8.4, 5.6, 4.8, 5],
    ]),
    caves: symCaves([
      [-35, 14, 0.2, 11.5, 7.2],
      [34, 38, -0.3, 10.5, 6.8],
    ]),
    road(u, v) {
      const homeToF1 = symRoad(u, v, 0, 84, -24, 52, 14);
      const diag = symRoad(u, v, -24, 52, 0, 0, 15);
      const eastDock = symRoad(u, v, 0, 84, 24, 36, 12);
      const eastQuay = symRoad(u, v, 24, 36, 30, -10, 12);
      const westQuay = symRoad(u, v, -24, 52, -32, 12, 12);
      const plaza = symRoad(u, v, -24, 52, 22, 34, 10);
      return Math.min(1, Math.max(homeToF1, diag, eastDock * 0.9, eastQuay * 0.85, westQuay * 0.85, plaza * 0.75));
    },
    palette: {
      skyTop: "#5ea6df",
      skyHorizon: "#d6eeff",
      fog: "#c5e2f7",
      sand: "#e6cfa0",
      grassLow: "#83bb5b",
      grassHigh: "#689f4a",
      rock: "#8b929a",
      waterShallow: "#3bbcd0",
      waterDeep: "#1b78a8",
      seabed: "#1d5f82",
      foam: "#f5fcff",
      trunk: "#876144",
      leaf: "#4c9c4d",
      leafLight: "#6fbf60",
      hemiSky: "#f4f9ff",
      hemiGround: "#89a89a",
      sun: "#fff3da",
    },
    tree: "palm",
    trees: 0.95,
    flowers: 0.4,
    petals: ["#ff8fb1", "#ffd166", "#ffffff"],
    fogNear: 120,
    fogFar: 420,
    lagoons: 0.6,
    bridgeWidth: 1.45,
    liquid: "water",
    ice: false,
    storm: false,
    ground: "isles",
    shape(u, v, land) {
      // Open port terraces with symmetric harbor coves well off roads and stations.
      // The first pair lies on the main road, so it's only a dip there: that road stays dry at high tide.
      const coves = -2.4 * pair(u, v, 20, -40, 28) - 5.2 * pair(u, v, 14, 68, 22);
      const docks = 1.5 * (pair(u, v, 26, 22, 44) + pair(u, v, -28, 46, 44));
      return land * (docks + coves);
    },
    tide: HARBOR_TIDE,
    cut: (x, z, sx, sz, h) => cutChannels(x, z, sx, sz, h, HARBOR_TIDE.low, HARBOR_TIDE.high),
  },
];

export const WORLD_IDS = WORLDS.map((w) => w.id);

export function worldById(id: string): WorldDef {
  return WORLDS.find((w) => w.id === id) ?? WORLDS[0];
}

/**
 * Returns the maps playable for a given game mode:
 * - Conquest Control: its 3 huge dedicated battlegrounds (Autumn Timberlands, Snow Peak Village, Coastal Harbor City)
 * - Horde: all land-capable worlds (classic islands + Conquest towns, excluding open-sea Deep Lagoon), starter worlds first
 * - Classic modes (Capture, Hoard, Playful, Deathmatch): the 8 classic islands
 */
export function worldsForMode(mode: string): WorldDef[] {
  if (mode === "conquest") return WORLDS.filter((w) => !!w.conquest);
  if (mode === "horde") {
    const land = WORLDS.filter((w) => w.ground !== "sea");
    const starters = land.filter((w) => w.id === "home" || !!w.conquest);
    const rest = land.filter((w) => w.id !== "home" && !w.conquest);
    return [...starters, ...rest];
  }
  return WORLDS.filter((w) => !w.conquest);
}

