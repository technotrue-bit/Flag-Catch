/**
 * What the Android hardware back button (and the system back gesture) should
 * do. Same idea as Escape: pause a live match, close a card if one is open,
 * and only leave the app from a root menu with nothing to go back from.
 *
 * Pure, so the tests can run it without Capacitor.
 */
export type NativeBackKind = "pause" | "nav" | "exit";

export function nativeBackKind(inMenu: boolean, navWentBack: boolean): NativeBackKind {
  if (!inMenu) return "pause";
  return navWentBack ? "nav" : "exit";
}
