/**
 * Player settings, kept locally: full audio controls (master, music, sfx,
 * pops/weapons, ambience/weather, mute, chimes), map zoom, holiday decor,
 * view comfort and control layout.
 */
import { HOLIDAY_OPTIONS, type HolidaySetting } from "./holiday";
import { latencyProfile, RESPONSIVENESS_OPTIONS, type Responsiveness } from "./latency";
import type { Store } from "./progress";
import { DAYTIME_OPTIONS, type DaytimeSetting } from "./daytime";
import { DEFAULT_LOOK } from "./mastery";
import { isPhone } from "./device";
import { type KeyBinds, type PadBinds, cleanKeys, cleanPad } from "./binds";

export type CamTurn = "slow" | "normal" | "fast";
/** How much the game draws: Low for older phones, High for shadows, glow, reflections, bending grass and swaying foliage. */
export type Graphics = "low" | "normal" | "high";
export const GRAPHICS: readonly Graphics[] = ["low", "normal", "high"];
export const MAP_ZOOMS = [1, 1.5, 2.5, 3.5, 5] as const;
/** How big the words in the match and on the cards are. */
export type TextSize = "normal" | "large" | "largest";
export const TEXT_SIZES: readonly TextSize[] = ["normal", "large", "largest"];
export const TEXT_SCALE: Readonly<Record<TextSize, number>> = { normal: 1, large: 1.15, largest: 1.3 };
export type MapZoom = (typeof MAP_ZOOMS)[number];

export interface Settings {
  /** Camera zoom, 0 out to 1 in. */
  zoom: number;
  /** Master volume, 0 to 1. */
  master: number;
  /** Music volume, 0 to 1. */
  music: number;
  /** General SFX volume, 0 to 1. */
  sound: number;
  /** Pops, firecrackers, confetti & weapons volume, 0 to 1. */
  pops: number;
  /** Weather, rain & wind ambience volume, 0 to 1. */
  ambience: number;
  /** Quick master mute switch. */
  muted: boolean;
  /** Cue chimes for the big moments and the animals' mood tones. */
  chimes: boolean;
  /** Screen shake strength, 0 to 1. */
  shake: number;
  /** Fewer sparks and no lightning flash, for comfort or older phones. */
  calm: boolean;
  /** How quickly the camera swings round behind you. */
  camTurn: CamTurn;
  /** Steer on the right, buttons on the left. */
  leftHanded: boolean;
  bigButtons: boolean;
  /** A short buzz on hits and scores, where the phone allows it. */
  vibrate: boolean;
  /** Throws bend a little toward a rival in front of you. */
  aimAssist: boolean;
  /** Flyers: stick down climbs, stick up dives, and left and right swap. */
  invertFly: boolean;
  /** Phone held upright: the game on a top screen, the map and controls on a bottom one. */
  dsMode: boolean;
  /** Graphics quality. */
  graphics: Graphics;
  /** Draw 30 frames a second instead of 60: a cooler phone and a longer battery. */
  batterySaver: boolean;
  /** The see-through scoreboard of knockouts, assists, times knocked out and streaks. */
  scoreboard: boolean;
  /** Seasonal holiday decor override ("auto" | "off" | "christmas" | "halloween"). */
  holiday: HolidaySetting;
  /** Minimap tactical zoom scale (1 close-up, 1.5x to 5x zoomed out). */
  mapZoom: MapZoom;
  /** Perceived latency reduction preset ("off" | "snappy" | "max"). */
  responsiveness: Responsiveness;
  /** Contextual quick-chat callouts and battlefield pings in offline/online matches. */
  comms: boolean;
  /** Subtle distance-faded gamertags floating above nearby characters' heads. */
  overheadNames: boolean;
  /** Time of day: a different light most matches, always midday, or following the phone's clock. */
  daytime: DaytimeSetting;
  /** The hat, trail and dance you wear (see mastery.ts); one you no longer have falls back to the default. */
  hat: string;
  trail: string;
  dance: string;
  /** Bigger words in the match and on the cards. */
  textSize: TextSize;
  /**
   * Less movement: no zooming out with speed, no camera sway, still HUD.
   * Starts on when the phone or computer is set to reduce motion.
   */
  reduceMotion: boolean;
  /** Keys and pad buttons the player moved (see binds.ts); the rest keep their defaults. */
  keys: KeyBinds;
  pad: PadBinds;
}

export const DEFAULTS: Readonly<Settings> = {
  zoom: 0.5,
  master: 1,
  music: 0.8,
  sound: 0.9,
  pops: 0.95,
  ambience: 0.75,
  muted: false,
  chimes: true,
  shake: 1,
  calm: false,
  camTurn: "normal",
  leftHanded: false,
  bigButtons: false,
  vibrate: true,
  aimAssist: true,
  invertFly: false,
  dsMode: false,
  graphics: "high",
  batterySaver: false,
  scoreboard: true,
  holiday: "auto",
  mapZoom: 1.5,
  responsiveness: "snappy",
  comms: true,
  overheadNames: true,
  daytime: "random",
  hat: DEFAULT_LOOK.hat,
  trail: DEFAULT_LOOK.trail,
  dance: DEFAULT_LOOK.dance,
  textSize: "normal",
  reduceMotion: false,
  keys: {},
  pad: {},
};

const KEY = "flagcatch.settings";

const unit = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d);
const pick = <T extends string>(v: unknown, options: readonly T[], d: T): T => (options.includes(v as T) ? (v as T) : d);
const pickZoom = (v: unknown, d: MapZoom): MapZoom => (MAP_ZOOMS.includes(v as MapZoom) ? (v as MapZoom) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const word = (v: unknown, d: string) => (typeof v === "string" && /^[a-z0-9]{1,24}$/.test(v) ? v : d);

/**
 * Settings from the store, falling back to the defaults and to the older Zoom
 * and Music keys. `calmer` is the system asking for less motion: it's where
 * Reduce motion starts until the player sets it.
 */
export function loadSettings(store: Store | null, calmer = false, phone = false): Settings {
  // A phone that has never chosen starts on Normal: cooler than High, and one tap to change.
  const s: Settings = { ...DEFAULTS, keys: {}, pad: {}, reduceMotion: calmer, graphics: phone ? "normal" : DEFAULTS.graphics };
  if (!store) return s;
  try {
    const raw = store.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Record<keyof Settings | "voice", unknown>>;
      return {
        zoom: unit(p.zoom, s.zoom),
        master: unit(p.master, s.master),
        music: unit(p.music, s.music),
        sound: unit(p.sound, s.sound),
        pops: unit(p.pops, s.pops),
        ambience: unit(p.ambience, s.ambience),
        muted: bool(p.muted, s.muted),
        chimes: bool(p.chimes, p.voice === "off" ? false : s.chimes),
        shake: unit(p.shake, s.shake),
        calm: bool(p.calm, s.calm),
        camTurn: pick(p.camTurn, ["slow", "normal", "fast"], s.camTurn),
        leftHanded: bool(p.leftHanded, s.leftHanded),
        bigButtons: bool(p.bigButtons, s.bigButtons),
        vibrate: bool(p.vibrate, s.vibrate),
        aimAssist: bool(p.aimAssist, s.aimAssist),
        invertFly: bool(p.invertFly, s.invertFly),
        dsMode: bool(p.dsMode, s.dsMode),
        graphics: pick(p.graphics, GRAPHICS, s.graphics),
        batterySaver: bool(p.batterySaver, s.batterySaver),
        scoreboard: bool(p.scoreboard, s.scoreboard),
        holiday: pick(p.holiday, HOLIDAY_OPTIONS, s.holiday),
        mapZoom: pickZoom(p.mapZoom, s.mapZoom),
        responsiveness: pick(p.responsiveness, RESPONSIVENESS_OPTIONS, s.responsiveness),
        comms: bool(p.comms, s.comms),
        overheadNames: bool(p.overheadNames, s.overheadNames),
        daytime: pick(p.daytime, DAYTIME_OPTIONS, s.daytime),
        hat: word(p.hat, s.hat),
        trail: word(p.trail, s.trail),
        dance: word(p.dance, s.dance),
        textSize: pick(p.textSize, TEXT_SIZES, s.textSize),
        reduceMotion: bool(p.reduceMotion, s.reduceMotion),
        keys: cleanKeys(p.keys),
        pad: cleanPad(p.pad),
      };
    }
    const zoom = Number(store.getItem("flagcatch.zoom"));
    if (store.getItem("flagcatch.zoom") !== null && Number.isFinite(zoom)) s.zoom = unit(zoom, s.zoom);
    if (store.getItem("flagcatch.music") === "0") s.music = 0;
  } catch {
    // Unreadable settings: start from the defaults.
  }
  return s;
}

export function saveSettings(store: Store | null, s: Settings): void {
  try {
    store?.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode: settings last until the page closes.
  }
}

/** How fast the camera catches up with your heading, per second. */
export function camTurnRate(s: Settings): number {
  const base = s.camTurn === "slow" ? 1.5 : s.camTurn === "fast" ? 4 : 2.6;
  return base * latencyProfile(s.responsiveness).camTurnScale;
}

const storage = (() => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
})();

const systemCalm = (() => {
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
})();

/** The live settings everyone reads. */
export const settings: Settings = loadSettings(storage, systemCalm, isPhone());
const listeners: Array<(s: Settings) => void> = [];

/**
 * The player's own DS mode choice while the site holds DS mode on for this visit (see holdDs), or null when it doesn't.
 * Saves keep this value, so the site's hold never changes what the player chose.
 */
let ownDs: boolean | null = null;

/** The settings as saved: the player's own choices, never the site's hold on DS mode. */
export function savedSettings(s: Settings = settings, own: boolean | null = ownDs): Settings {
  return own === null ? s : { ...s, dsMode: own };
}

/** Change one setting, save it and tell whoever listens. Changing DS mode by hand ends the site's hold on it. */
export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  if (key === "dsMode") ownDs = null;
  settings[key] = value;
  saveSettings(storage, savedSettings());
  for (const fn of listeners) fn(settings);
}

/**
 * TrueAIGaming's game page plays the game on a phone held upright after a swipe, and asks for DS mode there: on turns it
 * on for this visit only, without saving it; off gives back the player's own choice. Nothing is saved either way, and
 * the settings listeners are not told (that would reapply every setting, which can rebuild the island behind a loading
 * screen): the caller lays the page out again when this says DS mode changed.
 */
export function holdDs(on: boolean): boolean {
  if (on) {
    if (ownDs === null) ownDs = settings.dsMode;
    if (settings.dsMode) return false;
    settings.dsMode = true;
    return true;
  }
  if (ownDs === null) return false;
  const own = ownDs;
  ownDs = null;
  if (settings.dsMode === own) return false;
  settings.dsMode = own;
  return true;
}

export function onSettings(fn: (s: Settings) => void): void {
  listeners.push(fn);
}
