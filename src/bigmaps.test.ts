import { describe, expect, it } from "vitest";
import { PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint } from "./codec";
import { HORDE_RING_RADIUS, NO_INPUT, createMatch, hordeRingSpot, step, tune } from "./sim";
import { CONQUEST_CAP_RADIUS, CONQUEST_MAP, DEATHMATCH_MAPS, MAPS, WORLD_HALF_X, WORLD_HALF_Z, isWater, mapFor, presetFor, surfaceHeight } from "./terrain";
import { applySnap } from "./net/snap";
import { ANIMALS } from "./animals";
import { SETUP_VERSION, checkSetup, guestMatch, hostMatch, newSetup } from "./net/match";

/** The v1.0 presets, written out so a later edit to DEATHMATCH_MAPS can't silently move the target. */
const V10 = [
  { size: 8, scale: 1.2, wide: 1, duration: 180, baseRadius: 4.2 },
  { size: 16, scale: 1.25, wide: 1.4, duration: 240, baseRadius: 5 },
  { size: 32, scale: 1.9, wide: 1.6, duration: 300, baseRadius: 6 },
  { size: 64, scale: 2.3, wide: 2.1, duration: 360, baseRadius: 7 },
];
/** Option A picked for the v1.1 objective modes (~1,100 m² of land per player on Home-type worlds). */
const V11 = [
  { size: 8, scale: 1.5, wide: 1, duration: 216 },
  { size: 16, scale: 1.8, wide: 1.4, duration: 288 },
  { size: 32, scale: 2.35, wide: 1.6, duration: 300 },
  { size: 64, scale: 2.9, wide: 2.1, duration: 360 },
];

describe("v1.1 bigger maps: mode-aware presets", () => {
  it("Team Deathmatch keeps the v1.0 islands exactly, size by size", () => {
    for (const want of V10) {
      for (const per of [want.size, want.size - 1]) {
        const got = presetFor("deathmatch", per);
        expect({ size: got.size, scale: got.scale, wide: got.wide, duration: got.duration, baseRadius: got.baseRadius }).toEqual(want);
        expect(got.bridges).toEqual(DEATHMATCH_MAPS.find((d) => d.size === want.size)!.bridges);
        expect(got.flagsPerTeam).toBe(MAPS.find((d) => d.size === want.size)!.flagsPerTeam);
      }
    }
    const m = createMatch({ seed: 1, humanAnimal: "lion", perTeam: 16, duration: 240, flagsPerTeam: 0, mode: "deathmatch", world: "home" });
    expect(m.map.scale).toBe(1.25);
    expect(m.map.wide).toBe(1.4);
  });

  it("Capture, Hoard and Playful get the option A islands, +20% time at 8 and 16, bigger pads at 32 and 64", () => {
    for (const mode of ["capture", "hoard", "playful"] as const) {
      for (const want of V11) {
        const got = presetFor(mode, want.size);
        expect({ size: got.size, scale: got.scale, wide: got.wide, duration: got.duration }).toEqual(want);
        const before = V10.find((v) => v.size === want.size)!;
        expect(got.scale).toBeGreaterThan(before.scale);
        expect(got.baseRadius).toBeGreaterThanOrEqual(before.baseRadius);
      }
    }
    expect(presetFor("capture", 8).duration).toBe(Math.round(180 * 1.2));
    expect(presetFor("capture", 16).duration).toBe(Math.round(240 * 1.2));
    expect(presetFor("capture", 32).baseRadius).toBeGreaterThan(6);
    expect(presetFor("capture", 64).baseRadius).toBeGreaterThan(7);
    const m = createMatch({ seed: 1, humanAnimal: "lion", perTeam: 8, duration: 216, flagsPerTeam: 5, mode: "capture", world: "home" });
    expect(m.map.scale).toBe(1.5);
  });

  it("Conquest keeps its own footprint; Horde picks the island by defenders, not by enemy cap", () => {
    expect(presetFor("conquest", 128)).toBe(CONQUEST_MAP);
    expect(CONQUEST_MAP.scale).toBe(2.8);
    expect(CONQUEST_MAP.wide).toBe(2.2);
    expect(presetFor("horde", 8)).toBe(mapFor(8));
    expect(presetFor("horde", 2)).toBe(mapFor(4));
    expect(presetFor("horde", 999)).toBe(mapFor(32));
    for (const enemyCap of [12, 40, 100, 500]) {
      const m = createMatch({ seed: 2, humanAnimal: "lion", perTeam: 8, duration: 600, flagsPerTeam: 1, mode: "horde", world: "home", horde: { maxWaves: 5, teamSize: 8, enemyCap } });
      expect(m.map.size, `cap ${enemyCap}`).toBe(8);
    }
  });
});

describe("v1.1 Horde ring spawn", () => {
  const hordeMatch = (teamSize: number, world = "home") =>
    createMatch({ seed: 5, humanAnimal: "lion", perTeam: teamSize, duration: 600, flagsPerTeam: 1, mode: "horde", world, horde: { maxWaves: 15, teamSize, enemyCap: 60 } });

  it("defends a flag in the middle of the island and keeps the horde's bank base to the north", () => {
    const m = hordeMatch(8);
    expect(m.bases.filter((b) => b.team === 0)).toHaveLength(1);
    expect(m.bases[0].x).toBe(0);
    expect(m.bases[0].z).toBe(0);
    expect(m.bases[1].team).toBe(1);
    expect(m.bases[1].z).toBeLessThan(0);
    expect(Math.hypot(m.flags[0].x, m.flags[0].z)).toBeLessThan(m.baseRadius + 1);
  });

  it("puts spawn spots all the way around the flag, on dry ground, inside the island", () => {
    for (const team of [4, 8, 16, 32]) {
      for (const world of ["home", "reef", "dunes", "snowpeak"]) {
        const m = hordeMatch(team, world);
        const f = m.flags[0];
        const quadrants = new Set<number>();
        const dists: number[] = [];
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          const [x, z] = hordeRingSpot(m, f.x, f.z, a);
          expect(Math.abs(x)).toBeLessThanOrEqual(WORLD_HALF_X - 6);
          expect(Math.abs(z)).toBeLessThanOrEqual(WORLD_HALF_Z - 6);
          expect(isWater(x, z), `${world} ${team} @${i}`).toBe(false);
          const d = Math.hypot(x - f.x, z - f.z);
          expect(d).toBeGreaterThan(24 * 0.5);
          expect(d).toBeLessThanOrEqual(Math.max(HORDE_RING_RADIUS, tune.hordeRingRadius) + 0.01);
          quadrants.add((x > f.x ? 1 : 0) + (z > f.z ? 2 : 0));
          dists.push(d);
        }
        expect(quadrants.size, `${world} ${team}`).toBe(4);
        // Spawns stay out on the ring, not on the shore next to the flag
        dists.sort((p, q) => p - q);
        expect(dists[Math.floor(dists.length / 2)], `${world} ${team}`).toBeGreaterThanOrEqual(tune.hordeRingMin);
      }
    }
  });

  it("a live wave arrives from every side instead of a line across the north base", () => {
    const m = hordeMatch(8);
    for (const p of m.players) if (p.team === 0) p.stun = 999;
    const f = m.flags[0];
    const was = new Map(m.players.map((p) => [p.id, p.out]));
    const spawns: Array<[number, number]> = [];
    for (let i = 0; i < 60 * 25 && spawns.length < 24; i++) {
      step(m, NO_INPUT);
      for (const p of m.players) {
        if (p.team === 1 && (was.get(p.id) ?? 0) > 9000 && p.out === 0) spawns.push([p.x, p.z]);
        was.set(p.id, p.out);
      }
    }
    expect(spawns.length).toBeGreaterThanOrEqual(8);
    const sides = new Set(spawns.map(([x, z]) => (x > f.x ? 1 : 0) + (z > f.z ? 2 : 0)));
    expect(sides.size).toBeGreaterThanOrEqual(3);
    const southOfFlag = spawns.filter(([, z]) => z > f.z).length;
    expect(southOfFlag).toBeGreaterThan(0);
    for (const [x, z] of spawns) expect(Math.hypot(x - f.x, z - f.z)).toBeGreaterThan(12);
  });
});

describe("v1.1 Horde pacing (ring spawn weakened to about today's difficulty)", () => {
  const hm = () => createMatch({ seed: 5, humanAnimal: "lion", perTeam: 8, duration: 600, flagsPerTeam: 1, mode: "horde", world: "home", horde: { maxWaves: 15, teamSize: 8, enemyCap: 40 } });

  it("holds the first wave back, so the first enemy reaches the flag in about the 27 s main takes", () => {
    expect(tune.hordeFirstDelay).toBe(15);
    const m = hm();
    for (const p of m.players) if (p.team === 0) p.stun = 999;
    let firstSpawn = -1;
    for (let i = 0; i < 60 * 20 && firstSpawn < 0; i++) {
      step(m, NO_INPUT);
      if (m.players.some((p) => p.team === 1 && p.out === 0)) firstSpawn = m.time;
    }
    expect(firstSpawn).toBeGreaterThan(tune.hordeFirstDelay);
    expect(firstSpawn).toBeLessThan(tune.hordeFirstDelay + 2);
  });

  it("wave enemies run at hordeEnemySpeed of the pace the same animal runs on a defending team", () => {
    expect(tune.hordeEnemySpeed).toBeGreaterThan(0.5);
    expect(tune.hordeEnemySpeed).toBeLessThan(0.8);
    const run = (team: 0 | 1) => {
      const m = hm();
      const p = m.players.find((q) => q.team === team && q.def.cls === "land" && q.id !== 0)!;
      for (const o of m.players) if (o.id !== p.id) o.stun = 999;
      p.cpu = false;
      p.def = ANIMALS.lion; // same animal either side
      p.out = 0;
      p.stun = 0;
      p.x = 0;
      p.z = 12;
      p.y = surfaceHeight(0, 12);
      p.onSurface = true;
      const drive = { ...NO_INPUT, dirX: 0, dirZ: -1 };
      for (let i = 0; i < 90; i++) step(m, NO_INPUT, (q) => (q.id === p.id ? drive : NO_INPUT));
      return p.speed;
    };
    const defender = run(0);
    const enemy = run(1);
    expect(defender).toBeGreaterThan(5);
    expect(enemy / defender).toBeCloseTo(tune.hordeEnemySpeed, 1);
  });
});

describe("v1.1 Conquest 5-point layout", () => {
  const conquest = (world: string) =>
    createMatch({ seed: 9, humanAnimal: "lion", perTeam: 128, duration: 900, flagsPerTeam: 0, mode: "conquest", world });

  it("adds West and East flank points at (±209 m, 0) with the widened circle, all on dry ground", () => {
    for (const world of ["timberlands", "snowpeak", "harbor"]) {
      const m = conquest(world);
      expect(m.controlFlags).toHaveLength(5);
      const [f1, c, f3, w, e] = m.controlFlags;
      expect([f1.id, c.id, f3.id, w.id, e.id]).toEqual([0, 1, 2, 3, 4]);
      expect(w.x).toBeCloseTo(-209, 0);
      expect(e.x).toBeCloseTo(209, 0);
      expect(w.z).toBe(0);
      expect(e.z).toBe(0);
      expect(f1.x).toBeCloseTo(-f3.x, 4);
      expect(f1.z).toBeCloseTo(-f3.z, 4);
      for (const cf of m.controlFlags) {
        expect(cf.capRadius).toBe(CONQUEST_CAP_RADIUS);
        // Home flags start with their team; the center and both flanks start neutral
        expect(cf.owner).toBe(cf.id === 0 ? 0 : cf.id === 2 ? 1 : -1);
        expect(isWater(cf.x, cf.z), `${world} ${cf.name}`).toBe(false);
        expect(Math.abs(cf.x) + cf.capRadius).toBeLessThan(WORLD_HALF_X);
      }
      // Circles never overlap, so one crowd can't hold two points at once
      for (let i = 0; i < 5; i++)
        for (let j = i + 1; j < 5; j++) {
          const a = m.controlFlags[i], b = m.controlFlags[j];
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.capRadius + b.capRadius);
        }
      // The flanks sit the same distance from both home flags (fair to both teams)
      expect(Math.hypot(w.x - f1.x, w.z - f1.z)).toBeCloseTo(Math.hypot(e.x - f3.x, e.z - f3.z), 3);
    }
  });

  it("bots send players to the flank points within the first minute", () => {
    const m = conquest("timberlands");
    for (const p of m.players) p.cpu = true;
    let visited = [0, 0];
    for (let i = 0; i < 60 * 60; i++) {
      step(m, NO_INPUT);
      if (i % 30 === 0) {
        visited = [visited[0] + m.controlFlags[3].capCount[0] + m.controlFlags[3].capCount[1], visited[1] + m.controlFlags[4].capCount[0] + m.controlFlags[4].capCount[1]];
      }
    }
    expect(visited[0]).toBeGreaterThan(0);
    expect(visited[1]).toBeGreaterThan(0);
  }, 130_000); // A minute of a 128v128 match with the neural bot brain.
});

describe("v1.1 codec: 5 points round-trip, older versions are refused cleanly", () => {
  it("snapshots carry all 5 points from host to guest", () => {
    const seats = [
      { team: 0 as const, slot: 0, animal: "lion", medic: false },
      { team: 1 as const, slot: 0, animal: "wolf", medic: false },
    ];
    const setup = newSetup(7, "conquest", "harbor", "medium", seats);
    expect(setup.v).toBe(SETUP_VERSION);
    expect(SETUP_VERSION).toBe(19); // 2: five-point conquest; 3: signed room links (src/net/seal.ts); 4: deltas on acked snapshots; 5: the Night Bat's bomber; 6: the Mech Frog; 7: its raised shield; 8: the Night Bat's side gun; 9: the Shark Carrier; 10: the Big Rig Duck; 11: the Dash Panther's motorcycle; 12: the Stealth Eagle; 13: its rides for teammates; 14: the Sled Penguin; 15: the Dozer Mammoth's wider wall and the slide in behind it; 16: the chase; 17: Harbor City's tide; 18: the Patrol Python; 19: the Shark Carrier's bite
    const host = hostMatch(setup);
    const guest = guestMatch(setup, 128);
    expect(guest.controlFlags.map((c) => [c.x, c.z])).toEqual(host.controlFlags.map((c) => [c.x, c.z]));
    host.controlFlags[3].owner = 0;
    host.controlFlags[3].progress = 1;
    host.controlFlags[4].owner = 1;
    host.controlFlags[4].progress = -0.4;
    host.controlFlags[4].contested = true;
    const peer = new PeerDeltaState();
    const bytes = encodeBinarySnap(host, host.players[128], peer, 1, true);
    const snap = decodeBinarySnap(bytes, null);
    expect(snap).not.toBeNull();
    applySnap(guest, snap!, snap!, 1);
    expect(guest.controlFlags[3].owner).toBe(0);
    expect(guest.controlFlags[3].progress).toBeCloseTo(1, 2);
    expect(guest.controlFlags[4].owner).toBe(1);
    expect(guest.controlFlags[4].progress).toBeCloseTo(-0.4, 2);
    expect(guest.controlFlags[4].contested).toBe(true);
    // A packet from a v1.0 host (old snapshot version byte) is dropped, not misread
    const old = bytes.slice();
    old[2] = 1;
    expect(decodeBinarySnap(old, null)).toBeNull();
  });

  it("an older online setup is rejected instead of building a mismatched island", () => {
    const setup = newSetup(7, "capture", "home", "medium", [{ team: 0, slot: 0, animal: "lion", medic: false }]);
    hostMatch(setup); // fills in the CPU animals the way a real host does before sending
    expect(checkSetup(JSON.parse(JSON.stringify(setup)))).not.toBeNull();
    expect(checkSetup({ ...setup, v: 1 })).toBeNull();
    expect(checkSetup({ ...setup, v: 2 })).toBeNull();
  });

  it("checkpoints keep all 5 points; a v1.0 save decodes to null so the game starts fresh", () => {
    const make = () => createMatch({ seed: 4, humanAnimal: "lion", perTeam: 128, duration: 900, flagsPerTeam: 0, mode: "conquest", map: CONQUEST_MAP, world: "snowpeak", difficulty: "medium" });
    const m = make();
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    m.controlFlags[3].owner = 1;
    m.controlFlags[3].progress = -1;
    m.controlFlags[4].owner = 0;
    m.controlFlags[4].progress = 0.6;
    const bytes = encodeCheckpoint(m, {
      at: Date.now(),
      setup: { animal: "lion", per: 128, mode: "conquest", world: "snowpeak", medic: false, difficulty: "medium" },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    });
    const dec = decodeCheckpoint(bytes);
    expect(dec).not.toBeNull();
    const back = make();
    expect(dec!.apply(back)).toBe(true);
    expect(back.controlFlags).toHaveLength(5);
    expect(back.controlFlags[3].owner).toBe(1);
    expect(back.controlFlags[4].owner).toBe(0);
    expect(back.controlFlags[4].progress).toBeCloseTo(0.6, 2);

    const old = bytes.slice();
    old[2] = 2; // v1.0 checkpoint version
    expect(() => decodeCheckpoint(old)).not.toThrow();
    expect(decodeCheckpoint(old)).toBeNull();
  });
});
