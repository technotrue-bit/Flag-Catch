/**
 * Things a broken save, a bad link or an unfriendly phone can hand the game, and what the game does with them: never
 * crash, never hang, never let one player do more than their own buttons allow.
 */
import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { decodeCheckpoint, encodeCheckpoint, type CheckpointMeta } from "./codec";
import { InputQueue } from "./net/inputs";
import { checkSetup, hostMatch, newSetup } from "./net/match";
import { eventOk } from "./net/room";
import { fresh, merge, parse } from "./progress";
import { MODES, NO_INPUT, type Match, createMatch, step, wrapAngle } from "./sim";
import { presetFor } from "./terrain";

const meta = (): CheckpointMeta =>
  ({
    at: Date.now(),
    setup: { animal: "lion", per: 4, mode: "capture", world: "home", medic: false, difficulty: "medium", hordeWaves: 5, hordeTeamSize: 8, hordeMaxEnemies: 40 },
    stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
    said: { thirty: false, ten: false, almost: false },
  }) as CheckpointMeta;

const capture = (seed = 4): Match =>
  createMatch({ seed, humanAnimal: "lion", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "capture", map: presetFor("capture", 4), world: "home" });

/** Saves `m`, reads it back and puts it into a fresh match: true when it went in. */
const reopen = (m: Match): { ok: boolean; next: Match } => {
  const ck = decodeCheckpoint(encodeCheckpoint(m, meta()));
  const next = capture(ck?.seed ?? 4);
  return { ok: !!ck && ck.apply(next), next };
};

describe("broken saves", () => {
  it("a save naming 'constructor' can't reach past its own tables", () => {
    const keys = Object.keys;
    try {
      const other = parse({ mx: { constructor: { keys: 5 } }, dev: { constructor: { points: 9 } }, best: { constructor: 7 }, stars: { constructor: 1 } }, "d");
      expect(Object.keys(other.mx)).toEqual([]);
      expect(Object.keys(other.best)).toEqual([]);
      const into = fresh();
      merge(into, other);
      // Even a table handed straight to merge, not read through parse.
      const raw = fresh();
      raw.mx = { constructor: { keys: 5 } } as Progress["mx"];
      raw.best = { constructor: 7 };
      merge(into, raw);
      expect(Object.keys).toBe(keys);
      expect(typeof Object.keys).toBe("function");
      expect(Object.prototype.hasOwnProperty.call(into.best, "constructor")).toBe(false);
      expect(Number.isNaN(into.points)).toBe(false);
    } finally {
      Object.keys = keys;
    }
  });

  it("names every object answers to are no animal", () => {
    for (const name of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"]) expect(ANIMALS[name]).toBeUndefined();
    expect(ANIMALS.lion.id).toBe("lion");
  });

  it("an angle of any size folds into a turn at once", () => {
    for (const a of [1e9, -1e9, 1e17, -3e38, 2 ** 60]) {
      const t = performance.now();
      const w = wrapAngle(a);
      expect(performance.now() - t).toBeLessThan(50);
      expect(Math.abs(w)).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
    expect(wrapAngle(NaN)).toBe(0);
    expect(wrapAngle(Infinity)).toBe(0);
    // Everyday angles come out exactly as they always have.
    for (const a of [0, 1, -1, 3.5, -3.5, 7, -7, 12.3, -40]) {
      let b = a;
      while (b > Math.PI) b -= Math.PI * 2;
      while (b < -Math.PI) b += Math.PI * 2;
      expect(wrapAngle(a)).toBe(b);
    }
  });

  it("a kept match with a huge heading opens and plays on without hanging", () => {
    const m = capture();
    for (let i = 0; i < 120; i++) step(m, NO_INPUT);
    m.players[2].heading = 3e38;
    const { ok, next } = reopen(m);
    expect(ok).toBe(true);
    const t = performance.now();
    for (let i = 0; i < 60; i++) step(next, NO_INPUT);
    expect(performance.now() - t).toBeLessThan(5000);
    expect(Math.abs(next.players[2].heading)).toBeLessThanOrEqual(Math.PI + 1e-9);
  });

  it("a kept match whose flags and carriers don't add up is let go, not opened", () => {
    const m = capture();
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(reopen(m).ok).toBe(true);

    const carryingNothing = capture();
    carryingNothing.players[3].carrying = 9;
    expect(reopen(carryingNothing).ok).toBe(false);

    const carriedByNobody = capture();
    carriedByNobody.flags[0].state = "carried";
    carriedByNobody.flags[0].carrier = 30;
    expect(reopen(carriedByNobody).ok).toBe(false);

    const ghostShot = capture();
    for (let i = 0; i < 60; i++) step(ghostShot, NO_INPUT);
    ghostShot.fires.push({ ...(ghostShot.fires[0] ?? { id: 1, team: 0, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, life: 1 }), owner: 500 } as Match["fires"][number]);
    expect(reopen(ghostShot).ok).toBe(false);
  });
});

describe("unfriendly phones", () => {
  it("a press count sent too big to go up by one never becomes a press every step", () => {
    const q = new InputQueue();
    const big = 2 ** 53 + 2;
    q.push([[1, 0, 0, 0, big, big, big, big, big, big, big, big]]);
    let presses = 0;
    for (let i = 0; i < 120; i++) {
      const input = q.next();
      if (input.throwPressed || input.special || input.useItem || input.bomb) presses++;
    }
    expect(presses).toBeLessThanOrEqual(4);
  });

  it("inputs that aren't numbers, or are out of range, are dropped or held to what a stick can do", () => {
    const q = new InputQueue();
    q.push([[1, NaN, 0, 0, 0, 0, 0], [2, 50, 50, 1 << 20, -4, 0, 0], "x", null, [3, 0, 0]]);
    const a = q.next();
    expect(Math.hypot(a.dirX, a.dirZ)).toBeLessThanOrEqual(1 + 1e-9);
    expect(a.throwPressed).toBe(false);
  });

  it("events from the host that name no one in the match, or carry no numbers, are not played", () => {
    expect(eventOk({ kind: "jump", player: 3, x: 1, y: 2, z: 3 }, 16)).toBe(true);
    // A flag sent home by its timer is returned by nobody; nothing else is done by nobody.
    expect(eventOk({ kind: "return", player: -1, x: 1, y: 2, z: 3, team: 1 }, 16)).toBe(true);
    expect(eventOk({ kind: "jump", player: -1 }, 16)).toBe(false);
    expect(eventOk({ kind: "assist", player: 2, victim: -1, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "hit", player: 2, by: -1, hp: 3, x: 0, y: 0, z: 0 }, 16)).toBe(true);
    expect(eventOk({ kind: "jump", player: 16, x: 1, y: 2, z: 3 }, 16)).toBe(false);
    expect(eventOk({ kind: "jump", player: 1.5, x: 1, y: 2, z: 3 }, 16)).toBe(false);
    expect(eventOk({ kind: "jump", player: "0", x: 1, y: 2, z: 3 }, 16)).toBe(false);
    expect(eventOk({ kind: "hit", player: 2, by: 99, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "hit", player: 2, by: 1, hp: Infinity, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "jump", player: 2, x: null, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "bank", player: 2, team: 7, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "bank", player: 2, team: -1, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "dominance", team: -1, active: false, timer: 0 }, 16)).toBe(true);
    expect(eventOk({ kind: "swap", player: 2, from: "lion", to: "toString" }, 16)).toBe(false);
    expect(eventOk({ kind: "swap", player: 2, from: "constructor", to: "shark" }, 16)).toBe(false);
    expect(eventOk({ kind: "swap", player: 2, from: "lion", to: "shark" }, 16)).toBe(true);
    expect(eventOk({ kind: "use", player: 2, item: "toString", x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "use", player: 2, item: null, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "crater", id: 1, item: null, x: 0, y: 0, z: 0 }, 16)).toBe(true);
    expect(eventOk({ kind: "stunt", player: 2, move: "spin", dir: 1, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "flagCap", flag: 0, team: 0, name: 5, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "capture", team: 0, x: 0, y: 0, z: 0 }, 16)).toBe(false);
    expect(eventOk({ kind: "toString", player: 1 }, 16)).toBe(false);
    expect(eventOk([], 16)).toBe(false);
    expect(eventOk(null, 16)).toBe(false);
    expect(eventOk({ player: 1 }, 16)).toBe(false);
  });

  it("every event real matches make, in every mode, passes the check", () => {
    const kinds = new Set<string>();
    const refused: string[] = [];
    for (const mode of MODES) {
      const seats = [
        { team: 0 as const, slot: 0, animal: "lion", medic: false },
        { team: 1 as const, slot: 0, animal: "shark", medic: false },
      ];
      const m = hostMatch(newSetup(9, mode, mode === "conquest" ? "timberlands" : "home", "hard", seats, 8));
      // Half a minute of each mode (a quarter of one in Conquest) turns up over 50 kinds.
      for (let i = 0; i < 60 * (mode === "conquest" ? 15 : 30) && !m.over; i++) {
        step(m, NO_INPUT);
        if (!m.events.length) continue;
        // As the guest gets them: through JSON.
        for (const e of JSON.parse(JSON.stringify(m.events)) as Array<{ kind: string }>) {
          if (!eventOk(e, m.players.length) && refused.length < 5) refused.push(`${mode}: ${JSON.stringify(e)}`);
          kinds.add(e.kind);
        }
      }
    }
    expect(refused).toEqual([]);
    expect(kinds.size).toBeGreaterThan(30);
  }, 60000);

  it("a host's Horde setup must be one both phones can build", () => {
    const seats = [{ team: 0 as const, slot: 0, animal: "lion", medic: false }];
    const setup = newSetup(3, "horde", "home", "medium", seats, 8);
    hostMatch(setup);
    const wire = () => JSON.parse(JSON.stringify(setup));
    expect(checkSetup(wire())).not.toBeNull();
    expect(checkSetup({ ...wire(), horde: { maxWaves: 1e9, teamSize: 8, enemyCap: 40 } })).toBeNull();
    expect(checkSetup({ ...wire(), horde: { maxWaves: 5, teamSize: 20, enemyCap: 40 } })).toBeNull();
    expect(checkSetup({ ...wire(), horde: "lots" })).toBeNull();
    expect(checkSetup({ ...wire(), flagsPerTeam: 1.5 })).toBeNull();
  });

  it("a pick of a name every object answers to is no pick", () => {
    const setup = newSetup(5, "capture", "home", "medium", [{ team: 0, slot: 0, animal: "lion", medic: false }], 8);
    hostMatch(setup);
    const wire = JSON.parse(JSON.stringify(setup));
    wire.seats.push({ team: 1, slot: 0, animal: "toString", medic: false });
    expect(checkSetup(wire)).toBeNull();
  });
});

type Progress = ReturnType<typeof fresh>;
