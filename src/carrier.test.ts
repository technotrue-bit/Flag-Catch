import { describe, expect, it } from "vitest";
import { ANIMALS, CRAFT, flies } from "./animals";
import { DeckAim, FLEET, HELI, JETS, gunRange, gunSpot, isCarrier, jetsLeft, launch, shellPath, shipAt } from "./carrier";
import { channelMarks } from "./channels";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { DeckCam } from "./deckcam";
import { applySnap, encodeSnap } from "./net/snap";
import { HULL_ROOM, seaRoom } from "./searoom";
import { type Match, NO_INPUT, type Player, STEP, type SimEvent, createMatch, pop, predict, setAnimal, step, tune } from "./sim";
import { CONQUEST_MAP, WATER_Y, isWater } from "./terrain";
import { WORLDS } from "./worlds";

type Pad = Partial<typeof NO_INPUT>;

/** A match with a Shark Carrier at sea and everyone else a parked lion with nobody at the controls. */
function atSea(seed = 5, perTeam = 2) {
  const m = createMatch({ seed, humanAnimal: "shark", perTeam, duration: 600, flagsPerTeam: 2 });
  const me = m.players[0];
  for (const p of m.players) {
    if (p === me) continue;
    setAnimal(p, "lion");
    p.cpu = false;
    p.out = 9999;
  }
  me.shieldT = 0;
  return { m, me, foe: m.players.find((p) => p.team !== me.team)! };
}

/** Runs `s` seconds of `input` and gathers the events. */
function run(m: Match, s: number, input: Pad = {}, each?: () => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < Math.round(s / STEP); i++) {
    step(m, { ...NO_INPUT, ...input });
    seen.push(...m.events);
    each?.();
  }
  return seen;
}

/** Off the deck and flying free. */
function fly(m: Match, me: Player, craft: number): SimEvent[] {
  run(m, 2 * STEP);
  const seen = run(m, STEP, craft === JETS ? { jump: true } : { special: true });
  seen.push(...run(m, FLEET.launchTime + 0.1));
  expect(me.craft).toBe(craft);
  return seen;
}

/** Stands someone still at (x, z), alive and unshielded. */
function stand(m: Match, p: Player, x: number, z: number): void {
  p.out = 0;
  p.x = x;
  p.z = z;
  p.y = m.field.surfaceAt(x, z);
  p.sx = p.sz = p.kx = p.kz = p.vy = p.speed = 0;
  p.onSurface = true;
  p.shieldT = p.starT = p.stun = 0;
  p.hp = p.maxHp;
  p.carrying = -1;
}

const kinds = <K extends SimEvent["kind"]>(seen: SimEvent[], kind: K) => seen.filter((e): e is Extract<SimEvent, { kind: K }> => e.kind === kind);

describe("Shark Carrier: the ship", () => {
  it("starts at sea and never comes ashore, whichever way it's steered", () => {
    for (const seed of [3, 11, 42]) {
      const { m, me } = atSea(seed, 8);
      const sea = seaRoom(m.field);
      expect(sea.sailable).toBe(true);
      expect(sea.room(me.x, me.z)).toBeGreaterThanOrEqual(HULL_ROOM - 0.6);
      let gone = 0;
      // Straight for the middle of the island, then all the way round the compass.
      for (let leg = 0; leg < 9; leg++) {
        const a = leg === 0 ? Math.atan2(-me.x, -me.z) : (leg / 8) * Math.PI * 2;
        const [x, z] = [me.x, me.z];
        run(m, leg === 0 ? 14 : 5, { dirX: Math.sin(a), dirZ: Math.cos(a) }, () => {
          if (!isWater(me.x, me.z) || me.y !== WATER_Y || sea.room(me.x, me.z) < HULL_ROOM * 0.5) throw new Error(`aground at ${me.x}, ${me.z}`);
        });
        gone += Math.hypot(me.x - x, me.z - z);
      }
      expect(gone).toBeGreaterThan(40);
    }
  });

  it("has five hearts, and can't pick a flag up", () => {
    const { m, me } = atSea();
    expect(me.maxHp).toBe(5);
    const flag = m.flags.find((f) => f.team !== me.team)!;
    flag.state = "dropped";
    flag.x = me.x;
    flag.z = me.z;
    run(m, 0.5);
    expect(me.carrying).toBe(-1);
  });

  it("comes back on the water after it sinks", () => {
    const { m, me } = atSea(9, 4);
    me.hp = 0.5;
    pop(m, me, -1, 1, 0);
    expect(me.out).toBeGreaterThan(0);
    run(m, me.out + 0.2);
    expect(me.out).toBeLessThanOrEqual(0);
    expect(me.def.ship).toBe(true);
    expect(isWater(me.x, me.z)).toBe(true);
    expect(me.hp).toBe(5);
  });

  it("is left out of maps with no sea", () => {
    const dry = WORLDS.filter((w) => !seaRoom(createMatch({ seed: 1, humanAnimal: "lion", perTeam: 2, world: w.id, duration: 60, flagsPerTeam: 2 }).field).sailable).map((w) => w.id);
    for (const w of WORLDS) {
      const m = createMatch({ seed: 4, humanAnimal: "lion", perTeam: 16, world: w.id, duration: 60, flagsPerTeam: 2 });
      const ships = m.players.filter((p) => p.def.ship);
      if (dry.includes(w.id)) expect(ships, w.id).toEqual([]);
      for (const p of ships) expect(isWater(p.x, p.z), w.id).toBe(true);
      expect(w.bestAnimals.includes("Shark Carrier") && dry.includes(w.id), w.id).toBe(false);
    }
    expect(dry.length).toBe(2);
  });
});

describe("Shark Carrier: jets and the mini helicopter", () => {
  it("launches a flight of three jets with a heart and a half, and the ship drops anchor", () => {
    const { m, me } = atSea();
    const ship = { x: me.x, z: me.z };
    const seen = fly(m, me, JETS);
    expect(kinds(seen, "craft").map((e) => [e.craft, e.how])).toEqual([[JETS, "launch"]]);
    expect(me.def).toBe(CRAFT[JETS]);
    expect(flies(me.def)).toBe(true);
    expect([me.hp, me.maxHp, jetsLeft(me)]).toEqual([1.5, 1.5, 3]);
    expect(Math.hypot(me.shipX - ship.x, me.shipZ - ship.z)).toBeLessThan(0.5);
    run(m, 2, { dirX: Math.sin(me.heading), dirZ: Math.cos(me.heading) });
    expect(Math.hypot(me.x - me.shipX, me.z - me.shipZ)).toBeGreaterThan(20);
    expect(shipAt(me)).toEqual({ x: me.shipX, z: me.shipZ, h: me.shipH });
    me.hp = 1;
    expect(jetsLeft(me)).toBe(2);
    me.hp = 0.5;
    expect(jetsLeft(me)).toBe(1);
  });

  it("the jets fire machine guns, fewer rounds the fewer of them are left", () => {
    const rounds = (hp: number) => {
      const { m, me } = atSea();
      fly(m, me, JETS);
      me.hp = hp;
      const shots = kinds(run(m, 1, { fire: true }, () => (me.heat = 0)), "minigun").length;
      return shots;
    };
    expect(rounds(1.5)).toBeGreaterThan(rounds(0.5) * 1.7);
    expect(rounds(0.5)).toBeGreaterThan(4);
  });

  it("the helicopter has two hearts and fires its rockets left, right, left, right, then loads for four seconds", () => {
    const { m, me } = atSea();
    fly(m, me, HELI);
    expect([me.hp, me.maxHp]).toEqual([2, 2]);
    const sides: string[] = [];
    const at: number[] = [];
    const seen = new Set<number>();
    run(m, 7, { fire: true }, () => {
      for (const f of m.fires) {
        if (f.owner !== me.id || seen.has(f.id)) continue;
        seen.add(f.id);
        // Which side of the helicopter it left from: + is the left.
        sides.push((f.x - me.x) * Math.cos(me.heading) - (f.z - me.z) * Math.sin(me.heading) > 0 ? "L" : "R");
        at.push(m.time);
      }
    });
    expect(sides.slice(0, 6).join("")).toMatch(/^(LRLRLR|RLRLRL)$/);
    expect(at[5] - at[0]).toBeLessThan(2.2);
    expect(at[6] - at[5]).toBeGreaterThan(FLEET.rocketReload - 0.1);
    expect(at[6] - at[5]).toBeLessThan(FLEET.rocketReload + 0.5);
  });

  it("shot down, you're back on the ship to choose again, and it isn't a knockout", () => {
    for (const craft of [JETS, HELI]) {
      const { m, me, foe } = atSea();
      stand(m, foe, 0, 0);
      fly(m, me, craft);
      const ship = { x: me.shipX, z: me.shipZ };
      me.shieldT = 0;
      m.events = [];
      pop(m, me, foe.id, 1, 0, 1, 9);
      expect(kinds(m.events, "craft").map((e) => [e.how, e.by])).toEqual([["lost", foe.id]]);
      expect([me.craft, me.out > 0, me.def.id, me.def.ship]).toEqual([0, false, "shark", true]);
      expect([me.x, me.z]).toEqual([ship.x, ship.z]);
      expect(me.hp).toBe(5);
      expect(foe.kos).toBe(0);
      // And straight off again with the other one.
      run(m, FLEET.launchGap + 0.1);
      fly(m, me, craft === JETS ? HELI : JETS);
    }
  });

  it("holding SHIP brings them home, unless there's a flag in tow", () => {
    const { m, me } = atSea();
    fly(m, me, JETS);
    run(m, 0.5);
    me.carrying = m.flags.find((f) => f.team !== me.team)!.id;
    run(m, FLEET.recallTime + 0.3, { jump: true });
    expect(me.craft).toBe(JETS);
    me.carrying = -1;
    const seen = run(m, FLEET.recallTime + 0.1, { jump: true });
    expect(kinds(seen, "craft").map((e) => e.how)).toEqual(["home"]);
    expect(me.craft).toBe(0);
  });

  it("the ship can be hit at anchor, and its aircraft go down with it", () => {
    const { m, me, foe } = atSea();
    stand(m, foe, 0, 0);
    fly(m, me, JETS);
    const shell = () => {
      const at = { x: me.shipX, y: WATER_Y, z: me.shipZ };
      m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: at.x, y: 6, z: at.z, vx: 0, vy: -10, vz: 0, skidding: false, life: 4, bomb: true, style: "mortar" });
    };
    shell();
    const first = run(m, 1.5);
    expect(me.shipHp).toBe(5 - FLEET.gunCoreDamage);
    expect(kinds(first, "hull").at(-1)).toMatchObject({ player: me.id, by: foe.id, hp: 3 });
    expect(me.craft).toBe(JETS);
    shell();
    run(m, 1.5);
    shell();
    const last = run(m, 1.5);
    expect(kinds(last, "craft").map((e) => e.how)).toEqual(["lost"]);
    expect(kinds(last, "pop").map((e) => [e.player, e.by])).toEqual([[me.id, foe.id]]);
    expect(me.out).toBeGreaterThan(0);
  });
});

describe("Shark Carrier: the deck gun", () => {
  /** Lays the gun on (x, z), fires, and runs till the shell bursts. */
  const shoot = (m: Match, me: Player, x: number, z: number) => {
    const d = Math.hypot(x - me.x, z - me.z);
    const lay = { fire: true, dirX: (x - me.x) / d, dirZ: (z - me.z) / d, aimPitch: (d - FLEET.gunMin) / (FLEET.gunMax - FLEET.gunMin) };
    run(m, 1.2, lay);
    const spot = gunSpot(m, me);
    const seen = run(m, STEP);
    for (let i = 0; i < 300 && m.fires.some((f) => f.style === "mortar"); i++) seen.push(...run(m, STEP));
    return { spot, boom: kinds(seen, "boom").find((e) => e.reach === FLEET.gunRadius)!, shots: kinds(seen, "mortar").length, seen };
  };

  it("lobs a shell up and over that comes down where it was aimed, near or far", () => {
    for (const r of [12, 30, 55]) {
      const { m, me } = atSea();
      const [x, z] = [me.x - Math.sign(me.x) * r * 0.8, me.z - Math.sign(me.z || 1) * r * 0.6];
      const { spot, boom, shots } = shoot(m, me, x, z);
      expect(shots).toBe(1);
      expect(Math.hypot(spot.x - x, spot.z - z)).toBeLessThan(0.5);
      expect(Math.hypot(boom.x - x, boom.z - z)).toBeLessThan(2.5);
      const way = shellPath(me, spot);
      expect(way.vy).toBeGreaterThan(8);
      expect(gunRange(1)).toBe(60);
    }
  });

  it("bursts for everyone within 7 meters: two hearts in the middle, one to the edge, none past it", () => {
    const { m, me } = atSea(5, 4);
    const foes = m.players.filter((p) => p.team !== me.team);
    const pal = m.players.find((p) => p.team === me.team && p !== me)!;
    const [x, z] = [me.x - Math.sign(me.x) * 24, me.z];
    const offs = [0, 5.5, 8.5];
    const place = () => {
      offs.forEach((o, i) => stand(m, foes[i], x, z + o));
      stand(m, pal, x, z - 2);
    };
    const d = Math.abs(x - me.x);
    place();
    run(m, 1, { fire: true, dirX: (x - me.x) / d, dirZ: 0, aimPitch: (d - FLEET.gunMin) / (FLEET.gunMax - FLEET.gunMin) }, place);
    let hit = false;
    for (let i = 0; i < 300 && !hit; i++) {
      run(m, STEP);
      hit = kinds(m.events, "boom").length > 0;
      if (!hit) place();
    }
    expect(foes.slice(0, 3).map((p) => p.maxHp - p.hp)).toEqual([2, 1, 0]);
    expect(pal.hp).toBe(pal.maxHp);
  });

  it("takes five seconds to load the next", () => {
    const { m, me } = atSea();
    const [x, z] = [me.x - Math.sign(me.x) * 30, me.z];
    shoot(m, me, x, z);
    expect(me.throwCd).toBeGreaterThan(2);
    // Mashing FIRE all the while gets nothing out of it till it's loaded.
    let shots = 0;
    let first = 0;
    for (let i = 0; i < 60 && !shots; i++) {
      shots += kinds([...run(m, 0.08, { fire: true }), ...run(m, 0.05)], "mortar").length;
      first = m.time;
    }
    expect(shots).toBe(1);
    expect(first).toBeGreaterThan(FLEET.gunReload);
    expect(tune.gravity).toBeGreaterThan(0);
  });

  it("aims at a place on the ground, which stays put while the stick is let go", () => {
    const { m, me } = atSea();
    const aim = new DeckAim();
    aim.start(m, me);
    const from = { x: aim.x, z: aim.z };
    for (let i = 0; i < 60; i++) aim.step(me, 0, 0, STEP);
    expect(Math.hypot(aim.x - from.x, aim.z - from.z)).toBeLessThan(0.01);
    const range = () => Math.hypot(aim.x - me.x, aim.z - me.z);
    const near = range();
    for (let i = 0; i < 30; i++) aim.step(me, 0, 1, STEP);
    expect(range()).toBeGreaterThan(near + 8);
    for (let i = 0; i < 600; i++) aim.step(me, 0, -1, STEP);
    expect(range()).toBeCloseTo(FLEET.gunMin, 1);
  });
});

describe("Shark Carrier: the camera", () => {
  const eye = (x: number, z: number) => ({ x, y: 10, z, tx: x, ty: 0, tz: z + 10 });

  it("zooms in on the aircraft over the launch, and sweeps back to the ship when they're lost", () => {
    const cam = new DeckCam();
    const ship = { def: { ship: true }, craft: 0, launchT: 0 };
    cam.update(STEP, ship, eye(0, 0), 0, 0, false, false, false);
    expect([cam.ship, cam.near]).toEqual([1, 0]);
    let last = 1;
    for (let t = FLEET.launchTime; t > 0; t -= STEP) {
      cam.update(STEP, { def: {}, craft: JETS, launchT: t }, eye(0, 0), 0, 0, false, false, false);
      expect(cam.ship).toBeLessThanOrEqual(last);
      last = cam.ship;
    }
    cam.update(STEP, { def: {}, craft: JETS, launchT: 0 }, eye(60, 0), 0, 0, false, false, false);
    expect([cam.ship, cam.near]).toEqual([0, 1]);
    expect(cam.update(STEP, ship, eye(60, 0), 0, 0, false, true, false)).toBe(true);
    // It starts from where it was looking, and ends on the ship.
    const first = eye(0, -10);
    cam.sweep(first);
    expect(first.x).toBeCloseTo(60, 0);
    for (let i = 0; i < 180; i++) cam.update(STEP, ship, eye(0, 0), 0, 0, false, false, false);
    expect(cam.sweeping).toBe(false);
  });

  it("cuts straight there with Reduce motion on", () => {
    const cam = new DeckCam();
    cam.update(STEP, { def: {}, craft: JETS, launchT: 1 }, eye(60, 0), 0, 0, false, false, true);
    expect(cam.ship).toBe(0);
    cam.update(STEP, { def: { ship: true }, craft: 0, launchT: 0 }, eye(60, 0), 0, 0, false, true, true);
    expect(cam.sweeping).toBe(false);
  });
});

describe("Shark Carrier: online and CPU", () => {
  it("a guest sees which aircraft is out and where the ship lies, and the ship again when it's home", () => {
    const { m, me } = atSea(8, 2);
    fly(m, me, HELI);
    run(m, 1, { dirX: Math.sin(me.heading), dirZ: Math.cos(me.heading) });
    const guest = createMatch({ seed: 8, humanAnimal: "shark", perTeam: 2, duration: 600, flagsPerTeam: 2 });
    const him = guest.players[me.id];
    const others = m.players[1];
    // Both ways a match goes over the wire, and to the captain's own phone and somebody else's.
    const wires = [() => encodeSnap(m), () => decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!, () => decodeBinarySnap(encodeBinarySnap(m, others, new PeerDeltaState(), 0, true), null)!];
    for (const wire of wires) {
      const snap = wire();
      applySnap(guest, snap, snap, 1);
      expect([him.craft, him.def.name]).toEqual([HELI, "Shark Heli"]);
      expect(Math.hypot(him.shipX - me.shipX, him.shipZ - me.shipZ)).toBeLessThan(0.1);
      expect(him.shipHp).toBe(5);
    }
    const away = { ...him };
    run(m, FLEET.recallTime + 0.1, { jump: true });
    expect(me.craft).toBe(0);
    for (const wire of wires) {
      Object.assign(him, away);
      const snap = wire();
      applySnap(guest, snap, snap, 1);
      expect([him.craft, him.def.ship]).toEqual([0, true]);
    }
  });

  it("a guest's own guess at the ship's movement launches and fires nothing", () => {
    const { m, me } = atSea();
    const fires = m.fires.length;
    for (let i = 0; i < 20; i++) predict(m, me, { ...NO_INPUT, jump: i === 5, special: i === 9, fire: i > 10 && i < 15, dirX: 1 });
    expect(me.craft).toBe(0);
    expect(m.fires.length).toBe(fires);
    expect(isWater(me.x, me.z)).toBe(true);
  });

  it("CPU captains shell, launch both kinds, fly them, and stay afloat", () => {
    const seen: SimEvent[] = [];
    for (const seed of [2, 6]) {
      const m = createMatch({ seed, humanAnimal: "shark", perTeam: 8, duration: 120, flagsPerTeam: 2 });
      m.players[0].cpu = true;
      const ships = m.players.filter((p) => p.def.ship);
      expect(ships.length).toBeGreaterThan(0);
      for (let i = 0; i < 90 / STEP && !m.over; i++) {
        step(m, NO_INPUT);
        seen.push(...m.events.filter((e) => e.kind === "craft" || e.kind === "mortar"));
        // (A CPU may come back as another animal after a knockout: then it has no ship to run aground.)
        for (const p of ships) if (p.out <= 0 && (p.def.ship || p.craft > 0) && !isWater(shipAt(p).x, shipAt(p).z)) throw new Error("aground");
      }
    }
    expect(kinds(seen, "mortar").length).toBeGreaterThan(8);
    const off = kinds(seen, "craft").filter((e) => e.how === "launch");
    expect(new Set(off.map((e) => e.craft))).toEqual(new Set([JETS, HELI]));
  }, 60_000);

  it("is still the animal called shark, so what a player has unlocked stays theirs", () => {
    expect(ANIMALS.shark.name).toBe("Shark Carrier");
    expect(CRAFT[JETS].id).toBe("shark");
  });
});

// ---- With a tide (Harbor City, see tide.ts and channels.ts) ----------------------------------------------------------

/** Harbor City with `n` ships a side, nobody at their controls. */
function harborShips(n: number, time: number): Match {
  const m = createMatch({ seed: 3, humanAnimal: "shark", perTeam: n, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor" });
  m.time = time;
  for (const p of m.players) {
    if (!p.def.ship) setAnimal(p, "shark");
    p.cpu = false;
    p.shieldT = 0;
  }
  return m;
}
const lay = (p: Player, x: number, z: number, h = 0): void => {
  p.x = x;
  p.z = z;
  p.heading = h;
  p.sx = p.sz = p.kx = p.kz = p.speed = 0;
};
const LANES = channelMarks(CONQUEST_MAP.scale * CONQUEST_MAP.wide, CONQUEST_MAP.scale).lanes;
/** Up a channel, or in the coves the sea leaves at low tide. */
const upChannel = (s: { x: number; z: number }): boolean => Math.abs(s.x) < 235 && Math.abs(s.z) < 150;
const BASINS = LANES.map((l) => l[l.length - 1]);

describe("Shark Carrier: the tide", () => {
  it("can sail up either channel to its basin at high tide, and not at low", () => {
    const m = harborShips(1, 100);
    for (const [k, [bx, bz]] of BASINS.entries()) {
      const mouth = LANES[k][0];
      m.time = 100;
      expect(seaRoom(m.field).open(bx, bz)).toBe(true);
      const me = m.players[0];
      lay(me, mouth[0], mouth[1]);
      m.time = 76;
      // Steered by the chart's own way there, as a CPU captain is.
      for (let i = 0; i < 60 * 45 && Math.hypot(me.x - bx, me.z - bz) > 5; i++) {
        const leg = seaRoom(m.field).course(me.x, me.z, bx, bz)!;
        const d = Math.hypot(leg.x - me.x, leg.z - me.z) || 1;
        step(m, { ...NO_INPUT, dirX: (leg.x - me.x) / d, dirZ: (leg.z - me.z) / d }, () => NO_INPUT);
      }
      expect(Math.hypot(me.x - bx, me.z - bz)).toBeLessThan(5);
      expect(me.y).toBe(m.field.level);
      // Room to come about: right round in the basin, never aground.
      for (let i = 0; i < 60 * 8; i++) {
        const a = (i / 60) * 1.1;
        step(m, { ...NO_INPUT, dirX: Math.sin(a), dirZ: Math.cos(a) }, () => NO_INPUT);
        expect(m.field.level - m.field.heightAt(me.x, me.z)).toBeGreaterThan(1.2);
      }
      m.time = 10;
      expect(seaRoom(m.field).open(bx, bz)).toBe(false);
      expect(seaRoom(m.field).open(...mouth)).toBe(true);
    }
  });

  it("reaches the flank flag with its gun from the channel beside it, and the center flag from the basin; at low tide no farther than the edge of a flank", () => {
    const m = harborShips(1, 100);
    const near = (x: number, z: number): number => {
      let best = Infinity;
      for (const [sx, sz] of seaRoom(m.field).spots(3)) best = Math.min(best, Math.hypot(sx - x, sz - z));
      return best;
    };
    for (const cf of [m.controlFlags[1], m.controlFlags[3], m.controlFlags[4]]) expect(near(cf.x, cf.z), cf.name).toBeLessThan(FLEET.gunMax - 5);
    m.time = 10;
    for (const cf of [m.controlFlags[3], m.controlFlags[4]]) expect(near(cf.x, cf.z), cf.name).toBeGreaterThan(FLEET.gunMax - 2);
    expect(near(0, 0)).toBeGreaterThan(200);
  });

  it("is carried out to sea by the ebb and never touches bottom: left alone, flying its jets, steering inland, or eight to a channel", () => {
    // Lying at anchor, under way with no hand on it, or held hard for the end of the channel.
    for (const how of ["idle", "flying", "inland", "crowd"] as const) {
      const m = harborShips(how === "crowd" ? 8 : 1, 119);
      const ships = m.players;
      ships.forEach((p, i) => {
        const lane = LANES[i % 2];
        const n = how === "crowd" ? Math.floor(i / 2) : 0;
        // From the basin back down the channel, a ship's length and more apart.
        let [x, z] = lane[lane.length - 1];
        for (let k = lane.length - 1, left = n * 17; k > 0 && left > 0; k--) {
          const d = Math.hypot(lane[k][0] - lane[k - 1][0], lane[k][1] - lane[k - 1][1]);
          const s = Math.min(1, left / d);
          [x, z] = [lane[k][0] + (lane[k - 1][0] - lane[k][0]) * s, lane[k][1] + (lane[k - 1][1] - lane[k][1]) * s];
          left -= d;
        }
        lay(p, x, z, i % 2 ? 1 : -2);
        if (how === "flying" || (how === "crowd" && i % 4 >= 2)) launch(m, p, JETS);
      });
      const inland = (p: Player): typeof NO_INPUT => {
        const [bx, bz] = BASINS[p.id % 2];
        const d = Math.hypot(bx - p.x, bz - p.z) || 1;
        return how === "inland" ? { ...NO_INPUT, dirX: (bx - p.x) / d, dirZ: (bz - p.z) / d } : NO_INPUT;
      };
      let shut = false;
      while (m.time < 160) {
        const was = ships.map((p) => shipAt(p));
        step(m, inland(ships[0]), inland);
        for (const [i, p] of ships.entries()) {
          const s = shipAt(p);
          const water = m.field.level - m.field.heightAt(s.x, s.z);
          if (water < 0.1) throw new Error(`${how}: ship ${i} aground at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}, ${m.time.toFixed(1)} s, ${water.toFixed(2)} m of water`);
          expect(Math.hypot(s.x - was[i].x, s.z - was[i].z), `${how}: ship ${i} at ${m.time.toFixed(1)} s`).toBeLessThan(0.35);
        }
        if (!shut && m.field.level < -0.31) {
          shut = true;
          for (const [i, p] of ships.entries()) {
            const s = shipAt(p);
            expect(upChannel(s), `${how}: ship ${i} still in at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`).toBe(false);
            expect(seaRoom(m.field).room(s.x, s.z), `${how}: ship ${i} at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`).toBeGreaterThanOrEqual(HULL_ROOM - 0.6);
          }
        }
      }
      expect(shut).toBe(true);
    }
  });

  it("lies still at high tide until the horn, and out at sea the ebb never moves it", () => {
    const m = harborShips(1, 80);
    const [a, b] = m.players;
    lay(a, ...BASINS[0]);
    const [bx, bz] = [b.x, b.z];
    while (m.time < 119.9) step(m, NO_INPUT, () => NO_INPUT);
    expect(Math.hypot(a.x - BASINS[0][0], a.z - BASINS[0][1])).toBeLessThan(0.5);
    while (m.time < 152) step(m, NO_INPUT, () => NO_INPUT);
    expect(Math.hypot(b.x - bx, b.z - bz)).toBeLessThan(0.5);
  });

  it("is brought out by a CPU captain in good time, and taken in by one while the sea stands high", () => {
    const m = createMatch({ seed: 12, humanAnimal: "shark", perTeam: 4, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor", difficulty: "hard" });
    for (const p of m.players) {
      p.cpu = true;
      if (!p.def.ship) setAnimal(p, "shark");
    }
    let inside = 0;
    m.time = 50;
    while (m.time < 152) {
      step(m, NO_INPUT);
      for (const p of m.players) {
        // (One that was sunk may be back on another ride.)
        if (p.out > 0 || !isCarrier(p)) continue;
        const s = shipAt(p);
        expect(m.field.level - m.field.heightAt(s.x, s.z)).toBeGreaterThan(0.1);
        if (upChannel(s)) inside++;
        if (m.field.level < -0.31) expect(upChannel(s)).toBe(false);
      }
    }
    // Ship-seconds spent up the channels.
    expect(inside / 60).toBeGreaterThan(100);
  });

  it("launches its planes when rivals come alongside up a channel, where its gun can't reach, and otherwise stays at the gun", () => {
    /** Of 6 captains up the channel off the East Flank, how many have their planes up after two seconds with `near` rivals alongside. */
    const flying = (near: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const m = createMatch({ seed, humanAnimal: "shark", perTeam: 4, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor", difficulty: "medium" });
        m.time = 90;
        const [me, ...rest] = m.players;
        for (const p of rest) p.out = 9999;
        lay(me, ...LANES[1][3]);
        me.cpu = true;
        me.specialCd = 0;
        const foes = m.players.filter((p) => p.team !== me.team).slice(0, 2);
        for (let i = 0; i < 120 && !me.craft; i++) {
          foes.forEach((o, k) => {
            if (o.def.id !== "goldfish") setAnimal(o, "goldfish");
            Object.assign(o, { cpu: false, out: 0, hp: 3, x: me.x + (k < near ? 6 : 40), z: me.z + (k ? 5 : -5), y: m.field.level });
          });
          step(m, NO_INPUT, () => NO_INPUT);
        }
        if (me.craft) n++;
      }
      return n;
    };
    expect(flying(2)).toBeGreaterThanOrEqual(5);
    // One rival alongside a ship that's whole is no reason to leave the gun, nor are two at a distance.
    expect(flying(1)).toBeLessThanOrEqual(1);
    expect(flying(0)).toBeLessThanOrEqual(1);
  });
});
