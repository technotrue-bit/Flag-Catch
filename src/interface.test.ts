/**
 * Interface: the goal marker (wayfind.ts) and the rider pick's details (rider.ts).
 */
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS } from "./animals";
import { isPhone, middle, overlaps, viewBoxes } from "./clearview";
import { dsLayout } from "./ds";
import { bestOn, pointsToGo, riderFacts } from "./rider";
import { WORLDS } from "./worlds";
import { TEAMS } from "./palette";
import type { Match } from "./sim";
import { STEALTH } from "./stealth";
import { allThumbs, thumbBoxes } from "./thumbs";
import { type Goal, NEAR, NEAR_AIR, NEUTRAL, distanceText, glides, markerBand, pickGoal, standClear, stepsAside, wrap } from "./wayfind";

type FakeFlag = { id: number; owner: 0 | 1; team: 0 | 1; state: "home" | "carried" | "dropped"; x: number; z: number; carrier: number };
const flag = (f: Partial<FakeFlag> & Pick<FakeFlag, "owner" | "x" | "z">): FakeFlag => ({ id: 0, team: f.owner, state: "home", carrier: -1, ...f });
const player = (id: number, team: 0 | 1, x: number, z: number, extra: Record<string, unknown> = {}) => ({ id, team, x, z, carrying: -1, out: 0, ...extra });

function match(over: Record<string, unknown>): Match {
  return {
    mode: "capture",
    flags: [],
    players: [],
    controlFlags: [],
    bases: [
      { id: 0, team: 0, x: 0, z: -100 },
      { id: 1, team: 1, x: 0, z: 100 },
    ],
    ...over,
  } as unknown as Match;
}

describe("the goal", () => {
  it("is the rival flag to start with", () => {
    const me = player(0, 0, 0, -90);
    const m = match({ players: [me], flags: [flag({ owner: 0, x: 0, z: -100 }), flag({ id: 1, owner: 1, x: 0, z: 100 })] });
    const g = pickGoal(m, me)!;
    expect(g.kind).toBe("steal");
    expect(g.label).toBe("FLAG");
    expect(g.color).toBe(TEAMS[1].color);
    expect(g.dist).toBeCloseTo(190);
  });

  it("is home, the nearest of your bases, while you carry a flag", () => {
    const me = player(0, 0, 40, 10, { carrying: 1 });
    const m = match({
      players: [me],
      bases: [
        { id: 0, team: 0, x: 0, z: -100 },
        { id: 1, team: 1, x: 0, z: 100 },
        { id: 2, team: 0, x: 50, z: 0 },
      ],
    });
    const g = pickGoal(m, me)!;
    expect(g.kind).toBe("home");
    expect([g.x, g.z]).toEqual([50, 0]);
    expect(g.color).toBe(TEAMS[0].color);
  });

  it("goes after your flag when it's dropped or being run off with, whichever is nearer than theirs", () => {
    const me = player(0, 0, 0, 0);
    const rival = player(1, 1, 0, -20, { carrying: 0 });
    const taken = match({ players: [me, rival], flags: [flag({ owner: 0, state: "carried", carrier: 1, x: 0, z: -20 }), flag({ id: 1, owner: 1, x: 0, z: 100 })] });
    expect(pickGoal(taken, me)).toMatchObject({ kind: "chase", label: "STOP", ref: 1 });
    const dropped = match({ players: [me], flags: [flag({ owner: 0, state: "dropped", x: 10, z: 0 }), flag({ id: 1, owner: 1, x: 0, z: 100 })] });
    expect(pickGoal(dropped, me)).toMatchObject({ kind: "save", label: "SAVE" });
    // Their flag is closer: take it.
    const near = match({ players: [me], flags: [flag({ owner: 0, state: "dropped", x: 0, z: -90 }), flag({ id: 1, owner: 1, x: 0, z: 30 })] });
    expect(pickGoal(near, me)?.kind).toBe("steal");
  });

  it("never points at a flag a teammate is carrying", () => {
    const me = player(0, 0, 0, 0);
    const mate = player(1, 0, 0, 50, { carrying: 1 });
    const m = match({ players: [me, mate], flags: [flag({ owner: 0, x: 0, z: -100 }), flag({ id: 1, owner: 1, state: "carried", carrier: 1, x: 0, z: 50 })] });
    expect(pickGoal(m, me)).toBeNull();
  });

  it("in Hoard, takes a flag of your color back from their base, in your color", () => {
    const me = player(0, 0, 0, 0);
    const m = match({ mode: "hoard", players: [me], flags: [flag({ owner: 0, team: 1, x: 0, z: 100 })] });
    expect(pickGoal(m, me)).toMatchObject({ kind: "steal", color: TEAMS[0].color });
  });

  it("in Conquest, is the nearest point you don't hold, or one under attack", () => {
    const me = player(0, 0, 0, 0);
    const cf = (x: number, owner: -1 | 0 | 1, contested = false) => ({ x, z: 0, owner, contested });
    const m = match({ mode: "conquest", players: [me], controlFlags: [cf(5, 0), cf(30, -1), cf(-20, 1), cf(80, -1), cf(90, -1)] });
    expect(pickGoal(m, me)).toMatchObject({ kind: "point", label: "3", color: TEAMS[1].color, ref: 2 });
    const held = match({ mode: "conquest", players: [me], controlFlags: [cf(5, 0, true), cf(30, -1)] });
    expect(pickGoal(held, me)).toMatchObject({ label: "1", color: NEUTRAL });
    const all = match({ mode: "conquest", players: [me], controlFlags: [cf(5, 0), cf(30, 0)] });
    expect(pickGoal(all, me)).toBeNull();
  });

  it("in Deathmatch, is the nearest rival still in", () => {
    const me = player(0, 0, 0, 0);
    const m = match({ mode: "deathmatch", players: [me, player(1, 1, 5, 0, { out: 3 }), player(2, 1, 0, 40), player(3, 0, 1, 1), player(4, 1, 0, -30)] });
    expect(pickGoal(m, me)).toMatchObject({ kind: "rival", ref: 4 });
    // But never one who's cloaked, nor whoever's in their talons.
    Object.assign(m.players[4], { quietT: STEALTH.cloakAfter });
    expect(pickGoal(m, me)).toMatchObject({ kind: "rival", ref: 2 });
    Object.assign(m.players[2], { liftBy: 4 });
    expect(pickGoal(m, me)).toBeNull();
  });
});

describe("the marker", () => {
  const view = { left: 0, top: 0, width: 800, height: 400 };
  const chip = { top: 60, half: 40, tall: 10 };

  it("stands straight above the goal while it's on screen, and points down at it", () => {
    const s = markerBand(0.5, -0.2, false, 0.3, view, chip);
    expect(s.x).toBeCloseTo(600);
    expect(Math.abs(s.angle)).toBeCloseTo(Math.PI);
  });

  it("slides toward the goal's side when it's off screen or behind, and points that way", () => {
    const right = markerBand(1.4, 0, false, Math.PI / 2, view, chip);
    expect(right.x).toBeGreaterThan(650);
    expect(right.angle).toBeCloseTo(Math.PI / 2);
    const back = markerBand(0, 0, true, Math.PI, view, chip);
    expect(back.x).toBeCloseTo(400);
    expect(Math.abs(back.angle)).toBeCloseTo(Math.PI);
    expect(markerBand(-3, 0, false, -Math.PI / 2, view, chip).x).toBeLessThan(150);
  });

  it("never leaves its band along the top, nor the sides", () => {
    for (let x = -2; x <= 2; x += 0.25)
      for (let y = -2; y <= 2; y += 0.25)
        for (const behind of [false, true]) {
          const s = markerBand(x, y, behind, Math.atan2(x, y), view, chip);
          expect(s.y).toBe(70);
          expect(s.x - chip.half >= 0 && s.x + chip.half <= 800).toBe(true);
        }
  });

  it("steps off the scoreboard, the map and the buttons, no further than it has to", () => {
    // A big phone sideways: the map and the board on the right, a button under them, pause and the hearts on the left.
    const pieces = [{ x: 768, y: 10, w: 154, h: 72 }, { x: 798, y: 90, w: 124, h: 60 }, { x: 740, y: 120, w: 62, h: 62 }, { x: 10, y: 10, w: 220, h: 40 }];
    const big = { left: 0, top: 0, width: 932, height: 430 };
    const at = (x: number, y: number) => standClear({ x, y, angle: 0, goal: null }, { half: 32, tall: 10 }, big, pieces, null, 0);
    for (const y of [40, 77, 100, 130]) for (let x = 40; x <= 892; x += 4) {
      const s = at(x, y);
      expect([x, y, !!s && !pieces.some((q) => overlaps({ x: s.x - 32, y: s.y - 10, w: 64, h: 20 }, q))]).toEqual([x, y, true]);
    }
    expect(at(850, 100)).toMatchObject({ x: 798 - 36, y: 100 });
    expect(at(500, 100)).toMatchObject({ x: 500, y: 100 });
  });

  // Every screen it's measured on, as the page lays it out.
  const SCREENS = [[568, 320], [667, 375], [814, 380], [932, 430], [320, 568], [1280, 720]] as const;
  const NO = { top: 0, right: 0, bottom: 0, left: 0 };
  const rooms = SCREENS.flatMap(([w, h]) =>
    [false, true].flatMap((leftHanded) =>
      [false, true].map((conquest) => {
        const split = h > w ? dsLayout(w, h, NO) : null;
        const thumbs = split || !isPhone(w, h) ? [] : Object.values(ANIMALS).flatMap((def) => Object.values(thumbBoxes(def, allThumbs(def, { conquest, flag: !conquest }), { w, h, inset: NO, leftHanded, big: true })));
        const b = viewBoxes({ w, h, inset: NO, split, conquest, hearts: 3, leftHanded, buttons: thumbs });
        // Pause and PING, side by side before the hearts.
        const corner = { x: b.view.x + (split ? 6 : 10), y: b.score.y, w: b.hearts.x - b.view.x - (split ? 0 : 18), h: split ? 25 : 38 };
        const pieces = [b.score, b.hearts, b.chip, split ? { ...corner, w: 66 } : corner, ...thumbs, middle(b.view), ...[b.zones, b.map, b.board].filter((q) => !!q)];
        return { name: `${w}x${h} ${leftHanded ? "left" : "right"} ${conquest ? "Conquest" : "Capture"}`, b, pieces, split, view: { left: b.view.x, top: b.view.y, width: b.view.w, height: b.view.h } };
      }),
    ),
  );
  /** Half the chip's width, from its shortest to its longest: "W 9 m" and "W 180 m" in Conquest, "FLAG 9 m", "FLAG 250 m" and "RIVAL 250 m" elsewhere. */
  const halves = (room: (typeof rooms)[number]) => (room.name.endsWith("Conquest") ? [34, 40] : [44, 50, 53]);
  const turnsIn = function* (half: number, room: (typeof rooms)[number], message: boolean) {
    const under = room.split ? (room.b.zones ?? room.b.score) : null;
    const tall = room.split ? 8 : 10;
    const row = under ? under.y + under.h + 5 : room.b.line.y + room.b.line.h / 2 - tall;
    for (let deg = 0; deg < 360; deg += 3) {
      const turn = wrap((deg * Math.PI) / 180);
      // The camera sees about 45 degrees each way.
      const ndcX = Math.tan(Math.max(-1.5, Math.min(1.5, turn)));
      const want = markerBand(ndcX, 0.1, Math.abs(turn) > Math.PI / 2, turn, room.view, { top: row, half, tall });
      yield { deg, want, tall, spot: standClear(want, { half, tall }, room.view, room.pieces, message && !room.split ? room.b.line : null, 0) };
    }
  };

  it("shows whichever way its goal lies, with a message up and without, and stands on nothing", () => {
    for (const room of rooms)
      for (const message of [false, true])
        for (const half of halves(room)) {
          const off = message ? [...room.pieces, room.b.line] : room.pieces;
          for (const { deg, spot, tall } of turnsIn(half, room, message)) {
            expect([room.name, message, half, deg, spot !== null]).toEqual([room.name, message, half, deg, true]);
            const chip = { x: spot!.x - half, y: spot!.y - tall, w: half * 2, h: tall * 2 };
            expect([room.name, message, half, deg, off.findIndex((q) => overlaps(chip, q))]).toEqual([room.name, message, half, deg, -1]);
            expect([room.name, message, half, deg, chip.x >= room.view.left && chip.x + chip.w <= room.view.left + room.view.width]).toEqual([room.name, message, half, deg, true]);
          }
        }
  });

  it("stands on the side of a message its goal lies on", () => {
    for (const room of rooms.filter((r) => !r.split))
      for (const half of halves(room))
        for (const { deg, want, spot } of turnsIn(half, room, true)) {
          const mid = room.b.line.x + room.b.line.w / 2;
          expect([room.name, half, deg, Math.sign(spot!.x - mid)]).toEqual([room.name, half, deg, want.x < mid ? -1 : 1]);
        }
  });

  it("doesn't hop to and fro over a message while you run straight at its goal", () => {
    const room = rooms.find((r) => r.name === "932x430 right Conquest")!;
    const swing = (ndcX: number, side: number) => standClear(markerBand(ndcX, 0, false, ndcX, room.view, { top: 78, half: 37, tall: 10 }), { half: 37, tall: 10 }, room.view, room.pieces, room.b.line, side)!.side;
    expect([swing(0.02, 0), swing(-0.02, 0)]).toEqual([1, -1]);
    // It stays where it is while the goal sways about the middle, and changes sides once that's well over.
    expect([swing(-0.08, 1), swing(0.08, -1)]).toEqual([1, -1]);
    expect([swing(-0.3, 1), swing(0.3, -1)]).toEqual([-1, 1]);
  });

  it("points at its goal from where it stands", () => {
    const line = { x: 300, y: 50, w: 200, h: 24 };
    const s = standClear(markerBand(0, -0.5, false, 0, view, { top: 52, half: 40, tall: 10 }), { half: 40, tall: 10 }, view, [], line, 1)!;
    expect(s.x).toBe(500 + 44);
    // The goal is down and to its left, 144 across and 238 down.
    expect(s.angle).toBeCloseTo(Math.atan2(-144, -238));
    // Off screen, it points the way the goal lies wherever it stands.
    expect(standClear(markerBand(3, 0, false, 1.2, view, { top: 52, half: 40, tall: 10 }), { half: 40, tall: 10 }, view, [{ x: 600, y: 40, w: 200, h: 60 }], null, 0)!.angle).toBeCloseTo(1.2);
  });

  it("glides along its row, and jumps where gliding would take it across something", () => {
    const chip = { half: 37, tall: 10 };
    const line = { x: 321, y: 78, w: 290, h: 24 };
    const board = { x: 798, y: 90, w: 124, h: 78 };
    expect(glides({ x: 650, y: 90 }, { x: 720, y: 90 }, chip, [board], line)).toBe(true);
    expect(glides({ x: 650, y: 90 }, { x: 250, y: 90 }, chip, [board], line)).toBe(false);
    // With the message gone, nothing is in the way; nor is there anything over the board's own side.
    expect(glides({ x: 650, y: 90 }, { x: 250, y: 90 }, chip, [board], null)).toBe(true);
    expect(glides({ x: 720, y: 90 }, { x: 860, y: 190 }, chip, [board], null)).toBe(false);
  });

  it("isn't drawn for a rival flyer you're firing at who's close by in the picture, nor ever over them", () => {
    const them: Goal = { kind: "rival", x: 0, z: 0, dist: 15, label: "RIVAL", color: "#f00", ref: 7, flag: -1 };
    const spot = { x: 300, y: 60, w: 80, h: 20 };
    const low = { id: 7, dist: 15, box: { x: 300, y: 150, w: 60, h: 50 } };
    expect(stepsAside(them, spot, null)).toBe(false);
    expect(stepsAside(them, spot, low)).toBe(true);
    // The one running off with your flag is a rival too.
    expect(stepsAside({ ...them, kind: "chase" }, spot, low)).toBe(true);
    // Far off they're small, so it still points them out.
    expect(stepsAside({ ...them, dist: NEAR_AIR + 1 }, spot, { ...low, dist: NEAR_AIR + 1 })).toBe(false);
    // Anything else it points at has to keep off them.
    const flag: Goal = { ...them, kind: "steal", dist: 40, ref: -1, flag: 0 };
    expect(stepsAside(flag, spot, low)).toBe(false);
    expect(stepsAside(flag, spot, { ...low, box: { ...low.box, y: 70 } })).toBe(true);
    // And close by, what it points at is plain to see, as ever.
    expect(stepsAside({ ...flag, dist: NEAR - 1 }, spot, null)).toBe(true);
  });

  it("reads distance to the meter close up and to five meters further out", () => {
    expect(distanceText(7.4)).toBe("7 m");
    expect(distanceText(19.4)).toBe("19 m");
    expect(distanceText(83)).toBe("85 m");
    expect(distanceText(182)).toBe("180 m");
    expect(NEAR).toBeGreaterThan(3);
  });

  it("wraps angles into a half turn either way", () => {
    expect(wrap(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(wrap(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2);
    expect(wrap(0.2)).toBeCloseTo(0.2);
  });
});

describe("the rider pick's details", () => {
  it("say something for every rider: class, role, attack and special", () => {
    for (const id of ANIMAL_IDS) {
      const f = riderFacts(ANIMALS[id]);
      // One line each on a phone held sideways.
      expect([id, f.attack.length <= 38, f.special.length <= 38]).toEqual([id, true, true]);
      expect(["Land", "Water", "Air"]).toContain(f.cls);
      for (const v of [f.role, f.roleLine, f.attack, f.special]) expect(v.length).toBeGreaterThan(3);
    }
  });

  it("name each kit right", () => {
    expect(riderFacts(ANIMALS.lion).attack).toContain("shotgun");
    expect(riderFacts(ANIMALS.lion).special).toMatch(/^ROAR/);
    expect(riderFacts(ANIMALS.mammoth).special).toMatch(/^GRENADE/);
    expect(riderFacts(ANIMALS.axolotl).role).toBe("Medic");
    expect(riderFacts(ANIMALS.axolotl).special).toMatch(/^HEAL FLAG/);
  });

  it("mark the riders a map lists as its best, by name", () => {
    for (const w of WORLDS) {
      const best = ANIMAL_IDS.filter((id) => bestOn(w, ANIMALS[id]));
      expect(best.length).toBe(w.bestAnimals.length);
    }
  });

  it("count the points still to go, never below zero", () => {
    expect(pointsToGo(1350, 200)).toBe(1150);
    expect(pointsToGo(100, 250)).toBe(0);
    expect(pointsToGo(100, 99.5)).toBe(1);
  });
});
