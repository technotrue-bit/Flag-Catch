/** The tide (tide.ts): the sea's level from the match's clock, and the rules that follow it. */
import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint } from "./codec";
import { TIP_LETTERS } from "./clearview";
import { getTerrainField } from "./field";
import { guestMatch, hostMatch, newSetup } from "./net/match";
import { applySnap } from "./net/snap";
import { type Match, NO_INPUT, type Player, canDeployTower, canPlant, createMatch, step } from "./sim";
import { TIDE, TIDE_CYCLE, nextTurn, tideLevel, tideLine, tideShare, turnCalled, untilLevel } from "./tide";

const RANGE = { low: -1, high: 1 };

describe("the tide's clock", () => {
  it("stands two minutes at low tide, takes 20 seconds to come in, stands two minutes high, and goes out again", () => {
    expect(TIDE).toEqual({ hold: 120, move: 20, warn: 15 });
    expect(TIDE_CYCLE).toBe(280);
    for (const t of [0, 60, 119.9, 280, 330]) expect(tideShare(t), `${t} s`).toBe(0);
    for (const t of [140, 200, 259.9, 420]) expect(tideShare(t), `${t} s`).toBe(1);
    expect(tideShare(130)).toBeCloseTo(0.5, 6);
    expect(tideShare(270)).toBeCloseTo(0.5, 6);
    expect(tideLevel(RANGE, 0)).toBe(-1);
    expect(tideLevel(RANGE, 130)).toBeCloseTo(0, 6);
    expect(tideLevel(RANGE, 200)).toBe(1);
  });

  it("moves smoothly: never more than 3 mm a step", () => {
    let was = tideLevel(RANGE, 0);
    for (let i = 1; i < TIDE_CYCLE * 60 * 2; i++) {
      const now = tideLevel(RANGE, i / 60);
      expect(Math.abs(now - was)).toBeLessThan(0.003);
      was = now;
    }
  });

  it("knows the next turn, and when the ebb takes the sea below a level", () => {
    expect(nextTurn(0)).toEqual({ to: "high", in: 120 });
    expect(nextTurn(200)).toEqual({ to: "low", in: 60 });
    expect(nextTurn(125)).toEqual({ to: "high", in: 0 });
    expect(nextTurn(265)).toEqual({ to: "low", in: 0 });
    expect(nextTurn(281).in).toBeCloseTo(119, 6);
    // Half way down, half way through the ebb.
    expect(untilLevel(RANGE, 0, 200)).toBeCloseTo(70, 3);
    expect(untilLevel(RANGE, 0, 265)).toBeCloseTo(5, 3);
    // Below it already, at low tide and on the way in and out.
    expect(untilLevel(RANGE, 0, 10)).toBe(0);
    expect(untilLevel(RANGE, 0, 125)).toBe(0);
    expect(untilLevel(RANGE, 0, 275)).toBe(0);
    // Over it on the way in, it has the whole of high tide to come.
    expect(untilLevel(RANGE, 0, 135)).toBeCloseTo(135, 3);
    for (const t of [140, 200, 262, 266]) expect(tideLevel(RANGE, t + untilLevel(RANGE, -0.3, t))).toBeCloseTo(-0.3, 4);
  });

  it("reads a broken clock as low tide", () => {
    for (const t of [NaN, -1, -Infinity, Infinity]) {
      expect(tideShare(t), String(t)).toBe(0);
      expect(tideLevel(RANGE, t), String(t)).toBe(-1);
      expect(Number.isFinite(nextTurn(t).in), String(t)).toBe(true);
    }
  });

  it("calls each turn once, 15 seconds ahead, and not one a phone slept through", () => {
    const calls: Array<[number, string]> = [];
    for (let i = 1; i <= TIDE_CYCLE * 60 * 2; i++) {
      const to = turnCalled((i - 1) / 60, i / 60);
      if (to) calls.push([Math.round(i / 60), to]);
    }
    expect(calls).toEqual([
      [105, "high"],
      [245, "low"],
      [385, "high"],
      [525, "low"],
    ]);
    // A new match, a match opened again, a phone catching up after a while away.
    expect(turnCalled(0, 0)).toBeNull();
    expect(turnCalled(90, 107)).toBeNull();
    expect(turnCalled(300, 0)).toBeNull();
    expect(turnCalled(104.9, 105.4)).toBe("high");
  });

  it("says it in one short line, short enough for the smallest phone", () => {
    for (const to of ["high", "low"] as const) for (const up of [true, false]) expect(tideLine(to, up).length).toBeLessThanOrEqual(TIP_LETTERS);
    expect(tideLine("low", true)).not.toBe(tideLine("low", false));
  });
});

/** Harbor City with a few animals on it. The rival never moves. */
function harbor(animal = "lion", world = "harbor"): Match {
  const m = createMatch({ seed: 5, humanAnimal: animal, humanMedic: animal === "axolotl", perTeam: 1, duration: 900, flagsPerTeam: 0, mode: "conquest", world });
  for (const p of m.players) if (p.id !== 0) p.stun = 1e9;
  return m;
}
/** The middle of the sandbar where the quay road meets the west channel. */
const BAR_AT: [number, number] = [-160, -60];
const put = (m: Match, x: number, z: number): Player => {
  const p = m.players[0];
  p.x = x;
  p.z = z;
  p.y = m.field.surfaceAt(x, z);
  p.vy = 0;
  p.speed = 0;
  p.onSurface = true;
  p.medium = m.field.isWater(x, z) ? "water" : "land";
  return p;
};
const LOW = 10;
const COMING_IN = 130;
const HIGH = 200;
const GOING_OUT = 270;

describe("a match's own sea", () => {
  it("leaves maps without a tide on the shared ground, the sea where it always was", () => {
    const m = harbor("lion", "timberlands");
    expect(m.field).toBe(getTerrainField(m.world, m.map));
    expect(m.field.tide).toBeNull();
    for (const t of [LOW, HIGH]) {
      m.time = t;
      expect(m.field.level).toBe(0);
    }
  });

  it("belongs to the match: two at different times have different seas, over the same shared ground", () => {
    const a = harbor();
    const b = harbor();
    b.time = HIGH;
    expect(a.field.level).toBe(-1);
    expect(b.field.level).toBe(1);
    expect(a.field.isWater(...BAR_AT)).toBe(false);
    expect(b.field.isWater(...BAR_AT)).toBe(true);
    const shared = getTerrainField(a.world, a.map);
    expect(shared.level).toBe(0);
    expect(shared.isWater(...BAR_AT)).toBe(true);
    expect(a.field.heightAt(...BAR_AT)).toBe(shared.heightAt(...BAR_AT));
  });

  it("gives one answer to every way of asking, at any time", () => {
    const m = harbor();
    const f = m.field;
    for (const t of [LOW, COMING_IN, HIGH, GOING_OUT]) {
      m.time = t;
      const level = f.level;
      for (let x = -300; x <= 300; x += 17)
        for (let z = -300; z <= 300; z += 13) {
          const h = f.heightAt(x, z);
          expect(f.isWater(x, z)).toBe(h <= level);
          expect(f.surfaceAt(x, z)).toBe(Math.max(h, level));
          const near = f.waterNear(x, z, 60);
          // Any water it points to is water now, whichever way the tide is running.
          if (near) {
            expect(f.isWater(near[0], near[1]), `${t} s: ${near}`).toBe(true);
            expect(f.wet(near[0], near[1])).toBe(true);
          }
        }
      // The coarse map of water agrees with the ground at the middle of each of its cells.
      for (let x = -298.5; x < 300; x += 21) for (let z = -298.5; z < 300; z += 21) expect(f.wet(x, z), `${t} s at ${x}, ${z}`).toBe(f.heightAt(x, z) <= level);
    }
  });

  it("floats a rider left on a sandbar up and down again, unhurt", () => {
    const m = harbor("wolf");
    m.time = 118;
    const p = put(m, ...BAR_AT);
    expect(p.medium).toBe("land");
    const hearts = p.hp;
    const ride = (until: number) => {
      while (m.time < until) {
        step(m, NO_INPUT);
        expect(p.y).toBeCloseTo(Math.max(m.field.heightAt(p.x, p.z), m.field.level), 1);
      }
    };
    ride(142);
    expect(p.medium).toBe("water");
    expect(p.y).toBeCloseTo(1, 2);
    m.time = 258;
    ride(282);
    expect(p.medium).toBe("land");
    expect(p.y).toBeCloseTo(m.field.heightAt(p.x, p.z), 2);
    expect(p.hp).toBe(hearts);
    expect(p.out).toBe(0);
  });

  it("slows wheels right down over a flooded bar, and lets them fly over a dry one", () => {
    const run = (time: number): number => {
      const m = harbor("wolf");
      m.time = time;
      const p = put(m, BAR_AT[0], BAR_AT[1] + 14);
      p.heading = Math.PI;
      const z0 = p.z;
      for (let i = 0; i < 90; i++) step(m, { ...NO_INPUT, dirZ: -1 });
      return z0 - p.z;
    };
    const dry = run(LOW);
    const wet = run(HIGH);
    expect(dry).toBeGreaterThan(15);
    expect(wet).toBeLessThan(dry * 0.45);
    expect(wet).toBeGreaterThan(3);
  });

  it("lets nobody plant a respawn flag or a tower where the sea will come", () => {
    const m = harbor("axolotl");
    const p = put(m, ...BAR_AT);
    p.medicCd = p.towerCd = 0;
    expect(m.field.isWater(p.x, p.z)).toBe(false);
    expect(canPlant(m, p)).toBe(false);
    expect(canDeployTower(m, p)).toBe(false);
    put(m, -209, 0);
    expect(canPlant(m, p)).toBe(true);
    expect(canDeployTower(m, p)).toBe(true);
  });

  it("is the same sea for the host, a guest and a match opened again", () => {
    const seats = [
      { team: 0 as const, slot: 0, animal: "lion", medic: false },
      { team: 1 as const, slot: 0, animal: "wolf", medic: false },
    ];
    const setup = newSetup(7, "conquest", "harbor", "medium", seats);
    const host = hostMatch(setup);
    const guest = guestMatch(setup, 128);
    for (const t of [LOW, 127.4, HIGH, 266.6]) {
      host.time = t;
      const snap = decodeBinarySnap(encodeBinarySnap(host, host.players[128], new PeerDeltaState(), 1, true), null)!;
      applySnap(guest, snap, snap, 1);
      expect(Math.abs(guest.field.level - host.field.level), `${t} s`).toBeLessThan(0.001);
    }
    const bytes = encodeCheckpoint(host, {
      at: 1,
      setup: { animal: "lion", per: 128, mode: "conquest", world: "harbor", medic: false, difficulty: "medium" },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    });
    const again = createMatch({ seed: 1, humanAnimal: "lion", perTeam: 128, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor", difficulty: "medium" });
    expect(decodeCheckpoint(bytes)!.apply(again)).toBe(true);
    expect(again.field.level).toBe(host.field.level);
  });

  it("takes in a match kept from before there was a tide: riders where the channel is now swim", () => {
    const m = harbor();
    m.time = 500;
    // Where the old map had solid ground 4 m up.
    const p = put(m, -190, -62);
    p.y = 4;
    p.onSurface = true;
    p.medium = "land";
    const meta = {
      at: 1,
      setup: { animal: "lion", per: 1, mode: "conquest" as const, world: "harbor", medic: false, difficulty: "medium" as const },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    };
    const back = harbor();
    expect(decodeCheckpoint(encodeCheckpoint(m, meta))!.apply(back)).toBe(true);
    for (let i = 0; i < 120; i++) step(back, NO_INPUT);
    const q = back.players[0];
    expect(q.medium).toBe("water");
    expect(q.y).toBeCloseTo(back.field.level, 2);
    expect(q.hp).toBe(q.maxHp);
    expect(back.buildings.map((b) => [b.x, b.z])).toEqual(m.buildings.map((b) => [b.x, b.z]));
  });
});
