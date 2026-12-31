/** The tide (tide.ts): the sea's level from the match's clock, and the rules that follow it. */
import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint } from "./codec";
import { TIP_LETTERS } from "./clearview";
import { getTerrainField } from "./field";
import { guestMatch, hostMatch, newSetup } from "./net/match";
import { applySnap } from "./net/snap";
import { type Input, type Match, NO_INPUT, type Player, STEP, canDeployTower, canPlant, coverCallFor, createMatch, setAnimal, step } from "./sim";
import { SLED } from "./sled";
import { TIDE, TIDE_CYCLE, nextTurn, tideLevel, tideLine, tideShare, turnCalled, untilLevel } from "./tide";

const RANGE = { low: -1, high: 1 };

describe("the tide's clock", () => {
  it("stands a minute at low tide, takes 15 seconds to come in, stands a minute high, and goes out again", () => {
    expect(TIDE).toEqual({ hold: 60, move: 15, warn: 15 });
    expect(TIDE_CYCLE).toBe(150);
    for (const t of [0, 30, 59.9, 150, 200]) expect(tideShare(t), `${t} s`).toBe(0);
    for (const t of [75, 100, 134.9, 230]) expect(tideShare(t), `${t} s`).toBe(1);
    expect(tideShare(67.5)).toBeCloseTo(0.5, 6);
    expect(tideShare(142.5)).toBeCloseTo(0.5, 6);
    expect(tideLevel(RANGE, 0)).toBe(-1);
    expect(tideLevel(RANGE, 67.5)).toBeCloseTo(0, 6);
    expect(tideLevel(RANGE, 100)).toBe(1);
  });

  it("moves smoothly: never more than 3.4 mm a step", () => {
    let was = tideLevel(RANGE, 0);
    for (let i = 1; i < TIDE_CYCLE * 60 * 2; i++) {
      const now = tideLevel(RANGE, i / 60);
      expect(Math.abs(now - was)).toBeLessThan(0.0034);
      was = now;
    }
  });

  it("knows the next turn, and when the ebb takes the sea below a level", () => {
    expect(nextTurn(0)).toEqual({ to: "high", in: 60 });
    expect(nextTurn(100)).toEqual({ to: "low", in: 35 });
    expect(nextTurn(65)).toEqual({ to: "high", in: 0 });
    expect(nextTurn(140)).toEqual({ to: "low", in: 0 });
    expect(nextTurn(151).in).toBeCloseTo(59, 6);
    // Half way down, half way through the ebb.
    expect(untilLevel(RANGE, 0, 100)).toBeCloseTo(42.5, 3);
    expect(untilLevel(RANGE, 0, 140)).toBeCloseTo(2.5, 3);
    // Below it already, at low tide and on the way in and out.
    expect(untilLevel(RANGE, 0, 10)).toBe(0);
    expect(untilLevel(RANGE, 0, 65)).toBe(0);
    expect(untilLevel(RANGE, 0, 145)).toBe(0);
    // Over it on the way in, it has the whole of high tide to come.
    expect(untilLevel(RANGE, 0, 70)).toBeCloseTo(72.5, 3);
    for (const t of [75, 100, 136, 139]) expect(tideLevel(RANGE, t + untilLevel(RANGE, -0.3, t))).toBeCloseTo(-0.3, 4);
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
      [45, "high"],
      [120, "low"],
      [195, "high"],
      [270, "low"],
    ]);
    // A new match, a match opened again, a phone catching up after a while away.
    expect(turnCalled(0, 0)).toBeNull();
    expect(turnCalled(30, 47)).toBeNull();
    expect(turnCalled(160, 0)).toBeNull();
    expect(turnCalled(44.9, 45.4)).toBe("high");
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
const COMING_IN = 67.5;
const HIGH = 100;
const GOING_OUT = 142.5;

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
    m.time = 58;
    const p = put(m, ...BAR_AT);
    expect(p.medium).toBe("land");
    const hearts = p.hp;
    const ride = (until: number) => {
      while (m.time < until) {
        step(m, NO_INPUT);
        expect(p.y).toBeCloseTo(Math.max(m.field.heightAt(p.x, p.z), m.field.level), 1);
      }
    };
    ride(77);
    expect(p.medium).toBe("water");
    expect(p.y).toBeCloseTo(1, 2);
    m.time = 133;
    ride(152);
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
    for (const t of [LOW, 65.4, HIGH, 139.6]) {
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
    m.time = 400;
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

describe("the tide and what the rides do", () => {
  /** Harbor City at `time`: you on `animal`, a teammate on a lion and a rival on a wolf, nobody doing anything by themselves. */
  function three(animal: string, time: number): { m: Match; me: Player; mate: Player; foe: Player } {
    const m = createMatch({ seed: 5, humanAnimal: animal, perTeam: 3, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor" });
    m.time = time;
    for (const p of m.players) {
      p.cpu = false;
      p.out = p.id === 0 ? 0 : 9999;
    }
    const me = m.players[0];
    const mate = m.players.find((p) => p.team === me.team && p !== me)!;
    const foe = m.players.find((p) => p.team !== me.team)!;
    setAnimal(mate, "lion");
    setAnimal(foe, "wolf");
    return { m, me, mate, foe };
  }
  /** Set someone down at (x, z), well and with nothing to protect them. */
  function stand(m: Match, p: Player, x: number, z: number): void {
    Object.assign(p, { x, z, y: m.field.surfaceAt(x, z), out: 0, stun: 0, shieldT: 0, vy: 0, speed: 0, sx: 0, sz: 0, kx: 0, kz: 0, onSurface: true });
    p.medium = m.field.isWater(x, z) ? "water" : "land";
    p.hp = p.maxHp = 6;
    p.healCd = 99;
  }
  const run = (m: Match, seconds: number, mine: Input = NO_INPUT, each?: () => void): void => {
    for (let i = 0; i < seconds / STEP - 1e-6; i++) {
      step(m, mine, () => NO_INPUT);
      each?.();
    }
  };
  /** The middle of a flooded sandbar, as far from the bank as it gets. */
  const [BX, BZ] = BAR_AT;

  it("lets the motorcycle and the snowmobile over at high tide almost as fast as at low", () => {
    for (const animal of ["panther", "penguin"]) {
      const [low, high] = [LOW, HIGH].map((time) => {
        const m = harbor(animal);
        m.time = time;
        const p = put(m, BX, BZ + 14);
        p.heading = Math.PI;
        for (let i = 0; i < 90; i++) step(m, { ...NO_INPUT, dirZ: -1 });
        return BZ + 14 - p.z;
      });
      expect(low, animal).toBeGreaterThan(14);
      expect(high, animal).toBeGreaterThan(low * 0.75);
    }
  });

  it("floats a snowflake left on a sandbar up with the sea, still there for a hurt teammate", () => {
    const { m, me, mate } = three("penguin", TIDE.hold + 1);
    m.flakes.push({ id: 1, owner: me.id, team: me.team, x: BX, y: m.field.surfaceAt(BX, BZ), z: BZ, until: m.time + SLED.flakeLife });
    const sand = m.flakes[0].y;
    run(m, 13, NO_INPUT, () => {
      if (m.flakes[0]) expect(m.flakes[0].y).toBe(m.field.surfaceAt(BX, BZ));
    });
    expect(m.flakes[0].y).toBeGreaterThan(sand + 1);
    stand(m, mate, BX, BZ);
    mate.hp = 3;
    run(m, 0.1);
    expect(mate.hp).toBe(3 + SLED.flakeHeal);
    expect(m.flakes).toHaveLength(0);
  });

  it("puts out a Stealth Eagle's flames where the sea comes over them", () => {
    const hurt = (time: number): number => {
      const { m, me, foe } = three("eagle", time);
      // Out of the way, up high.
      Object.assign(me, { x: BX + 80, z: BZ - 40, y: 20 });
      m.burns.push({ owner: me.id, team: me.team, x0: BX, z0: BZ - 13, x1: BX, z1: BZ + 13, age: 1, hit: [foe.id] });
      run(m, 3, NO_INPUT, () => stand(m, foe, BX, BZ));
      stand(m, foe, BX, BZ);
      let least = 6;
      m.burns.push({ owner: me.id, team: me.team, x0: BX, z0: BZ - 13, x1: BX, z1: BZ + 13, age: 1, hit: [foe.id] });
      run(m, 3, NO_INPUT, () => {
        least = Math.min(least, foe.hp);
        [foe.x, foe.z] = [BX, BZ];
      });
      return 6 - least;
    };
    expect(hurt(LOW)).toBeGreaterThan(0.9);
    expect(hurt(HIGH)).toBe(0);
  });

  it("takes a rider the Stealth Eagle sets down over a flooded channel, unhurt, and lets it out again", () => {
    for (const [animal, secs] of [["lion", 12], ["panther", 4], ["goldfish", 8]] as const) {
      const { m, me, mate } = three("eagle", HIGH);
      setAnimal(mate, animal);
      stand(m, mate, BX, BZ - 4);
      Object.assign(me, { x: BX - 1.5, z: BZ - 6, y: m.field.level + 5, heading: 0, vy: 0, stun: 0 });
      const ahead: Input = { ...NO_INPUT, dirZ: 1 };
      run(m, STEP, { ...ahead, plant: true });
      run(m, 0.5, ahead);
      expect(mate.liftBy, animal).toBe(me.id);
      // It hangs clear of the sea as it stands, and comes down into it.
      expect(mate.y).toBeGreaterThan(m.field.level + 0.5);
      run(m, STEP, { ...ahead, plant: true });
      expect(mate.liftBy).toBe(-1);
      run(m, 1.5, ahead);
      expect(mate.onSurface, animal).toBe(true);
      expect(mate.y).toBeCloseTo(m.field.surfaceAt(mate.x, mate.z), 1);
      expect(mate.hp).toBe(6);
      // Off to the nearer bank under its own steam.
      for (let i = 0; i < secs / STEP && m.field.isWater(mate.x, mate.z); i++) step(m, NO_INPUT, (p) => (p === mate ? { ...NO_INPUT, dirZ: mate.z > BZ ? 1 : -1 } : NO_INPUT));
      expect(m.field.isWater(mate.x, mate.z), animal).toBe(false);
      expect(mate.hp).toBe(6);
    }
  });

  it("COVER takes a person to the blade over a flooded channel as over any water, and a computer's wheels only over a dry one", () => {
    const { m, me: mam, mate } = three("mammoth", LOW);
    const calls = (time: number, cpu: boolean): number => {
      m.time = time;
      let n = 0;
      for (let x = BX - 6; x <= BX + 6; x += 3) {
        for (const side of [-1, 1]) {
          stand(m, mam, x, BZ + 5 * side);
          stand(m, mate, x, BZ - 5 * side);
          mam.bladeOn = true;
          mate.cpu = cpu;
          if (coverCallFor(m, mate) === mam) n++;
        }
      }
      return n;
    };
    expect(calls(LOW, true)).toBe(10);
    expect(calls(HIGH, true)).toBe(0);
    expect(calls(LOW, false)).toBe(10);
    expect(calls(HIGH, false)).toBe(10);
  });
});
