/**
 * Pictures of the riders for the menus. main.ts photographs each animal once with the game's own renderer while the
 * player sits on a menu (see portraitshot.ts) and hands the picture here; anything showing that rider gets it at once,
 * or as soon as it's taken.
 */
const shots = new Map<string, string>();
const waiting = new Map<string, HTMLElement[]>();

/** A rider's picture is ready (an image address): show it wherever it's wanted. */
export function setPortrait(id: string, url: string): void {
  shots.set(id, url);
  for (const n of waiting.get(id) ?? []) fill(n, url);
  waiting.delete(id);
}

export function hasPortrait(id: string): boolean {
  return shots.has(id);
}

/** Show a rider's picture as this element's background, now or when it's ready. */
export function showPortrait(id: string, n: HTMLElement): void {
  const url = shots.get(id);
  if (url) return fill(n, url);
  // Elements from a menu that has since closed are let go.
  const list = (waiting.get(id) ?? []).filter((w) => w.isConnected);
  list.push(n);
  waiting.set(id, list);
}

function fill(n: HTMLElement, url: string): void {
  n.style.backgroundImage = `url(${url})`;
  n.classList.add("ready");
}
