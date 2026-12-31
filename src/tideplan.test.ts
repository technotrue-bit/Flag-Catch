/** What CPU players plan by the tide (tideplan.ts): who goes for which zone, where from, and where they lie in wait. */
import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { NO_INPUT, type Match, type Player, createMatch, step } from "./sim";
import { CONQUEST_MAP } from "./terrain";
import { TIDE } from "./tide";
import { forRide, keepsFlank, lurkSpot, packSpot, raids, seaIn, tideSpawn, tideZone, waterBy, zonesFrom } from "./tideplan";

/** The middle of the first low tide past the opening, and of the first high one. */
const LOW = (TIDE.hold + 20) / 2;
const HIGH = TIDE.hold * 1.5 + TIDE.move;

const harbor = (perTeam = 128, world = "harbor"): Match => createMatch({ seed: 7, humanAnimal: "wolf", perTeam, duration: 900, flagsPerTeam: 0, mode: "conquest", map: CONQUEST_MAP, world, difficulty: "medium" });

/** Team `team`'s rider in place `slot`, on `animal`, sent to take zones. */
function rider(m: Match, team: 0 | 1, slot: number, animal: string): Player {
  const p = m.players[team * (m.players.length / 2) + slot];
  p.def = ANIMALS[animal];
  p.conquestRole = "pusher";
  p.cpu = true;
  return p;
}

describe("the zones, from either end", () => {
  const m = harbor(8);

  it("are the same turned half a circle round the middle", () => {
    const [ours, theirs] = [zonesFrom(m, 0), zonesFrom(m, 1)];
    expect(new Set(ours).size).toBe(5);
    ours.forEach((cf, i) => {
      expect(theirs[i].x).toBeCloseTo(-cf.x, 6);
      expect(theirs[i].z).toBeCloseTo(-cf.z, 6);
    });
    for (const team of [0, 1] as const) {
      const [home, , foe, near, far] = zonesFrom(m, team);
      expect(home.homeOf).toBe(team);
      expect(foe.homeOf).toBe(1 - team);
      // The far flank is the one with a channel between it and home.
      const wetWay = (x: number, z: number): number => {
        const b = m.bases[team];
        let wet = 0;
        for (let k = 0; k <= 100; k++) if (m.field.heightAt(x, (b.z * k) / 100 + (z * (100 - k)) / 100) < 1) wet++;
        return wet;
      };
      expect(wetWay(far.x, far.z)).toBeGreaterThan(10);
      expect(wetWay(near.x, near.z)).toBeLessThan(5);
    }
  });
});

describe("who goes where", () => {
  const m = harbor();
  const goers = (animal: string, time: number): number => {
    m.time = time;
    const counts = ([0, 1] as const).map((team) => {
      let n = 0;
      const [, middle, , , far] = zonesFrom(m, team);
      for (let k = 0; k < 128; k++) if (tideZone(m, rider(m, team, k, animal), middle) === far) n++;
      return n;
    });
    // Both teams alike.
    expect(counts[0]).toBe(counts[1]);
    return counts[0] / 128;
  };

  it("sends wheels for the far flank while the sandbars are dry, and swimmers with the sea in", () => {
    expect(goers("wolf", LOW)).toBeGreaterThan(0.4);
    expect(goers("goldfish", LOW)).toBe(0);
    expect(goers("wolf", HIGH)).toBe(0);
    expect(goers("goldfish", HIGH)).toBeGreaterThan(0.4);
    // Flyers don't mind the sea either way.
    expect(goers("eagle", LOW) + goers("eagle", HIGH)).toBe(0);
  });

  it("sends the two that ride over water at either tide, wherever they're needed", () => {
    for (const animal of ["panther", "penguin"]) {
      for (const time of [LOW, HIGH]) {
        expect(goers(animal, time)).toBeGreaterThan(0.4);
        for (const team of [0, 1] as const) {
          for (let k = 0; k < 128; k += 5) {
            const p = rider(m, team, k, animal);
            const zones = zonesFrom(m, team);
            for (const cf of zones) {
              expect(forRide(m, p, cf)).toBe(true);
              expect([cf, zones[4]]).toContain(tideZone(m, p, cf));
            }
          }
        }
      }
      // One of them that isn't out to take zones goes where it's told.
      const guard = rider(m, 0, 3, animal);
      guard.conquestRole = "defender";
      const [home] = zonesFrom(m, 0);
      expect(tideZone(m, guard, home)).toBe(home);
    }
  });

  it("leaves the flanks to swimmers with the sea in, and the middle and the homes to wheels", () => {
    for (const team of [0, 1] as const) {
      const zones = zonesFrom(m, team);
      for (let k = 0; k < 128; k += 5) {
        m.time = HIGH;
        for (const meant of zones) {
          expect(zones.indexOf(tideZone(m, rider(m, team, k, "lion"), meant))).toBeLessThan(3);
          expect(zones.indexOf(tideZone(m, rider(m, team, k, "croc"), meant))).toBeGreaterThan(2);
          expect(tideZone(m, rider(m, team, k, "eagle"), meant)).toBe(meant);
        }
        // At low tide a zone is anyone's.
        m.time = LOW;
        for (const cf of zones) for (const animal of ["lion", "croc", "eagle"]) expect(forRide(m, rider(m, team, k, animal), cf)).toBe(true);
      }
    }
  });

  it("plans for the sea as it'll be when they get there, and leaves the opening alone", () => {
    m.time = TIDE.hold - 1;
    expect(seaIn(m)).toBe(true);
    m.time = 5;
    const p = rider(m, 0, 3, "wolf");
    const [, middle] = zonesFrom(m, 0);
    expect(tideZone(m, p, middle)).toBe(middle);
    expect(tideSpawn(m, p, 300)).toBeNull();
  });
});

describe("both teams alike", () => {
  it("start as each other's mirror image, and send as many to each zone in the opening", () => {
    for (const seed of [7, 8, 9]) {
      const m = createMatch({ seed, humanAnimal: "wolf", perTeam: 128, duration: 900, flagsPerTeam: 0, mode: "conquest", map: CONQUEST_MAP, world: "harbor", difficulty: "medium", evenBots: true });
      const [ours, theirs] = [m.players.slice(0, 128), m.players.slice(128)];
      ours.forEach((p, i) => {
        const o = theirs[i];
        expect(o.def.id).toBe(p.def.id);
        // (Ships lie wherever there's room at sea.)
        if (p.def.ship) return;
        expect(o.x, `${i}`).toBeCloseTo(-p.x, 6);
        expect(o.z, `${i}`).toBeCloseTo(-p.z, 6);
      });
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 60; i++) step(m, NO_INPUT);
      /** How many guards of `team` are off to its zone `k`, as it counts them. */
      const sent = (team: 0 | 1, k: number): number => {
        const cf = zonesFrom(m, team)[k];
        return m.players.filter((p) => p.team === team && p.conquestRole === "defender" && p.goalTag.endsWith(`_${cf.id}`)).length;
      };
      // To the middle, and to its near flank. (A few go by whims of their own.)
      for (const k of [1, 3]) expect(Math.abs(sent(0, k) - sent(1, k)), `zone ${k}, seed ${seed}`).toBeLessThanOrEqual(3);
    }
  });

  it("riders in the same place on both teams get the same job", () => {
    const m = harbor();
    for (const p of m.players) p.cpu = true;
    for (let i = 0; i < 90; i++) step(m, NO_INPUT);
    const [ours, theirs] = [m.players.slice(0, 128), m.players.slice(128)];
    // (Losing or taking a zone can turn a guard into a pusher, so all but a few.)
    expect(ours.filter((p, i) => p.conquestRole !== theirs[i].conquestRole).length).toBeLessThan(16);
  });

  it("the water is as near on one side of the map as on the other, and it's the nearest there is", () => {
    const m = harbor(8);
    for (const time of [LOW, HIGH]) {
      m.time = time;
      const f = m.field;
      for (let x = -290; x < 0; x += 23) {
        for (let z = -290; z < 290; z += 17) {
          const [a, b] = [f.waterNear(x, z, 45), f.waterNear(-x, -z, 45)];
          expect(!a, `${x}, ${z}`).toBe(!b);
          if (!a || !b) continue;
          const d = Math.hypot(a[0] - x, a[1] - z);
          expect(Math.abs(d - Math.hypot(b[0] + x, b[1] + z)), `${x}, ${z}`).toBeLessThan(3);
          // Nothing open is more than a cell nearer.
          for (let k = 0; k < 16; k++) {
            const [dx, dz] = [Math.sin((k / 8) * Math.PI) * (d - 4.3), Math.cos((k / 8) * Math.PI) * (d - 4.3)];
            if (d > 6) expect(f.heightAt(x + dx, z + dz), `${x}, ${z} toward ${k}`).toBeGreaterThan(f.level - 1.2);
          }
        }
      }
    }
  });
});

describe("the spots they use", () => {
  const m = harbor();

  it("lie in the water off a flank with the sea in, the same for both teams", () => {
    m.time = HIGH;
    step(m, NO_INPUT);
    for (const [slot, zone] of [[3, 4], [60, 3]] as const) {
      const spots = ([0, 1] as const).map((team) => {
        const p = rider(m, team, slot, "goldfish");
        const cf = zonesFrom(m, team)[zone];
        // Well outnumbered there, it stays in the water.
        cf.capCount = team === 0 ? [2, 6] : [6, 2];
        const at = lurkSpot(m, p, cf)!;
        expect(m.field.isWater(at[0], at[1])).toBe(true);
        // As near as the water comes, and no farther along than it has to be.
        expect(Math.hypot(at[0] - cf.x, at[1] - cf.z)).toBeLessThan(cf.capRadius + 18);
        expect(waterBy(m, p, cf.x, cf.z)).toEqual(at);
        // With enough of its own side ashore, it joins them.
        cf.capCount = team === 0 ? [5, 6] : [6, 5];
        expect(lurkSpot(m, p, cf)).toBeNull();
        return at;
      });
      expect(spots[1][0]).toBeCloseTo(-spots[0][0], 6);
      expect(spots[1][1]).toBeCloseTo(-spots[0][1], 6);
    }
  });

  it("are for those with something to throw from the water", () => {
    m.time = HIGH;
    const near = zonesFrom(m, 0)[3];
    near.capCount = [0, 6];
    expect(keepsFlank(m, rider(m, 0, 60, "goldfish"), near)).toBe(true);
    expect(lurkSpot(m, rider(m, 0, 60, "goldfish"), near)).not.toBeNull();
    expect(lurkSpot(m, rider(m, 0, 61, "frog"), near)).toBeNull();
    expect(lurkSpot(m, rider(m, 0, 62, "wolf"), near)).toBeNull();
  });

  it("gather a pack of wheels on dry ground on their own side of the sandbars, then send it over", () => {
    for (const team of [0, 1] as const) {
      const p = rider(m, team, 3, "wolf");
      const far = zonesFrom(m, team)[4];
      const home = m.bases[team];
      [p.x, p.z] = [far.x * 0.7, home.z * 0.7];
      const seen = new Set<string>();
      for (let t = 30; t < 46; t++) {
        m.time = t;
        const at = packSpot(m, p, far);
        seen.add(at ? "waits" : "goes");
        if (!at) continue;
        expect(m.field.heightAt(at[0], at[1])).toBeGreaterThan(1.5);
        expect(at[1] * home.z).toBeGreaterThan(0);
        expect(Math.abs(at[1])).toBeGreaterThan(Math.abs(far.z) + 60);
      }
      expect([...seen].sort()).toEqual(["goes", "waits"]);
      // Over the bar already, it carries on.
      [p.x, p.z] = [far.x, home.z * 0.15];
      for (let t = 30; t < 46; t++) {
        m.time = t;
        expect(packSpot(m, p, far)).toBeNull();
      }
      expect(raids(m, p, far)).toBe(true);
      // With the sea in there's no pack to wait for: a motorcycle goes when it likes.
      const moto = rider(m, team, 3, "panther");
      [moto.x, moto.z] = [far.x * 0.7, home.z * 0.7];
      for (let t = HIGH - 8; t < HIGH + 8; t++) {
        m.time = t;
        expect(packSpot(m, moto, far)).toBeNull();
        expect(raids(m, moto, far)).toBe(true);
      }
    }
  });

  it("are nobody's on a map without a tide", () => {
    const dry = harbor(128, "timberlands");
    for (const time of [LOW, HIGH]) {
      dry.time = time;
      for (const animal of ["wolf", "panther", "goldfish"]) {
        const p = rider(dry, 1, 3, animal);
        for (const cf of dry.controlFlags) {
          expect(tideZone(dry, p, cf)).toBe(cf);
          expect(lurkSpot(dry, p, cf) ?? packSpot(dry, p, cf) ?? waterBy(dry, p, cf.x, cf.z)).toBeNull();
          expect(raids(dry, p, cf) || keepsFlank(dry, p, cf)).toBe(false);
        }
        expect(tideSpawn(dry, p, 300)).toBeNull();
      }
    }
  });
});
