import { describe, expect, it } from "vitest";
import { type Input, type Match, NO_INPUT, type Player, coverOf, createMatch, setAnimal, step, tune, wallLocal, wallSpot } from "./sim";
import { surfaceHeight } from "./terrain";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { applySnap, encodeSnap } from "./net/snap";

const BASE_OPTS = {
  seed: 12,
  humanAnimal: "mammoth",
  perTeam: 3,
  duration: 180,
  flagsPerTeam: 1,
  world: "home",
  mode: "capture" as const,
};

function placeDry(p: Player, x: number, z: number): void {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.vy = 0;
  p.speed = 0;
  p.sx = p.sz = p.kx = p.kz = 0;
  p.onSurface = true;
  p.shieldT = 0;
  p.stun = 0;
}

/** A Mammoth (you), one teammate and one rival; everyone else parked far off and frozen. */
function setup(): { m: Match; mam: Player; mate: Player; foe: Player } {
  const m = createMatch(BASE_OPTS);
  const mam = m.players[0];
  const mate = m.players.find((p) => p.team === mam.team && p.id !== mam.id)!;
  const foe = m.players.find((p) => p.team !== mam.team)!;
  for (const p of m.players) {
    if (p === mam || p === mate || p === foe) continue;
    p.cpu = false;
    p.stun = 9999;
    p.x = 0;
    p.z = p.team === 0 ? 75 : -75;
    p.y = surfaceHeight(p.x, p.z);
  }
  for (const p of [mam, mate, foe]) p.cpu = false;
  setAnimal(mate, "lion");
  setAnimal(foe, "lion");
  return { m, mam, mate, foe };
}

describe("cover behind the Dozer Mammoth's raised blade", () => {
  it("covers a teammate tucked in round the wall's end from a rival out in front, though the shot misses the wall itself", () => {
    const { m, mam, mate, foe } = setup();
    const shoot = (blade: boolean) => {
      placeDry(mam, 0, 10);
      // Past the wall's end (it's 2.8 m each side) but inside the cover behind it.
      placeDry(mate, tune.bladeWide / 2 + 0.4, 9.5);
      placeDry(foe, 3.6, 17);
      mam.heading = 0;
      foe.heading = Math.atan2(mate.x - foe.x, mate.z - foe.z);
      foe.throwCd = 0;
      mate.hp = mate.maxHp;
      mam.bladeHp = tune.bladeHp;
      mam.bladeBroken = false;
      const others = (fire: boolean) => (p: Player): Input => (p.id === foe.id && fire ? { ...NO_INPUT, throwPressed: true } : NO_INPUT);
      step(m, { ...NO_INPUT, dive: blade }, others(false));
      step(m, { ...NO_INPUT, dive: blade }, others(true));
    };
    // The shot's line passes outside the wall's end...
    const [, sideAtWall] = wallLocal(mam, 3.6 + (tune.bladeWide / 2 + 0.4 - 3.6) * ((17 - 11.85) / 7.5), 11.85);
    expect(Math.abs(sideAtWall)).toBeGreaterThan(tune.bladeWide / 2);
    shoot(true);
    expect(mam.bladeOn).toBe(true);
    expect(coverOf(m, mate)).toBe(mam);
    // ...but the teammate is in cover, so the wall takes it.
    expect(mate.hp).toBe(mate.maxHp);
    expect(mam.bladeHp).toBeLessThan(tune.bladeHp);
    // Blade down, the same shot hits.
    shoot(false);
    expect(coverOf(m, mate)).toBeNull();
    expect(mate.hp).toBeLessThan(mate.maxHp);
  });

  it("doesn't cover what comes from behind or from high above", () => {
    const { m, mam, mate, foe } = setup();
    placeDry(mam, 0, 10);
    placeDry(mate, 1.9, 9.5);
    placeDry(foe, 0, 2);
    mam.heading = 0;
    foe.heading = Math.atan2(mate.x - foe.x, mate.z - foe.z);
    foe.throwCd = 0;
    step(m, { ...NO_INPUT, dive: true });
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === foe.id ? { ...NO_INPUT, throwPressed: true } : NO_INPUT));
    expect(coverOf(m, mate)).toBe(mam);
    expect(mate.hp).toBeLessThan(mate.maxHp);
  });

  it("draws in a player who lets go of the stick close by, and carries them along tucked in behind the dozer", () => {
    const { m, mam, mate } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    // A couple of meters off the cover's side.
    placeDry(mate, tune.bladeWide / 2 + tune.coverSlack + 2, 9);
    step(m, { ...NO_INPUT, dive: true });
    expect(coverOf(m, mate)).toBeNull();
    let t = 0;
    while (!coverOf(m, mate) && t < 3) {
      step(m, { ...NO_INPUT, dive: true });
      t += 1 / 60;
    }
    expect(coverOf(m, mate)).toBe(mam);
    expect(t).toBeLessThan(1.5);
    // The dozer pushes ahead with the blade up; the teammate (not steering) stays in behind it the whole way.
    const startZ = mam.z;
    let outside = 0;
    for (let i = 0; i < 180; i++) {
      step(m, { ...NO_INPUT, dirZ: 1, dive: true }, () => NO_INPUT);
      if (!coverOf(m, mate)) outside++;
    }
    expect(mam.z - startZ).toBeGreaterThan(4);
    expect(outside).toBe(0);
    // Tucked in beside the dozer, not on top of it.
    const [a, s] = wallLocal(mam, mate.x, mate.z);
    expect(a).toBeLessThan(0);
    expect(Math.abs(s)).toBeGreaterThan(1.5);
  });

  it("lets a player who steers away walk straight out of it", () => {
    const { m, mam, mate } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    const [x, z] = wallSpot(mam, -1.2, 2);
    placeDry(mate, x, z);
    mate.heading = -Math.PI / 2;
    step(m, { ...NO_INPUT, dive: true });
    expect(coverOf(m, mate)).toBe(mam);
    for (let i = 0; i < 120; i++) step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, dirX: 1 } : NO_INPUT));
    expect(coverOf(m, mate)).toBeNull();
  });

  it("CPU teammates in a fight take cover behind it and fight from there", () => {
    let tucked = 0;
    let tries = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const m = createMatch({ ...BASE_OPTS, seed, perTeam: 4 });
      const mam = m.players[0];
      const mates = m.players.filter((p) => p.team === mam.team && p !== mam);
      const foe = m.players.find((p) => p.team !== mam.team)!;
      for (const p of m.players) {
        if (p === mam || p === foe || mates.includes(p)) continue;
        p.cpu = false;
        p.stun = 9999;
        p.x = 0;
        p.z = p.team === 0 ? 75 : -75;
        p.y = surfaceHeight(p.x, p.z);
      }
      setAnimal(foe, "lion");
      foe.cpu = false;
      placeDry(mam, 0, 10);
      mam.heading = 0;
      placeDry(foe, 0, 24);
      mates.forEach((p, i) => {
        if (p.def.blade || p.def.cls === "air") setAnimal(p, "lion");
        placeDry(p, -6 + i * 6, 4);
        p.heading = 0;
      });
      for (let i = 0; i < 6 * 60; i++) {
        placeDry(foe, 0, 24);
        // The rival keeps throwing at them.
        step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === foe.id ? { ...NO_INPUT, throwPressed: i % 50 === 0 } : NO_INPUT));
      }
      for (const p of mates) {
        tries++;
        if (p.out <= 0 && coverOf(m, p) === mam) tucked++;
      }
    }
    // A good share of them (not every bot thinks of it, and those off to steal a flag or guard home carry on).
    expect(tucked / tries).toBeGreaterThan(0.2);
  });

  it("online: the Mammoth's grenades reach other phones as grenades", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(foe, 0, 22);
    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    expect(m.fires.filter((f) => f.style === "grenade").length).toBe(1);
    const other = m.players.find((p) => p.team === foe.team && p !== foe)!;
    const mirror = () => {
      const mm = createMatch(BASE_OPTS);
      mm.localPlayerId = other.id;
      return mm;
    };
    const bin = mirror();
    const seen = decodeBinarySnap(encodeBinarySnap(m, foe, new PeerDeltaState(), 1, true), null)!;
    applySnap(bin, seen, seen, 1, other.id);
    expect(bin.fires.filter((f) => f.style === "grenade" && f.bomb).length).toBe(1);
    const json = mirror();
    const snap = JSON.parse(JSON.stringify(encodeSnap(m)));
    applySnap(json, snap, snap, 1, other.id);
    expect(json.fires.filter((f) => f.style === "grenade" && f.bomb).length).toBe(1);
  });

  it("COVER (the ROLL slot on the ground) takes you round behind the wall by itself, even from out in front of it", () => {
    for (const [sx, sz] of [
      [4, 18],
      [-7, 16],
      [9, 6],
    ]) {
      const { m, mam, mate } = setup();
      placeDry(mam, 0, 10);
      mam.heading = 0;
      placeDry(mate, sx, sz);
      step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
      expect(coverOf(m, mate)).toBeNull();
      step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
      expect(mate.coverGoT).toBeGreaterThan(0);
      let t = 0;
      while (!coverOf(m, mate) && t < tune.coverGoTime) {
        step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
        t += 1 / 60;
      }
      expect(coverOf(m, mate)).toBe(mam);
      // It settles in there.
      for (let i = 0; i < 60; i++) step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
      expect(coverOf(m, mate)).toBe(mam);
    }
  });

  it("COVER does nothing with no raised blade near, and pushing the stick away calls it off", () => {
    const { m, mam, mate } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(mate, 6, 16);
    step(m, NO_INPUT, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    expect(mate.coverGoT).toBe(0);
    step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    expect(mate.coverGoT).toBeGreaterThan(0);
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, dirX: 1, dirZ: 1 } : NO_INPUT));
    expect(mate.coverGoT).toBe(0);
  });
});
