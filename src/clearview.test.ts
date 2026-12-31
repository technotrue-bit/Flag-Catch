import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { craftDef, HELI, JETS } from "./carrier";
import { GOAL_TIP, TIPS, TIP_TEXT } from "./coach";
import { brimOf, covered, isTiny, lineOn, LINES, middle, overlaps, pickLine, TIP_LETTERS, type ViewBoxes, viewBoxes } from "./clearview";
import { dsLayout } from "./ds";
import hud from "./hud.ts?raw";
import { allThumbs, restingThumbs, skyCovered, slotOf, thumbBoxes, TOUCH } from "./thumbs";

const NO = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCH_UP = { top: 59, right: 0, bottom: 34, left: 0 };
const NOTCH_SIDE = { top: 0, right: 59, bottom: 21, left: 59 };
/** Phones held upright and sideways, the smallest first, some with a notch. */
const UPRIGHT = [[320, 568, NO], [360, 640, NO], [390, 664, NO], [430, 932, NO], [430, 932, NOTCH_UP]] as const;
const SIDEWAYS = [[568, 320, NO], [667, 375, NO], [740, 360, NO], [852, 393, NOTCH_SIDE], [932, 430, NO]] as const;
const MODES = Object.keys(GOAL_TIP);
/** Horde has ten hearts, everyone else three; both ways of holding the phone. */
const cases = MODES.flatMap((mode) => [false, true].map((leftHanded) => ({ mode, leftHanded, conquest: mode === "conquest", hearts: mode === "horde" ? 10 : 3 })));

/** What stands over the view, with a tip up and without. */
const over = (b: ViewBoxes, tip: boolean) => [b.score, b.hearts, b.chip, b.zones, b.map, tip ? b.tip : b.line, tip ? null : b.board];

describe("the game view belongs to the game", () => {
  it("upright, under 15% of it is covered, and the message and the tip are off it altogether", () => {
    for (const [w, h, inset] of UPRIGHT)
      for (const c of cases) {
        const b = viewBoxes({ w, h, inset, split: dsLayout(w, h, inset), ...c });
        for (const tip of [true, false]) expect([w, h, c.mode, covered(b.view, over(b, tip)) < 0.15]).toEqual([w, h, c.mode, true]);
        expect(overlaps(b.line, b.view)).toBe(false);
        expect(overlaps(b.tip, b.view)).toBe(false);
      }
  });

  it("sideways, under 10% of it is covered with a tip up", () => {
    for (const [w, h, inset] of SIDEWAYS)
      for (const c of cases) {
        const b = viewBoxes({ w, h, inset, split: null, ...c });
        expect([w, h, c.mode, covered(b.view, over(b, true)) < 0.1]).toEqual([w, h, c.mode, true]);
      }
  });

  it("nothing stands over your animal or the ground ahead, and no piece covers another", () => {
    for (const [sizes, up] of [[UPRIGHT, true], [SIDEWAYS, false]] as const)
      for (const [w, h, inset] of sizes)
        for (const c of cases)
          for (const tip of [true, false]) {
            const b = viewBoxes({ w, h, inset, split: up ? dsLayout(w, h, inset) : null, ...c });
            const list = over(b, tip).filter((q) => !!q);
            for (const q of list) {
              expect([w, h, c.mode, overlaps(q, middle(b.view))]).toEqual([w, h, c.mode, false]);
              expect(q.x >= 0 && q.y >= 0 && q.x + q.w <= w && q.y + q.h <= h).toBe(true);
            }
            for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect([w, h, c.mode, i, j, overlaps(list[i], list[j])]).toEqual([w, h, c.mode, i, j, false]);
          }
  });

  it("the line steps off thumb buttons that reach past the middle, on either hand", () => {
    const tower = { x: 278, y: 68, w: 64, h: 64 };
    for (const leftHanded of [false, true]) {
      const b = viewBoxes({ w: 568, h: 320, inset: NO, split: null, conquest: true, hearts: 3, leftHanded, buttons: [leftHanded ? { ...tower, x: 568 - tower.x - tower.w } : tower] });
      expect(overlaps(b.line, leftHanded ? { ...tower, x: 568 - tower.x - tower.w } : tower)).toBe(false);
      expect(b.line.w).toBeGreaterThan(190);
      expect(overlaps(b.line, middle(b.view))).toBe(false);
    }
  });

  it("says one thing at a time, the most pressing first", () => {
    expect(pickLine({})).toBe("");
    expect(pickLine({ land: true })).toBe("land");
    expect(pickLine({ land: true, news: true, tip: true })).toBe("tip");
    // The tide's warning isn't held back by a tip, but a missile or being knocked out comes first.
    expect(pickLine({ tide: true, news: true, tip: true, work: true, steer: true })).toBe("tide");
    expect(pickLine({ tide: true, out: true })).toBe("out");
    expect(pickLine(Object.fromEntries(LINES.map((l) => [l, true])))).toBe("alert");
  });

  it("only a warning, or when you're back, may stand on the rival flyer you're after", () => {
    for (const l of LINES) expect([l, pickLine({ [l]: true }, true)]).toEqual([l, l === "alert" || l === "out" ? l : ""]);
    expect(pickLine({ tip: true, news: true }, false)).toBe("tip");
    // Someone under the message sideways; upright it's between the screens, so nobody ever is.
    const on = (b: ViewBoxes) => lineOn(b, { x: b.line.x + 20, y: b.line.y + 5, w: 40, h: 60 });
    expect(on(viewBoxes({ w: 568, h: 320, inset: NO, split: null, conquest: false, hearts: 3, leftHanded: false }))).toBe(true);
    expect(on(viewBoxes({ w: 320, h: 568, inset: NO, split: dsLayout(320, 568, NO), conquest: false, hearts: 3, leftHanded: false }))).toBe(false);
  });

  it("knows how far down the view the words along its top reach", () => {
    // Sideways that's to the bottom of the message; upright the message is off the view, so it's the score, or the zones.
    for (const [w, h, inset] of SIDEWAYS)
      for (const c of cases) {
        const b = viewBoxes({ w, h, inset, split: null, ...c });
        expect(brimOf(b)).toBeCloseTo((b.line.y + b.line.h) / h);
        expect(brimOf(b)).toBeLessThan(0.3);
      }
    for (const [w, h, inset] of UPRIGHT)
      for (const c of cases) {
        const b = viewBoxes({ w, h, inset, split: dsLayout(w, h, inset), ...c });
        const last = b.zones ?? b.score;
        expect(brimOf(b)).toBeCloseTo((last.y + last.h - b.view.y) / b.view.h);
      }
  });

  it("a tip is one short line", () => {
    // The words a button goes by on touch.
    const name = { fire: "SHOTGUN", item: "ITEM", special: "GRENADE", jump: "MISSILE", dive: "SMOKE" } as Record<string, string>;
    for (const tip of TIPS) expect([tip, TIP_TEXT[tip].replace(/\{(\w+)\}/g, (_, k: string) => name[k]).length <= TIP_LETTERS]).toEqual([tip, true]);
    expect(isTiny(568, 320)).toBe(true);
  });

  it("none of it shows behind the menus", () => {
    const rule = hud.match(/\.fc-hud\.fc-menu\.fc-menu :is\(([^)]+)\)\{display:none!important\}/)?.[1].split(",") ?? [];
    for (const piece of ["line", "top", "hearts", "cflags", "streak", "combo", "myship", "map", "map-mag", "sb", "btn", "way", "spawnbar"]) expect(rule).toContain(`.fc-${piece}`);
  });
});

describe("the sky belongs to the rivals in it", () => {
  /** Every animal there is, and the aircraft one of them launches. */
  const rides = [...Object.values(ANIMALS), craftDef(HELI), craftDef(JETS)];
  const states = [{ conquest: true, flag: false }, { conquest: false, flag: true }, { conquest: false, flag: false }];
  const rooms = SIDEWAYS.flatMap(([w, h, inset]) => [false, true].flatMap((leftHanded) => [false, true].map((big) => ({ w, h, inset, leftHanded, big }))));

  it("sideways, no thumb button is in it at rest, and under 15% of it is covered with all of them up", () => {
    for (const o of rooms)
      for (const def of rides)
        for (const s of states) {
          const sky = (list: Parameters<typeof thumbBoxes>[1]) => skyCovered(Object.values(thumbBoxes(def, list, o)), o.w, o.h, o.leftHanded);
          expect([o.w, o.big, def.name, s.conquest, sky(restingThumbs(def, s.conquest)) < 0.01]).toEqual([o.w, o.big, def.name, s.conquest, true]);
          expect([o.w, o.big, def.name, s, sky(allThumbs(def, s)) < 0.15]).toEqual([o.w, o.big, def.name, s, true]);
        }
  });

  it("every button is a finger wide, on the screen, off your animal, and touches no other", () => {
    for (const o of rooms)
      for (const def of rides)
        for (const s of states) {
          const at = Object.entries(thumbBoxes(def, allThumbs(def, s), o));
          for (const [name, q] of at) {
            expect([def.name, name, Math.min(q.w, q.h) >= TOUCH]).toEqual([def.name, name, true]);
            expect([o.w, def.name, name, q.x >= 0 && q.y >= 0 && q.x + q.w <= o.w && q.y + q.h <= o.h]).toEqual([o.w, def.name, name, true]);
            const inward = o.leftHanded ? o.w / 2 - q.x - q.w : q.x - o.w / 2;
            expect([o.w, o.big, def.name, name, inward > o.h * (o.big ? 0.09 : 0.13)]).toEqual([o.w, o.big, def.name, name, true]);
          }
          for (const [a, p] of at)
            for (const [b, q] of at) {
              if (a >= b) continue;
              const between = Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2) - (p.w + q.w) / 2;
              expect([o.w, o.big, def.name, a, b, between > 2]).toEqual([o.w, o.big, def.name, a, b, true]);
            }
        }
  });

  it("a button comes back where it was: its place depends on the animal alone", () => {
    for (const def of rides)
      for (const o of rooms) {
        const [none, all] = [thumbBoxes(def, restingThumbs(def, false), o), thumbBoxes(def, allThumbs(def, { conquest: false, flag: true }), o)];
        for (const b of restingThumbs(def, false)) expect(none[b]).toEqual(all[b]);
      }
    expect(slotOf(ANIMALS.eagle, "item")).toBe("s1");
  });

  it("upright, no thumb button is styled under a finger's width", () => {
    const small = [...hud.matchAll(/^(\.fc-ds [^{]*\.fc-(?:throw|jump|item|special|tower|dive|medic|roll|loop|boost|coverbtn|toss|sprint|grab)[^{ ]*)\{([^}]*)\}/gm)].filter(([, , body]) => Number(/(?:^|;)width:(\d+)px/.exec(body)?.[1] ?? TOUCH) < TOUCH);
    expect(small.map(([, sel]) => sel)).toEqual([]);
  });
});
