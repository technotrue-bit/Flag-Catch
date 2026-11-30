/**
 * Weather state & pluggable provider for Flag Pop v0.5.
 *
 * Standard rounds roll rain roughly 30% of the time (except Lava Loop and
 * arid Rust Dunes unless overridden). Storm Spire always brings lightning &
 * wind physics, while Autumn Timberlands displays stormy windy visuals
 * (looks only for now). A clean WeatherProvider hook allows future builds
 * to match real-world weather without touching match code.
 */
import type { WorldDef } from "./worlds";

export type WeatherKind = "clear" | "rain" | "storm" | "snow";

export interface WeatherState {
  kind: WeatherKind;
  /** Precipitation intensity 0..1. */
  rain: number;
  /** Visual wind strength 0..1 (bends foliage & angles rain/leaves). */
  windVisual: number;
  /** Whether physical wind gusts shove animals (Storm Spire). */
  windPhysics: boolean;
  /** Whether lightning bolts strike the ground and carve item-revealing craters. */
  lightning: boolean;
  /** Sky/fog darkening factor 0..1. */
  overcast: number;
  /** Source tag for future real-world weather integrations. */
  source: "local" | "external";
}

export interface WeatherProvider {
  resolve(world: WorldDef, rng: () => number): WeatherState;
}

/** Standard ~30% rain chance per round. */
export const RAIN_CHANCE = 0.3;

export const defaultWeatherProvider: WeatherProvider = {
  resolve(world: WorldDef, rng: () => number): WeatherState {
    if (world.storm) {
      return {
        kind: "storm",
        rain: 0.9,
        windVisual: 1.0,
        windPhysics: true,
        lightning: true,
        overcast: 0.65,
        source: "local",
      };
    }
    if (world.visualStorm) {
      // Autumn Timberlands: dramatic stormy & windy look (visuals only for now).
      return {
        kind: "storm",
        rain: 0.72,
        windVisual: 0.95,
        windPhysics: false,
        lightning: true,
        overcast: 0.55,
        source: "local",
      };
    }
    if (world.ice || world.id === "snowpeak") {
      const snowing = rng() < 0.45;
      return {
        kind: snowing ? "snow" : "clear",
        rain: snowing ? 0.55 : 0,
        windVisual: snowing ? 0.55 : 0.2,
        windPhysics: false,
        lightning: false,
        overcast: snowing ? 0.25 : 0,
        source: "local",
      };
    }
    if (world.liquid === "lava") {
      return {
        kind: "clear",
        rain: 0,
        windVisual: 0.3,
        windPhysics: false,
        lightning: false,
        overcast: 0,
        source: "local",
      };
    }
    const rainy = rng() < RAIN_CHANCE;
    if (rainy) {
      const stormy = rng() < 0.35;
      return {
        kind: stormy ? "storm" : "rain",
        rain: stormy ? 0.85 : 0.65,
        windVisual: stormy ? 0.75 : 0.45,
        windPhysics: false,
        lightning: stormy,
        overcast: stormy ? 0.48 : 0.32,
        source: "local",
      };
    }
    return {
      kind: "clear",
      rain: 0,
      windVisual: 0.18,
      windPhysics: false,
      lightning: false,
      overcast: 0,
      source: "local",
    };
  },
};

let activeProvider: WeatherProvider = defaultWeatherProvider;

/** Hook for future real-world weather feeds (e.g., geolocation + weather API). */
export function setWeatherProvider(provider: WeatherProvider | null): void {
  activeProvider = provider ?? defaultWeatherProvider;
}

export function getWeatherForMatch(world: WorldDef, rng: () => number): WeatherState {
  return activeProvider.resolve(world, rng);
}
