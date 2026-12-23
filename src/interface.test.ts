/**
 * Interface: the goal marker (wayfind.ts) and the rider pick's details (rider.ts).
 */
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS } from "./animals";
import { bestOn, pointsToGo, riderFacts } from "./rider";
import { WORLDS } from "./worlds";
import { TEAMS } from "./palette";
import type { Match } from "./sim";
import { NEAR, NEUTRAL, distanceText, pickGoal, placeMarker, wrap } from "./wayfind";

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
  });
});

describe("the marker", () => {
  const view = { left: 0, top: 0, width: 800, height: 400 };
  const pad = { top: 80, right: 20, bottom: 30, left: 20 };
  const me = { x: 400, y: 260 };

  it("sits over the goal while it's on screen and clear of the margins", () => {
    const s = placeMarker(0.5, 0.2, false, 0.3, me, view, pad, 100);
    expect(s.over).toBe(true);
    expect(s.x).toBeCloseTo(600);
    expect(s.y).toBeCloseTo(160);
    expect(s.angle).toBeCloseTo(Math.PI);
  });

  it("circles your animal, on the goal's side, when it's off screen or behind", () => {
    const right = placeMarker(1.4, 0, false, Math.PI / 2, me, view, pad, 100);
    expect(right.over).toBe(false);
    expect(right.x).toBeCloseTo(500);
    expect(right.y).toBeCloseTo(260);
    const back = placeMarker(0, 0, true, Math.PI, me, view, pad, 100);
    expect(back.x).toBeCloseTo(400);
    expect(back.y).toBeCloseTo(360);
    // Under the top bar counts as off screen too.
    expect(placeMarker(0, 0.9, false, 0, me, view, pad, 100).over).toBe(false);
  });

  it("stays inside the margins", () => {
    const s = placeMarker(0, 0, true, Math.PI, { x: 400, y: 380 }, view, pad, 100);
    expect(s.y).toBe(400 - 30);
    const l = placeMarker(-3, 0, false, -Math.PI / 2, { x: 50, y: 200 }, view, pad, 100);
    expect(l.x).toBe(20);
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
