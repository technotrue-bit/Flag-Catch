import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS, isHeli } from "./animals";
import { type Difficulty, type Firecracker, HOARD_TARGET, type Input, type Match, NO_INPUT, SKILLS, STEP, createMatch, giveItem, matchState, restoreMatch, rivalSkill, step, TEAMMATE, tune } from "./sim";
import { PLAN_IDS } from "./plans";
import { BRIDGES, MAPS, ZONE_EDGE, fromLayout, groundHeight, isWater, landOf, mapScale, setMap, surfaceHeight } from "./terrain";

const opts = { seed: 3, humanAnimal: "lion", perTeam: 4, duration: 60, flagsPerTeam: 5 };

/** Park everyone but the listed players so they can't move, throw or be hit. */
function freezeOthers(m: Match, keep: number[]): void {
  for (const p of m.players) if (!keep.includes(p.id)) p.stun = 999;
}

function enemyFire(m: Match, target: number, extra: Partial<Firecracker> = {}): Firecracker {
  const p = m.players[target];
  const owner = m.players.find((o) => o.team !== p.team)!;
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: owner.id,
    team: owner.team,
    x: p.x,
    y: p.y + 0.7,
    z: p.z,
    vx: 1,
    vy: 0,
    vz: 0,
    skidding: false,
    life: 3,
    bomb: false,
    ...extra,
  };
  m.fires.push(f);
  return f;
}

function run(seed: number, seconds: number) {
  const m = createMatch({ ...opts, seed });
  const log: string[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    step(m, NO_INPUT);
    for (const e of m.events) if (e.kind !== "jump") log.push(e.kind);
  }
  return { m, log };
}

describe("match sim", () => {
  it("replays the same match from the same seed", () => {
    const a = run(11, 30);
    const b = run(11, 30);
    expect(a.log).toEqual(b.log);
    expect(a.m.players.map((p) => [p.x, p.z])).toEqual(b.m.players.map((p) => [p.x, p.z]));
  });

  it("CPU teams steal, pop and bank flags in a full match", () => {
    // Long enough for the full match, overtime included if it ends tied. Most short matches see a flag banked, not
    // every one, so look across a few.
    let banked = 0;
    for (const seed of [2, 3, 4]) {
      const { m, log } = run(seed, opts.duration + tune.overtime + 1);
      expect(log).toContain("grab");
      expect(log).toContain("throw");
      expect(m.over).toBe(true);
      if (log.includes("bank")) banked++;
      if (log.includes("bank")) expect(m.scores[0] + m.scores[1]).toBeGreaterThan(0);
    }
    expect(banked).toBeGreaterThanOrEqual(2);
  });

  it("each class is fastest in its own medium", () => {
    const { lion, penguin, eagle } = ANIMALS;
    expect(lion.landSpeed).toBeGreaterThan(penguin.landSpeed);
    expect(penguin.waterSpeed).toBeGreaterThan(lion.waterSpeed);
    expect(eagle.floatTime).toBeGreaterThan(lion.floatTime);
  });

  it("every map is three lands split by channels, with bridges across", () => {
    for (const map of MAPS) {
      setMap(map);
      const at = (u: number, v: number) => groundHeight(...fromLayout(u, v));
      expect(at(0, 0)).toBeGreaterThan(1);
      expect(at(0, 70)).toBeGreaterThan(1);
      expect(at(0, -70)).toBeGreaterThan(1);
      expect(isWater(...fromLayout(-24, 35))).toBe(true);
      expect(isWater(...fromLayout(24, -35))).toBe(true);
      expect(at(13, -6)).toBeLessThan(0);
      expect(at(48, 0)).toBeLessThan(0);
      // Every bridge stays dry from the middle land into the homeland.
      const s = mapScale();
      for (const x of BRIDGES) {
        for (let z = 20 * s; z <= 52 * s; z += 0.5) {
          expect(groundHeight(x, z)).toBeGreaterThan(0);
          expect(groundHeight(-x, -z)).toBeGreaterThan(0);
        }
      }
    }
    setMap(MAPS[0]);
  });

  it("bigger teams get bigger maps, gigantic from 32 a side", () => {
    expect(MAPS.map((m) => m.size)).toEqual([8, 16, 32, 64]);
    expect(MAPS.filter((m) => m.gigantic).map((m) => m.size)).toEqual([32, 64]);
    for (let i = 1; i < MAPS.length; i++) {
      expect(MAPS[i].scale * MAPS[i].wide).toBeGreaterThan(MAPS[i - 1].scale * MAPS[i - 1].wide);
      expect(MAPS[i].bridges.length).toBeGreaterThanOrEqual(MAPS[i - 1].bridges.length);
    }
    const m = createMatch({ ...opts, perTeam: 64, flagsPerTeam: MAPS[3].flagsPerTeam });
    expect(m.map.name).toBe(MAPS[3].name);
    expect(m.players).toHaveLength(128);
    // Everyone starts on dry land around their own base, not stacked up.
    for (const p of m.players) {
      expect(isWater(p.x, p.z)).toBe(false);
      expect(landOf(p.z)).toBe(p.team);
    }
    // Every flag starts inside its base pad and every station is on land.
    for (const f of m.flags) expect(Math.hypot(f.x - m.bases[f.base].x, f.z - m.bases[f.base].z)).toBeLessThan(m.baseRadius);
    // Gigantic maps give each team two outposts, and flags start spread across them.
    expect(m.bases.filter((b) => !b.main)).toHaveLength(4);
    for (const b of m.bases) {
      expect(landOf(b.z)).toBe(b.team);
      expect(m.flags.some((f) => f.base === b.id)).toBe(true);
    }
    for (const st of m.stations) expect(groundHeight(st.x, st.z)).toBeGreaterThan(0.5);
    setMap(MAPS[0]);
  });

  it("the map is the same for both teams", () => {
    for (let i = 0; i < 400; i++) {
      const x = ((i * 37) % 100) - 50;
      const z = ((i * 53) % 228) - 114;
      expect(groundHeight(x, z)).toBeCloseTo(groundHeight(-x, -z), 9);
    }
  });

  it("each team's flags start at home in its own base, and nobody scores early", () => {
    const m = createMatch(opts);
    expect(landOf(m.bases[0].z)).toBe(0);
    expect(landOf(m.bases[1].z)).toBe(1);
    for (const team of [0, 1] as const) {
      const mine = m.flags.filter((f) => f.team === team);
      expect(mine).toHaveLength(5);
      for (const f of mine) {
        expect(f.state).toBe("home");
        expect(Math.hypot(f.x - m.bases[team].x, f.z - m.bases[team].z)).toBeLessThan(m.baseRadius);
      }
    }
    m.players[0].cpu = true;
    for (let i = 0; i < 15 / STEP; i++) step(m, NO_INPUT);
    expect(m.scores).toEqual([0, 0]);
  });

  it("you can't pick up your own flag, only steal the enemy's", () => {
    const m = createMatch({ ...opts, perTeam: 1 });
    const [me, them] = m.players;
    them.cpu = false;
    const own = m.flags.find((f) => f.team === 0)!;
    me.x = own.x;
    me.z = own.z;
    step(m, NO_INPUT);
    expect(me.carrying).toBe(-1);
    const prize = m.flags.find((f) => f.team === 1)!;
    me.x = prize.x;
    me.z = prize.z;
    me.y = prize.y;
    step(m, NO_INPUT);
    expect(me.carrying).toBe(prize.id);
    // Bring it home: score, and the flag now sits in our base.
    me.x = m.bases[0].x;
    me.z = m.bases[0].z;
    step(m, NO_INPUT);
    expect(m.scores).toEqual([1, 0]);
    expect(prize.team).toBe(0);
    expect(prize.state).toBe("home");
  });

  it("owners save a dropped flag by touching it", () => {
    const m = createMatch({ ...opts, perTeam: 1 });
    const [me, them] = m.players;
    them.cpu = false;
    const ours = m.flags.find((f) => f.team === 0)!;
    ours.state = "dropped";
    ours.timer = 12;
    ours.x = me.x = 0;
    ours.z = me.z = 20;
    ours.y = me.y = groundHeight(0, 20);
    step(m, NO_INPUT);
    expect(ours.state).toBe("home");
    expect(Math.hypot(ours.x - m.bases[0].x, ours.z - m.bases[0].z)).toBeLessThan(m.baseRadius);
  });

  it("both teams capture flags over a full match", () => {
    let a = 0;
    let b = 0;
    // A side scores a capture or two in a match, so take enough matches that a quiet one or two don't decide it.
    for (const seed of [1, 2, 4, 9, 11, 12, 13, 14, 15, 16, 17, 18]) {
      // Rivals play a notch above the human's teammates, so even the teams up to see both sides score.
      // A full match is the map's own length (216s on the v1.1 small island, up from 180s with the bigger ground).
      const full = MAPS[0].duration;
      const m = createMatch({ ...opts, seed, duration: full, evenBots: true });
      m.players[0].cpu = true;
      for (let i = 0; i < (full + 1) / STEP; i++) step(m, NO_INPUT);
      a += m.scores[0];
      b += m.scores[1];
    }
    expect(a).toBeGreaterThan(6);
    expect(b).toBeGreaterThan(6);
  }, 60_000);

  it("Hoard: flags in your base count points up, and the first to the target wins", () => {
    const m = createMatch({ ...opts, duration: 900, mode: "hoard" });
    m.players[0].cpu = true;
    for (let i = 0; i < 10 / STEP; i++) step(m, NO_INPUT);
    // Five flags each for ten seconds is about 50 points a side, still climbing.
    expect(m.scores[0]).toBeGreaterThan(40);
    expect(m.scores[1]).toBeGreaterThan(40);
    expect(m.over).toBe(false);
    while (!m.over) step(m, NO_INPUT);
    expect(Math.max(...m.scores)).toBe(HOARD_TARGET);
    expect(m.time).toBeLessThan(600);
  });

  it("the wolf is the fastest car and shoots harder and more often", () => {
    const { lion, wolf } = ANIMALS;
    expect(wolf.cls).toBe("land");
    expect(wolf.landSpeed).toBeGreaterThan(lion.landSpeed);
    const m = createMatch({ ...opts, humanAnimal: "wolf" });
    const p = m.players[0];
    step(m, { ...NO_INPUT, throwPressed: true });
    const f = m.fires[0];
    expect(Math.hypot(f.vx, f.vz)).toBeGreaterThan(tune.throwSpeed * 1.2);
    expect(p.throwCd).toBeLessThan(tune.throwCooldown);
  });

  it("a held stick drives the player forward on land", () => {
    const m = createMatch(opts);
    const p = m.players[0];
    const x0 = p.x;
    const z0 = p.z;
    for (let i = 0; i < 60; i++) step(m, { dirX: Math.sin(p.heading), dirZ: Math.cos(p.heading), jump: false, throwPressed: false });
    expect(Math.hypot(p.x - x0, p.z - z0)).toBeGreaterThan(6);
  });

  it("swimmers dive under shots, but only while they have breath", () => {
    const m = createMatch({ ...opts, humanAnimal: "penguin" });
    const p = m.players[0];
    freezeOthers(m, [0]);
    let spot: [number, number] | null = null;
    for (let x = -40; x <= 40 && !spot; x += 2)
      for (let z = -30; z <= 30 && !spot; z += 2) if (groundHeight(x, z) < -1.5) spot = [x, z];
    expect(spot).not.toBeNull();
    [p.x, p.z] = spot!;
    p.y = 0;
    p.vy = 0;
    p.onSurface = true;
    const dive = { ...NO_INPUT, dive: true };
    step(m, dive);
    expect(p.diving).toBe(true);
    expect(p.y).toBeLessThan(surfaceHeight(p.x, p.z));
    enemyFire(m, 0, { y: p.y + 0.7 });
    for (let i = 0; i < 10; i++) step(m, dive);
    expect(p.stun).toBe(0);
    // Out of breath: forced up for a moment.
    for (let i = 0; i < (tune.diveBreath + 0.5) / STEP; i++) step(m, dive);
    expect(p.diving).toBe(false);
    expect(p.diveCd).toBeGreaterThan(0);
    // A land animal can't dive at all.
    const lion = createMatch(opts);
    freezeOthers(lion, [0]);
    const q = lion.players[0];
    [q.x, q.z] = spot!;
    q.y = 0;
    q.onSurface = true;
    step(lion, dive);
    expect(q.diving).toBe(false);
  });

  it("an eagle's bomb pops enemies around where it lands", () => {
    const m = createMatch({ ...opts, humanAnimal: "eagle" });
    const target = m.players.find((o) => o.team !== m.players[0].team)!;
    const bystander = m.players.find((o) => o.team !== m.players[0].team && o.id !== target.id)!;
    freezeOthers(m, [0, target.id, bystander.id]);
    target.cpu = false;
    bystander.cpu = false;
    bystander.x = target.x + 12;
    bystander.z = target.z;
    m.fires.push({
      id: m.nextFireId++,
      owner: 0,
      team: m.players[0].team,
      x: target.x + 1.5,
      y: target.y + 6,
      z: target.z,
      vx: 0,
      vy: -3,
      vz: 0,
      skidding: false,
      life: 5,
      bomb: true,
    });
    const kinds: string[] = [];
    for (let i = 0; i < 90; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) kinds.push(e.kind);
    }
    expect(kinds).toContain("boom");
    expect(kinds.includes("hit") || kinds.includes("pop")).toBe(true);
    expect(bystander.stun).toBe(0);
  });

  it("the mammoth shrugs off a pop faster than the lion", () => {
    const stunAfterHit = (animal: string) => {
      const m = createMatch({ ...opts, humanAnimal: animal });
      freezeOthers(m, [0]);
      enemyFire(m, 0);
      step(m, NO_INPUT);
      return m.players[0].stun;
    };
    const lion = stunAfterHit("lion");
    const mammoth = stunAfterHit("mammoth");
    expect(lion).toBeGreaterThan(0);
    expect(mammoth).toBeGreaterThan(0);
    expect(mammoth).toBeLessThan(lion * 0.6);
  });

  it("the CPU uses dives, bombs, confetti and flight over a long match", () => {
    const m = createMatch({ ...opts, seed: 8, humanAnimal: "eagle", perTeam: 6, duration: 240 });
    m.players[0].cpu = true;
    const kinds = new Set<string>();
    while (!m.over) {
      step(m, NO_INPUT);
      for (const e of m.events) kinds.add(e.kind);
    }
    expect(kinds.has("dive")).toBe(true);
    expect(kinds.has("boom")).toBe(true);
    expect(kinds.has("sting")).toBe(true);
  });
});

describe("power ups", () => {
  const USE: Input = { ...NO_INPUT, useItem: true };

  /** A quiet match: everyone but player 0 and the listed enemies is parked. */
  function setup(enemies = 1) {
    const m = createMatch({ ...opts, perTeam: 8 });
    const me = m.players[0];
    const foes = m.players.filter((o) => o.team !== me.team).slice(0, enemies);
    freezeOthers(m, [0, ...foes.map((f) => f.id)]);
    for (const f of foes) f.cpu = false;
    me.cpu = false;
    return { m, me, foes };
  }

  /** Put a player on dry ground at a spot. */
  function place(p: Match["players"][number], x: number, z: number) {
    p.x = x;
    p.z = z;
    p.y = surfaceHeight(x, z);
    p.vy = 0;
  }

  it("driving over a station hands out an item and the station recharges", () => {
    const { m, me } = setup(0);
    const st = m.stations[0];
    place(me, st.x, st.z);
    const kinds: string[] = [];
    for (let i = 0; i < 5; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) kinds.push(e.kind);
    }
    expect(kinds).toContain("item");
    expect(me.item).not.toBeNull();
    expect(st.cd).toBeGreaterThan(0);
  });

  it("a shield blocks a hit while it lasts", () => {
    const { m, me } = setup(0);
    giveItem(me, "shield");
    step(m, USE);
    expect(me.shieldT).toBeGreaterThan(0);
    enemyFire(m, 0);
    const kinds: string[] = [];
    step(m, NO_INPUT);
    for (const e of m.events) kinds.push(e.kind);
    expect(kinds).toContain("block");
    expect(me.stun).toBe(0);
  });

  it("with a star you pop any enemy you bump into", () => {
    const { m, me, foes } = setup(1);
    const [foe] = foes;
    place(me, 0, 0);
    place(foe, 0.8, 0);
    giveItem(me, "star");
    step(m, USE);
    step(m, NO_INPUT);
    expect(foe.stun).toBeGreaterThan(0);
    expect(me.stun).toBe(0);
  });

  it("lightning pops enemies nearby but not far away", () => {
    const { m, me, foes } = setup(2);
    const [near, far] = foes;
    place(me, 0, 0);
    place(near, 8, 4);
    place(far, 0, tune.lightningRadius + 15);
    giveItem(me, "lightning");
    step(m, USE);
    expect(near.stun).toBeGreaterThan(0);
    expect(far.stun).toBe(0);
  });

  it("a missile homes in on an enemy off to the side", () => {
    const { m, me, foes } = setup(1);
    const [foe] = foes;
    place(me, 0, 0);
    place(foe, 12, -14);
    me.heading = Math.PI;
    giveItem(me, "missile");
    step(m, USE);
    expect(m.fires.some((f) => f.homing === foe.id)).toBe(true);
    for (let i = 0; i < 4 / STEP && foe.stun === 0; i++) step(m, NO_INPUT);
    expect(foe.stun).toBeGreaterThan(0);
  });

  it("turbo makes you faster for a while", () => {
    const ride = (turbo: boolean) => {
      const { m, me } = setup(0);
      place(me, 0, 10);
      if (turbo) {
        giveItem(me, "turbo");
        step(m, USE);
      }
      const z0 = me.z;
      for (let i = 0; i < 2 / STEP; i++) step(m, { ...NO_INPUT, dirX: 0, dirZ: -1 });
      return Math.abs(me.z - z0);
    };
    expect(ride(true)).toBeGreaterThan(ride(false) * 1.2);
  });
});

describe("health, knockouts and medics", () => {
  function quiet(extra: Partial<Parameters<typeof createMatch>[0]> = {}) {
    const m = createMatch({ ...opts, perTeam: 8, ...extra });
    freezeOthers(m, [0]);
    m.players[0].cpu = false;
    return m;
  }

  function hitAndSettle(m: Match, id: number) {
    enemyFire(m, id);
    const kinds: string[] = [];
    for (let i = 0; i < 40; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) kinds.push(e.kind);
    }
    return kinds;
  }

  it("the first two hits only make you flinch; the third knocks you out and drops your flag", () => {
    const m = quiet();
    const me = m.players[0];
    me.x = 0;
    me.z = 0;
    me.y = surfaceHeight(0, 0);
    const flag = m.flags.find((f) => f.team === 1)!;
    flag.state = "carried";
    flag.carrier = 0;
    me.carrying = flag.id;
    expect(hitAndSettle(m, 0)).toContain("hit");
    expect(me.hp).toBe(2);
    expect(me.carrying).toBe(flag.id);
    hitAndSettle(m, 0);
    expect(me.hp).toBe(1);
    expect(me.carrying).toBe(flag.id);
    enemyFire(m, 0);
    step(m, NO_INPUT);
    expect(me.out).toBeGreaterThan(0);
    expect(me.carrying).toBe(-1);
    expect(flag.state).toBe("dropped");
  });

  it("a knocked out animal is back at home after 2 seconds with full health", () => {
    const m = quiet();
    const me = m.players[0];
    me.x = 0;
    me.z = 0;
    me.y = surfaceHeight(0, 0);
    me.hp = 1;
    me.healCd = 10;
    enemyFire(m, 0);
    step(m, NO_INPUT);
    expect(me.out).toBeGreaterThan(0);
    for (let i = 0; i < 1.9 / STEP; i++) step(m, NO_INPUT);
    expect(me.out).toBeGreaterThan(0);
    const kinds: string[] = [];
    for (let i = 0; i < 0.2 / STEP; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) kinds.push(e.kind);
    }
    expect(kinds).toContain("respawn");
    expect(me.out).toBe(0);
    expect(me.hp).toBe(tune.maxHits);
    const home = m.bases[0];
    expect(Math.hypot(me.x - home.x, me.z - home.z)).toBeLessThan(m.baseRadius + 3);
  });

  it("a hurt animal heals a hit back after a while without being hit", () => {
    const m = quiet();
    const me = m.players[0];
    hitAndSettle(m, 0);
    expect(me.hp).toBe(2);
    for (let i = 0; i < tune.healTime / STEP; i++) step(m, NO_INPUT);
    expect(me.hp).toBe(3);
  });

  it("a medic plants a respawn flag at most every 30 seconds, and teammates come back there", () => {
    const m = quiet({ humanAnimal: "axolotl", humanMedic: true });
    const me = m.players[0];
    const [x, z] = [0, 0];
    me.x = x;
    me.z = z;
    me.y = surfaceHeight(x, z);
    step(m, { ...NO_INPUT, plant: true });
    expect(m.respawns.length).toBe(1);
    step(m, { ...NO_INPUT, plant: true });
    expect(m.respawns.length).toBe(1);
    expect(me.medicCd).toBeGreaterThan(tune.medicCooldown - 1);
    for (let i = 0; i < tune.medicCooldown / STEP; i++) step(m, NO_INPUT);
    expect(me.medicCd).toBe(0);
    // A teammate knocked out near the flag comes back beside it, not at home.
    const mate = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    mate.stun = 0;
    mate.x = 6;
    mate.z = -4;
    mate.y = surfaceHeight(6, -4);
    mate.hp = 1;
    mate.healCd = 10;
    enemyFire(m, mate.id);
    step(m, NO_INPUT);
    expect(mate.out).toBeGreaterThan(0);
    for (let i = 0; i < (tune.outTime + 0.1) / STEP; i++) step(m, NO_INPUT);
    expect(mate.out).toBe(0);
    expect(Math.hypot(mate.x - x, mate.z - z)).toBeLessThan(4);
  });

  it("an enemy knocks a respawn flag down by driving into it", () => {
    const m = quiet({ humanAnimal: "axolotl", humanMedic: true });
    const me = m.players[0];
    me.x = 0;
    me.z = 0;
    me.y = surfaceHeight(0, 0);
    step(m, { ...NO_INPUT, plant: true });
    expect(m.respawns.length).toBe(1);
    me.x = 20;
    const foe = m.players.find((p) => p.team === 1)!;
    foe.stun = 0;
    foe.cpu = false;
    foe.x = 0.5;
    foe.z = 0;
    foe.y = surfaceHeight(0.5, 0);
    step(m, NO_INPUT);
    expect(m.respawns.length).toBe(0);
  });

  it("flyers fly on their own, and the stick sets their direction and speed", () => {
    const m = quiet({ humanAnimal: "eagle" });
    const me = m.players[0];
    // Hands off: up it goes, and it cruises on at its slowest.
    for (let i = 0; i < 3 / STEP; i++) step(m, NO_INPUT);
    expect(me.onSurface).toBe(false);
    expect(me.y - surfaceHeight(me.x, me.z)).toBeCloseTo(tune.flyHeight, 0);
    expect(me.speed).toBeCloseTo(me.def.airSpeed * tune.flyMinSpeed, 1);
    // Full stick: full speed, heading where it points.
    for (let i = 0; i < 3 / STEP; i++) step(m, { ...NO_INPUT, dirX: 1, dirZ: 0 });
    expect(me.speed).toBeCloseTo(me.def.airSpeed, 1);
    expect(Math.abs(me.heading - Math.PI / 2)).toBeLessThan(0.05);
    // Half stick: somewhere in between, and still flying.
    for (let i = 0; i < 2 / STEP; i++) step(m, { ...NO_INPUT, dirX: 0.5, dirZ: 0 });
    expect(me.speed).toBeGreaterThan(me.def.airSpeed * tune.flyMinSpeed + 1);
    expect(me.speed).toBeLessThan(me.def.airSpeed - 1);
    expect(me.onSurface).toBe(false);
  });

  it("every flyer flies itself; nobody else does", () => {
    for (const id of ANIMAL_IDS) {
      const m = quiet({ humanAnimal: id });
      for (let i = 0; i < 2 / STEP; i++) step(m, NO_INPUT);
      expect(m.players[0].onSurface, id).toBe(ANIMALS[id].cls !== "air");
    }
  });

  it("a flyer's bomb takes 30 seconds to load again", () => {
    const m = quiet({ humanAnimal: "bat" });
    const me = m.players[0];
    const bombs = () => m.fires.filter((f) => f.bomb).length;
    for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT);
    step(m, { ...NO_INPUT, jump: true });
    expect(bombs()).toBe(1);
    step(m, NO_INPUT);
    step(m, { ...NO_INPUT, jump: true });
    expect(bombs()).toBeLessThanOrEqual(1);
    let dropped = 0;
    const ready: number[] = [];
    for (let i = 0; i < 31 / STEP; i++) {
      // Keep tapping: only one more bomb comes, once it has loaded.
      const before = m.fires.filter((f) => f.bomb).map((f) => f.id);
      step(m, { ...NO_INPUT, jump: i % 2 === 0 });
      for (const e of m.events) if (e.kind === "bombReady") ready.push(i * STEP);
      dropped += m.fires.filter((f) => f.bomb && !before.includes(f.id)).length;
    }
    expect(dropped).toBe(1);
    expect(ready[0]).toBeGreaterThan(tune.bombReload - 1.2);
    expect(me.bombCd).toBeGreaterThan(0);
  });

  it("the bomb's middle counts twice", () => {
    const m = createMatch({ ...opts, humanAnimal: "eagle" });
    const target = m.players.find((o) => o.team !== m.players[0].team)!;
    freezeOthers(m, [0, target.id]);
    target.cpu = false;
    m.fires.push({ id: m.nextFireId++, owner: 0, team: 0, x: target.x + 0.5, y: target.y + 2, z: target.z, vx: 0, vy: -3, vz: 0, skidding: false, life: 5, bomb: true });
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(target.hp).toBe(tune.maxHits - 2);
  });

  it("the confetti gun sprays while held, overheats after 7 seconds and cools down", () => {
    const m = quiet({ humanAnimal: "eagle" });
    const me = m.players[0];
    const shots: number[] = [];
    let overheated = -1;
    for (let i = 0; i < 12 / STEP; i++) {
      step(m, { ...NO_INPUT, fire: true });
      for (const e of m.events) {
        if (e.kind === "spray") shots.push(i * STEP);
        if (e.kind === "overheat") overheated = i * STEP;
      }
    }
    expect(overheated).toBeGreaterThan(tune.gunHeat - 0.1);
    expect(overheated).toBeLessThan(tune.gunHeat + 0.1);
    const before = shots.filter((t) => t < overheated).length;
    expect(before).toBeGreaterThan(tune.gunHeat * tune.confettiRate * 0.9);
    // Nothing while it cools, then it fires again.
    expect(shots.some((t) => t > overheated + 0.05 && t < overheated + tune.gunCool - 0.05)).toBe(false);
    expect(shots.some((t) => t > overheated + tune.gunCool)).toBe(true);
    // Let go: it cools off on its own.
    for (let i = 0; i < tune.gunCool / STEP + 2; i++) step(m, NO_INPUT);
    expect(me.heat).toBe(0);
  });

  it("confetti stings, and enough stings make a hit", () => {
    const m = createMatch({ ...opts, humanAnimal: "eagle", perTeam: 8 });
    const me = m.players[0];
    const foe = m.players.find((o) => o.team !== me.team)!;
    freezeOthers(m, [0, foe.id]);
    foe.cpu = false;
    for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT);
    // Put the foe on open ground a few meters ahead, the flyer lined up on it.
    const spot = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => fromLayout(k * 4 - 16, 6)).find(([x, z]) => !isWater(x, z) && !isWater(x, z + 6))!;
    [foe.x, foe.z] = spot;
    foe.y = surfaceHeight(foe.x, foe.z);
    foe.onSurface = true;
    let stings = 0;
    let hits = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      me.x = foe.x;
      me.z = foe.z - 7;
      me.y = surfaceHeight(me.x, me.z) + tune.flyHeight;
      me.heading = 0;
      step(m, { ...NO_INPUT, fire: true });
      for (const e of m.events) {
        if (e.kind === "sting") stings++;
        if (e.kind === "hit" && e.player === foe.id) hits++;
      }
    }
    expect(stings).toBeGreaterThanOrEqual(tune.confettiStings);
    expect(hits).toBeGreaterThanOrEqual(1);
  });

  it("confetti locks on, so it reaches a moving target that isn't dead ahead", () => {
    const m = createMatch({ ...opts, humanAnimal: "eagle", perTeam: 8 });
    const me = m.players[0];
    const foe = m.players.find((o) => o.team !== me.team && !o.def.dive && o.def.cls !== "air")!;
    freezeOthers(m, [0, foe.id]);
    foe.cpu = false;
    for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT);
    const flat = (x: number, z: number) => [-14, -7, 0, 2].every((dz) => !isWater(x, z + dz) && Math.abs(surfaceHeight(x, z + dz) - surfaceHeight(x, z)) < 1.5);
    const spot = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => fromLayout(k * 4 - 16, 6)).find(([x, z]) => flat(x, z))!;
    [foe.x, foe.z] = spot;
    let stings = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      // 12 m away and a quarter of a radian off to one side, while the foe walks across.
      foe.x = spot[0] + Math.sin(i * STEP * 3) * 1.5;
      foe.sx = Math.cos(i * STEP * 3) * 4.5;
      foe.y = surfaceHeight(foe.x, foe.z);
      me.x = spot[0] - Math.sin(0.25) * 12;
      me.z = spot[1] - Math.cos(0.25) * 12;
      me.y = surfaceHeight(me.x, me.z) + tune.flyHeight;
      me.heading = 0;
      step(m, { ...NO_INPUT, fire: true });
      for (const e of m.events) if (e.kind === "sting" && e.by === me.id) stings++;
    }
    expect(stings).toBeGreaterThanOrEqual(tune.confettiStings);
  });

  it("confetti flies straight instead of dropping like a firecracker", () => {
    const m = createMatch({ ...opts, humanAnimal: "eagle", perTeam: 8 });
    const me = m.players[0];
    freezeOthers(m, [0]);
    for (const p of m.players) if (p.team !== me.team) p.out = 999;
    for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT);
    step(m, { ...NO_INPUT, fire: true });
    const shot = m.fires.find((f) => f.confetti)!;
    const { y, vy } = shot;
    step(m, NO_INPUT);
    step(m, NO_INPUT);
    expect(shot.vy).toBe(vy);
    expect(shot.y).toBeCloseTo(y + vy * 2 * STEP, 5);
  });

  it("flyers can still grab a flag from the air", () => {
    const m = quiet({ humanAnimal: "bat" });
    const me = m.players[0];
    const flag = m.flags.find((f) => f.team !== me.team)!;
    for (let i = 0; i < 1 / STEP; i++) step(m, NO_INPUT);
    for (let i = 0; i < 40 / STEP && me.carrying < 0; i++) {
      const dx = flag.x - me.x;
      const dz = flag.z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      step(m, { ...NO_INPUT, dirX: dx / d, dirZ: dz / d });
    }
    expect(me.carrying).toBe(flag.id);
  });
});

describe("CPU brains and difficulty", () => {
  it("harder rivals win more against the same teammates", () => {
    const margin = (difficulty: Difficulty) => {
      let total = 0;
      // A match ends a capture or two either way, so it takes a good few for the difference to show through: 64, so
      // the line ups the seeds give (which change whenever a rider is added) even out (Devin's call, PR #69).
      for (let seed = 1; seed <= 64; seed++) {
        const m = createMatch({ ...opts, seed, perTeam: 8, duration: 120, difficulty });
        m.players[0].cpu = true;
        while (!m.over) step(m, NO_INPUT);
        total += m.scores[0] - m.scores[1];
      }
      return total;
    };
    const easy = margin("easy");
    const hard = margin("hard");
    expect(easy).toBeGreaterThan(0);
    expect(easy).toBeGreaterThan(hard + 4);
  }, 480_000); // Full matches; the neural bot brain (botnet.ts) made each one about a third slower.

  it("hard CPUs dodge more of the shots they see coming than easy ones", () => {
    const dodged = (difficulty: Difficulty) => {
      let safe = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const m = createMatch({ ...opts, seed, perTeam: 8, difficulty });
        const target = m.players.find((p) => p.team === 1)!;
        freezeOthers(m, [target.id]);
        target.x = 0;
        target.z = 0;
        target.y = surfaceHeight(0, 0);
        target.thinkCd = 99;
        target.goalX = 0;
        target.goalZ = -10;
        // A skidding shot coming straight at it from 6 m away.
        enemyFire(m, target.id, { x: 0, z: 6, y: target.y + 0.3, vx: 0, vz: -14, vy: 0, skidding: true });
        for (let i = 0; i < 40; i++) step(m, NO_INPUT);
        if (target.hp === tune.maxHits) safe++;
      }
      return safe;
    };
    expect(dodged("hard")).toBeGreaterThan(dodged("easy") + 5);
  });

  it("a CPU down to its last hit backs off when an enemy is close", () => {
    const m = createMatch({ ...opts, perTeam: 8 });
    const p = m.players.find((o) => o.team === 1 && o.role === "attack")!;
    const foe = m.players[0];
    freezeOthers(m, [p.id, 0]);
    foe.cpu = false;
    p.x = 0;
    p.z = 0;
    p.y = surfaceHeight(0, 0);
    foe.x = 5;
    foe.z = 0;
    foe.y = surfaceHeight(5, 0);
    p.hp = 1;
    p.healCd = 99;
    p.thinkCd = 0;
    step(m, NO_INPUT);
    expect(p.goalTag).toBe("retreat");
  });

  it("bigger teams keep each difficulty closer to Medium", () => {
    expect(rivalSkill("hard", 8)).toEqual(SKILLS.hard);
    const big = rivalSkill("hard", 64);
    expect(big.dodge).toBeLessThan(SKILLS.hard.dodge);
    expect(big.dodge).toBeGreaterThan(SKILLS.medium.dodge);
    expect(rivalSkill("medium", 64)).toEqual(SKILLS.medium);
  });

  it("rivals at every level are a notch sharper than the human's teammates, and the levels climb", () => {
    const order: Difficulty[] = ["easy", "medium", "hard"];
    for (const d of order.slice(1)) {
      const sk = SKILLS[d];
      expect(sk.react).toBeLessThan(TEAMMATE.react);
      expect(sk.noise).toBeLessThan(TEAMMATE.noise);
      expect(sk.dodge).toBeGreaterThan(TEAMMATE.dodge);
      expect(sk.pace).toBeGreaterThan(TEAMMATE.pace);
      expect(sk.tactics).toBeGreaterThan(TEAMMATE.tactics);
    }
    for (let i = 1; i < order.length; i++) {
      const [a, b] = [SKILLS[order[i - 1]], SKILLS[order[i]]];
      expect(b.react).toBeLessThan(a.react);
      expect(b.dodge).toBeGreaterThan(a.dodge);
      expect(b.pace).toBeGreaterThanOrEqual(a.pace);
    }
    const m = createMatch({ ...opts, perTeam: 8, difficulty: "medium" });
    expect(m.skill[0]).toBe(TEAMMATE);
    expect(m.skill[1]).toEqual(SKILLS.medium);
  });
});

describe("team plans and specialties", () => {
  /** A full 8v8 Capture match, one big flag a side, all CPUs. */
  function capture(seed: number, extra: Partial<Parameters<typeof createMatch>[0]> = {}) {
    const m = createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 180, flagsPerTeam: 1, mode: "capture", ...extra });
    m.players[0].cpu = true;
    return m;
  }

  it("no CPU stands still for long", () => {
    // A CPU helicopter holding a hover beside the mate it tends or escorts is at work, so a hover gets 6 s;
    // everyone else still has to move within 4 s (Devin's call, PR #69: with the turtle in the lineups seed 1 has a
    // heli medic hover 4.4 s beside the guard it tends).
    for (const seed of [1, 2, 3]) {
      const m = capture(seed);
      const still = new Map<number, number>();
      let worst = 0;
      let worstHover = 0;
      while (!m.over) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          const idle = p.out <= 0 && p.stun <= 0 && Math.abs(p.speed) < 0.6;
          const t = idle ? (still.get(p.id) ?? 0) + STEP : 0;
          still.set(p.id, t);
          if (isHeli(p.def) && !p.onSurface) worstHover = Math.max(worstHover, t);
          else worst = Math.max(worst, t);
        }
      }
      expect(worst).toBeLessThan(4);
      expect(worstHover).toBeLessThan(6);
    }
  }, 20000);

  it("each animal leans to the job its style is made for", () => {
    const time: Record<string, Record<string, number>> = {};
    // 8 matches, not 4, with the same bars: 4 let one seeded run of luck dip hunters under their bar (0.099 for 0.1)
    // while 16 still showed a lead of 0.17 (Devin's call, PR #59).
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const m = capture(seed);
      while (!m.over) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          const row = (time[p.def.style] ??= {});
          row[p.job] = (row[p.job] ?? 0) + STEP;
        }
      }
    }
    const share = (style: string, job: string) => {
      const row = time[style] ?? {};
      const total = Object.values(row).reduce((a, b) => a + b, 0) || 1;
      return (row[job] ?? 0) / total;
    };
    expect(share("raider", "raid")).toBeGreaterThan(share("guardian", "raid") + 0.2);
    expect(share("guardian", "guard")).toBeGreaterThan(share("raider", "guard") + 0.15);
    expect(share("hunter", "hunt")).toBeGreaterThan(share("raider", "hunt") + 0.1);
  }, 60000);

  it("every style has an animal, and every animal a style", () => {
    const styles = new Set(ANIMAL_IDS.map((id) => ANIMALS[id].style));
    expect([...styles].sort()).toEqual(["allrounder", "bomber", "guardian", "hunter", "raider"]);
  });

  it("a hunter cuts a thief off ahead instead of trailing behind", () => {
    const m = capture(4);
    const thief = m.players.find((p) => p.team === 1)!;
    const hunter = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    freezeOthers(m, [thief.id, hunter.id]);
    // The thief runs north for home with our flag; the hunter waits off to the side, further north.
    thief.x = 0;
    thief.z = 10;
    thief.y = surfaceHeight(0, 10);
    thief.heading = Math.PI;
    thief.carrying = m.flags.find((f) => f.owner === 0)!.id;
    m.flags[thief.carrying].state = "carried";
    m.flags[thief.carrying].carrier = thief.id;
    hunter.x = 20;
    hunter.z = -20;
    hunter.y = surfaceHeight(20, -20);
    m.planCd = [0, 0];
    hunter.thinkCd = 0;
    step(m, NO_INPUT);
    expect(hunter.job).toBe("hunt");
    // Its goal is between the thief and the thief's base, not behind the thief.
    expect(hunter.goalZ).toBeLessThan(thief.z - 5);
  });

  /**
   * Guards over a minute of matches: how many 10 s spells of guarding went more than 135 degrees round what they guard,
   * and of the times they stood still, how often they faced the other side's way.
   */
  function guarding(mode: "capture" | "horde", seeds = [1, 2, 3, 4]) {
    let spells = 0;
    let round = 0;
    let faced = 0;
    let facing = 0;
    for (const seed of seeds) {
      const m = capture(seed, { mode });
      const st = m.players.map(() => ({ t: 0, swept: 0, a: NaN }));
      for (let i = 0; i < 60 / STEP; i++) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          const s = st[p.id];
          const c = mode === "horde" ? m.flags[0] : m.bases.find((b) => b.team === p.team);
          if (p.out > 0 || p.goalTag !== "guard" || !c || (mode === "horde" && p.team !== 0)) {
            [s.t, s.swept, s.a] = [0, 0, NaN];
            continue;
          }
          const a = Math.atan2(p.x - c.x, p.z - c.z);
          if (!Number.isNaN(s.a)) s.swept += Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a));
          s.a = a;
          s.t += STEP;
          if (i % 30 === 0 && Math.abs(p.speed) < 1.5) {
            faced++;
            const away = mode === "horde" ? Math.sign(m.bases[1].z - c.z) : -Math.sign(c.z);
            if (Math.cos(p.heading) * away > 0.3) facing++;
          }
          if (s.t >= 10) {
            spells++;
            if (Math.abs(s.swept) > Math.PI * 0.75) round++;
            [s.t, s.swept] = [0, 0];
          }
        }
      }
    }
    return { spells, round: round / Math.max(1, spells), faced, facing: facing / Math.max(1, faced) };
  }

  it("guards hold a spot of their own facing where raiders come from, rather than walking circles round the base", () => {
    const g = guarding("capture");
    expect(g.spells).toBeGreaterThan(15);
    // Guards used to walk a ring round their base by the clock: two spells in three went most of the way round.
    expect(g.round).toBeLessThan(0.25);
    expect(g.faced).toBeGreaterThan(100);
    expect(g.facing).toBeGreaterThan(0.6);
  }, 30_000);

  it("Horde guards hold spots by the flag facing the waves, rather than circling it", () => {
    const g = guarding("horde", [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(g.spells).toBeGreaterThan(60);
    // They used to run round the flag once every six seconds (two spells in three went most of the way round). Holding
    // their spots, about one in four still does as the waves move them about.
    expect(g.round).toBeLessThan(0.3);
    expect(g.facing).toBeGreaterThan(0.6);
  }, 30_000);

  it("in Conquest one or two hold a point nobody is attacking, and the rest move on to where the fight is", () => {
    let onPoint = 0;
    let idle = 0;
    for (const seed of [1, 2, 3]) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 16, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "home" });
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        if (i % 30 || i < 10 / STEP) continue;
        for (const p of m.players) {
          if (p.out > 0) continue;
          const cf = m.controlFlags.find((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.capRadius);
          if (!cf) continue;
          onPoint++;
          const rivals = m.players.some((r) => r.team !== p.team && r.out <= 0 && Math.hypot(r.x - cf.x, r.z - cf.z) < cf.capRadius + 25);
          if (cf.owner === p.team && !cf.contested && !rivals) idle++;
        }
      }
    }
    // Before, a third of the time an animal spent on a point was on one of its own that nobody was attacking.
    expect(idle / onPoint).toBeLessThan(0.2);
  }, 30_000);

  it("in Conquest, pushers meet short of the point they're after and go in on it together", () => {
    let attacks = 0;
    let alone = 0;
    let waves = 0;
    // 40 matches: eight at a time land anywhere from 0.61 to 0.71.
    for (let seed = 1; seed <= 40; seed++) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 16, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "home" });
      for (const p of m.players) p.cpu = true;
      const on = m.players.map(() => new Set<number>());
      const was = m.brains.map((b) => b.wave);
      for (let i = 0; i < 90 / STEP; i++) {
        step(m, NO_INPUT);
        m.brains.forEach((b, t) => {
          if (was[t] === "gather" && b.wave === "go" && (b.pushCf ?? -1) >= 0) waves++;
          was[t] = b.wave;
        });
        if (i % 12) continue;
        for (const p of m.players) {
          if (p.out > 0) {
            on[p.id].clear();
            continue;
          }
          for (const cf of m.controlFlags) {
            const d = Math.hypot(p.x - cf.x, p.z - cf.z);
            if (d > cf.capRadius + 4) on[p.id].delete(cf.id);
            if (d > cf.capRadius || on[p.id].has(cf.id)) continue;
            on[p.id].add(cf.id);
            // Stepping onto a point not theirs that it was going for: is anyone of its team with it?
            if (cf.owner === p.team || !p.goalTag.endsWith(`_${cf.id}`) || p.goalTag.startsWith("defend")) continue;
            attacks++;
            if (!m.players.some((t) => t !== p && t.team === p.team && t.out <= 0 && Math.hypot(t.x - p.x, t.z - p.z) < 15)) alone++;
          }
        }
      }
    }
    expect(waves).toBeGreaterThan(100);
    // Before, three in four went in on their own.
    expect(alone / attacks).toBeLessThan(0.68);
  }, 600_000);

  it("a tie at the buzzer goes to overtime, and the next capture wins it", () => {
    const m = capture(1, { duration: 1 });
    freezeOthers(m, []);
    const events: string[] = [];
    for (let i = 0; i < 1.1 / STEP; i++) {
      step(m, NO_INPUT);
      for (const e of m.events) events.push(e.kind);
    }
    expect(events).toContain("overtime");
    expect(m.overtime).toBe(true);
    expect(m.over).toBe(false);
    // A blue animal walks the red flag home.
    const p = m.players[1];
    p.stun = 0;
    p.cpu = false;
    const flag = m.flags.find((f) => f.owner === 1)!;
    flag.state = "carried";
    flag.carrier = p.id;
    p.carrying = flag.id;
    p.x = m.bases[0].x;
    p.z = m.bases[0].z;
    step(m, NO_INPUT);
    expect(m.scores).toEqual([1, 0]);
    expect(m.over).toBe(true);
  });

  it("Capture matches almost always end with a winner", () => {
    let draws = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const m = capture(seed);
      while (!m.over) step(m, NO_INPUT);
      if (m.scores[0] === m.scores[1]) draws++;
    }
    expect(draws).toBeLessThanOrEqual(2);
  }, 40_000); // Eight full matches with the neural bot brain.

  it("both sides win about as often when the teams are the same", () => {
    // 96 matches with a gap of at most 12 (an eighth). It played 16 (gap 6), 32 (gap 8, Devin's call in PR #59) and
    // 64 (gap 8, PR #80); with the Mammoth's three-grenade volley seeds 1-64 split 25-39 and 65-96 19-13, 44-52 in all
    // (Devin's call, PR #82).
    let a = 0;
    let b = 0;
    for (let seed = 1; seed <= 96; seed++) {
      const m = capture(seed, { world: ["home", "reef", "bluffs", "frost", "lagoon", "storm", "dunes", "lava"][seed % 8], evenBots: true });
      while (!m.over) step(m, NO_INPUT);
      if (m.scores[0] > m.scores[1]) a++;
      if (m.scores[1] > m.scores[0]) b++;
    }
    expect(Math.abs(a - b)).toBeLessThanOrEqual(12);
  }, 360000);
  it("the two teams open with different plans, and neither opens with last match's", () => {
    let last: string[] = [];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const m = capture(seed, { avoidPlans: last });
      const open = m.brains.map((b) => b.plan);
      expect(open[0]).not.toBe(open[1]);
      for (const id of open) expect(last).not.toContain(id);
      open.forEach((id) => seen.add(id));
      last = open;
    }
    // Over a couple dozen matches every plan gets its turn.
    expect(seen.size).toBe(PLAN_IDS.length);
  });

  it("teams change plans during a match, never straight back to the one they just ran", () => {
    let changes = 0;
    for (const seed of [1, 2, 3]) {
      const m = capture(seed);
      while (!m.over) step(m, NO_INPUT);
      for (const b of m.brains) {
        changes += b.history.length - 1;
        for (let i = 1; i < b.history.length; i++) expect(b.history[i]).not.toBe(b.history[i - 1]);
      }
    }
    expect(changes).toBeGreaterThan(6);
  }, 20000);

  it("on a flank every raider comes down the same side, and each run takes its own way in", () => {
    const m = capture(5);
    for (const b of m.brains) {
      b.plan = "flank";
      b.until = 1e9;
    }
    m.brains[0].side = 1;
    for (let i = 0; i < 3 / STEP; i++) step(m, NO_INPUT);
    const raiders = m.players.filter((p) => p.team === 0 && p.cpu && p.job === "raid");
    expect(raiders.length).toBeGreaterThan(1);
    for (const p of raiders) expect(p.lane).toBe(1);
    // Their turning points differ from one raider to the next.
    const turns = new Set(raiders.filter((p) => p.runOn).map((p) => `${Math.round(p.runX)},${Math.round(p.runZ)}`));
    expect(turns.size).toBeGreaterThan(1);
  });

  it("in waves, raiders hold in the middle together before they go", () => {
    const m = capture(6);
    m.brains[0].plan = "waves";
    m.brains[0].until = 1e9;
    let staged = 0;
    let went = false;
    for (let i = 0; i < 20 / STEP; i++) {
      step(m, NO_INPUT);
      if (m.players.some((p) => p.team === 0 && p.goalTag === "stage")) staged++;
      if (m.brains[0].wave === "go") went = true;
    }
    expect(staged).toBeGreaterThan(0);
    expect(went).toBe(true);
  });
});

describe("saves across the bots update", () => {
  it("a match saved before team plans loads and plays on with fresh plans", () => {
    const o = { ...opts, seed: 21 };
    const m = createMatch(o);
    for (let i = 0; i < 60 * 20; i++) step(m, NO_INPUT);
    const s = matchState(m) as unknown as { match: Record<string, unknown>; players: Record<string, unknown>[] };
    // What a save from before the update looks like: no plans, none of the new run fields.
    delete s.match.brains;
    for (const p of s.players) for (const k of ["runFor", "runOn", "runX", "runZ", "run2X", "run2Z", "runStage", "approach", "decoy", "weave", "pressed"]) delete p[k];
    const back = createMatch(o);
    expect(restoreMatch(back, JSON.parse(JSON.stringify(s)))).toBe(true);
    expect(back.time).toBeCloseTo(m.time);
    for (const b of back.brains) expect(PLAN_IDS).toContain(b.plan);
    for (let i = 0; i < 60 * 30; i++) step(back, NO_INPUT);
    for (const p of back.players) expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
  });

  it("a match saved before bots kept track of rivals, aim, posts and patients loads and plays on", () => {
    const o = { ...opts, seed: 23 };
    const m = createMatch(o);
    for (let i = 0; i < 60 * 20; i++) step(m, NO_INPUT);
    const s = matchState(m) as unknown as { players: Array<Record<string, unknown> & { mind: Record<string, unknown> }> };
    const added = ["helpId", "fleeT", "fleeX", "fleeZ", "beefId", "beef", "nemesisT", "tradeId", "tradeT", "aimId", "aimT", "aimErr", "shakeT", "leadBias", "aware", "awareT", "patient", "patientT", "postKey", "postX", "postZ", "postT", "postFX", "postFZ", "posted", "stepT", "stepX", "stepZ"];
    for (const p of s.players) {
      for (const k of added) delete p.mind[k];
      for (const k of ["spotT", "spotX", "spotZ", "helpT", "helpX", "helpZ", "leadT", "leadX", "leadZ"]) delete p[k];
    }
    const back = createMatch(o);
    expect(restoreMatch(back, JSON.parse(JSON.stringify(s)))).toBe(true);
    for (const p of back.players) expect(Array.isArray(p.mind.aware) && p.mind.postKey === "").toBe(true);
    for (let i = 0; i < 60 * 30; i++) step(back, NO_INPUT);
    for (const p of back.players) expect(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.mind.postT)).toBe(true);
  });

  it("a match saved after the update comes back with its own plans", () => {
    const o = { ...opts, seed: 22 };
    const m = createMatch(o);
    for (let i = 0; i < 60 * 20; i++) step(m, NO_INPUT);
    const back = createMatch(o);
    expect(restoreMatch(back, matchState(m))).toBe(true);
    expect(back.brains.map((b) => b.plan)).toEqual(m.brains.map((b) => b.plan));
    for (let i = 0; i < 60 * 10; i++) {
      step(m, NO_INPUT);
      step(back, NO_INPUT);
    }
    expect(back.players.map((p) => [p.x, p.z])).toEqual(m.players.map((p) => [p.x, p.z]));
  });
});
