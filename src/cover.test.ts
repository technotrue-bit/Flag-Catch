import { describe, expect, it } from "vitest";
import { type Input, type Match, NO_INPUT, type Player, coverCallFor, coverOf, coverShielded, coveredBy, createMatch, grenadesLeft, setAnimal, specialReady, step, tune, wallLocal, wallSpot, waterDepthFactor } from "./sim";
import { GRENADE_HOLD, GrenadeTrigger } from "./grenadetrigger";
import { InputQueue, InputSender } from "./net/inputs";
import { surfaceHeight } from "./terrain";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { applySnap, encodeSnap } from "./net/snap";
import { eventOk } from "./net/room";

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
    expect(m.fires.filter((f) => f.style === "grenade").length).toBe(tune.grenadeVolley);
    const other = m.players.find((p) => p.team === foe.team && p !== foe)!;
    const mirror = () => {
      const mm = createMatch(BASE_OPTS);
      mm.localPlayerId = other.id;
      return mm;
    };
    const bin = mirror();
    const seen = decodeBinarySnap(encodeBinarySnap(m, foe, new PeerDeltaState(), 1, true), null)!;
    applySnap(bin, seen, seen, 1, other.id);
    expect(bin.fires.filter((f) => f.style === "grenade" && f.bomb).length).toBe(tune.grenadeVolley);
    const json = mirror();
    const snap = JSON.parse(JSON.stringify(encodeSnap(m)));
    applySnap(json, snap, snap, 1, other.id);
    expect(json.fires.filter((f) => f.style === "grenade" && f.bomb).length).toBe(tune.grenadeVolley);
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

  it("COVER slides you in within a second from as far as it reaches, slow walkers too, and whichever way you were going", () => {
    for (const kind of ["lion", "turtle", "penguin", "bird"]) {
      for (const [sx, sz, h] of [
        [11, 8.5, 1.6],
        [-6, 20, 0],
        [0, -2.5, Math.PI],
      ]) {
        const { m, mam, mate } = setup();
        setAnimal(mate, kind);
        placeDry(mam, 0, 10);
        mam.heading = 0;
        placeDry(mate, sx, sz);
        mate.heading = h;
        mate.speed = mate.def.landSpeed;
        step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
        step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
        let t = 0;
        while (!coverOf(m, mate) && t < 3) {
          step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
          t += 1 / 60;
        }
        expect(t, `${kind} from ${sx}, ${sz}`).toBeLessThan(1);
      }
    }
  });

  it("COVER holds its line over ice: a rival Sled Penguin's, or a frozen map", () => {
    for (const world of ["home", "frost"]) {
      const m = createMatch({ ...BASE_OPTS, world });
      const [mam] = m.players;
      const mate = m.players.find((p) => p.team === mam.team && p !== mam)!;
      const foe = m.players.find((p) => p.team !== mam.team)!;
      for (const p of m.players) {
        p.cpu = false;
        p.stun = p === mam || p === mate ? 0 : 9999;
      }
      setAnimal(mate, "lion");
      const at = (p: Player, x: number, z: number) => {
        placeDry(p, x, z);
        p.y = m.field.surfaceAt(x, z);
      };
      // A dry, level run of it, wherever this map has one.
      let [ox, oz] = [NaN, NaN];
      for (let x = -40; x <= 40 && Number.isNaN(ox); x += 4)
        for (let z = -40; z <= 40 && Number.isNaN(ox); z += 4) {
          let ok = true;
          for (let dx = -4; dx <= 16; dx += 2) for (let dz = -6; dz <= 6; dz += 2) ok &&= !m.field.isWater(x + dx, z + dz) && Math.abs(m.field.surfaceAt(x + dx, z + dz) - m.field.surfaceAt(x, z)) < 1.5;
          if (ok) [ox, oz] = [x, z];
        }
      expect(ox, world).not.toBeNaN();
      if (world === "home") for (const dx of [0, 5, 10]) m.ices.push({ id: 900 + dx, owner: foe.id, team: foe.team, x: ox + dx, y: m.field.surfaceAt(ox + dx, oz), z: oz, until: 1e6 });
      at(mam, ox, oz);
      mam.heading = 0;
      at(mate, ox + 12, oz - 2);
      mate.heading = Math.PI / 2;
      mate.speed = mate.def.landSpeed;
      const hold = { ...NO_INPUT, dive: true };
      step(m, hold, () => NO_INPUT);
      step(m, hold, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
      let t = 0;
      for (; !coverOf(m, mate) && t < 3; t += 1 / 60) step(m, hold, () => NO_INPUT);
      expect(t, world).toBeLessThan(1);
      // And it's still in there a second on, rather than out of the far side.
      for (let i = 0; i < 60; i++) step(m, hold, () => NO_INPUT);
      expect(coverOf(m, mate), world).toBe(mam);
    }
  });

  it("from the press on, the wall takes your hits for you: they cost it, not you, and it says who fired and who it saved", () => {
    const { m, mam, mate, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    // Caught well out in front of the wall, right by the rival.
    placeDry(mate, 1, 20);
    placeDry(foe, 1, 25);
    foe.heading = Math.PI;
    foe.throwCd = 0;
    mate.hp = mate.maxHp;
    step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    expect(coverShielded(m, mate)).toBe(true);
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === foe.id ? { ...NO_INPUT, throwPressed: true } : NO_INPUT));
    const block = m.events.find((e) => e.kind === "block" && e.target === mate.id);
    expect(block).toMatchObject({ player: mam.id, by: foe.id });
    expect(eventOk(JSON.parse(JSON.stringify(block)), m.players.length)).toBe(true);
    expect(mate.hp).toBe(mate.maxHp);
    expect(mate.stun).toBe(0);
    expect(mam.bladeHp).toBeLessThan(tune.bladeHp);
    // Called off, it's on its own again, and the wall won't have it so soon after for a second press.
    const press = (roll: number, dirZ = 0) => step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll, dirZ } : NO_INPUT));
    press(0, 1);
    expect(mate.coverGoT).toBe(0);
    expect(coverShielded(m, mate)).toBe(false);
    press(1);
    expect(mate.coverGoT).toBeGreaterThan(0);
    expect(coverShielded(m, mate)).toBe(false);
  });

  it("COVER pressed while you're reeling from a hit goes off as soon as you can move", () => {
    const { m, mam, mate } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(mate, 8, 9);
    step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    mate.stun = 0.5;
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    expect(mate.coverGoT).toBe(0);
    for (let i = 0; i < 60; i++) step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    expect(coverOf(m, mate)).toBe(mam);
  });

  it("never slides anyone through lava to get there", () => {
    const m = createMatch({ ...BASE_OPTS, world: "lava" });
    const mam = m.players[0];
    const mate = m.players.find((p) => p.team === mam.team && p !== mam)!;
    setAnimal(mate, "lion");
    for (const p of m.players) p.cpu = false;
    let across = 0;
    let dry = 0;
    for (let x = -40; x <= 40; x += 4) {
      for (let z = -40; z <= 40; z += 4) {
        if (m.field.isWater(x, z) || m.field.isWater(x + 11, z)) continue;
        placeDry(mam, x, z);
        placeDry(mate, x + 11, z);
        mam.bladeOn = true;
        let lava = false;
        for (let k = 0; k <= 22; k++) lava ||= m.field.isWater(x + k / 2, z);
        const got = coverCallFor(m, mate) === mam;
        if (lava && got) across++;
        if (!lava && got) dry++;
      }
    }
    expect(dry).toBeGreaterThan(10);
    // (A lick of it too thin to matter may slip between the looks.)
    expect(across).toBeLessThan(3);
  });

  it("has room for four behind the wall, each in a spot of their own that it reaches past", () => {
    const m = createMatch({ ...BASE_OPTS, perTeam: 6 });
    const mam = m.players[0];
    const mates = m.players.filter((p) => p.team === mam.team && p !== mam).slice(0, 4);
    for (const p of m.players) {
      p.cpu = false;
      if (p === mam || mates.includes(p)) continue;
      p.stun = 9999;
      p.x = p.id * 2;
      p.z = p.team === 0 ? 75 : -75;
      p.y = surfaceHeight(p.x, p.z);
    }
    placeDry(mam, 0, 10);
    mam.heading = 0;
    mates.forEach((p, i) => {
      setAnimal(p, "lion");
      placeDry(p, [-9, 9, -3, 4][i], [9, 12, 1, 2][i]);
    });
    step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    step(m, { ...NO_INPUT, dive: true }, (p) => (mates.includes(p) ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    for (let i = 0; i < 90; i++) step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    expect(coveredBy(m, mam)).toBe(4);
    for (const p of mates) {
      const [a, s] = wallLocal(mam, p.x, p.z);
      // Its nose doesn't poke through the wall, nor its side out past the end.
      expect(a).toBeLessThan(-2);
      expect(Math.abs(s) + 1.1).toBeLessThan(tune.bladeWide / 2);
      for (const q of mates) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(1.8);
    }
    // The dozer swings the wall right round: they stay in behind it.
    for (let i = 0; i < 150; i++) step(m, { ...NO_INPUT, dirX: 0.3, dive: true }, () => NO_INPUT);
    expect(Math.abs(mam.heading - Math.PI / 2)).toBeLessThan(0.2);
    expect(coveredBy(m, mam)).toBe(4);
  });

  it("online: other phones see a slide in under the wall's cover", () => {
    const { m, mam, mate, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(mate, 11, 9);
    step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === mate.id ? { ...NO_INPUT, roll: 1 } : NO_INPUT));
    expect(coverShielded(m, mate)).toBe(true);
    const other = createMatch(BASE_OPTS);
    other.localPlayerId = foe.id;
    const show = () => {
      const s = JSON.parse(JSON.stringify(encodeSnap(m)));
      applySnap(other, s, s, 1, foe.id);
      return coverShielded(other, other.players[mate.id]);
    };
    expect(show()).toBe(true);
    expect(other.players[mate.id].boostOn).toBe(false);
    for (let i = 0; i < 120; i++) step(m, { ...NO_INPUT, dive: true }, () => NO_INPUT);
    expect(show()).toBe(false);
  });

  it("water slows riders by 5% close to land and 20% in open sea", () => {
    expect(waterDepthFactor(0.05)).toBeCloseTo(0.95, 5);
    expect(waterDepthFactor(0.12)).toBeCloseTo(0.95, 5);
    expect(waterDepthFactor(0.62)).toBeCloseTo(0.875, 5);
    expect(waterDepthFactor(1.12)).toBeCloseTo(0.80, 5);
    expect(waterDepthFactor(3.0)).toBeCloseTo(0.80, 5);
  });
});

describe("a computer Dozer Mammoth as the team's tank", () => {
  /** You (a Lion) by a computer dozer, with two rivals out in front of you both who stand there. */
  function field(): { m: Match; me: Player; mam: Player; foes: Player[] } {
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 4 });
    const me = m.players[0];
    const mam = m.players.find((p) => p.team === me.team && p !== me)!;
    const foes = m.players.filter((p) => p.team !== me.team).slice(0, 2);
    for (const p of m.players) {
      if (p === mam) continue;
      p.cpu = false;
      if (p === me || foes.includes(p)) continue;
      p.stun = 9999;
      p.x = p.id * 2;
      p.z = p.team === 0 ? 75 : -75;
      p.y = surfaceHeight(p.x, p.z);
    }
    setAnimal(mam, "mammoth");
    for (const f of foes) setAnimal(f, "lion");
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(me, 5, 6);
    placeDry(foes[0], -4, 26);
    placeDry(foes[1], 4, 27);
    return { m, me, mam, foes };
  }

  it("raises its blade for you the moment you press COVER, turns it to the rivals, and holds it as long as you're there", () => {
    const { m, me, mam, foes } = field();
    // It was looking the other way.
    mam.heading = Math.PI * 0.8;
    expect(coverCallFor(m, me)).toBe(mam);
    step(m, { ...NO_INPUT, roll: 1 }, () => NO_INPUT);
    for (let i = 0; i < 3; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(mam.bladeOn).toBe(true);
    for (let i = 0; i < 90; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(coverOf(m, me)).toBe(mam);
    let up = 0;
    let faced = 0;
    for (let i = 0; i < 10 * 60; i++) {
      placeDry(foes[0], mam.x - 4, mam.z + 14);
      placeDry(foes[1], mam.x + 4, mam.z + 15);
      step(m, NO_INPUT, () => NO_INPUT);
      if (mam.bladeOn && coverOf(m, me) === mam) up++;
      if (Math.abs(mam.heading) < 0.5) faced++;
    }
    expect(up / 600).toBeGreaterThan(0.95);
    expect(faced / 600).toBeGreaterThan(0.9);
    // The rivals gone, it gets on with its job.
    for (const f of foes) {
      f.out = 1e5;
      f.x = 300;
    }
    for (let i = 0; i < 4 * 60; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(mam.bladeOn).toBe(false);
  });

  it("puts it up unasked when you're close by with rivals coming, but not with nobody near to look after", () => {
    let raised = 0;
    let alone = 0;
    for (const near of [true, false]) {
      const { m, me, mam, foes } = field();
      if (!near) placeDry(me, 0, 70);
      let up = 0;
      for (let i = 0; i < 4 * 60; i++) {
        if (near) placeDry(me, mam.x + 4, mam.z - 3);
        placeDry(foes[0], mam.x - 3, mam.z + 15);
        placeDry(foes[1], mam.x + 4, mam.z + 16);
        step(m, NO_INPUT, () => NO_INPUT);
        if (mam.bladeOn) up++;
      }
      if (near) raised = up;
      else alone = up;
    }
    expect(raised / 240).toBeGreaterThan(0.8);
    expect(alone / 240).toBeLessThan(0.1);
  });

  it("isn't offered with its blade broken, with a flag to run, or with no rival about", () => {
    const { m, me, mam, foes } = field();
    expect(coverCallFor(m, me)).toBe(mam);
    mam.bladeBroken = true;
    expect(coverCallFor(m, me)).toBeNull();
    mam.bladeBroken = false;
    mam.carrying = 0;
    expect(coverCallFor(m, me)).toBeNull();
    mam.carrying = -1;
    for (const f of foes) placeDry(f, f.id, -70);
    expect(coverCallFor(m, me)).toBeNull();
  });
});

describe("the Dozer Mammoth's grenade launcher", () => {
  it("fires three at once, fanned out; they roll on after landing and go off a second later", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    // No rival ahead: they land 13 m out and roll.
    foe.out = 1e5;
    foe.x = 300;
    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    const gs = m.fires.filter((f) => f.style === "grenade");
    expect(gs.length).toBe(3);
    expect(mam.specialCd).toBeCloseTo(tune.grenadeCooldown, 1);
    const ids = gs.map((f) => f.id);
    const landedAt = new Map<number, number>();
    const landedX = new Map<number, number>();
    const boomAt = new Map<number, number>();
    let t = 0;
    for (let i = 0; i < 4 * 60 && boomAt.size < 3; i++) {
      step(m, NO_INPUT, () => NO_INPUT);
      t += 1 / 60;
      for (const id of ids) {
        const f = m.fires.find((g) => g.id === id);
        if (f && f.skidding && !landedAt.has(id)) {
          landedAt.set(id, t);
          landedX.set(id, Math.hypot(f.x - mam.x, f.z - mam.z));
        }
        if (!f && !boomAt.has(id)) boomAt.set(id, t);
      }
    }
    expect(landedAt.size).toBe(3);
    expect(boomAt.size).toBe(3);
    for (const id of ids) {
      // A one second fuse from landing.
      expect(boomAt.get(id)! - landedAt.get(id)!).toBeGreaterThan(tune.grenadeFuse - 0.05);
      expect(boomAt.get(id)! - landedAt.get(id)!).toBeLessThan(tune.grenadeFuse + 0.05);
    }
  });

  it("a grenade lands and rolls a little way on before it goes off", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    foe.out = 1e5;
    foe.x = 300;
    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    const g = m.fires.find((f) => f.style === "grenade")!;
    let landX = 0;
    let landZ = 0;
    let lastX = 0;
    let lastZ = 0;
    for (let i = 0; i < 4 * 60; i++) {
      step(m, NO_INPUT, () => NO_INPUT);
      const f = m.fires.find((h) => h.id === g.id);
      if (!f) break;
      if (f.skidding && !landX && !landZ) [landX, landZ] = [f.x, f.z];
      [lastX, lastZ] = [f.x, f.z];
    }
    const rolled = Math.hypot(lastX - landX, lastZ - landZ);
    expect(rolled).toBeGreaterThan(0.8);
    expect(rolled).toBeLessThan(4);
  });

  it("a volley lands one hit on a rival it catches, not three", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(foe, 0, 21);
    foe.hp = foe.maxHp;
    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    for (let i = 0; i < 3 * 60; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(foe.hp).toBeGreaterThanOrEqual(foe.maxHp - tune.grenadeCoreDamage);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it("a tap fires one grenade at a time; the launcher loads them back one by one", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    foe.out = 1e5;
    foe.x = 300;
    const tap = { ...NO_INPUT, special: true, specialOne: true };
    const count = () => m.fires.filter((f) => f.style === "grenade" && f.owner === mam.id).length;
    expect(grenadesLeft(mam)).toBe(3);
    step(m, tap, () => NO_INPUT);
    expect(count()).toBe(1);
    expect(grenadesLeft(mam)).toBe(2);
    step(m, tap, () => NO_INPUT);
    step(m, tap, () => NO_INPUT);
    expect(count()).toBe(3);
    expect(grenadesLeft(mam)).toBe(0);
    expect(specialReady(mam)).toBe(false);
    // Empty: a fourth tap does nothing.
    step(m, tap, () => NO_INPUT);
    expect(count()).toBe(3);
    // A third of the reload later one is back, and the whole launcher is full again by the end of it.
    const each = (tune.grenadeCooldown / tune.grenadeVolley) * 60;
    for (let i = 0; i < each - 5; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(grenadesLeft(mam)).toBe(0);
    for (let i = 0; i < 7; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(grenadesLeft(mam)).toBe(1);
    for (let i = 0; i < 2 * each; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(grenadesLeft(mam)).toBe(3);
  });

  it("holding fires every grenade loaded at once", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    foe.out = 1e5;
    foe.x = 300;
    step(m, { ...NO_INPUT, special: true, specialOne: true }, () => NO_INPUT);
    // Two left: a hold sends both, fanned out.
    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    const gs = m.fires.filter((f) => f.style === "grenade" && f.owner === mam.id);
    expect(gs.length).toBe(3);
    expect(Math.abs(gs[1].vx - gs[2].vx)).toBeGreaterThan(0.5);
    expect(grenadesLeft(mam)).toBe(0);
    expect(mam.specialCd).toBeCloseTo(tune.grenadeCooldown, 1);
  });

  it("tapping three out one by one at a rival hits it no harder than a held volley", () => {
    const { m, mam, foe } = setup();
    placeDry(mam, 0, 10);
    mam.heading = 0;
    placeDry(foe, 0, 21);
    foe.hp = foe.maxHp;
    const tap = { ...NO_INPUT, special: true, specialOne: true };
    for (let k = 0; k < 3; k++) {
      step(m, tap, () => NO_INPUT);
      for (let i = 0; i < 6; i++) step(m, NO_INPUT, () => NO_INPUT);
    }
    for (let i = 0; i < 3 * 60; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(foe.hp).toBeGreaterThanOrEqual(foe.maxHp - tune.grenadeCoreDamage);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it("the GRENADE button: a quick tap is one, a hold is all", () => {
    const dt = 1 / 60;
    const t = new GrenadeTrigger();
    // Pressed and let go within one step still counts as a tap.
    expect(t.step(true, false, dt)).toBe("one");
    expect(t.step(false, false, dt)).toBe(null);
    // A short press: one, when let go.
    expect(t.step(true, true, dt)).toBe(null);
    for (let i = 0; i < 5; i++) expect(t.step(false, true, dt)).toBe(null);
    expect(t.step(false, false, dt)).toBe("one");
    // A hold: all, as soon as it's been held long enough, and nothing more when let go.
    expect(t.step(true, true, dt)).toBe(null);
    let shot: string | null = null;
    let held = dt;
    while (!shot && held < 1) {
      shot = t.step(false, true, dt);
      held += dt;
    }
    expect(shot).toBe("all");
    expect(held).toBeGreaterThanOrEqual(GRENADE_HOLD);
    expect(held).toBeLessThan(GRENADE_HOLD + 3 * dt);
    expect(t.step(false, true, dt)).toBe(null);
    expect(t.step(false, false, dt)).toBe(null);
  });

  it("a tap's one-grenade shot reaches the host online", () => {
    const send = new InputSender();
    const q = new InputQueue();
    send.add({ ...NO_INPUT, special: true, specialOne: true });
    q.push(send.frames());
    const a = q.next();
    expect(a.special).toBe(true);
    expect(a.specialOne).toBe(true);
    send.add({ ...NO_INPUT, special: true });
    q.push(send.frames());
    const b = q.next();
    expect(b.special).toBe(true);
    expect(b.specialOne).toBe(false);
  });
});
