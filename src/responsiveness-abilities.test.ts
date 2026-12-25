/**
 * Comprehensive unit test suite for Flag Pop v1.0 & Perceived Latency ("Responsiveness") overhaul:
 * - Part A: Responsiveness presets (off / snappy / max), ActionBuffer, SpeculativeDedup,
 *   applyStickDeadzone, SnapBuffer adaptive EWMA jitter smoothing, grounded ledge coyoteTime,
 *   and InputSender/InputQueue 10-element bomb edge replication.
 * - Part B (Flag Pop v1.0 Update Note items 1–8):
 *   1. Lion's Roar (30s cd, 3s stun, 1.5x 2s buff to Lion + teammates, never stuns teammates).
 *   2. Glide Fish over-water Dive (2x -> 1x wind-down over 7s, water-only) & 3 Mini-Fish Escort
 *      (1 HP each, orbiting, 0.5-dmg homing mini rockets every 5s, fall away when hit, 30s / 90s cd).
 *   3. Axolotl exclusive medic (no other animal can be medic, plants respawn flags, Conquest revives),
 *      Mercy-style lock-on heal beam (1 HP / 1.6s, optimal 4-8u, hard cutoff 10u, teammate switching,
 *      teammates-only), Healing Flag (16u radius, 1 HP/s, 2s shield then 3 hits, 10s / 90s cd),
 *      Heal Cluster Bomb (11s cd, 0.5-HP enemy blast, splits into 3x 1-HP pickups usable by teammates
 *      AND Axolotl), while other flyers (Eagle, Bat) keep their normal bombs.
 *   4. Kill-leader crown KO payoff (4s speed boost + faster firing, stacking with 0.5 kill heal).
 *   5. Sea-creature shore-exit navigation (leaves water cleanly for land objectives without bobbing;
 *      keeps 2x land-speed floor and timed hop-tap boosts for Goldfish).
 *   6. Rainy-round lightning (ground-targeted, does NOT lock onto players, keeps crater/item/1-HP hit)
 *      vs untouched Storm Spire strikes.
 *   7. Binary delta snapshot & checkpoint round-trips preserving v1.0 state + <1.2 KB 128v128 deltas.
 */
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_IDS, isMedicAnimal } from "./animals";
import {
  type CheckpointMeta,
  PeerDeltaState,
  decodeBinarySnap,
  decodeCheckpoint,
  encodeBinarySnap,
  encodeCheckpoint,
} from "./codec";
import { ActionBuffer, RESPONSIVENESS_OPTIONS, SpeculativeDedup, applyStickDeadzone, latencyProfile } from "./latency";
import { SnapBuffer } from "./net/client";
import { InputQueue, InputSender } from "./net/inputs";
import { HFN, HPN, MFN, type Snap, applyMe, applySnap } from "./net/snap";
import { type Match, NO_INPUT, STEP, createMatch, setAnimal, step, tune } from "./sim";
import { CONQUEST_CAP_RADIUS, isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

const stepSolo = (m: Match, human: Parameters<typeof step>[1] = NO_INPUT) => step(m, human, () => NO_INPUT);

function place(p: P, x: number, z: number): void {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.vy = 0;
  p.speed = 0;
  p.sx = 0;
  p.sz = 0;
  p.kx = 0;
  p.kz = 0;
  p.onSurface = p.def.cls !== "air";
  p.shieldT = 0;
}

function quietMatch(opts: Partial<Parameters<typeof createMatch>[0]> = {}): Match {
  const m = createMatch({
    seed: 11,
    humanAnimal: "lion",
    perTeam: 5,
    duration: 300,
    flagsPerTeam: 1,
    mode: "capture",
    world: "home",
    ...opts,
  });
  for (const p of m.players) {
    if (p.id !== 0) {
      p.cpu = false;
      p.stun = 999;
      place(p, p.team === 0 ? -40 : 40, p.team === 0 ? 55 : -55);
    }
  }
  m.players[0].shieldT = 0;
  return m;
}

function findWaterPoint(): [number, number] {
  for (let z = -40; z <= 40; z += 1) {
    for (let x = -25; x <= 25; x += 1) {
      if (isWater(x, z) && isWater(x + 2, z) && isWater(x - 2, z) && isWater(x, z + 2) && isWater(x, z - 2)) {
        return [x, z];
      }
    }
  }
  throw new Error("expected water point on home world");
}

function findDryPoint(): [number, number] {
  for (let z = -50; z <= 50; z += 2) {
    for (let x = -25; x <= 25; x += 2) {
      if (!isWater(x, z) && !isWater(x + 3, z) && !isWater(x - 3, z) && !isWater(x, z + 3) && !isWater(x, z - 3)) {
        return [x, z];
      }
    }
  }
  throw new Error("expected dry point on home world");
}

describe("Part A: Perceived latency reduction (Responsiveness)", () => {
  it("exposes ordered presets with monotonic responsiveness parameters and zero fairness changes", () => {
    expect(RESPONSIVENESS_OPTIONS).toEqual(["off", "snappy", "max"]);
    const off = latencyProfile("off", false);
    const snappy = latencyProfile("snappy", false);
    const max = latencyProfile("max", false);
    expect(off.jumpBuffer).toBe(0);
    expect(off.coyoteTime).toBe(0);
    expect(off.instantFlush).toBe(false);
    expect(off.speculativeFx).toBe(false);
    expect(off.adaptiveInterp).toBe(false);
    expect(snappy.stickDeadzone).toBeLessThan(off.stickDeadzone);
    expect(max.stickDeadzone).toBeLessThan(snappy.stickDeadzone);
    expect(snappy.jumpBuffer).toBeGreaterThan(0);
    expect(max.jumpBuffer).toBeGreaterThanOrEqual(snappy.jumpBuffer);
    expect(snappy.camFollowRate).toBeGreaterThan(off.camFollowRate);
    expect(max.camFollowRate).toBeGreaterThan(snappy.camFollowRate);
    expect(max.fixDecay).toBeGreaterThan(snappy.fixDecay);
    expect(snappy.interpFloor).toBeLessThan(off.interpFloor);
    expect(max.interpFloor).toBeLessThan(snappy.interpFloor);
    // Relayed links maintain safe higher floors than direct links.
    expect(latencyProfile("snappy", true).interpFloor).toBeGreaterThan(snappy.interpFloor);
  });

  it("applyStickDeadzone suppresses noise inside deadzone and rescales smoothly outside", () => {
    expect(applyStickDeadzone(2, 0, 50, 0.12)).toEqual([0, 0]);
    const [xHalf, yHalf] = applyStickDeadzone(28, 0, 50, 0.12);
    expect(xHalf).toBeGreaterThan(0.45);
    expect(xHalf).toBeLessThan(0.55);
    expect(yHalf).toBe(0);
    const [xFull, yFull] = applyStickDeadzone(100, 0, 50, 0.06);
    expect(xFull).toBeCloseTo(1, 5);
    expect(yFull).toBe(0);
  });

  it("ActionBuffer retains edge presses until consumed or expired without double-firing", () => {
    const buf = new ActionBuffer();
    buf.record("jump", 0.11);
    buf.tick(0.05);
    expect(buf.has("jump")).toBe(true);
    expect(buf.consume("jump")).toBe(true);
    expect(buf.consume("jump")).toBe(false);
    buf.record("bomb", 0.08);
    buf.tick(0.1);
    expect(buf.has("bomb")).toBe(false);
  });

  it("SpeculativeDedup suppresses echoed host events within TTL and expires cleanly", () => {
    const dedup = new SpeculativeDedup();
    dedup.record("throw", 10.0, 0.4);
    expect(dedup.consume("throw", 10.2)).toBe(true);
    expect(dedup.consume("throw", 10.25)).toBe(false);
    dedup.record("jump", 11.0, 0.3);
    expect(dedup.consume("jump", 11.5)).toBe(false);
  });

  it("SnapBuffer adapts interpolation delay to EWMA jitter in snappy/max while staying static in off", () => {
    const fakeSnap = (t: number): Snap => ({
      t,
      tl: 200,
      sc: [0, 0],
      pt: [0, 0],
      ot: 0,
      ov: 0,
      w: [0, 0],
      P: [],
      F: [],
      X: [],
      R: [],
      S: [],
      K: [],
    });
    const staticBuf = new SnapBuffer();
    staticBuf.setProfile("off", false);
    const adaptiveBuf = new SnapBuffer();
    adaptiveBuf.setProfile("snappy", false);
    const initialDelay = adaptiveBuf.delay;
    let wall = 10;
    for (let i = 0; i < 30; i++) {
      // Steady 50ms packets
      wall += 0.05;
      staticBuf.push(fakeSnap(i * 0.05), wall);
      adaptiveBuf.push(fakeSnap(i * 0.05), wall);
    }
    expect(staticBuf.delay).toBeCloseTo(0.1, 4);
    expect(adaptiveBuf.delay).toBeLessThan(initialDelay);
    const calmDelay = adaptiveBuf.delay;
    // Inject jitter spikes
    for (let i = 30; i < 45; i++) {
      wall += i % 2 === 0 ? 0.12 : 0.01;
      adaptiveBuf.push(fakeSnap(i * 0.05), wall);
    }
    expect(adaptiveBuf.delay).toBeGreaterThan(calmDelay);
  });

  it("grounded ledge coyoteTime allows a jump just after stepping off a ledge without enabling double-jump", () => {
    const m = quietMatch({ humanAnimal: "lion" });
    const me = m.players[0];
    const [dx, dz] = findDryPoint();
    place(me, dx, dz);
    me.onSurface = true;
    // Prime coyote timer on surface, then drop into air as if stepping off a ledge.
    step(m, { ...NO_INPUT, coyoteTime: 0.1 });
    me.onSurface = false;
    me.y += 1.5;
    me.vy = -1;
    // Wait 3 frames (~0.05s < 0.1s), then jump -> succeeds via coyote grace.
    for (let i = 0; i < 3; i++) step(m, { ...NO_INPUT, coyoteTime: 0.1 });
    step(m, { ...NO_INPUT, jump: true, coyoteTime: 0.1 });
    expect(me.vy).toBeGreaterThan(5);
    // Attempting another jump mid-air after release must NOT double-jump.
    step(m, { ...NO_INPUT, jump: false, coyoteTime: 0.1 });
    me.vy = -2;
    step(m, { ...NO_INPUT, jump: true, coyoteTime: 0.1 });
    expect(me.vy).toBeLessThan(0);
  });

  it("InputSender and InputQueue replicate the bomb edge counter cleanly across 10-element frames", () => {
    const sender = new InputSender();
    const queue = new InputQueue();
    sender.add({ ...NO_INPUT, bomb: true });
    sender.add({ ...NO_INPUT, bomb: false });
    queue.push(sender.frames());
    const first = queue.next();
    const second = queue.next();
    expect(first.bomb).toBe(true);
    expect(second.bomb).toBe(false);
  });
});

describe("Part B: Flag Pop v1.0 Update Note", () => {
  it("1. Lion's Roar has 30s cooldown, 3s enemy stun, 1.5x 2s buff to Lion + teammates, and never stuns teammates", () => {
    expect(tune.roarCooldown).toBe(30);
    expect(tune.roarStunTime).toBe(3);
    expect(tune.roarBuffMult).toBe(1.5);
    expect(tune.roarBuffTime).toBe(2);
    const m = quietMatch({ humanAnimal: "lion" });
    const lion = m.players[0];
    const mate = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    const foe = m.players.find((p) => p.team === 1)!;
    mate.stun = 0;
    foe.stun = 0;
    const [x, z] = findDryPoint();
    place(lion, x, z);
    place(mate, x + 5, z);
    place(foe, x - 5, z);
    stepSolo(m, { ...NO_INPUT, special: true });
    expect(lion.specialCd).toBeCloseTo(30, 0);
    expect(foe.stun).toBeGreaterThan(2.5);
    expect(mate.stun).toBe(0);
    expect(lion.buffT).toBeCloseTo(2, 1);
    expect(mate.buffT).toBeCloseTo(2, 1);
  });

  it("2. Glide Fish over-water Dive boosts speed 2x winding down over 7s and only activates over water", () => {
    expect(tune.glideDiveDuration).toBe(7);
    const m = quietMatch({ humanAnimal: "flyfish" });
    const me = m.players[0];
    const [dx, dz] = findDryPoint();
    place(me, dx, dz);
    me.y = surfaceHeight(dx, dz) + tune.flyHeight;
    // Over dry land: Jump does NOT trigger glideDiveT
    step(m, { ...NO_INPUT, jump: true });
    expect(me.glideDiveT).toBe(0);
    step(m, NO_INPUT);
    // Over water: Jump triggers 7s water Dive boost (2x speed winding down to 1x)
    const [wx, wz] = findWaterPoint();
    place(me, wx, wz);
    me.y = surfaceHeight(wx, wz) + tune.flyHeight;
    step(m, { ...NO_INPUT, jump: true, dirX: 0, dirZ: 1 });
    expect(me.glideDiveT).toBeCloseTo(7, 1);
    // Hold the fish over the same water while it speeds up (the bigger v1.1 maps would otherwise carry it off the
    // small pond the finder picks before the 0.75s check).
    for (let i = 0; i < 45; i++) {
      me.x = wx;
      me.z = wz;
      step(m, { ...NO_INPUT, dirX: 0, dirZ: 1 });
    }
    const earlySpeed = me.speed;
    expect(earlySpeed).toBeGreaterThan(me.def.airSpeed * 1.45);
    // Keep positioned over water and verify speed winds down over 7s back to normal
    for (let i = 0; i < Math.ceil(6.5 / STEP); i++) {
      me.x = wx;
      me.z = wz;
      step(m, { ...NO_INPUT, dirX: 0, dirZ: 1 });
    }
    expect(me.glideDiveT).toBe(0);
    expect(me.speed).toBeLessThan(earlySpeed);
    expect(me.speed).toBeCloseTo(me.def.airSpeed, 0);
  });

  it("2b. Glide Fish Special summons 3 orbiting 1-HP mini fish firing 0.5-dmg homing mini rockets every 5s and falling away when hit", () => {
    expect(tune.escortCount).toBe(3);
    expect(tune.escortHp).toBe(1);
    expect(tune.escortDuration).toBe(30);
    expect(tune.escortCooldown).toBe(90);
    expect(tune.escortFireInterval).toBe(5);
    expect(tune.escortRocketDamage).toBe(0.5);
    const m = quietMatch({ humanAnimal: "flyfish" });
    const me = m.players[0];
    const foe = m.players.find((p) => p.team === 1)!;
    foe.stun = 0;
    const [x, z] = findDryPoint();
    place(me, x, z);
    me.y = surfaceHeight(x, z) + tune.flyHeight;
    place(foe, x, z + 14);
    stepSolo(m, { ...NO_INPUT, special: true });
    expect(me.specialCd).toBeCloseTo(90, 0);
    const squad = m.miniFish.filter((mf) => mf.owner === me.id);
    expect(squad.length).toBe(3);
    for (const mf of squad) {
      expect(mf.hp).toBe(1);
      expect(mf.life).toBeCloseTo(30, 0);
      expect(Math.hypot(mf.x - me.x, mf.z - me.z)).toBeLessThan(4);
    }
    // Wait ~5.5s for mini fish to fire homing 0.5-dmg rockets at foe
    let fired = 0;
    for (let i = 0; i < Math.ceil(5.6 / STEP); i++) {
      me.x = x;
      me.z = z;
      stepSolo(m, NO_INPUT);
      fired += m.events.filter((e) => e.kind === "escortFire").length;
    }
    expect(fired).toBeGreaterThanOrEqual(3);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    // An enemy projectile hitting a mini fish destroys it so they fall away one by one
    const targetFish = m.miniFish[0];
    const beforeCount = m.miniFish.length;
    m.fires.push({
      id: m.nextFireId++,
      owner: foe.id,
      team: foe.team,
      x: targetFish.x,
      y: targetFish.y,
      z: targetFish.z,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      bomb: false,
      skidding: false,
      homing: -1,
      style: "pellet",
      damage: 1,
    });
    stepSolo(m, NO_INPUT);
    expect(m.miniFish.length).toBe(beforeCount - 1);
  });

  it("3. Axolotl is the ONLY medic in the game; other animals lose medic role and Eagle/Bat keep normal bombs", () => {
    expect(isMedicAnimal("axolotl")).toBe(true);
    for (const id of ANIMAL_IDS) {
      if (id !== "axolotl") expect(isMedicAnimal(id)).toBe(false);
    }
    // Trying to force humanMedic: true on a non-Axolotl is rejected
    const lionMatch = quietMatch({ humanAnimal: "lion", humanMedic: true });
    expect(lionMatch.players[0].medic).toBe(false);
    for (const p of lionMatch.players) {
      expect(p.medic).toBe(p.def.id === "axolotl");
    }
    // Picking Axolotl automatically grants medic role & respawn flag planting
    const axoMatch = quietMatch({ humanAnimal: "axolotl", humanMedic: false });
    expect(axoMatch.players[0].medic).toBe(true);
    const [x, z] = findDryPoint();
    place(axoMatch.players[0], x, z);
    step(axoMatch, { ...NO_INPUT, plant: true });
    expect(axoMatch.respawns.length).toBe(1);
    // Bat & Eagle keep their standard flyer bombs
    for (const flyerId of ["eagle", "bat"] as const) {
      const fm = quietMatch({ humanAnimal: flyerId });
      place(fm.players[0], x, z);
      fm.players[0].y = surfaceHeight(x, z) + tune.flyHeight;
      step(fm, { ...NO_INPUT, jump: true });
      expect(fm.fires.some((f) => f.owner === 0 && f.bomb && !f.healCluster)).toBe(true);
    }
  });

  it("3b. Axolotl heal beam: hold to tether the nearest teammate, 1 HP / 1.6s, breaks on release or past 10u, teammates-only", () => {
    const m = quietMatch({ humanAnimal: "axolotl" });
    const axo = m.players[0];
    const allies = m.players.filter((p) => p.team === 0 && p.id !== 0);
    const foe = m.players.find((p) => p.team === 1)!;
    const near = allies[0];
    const far = allies[1];
    // (On their feet, whoever the line up drew: a Shark Carrier would be out at sea.)
    setAnimal(near, "lion");
    setAnimal(far, "lion");
    near.stun = 0;
    far.stun = 0;
    foe.stun = 0;
    const [x, z] = findDryPoint();
    const hold = (n: number, jump: boolean) => {
      for (let i = 0; i < n; i++) {
        axo.x = x;
        axo.z = z;
        step(m, { ...NO_INPUT, jump });
      }
    };
    place(axo, x, z);
    axo.y = surfaceHeight(x, z) + tune.flyHeight;
    axo.hp = 1;
    axo.healCd = 99;
    place(foe, x + 2, z); // an enemy is closest, but the beam only takes teammates
    place(near, x + 6, z); // optimal 4-8u
    near.hp = 1;
    near.healCd = 99;
    place(far, x - 7.5, z);
    far.hp = 1;
    far.healCd = 99;
    // Holding the button reaches for the nearest teammate, not the enemy.
    hold(1, true);
    expect(axo.healTarget).toBe(near.id);
    // It stays on them while held, even when the other teammate comes closer.
    far.x = x - 3;
    const startHp = near.hp;
    hold(Math.ceil(1.7 / STEP), true);
    expect(axo.healTarget).toBe(near.id);
    expect(near.hp).toBeCloseTo(startHp + 1, 1);
    expect(axo.hp).toBe(1);
    // Letting go breaks the beam, and nobody heals.
    hold(1, false);
    expect(axo.healTarget).toBe(-1);
    const farHp = far.hp;
    hold(Math.ceil(2 / STEP), false);
    expect(far.hp).toBe(farHp);
    // Holding again grabs whoever is nearest now.
    hold(1, true);
    expect(axo.healTarget).toBe(far.id);
    // Past the 10u cutoff it breaks, even while held, and reaches for the nearest teammate in range.
    far.x = x - 13;
    near.x = x + 30;
    hold(1, true);
    expect(axo.healTarget).toBe(-1);
    // A teammate just inside the cutoff, but outside grab range, isn't grabbed: no flicker at the edge.
    far.x = x - (tune.healBeamGrab + tune.healBeamMax) / 2;
    hold(1, true);
    expect(axo.healTarget).toBe(-1);
    far.x = x - 5;
    hold(1, true);
    expect(axo.healTarget).toBe(far.id);
    far.x = x - (tune.healBeamGrab + tune.healBeamMax) / 2;
    hold(1, true);
    expect(axo.healTarget).toBe(far.id);
  });

  it("3c. Axolotl Special Healing Flag has 16u radius, heals 1 HP/s, invuln 2s then breaks in 3 hits, 10s life, 90s cd", () => {
    // v1.0 spec: 16u, the size the Conquest circles were then. v1.1 widened the Conquest circles for 5 points and
    // 256 animals; the healing flag keeps its own 16u.
    expect(tune.healFlagRadius).toBe(16);
    expect(CONQUEST_CAP_RADIUS).toBeGreaterThan(tune.healFlagRadius);
    expect(tune.healFlagShield).toBe(2);
    expect(tune.healFlagHits).toBe(3);
    expect(tune.healFlagDuration).toBe(10);
    expect(tune.healFlagCooldown).toBe(90);
    const m = quietMatch({ humanAnimal: "axolotl" });
    const axo = m.players[0];
    const ally = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    const foe = m.players.find((p) => p.team === 1)!;
    ally.stun = 0;
    foe.stun = 0;
    const [x, z] = findDryPoint();
    place(axo, x, z);
    place(ally, x + 10, z); // inside 16u circle
    ally.hp = 1;
    ally.healCd = 99;
    stepSolo(m, { ...NO_INPUT, special: true });
    expect(axo.specialCd).toBeCloseTo(90, 0);
    expect(m.healFlags.length).toBe(1);
    const hf = m.healFlags[0];
    expect(hf.shieldT).toBeCloseTo(2, 1);
    expect(hf.hitsLeft).toBe(3);
    // Hit during 2s shield is ignored
    m.fires.push({
      id: m.nextFireId++,
      owner: foe.id,
      team: foe.team,
      x: hf.x,
      y: hf.y + 0.5,
      z: hf.z,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      bomb: false,
      skidding: false,
      homing: -1,
      style: "pellet",
      damage: 1,
    });
    stepSolo(m, NO_INPUT);
    expect(m.healFlags.length).toBe(1);
    expect(m.healFlags[0].hitsLeft).toBe(3);
    // Advance 2.1s -> ally healed by ~2 HP and shield expires
    for (let i = 0; i < Math.ceil(2.1 / STEP); i++) stepSolo(m, NO_INPUT);
    expect(ally.hp).toBeGreaterThan(2.5);
    expect(m.healFlags[0].shieldT).toBe(0);
    // 3 hits after shield break the Healing Flag
    for (let h = 0; h < 3; h++) {
      m.fires.push({
        id: m.nextFireId++,
        owner: foe.id,
        team: foe.team,
        x: hf.x,
        y: hf.y + 0.5,
        z: hf.z,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 1,
        bomb: false,
        skidding: false,
        homing: -1,
        style: "pellet",
        damage: 1,
      });
      stepSolo(m, NO_INPUT);
    }
    expect(m.healFlags.length).toBe(0);
  });

  it("3d. Axolotl Heal Cluster Bomb has 11s cd, deals 0.5 HP to enemies, splits into 3x 1-HP pickups usable by Axolotl too", () => {
    expect(tune.healBombCooldown).toBe(11);
    expect(tune.healBombBlastDamage).toBe(0.5);
    expect(tune.healPickupCount).toBe(3);
    expect(tune.healPickupAmount).toBe(1);
    const m = quietMatch({ humanAnimal: "axolotl" });
    const axo = m.players[0];
    const foe = m.players.find((p) => p.team === 1 && p.def.cls === "land") ?? m.players.find((p) => p.team === 1)!;
    setAnimal(foe, "lion");
    foe.stun = 0;
    const [x, z] = findDryPoint();
    place(axo, x, z);
    axo.y = surfaceHeight(x, z) + tune.flyHeight;
    axo.hp = 1;
    axo.healCd = 99;
    place(foe, x, z + 1);
    foe.hp = 3;
    foe.healCd = 99;
    // Trigger Heal Cluster Bomb via bomb slot
    stepSolo(m, { ...NO_INPUT, bomb: true });
    expect(axo.bombCd).toBeCloseTo(11, 0);
    expect(m.fires.some((f) => f.owner === 0 && f.healCluster)).toBe(true);
    // Move Axolotl slightly away while bomb falls so we can observe all 3 pickups before self-heal
    axo.x = x + 15;
    for (let i = 0; i < Math.ceil(1.2 / STEP); i++) {
      axo.x = x + 15;
      stepSolo(m, NO_INPUT);
    }
    expect(foe.hp).toBeCloseTo(2.5, 1);
    expect(m.healPickups.length).toBe(3);
    // Axolotl flies over one pickup and heals itself by +1 heart
    const pick = m.healPickups[0];
    axo.x = pick.x;
    axo.z = pick.z;
    stepSolo(m, NO_INPUT);
    expect(axo.hp).toBeCloseTo(2, 1);
    expect(m.healPickups.length).toBe(2);
  });

  it("4. Knocking out the kill-leader crown wearer grants 4s speed & faster firing boost stacking with killHeal", () => {
    expect(tune.crownBuffTime).toBe(4);
    expect(tune.crownSpeedBoost).toBeGreaterThan(1);
    expect(tune.crownFireMult).toBeLessThan(1);
    const m = quietMatch({ humanAnimal: "lion" });
    const killer = m.players[0];
    const leader = m.players.find((p) => p.team === 1)!;
    leader.stun = 0;
    leader.kos = 5;
    leader.hp = 1;
    leader.healCd = 99;
    m.crownHolder = leader.id;
    killer.hp = 2;
    killer.healCd = 99;
    const [x, z] = findDryPoint();
    place(killer, x, z);
    place(leader, x, z + 4);
    killer.heading = 0;
    // Knockout the crown wearer with Lion's shotgun
    stepSolo(m, { ...NO_INPUT, throwPressed: true });
    for (let i = 0; i < 20 && leader.out <= 0; i++) stepSolo(m, NO_INPUT);
    expect(leader.out).toBeGreaterThan(0);
    expect(killer.crownBuffT).toBeGreaterThan(3.5);
    expect(killer.hp).toBeCloseTo(2.5, 1); // killHeal (+0.5) stacked
    // Fire another shot while crown buff is active -> cooldown is scaled by tune.crownFireMult
    killer.throwCd = 0;
    stepSolo(m, { ...NO_INPUT, throwPressed: true });
    expect(killer.throwCd).toBeLessThan(tune.shotgunCooldown);
  });

  it("5. Sea creatures exit water onto land for objectives without bobbing, and Goldfish keeps 2x floor & hop-taps", () => {
    // 2x land-speed floor preserved for Goldfish (the Mech Frog walks)
    for (const id of ["goldfish"] as const) {
      const def = ANIMALS[id];
      expect(def.waterSpeed / def.landSpeed).toBeGreaterThanOrEqual(2);
    }
    // Timed hop-tap boost works for Goldfish on dry land
    const hopMatch = quietMatch({ humanAnimal: "goldfish" });
    const gf = hopMatch.players[0];
    const [dx, dz] = findDryPoint();
    place(gf, dx, dz);
    step(hopMatch, { ...NO_INPUT, jump: true, dirZ: 1 });
    for (let i = 0; i < Math.ceil(1.2 / STEP) && !gf.onSurface; i++) {
      step(hopMatch, { ...NO_INPUT, jump: false, dirZ: 1 });
    }
    expect(gf.hopWindowT).toBeGreaterThan(0);
    step(hopMatch, { ...NO_INPUT, jump: true, dirZ: 1 });
    expect(gf.hopChain).toBe(1);
    expect(gf.hopBoostT).toBeGreaterThan(0);

    // Sea creature in Capture mode placed in water with a land objective exits onto dry land
    const exitMatch = createMatch({
      seed: 19,
      humanAnimal: "penguin",
      perTeam: 5,
      duration: 300,
      flagsPerTeam: 1,
      mode: "capture",
      world: "home",
    });
    const penguin = exitMatch.players[0];
    penguin.cpu = true;
    const [wx, wz] = findWaterPoint();
    place(penguin, wx, wz);
    let reachedDryLand = false;
    for (let i = 0; i < Math.ceil(12 / STEP); i++) {
      step(exitMatch, NO_INPUT);
      if (penguin.out <= 0 && !isWater(penguin.x, penguin.z)) {
        reachedDryLand = true;
        break;
      }
    }
    expect(reachedDryLand).toBe(true);
  });

  it("6. Rainy-round lightning strikes dry ground rather than locking onto players, while Storm Spire keeps its own strikes", () => {
    const m = createMatch({
      seed: 31,
      humanAnimal: "lion",
      perTeam: 5,
      duration: 300,
      flagsPerTeam: 1,
      mode: "capture",
      world: "home",
    });
    // Force rain weather so rainy lightning spawns
    m.weather = { kind: "rain", rain: 0.9, windVisual: 0.4, windPhysics: false, lightning: true, overcast: 0.6, source: "local" };
    m.nextStrike = 0.05;
    for (const p of m.players) p.cpu = false;
    // Cluster all players at one corner so random dry-ground selection is measurably decoupled from player lock-on
    for (const p of m.players) place(p, -22, 48);
    const strikes: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      m.nextStrike = 0.02;
      for (let s = 0; s < 5; s++) {
        stepSolo(m, NO_INPUT);
        for (const st of m.strikes) {
          if (!strikes.some(([sx, sz]) => Math.abs(sx - st.x) < 0.01 && Math.abs(sz - st.z) < 0.01)) {
            strikes.push([st.x, st.z]);
          }
        }
      }
    }
    expect(strikes.length).toBeGreaterThanOrEqual(4);
    const farFromCluster = strikes.filter(([sx, sz]) => Math.hypot(sx - -22, sz - 48) > 10);
    expect(farFromCluster.length).toBeGreaterThanOrEqual(3);
    // Storm Spire continues spawning its own world strikes unaffected
    const storm = createMatch({
      seed: 7,
      humanAnimal: "lion",
      perTeam: 4,
      duration: 300,
      flagsPerTeam: 1,
      mode: "capture",
      world: "storm",
    });
    storm.nextStrike = 0.05;
    for (let i = 0; i < 15; i++) step(storm, NO_INPUT);
    expect(storm.strikes.length).toBeGreaterThan(0);
  });

  it("7. Binary delta snapshots and checkpoints preserve v1.0 state and stay well under 1.2 KB for 128v128", () => {
    const m = quietMatch({ humanAnimal: "axolotl" });
    const axo = m.players[0];
    const ally = m.players.find((p) => p.team === 0 && p.id !== 0)!;
    const gf = m.players.find((p) => p.team === 1)!;
    setAnimal(gf, "flyfish");
    ally.stun = 0;
    gf.stun = 0;
    const [x, z] = findDryPoint();
    place(axo, x, z);
    place(ally, x + 6, z);
    ally.hp = 1;
    place(gf, x - 12, z);
    gf.y = surfaceHeight(x - 12, z) + tune.flyHeight;
    // Populate all v1.0 state: heal beam, heal flag, heal pickups, mini fish, crownBuffT, glideDiveT
    axo.crownBuffT = 3.2;
    gf.glideDiveT = 5.4;
    stepSolo(m, { ...NO_INPUT, jump: true, special: true, bomb: true });
    // Also summon Glide Fish escort directly
    gf.specialCd = 0;
    step(m, NO_INPUT, (p) => (p.id === gf.id ? { ...NO_INPUT, special: true } : NO_INPUT));
    for (let i = 0; i < Math.ceil(1.1 / STEP); i++) stepSolo(m, NO_INPUT);

    // Binary snapshot round-trip
    const peer = new PeerDeltaState();
    const bytes = encodeBinarySnap(m, axo, peer, 12, true);
    const decoded = decodeBinarySnap(bytes, null)!;
    expect(decoded).not.toBeNull();
    expect((decoded.hf?.length ?? 0) / HFN).toBe(m.healFlags.length);
    expect((decoded.mf?.length ?? 0) / MFN).toBe(m.miniFish.length);
    expect((decoded.hp?.length ?? 0) / HPN).toBe(m.healPickups.length);
    expect(decoded.me?.crownBuffT).toBeCloseTo(axo.crownBuffT, 1);

    // Apply to a guest match mirror
    const mirror = quietMatch({ humanAnimal: "axolotl" });
    applySnap(mirror, decoded, decoded, 1, 0);
    if (decoded.me) applyMe(mirror, decoded.me);
    expect(mirror.healFlags.length).toBe(m.healFlags.length);
    expect(mirror.miniFish.length).toBe(m.miniFish.length);
    expect(mirror.healPickups.length).toBe(m.healPickups.length);

    // Checkpoint round-trip
    const meta: CheckpointMeta = {
      at: 123456,
      setup: { animal: "axolotl", per: 5, mode: "capture", world: "home", medic: true, difficulty: "medium" },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    };
    const ck = encodeCheckpoint(m, meta);
    const decodedCk = decodeCheckpoint(ck)!;
    expect(decodedCk).not.toBeNull();
    const restored = quietMatch({ humanAnimal: "axolotl" });
    expect(decodedCk.apply(restored)).toBe(true);
    expect(restored.healFlags.length).toBe(m.healFlags.length);
    expect(restored.miniFish.length).toBe(m.miniFish.length);
    expect(restored.healPickups.length).toBe(m.healPickups.length);
    expect(restored.players[0].medic).toBe(true);
    expect(restored.players[0].crownBuffT).toBeCloseTo(axo.crownBuffT, 1);
    expect(restored.players[gf.id].glideDiveT).toBeCloseTo(gf.glideDiveT, 1);

    // 128v128 Conquest steady-state AoI delta snapshot budget (< 1.2 KB average)
    const big = createMatch({ seed: 3, humanAnimal: "axolotl", perTeam: 128, duration: 300, flagsPerTeam: 1, mode: "conquest", world: "timberlands" });
    for (let s = 0; s < Math.ceil(8 / STEP); s++) step(big, NO_INPUT);
    const bigPeer = new PeerDeltaState();
    let prevSnap: Snap | null = null;
    let deltaSum = 0;
    let deltaCount = 0;
    for (let tick = 1; tick <= 8; tick++) {
      for (let s = 0; s < 3; s++) step(big, NO_INPUT);
      const buf = encodeBinarySnap(big, big.players[0], bigPeer, tick, tick === 1);
      prevSnap = decodeBinarySnap(buf, prevSnap);
      expect(prevSnap).not.toBeNull();
      // The guest says it holds it, so the next delta is built on it.
      bigPeer.ack(prevSnap!.seq);
      if (tick > 1) {
        deltaSum += buf.byteLength;
        deltaCount++;
      }
    }
    expect(deltaSum / deltaCount).toBeLessThan(1200);
  }, 20000);
});
