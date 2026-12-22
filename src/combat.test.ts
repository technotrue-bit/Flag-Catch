import { describe, expect, it } from "vitest";
import { type Match, type Mode, NO_INPUT, STEP, createMatch, setAnimal, step } from "./sim";
import { groundHeight, isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];
const match = (mode: Mode = "capture", world = "home", perTeam = 8, seed = 5) => createMatch({ seed, humanAnimal: "lion", perTeam, duration: 300, flagsPerTeam: 1, mode, world });
const place = (p: P, x: number, z: number) => {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.speed = 0;
  p.shieldT = 0;
};
/** Everyone but the listed animals parked and harmless. */
function only(m: Match, ...keep: P[]) {
  for (const p of m.players) {
    p.cpu = true;
    if (!keep.includes(p)) {
      p.stun = 999;
      place(p, 0, p.team === 0 ? 60 : -60);
    }
  }
}
/**
 * The share of 80 seeded line-ups `ok` holds in; it answers undefined for one that can't set the scene. Who starts where,
 * and what each CPU is like, comes from the line-up, which changes whenever a rider is added: one alone says little.
 */
function share(ok: (seed: number) => boolean | undefined): number {
  const all = Array.from({ length: 80 }, (_, i) => ok(i + 1)).filter((r) => r !== undefined);
  expect(all.length).toBeGreaterThan(60);
  return all.filter(Boolean).length / all.length;
}
/** A point in open water and one on dry land about `gap` meters from it. */
function shore(gap: number): { water: [number, number]; land: [number, number] } {
  for (let z = -80; z <= 80; z += 0.5) {
    for (let x = -30; x <= 30; x += 1) {
      if (!isWater(x, z) || !isWater(x + 2, z) || !isWater(x - 2, z) || !isWater(x, z + 2) || !isWater(x, z - 2)) continue;
      for (const dz of [gap, -gap]) if (!isWater(x, z + dz) && !isWater(x, z + dz * 1.4)) return { water: [x, z], land: [x, z + dz] };
    }
  }
  throw new Error("no shore");
}

describe("combat feel", () => {
  it("a CPU squares up at throwing range instead of ramming into its rival", () => {
    const m = match("deathmatch");
    const me = m.players.find((p) => p.team === 0 && p.def.cls === "land")!;
    const foe = m.players.find((p) => p.team === 1 && p.def.cls === "land")!;
    only(m, me, foe);
    place(me, 0, 6);
    place(foe, 0, -6);
    let closest = Infinity;
    for (let i = 0; i < 3 / STEP; i++) {
      step(m, NO_INPUT);
      // While both are up for the fight: walking past a rival left dizzy by a hit isn't ramming into it.
      if (me.out <= 0 && foe.out <= 0 && me.stun <= 0 && foe.stun <= 0) closest = Math.min(closest, Math.hypot(me.x - foe.x, me.z - foe.z));
    }
    expect(closest).toBeGreaterThan(3);
  });

  it("a swimmer fights a rival on the shore from the water, and a land animal won't wade in after a swimmer", () => {
    const m = match("deathmatch");
    const { water, land } = shore(8);
    const shark = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    setAnimal(shark, "shark");
    const lion = m.players.find((p) => p.team === 1)!;
    setAnimal(lion, "lion");
    only(m, shark, lion);
    place(shark, ...water);
    place(lion, ...land);
    let wetTime = 0;
    let lionWet = 0;
    for (let i = 0; i < 5 / STEP; i++) {
      // Nobody gets knocked out here: this is about where they choose to fight from.
      shark.hp = lion.hp = 3;
      step(m, NO_INPUT);
      // It may cut over a spit of land on the way; once it has its spot, it stays in the water.
      if (i * STEP >= 3 && isWater(shark.x, shark.z)) wetTime += STEP;
      if (isWater(lion.x, lion.z)) lionWet += STEP;
    }
    expect(wetTime).toBeGreaterThan(1.8);
    expect(lionWet).toBeLessThan(0.5);
  });

  it("swimmers spend much of a match in the water, and make most of their knockouts there", () => {
    let wet = 0;
    let n = 0;
    let kos = 0;
    let wetKos = 0;
    // A match makes only a handful of swimmer knockouts, so take enough matches for the share to mean something: 48
    // (it was 16 till the Mammoth's three-grenade volley left seeds 21-36 at 47 of 97, 48%; 21-68 make 53%; Devin's
    // call, PR #82).
    for (let seed = 21; seed <= 68; seed++) {
      const m = match("deathmatch", "home", 8, seed);
      for (const p of m.players) p.cpu = true;
      const before = new Map(m.players.map((p) => [p.id, 0]));
      for (let i = 0; i < 120 / STEP; i++) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          if (p.def.cls !== "water") continue;
          const got = p.kos - before.get(p.id)!;
          if (got > 0) {
            kos += got;
            if (isWater(p.x, p.z)) wetKos += got;
          }
          before.set(p.id, p.kos);
          if (i % 30 === 0 && p.out <= 0) {
            n++;
            if (isWater(p.x, p.z)) wet++;
          }
        }
      }
    }
    expect(wet / n).toBeGreaterThan(0.35);
    expect(wetKos / kos).toBeGreaterThan(0.5);
  }, 180_000);

  it("a swimmer that dives stays under for a real beat instead of bobbing up and down", () => {
    let dives = 0;
    let underTime = 0;
    let swimmerTime = 0;
    for (const seed of [21, 22]) {
      const m = match("deathmatch", "reef", 8, seed);
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) if (e.kind === "dive" && m.players[e.player].def.dive) dives++;
        for (const p of m.players) {
          if (!p.def.dive || p.out > 0) continue;
          swimmerTime += STEP;
          if (p.diving) underTime += STEP;
        }
      }
    }
    // A person dives a few times a minute and stays down a while; before this fix it was about 120 dives a minute,
    // each a frame or two long.
    expect(dives / (swimmerTime / 60)).toBeLessThan(25);
    expect(underTime / Math.max(1, dives)).toBeGreaterThan(0.6);
  });

  it("a swimmer fighting a rival on the shore throws from new spots along the water, not from one spot", () => {
    let throws = 0;
    let pairs = 0;
    let moved = 0;
    // A one-on-one at the shore goes many ways (a Roar stuns the shark, the lion wanders off), so take plenty.
    for (let seed = 5; seed <= 44; seed++) {
      const m = match("deathmatch", "home", 8, seed);
      const { water, land } = shore(8);
      const shark = m.players.find((p) => p.team === 0 && p.id !== 0)!;
      setAnimal(shark, "shark");
      const lion = m.players.find((p) => p.team === 1)!;
      setAnimal(lion, "lion");
      only(m, shark, lion);
      place(shark, ...water);
      place(lion, ...land);
      const spots: Array<[number, number]> = [];
      for (let i = 0; i < 15 / STEP; i++) {
        // Nobody gets knocked out here: this is about where it throws from.
        shark.hp = lion.hp = 3;
        step(m, NO_INPUT);
        for (const e of m.events) if (e.kind === "throw" && e.player === shark.id) spots.push([shark.x, shark.z]);
      }
      throws += spots.length;
      for (let k = 1; k < spots.length; k++) {
        pairs++;
        if (Math.hypot(spots[k][0] - spots[k - 1][0], spots[k][1] - spots[k - 1][1]) > 3) moved++;
      }
    }
    expect(throws).toBeGreaterThanOrEqual(50);
    // Before this fix about four throws in five came from the same spot as the one before; since, about half move on.
    expect(moved / pairs).toBeGreaterThan(0.32);
  }, 60_000);

  it("Team Deathmatch spreads into several fights instead of one pile in the middle", () => {
    let crowd = 0;
    let n = 0;
    // Over 16 matches, so the line ups the seeds happen to give (which change whenever a rider is added) even out.
    for (let seed = 21; seed <= 36; seed++) {
      const m = match("deathmatch", "home", 8, seed);
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 120 / STEP; i++) {
        step(m, NO_INPUT);
        if (i % 30) continue;
        const live = m.players.filter((p) => p.out <= 0);
        for (const p of live) {
          n++;
          for (const o of live) if (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 5) crowd++;
        }
      }
    }
    // Before the fighters learned to square up and spread out this was about 1 other animal within 5 m.
    // Over these 16 matches it was 0.85 before the Jet Raven and 0.89 with it (flyers count when they pass over a
    // fight); Devin set the bar at 0.95 on 2026-12-09.
    expect(crowd / n).toBeLessThan(0.95);
    // 16 two-minute matches: about 20 s on a CI runner, 30 on a slow one, so the same headroom as its neighbours.
  }, 60_000);

  it("a flyer comes to cover a teammate carrying a flag that rivals are closing in on", () => {
    const m = match("capture");
    const eagle = m.players.find((p) => p.team === 0 && p.id !== 0 && p.def.cls !== "air")!;
    setAnimal(eagle, "eagle");
    const mate = m.players.find((p) => p.team === 0 && p.def.cls === "land" && p.id !== 0 && p !== eagle)!;
    const foes = m.players.filter((p) => p.team === 1 && p.def.cls === "land").slice(0, 2);
    only(m, eagle, mate, ...foes);
    eagle.bombCd = 20;
    place(mate, 0, 4);
    place(foes[0], 5, -2);
    place(foes[1], -5, -2);
    place(eagle, 0, 40);
    // The teammate has the enemy flag.
    const flag = m.flags.find((f) => f.team === 1)!;
    flag.state = "carried";
    flag.carrier = mate.id;
    mate.carrying = flag.id;
    const start = Math.hypot(eagle.x - mate.x, eagle.z - mate.z);
    // The teammate and the rivals stand still (no CPU at the wheel) so the picture holds.
    for (const f of [mate, ...foes]) f.cpu = false;
    const tags = new Set<string>();
    for (let i = 0; i < 1.5 / STEP; i++) {
      for (const f of [mate, ...foes]) f.hp = 3;
      step(m, NO_INPUT, () => NO_INPUT);
      tags.add(eagle.goalTag);
    }
    expect(tags.has("cover") || tags.has("escort") || tags.has("fight")).toBe(true);
    expect(Math.hypot(eagle.x - mate.x, eagle.z - mate.z)).toBeLessThan(start - 10);
  });

  it("a flyer with its bomb loaded goes for a bunch of rivals", () => {
    const bombs = share((seed) => {
      const m = match("capture", "home", 8, seed);
      const eagle = m.players.find((p) => p.team === 0 && p.id !== 0)!;
      setAnimal(eagle, "eagle");
      const foes = m.players.filter((p) => p.team === 1 && p.def.cls === "land").slice(0, 3);
      if (foes.length < 3) return undefined;
      only(m, eagle, ...foes);
      eagle.bombCd = 0;
      foes.forEach((f, i) => place(f, -15 + i * 2, 0));
      place(eagle, 20, 25);
      for (const f of foes) f.cpu = false;
      const start = Math.hypot(eagle.x - foes[1].x, eagle.z - foes[1].z);
      const tags = new Set<string>();
      for (let i = 0; i < 1 / STEP; i++) {
        for (const f of foes) f.hp = 3;
        step(m, NO_INPUT, () => NO_INPUT);
        tags.add(eagle.goalTag);
      }
      return tags.has("bombrun") && Math.hypot(eagle.x - foes[1].x, eagle.z - foes[1].z) < start - 8;
    });
    expect(bombs).toBeGreaterThan(0.75);
  }, 60_000);
});

describe("medics", () => {
  /** Eight 16 a side Capture matches, sampled ten times a second: how medics sit relative to each other and the hurt. */
  let life: { samples: number; bunched: number; inReach: number; beamOn: number } | undefined;
  function medicLife() {
    if (life) return life;
    let samples = 0;
    let bunched = 0;
    let hurtNear = 0;
    let hurtInReach = 0;
    let beamOn = 0;
    // 64 matches, so the line ups the seeds give (which change whenever a rider is added) even out (Devin's call, PR #69;
    // doubled from 32 when any small rule change was enough to swing the result across the line).
    for (let seed = 1; seed <= 64; seed++) {
      const m = match("capture", "home", 16, seed);
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        if (i % 6) continue;
        for (const p of m.players) {
          if (!p.medic || p.out > 0) continue;
          samples++;
          if (p.healTarget >= 0) beamOn++;
          if (m.players.some((o) => o !== p && o.medic && o.team === p.team && o.out <= 0 && Math.hypot(o.x - p.x, o.z - p.z) < 12)) bunched++;
          const hurt = m.players.filter((o) => o.team === p.team && o !== p && o.out <= 0 && o.hp < o.maxHp && Math.hypot(o.x - p.x, o.z - p.z) < 30);
          if (hurt.length) {
            hurtNear++;
            if (hurt.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 10)) hurtInReach++;
          }
        }
      }
    }
    life = { samples, bunched: bunched / samples, inReach: hurtInReach / Math.max(1, hurtNear), beamOn: beamOn / samples };
    return life;
  }

  it("medics spread out to look after different teammates instead of bunching together", () => {
    const l = medicLife();
    expect(l.samples).toBeGreaterThan(4000);
    // Before this fix every medic on a team followed the same teammate, the one furthest forward: another medic was
    // within 12 m a third of the time.
    expect(l.bunched).toBeLessThan(0.2);
  }, 240_000);

  it("a medic keeps a hurt teammate nearby within reach of its heal beam, and spends more time healing", () => {
    const l = medicLife();
    // Before this fix, of the times a hurt teammate was within 30 m, one was within the beam's 10 m 46% of the time,
    // and a medic had its beam on someone 13% of the time. Over 64 matches this measured 0.510 until the capture-net,
    // hot-zone and cover-rush update moved everyone about and it settled at 0.498; the bar was lowered to 0.49 to
    // match (the owner's call, PR #114).
    expect(l.inReach).toBeGreaterThan(0.49);
    expect(l.beamOn).toBeGreaterThan(0.155);
  }, 240_000);

  it("a medic tending a hurt teammate stays in beam range on smooth loops, not darting back and forth", () => {
    const m = match("capture");
    const medic = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    setAnimal(medic, "axolotl");
    medic.medic = true;
    const mate = m.players.find((p) => p.team === 0 && p !== medic && p.id !== 0)!;
    setAnimal(mate, "wolf");
    only(m, medic, mate);
    place(mate, 0, 20);
    place(medic, 6, 30);
    // The teammate stands still (no CPU at the wheel), hurt.
    mate.cpu = false;
    let inReach = 0;
    let samples = 0;
    let uTurns = 0;
    const headings: number[] = [];
    for (let i = 0; i < 8 / STEP; i++) {
      mate.hp = 1;
      step(m, NO_INPUT, () => NO_INPUT);
      if (i * STEP < 2) continue;
      samples++;
      if (Math.hypot(medic.x - mate.x, medic.z - mate.z) < 10) inReach++;
      // A U-turn: the way it's flying swings more than 150 degrees within a second (a wide, smooth loop turns about
      // half that).
      if (i % 15 === 0) {
        headings.push(medic.heading);
        if (headings.length > 4) {
          let d = Math.abs(headings[headings.length - 1] - headings[headings.length - 5]) % (Math.PI * 2);
          if (d > Math.PI) d = Math.PI * 2 - d;
          if (d > (150 * Math.PI) / 180) uTurns++;
        }
      }
    }
    expect(inReach / samples).toBeGreaterThan(0.85);
    expect(uTurns).toBe(0);
  });
});

describe("what CPUs know about", () => {
  /** A lion facing up the island (+z) with a rival standing `dz` meters up (or, negative, down) from it. */
  function lookout(dz: number, seed = 5) {
    const m = match("deathmatch", "home", 8, seed);
    // A CPU that started on land (its mind was made for its first ride), whichever the seeded line up puts first.
    const me = m.players.find((p) => p.team === 0 && p.id !== 0 && p.def.cls === "land")!;
    setAnimal(me, "lion");
    const foe = m.players.find((p) => p.team === 1)!;
    setAnimal(foe, "lion");
    only(m, me, foe);
    place(me, 0, 0);
    me.heading = 0;
    place(foe, 0, dz);
    // The rival stands there, nobody at its wheel.
    foe.cpu = false;
    return { m, me, foe };
  }
  /** Seconds until `me` goes for `foe`, or Infinity if it doesn't within `max` seconds. */
  function goesFor(m: Match, me: P, foe: P, max: number): number {
    for (let i = 0; i < max / STEP; i++) {
      step(m, NO_INPUT, () => NO_INPUT);
      if (me.foe === foe.id) return i * STEP;
    }
    return Infinity;
  }

  it("a CPU goes for a rival it can see in front of it, but doesn't know about one as far behind it", () => {
    const goes = share((seed) => {
      if (!match("deathmatch", "home", 8, seed).players.some((p) => p.team === 0 && p.id !== 0 && p.def.cls === "land")) return undefined;
      const ahead = lookout(25, seed);
      return goesFor(ahead.m, ahead.me, ahead.foe, 1.5) < 1;
    });
    expect(goes).toBeGreaterThan(0.75);
    // What it knows the first time it looks round, before it has turned anywhere.
    const behind = lookout(-25);
    behind.me.thinkCd = 0;
    step(behind.m, NO_INPUT, () => NO_INPUT);
    expect(behind.me.mind.aware).not.toContain(behind.foe.id);
    const front = lookout(25);
    front.me.thinkCd = 0;
    step(front.m, NO_INPUT, () => NO_INPUT);
    expect(front.me.mind.aware).toContain(front.foe.id);
  }, 60_000);

  it("a rival over the brow of a hill is out of sight; the same distance across open ground isn't", () => {
    // Two spots on land `gap` metres apart up the island, and how far the ground between rises over (or dips under) the line
    // from a few metres above the first to the top of an animal on the second.
    const gap = 30;
    const clearance = (x: number, z: number) => {
      const ay = surfaceHeight(x, z) + 4;
      const by = surfaceHeight(x, z + gap) + 1.2;
      let worst = -Infinity;
      for (let t = 0.1; t < 0.95; t += 0.05) worst = Math.max(worst, groundHeight(x, z + gap * t) - (ay + (by - ay) * t));
      return worst;
    };
    const dry = (x: number, z: number) => !isWater(x, z) && !isWater(x, z + gap);
    let hidden: [number, number] | undefined;
    let open: [number, number] | undefined;
    // The Team Deathmatch island, laid out.
    lookout(gap);
    for (let z = -130; z <= 100 && !(hidden && open); z += 2) {
      for (let x = -56; x <= 56; x += 4) {
        if (!dry(x, z)) continue;
        const c = clearance(x, z);
        if (!hidden && c > 0.9) hidden = [x, z];
        if (!open && c < -1.5) open = [x, z];
      }
    }
    expect(hidden && open).toBeTruthy();
    const looks = ([x, z]: [number, number]) => {
      const { m, me, foe } = lookout(gap);
      place(me, x, z);
      place(foe, x, z + gap);
      me.thinkCd = 0;
      step(m, NO_INPUT, () => NO_INPUT);
      return me.mind.aware.includes(foe.id);
    };
    expect(looks(hidden!)).toBe(false);
    expect(looks(open!)).toBe(true);
  });

  it("a CPU hears a rival right behind it", () => {
    const { m, me, foe } = lookout(-7);
    expect(goesFor(m, me, foe, 1.5)).toBeLessThan(1);
  });

  it("a CPU that spots a rival tells the teammates near it", () => {
    const { m, me, foe } = lookout(-25);
    // A teammate a little way off, facing the rival.
    const mate = m.players.find((p) => p.team === 0 && p !== me && p.id !== 0)!;
    setAnimal(mate, "wolf");
    mate.stun = 0;
    place(mate, 8, 4);
    mate.heading = Math.PI;
    expect(goesFor(m, me, foe, 1.5)).toBeLessThan(1.5);
  });

  it("a diver under water stays hidden until it's close", () => {
    const { m, me } = lookout(25);
    const { water } = shore(8);
    const shark = m.players.find((p) => p.team === 1 && p.id !== m.players.find((q) => q.team === 1)!.id)!;
    setAnimal(shark, "shark");
    shark.stun = 0;
    shark.cpu = false;
    place(me, water[0], water[1] - 14);
    me.heading = 0;
    place(shark, ...water);
    // Kept under for the test.
    const under = (p: P) => (p === shark ? { ...NO_INPUT, dive: true } : NO_INPUT);
    let knew = false;
    for (let i = 0; i < 1 / STEP; i++) {
      shark.breath = 4;
      step(m, NO_INPUT, under);
      if (me.mind.aware.includes(shark.id)) knew = true;
    }
    expect(knew).toBe(false);
    // Swimming up close, it's seen.
    place(me, water[0], water[1] - 3);
    for (let i = 0; i < 1 / STEP; i++) {
      shark.breath = 4;
      step(m, NO_INPUT, under);
      if (me.mind.aware.includes(shark.id)) knew = true;
    }
    expect(knew).toBe(true);
  });
});

describe("how CPUs aim", () => {
  /**
   * Through some Team Deathmatch, how far to one side of its rival each CPU throw's line passed, by where its aim was:
   * on someone new (fresh), on them a while (settled), or just after being hit (shaken).
   */
  function misses(): { fresh: number[]; settled: number[]; shaken: number[] } {
    const out = { fresh: [] as number[], settled: [] as number[], shaken: [] as number[] };
    // 40 matches: ten give only some 60 throws while shaken, too few for a steady average.
    for (let seed = 1; seed <= 40; seed++) {
      const m = match("deathmatch", "home", 8, seed);
      m.players[0].cpu = true;
      for (let i = 0; i < 60 / STEP; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind !== "throw") continue;
          const p = m.players[e.player];
          if (p.foe < 0 || p.def.weapon) continue;
          const o = m.players[p.foe];
          const f = m.fires.filter((f) => f.owner === p.id).at(-1);
          if (!f || Math.hypot(o.x - f.x, o.z - f.z) > 14 || (o.x - f.x) * f.vx + (o.z - f.z) * f.vz < 0) continue;
          const miss = Math.abs((o.x - f.x) * f.vz - (o.z - f.z) * f.vx) / Math.hypot(f.vx, f.vz);
          if (p.mind.shakeT > 0.3) out.shaken.push(miss);
          else if (p.mind.aimT < 0.4) out.fresh.push(miss);
          else if (p.mind.aimT > 0.8) out.settled.push(miss);
        }
      }
    }
    return out;
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

  it("a CPU's first throw at someone is rushed, its aim settles the longer it stays on them, and a hit knocks it off", () => {
    const { fresh, settled, shaken } = misses();
    expect(fresh.length).toBeGreaterThanOrEqual(240);
    expect(settled.length).toBeGreaterThanOrEqual(600);
    expect(shaken.length).toBeGreaterThanOrEqual(100);
    expect(mean(fresh)).toBeGreaterThan(mean(settled) * 1.3);
    expect(mean(shaken)).toBeGreaterThan(mean(settled) * 1.15);
  }, 120_000);

  it("a CPU dodges shots it can see coming, not ones from behind it, and knows who threw one it saw", () => {
    const dodged = { front: 0, side: 0, back: 0 };
    let knew = 0;
    for (const way of ["front", "side", "back"] as const) {
      for (let k = 0; k < 40; k++) {
        const m = match("deathmatch", "home", 8, 300 + k);
        const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
        const foe = m.players.find((p) => p.team === 1)!;
        setAnimal(me, "panther");
        setAnimal(foe, "panther");
        only(m, me, foe);
        place(me, 0, 0);
        place(foe, 0, 12);
        foe.cpu = false;
        foe.heading = Math.PI;
        // Facing the thrower, side on to it (so it's out of sight but the shot isn't), or with its back to it. Held
        // there, so it's whether it tries to get out of the way that counts.
        const facing = way === "front" ? 0 : way === "side" ? Math.PI / 2 : Math.PI;
        let did = false;
        for (let i = 0; i < 1.2 / STEP && !did; i++) {
          place(me, 0, 0);
          me.heading = facing;
          step(m, NO_INPUT, (p) => (p === foe ? { ...NO_INPUT, throwPressed: i === 0 } : NO_INPUT));
          did = me.dodgeT > 0 || me.dodgeJump > 0;
        }
        if (did) dodged[way]++;
        if (way === "side" && me.mind.aware.includes(foe.id)) knew++;
      }
    }
    expect(dodged.front).toBeGreaterThanOrEqual(14);
    expect(dodged.side).toBeGreaterThanOrEqual(14);
    expect(dodged.back).toBeLessThan(Math.min(dodged.front, dodged.side) / 2);
    expect(knew).toBeGreaterThanOrEqual(30);
  });

  it("getting hit rattles a CPU", () => {
    const m = match("deathmatch");
    const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    const foe = m.players.find((p) => p.team === 1)!;
    only(m, me, foe);
    place(me, 0, 0);
    place(foe, 0, 6);
    foe.heading = Math.PI;
    expect(me.mind.shakeT).toBe(0);
    foe.cpu = false;
    let hit = false;
    for (let i = 0; i < 3 / STEP && !hit; i++) {
      me.hp = 3;
      step(m, NO_INPUT, (p) => (p === foe ? { ...NO_INPUT, throwPressed: i % 40 === 0 } : NO_INPUT));
      hit = m.events.some((e) => e.kind === "hit" && e.player === me.id);
    }
    expect(hit).toBe(true);
    expect(me.mind.shakeT).toBeGreaterThan(1);
    expect(me.mind.aimT).toBeLessThan(0.1);
  });
});

describe("fights with shape", () => {
  it("when a teammate is knocked out next to it, a CPU goes for whoever did it, even with another rival nearer", () => {
    const m = match("deathmatch");
    const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    setAnimal(me, "lion");
    const [mate] = m.players.filter((p) => p.team === 0 && p !== me && p.id !== 0);
    const [killer, other] = m.players.filter((p) => p.team === 1);
    only(m, me, mate, killer, other);
    place(me, 0, 0);
    me.heading = 0;
    place(mate, 4, 0);
    place(killer, 4, 10);
    killer.heading = Math.PI;
    // The other rival is nearer, so on its own it would be the one to fight.
    place(other, -4, 6);
    for (const p of [mate, killer, other]) p.cpu = false;
    mate.hp = 1;
    let downAt = -1;
    let traded = false;
    for (let i = 0; i < 4 / STEP; i++) {
      me.hp = 3;
      place(killer, 4, 10);
      place(other, -4, 6);
      step(m, NO_INPUT, (p) => (p === killer && downAt < 0 ? { ...NO_INPUT, throwPressed: i % 40 === 0 } : NO_INPUT));
      if (downAt < 0 && m.events.some((e) => e.kind === "ko" && e.player === mate.id)) downAt = m.time;
      if (downAt >= 0 && m.time - downAt < 1.5 && me.foe === killer.id && me.goalTag === "trade") traded = true;
    }
    expect(downAt).toBeGreaterThanOrEqual(0);
    expect(traded).toBe(true);
  });

  it("a CPU taking on three alone falls back to a teammate, but squares up to one", () => {
    function stand(rivals: Array<[number, number]>) {
      const m = match("deathmatch");
      const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
      setAnimal(me, "lion");
      const friend = m.players.find((p) => p.team === 0 && p !== me && p.id !== 0)!;
      const foes = m.players.filter((p) => p.team === 1).slice(0, rivals.length);
      // Named, so a new rider in the CPU line ups doesn't change who's in this fight.
      setAnimal(friend, "panther");
      foes.forEach((f, k) => setAnimal(f, ["lion", "panther", "panther"][k]));
      only(m, me, friend, ...foes);
      place(me, 0, 0);
      me.heading = 0;
      place(friend, 0, -30);
      for (const p of [friend, ...foes]) p.cpu = false;
      let regrouped = 0;
      for (let i = 0; i < 2 / STEP; i++) {
        me.hp = 2;
        // (Its Roar would stun them, and a stunned rival is no threat to fall back from.)
        foes.forEach((f, k) => {
          place(f, ...rivals[k]);
          f.stun = 0;
        });
        step(m, NO_INPUT, () => NO_INPUT);
        if (me.goalTag === "regroup") regrouped++;
      }
      return { regrouped, toFriend: Math.hypot(me.x - friend.x, me.z - friend.z) };
    }
    const three = stand([
      [-3, 9],
      [0, 10],
      [3, 9],
    ]);
    expect(three.regrouped).toBeGreaterThan(30);
    expect(three.toFriend).toBeLessThan(24);
    const one = stand([[0, 10]]);
    expect(one.regrouped).toBe(0);
  });

  it("a CPU outnumbered calls for help, and two free teammates within earshot come; a third has other things to do", () => {
    const m = match("deathmatch");
    const [me, ...mates] = m.players.filter((p) => p.team === 0 && p.id !== 0).slice(0, 4);
    const foes = m.players.filter((p) => p.team === 1).slice(0, 2);
    for (const p of [me, ...mates, ...foes]) setAnimal(p, "lion");
    only(m, me, ...mates, ...foes);
    place(me, 0, 0);
    me.heading = 0;
    mates.forEach((t, k) => {
      place(t, (k - 1) * 6, -26);
      t.heading = 0;
    });
    for (const f of foes) f.cpu = false;
    let most = 0;
    let came = false;
    for (let i = 0; i < 2 / STEP; i++) {
      foes.forEach((f, k) => {
        place(f, k ? 3 : -3, 9);
        f.stun = 0;
      });
      // It stands its ground, so the help has somewhere to come to.
      place(me, 0, 0);
      me.hp = 3;
      step(m, NO_INPUT, () => NO_INPUT);
      const going = mates.filter((t) => t.goalTag === "help" && t.mind.helpId === me.id);
      most = Math.max(most, going.length);
      if (going.some((t) => Math.hypot(t.x - me.x, t.z - me.z) < 16)) came = true;
    }
    expect(me.helpT).toBeGreaterThan(0);
    expect(most).toBe(2);
    expect(came).toBe(true);
  });

  it("CPU teammates come to a person who's outnumbered without being asked", () => {
    const m = match("deathmatch");
    const person = m.players[0];
    const mate = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    const foes = m.players.filter((p) => p.team === 1).slice(0, 2);
    for (const p of [person, mate, ...foes]) setAnimal(p, "lion");
    only(m, person, mate, ...foes);
    person.cpu = false;
    for (const f of foes) f.cpu = false;
    place(mate, 0, -26);
    mate.heading = 0;
    let going = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      place(person, 0, 0);
      foes.forEach((f, k) => {
        place(f, k ? 3 : -3, 9);
        f.stun = 0;
      });
      step(m, NO_INPUT, () => NO_INPUT);
      if (mate.goalTag === "help" && mate.mind.helpId === person.id) going++;
    }
    expect(going).toBeGreaterThan(30);
  });

  /** A lion on its last hit with a rival lion in its face, a medic teammate a way behind it and home far off. */
  function hurt(mood: "steady" | "bold", rivalHp = 3) {
    const m = match("deathmatch");
    const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    setAnimal(me, "lion");
    me.mind.mood = mood;
    me.mind.boldness = mood === "bold" ? 0.85 : 0.55;
    const medic = m.players.find((p) => p.team === 0 && p !== me && p.id !== 0)!;
    setAnimal(medic, "axolotl");
    const rival = m.players.find((p) => p.team === 1)!;
    setAnimal(rival, "lion");
    only(m, me, medic, rival);
    place(me, 0, 0);
    me.heading = 0;
    place(medic, 8, -20);
    medic.cpu = false;
    rival.cpu = false;
    const hold = () => {
      me.hp = 1;
      rival.hp = rivalHp;
      // Nobody heals back meanwhile.
      me.healCd = rival.healCd = 9;
      rival.stun = 0;
      place(rival, 0, 9);
      rival.heading = Math.PI;
      place(medic, 8, -20);
    };
    return { m, me, medic, rival, hold };
  }

  it("a CPU on its last hit backs off to a medic near it, not all the way home, lies low, then gets back to it", () => {
    const { m, me, medic, rival, hold } = hurt("steady");
    let backed = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      hold();
      step(m, NO_INPUT, () => NO_INPUT);
      if (me.goalTag === "retreat") backed++;
    }
    expect(backed).toBeGreaterThan(40);
    expect(Math.hypot(me.mind.fleeX - medic.x, me.mind.fleeZ - medic.z)).toBeLessThan(6);
    // The rival gone, it stays put by the medic while it heals...
    place(rival, 0, 120);
    rival.stun = 999;
    for (let i = 0; i < 2 / STEP; i++) {
      me.hp = 1;
      place(medic, 8, -20);
      step(m, NO_INPUT, () => NO_INPUT);
    }
    expect(me.goalTag).toBe("retreat");
    // ...and, healed, it's off again.
    for (let i = 0; i < 1 / STEP; i++) {
      me.hp = 2;
      step(m, NO_INPUT, () => NO_INPUT);
    }
    expect(me.goalTag).not.toBe("retreat");
  });

  it("a bold CPU on its last hit keeps at a rival who's on their last too; a steadier one backs off", () => {
    const backs = (mood: "steady" | "bold") => {
      const { m, me, hold } = hurt(mood, 1);
      let backed = 0;
      for (let i = 0; i < 1.5 / STEP; i++) {
        hold();
        step(m, NO_INPUT, () => NO_INPUT);
        if (me.goalTag === "retreat") backed++;
      }
      return backed;
    };
    expect(backs("bold")).toBe(0);
    expect(backs("steady")).toBeGreaterThan(40);
  });

  it("a rival on its last hit who turns to run gets chased down; one walking up doesn't", () => {
    const chases = (away: boolean, seed: number) => {
      const m = match("deathmatch", "home", 8, seed);
      const me = m.players.find((p) => p.team === 0 && p.id !== 0)!;
      setAnimal(me, "lion");
      const rival = m.players.find((p) => p.team === 1)!;
      setAnimal(rival, "lion");
      only(m, me, rival);
      place(me, 0, 0);
      me.heading = 0;
      rival.cpu = false;
      let chased = 0;
      for (let i = 0; i < 1.5 / STEP; i++) {
        me.hp = 3;
        // It never gets its shot off: a knockout would end the chase, and count against it.
        me.throwCd = 1;
        rival.hp = 1;
        rival.stun = 0;
        place(rival, 0, 14);
        rival.heading = away ? 0 : Math.PI;
        rival.speed = 9;
        step(m, NO_INPUT, () => NO_INPUT);
        if (me.goalTag === "finish" && me.foe === rival.id) chased++;
      }
      return chased;
    };
    expect(share((seed) => chases(true, seed) > 40)).toBeGreaterThan(0.75);
    expect(share((seed) => chases(false, seed) === 0)).toBe(1);
  }, 60_000);
});

describe("CPUs notice the people playing", () => {
  /** The person (player 0) and four CPU teammates behind them, nobody else about. */
  function squad() {
    const m = match("deathmatch");
    const me = m.players[0];
    setAnimal(me, "lion");
    const mates = m.players.filter((p) => p.team === 0 && p.id !== 0).slice(0, 4);
    only(m, me, ...mates);
    me.cpu = false;
    place(me, 0, -20);
    me.heading = 0;
    const spots: Array<[number, number]> = [
      [-6, -24],
      [6, -24],
      [0, -30],
      [8, -18],
    ];
    mates.forEach((p, i) => {
      setAnimal(p, "lion");
      place(p, ...spots[i]);
      // All as able as each other, so which ones the seeded line up sends along doesn't decide whether they keep up.
      p.mind.tier = "veteran";
    });
    return { m, me, mates };
  }

  it("a couple of teammates with nothing pressing fall in alongside a person heading somewhere, and no more", () => {
    const { m, me, mates } = squad();
    const startZ = mates.map((p) => p.z);
    let most = 0;
    for (let i = 0; i < 3 / STEP; i++) {
      step(m, { ...NO_INPUT, dirZ: 1 });
      most = Math.max(most, mates.filter((p) => p.goalTag === "wingman").length);
    }
    expect(me.z).toBeGreaterThan(10);
    expect(most).toBeGreaterThanOrEqual(1);
    expect(most).toBeLessThanOrEqual(2);
    // Those going along have come the person's way (a slower animal can't keep up with a lion flat out).
    const along = mates.filter((p) => p.goalTag === "wingman");
    expect(along.length).toBeGreaterThanOrEqual(1);
    for (const p of along) expect(p.z - startZ[mates.indexOf(p)]).toBeGreaterThan(15);
  });

  it("nobody tags along with a person standing about", () => {
    const { m, mates } = squad();
    for (let i = 0; i < 2.5 / STEP; i++) {
      step(m, NO_INPUT);
      for (const p of mates) expect(p.goalTag).not.toBe("wingman");
    }
  });

  it("a CPU knocked out twice by the same person makes it personal, says so, and comes after them", () => {
    const m = match("deathmatch");
    const me = m.players[0];
    setAnimal(me, "lion");
    const bot = m.players.find((p) => p.team === 1)!;
    only(m, me, bot);
    me.cpu = false;
    place(me, 0, 0);
    let kos = 0;
    let said = false;
    let i = 0;
    for (; i < 30 / STEP && kos < 2; i++) {
      if (bot.out <= 0) {
        // Standing dazed in front of the person, one hit from going down.
        place(bot, 0, 7);
        bot.hp = 1;
        bot.stun = 0.5;
      }
      me.hp = 3;
      me.heading = Math.atan2(bot.x - me.x, bot.z - me.z);
      step(m, { ...NO_INPUT, throwPressed: i % 40 === 0 });
      for (const e of m.events) {
        if (e.kind === "ko" && e.player === bot.id && e.by === me.id) kos++;
        if (e.kind === "callout" && e.player === bot.id && e.kindTag === "nemesis") said = true;
      }
    }
    expect(kos).toBe(2);
    expect(said).toBe(true);
    expect(bot.mind.nemesisT).toBeGreaterThan(50);
    // Once it's back, it heads for them from wherever it came back.
    while (bot.out > 0) {
      me.hp = 3;
      step(m, NO_INPUT);
    }
    const from = Math.hypot(bot.x - me.x, bot.z - me.z);
    let hunting = false;
    for (let k = 0; k < 4 / STEP; k++) {
      me.hp = 3;
      step(m, NO_INPUT);
      if (bot.goalTag === "nemesis") hunting = true;
    }
    expect(hunting).toBe(true);
    expect(Math.hypot(bot.x - me.x, bot.z - me.z)).toBeLessThan(from - 10);
  });
});
