/**
 * DS mode from TrueAIGaming's game page. On a phone, swiping the game's card there plays the game right inside the
 * card, held upright, and the site asks for DS mode ("tag:ds", on: true) so the game sits on a top screen with the map
 * and buttons below. Swiping back, or leaving the card, asks for it off again. Only the site's own pages (or a page
 * served from this computer while developing) are listened to, and the player's saved settings never change.
 */
import { devHost, isSite } from "./cloud";
import { holdDs } from "./settings";

/** The site's ask, or null when the message is not one. */
export function readDs(data: unknown, game: string): boolean | null {
  const m = data as { type?: unknown; game?: unknown; on?: unknown } | null;
  if (!m || typeof m !== "object" || m.type !== "tag:ds" || m.game !== game || typeof m.on !== "boolean") return null;
  return m.on;
}

/** changed runs when the site's ask turned DS mode on or off, to lay the game out again (only that, nothing else). */
export function listenForSiteDs(game: string, changed: () => void, hold: (on: boolean) => boolean = holdDs): void {
  if (window.parent === window) return;
  window.addEventListener("message", (e: MessageEvent) => {
    if (e.source !== window.parent || !(isSite(e.origin) || devHost())) return;
    const on = readDs(e.data, game);
    if (on !== null && hold(on)) changed();
  });
}
