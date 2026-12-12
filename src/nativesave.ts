/**
 * The iPhone app's save backup. In the app the game still saves to localStorage as everywhere else, but iOS may clear
 * a web view's storage when the phone runs short of space, so every flagcatch.* key is also kept in the app's own
 * native storage (Capacitor Preferences, which is iOS UserDefaults: kept in the app's Library, covered by iCloud and
 * device backups, and never cleared by WebKit).
 *
 * At start up, before the game reads anything, the backup is put back into localStorage the same way the site's
 * mirror does it (mirror.ts fill): a key the web view still has wins, except the progress, where the two are merged
 * so no points are lost. Then every write the game makes is copied to the backup.
 *
 * The kept match (flagcatch.match) is left out: it is only for coming back to a match the phone closed, and the
 * crash-loop guards around it (main.ts) count on it going away when the web view's storage does.
 */
import { PREFIX, fill, watchStore } from "./mirror";

/** Keys never copied to the native backup. */
export const NOT_BACKED_UP = new Set(["flagcatch.match"]);

export const backedUp = (key: string): boolean => key.startsWith(PREFIX) && !NOT_BACKED_UP.has(key);

/** The few calls this file needs from Capacitor Preferences, so tests can stand in for it. */
export interface NativeStore {
  keys(): Promise<{ keys: string[] }>;
  get(o: { key: string }): Promise<{ value: string | null }>;
  set(o: { key: string; value: string }): Promise<void>;
  remove(o: { key: string }): Promise<void>;
}

/** Puts the backup back into `store`, sends it whatever it lacks, then keeps it up to date with every write. */
export async function startNativeSave(store: Storage, native: NativeStore): Promise<void> {
  const { keys } = await native.keys();
  const saved: Record<string, string> = {};
  await Promise.all(
    keys.filter(backedUp).map(async (key) => {
      const { value } = await native.get({ key });
      if (value !== null) saved[key] = value;
    }),
  );
  fill(store, saved);
  // Whatever the backup lacks or holds an older copy of (a first launch, or a progress merge just now).
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key || !backedUp(key)) continue;
    const value = store.getItem(key);
    if (value !== null && saved[key] !== value) void native.set({ key, value }).catch(() => {});
  }
  watchStore(store, (key, value) => {
    if (!backedUp(key)) return;
    const done = value === null ? native.remove({ key }) : native.set({ key, value });
    // A failed copy only matters if the web view loses its storage too; the next write tries again.
    void done.catch(() => {});
  });
}
