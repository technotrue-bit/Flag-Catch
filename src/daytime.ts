/**
 * Time of day: the same island in morning, midday, sunset or night light.
 * Each one recolors the world's palette and sets how strong the sun and sky
 * fill are; night keeps enough light to play by, with a cool moon for a sun.
 *
 * Purely for looks, picked per match on this phone (see pickDaytime), so it
 * never touches the match and online players may each see their own.
 */
import type { WorldPalette } from "./worlds";

export type Daytime = "morning" | "day" | "sunset" | "night";
export type DaytimeSetting = "random" | "day" | "clock";
export const DAYTIME_OPTIONS: readonly DaytimeSetting[] = ["random", "day", "clock"];

/** What the real clock says it is, by the hour (0-23). */
export function daytimeAt(hour: number): Daytime {
  if (hour >= 5 && hour < 9) return "morning";
  if (hour >= 9 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

/**
 * This match's light. "random" is mostly midday with the others now and
 * then; `roll` is 0..1. Snowy and lava worlds keep their own light at night
 * too, so they read as themselves.
 */
export function pickDaytime(setting: DaytimeSetting, roll: number, hour: number): Daytime {
  if (setting === "day") return "day";
  if (setting === "clock") return daytimeAt(hour);
  if (roll < 0.55) return "day";
  if (roll < 0.72) return "sunset";
  if (roll < 0.87) return "morning";
  return "night";
}

/** How each light changes the palette: a tint and how far toward it, for sky, ground and fill. */
interface Grade {
  sky: [string, number];
  horizon: [string, number];
  fog: [string, number];
  ground: [string, number];
  water: [string, number];
  hemiSky: [string, number];
  hemiGround: [string, number];
  sun: [string, number];
  /** Sun and sky fill strength, times the usual. */
  sunPower: number;
  fillPower: number;
}

const GRADES: Record<Exclude<Daytime, "day">, Grade> = {
  // Dawn: a soft peach-gold sun low over a pale blue sky, so lit sides warm
  // and shade stays cool and fresh; a peach horizon and a light morning
  // haze over the distance (see atmos.ts).
  morning: {
    sky: ["#8fb9e8", 0.4],
    horizon: ["#ffc8a8", 0.62],
    fog: ["#f6d2c4", 0.55],
    ground: ["#ffe2c4", 0.06],
    water: ["#cfe0f0", 0.18],
    hemiSky: ["#a9c2f0", 0.45],
    hemiGround: ["#b8a6a0", 0.25],
    sun: ["#ffc890", 0.7],
    sunPower: 0.95,
    fillPower: 0.9,
  },
  // Golden hour: a strong golden sun (yellow gold, not orange, so the grass
  // glows warm yellow green rather than going olive) and a rosy fill from the
  // pink sky, so shade goes rose rather than grey; the distance melts into
  // warm haze (see atmos.ts), so ground and sky share one light.
  sunset: {
    sky: ["#5a58ae", 0.58],
    horizon: ["#ffa27e", 0.7],
    fog: ["#ff9f86", 0.72],
    ground: ["#ffc070", 0.08],
    water: ["#ff9d8a", 0.22],
    hemiSky: ["#f0a8c0", 0.6],
    hemiGround: ["#8a5d7c", 0.32],
    sun: ["#ffc86a", 0.88],
    sunPower: 1.1,
    fillPower: 0.78,
  },
  night: {
    sky: ["#141b45", 0.82],
    horizon: ["#30407a", 0.75],
    fog: ["#2b3768", 0.72],
    ground: ["#3a4a8a", 0.34],
    water: ["#1d2a66", 0.45],
    hemiSky: ["#7d8fd8", 0.6],
    hemiGround: ["#2a2f55", 0.55],
    sun: ["#a8c0ff", 0.85],
    sunPower: 0.5,
    fillPower: 0.62,
  },
};

/** The gold the midday sun leans toward. */
const MIDDAY_SUN = "#ffca7c";

/** a toward b by k (0..1), as #rrggbb. */
export function mixHex(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * k);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

export interface DayLight {
  palette: WorldPalette;
  sunPower: number;
  fillPower: number;
}

/**
 * The palette and light strengths for `palette` at `time`. Midday keeps the
 * world's own colors and only changes its light: a strong pale-gold sun over
 * a weaker fill that takes much of the sky's own blue, so the sun has
 * authority (shadows read as masses) and shade reads cool while sunlit sides
 * warm, instead of everything sitting in one bright, even band.
 */
export function lightFor(palette: WorldPalette, time: Daytime): DayLight {
  if (time === "day") {
    return {
      palette: { ...palette, sun: mixHex(palette.sun, MIDDAY_SUN, 0.8), hemiSky: mixHex(palette.hemiSky, palette.skyTop, 0.7) },
      sunPower: 1.95,
      fillPower: 0.75,
    };
  }
  const g = GRADES[time];
  const m = (c: string, [to, k]: [string, number]) => mixHex(c, to, k);
  return {
    palette: {
      ...palette,
      skyTop: m(palette.skyTop, g.sky),
      skyHorizon: m(palette.skyHorizon, g.horizon),
      fog: m(palette.fog, g.fog),
      sand: m(palette.sand, g.ground),
      grassLow: m(palette.grassLow, g.ground),
      grassHigh: m(palette.grassHigh, g.ground),
      rock: m(palette.rock, g.ground),
      trunk: m(palette.trunk, g.ground),
      leaf: m(palette.leaf, g.ground),
      leafLight: m(palette.leafLight, g.ground),
      waterShallow: m(palette.waterShallow, g.water),
      waterDeep: m(palette.waterDeep, g.water),
      seabed: m(palette.seabed, g.water),
      hemiSky: m(palette.hemiSky, g.hemiSky),
      hemiGround: m(palette.hemiGround, g.hemiGround),
      sun: m(palette.sun, g.sun),
    },
    sunPower: g.sunPower,
    fillPower: g.fillPower,
  };
}

/** A color as three.js keeps it: linear red, green and blue. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** What matteLight's sum comes to on a clear midday on Home Isle, so that reads as 1. */
const MIDDAY_LIGHT = 0.86;

/**
 * The light falling on pale, matte stuff hanging just above open ground (blown dust), as the scene's toon lights
 * would light it: mostly the sky's fill from above, a little bounced up off the ground, and the sun by how high it
 * stands. Colors linear, `fill` and `sunPower` the lights' intensities, `sunUp` the sun direction's height; into
 * `out`, about 1 at a clear midday, never past 1.15 (a lightning flash).
 */
export function matteLight(sky: Rgb, ground: Rgb, fill: number, sun: Rgb, sunPower: number, sunUp: number, out: Rgb): Rgb {
  const s = sunPower * Math.max(0, sunUp) * 0.7;
  const k = 1 / (Math.PI * MIDDAY_LIGHT);
  out.r = Math.min(1.15, (sky.r * 0.75 * fill + ground.r * 0.25 * fill + sun.r * s) * k);
  out.g = Math.min(1.15, (sky.g * 0.75 * fill + ground.g * 0.25 * fill + sun.g * s) * k);
  out.b = Math.min(1.15, (sky.b * 0.75 * fill + ground.b * 0.25 * fill + sun.b * s) * k);
  return out;
}

/** The name shown in Settings and on the loading line. */
export const DAYTIME_NAMES: Record<Daytime, string> = { morning: "Morning", day: "Midday", sunset: "Sunset", night: "Night" };
