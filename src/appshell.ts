/**
 * The native app shell, loaded only in app builds (VITE_APP=1; see docs/ios.md
 * and docs/android.md). Everything here goes through Capacitor, so the
 * TrueAIGaming.com and portal builds never include it.
 */
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { nativeBackKind } from "./appback";
import { sessionBatterySaver } from "./haptics-app";
import { startNativeSave } from "./nativesave";

/** The app's own small native plugin (iOS CapacitorView.swift / Android GameShellPlugin). */
interface GameShell {
  hold(o: { upright: boolean }): Promise<void>;
  power(): Promise<{ lowPower: boolean }>;
}
const GameShell = registerPlugin<GameShell>("GameShell");

/** True for this visit when the OS battery saver / Low Power Mode is on. Does not rewrite the saved Battery saver choice. */
export let lowPowerVisit = false;

/** Restores and then keeps the native save backup (nativesave.ts). Never throws: without it the game still starts. */
export async function restoreSaves(): Promise<void> {
  try {
    await startNativeSave(window.localStorage, Preferences);
  } catch {
    // No native storage (the app's web side opened in a browser): the web view's storage is all there is.
  }
  await applyLowPower();
}

/** Low Power Mode / battery saver: 30 fps for this visit. Graphics stay whatever the player last chose; phones already start on Normal. */
export async function applyLowPower(): Promise<void> {
  try {
    const { lowPower } = await GameShell.power();
    lowPowerVisit = sessionBatterySaver(false, !!lowPower);
  } catch {
    lowPowerVisit = false;
  }
}

/**
 * The same rule as the web game in full screen (main.ts lockOrientation): the phone is held sideways, either way
 * round, except in DS mode, where it may also stand upright for the two screens. So a tilted phone never shows the
 * rotate prompt mid-match.
 */
export function lockAppOrientation(dsMode: boolean): void {
  GameShell.hold({ upright: dsMode }).catch(() => {});
}

/**
 * Android hardware back / system back gesture. No-op on iOS and web. `c` is the live controls object from main.ts.
 */
export function watchAndroidBack(c: {
  menu: () => boolean;
  nav: { wake(): boolean; back(): boolean } | null;
  pauseQueued: boolean;
}): void {
  if (Capacitor.getPlatform() !== "android") return;
  void App.addListener("backButton", () => {
    const inMenu = c.menu();
    let navWentBack = false;
    if (inMenu && c.nav) {
      c.nav.wake();
      navWentBack = c.nav.back();
    }
    const kind = nativeBackKind(inMenu, navWentBack);
    switch (kind) {
      case "nav":
        break;
      case "pause":
        c.pauseQueued = true;
        break;
      case "exit":
        void App.exitApp();
        break;
      default: {
        const _never: never = kind;
        return _never;
      }
    }
  });
}
