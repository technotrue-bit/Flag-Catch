/**
 * Portal build: the copy of Flag Pop uploaded to game portals (CrazyGames, itch.io). Built with
 * `npm run build:portal`, or try it with `?portal` on any build.
 *
 * Portals ask for a game with no fullscreen button of its own (they add one), no cross promotion
 * and no menu items that can't work there. Online play needs a TrueAIGaming.com sign in, so a
 * portal copy plays offline against CPU animals, and points stay on the player's device.
 *
 * The native app (`npm run build:app`, see docs/ios.md and docs/android.md) is an offline copy too, so it counts as a
 * portal copy for all of the above, and adds what only an app can do (native save backup, orientation lock, OS audio
 * session). Try its web side with `?app` on any build.
 */

export const isPortal = (envFlag: string | undefined, search: string): boolean =>
  envFlag === "1" || new URLSearchParams(search).has("portal");

/** True in the iPhone app: built with VITE_APP=1, opened with `?app`, or running inside Capacitor's native shell. */
export const isApp = (envFlag: string | undefined, search: string, native: boolean): boolean =>
  envFlag === "1" || native || new URLSearchParams(search).has("app");

const search = typeof location === "undefined" ? "" : location.search;
const native = (() => {
  try {
    const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return !!cap?.isNativePlatform?.();
  } catch {
    return false;
  }
})();

export const APP = isApp(import.meta.env.VITE_APP as string | undefined, search, native);

export const PORTAL = APP || isPortal(import.meta.env.VITE_PORTAL as string | undefined, search);

/** What the two screen upright layout is called on screen. */
export const UPRIGHT_NAME = PORTAL ? "UPRIGHT MODE" : "DS MODE";
