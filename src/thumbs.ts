/**
 * The thumb buttons on a phone held sideways: which ones an animal has, and where each stands. They keep under the sky,
 * where rivals fly, and to the right of your animal, and each has one place it always comes back to. hud.ts lays the pad
 * out from this, and clearview.test.ts holds every animal to it.
 */
import { type AnimalDef, canBoost } from "./animals";
import type { Insets, Rect } from "./ds";

export type Thumb = "fire" | "jump" | "item" | "special" | "roll" | "loop" | "boost" | "medic" | "dive" | "tower" | "grab" | "cover" | "toss" | "sprint";

/** Fingers need this much, in CSS pixels. */
export const TOUCH = 44;

/** What an animal is up to, as far as its buttons go. */
export interface ThumbState {
  conquest: boolean;
  /** Carrying a flag. */
  flag: boolean;
}

/** The buttons an animal has while flying or driving about, nothing held and nobody in reach. */
export function restingThumbs(def: AnimalDef, conquest: boolean): Thumb[] {
  const out: Thumb[] = ["fire", "jump"];
  const air = def.cls === "air";
  if (def.ability) out.push("special");
  if (air || def.bigRig) out.push("loop");
  if (air) out.push("roll");
  if (canBoost(def)) out.push("boost");
  if (def.medic) out.push("medic");
  if (def.blade || def.smoke || def.bigRig || def.leapForm || def.medic || def.ability === "patrol") out.push("dive");
  if (conquest) out.push("tower");
  return out;
}

/** Every button an animal can have on screen at once: ITEM with one held, GRAB with a teammate in reach, and so on. */
export function allThumbs(def: AnimalDef, s: ThumbState): Thumb[] {
  const out = restingThumbs(def, s.conquest);
  out.push("item");
  if (def.dive && !out.includes("dive")) out.push("dive");
  if (s.flag) out.push("toss", "sprint");
  else if (def.weapon === "gatling") out.push("grab");
  if (def.cls !== "air" && !def.blade && !def.ship) out.push("cover");
  return out;
}

/**
 * The places round FIRE in the corner. JUMP is beside it. `r1` to `r4` run in a row over them, from the edge in; `l1` and
 * `l2` stand past JUMP, one over the other; `s1` and `s2` are over the row, in the sky, only for what comes and goes.
 */
type Slot = "fire" | "jump" | "r1" | "r2" | "r3" | "r4" | "l1" | "l2" | "s1" | "s2";

/** Where a button of this animal's stands. It never depends on what else is up, so a thumb needn't look for it. */
export function slotOf(def: AnimalDef, b: Thumb): Slot {
  const air = def.cls === "air";
  switch (b) {
    case "fire":
    case "jump":
      return b;
    case "special":
      return air ? "r1" : "r2";
    case "item":
      return air && def.ability ? "s1" : "r1";
    case "loop":
      return air ? "r2" : "r4";
    case "roll":
      return "r3";
    case "boost":
    case "medic":
      return "r4";
    case "dive":
      return air ? "l2" : "r3";
    case "tower":
      return "l1";
    case "grab":
    case "cover":
      return "l2";
    case "toss":
      return air ? (def.medic ? "s2" : "l2") : "l1";
    case "sprint":
      return air ? "l1" : def.bigRig ? "s1" : "r4";
  }
}

export interface ThumbRoom {
  w: number;
  h: number;
  inset: Insets;
  leftHanded: boolean;
  /** The Big Buttons setting. */
  big: boolean;
}

/** Each place as a square on the screen. */
export function thumbSlots(o: ThumbRoom): Record<Slot, Rect> {
  // From the smallest phone (320 high) to the biggest.
  const t = Math.min(1, Math.max(0, (o.h - 320) / 110));
  const big = o.big ? 1 : 0;
  const fire = Math.round(100 + 6 * t + big * (10 + 4 * t));
  const jump = Math.round(72 + 4 * t + big * (2 + 10 * t));
  const size = Math.round(50 + 12 * t + big * (4 + 4 * t));
  const side = Math.round(50 + 12 * t);
  const gap = Math.round(4 + 2 * t);
  const e = Math.round(Math.max(10 + 8 * t, o.inset.right ? o.inset.right + 8 : 0));
  const b = Math.round(Math.max(10 + 10 * t, o.inset.bottom));
  // `x` in from the thumb's edge and `y` up from the bottom, to the button's near corner.
  const at = (x: number, y: number, s: number): Rect => ({ x: Math.round(o.leftHanded ? x : o.w - x - s), y: Math.round(o.h - y - s), w: s, h: s });
  // The row over FIRE: on the smallest phones as high as gives a thumb some air, but under the sky.
  const row = Math.min(b + fire + gap + size * 0.3 * (1 - t), Math.max(b + fire + gap, o.h * (1 - SKY.bottom) - size));
  const r = (n: number) => at(e + n * (size + gap), row, size);
  const jx = e + fire + gap + 2;
  // Past JUMP, as near as two round buttons go.
  const reach = (jump + side) / 2 + gap;
  const l1x = jx + jump / 2 + Math.sqrt(reach ** 2 - (jump / 2 - side / 2) ** 2) - side / 2;
  const up = b + side + gap;
  // The one over it clears the row's last, too.
  const down = row + size / 2 - (up + side / 2);
  const clear = Math.sqrt(Math.max(0, ((size + side) / 2 + gap) ** 2 - down ** 2));
  const l2x = Math.max(l1x, e + 3 * (size + gap) + size / 2 + clear - side / 2);
  const high = row + size + gap;
  return {
    fire: at(e, b, fire),
    jump: at(jx, b, jump),
    r1: r(0),
    r2: r(1),
    r3: r(2),
    r4: r(3),
    l1: at(l1x, b, side),
    l2: at(l2x, up, side),
    s1: at(e, high, side),
    s2: at(e + size + gap, high, side),
  };
}

export function thumbBoxes(def: AnimalDef, buttons: readonly Thumb[], o: ThumbRoom): Partial<Record<Thumb, Rect>> {
  const slots = thumbSlots(o);
  return Object.fromEntries(buttons.map((b) => [b, slots[slotOf(def, b)]]));
}

/** The sky rivals fly in, on the thumb's side: from the middle to the edge, and from under the score to over the ground. */
export const SKY = { top: 0.12, bottom: 0.45 };

/** The share of that sky behind these round buttons, 0 to 1. */
export function skyCovered(buttons: readonly Rect[], w: number, h: number, leftHanded = false): number {
  let hit = 0;
  let all = 0;
  for (let y = h * SKY.top + 0.5; y < h * SKY.bottom; y++)
    for (let x = (leftHanded ? 0 : w / 2) + 0.5; x < (leftHanded ? w / 2 : w); x++) {
      all++;
      if (buttons.some((q) => (x - q.x - q.w / 2) ** 2 + (y - q.y - q.h / 2) ** 2 < (q.w / 2) ** 2)) hit++;
    }
  return hit / all;
}
