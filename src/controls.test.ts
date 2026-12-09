import { describe, expect, it } from "vitest";
import { ACTIONS, DEFAULT_KEYS, DEFAULT_PAD, actionFor, bindableButton, bindableKey, cleanKeys, cleanPad, keyLabel, padLabel, rebind, resolve } from "./binds";
import { type Rect, firstInReadingOrder, pickNext, readingOrder } from "./nav";
import { DEFAULTS, loadSettings, saveSettings } from "./settings";

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe("key and pad bindings", () => {
  it("start on the defaults, with no key or button doing two things", () => {
    for (const defaults of [DEFAULT_KEYS, DEFAULT_PAD] as const) {
      const table = resolve<string | number>(defaults as Record<(typeof ACTIONS)[number], readonly (string | number)[]>, {});
      const seen = new Set<string | number>();
      for (const a of ACTIONS) {
        expect(table[a].length).toBeGreaterThan(0);
        for (const k of table[a]) {
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
    }
    expect(actionFor(resolve(DEFAULT_KEYS, {}), "Space")).toBe("jump");
    expect(actionFor(resolve(DEFAULT_PAD, {}), 9)).toBe("pause");
    expect(actionFor(resolve(DEFAULT_KEYS, {}), "KeyW")).toBeNull();
  });

  it("move a key: the chosen one replaces the defaults, and others lose it", () => {
    const chosen = rebind(DEFAULT_KEYS, {}, "jump", "KeyT");
    const table = resolve(DEFAULT_KEYS, chosen);
    expect(table.jump).toEqual(["KeyT"]);
    expect(table.tower).toEqual(["KeyG"]);
    expect(actionFor(table, "Space")).toBeNull();
  });

  it("swap two pad buttons when one would be left with none", () => {
    const chosen = rebind(DEFAULT_PAD, {}, "jump", 1);
    const table = resolve(DEFAULT_PAD, chosen);
    expect(table.jump).toEqual([1]);
    expect(table.item).toEqual([0]);
    // Moving it back clears both choices.
    expect(rebind(DEFAULT_PAD, chosen, "jump", 0)).toEqual({});
  });

  it("take a key from another action's choice", () => {
    let chosen = rebind(DEFAULT_KEYS, {}, "item", "KeyZ");
    chosen = rebind(DEFAULT_KEYS, chosen, "special", "KeyZ");
    const table = resolve(DEFAULT_KEYS, chosen);
    expect(table.special).toEqual(["KeyZ"]);
    expect(table.item).toEqual(["KeyE", "KeyI"]);
  });

  it("never give away the steering keys or the d-pad", () => {
    expect(bindableKey("KeyW")).toBe(false);
    expect(bindableKey("ArrowLeft")).toBe(false);
    expect(bindableKey("KeyZ")).toBe(true);
    expect(bindableKey("Tab")).toBe(true);
    expect(bindableButton(12)).toBe(false);
    expect(bindableButton(16)).toBe(false);
    expect(bindableButton(5)).toBe(true);
    expect(bindableButton(-1)).toBe(false);
  });

  it("keep only sensible saved choices", () => {
    expect(cleanKeys({ jump: "KeyZ", fire: "ArrowUp", item: 4, nope: "KeyX" })).toEqual({ jump: "KeyZ" });
    expect(cleanPad({ jump: 3, fire: 13, item: "1", dive: 2.5 })).toEqual({ jump: 3 });
    expect(cleanKeys(null)).toEqual({});
    expect(cleanPad("x")).toEqual({});
  });

  it("name keys and buttons the way they're printed", () => {
    expect(keyLabel("KeyJ")).toBe("J");
    expect(keyLabel("Digit3")).toBe("3");
    expect(keyLabel("ShiftLeft")).toBe("Shift");
    expect(keyLabel("Escape")).toBe("Esc");
    expect(keyLabel("Space")).toBe("Space");
    expect(padLabel(0)).toBe("A");
    expect(padLabel(5)).toBe("RB");
    expect(padLabel(9)).toBe("Menu");
    expect(padLabel(30)).toBe("B30");
  });
});

describe("the menu ring", () => {
  // A settings card: two columns of rows, then two small buttons and DONE.
  const grid: Rect[] = [
    { x: 100, y: 100, w: 80, h: 30 }, // 0 left, row 1
    { x: 400, y: 100, w: 80, h: 30 }, // 1 right, row 1
    { x: 100, y: 150, w: 80, h: 30 }, // 2 left, row 2
    { x: 400, y: 150, w: 80, h: 30 }, // 3 right, row 2
    { x: 230, y: 210, w: 100, h: 40 }, // 4 DONE, centred
  ];
  const from = (i: number) => {
    const others = grid.filter((_, k) => k !== i);
    return (dir: "up" | "down" | "left" | "right") => {
      const j = pickNext(grid[i], dir, others);
      return j < 0 ? -1 : grid.indexOf(others[j]);
    };
  };

  it("moves along a row and down a column", () => {
    expect(from(0)("right")).toBe(1);
    expect(from(1)("left")).toBe(0);
    expect(from(0)("down")).toBe(2);
    expect(from(3)("up")).toBe(1);
  });

  it("stops at the edge rather than jumping somewhere odd", () => {
    expect(from(0)("left")).toBe(-1);
    expect(from(0)("up")).toBe(-1);
    expect(from(4)("down")).toBe(-1);
  });

  it("reaches a centred button below two columns, and comes back up", () => {
    expect(from(2)("down")).toBe(4);
    expect(from(3)("down")).toBe(4);
    expect([2, 3]).toContain(from(4)("up"));
  });

  it("prefers what shares the row over what's nearer but off to the side", () => {
    const rects: Rect[] = [
      { x: 0, y: 0, w: 50, h: 20 },
      { x: 60, y: 40, w: 50, h: 20 }, // near, but a row down
      { x: 300, y: 0, w: 50, h: 20 }, // far, same row
    ];
    expect(pickNext(rects[0], "right", rects.slice(1))).toBe(1);
  });

  it("goes down to the next row even when its one button is at the far end", () => {
    const rects: Rect[] = [
      { x: 360, y: 170, w: 50, h: 30 }, // a switch, left column
      { x: 635, y: 220, w: 115, h: 26 }, // the next row's only button, far right
      { x: 300, y: 270, w: 120, h: 28 }, // the row after, right below
    ];
    expect(pickNext(rects[0], "down", rects.slice(1))).toBe(0);
    expect(pickNext(rects[1], "down", [rects[2]])).toBe(0);
  });

  it("starts at the top left and reads in rows", () => {
    expect(firstInReadingOrder(grid)).toBe(0);
    expect(readingOrder(grid)).toEqual([0, 1, 2, 3, 4]);
    expect(firstInReadingOrder([])).toBe(-1);
  });
});

describe("interface settings", () => {
  it("default to normal text, the system's motion choice and no remapping", () => {
    expect(DEFAULTS.textSize).toBe("normal");
    expect(loadSettings(null).reduceMotion).toBe(false);
    expect(loadSettings(null, true).reduceMotion).toBe(true);
    expect(loadSettings(memory(), true).reduceMotion).toBe(true);
    expect(loadSettings(null).keys).toEqual({});
    expect(loadSettings(null).pad).toEqual({});
  });

  it("save and load text size, reduce motion and remapping", () => {
    const store = memory();
    const s = { ...DEFAULTS, textSize: "largest" as const, reduceMotion: true, keys: { jump: "KeyZ" }, pad: { item: 3 } };
    saveSettings(store, s);
    const back = loadSettings(store);
    expect(back.textSize).toBe("largest");
    expect(back.reduceMotion).toBe(true);
    expect(back.keys).toEqual({ jump: "KeyZ" });
    expect(back.pad).toEqual({ item: 3 });
  });

  it("a saved choice beats the system's motion setting, and junk falls back", () => {
    const store = memory({ "flagcatch.settings": JSON.stringify({ reduceMotion: false, textSize: "huge", keys: { jump: "ArrowUp" }, pad: { jump: 14 } }) });
    const s = loadSettings(store, true);
    expect(s.reduceMotion).toBe(false);
    expect(s.textSize).toBe("normal");
    expect(s.keys).toEqual({});
    expect(s.pad).toEqual({});
  });
});
