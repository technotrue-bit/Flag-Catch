/**
 * The iPhone app's native side, loaded only in app builds (VITE_APP=1; see docs/ios.md). Everything here goes
 * through Capacitor, so the TrueAIGaming.com and portal builds never include it.
 */
import { registerPlugin } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { startNativeSave } from "./nativesave";

/** The app's own small native plugin (ios/App/App/CapacitorView.swift, GameShellPlugin). */
interface GameShell {
  hold(o: { upright: boolean }): Promise<void>;
}
const GameShell = registerPlugin<GameShell>("GameShell");

/** Restores and then keeps the native save backup (nativesave.ts). Never throws: without it the game still starts. */
export async function restoreSaves(): Promise<void> {
  try {
    await startNativeSave(window.localStorage, Preferences);
  } catch {
    // No native storage (the app's web side opened in a browser): the web view's storage is all there is.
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
