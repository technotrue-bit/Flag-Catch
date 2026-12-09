/**
 * Keys and pad buttons: what each does, and the player's own choices over
 * the defaults. Steering stays on WASD, the arrow keys and a pad's left
 * stick or d-pad; every action can be moved to another key or button.
 *
 * Pads use the browser's "standard" layout: 0 is the bottom face button
 * (A on Xbox, Cross on PlayStation), 1 the right, 2 the left, 3 the top,
 * then the shoulders, triggers, View, Menu, stick clicks and the d-pad.
 *
 * Pure, so the tests can run it.
 */
export type Action = "jump" | "fire" | "item" | "special" | "dive" | "back" | "up" | "down" | "tower" | "plant" | "board" | "pause";

export const ACTIONS: readonly Action[] = ["jump", "fire", "item", "special", "dive", "back", "up", "down", "tower", "plant", "board", "pause"];

export const ACTION_NAMES: Record<Action, string> = {
  jump: "Jump / bomb",
  fire: "Fire",
  item: "Item",
  special: "Special",
  dive: "Dive",
  back: "Reverse",
  up: "Fly up",
  down: "Fly down",
  tower: "Rocket tower",
  plant: "Medic flag",
  board: "Scoreboard",
  pause: "Pause",
};

export const DEFAULT_KEYS: Readonly<Record<Action, readonly string[]>> = {
  jump: ["Space"],
  fire: ["KeyJ", "KeyK", "Enter"],
  item: ["KeyE", "KeyI"],
  special: ["KeyQ", "KeyF"],
  dive: ["ShiftLeft", "ShiftRight", "KeyL"],
  back: ["KeyX"],
  up: ["KeyC"],
  down: ["KeyV"],
  tower: ["KeyT", "KeyG"],
  plant: ["KeyR"],
  board: ["Tab"],
  pause: ["Escape", "KeyP"],
};

export const DEFAULT_PAD: Readonly<Record<Action, readonly number[]>> = {
  jump: [0],
  fire: [2, 7],
  item: [1],
  special: [3],
  dive: [4],
  // A pad's right stick also flies up and down (and, pulled back on the ground, reverses).
  back: [10],
  up: [11],
  down: [17],
  tower: [5],
  plant: [6],
  board: [8],
  pause: [9],
};

/** Steering keys, never given to an action. */
export const STEER_KEYS: readonly string[] = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
/** The d-pad steers in a match and moves round the menus. */
export const DPAD = { up: 12, down: 13, left: 14, right: 15 } as const;
const PAD_RESERVED = new Set<number>([12, 13, 14, 15, 16]);

export type KeyBinds = Partial<Record<Action, string>>;
export type PadBinds = Partial<Record<Action, number>>;

/**
 * Every action's keys (or buttons): the player's choice where they made one,
 * else the defaults, less any default another action was given.
 */
export function resolve<T>(defaults: Readonly<Record<Action, readonly T[]>>, chosen: Partial<Record<Action, T>>): Record<Action, T[]> {
  const taken = new Set<T>();
  for (const a of ACTIONS) if (chosen[a] !== undefined) taken.add(chosen[a] as T);
  const out = {} as Record<Action, T[]>;
  for (const a of ACTIONS) {
    const mine = chosen[a];
    out[a] = mine !== undefined ? [mine] : defaults[a].filter((k) => !taken.has(k));
  }
  return out;
}

/** The action a key (or button) does, if any. */
export function actionFor<T>(table: Record<Action, T[]>, key: T): Action | null {
  for (const a of ACTIONS) if (table[a].includes(key)) return a;
  return null;
}

/**
 * Give `action` the key `code`: whoever had it chosen loses it, and choosing
 * an action's own default again just clears the choice. An action left with
 * no key at all takes `action`'s old one, so moving Jump onto Item's only
 * button swaps the two.
 */
export function rebind<T>(defaults: Readonly<Record<Action, readonly T[]>>, chosen: Partial<Record<Action, T>>, action: Action, code: T): Partial<Record<Action, T>> {
  const before = resolve(defaults, chosen);
  const old = before[action][0];
  const next: Partial<Record<Action, T>> = {};
  for (const a of ACTIONS) if (a !== action && chosen[a] !== undefined && chosen[a] !== code) next[a] = chosen[a];
  if (defaults[action][0] !== code || ACTIONS.some((a) => a !== action && defaults[a].includes(code))) next[action] = code;
  if (old !== undefined && old !== code) {
    const after = resolve(defaults, next);
    const bare = ACTIONS.find((a) => a !== action && after[a].length === 0);
    if (bare) next[bare] = old;
  }
  return next;
}

/** Whether a key may be given to an action. */
export function bindableKey(code: string): boolean {
  return /^[A-Za-z0-9]{2,24}$/.test(code) && !STEER_KEYS.includes(code) && code !== "Unidentified";
}

/** Whether a pad button may be given to an action. */
export function bindableButton(i: number): boolean {
  return Number.isInteger(i) && i >= 0 && i <= 17 && !PAD_RESERVED.has(i);
}

/** Saved choices, kept only where they make sense. */
export function cleanKeys(v: unknown): KeyBinds {
  const out: KeyBinds = {};
  if (!v || typeof v !== "object") return out;
  for (const a of ACTIONS) {
    const k = (v as Record<string, unknown>)[a];
    if (typeof k === "string" && bindableKey(k)) out[a] = k;
  }
  return out;
}

export function cleanPad(v: unknown): PadBinds {
  const out: PadBinds = {};
  if (!v || typeof v !== "object") return out;
  for (const a of ACTIONS) {
    const b = (v as Record<string, unknown>)[a];
    if (typeof b === "number" && bindableButton(b)) out[a] = b;
  }
  return out;
}

/** A key's name on a button: "J", "Space", "Shift". */
export function keyLabel(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `Num ${code.slice(6)}`;
  const named: Record<string, string> = {
    ShiftLeft: "Shift",
    ShiftRight: "Shift",
    ControlLeft: "Ctrl",
    ControlRight: "Ctrl",
    AltLeft: "Alt",
    AltRight: "Alt",
    MetaLeft: "Cmd",
    MetaRight: "Cmd",
    Escape: "Esc",
    Backspace: "Bksp",
    CapsLock: "Caps",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    BracketLeft: "[",
    BracketRight: "]",
    Minus: "-",
    Equal: "=",
    Backquote: "`",
  };
  return named[code] ?? code;
}

/** A pad button's name, Xbox style, which most pads print. */
export const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "Up", "Down", "Left", "Right", "Home", "Pad"];
export function padLabel(i: number): string {
  return PAD_NAMES[i] ?? `B${i}`;
}
