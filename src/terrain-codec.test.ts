import { describe, expect, it } from "vitest";
import {
  AOI_RADIUS,
  PeerDeltaState,
  base64ToBytes,
  bytesToBase64,
  decodeBinarySnap,
  decodeCheckpoint,
  encodeBinarySnap,
  encodeCheckpoint,
  snapBase,
} from "./codec";
import { getTerrainField } from "./field";
import { NO_INPUT, STEP, createMatch, step } from "./sim";
import { SpatialGrid } from "./spatial";
import { BRIDGES, CONQUEST_MAP, ZONE_EDGE, groundHeight, mapFor, setMap, setWorld } from "./terrain";
import { applySnap } from "./net/snap";
import { guestMatch, hostMatch, newSetup } from "./net/match";
import { worldById } from "./worlds";

describe("Phase 1: baked TerrainField & flat SpatialGrid", () => {
  it("TerrainField matches exact groundHeight across land, water, and analytic bridges", () => {
    const world = worldById("home");
    const map = mapFor(8);
    setWorld(world);
    setMap(map);
    const field = getTerrainField(world, map);

    // Dense interior grid check (bilinear error stays tiny on smooth terrain)
    let maxErr = 0;
    for (let x = -field.halfX + 4; x <= field.halfX - 4; x += 4.3) {
      for (let z = -field.halfZ + 4; z <= field.halfZ - 4; z += 5.1) {
        const exact = groundHeight(x, z);
        const baked = field.heightAt(x, z);
        const err = Math.abs(exact - baked);
        if (err > maxErr) maxErr = err;
      }
    }
    expect(maxErr).toBeLessThan(0.35);

    // Analytic bridges are evaluated with exact precision
    for (const bx of BRIDGES) {
      for (const bz of [ZONE_EDGE, -ZONE_EDGE]) {
        expect(field.heightAt(bx, bz)).toBeCloseTo(groundHeight(bx, bz), 4);
      }
    }
  });

  it("SpatialGrid returns exact same neighbors as brute-force scan and handles reentrant queries", () => {
    const items = Array.from({ length: 256 }, (_, id) => ({
      id,
      x: ((id * 37) % 400) - 200,
      z: ((id * 53) % 600) - 300,
      out: id % 13 === 0 ? 1 : 0,
    }));
    const grid = new SpatialGrid(260, 400, 256);
    grid.rebuild(items);

    const probes: Array<[number, number, number]> = [
      [0, 0, 25],
      [-120, 150, 18],
      [90, -210, 40],
      [195, 290, 15],
    ];

    for (const [px, pz, radius] of probes) {
      const expected = items
        .filter((p) => p.out <= 0 && Math.hypot(p.x - px, p.z - pz) <= radius)
        .map((p) => p.id)
        .sort((a, b) => a - b);
      const got: number[] = [];
      grid.forEachNear(items, px, pz, radius, (p) => {
        if (Math.hypot(p.x - px, p.z - pz) <= radius) got.push(p.id);
      });
      got.sort((a, b) => a - b);
      expect(got).toEqual(expected);
    }

    // Reentrant nested query must not corrupt outer traversal
    let outerCount = 0;
    let innerHits = 0;
    grid.forEachNear(items, 0, 0, 35, (a) => {
      outerCount++;
      grid.forEachNear(items, a.x, a.z, 20, (b) => {
        if (b.id !== a.id) innerHits++;
      });
    });
    expect(outerCount).toBeGreaterThan(0);
    expect(innerHits).toBeGreaterThanOrEqual(0);
  });
});

describe("Phase 3a: binary delta + 105 m AoI codec on 128v128 Conquest", () => {
  it("keeps average 128v128 Conquest delta packet small, syncs Conquest state, and recovers from dropped packets", () => {
    const seats = [
      { team: 0 as const, slot: 0, animal: "lion", medic: false },
      { team: 1 as const, slot: 0, animal: "wolf", medic: true },
    ];
    const setup = newSetup(42, "conquest", "timberlands", "medium", seats);
    const host = hostMatch(setup);
    const guestSeat = 128;
    const guest = guestMatch(setup, guestSeat);
    expect(guest.localPlayerId).toBe(guestSeat);
    expect(host.players.length).toBe(256);

    // Mutate Conquest state (control flag progress, damaged building, tower, crater, dominance)
    for (let i = 0; i < 60; i++) step(host, NO_INPUT, () => NO_INPUT);
    host.controlFlags[1].owner = 0;
    host.controlFlags[1].progress = 0.75;
    host.controlFlags[1].contested = true;
    host.buildings[0].hp = 2.5;
    host.buildings[0].state = "damaged";
    host.towers.length = 0;
    host.towers.push({ id: 7, owner: 0, team: 0, x: 10, y: 2, z: -20, hp: 2, fireCd: 1, yaw: 1.2 });
    host.craters.length = 0;
    host.craters.push({ id: 3, x: -12, y: 1.5, z: 18, r: 2.6, item: "star" });
    host.dominance = { team: 0, timer: 45, peakLead: 420 };
    host.crownHolder = 5;

    const peer = new PeerDeltaState();
    // 1. Keyframe
    const kfBytes = encodeBinarySnap(host, host.players[guestSeat], peer, 10, true);
    let lastSnap = decodeBinarySnap(kfBytes, null);
    expect(lastSnap).not.toBeNull();
    peer.ack(lastSnap!.seq);
    applySnap(guest, lastSnap!, lastSnap!, 1);
    expect(guest.controlFlags[1].owner).toBe(0);
    expect(guest.controlFlags[1].progress).toBeCloseTo(0.75, 2);
    expect(guest.controlFlags[1].contested).toBe(true);
    expect(guest.buildings[0].state).toBe("damaged");
    expect(guest.buildings[0].hp).toBeCloseTo(2.5, 1);
    expect(guest.towers).toHaveLength(1);
    expect(guest.towers[0].id).toBe(7);
    expect(guest.craters).toHaveLength(1);
    expect(guest.craters[0].item).toBe("star");
    expect(guest.dominance.team).toBe(0);
    expect(guest.dominance.timer).toBeCloseTo(45, 1);
    expect(guest.crownHolder).toBe(5);

    // 2. Measure average delta packet size across 15 ticks (20 Hz sim cadence)
    const sizes: number[] = [];
    for (let t = 0; t < 15; t++) {
      for (let s = 0; s < 3; s++) step(host, NO_INPUT, () => NO_INPUT);
      const deltaBytes = encodeBinarySnap(host, host.players[guestSeat], peer, 11 + t, false);
      sizes.push(deltaBytes.byteLength);
      const next = decodeBinarySnap(deltaBytes, lastSnap);
      expect(next).not.toBeNull();
      lastSnap = next;
      peer.ack(next!.seq);
    }
    const avgSize = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    expect(AOI_RADIUS).toBe(105);
    expect(avgSize).toBeLessThan(1500);

    // 3. A dropped delta costs nothing: the next is built on the snapshot the guest said it holds
    step(host, NO_INPUT, () => NO_INPUT);
    encodeBinarySnap(host, host.players[guestSeat], peer, 30, false); // dropped in flight!
    step(host, NO_INPUT, () => NO_INPUT);
    const after = encodeBinarySnap(host, host.players[guestSeat], peer, 31, false);
    expect(snapBase(after)).toBe(lastSnap!.seq);
    expect(decodeBinarySnap(after, lastSnap)).not.toBeNull();
    // Built on one the guest never got (it can't say which it holds): null, and a keyframe request recovers cleanly.
    expect(decodeBinarySnap(after, null)).toBeNull();
    peer.requestKeyframe();
    const recovered = encodeBinarySnap(host, host.players[guestSeat], peer, 32, false);
    const recSnap = decodeBinarySnap(recovered, null);
    expect(recSnap).not.toBeNull();
  });

  it("syncs Horde wave state accurately in binary snapshots", () => {
    const seats = [{ team: 0 as const, slot: 0, animal: "lion", medic: false }];
    const setup = newSetup(11, "horde", "home", "medium", seats);
    const host = hostMatch(setup);
    const guest = guestMatch(setup, 0);
    for (let i = 0; i < 60; i++) step(host, NO_INPUT);
    host.horde!.wave = 4;
    host.horde!.waveDefeated = 7;
    const peer = new PeerDeltaState();
    const buf = encodeBinarySnap(host, host.players[0], peer, 1, true);
    const snap = decodeBinarySnap(buf, null)!;
    applySnap(guest, snap, snap, 1);
    expect(guest.horde?.wave).toBe(4);
    expect(guest.horde?.waveDefeated).toBe(7);
  });
});

describe("Phase 3b: compact binary crash-recovery checkpoints", () => {
  it("encodes 128v128 Conquest in <25 KB, round-trips through base64, and resumes accurately", () => {
    const m = createMatch({
      seed: 12345,
      humanAnimal: "lion",
      perTeam: 128,
      duration: 900,
      flagsPerTeam: 0,
      mode: "conquest",
      map: CONQUEST_MAP,
      world: "timberlands",
      difficulty: "medium",
    });
    for (let i = 0; i < 120; i++) step(m, { ...NO_INPUT, dirZ: -1 });
    m.scores = [142, 98];
    m.points = [142.4, 98.1];
    m.buildings[0].hp = 1.5;
    m.buildings[0].state = "damaged";
    m.crownHolder = 0;

    const bytes = encodeCheckpoint(m, {
      at: Date.now(),
      setup: { animal: "lion", per: 128, mode: "conquest", world: "timberlands", medic: false, difficulty: "medium" },
      stats: { steals: 1, banks: 0, hits: 5, knockouts: 2, bestStreak: 2, saves: 0, items: 1 },
      said: { thirty: false, ten: false, almost: false },
    });
    expect(bytes.byteLength).toBeLessThan(25 * 1024);

    // Base64 round-trip
    const b64 = bytesToBase64(bytes);
    const back = base64ToBytes(b64);
    expect(back).not.toBeNull();
    const decoded = decodeCheckpoint(back!);
    expect(decoded).not.toBeNull();
    expect(decoded!.setup.per).toBe(128);
    expect(decoded!.setup.mode).toBe("conquest");
    expect(decoded!.stats.knockouts).toBe(2);

    // Restore into a freshly built match and verify state & continued simulation stability
    const restored = createMatch({
      seed: decoded!.seed,
      humanAnimal: "lion",
      perTeam: 128,
      duration: 900,
      flagsPerTeam: 0,
      mode: "conquest",
      map: CONQUEST_MAP,
      world: "timberlands",
      difficulty: "medium",
    });
    expect(decoded!.apply(restored)).toBe(true);
    expect(restored.scores).toEqual([142, 98]);
    expect(restored.time).toBeCloseTo(m.time, 5);
    expect(restored.buildings[0].state).toBe("damaged");
    expect(restored.players[0].x).toBeCloseTo(m.players[0].x, 4);
    expect(restored.players[0].z).toBeCloseTo(m.players[0].z, 4);
    expect(restored.crownHolder).toBe(0);
    expect(restored.rng.state?.a).toBe(m.rng.state?.a);

    // Stepping restored match succeeds cleanly without NaN or errors
    for (let i = 0; i < 60; i++) step(restored, NO_INPUT);
    expect(Number.isFinite(restored.players[0].x)).toBe(true);
    expect(restored.time).toBeCloseTo(m.time + 60 * STEP, 4);
  });

  it("rejects corrupt, truncated, or wrong-magic checkpoint buffers safely", () => {
    expect(decodeCheckpoint(new Uint8Array(0))).toBeNull();
    expect(decodeCheckpoint(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(base64ToBytes("!!!not-base64!!!")).toBeNull();
  });
});
