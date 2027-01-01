import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { craftDef, HELI, JETS } from "./carrier";
import { GOAL_TIP, TIPS, TIP_TEXT } from "./coach";
import { brimOf, brimWide, covered, FAR_LINE, isTiny, lineOn, LINES, middle, overlaps, pickLine, thumbsOf, TIP_LETTERS, type ViewBoxes, viewBoxes } from "./clearview";
import { laserWords, outWord, SIDE_WORDS } from "./dogfight";
import { dsLayout } from "./ds";
import hud from "./hud.ts?raw";
import type { Player } from "./sim";
import { STEALTH } from "./stealth";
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

  it("and how far they reach to either side: on a phone held sideways there's clear sky up to the edge beside them", () => {
    for (const [w, h, inset] of SIDEWAYS)
      for (const c of cases) {
        const b = viewBoxes({ w, h, inset, split: null, ...c });
        const out = (brimWide(b) * h) / 2;
        for (const q of [b.score, b.line, ...(b.zones ? [b.zones] : [])]) expect([q.x >= w / 2 - out - 1e-6, q.x + q.w <= w / 2 + out + 1e-6]).toEqual([true, true]);
        expect(out).toBeLessThan(0.4 * w);
      }
  });

  it("knows where the thumb buttons over the view are, from its middle, for the dogfight camera to keep you clear of", () => {
    const buttons = [{ x: 446, y: 196, w: 104, h: 104 }, { x: 354, y: 60, w: 76, h: 76 }];
    const [fire, high] = thumbsOf({ x: 0, y: 0, w: 568, h: 320 }, buttons);
    // To the right of the middle and up from it, in halves of the view's height.
    expect(fire.x).toBeCloseTo((446 + 52 - 284) / 160);
    expect(fire.y).toBeCloseTo((160 - 196 - 52) / 160);
    expect(fire.r).toBeCloseTo(52 / 160);
    expect(high.y).toBeGreaterThan(0);
    // Upright the view is the top screen, with the buttons all below it. One that isn't up doesn't count.
    const split = dsLayout(390, 844, NO);
    expect(thumbsOf(split.top, [{ x: 282, y: split.bottom.y + 200, w: 88, h: 88 }])).toEqual([]);
    expect(thumbsOf({ x: 0, y: 0, w: 568, h: 320 }, [])).toEqual([]);
  });

  it("a thumb button that calls for you keeps its words the right way round, under either thumb", () => {
    const css = hud.replace(/\$\{[^}]*\}/g, "x");
    const frames = [...css.matchAll(/@keyframes ([\w-]+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)];
    // Two of a name and the later one wins, wherever it was meant for.
    const names = frames.map((m) => m[1]);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    // Left-handed, the pad is turned over and each button turned back, by its transform: an animation that sets one undoes that.
    const moves = new Map(frames.map((m) => [m[1], /transform/.test(m[2])]));
    const lit = [...css.matchAll(/^\.fc-(?:btn|throw|special|jump|item|grab|cover|boost|roll|loop)[\w.-]*\{[^}]*animation:(?!none)([\w-]+)/gm)].map((m) => m[1]);
    expect(lit.length).toBeGreaterThan(3);
    for (const n of lit) expect([n, moves.get(n)]).toEqual([n, false]);
  });

  it("every warning fits on the line, whole, on every phone, and so does the big word that says to dodge now", () => {
    // How wide the line's font draws each letter, in thousandths of its size, as measured in the page.
    const em = Object.fromEntries("A732 B690 C772 D739 E589 F587 G804 H732 I287 J396 K687 L547 M912 N742 O878 P649 Q878 R667 S647 T552 U724 V712 W1032 X682 Y672 Z567 !400 .408 m929 2700 5700".split(" ").map((q) => [q[0], Number(q.slice(1))]));
    const wide = (text: string, px: number): number => [...text].reduce((n, c) => n + ((em[c] ?? 180) / 1000) * px + 0.2, 0);
    // What the stylesheet gives each piece: the first number of pixels after `prop` in the rule.
    const css = (rule: string, prop: string): number => Number(new RegExp(`[;{]${prop}:(?:0 )?([\\d.]+)px`).exec(hud.slice(hud.indexOf(`\n${rule}{`)).split("}")[0] + ";")![1]);
    const [arrow, face, far] = [css(".fc-alert .dir", "width"), css(".fc-line .fc-face,.fc-alert .face i", "width"), css(".fc-alert .far", "min-width")];
    const [gap, big] = [css(".fc-hud .fc-line", "gap"), css(".fc-hud .fc-alert.laser.now", "font-size")];

    // All they say, whatever you ride and have ready: a laser from start to end, and a rival with you in its sights.
    const riders = Object.values(ANIMALS).flatMap((def) =>
      [[0, 0], [5, 0], [5, 5]].map(([rollCd, loopCd]) => ({ def, rollCd, loopCd, specialCd: rollCd, boostFuel: 9, alt: 5 + loopCd, carrying: -1, onSurface: loopCd === 0, coyoteT: 0 }) as unknown as Player),
    );
    const last = STEALTH.laserLock - 0.1;
    const lasers = riders.flatMap((p) => [laserWords(p, 0.5, false), laserWords(p, last, false), laserWords(p, last, true)]);
    expect([...new Set(lasers.map((l) => l.todo))].sort()).toEqual(["", "BRACE!", "CLIMB NOW!", "FLARES NOW!", "JUMP NOW!", "LOOP NOW!", "ROLL NOW!", "WAIT FOR IT..."]);
    // (Only the bomber is warned of one that isn't on its tail.)
    const rivals = riders.filter((p) => flies(p.def)).flatMap((p) => (["tail", "left", "right", "ahead"] as const).slice(0, p.def.weapon === "belly" ? 4 : 1).map((side) => ({ side, where: SIDE_WORDS[side], out: outWord(p) })));
    expect([...new Set(rivals.map((r) => r.out))].sort()).toEqual(["BOOST!", "CLIMB!", "DROP!", "FLARES!", "LOOP!", "ROLL!"]);

    const cut = new Set<string>();
    for (const [sizes, up] of [[[...UPRIGHT, [390, 844, NO]], true], [[...SIDEWAYS, [844, 390, NO]], false]] as const)
      for (const [w, h, inset] of sizes)
        for (const c of cases) {
          const b = viewBoxes({ w, h, inset, split: up ? dsLayout(w, h, inset) : null, ...c });
          const tiny = !up && isTiny(w, h);
          const px = css(up ? ".fc-ds .fc-hud .fc-line" : tiny ? ".fc-tiny .fc-line" : ".fc-hud .fc-line", "font-size");
          const pad = css(tiny ? ".fc-tiny .fc-line" : ".fc-hud .fc-line", "padding");
          const fits = (say: string, pieces: number[]): void => {
            const needs = pieces.reduce((n, q) => n + q + gap, 2 * pad - gap);
            if (needs > b.line.w) cut.add(`${w}x${h}: ${say} takes ${Math.ceil(needs)} px of ${b.line.w}`);
          };
          for (const l of lasers) fits(`${l.what} ${l.todo}`, [arrow, ...[l.what, l.todo].filter((q) => q).map((q) => wide(q, l.now ? big : px))]);
          for (const words of [["MISSILE LOCK", "FLARES ON"], ["MISSILE LOCK", "FLARES!"], ["STICKY BOMB", "GET AWAY!"], ["BOMB ON YOU"], ["GRAPPLE", "GET AWAY!"], ["GRAPPLED", "TAP JUMP!"]]) fits(words.join(" "), [arrow, ...words.map((q) => wide(q, px))]);
          for (const { side, where, out } of rivals) {
            const off = b.line.w >= FAR_LINE && (up || side === "tail" || side === "ahead") ? [Math.max(far, wide("25 m", px))] : [];
            fits(`${where} ${out}`, [arrow, face, wide(where, px), ...off, wide(out, px)]);
          }
        }
    expect([...cut]).toEqual([]);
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

  it("the Patrol Python's PURSUIT stands with its other buttons, whatever else is up", () => {
    for (const o of rooms)
      for (const s of states) {
        const at = thumbBoxes(ANIMALS.python, allThumbs(ANIMALS.python, s), o);
        expect([o.w, o.leftHanded, o.big, s, !!at.dive]).toEqual([o.w, o.leftHanded, o.big, s, true]);
        // Level with SPIKES and next to it, at both button sizes.
        expect([at.dive!.y, at.dive!.w]).toEqual([at.special!.y, at.special!.w]);
        expect(Math.abs(at.dive!.x - at.special!.x)).toBeLessThan(at.dive!.w + 8);
      }
  });

  it("on a tablet, where the styles place it, the Patrol Python's PURSUIT touches no other button at either size", () => {
    const place = (name: string, big: boolean) => {
      const mine = [`.fc-${name}`, ...(big ? [`.fc-big .fc-${name}`, `.fc-big .cop .fc-${name}`] : [])];
      const at = { width: 0, right: 0, bottom: 0 };
      for (const [, names, body] of hud.matchAll(/^(\.fc-[^{}()\n]*)\{([^}\n]*)\}/gm)) {
        if (!names.split(",").some((n) => mine.includes(n))) continue;
        for (const side of ["width", "right", "bottom"] as const) at[side] = Number(new RegExp(`(?:^|;)${side}:(?:max\\()?(\\d+)px`).exec(body)?.[1] ?? at[side]);
      }
      return { x: at.right + at.width / 2, y: at.bottom + at.width / 2, r: at.width / 2 };
    };
    for (const big of [false, true]) {
      const pursuit = place("dive", big);
      const gaps = ["throw", "jump", "special", "item", "tower", "coverbtn", "toss", "sprint"].map((name) => {
        const b = place(name, big);
        expect([name, b.r >= 22]).toEqual([name, true]);
        return [name, Math.round(Math.hypot(b.x - pursuit.x, b.y - pursuit.y) - b.r - pursuit.r)] as const;
      });
      expect([big, gaps.filter(([, gap]) => gap < 2)]).toEqual([big, []]);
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
