import { describe, expect, it } from "vitest";
import { PROGRESS_KEY, fresh, load } from "./progress";
import { type NativeStore, backedUp, startNativeSave } from "./nativesave";

// Tests run in Node, which has no Web Storage: a bare stand-in for the prototype the backup watches.
const g = globalThis as { Storage?: unknown };
if (typeof g.Storage === "undefined") {
  g.Storage = class {
    setItem(this: { _set(k: string, v: string): void }, k: string, v: string) {
      this._set(k, v);
    }
    removeItem(this: { _del(k: string): void }, k: string) {
      this._del(k);
    }
  };
}

function memStore(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  const s = Object.create(Storage.prototype) as Storage;
  Object.defineProperties(s, {
    length: { get: () => m.size },
    key: { value: (i: number) => [...m.keys()][i] ?? null },
    getItem: { value: (k: string) => m.get(k) ?? null },
    _set: { value: (k: string, v: string) => void m.set(k, String(v)) },
    _del: { value: (k: string) => void m.delete(k) },
    clear: { value: () => m.clear() },
  });
  return s;
}

function memNative(init: Record<string, string> = {}): NativeStore & { m: Map<string, string> } {
  const m = new Map(Object.entries(init));
  return {
    m,
    keys: async () => ({ keys: [...m.keys()] }),
    get: async ({ key }) => ({ value: m.get(key) ?? null }),
    set: async ({ key, value }) => void m.set(key, value),
    remove: async ({ key }) => void m.delete(key),
  };
}

describe("native save backup", () => {
  it("puts the backup back when the web view lost its storage", async () => {
    const store = memStore();
    const native = memNative({ "flagcatch.settings": '{"muted":true}', "other.key": "x" });
    await startNativeSave(store, native);
    expect(store.getItem("flagcatch.settings")).toBe('{"muted":true}');
    expect(store.getItem("other.key")).toBeNull();
  });

  it("keeps the web view's newer value and copies it to the backup", async () => {
    const store = memStore({ "flagcatch.mode": "horde" });
    const native = memNative({ "flagcatch.mode": "capture" });
    await startNativeSave(store, native);
    await Promise.resolve();
    expect(store.getItem("flagcatch.mode")).toBe("horde");
    expect(native.m.get("flagcatch.mode")).toBe("horde");
  });

  it("backs up v1.1 flagcatch keys and still skips the kept match", () => {
    expect(backedUp("flagcatch.lastPlans")).toBe(true);
    expect(backedUp("flagcatch.coach")).toBe(true);
    expect(backedUp("flagcatch.progress")).toBe(true);
    expect(backedUp("flagcatch.settings")).toBe(true);
    expect(backedUp("flagcatch.match")).toBe(false);
  });

  it("copies later writes and removals, but never the kept match", async () => {
    const store = memStore();
    const native = memNative();
    await startNativeSave(store, native);
    store.setItem("flagcatch.world", "lagoon");
    store.setItem("flagcatch.match", "FC2:abc");
    store.setItem("unrelated", "1");
    await Promise.resolve();
    expect(native.m.get("flagcatch.world")).toBe("lagoon");
    expect(native.m.has("flagcatch.match")).toBe(false);
    expect(native.m.has("unrelated")).toBe(false);
    store.removeItem("flagcatch.world");
    await Promise.resolve();
    expect(native.m.has("flagcatch.world")).toBe(false);
  });

  it("merges progress from both sides, so no points are lost", async () => {
    const mine = fresh();
    mine.dev.a = { points: 100, played: 2, wins: 1 };
    const kept = fresh();
    kept.dev.b = { points: 40, played: 1, wins: 0 };
    const store = memStore({ [PROGRESS_KEY]: JSON.stringify(mine) });
    const native = memNative({ [PROGRESS_KEY]: JSON.stringify(kept) });
    await startNativeSave(store, native);
    await Promise.resolve();
    const p = load(store);
    expect(p.dev.a?.points).toBe(100);
    expect(p.dev.b?.points).toBe(40);
    expect(native.m.get(PROGRESS_KEY)).toBe(store.getItem(PROGRESS_KEY));
  });
});
