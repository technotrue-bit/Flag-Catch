/** How CPU players get over the channels as the tide stands (crossing.ts). */
import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { wayThrough } from "./crossing";
import { type Match, NO_INPUT, createMatch, setAnimal, step } from "./sim";

function harbor(time: number, perTeam = 1): Match {
  const m = createMatch({ seed: 5, humanAnimal: "wolf", perTeam, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor" });
  m.time = time;
  return m;
}

/** Follows the ways given, as a rider would at its own speeds, and says how it went. */
function travel(time: number, animal: "wolf" | "goldfish" | "panther" | "penguin", from: [number, number], to: [number, number]): { path: Array<[number, number]>; secs: number; swum: number; driven: number } {
  const m = harbor(time);
  const { landSpeed, waterSpeed } = ANIMALS[animal];
  let [x, z] = from;
  const path: Array<[number, number]> = [[x, z]];
  let secs = 0;
  let swum = 0;
  let driven = 0;
  while (Math.hypot(to[0] - x, to[1] - z) > 3 && secs < 120) {
    const [wx, wz] = wayThrough(m.field, m.time, landSpeed, waterSpeed, x, z, to[0], to[1]);
    const d = Math.hypot(wx - x, wz - z) || 1;
    const wet = m.field.isWater(x, z);
    const v = (wet ? waterSpeed * 0.85 : landSpeed) * 0.1;
    x += ((wx - x) / d) * Math.min(d, v);
    z += ((wz - z) / d) * Math.min(d, v);
    if (wet) swum += v;
    else driven += v;
    secs += 0.1;
    m.time += 0.1;
    path.push([x, z]);
  }
  return { path, secs, swum, driven };
}

const NORTH_OF_IT: [number, number] = [-150, -120];
const WEST_FLANK: [number, number] = [-209, 0];
const CENTER: [number, number] = [0, 0];

describe("crossing the channels", () => {
  it("wheels drive over a sandbar at low tide, with hardly a wheel wet", () => {
    const run = travel(20, "wolf", NORTH_OF_IT, WEST_FLANK);
    expect(run.secs).toBeLessThan(12);
    expect(run.swum).toBeLessThan(3);
  });

  it("at high tide wheels take the dry way round the basin when that's quicker, and swim when it isn't", () => {
    // From just north of the middle, round the end of the channel to the flank.
    const round = travel(80, "wolf", [-40, -140], [-90, 0]);
    expect(round.swum).toBeLessThan(2);
    // Straight across from the flank zone: far too long a way round.
    const over = travel(80, "wolf", [-215, -100], [-215, -10]);
    expect(over.swum).toBeGreaterThan(30);
    expect(over.secs).toBeLessThan(25);
  });

  it("swimmers go by the channel at high tide, and get there sooner than by land", () => {
    const wet = travel(80, "goldfish", [-205, -28], [-20, -20]);
    expect(wet.swum).toBeGreaterThan(110);
    const dry = Math.hypot(185, 8) / ANIMALS.goldfish.landSpeed;
    expect(wet.secs).toBeLessThan(dry * 0.85);
  });

  it("the motorcycle and the snowmobile ride straight over, sea or no sea", () => {
    for (const animal of ["panther", "penguin"] as const) {
      const [low, high] = [20, 80].map((time) => travel(time, animal, [-215, -110], [-215, -10]));
      expect(low.secs).toBeLessThan(8);
      expect(high.secs).toBeLessThan(low.secs + 2);
      for (const run of [low, high]) for (const [x] of run.path) expect(Math.abs(x + 215)).toBeLessThan(12);
    }
  });

  it("nobody sets out for a sandbar that will be under when they get there", () => {
    // A long way off, with the bars still dry but the sea about to come in: at low tide over the bar, now round by land.
    const far: [number, number] = [-60, -290];
    const before = travel(20, "wolf", far, WEST_FLANK);
    expect(before.swum).toBeLessThan(8);
    expect(before.secs).toBeLessThan(24);
    expect(before.path.some(([x, z]) => x < -140 && z > -70 && z < -50)).toBe(true);
    const late = travel(59, "wolf", far, WEST_FLANK);
    expect(late.swum).toBeLessThan(2);
    expect(late.secs).toBeLessThan(30);
    expect(late.path.some(([x, z]) => x > -60 && z > -40 && z < 10)).toBe(true);
    // The other way about: the bars still under but the sea going out, and dry in time.
    const soon = travel(140, "wolf", [-160, -250], [-190, -5]);
    expect(soon.swum).toBeLessThan(6);
    expect(soon.secs).toBeLessThan(19);
  });

  it("knows its mind: it doesn't turn back and forth at the water's edge", () => {
    for (const time of [20, 64, 80, 140])
      for (const [animal, from, to] of [["wolf", [-215, -100], [-215, -10]], ["wolf", [-160, -200], [-100, 5]], ["goldfish", [-205, -28], [-20, -20]], ["panther", [-215, -100], [-215, -10]], ["wolf", [10, -200], [-200, 30]]] as const) {
        const { path } = travel(time, animal, [...from], [...to]);
        let turns = 0;
        for (let i = 2; i < path.length; i++) {
          const [ax, az] = [path[i - 1][0] - path[i - 2][0], path[i - 1][1] - path[i - 2][1]];
          const [bx, bz] = [path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]];
          if (ax * bx + az * bz < 0) turns++;
        }
        expect(turns, `${animal} at ${time} s, ${from} to ${to}`).toBeLessThanOrEqual(1);
        expect(Math.hypot(path[path.length - 1][0] - to[0], path[path.length - 1][1] - to[1])).toBeLessThan(4);
      }
  });

  it("a swimmer left in a pool between the sandbars gets out", () => {
    const run = travel(20, "goldfish", [-192, -60], WEST_FLANK);
    expect(run.secs).toBeLessThan(14);
    const out = travel(20, "goldfish", [-130, -63], CENTER);
    expect(out.secs).toBeLessThan(30);
  });

  it("both teams go the same ways, turned round the middle", () => {
    for (const time of [20, 66, 80, 140]) {
      const { field } = harbor(time);
      for (const [x, z, gx, gz] of [[-150, -120, -209, 0], [-40, -140, -90, 0], [-205, -28, -20, -20], [10, -200, -200, 30], [-300, -60, -20, -30]]) {
        for (const [land, water] of [[17, 4.5], [6.8, 16.5]]) {
          const a = wayThrough(field, time, land, water, x, z, gx, gz);
          const b = wayThrough(field, time, land, water, -x, -z, -gx, -gz);
          expect(b[0]).toBeCloseTo(-a[0], 6);
          expect(b[1]).toBeCloseTo(-a[1], 6);
        }
      }
    }
  });

  it("goes straight there when nothing's in the way", () => {
    const { field } = harbor(80);
    expect(wayThrough(field, 80, 17, 4.5, 0, 200, -100, 150)).toEqual([-100, 150]);
    expect(wayThrough(field, 80, 6.8, 16.5, 60, 200, 100, 150)).toEqual([100, 150]);
  });
});

describe("CPU riders and the tide", () => {
  /** One of the north's CPU riders, sent from a spot to take the West Flank, everyone else out of it; seconds till it's in the zone. */
  function send(animal: string, time: number, from: [number, number]): { secs: number; swum: number } {
    const m = harbor(time, 8);
    // (One whose job is to push for zones: see planTeam in sim.ts.)
    const p = m.players[13];
    for (const o of m.players) {
      o.cpu = o === p;
      if (o !== p) o.out = 9999;
    }
    setAnimal(p, animal);
    p.x = from[0];
    p.z = from[1];
    p.y = m.field.surfaceAt(p.x, p.z);
    for (const cf of m.controlFlags) if (cf.id !== 3) [cf.owner, cf.progress] = [1, -1];
    const t0 = m.time;
    let swum = 0;
    while (m.time - t0 < 60) {
      step(m, NO_INPUT);
      if (p.medium === "water") swum++;
      if (Math.hypot(p.x + 209, p.z) < 24) break;
    }
    return { secs: m.time - t0, swum: swum / 60 };
  }

  it("a wolf from the north gets to the West Flank over the bars at low tide, hardly wet", () => {
    // (It waits a few seconds on the bank for a pack to go over with: see tideplan.ts.)
    const { secs, swum } = send("wolf", 20, [-150, -130]);
    expect(secs).toBeLessThan(20);
    expect(swum).toBeLessThan(1.5);
  });

  it("a goldfish at sea off the west coast swims up to the flank at high tide, and out of a pool at low", () => {
    const high = send("goldfish", 80, [-285, -60]);
    expect(high.secs).toBeLessThan(18);
    expect(high.swum).toBeGreaterThan(2);
    const pool = send("goldfish", 20, [-192, -62]);
    expect(pool.secs).toBeLessThan(20);
  });

  it("the motorcycle and the snowmobile take the flank over the flooded bars, without waiting for a pack", () => {
    for (const animal of ["panther", "penguin"]) {
      const { secs, swum } = send(animal, 80, [-150, -130]);
      expect(secs).toBeLessThan(15);
      expect(swum).toBeGreaterThan(1);
    }
  });
});
