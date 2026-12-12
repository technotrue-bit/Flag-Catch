/**
 * Game controllers, whatever make: which family a pad belongs to (for the
 * button names on screen), and how to read one whose browser hands it over in
 * its own raw layout instead of the "standard" one.
 *
 * Every pad is read into the standard layout (see binds.ts): 0 bottom face
 * button, 1 right, 2 left, 3 top, 4/5 shoulders, 6/7 triggers, 8 View/Share/−,
 * 9 Menu/Options/+, 10/11 stick clicks, 12-15 the d-pad, 16 Home/PS, 17 the
 * touchpad or Capture. Buttons go by where they sit, not by what they say, so a
 * Nintendo pad's bottom button (B) does what an Xbox pad's A does; only the
 * names on screen change.
 *
 * Most browsers give Xbox, PlayStation, Switch Pro and MFi pads (iPhone and
 * iPad Safari) the standard layout already. The rest (Firefox on some systems,
 * Safari on a Mac with a DirectInput pad, cheap USB pads, 8BitDo in D-input
 * mode) come raw: their d-pad is often a "hat" on one axis and the right stick
 * can sit on any of axes 2 to 5. layoutFor works that out from the pad's
 * name and what its axes read while nobody touches them.
 *
 * Pure, so the tests can run it.
 */

export type PadStyle = "xbox" | "playstation" | "nintendo" | "generic";
/** Settings: "auto" goes by the pad's name. */
export type PadStyleSetting = "auto" | "xbox" | "playstation" | "nintendo";
export const PAD_STYLE_OPTIONS: readonly PadStyleSetting[] = ["auto", "xbox", "playstation", "nintendo"];

export type PadDeadzone = "small" | "normal" | "large";
export const PAD_DEADZONE_OPTIONS: readonly PadDeadzone[] = ["small", "normal", "large"];
/** How far a stick must lean before it counts. "large" is for older, worn pads whose sticks drift. */
export const DEADZONES: Readonly<Record<PadDeadzone, number>> = { small: 0.1, normal: 0.17, large: 0.28 };

/** The few parts of a browser Gamepad that are read here (so tests can make one). */
export interface PadLike {
  id: string;
  index?: number;
  mapping: string;
  axes: readonly number[];
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
}

export interface PadInfo {
  /** USB vendor and product, four hex digits each, where the browser gives them. */
  vendor: string | null;
  product: string | null;
  style: PadStyle;
  /** A short name for the pad: "Xbox controller", "DualSense", "Controller". */
  name: string;
}

const SONY = "054c";
const MICROSOFT = "045e";
const NINTENDO = "057e";
const EIGHTBITDO = "2dc8";
const LOGITECH = "046d";

/**
 * What a pad is, from the name the browser gives it. Chrome says
 * "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
 * Firefox "054c-0ce6-DualSense Wireless Controller", Safari
 * "DualSense Wireless Controller Extended Gamepad" (no numbers at all).
 */
export function padInfo(id: string): PadInfo {
  const low = id.toLowerCase();
  let vendor: string | null = null;
  let product: string | null = null;
  const chrome = /vendor:\s*([0-9a-f]{1,4})\s*product:\s*([0-9a-f]{1,4})/.exec(low);
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/.exec(low);
  const m = chrome ?? firefox;
  if (m) {
    vendor = m[1].padStart(4, "0");
    product = m[2].padStart(4, "0");
  }
  const has = (re: RegExp) => re.test(low);
  let style: PadStyle = "generic";
  let name = "Controller";
  if (has(/xbox|xinput|x-box|microsoft/) || vendor === MICROSOFT) {
    style = "xbox";
    name = "Xbox controller";
  } else if (has(/joy-?con/)) {
    style = "nintendo";
    name = "Joy-Con";
  } else if (has(/pro controller|nintendo|switch/) || vendor === NINTENDO) {
    style = "nintendo";
    name = "Switch Pro Controller";
  } else if (has(/8bitdo/) || vendor === EIGHTBITDO) {
    // 8BitDo pads print the Nintendo layout: B at the bottom, A on the right.
    style = "nintendo";
    name = "8BitDo controller";
  } else if (has(/dualsense/) || (vendor === SONY && (product === "0ce6" || product === "0df2"))) {
    style = "playstation";
    name = "DualSense";
  } else if (has(/dualshock|playstation|ps4|ps5|sony/) || vendor === SONY) {
    style = "playstation";
    name = "DualShock";
  } else if (/^wireless controller\b/.test(low.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/, ""))) {
    // What a DualShock 4 calls itself on some systems, with nothing else to go on.
    style = "playstation";
    name = "DualShock";
  } else if (has(/backbone|kishi|nimbus|mfi|extended gamepad|stadia|steam|logitech/) || vendor === LOGITECH) {
    // MFi pads (iPhone, iPad, Mac) and most others print A at the bottom, Xbox style.
    style = "xbox";
    name = "Controller";
  }
  return { vendor, product, style, name };
}

/** The family whose names to show: the player's pick in Settings, else the pad's own. */
export function styleFor(setting: PadStyleSetting, detected: PadStyle): PadStyle {
  return setting === "auto" ? detected : setting;
}

/** Where each standard control comes from on one pad. */
export interface Layout {
  standard: boolean;
  /** Raw button index for each standard button (18 of them), or -1 for none. */
  buttons: number[];
  /** Raw axes for the left and right sticks (x, y), -1 for none. */
  left: [number, number];
  right: [number, number];
  /** An axis that carries the d-pad as a hat switch, or -1. */
  hat: number;
  /** Two axes that carry the d-pad as -1/0/1 (x, y), or null. */
  dpadAxes: [number, number] | null;
}

export const STANDARD_BUTTONS = 18;
const IDENTITY = Array.from({ length: STANDARD_BUTTONS }, (_, i) => i);

function looksLikeHat(v: number | undefined): boolean {
  // A hat at rest reads past 1 (Chrome gives 3.29); pressed it gives one of eight steps between -1 and 1.
  return v !== undefined && Math.abs(v) > 1.05;
}

/**
 * How to read `gp`. `rest` is what its axes read the first time it was seen (sticks resting, triggers let go):
 * a trigger rests at -1 and a hat past 1, which tells them apart from the right stick's axes.
 */
export function layoutFor(gp: PadLike, rest: readonly number[] = gp.axes): Layout {
  if (gp.mapping === "standard") return { standard: true, buttons: IDENTITY, left: [0, 1], right: [2, 3], hat: -1, dpadAxes: null };
  const info = padInfo(gp.id);
  const nb = gp.buttons.length;
  const na = gp.axes.length;
  const buttons = IDENTITY.map((i) => (i < nb && i < 12 ? i : -1));
  if (info.style === "playstation") {
    // Sony's raw order: Square, Cross, Circle, Triangle, L1, R1, L2, R2, Share, Options, L3, R3, PS, touchpad.
    buttons[0] = 1;
    buttons[1] = 2;
    buttons[2] = 0;
    buttons[3] = 3;
    buttons[16] = nb > 12 ? 12 : -1;
    buttons[17] = nb > 13 ? 13 : -1;
  } else if (info.style === "nintendo") {
    // Switch Pro and 8BitDo raw: B, A, Y, X by position already, then L, R, ZL, ZR, −, +, sticks, Home, Capture.
    buttons[16] = nb > 12 ? 12 : -1;
    buttons[17] = nb > 13 ? 13 : -1;
  } else if (info.vendor === "0079" || /dragonrise|generic\s+usb\s+joystick/i.test(gp.id)) {
    // The common cheap USB pad: 1 (top), 2 (right), 3 (bottom), 4 (left).
    buttons[0] = 2;
    buttons[1] = 1;
    buttons[2] = 3;
    buttons[3] = 0;
  }
  // A d-pad as buttons 12 to 15, where a raw pad has exactly that many and no hat.
  let hat = -1;
  if (na > 9 && (looksLikeHat(rest[9]) || looksLikeHat(gp.axes[9]))) hat = 9;
  else for (let a = 2; a < na && hat < 0; a++) if (looksLikeHat(rest[a])) hat = a;
  // Axes 2 and up that move like a stick: not a trigger (resting at -1) nor the hat.
  const free: number[] = [];
  for (let a = 2; a < Math.min(na, 8); a++) {
    if (a === hat) continue;
    const r = rest[a] ?? 0;
    if (r < -0.9) continue;
    free.push(a);
  }
  const right: [number, number] = free.length >= 2 ? [free[0], free[1]] : [-1, -1];
  // No hat: a d-pad on two -1/0/1 axes (Linux gives axes 6 and 7), else on buttons 12-15 if the pad has them.
  let dpadAxes: [number, number] | null = null;
  if (hat < 0 && na >= 8 && !right.includes(6) && !right.includes(7)) dpadAxes = [6, 7];
  if (hat < 0 && !dpadAxes && nb >= 16) for (let i = 12; i < 16; i++) buttons[i] = i;
  return { standard: false, buttons, left: [0, 1], right, hat, dpadAxes };
}

/** The d-pad from a hat axis: [x, y], x right, y up. Eight steps from -1 (up) going clockwise; anything else is let go. */
export function hatDir(v: number): [number, number] {
  if (!(v >= -1.05 && v <= 1.05)) return [0, 0];
  const step = ((Math.round((v + 1) * 3.5) % 8) + 8) % 8;
  const X = [0, 1, 1, 1, 0, -1, -1, -1];
  const Y = [1, 1, 0, -1, -1, -1, 0, 1];
  return [X[step], Y[step]];
}

/**
 * A stick with a round dead zone: nothing inside `dz`, then 0 to 1 over the rest of the way, so a light lean still
 * gives a slow, fine move and full lean reaches 1 a little before the rim (worn sticks often stop short of it).
 * Returns [x, y] with length 0 to 1.
 */
export function radialDeadzone(x: number, y: number, dz: number, outer = 0.94): [number, number] {
  const mag = Math.hypot(x, y);
  if (!(mag > dz)) return [0, 0];
  const k = Math.min(1, (mag - dz) / Math.max(0.05, outer - dz)) / mag;
  return [x * k, y * k];
}

/** One pad read into the standard layout. */
export interface PadFrame {
  /** Standard buttons held down, 18 of them. */
  pressed: boolean[];
  /** How far each is pressed, 0 to 1 (the triggers go in between). */
  values: number[];
  lx: number;
  ly: number;
  rx: number;
  ry: number;
}

/** A trigger counts as pulled from 30% of the way, and stays pulled until let back under 15%, so it never chatters. */
export const TRIGGER_ON = 0.3;
export const TRIGGER_OFF = 0.15;

/** Reads `gp` with `layout`; `prev` is last frame's pressed list (for the triggers' hold). */
export function readPad(gp: PadLike, layout: Layout, prev: readonly boolean[] = []): PadFrame {
  const pressed: boolean[] = new Array(STANDARD_BUTTONS).fill(false);
  const values: number[] = new Array(STANDARD_BUTTONS).fill(0);
  for (let s = 0; s < STANDARD_BUTTONS; s++) {
    const r = layout.buttons[s];
    const b = r >= 0 ? gp.buttons[r] : undefined;
    if (!b) continue;
    const v = Number.isFinite(b.value) ? Math.max(0, Math.min(1, b.value)) : 0;
    values[s] = b.pressed && v === 0 ? 1 : v;
    if (s === 6 || s === 7) {
      // Analog triggers: by how far they're pulled, with a hold so a half pull doesn't flicker. Digital ones say pressed.
      const analog = v > 0 && v < 1;
      pressed[s] = analog ? v > (prev[s] ? TRIGGER_OFF : TRIGGER_ON) : b.pressed || v > 0.5;
    } else pressed[s] = b.pressed || v > 0.5;
  }
  const axis = (i: number) => {
    const v = i >= 0 ? gp.axes[i] : 0;
    return v !== undefined && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  };
  let dx = 0;
  let dy = 0;
  if (layout.hat >= 0) [dx, dy] = hatDir(gp.axes[layout.hat] ?? 9);
  else if (layout.dpadAxes) {
    const ax = axis(layout.dpadAxes[0]);
    const ay = axis(layout.dpadAxes[1]);
    dx = ax > 0.5 ? 1 : ax < -0.5 ? -1 : 0;
    dy = ay > 0.5 ? -1 : ay < -0.5 ? 1 : 0;
  }
  if (dy > 0) pressed[12] = true;
  if (dy < 0) pressed[13] = true;
  if (dx < 0) pressed[14] = true;
  if (dx > 0) pressed[15] = true;
  for (let s = 12; s < 16; s++) if (pressed[s]) values[s] = 1;
  return { pressed, values, lx: axis(layout.left[0]), ly: axis(layout.left[1]), rx: axis(layout.right[0]), ry: axis(layout.right[1]) };
}

/**
 * Button names by family, in the standard order. PlayStation's face buttons are shapes; Nintendo's go by where they
 * sit (B at the bottom, A on the right), the other way round from Xbox.
 */
export const PAD_NAMES: Readonly<Record<PadStyle, readonly string[]>> = {
  xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "Up", "Down", "Left", "Right", "Home", "Share"],
  generic: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home", "Pad"],
  playstation: ["✕", "○", "□", "△", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "Up", "Down", "Left", "Right", "PS", "Pad"],
  nintendo: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "−", "+", "LS", "RS", "Up", "Down", "Left", "Right", "Home", "Capture"],
};

/** Words for the family, for "PlayStation controller connected". */
export const STYLE_NAMES: Readonly<Record<PadStyle, string>> = {
  xbox: "Xbox",
  playstation: "PlayStation",
  nintendo: "Nintendo",
  generic: "Generic",
};
