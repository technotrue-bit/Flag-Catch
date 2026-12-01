import type { WorldId } from "./worlds";

/**
 * Date-aware holiday decor selector and biome-tailored Christmas styling profiles
 * for Flag Pop. Automatically activates festive wonderland decor in December
 * (and Jan 1-3) and respects the Settings override ("auto" | "off" | "christmas" | "halloween").
 */
export type HolidayTheme = "none" | "christmas" | "halloween";
export type HolidaySetting = "auto" | "off" | "christmas" | "halloween";

export const HOLIDAY_OPTIONS: readonly HolidaySetting[] = ["auto", "off", "christmas", "halloween"];

export interface BiomeChristmasProfile {
  /** 0..1 intensity of powdery snow dusting blended onto flat & elevated terrain. */
  snowStrength: number;
  /** Terrain height (meters) where snow dusting begins to catch cleanly. */
  snowStartH: number;
  /** Snow / frost highlight color blended into terrain & tree tops. */
  frostTint: string;
  /** Subtle winter tint blended into sky top, sky horizon, and fog. */
  skyTopTint: string;
  skyHorizonTint: string;
  fogTint: string;
  /** 0..1 strength of sky/fog winter atmospheric blend. */
  skyBlend: number;
  /** 0..1 amount of snow frosting blended onto native tree canopy highlights. */
  foliageFrost: number;
  /** Gentle falling snow particle tuning for this biome. */
  snowfall: {
    color: string;
    count: number;
    size: number;
    fall: number;
    drift: number;
    opacity: number;
    slant: number;
  };
  /** Festive glowing light bulb palette tailored to this biome's atmosphere. */
  lightPalette: readonly [string, string, string, string, string];
  /** Relative density multiplier for hero glowing Christmas trees & candy canes. */
  treeScale: number;
  caneScale: number;
}

const CLASSIC_LIGHTS: readonly [string, string, string, string, string] = [
  "#ff4757", // holly crimson
  "#ffd166", // warm incandescent gold
  "#2ed573", // pine emerald
  "#54d2ff", // frosty ice blue
  "#fff8eb", // warm snow white
];

const COASTAL_LIGHTS: readonly [string, string, string, string, string] = [
  "#ff5e7e", // coral red
  "#ffe066", // warm lantern gold
  "#38ef7d", // mint emerald
  "#56e0ff", // sea ice cyan
  "#fffaf0", // pearl white
];

const HEARTH_LIGHTS: readonly [string, string, string, string, string] = [
  "#ff4d4d", // ruby red
  "#ffcf56", // ember gold
  "#fff3c4", // warm candle white
  "#ff8c42", // hearth amber
  "#52e08a", // holly green accent
];

const BIOME_CHRISTMAS_PROFILES: Record<WorldId, BiomeChristmasProfile> = {
  home: {
    snowStrength: 0.62,
    snowStartH: 1.05,
    frostTint: "#f2f8ff",
    skyTopTint: "#6db0e8",
    skyHorizonTint: "#e4f2ff",
    fogTint: "#d9ecfa",
    skyBlend: 0.35,
    foliageFrost: 0.52,
    snowfall: { color: "#ffffff", count: 780, size: 0.3, fall: -2.1, drift: 1.05, opacity: 0.86, slant: 0.9 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 1.0,
    caneScale: 1.0,
  },
  reef: {
    snowStrength: 0.34,
    snowStartH: 1.35,
    frostTint: "#eef8ff",
    skyTopTint: "#6bb8f2",
    skyHorizonTint: "#e8f6ff",
    fogTint: "#dcf1fc",
    skyBlend: 0.25,
    foliageFrost: 0.32,
    snowfall: { color: "#ffffff", count: 560, size: 0.27, fall: -1.8, drift: 1.35, opacity: 0.78, slant: 1.1 },
    lightPalette: COASTAL_LIGHTS,
    treeScale: 0.85,
    caneScale: 0.95,
  },
  bluffs: {
    snowStrength: 0.58,
    snowStartH: 1.15,
    frostTint: "#f8f4ee",
    skyTopTint: "#d6a99c",
    skyHorizonTint: "#f7e8dc",
    fogTint: "#efe1d6",
    skyBlend: 0.32,
    foliageFrost: 0.48,
    snowfall: { color: "#fffaf2", count: 720, size: 0.29, fall: -2.2, drift: 1.25, opacity: 0.84, slant: 1.2 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 1.0,
    caneScale: 1.0,
  },
  frost: {
    snowStrength: 0.88,
    snowStartH: 0.35,
    frostTint: "#f6fbff",
    skyTopTint: "#7eaee0",
    skyHorizonTint: "#eaf5ff",
    fogTint: "#e2f0fc",
    skyBlend: 0.3,
    foliageFrost: 0.65,
    snowfall: { color: "#ffffff", count: 1050, size: 0.34, fall: -2.5, drift: 1.15, opacity: 0.92, slant: 1.2 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 1.2,
    caneScale: 1.2,
  },
  lagoon: {
    snowStrength: 0.3,
    snowStartH: 1.25,
    frostTint: "#eef9ff",
    skyTopTint: "#5faee8",
    skyHorizonTint: "#e2f4ff",
    fogTint: "#d4ecfa",
    skyBlend: 0.22,
    foliageFrost: 0.28,
    snowfall: { color: "#ffffff", count: 520, size: 0.26, fall: -1.7, drift: 1.4, opacity: 0.76, slant: 1.0 },
    lightPalette: COASTAL_LIGHTS,
    treeScale: 0.75,
    caneScale: 0.85,
  },
  storm: {
    snowStrength: 0.56,
    snowStartH: 1.1,
    frostTint: "#e8f0ff",
    skyTopTint: "#5f749e",
    skyHorizonTint: "#c6d3e8",
    fogTint: "#bac8df",
    skyBlend: 0.3,
    foliageFrost: 0.46,
    snowfall: { color: "#eef6ff", count: 960, size: 0.3, fall: -3.2, drift: 2.8, opacity: 0.85, slant: 3.4 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 0.95,
    caneScale: 1.0,
  },
  dunes: {
    snowStrength: 0.38,
    snowStartH: 1.6,
    frostTint: "#faf2e6",
    skyTopTint: "#d6a48e",
    skyHorizonTint: "#f5e3d2",
    fogTint: "#edd8c4",
    skyBlend: 0.28,
    foliageFrost: 0.35,
    snowfall: { color: "#fff9ef", count: 540, size: 0.26, fall: -1.8, drift: 2.1, opacity: 0.75, slant: 1.8 },
    lightPalette: HEARTH_LIGHTS,
    treeScale: 0.95,
    caneScale: 1.0,
  },
  lava: {
    snowStrength: 0.28,
    snowStartH: 1.7,
    frostTint: "#dfe5f2",
    skyTopTint: "#3f3254",
    skyHorizonTint: "#b8746a",
    fogTint: "#855a5e",
    skyBlend: 0.24,
    foliageFrost: 0.22,
    snowfall: { color: "#fff5e4", count: 460, size: 0.25, fall: -1.6, drift: 1.2, opacity: 0.72, slant: 0.8 },
    lightPalette: HEARTH_LIGHTS,
    treeScale: 0.85,
    caneScale: 1.0,
  },
  timberlands: {
    snowStrength: 0.68,
    snowStartH: 1.0,
    frostTint: "#eff5fc",
    skyTopTint: "#5a7090",
    skyHorizonTint: "#cfd9e6",
    fogTint: "#bcc8d9",
    skyBlend: 0.45,
    foliageFrost: 0.56,
    snowfall: { color: "#ffffff", count: 1050, size: 0.33, fall: -3.0, drift: 2.2, opacity: 0.88, slant: 2.5 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 1.25,
    caneScale: 1.2,
  },
  snowpeak: {
    snowStrength: 0.92,
    snowStartH: 0.35,
    frostTint: "#f7fbff",
    skyTopTint: "#6ea7dc",
    skyHorizonTint: "#ebf5ff",
    fogTint: "#dfeefb",
    skyBlend: 0.3,
    foliageFrost: 0.7,
    snowfall: { color: "#ffffff", count: 1120, size: 0.35, fall: -2.8, drift: 1.5, opacity: 0.92, slant: 1.7 },
    lightPalette: CLASSIC_LIGHTS,
    treeScale: 1.35,
    caneScale: 1.25,
  },
  harbor: {
    snowStrength: 0.42,
    snowStartH: 1.1,
    frostTint: "#eff7ff",
    skyTopTint: "#63a3db",
    skyHorizonTint: "#dfeffc",
    fogTint: "#cfe5f7",
    skyBlend: 0.3,
    foliageFrost: 0.38,
    snowfall: { color: "#ffffff", count: 760, size: 0.29, fall: -2.2, drift: 1.5, opacity: 0.82, slant: 1.4 },
    lightPalette: COASTAL_LIGHTS,
    treeScale: 1.15,
    caneScale: 1.1,
  },
};

/** Resolve active holiday from system clock + user preference. */
export function detectHoliday(setting: HolidaySetting = "auto", now: Date = new Date()): HolidayTheme {
  if (setting === "off") return "none";
  if (setting === "christmas") return "christmas";
  if (setting === "halloween") return "halloween";
  const month = now.getMonth() + 1; // 1..12
  const day = now.getDate();
  if (month === 12 || (month === 1 && day <= 3)) return "christmas";
  if (month === 10 && day >= 15) return "halloween";
  return "none";
}

export function holidayLabel(theme: HolidayTheme): string {
  if (theme === "christmas") return "Holiday Lights";
  if (theme === "halloween") return "Harvest Glow";
  return "";
}

/** Look up the biome-tailored Christmas styling profile for any map. */
export function christmasProfileFor(worldId: WorldId): BiomeChristmasProfile {
  return BIOME_CHRISTMAS_PROFILES[worldId] ?? BIOME_CHRISTMAS_PROFILES.home;
}
