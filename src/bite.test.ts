import { describe, expect, it, vi } from "vitest";
import { BITE, bitePrey, fireBites } from "./bite";
import { BiteButton, OwnBite } from "./bitebutton";
import { JETS, launch, shipAt } from "./carrier";
import { channelMarks } from "./channels";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { InputQueue, InputSender } from "./net/inputs";
import { eventOk } from "./net/room";
import { applyMe, encodeMe } from "./net/snap";
import { HULL_ROOM, lowRoom, seaRoom } from "./searoom";
import { type Difficulty, type Input, type Match, NO_INPUT, type Player, STEP, type SimEvent, createMatch, predict, setAnimal, step } from "./sim";
import { CONQUEST_MAP } from "./terrain";

type Pad = Partial<typeof NO_INPUT>;

/** A ship on the widest water of its island with its bow to +z, and everyone else out of the match till a test wants them. */
function atSea(seed = 5) {
  const m = createMatch({ seed, humanAnimal: "shark", perTeam: 4, duration: 600, flagsPerTeam: 2 });
  const me = m.players[0];
  for (const p of m.players) {
    p.cpu = false;
    if (p !== me) p.out = 9999;
  }
  const sea = seaRoom(m.field);
  const [x, z] = sea.spots(10).reduce((best, s) => (sea.room(s[0], s[1]) > sea.room(best[0], best[1]) ? s : best));
  lay(me, x, z);
  const foes = m.players.filter((p) => p.team !== me.team);
  return { m, me, foe: foes[0], foes, pal: m.players.find((p) => p.team === me.team && p !== me)! };
}

const lay = (p: Player, x: number, z: number, h = 0): void => {
  p.x = x;
  p.z = z;
  p.heading = h;
  p.sx = p.sz = p.kx = p.kz = p.speed = 0;
  p.shieldT = 0;
};

/** Puts `o` in the match, whole, `ahead` meters off the ship's bow and `side` to its left (+x with its bow to +z), and `up` over the water. */
function put(m: Match, me: Player, o: Player, ahead: number, side = 0, animal = "goldfish", up = 0): Player {
  if (o.def.id !== animal) setAnimal(o, animal);
  o.cpu = false;
  o.out = 0;
  const [fx, fz] = [Math.sin(me.heading), Math.cos(me.heading)];
  lay(o, me.x + fx * ahead + fz * side, me.z + fz * ahead - fx * side);
  o.y = m.field.surfaceAt(o.x, o.z) + up;
  o.vy = 0;
  o.onSurface = up === 0;
  o.medium = up > 0 ? "air" : "water";
  o.shieldT = o.starT = o.stun = 0;
  o.hp = o.maxHp;
  o.carrying = -1;
  return o;
}

const STILL = (): Input => NO_INPUT;

/** Runs `s` seconds of `input` (everyone else does `others`) and gathers the events. */
function run(m: Match, s: number, input: Pad = {}, each?: (t: number) => void, others: (p: Player) => Input = STILL): SimEvent[] {
  const seen: SimEvent[] = [];
  const n = Math.round(s / STEP);
  for (let i = 0; i < n; i++) {
    step(m, { ...NO_INPUT, ...input }, others);
    seen.push(...m.events);
    each?.((i + 1) * STEP);
  }
  return seen;
}

/** FIRE tapped the way a phone sends it: down for a tenth of a second, with what its button showed, and let go. */
function tap(m: Match, then = 1.6, each?: (t: number) => void, others?: (p: Player) => Input): SimEvent[] {
  const seen = run(m, 0.1, { fire: true, bite: fireBites(m, m.players[0]) }, each, others);
  seen.push(...run(m, then, {}, each && ((t) => each(t + 0.1)), others));
  return seen;
}

const kinds = <K extends SimEvent["kind"]>(seen: SimEvent[], kind: K) => seen.filter((e): e is Extract<SimEvent, { kind: K }> => e.kind === kind);

describe("Shark Carrier: the bite", () => {
  it("a tap of FIRE takes a whole swimmer, from alongside out to fourteen meters", () => {
    for (const [ahead, side] of [[4, 2], [7, 0], [6, 6], [10, -5], [14, 0], [2.5, -7]]) {
      const { m, me, foe } = atSea();
      put(m, me, foe, ahead, side);
      const seen = tap(m);
      expect([ahead, side, foe.out > 0, foe.killedBy]).toEqual([ahead, side, true, me.id]);
      expect(kinds(seen, "chomp").map((e) => [e.player, e.n])).toEqual([[me.id, 1]]);
      expect(kinds(seen, "mortar")).toHaveLength(0);
    }
  });

  it("surges to reach them: a good way at one far off, hardly at one alongside", () => {
    const goes = (ahead: number): number => {
      const { m, me, foe } = atSea();
      put(m, me, foe, ahead);
      const z = me.z;
      let far = 0;
      tap(m, 1.2, () => (far = Math.max(far, me.z - z)));
      return far;
    };
    expect(goes(14)).toBeGreaterThan(6);
    expect(goes(6)).toBeLessThan(3);
  });

  it("isn't on offer astern, far off, overhead, under water, for a teammate or with nobody there: FIRE is the gun's", () => {
    const cases: Array<[string, (s: ReturnType<typeof atSea>) => void]> = [
      ["nobody", () => {}],
      ["astern", ({ m, me, foe }) => void put(m, me, foe, -8)],
      ["far off", ({ m, me, foe }) => void put(m, me, foe, 19)],
      ["overhead", ({ m, me, foe }) => void put(m, me, foe, 8, 0, "raven", 9)],
      ["a teammate", ({ m, me, pal }) => void put(m, me, pal, 8)],
      ["knocked out", ({ m, me, foe }) => void (put(m, me, foe, 8).out = 5)],
      ["under water", ({ m, me, foe }) => void (put(m, me, foe, 8, 0, "croc").diving = true)],
    ];
    for (const [what, set] of cases) {
      const s = atSea();
      set(s);
      expect([what, bitePrey(s.m, s.me)]).toEqual([what, null]);
      expect([what, fireBites(s.m, s.me)]).toEqual([what, false]);
    }
    const { m, me, foe } = atSea();
    put(m, me, foe, -8);
    const seen = tap(m);
    expect([kinds(seen, "bite").length, kinds(seen, "mortar").length, foe.out]).toEqual([0, 1, 0]);
  });

  it("goes for the nearest to its bow of those in reach", () => {
    const { m, me, foes } = atSea();
    put(m, me, foes[0], 9, 9);
    put(m, me, foes[1], 10, 1);
    put(m, me, foes[2], 14, -2);
    expect(bitePrey(m, me)).toBe(foes[1]);
  });

  it("holding FIRE with a rival in reach still aims the gun: a shell goes up and nobody is bitten", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const aim = { fire: true, bite: true, dirX: 0, dirZ: 1, aimPitch: 0.5 };
    const seen = run(m, 0.9, aim, () => put(m, me, foe, 9));
    expect(me.scopeT).toBeGreaterThan(0.5);
    seen.push(...run(m, 0.2, {}, () => put(m, me, foe, 9)));
    expect([kinds(seen, "bite").length, kinds(seen, "mortar").length]).toEqual([0, 1]);
  });

  it("does what the button showed as FIRE went down, whatever has come or gone by the time it's let go", () => {
    // It showed the gun: a rival who slips into reach while it's down changes nothing.
    const a = atSea();
    const seen = run(a.m, 0.1, { fire: true, bite: false });
    put(a.m, a.me, a.foe, 8);
    seen.push(...run(a.m, 1, {}));
    expect([kinds(seen, "bite").length, kinds(seen, "mortar").length]).toEqual([0, 1]);
    // It showed the jaws: they snap, though the rival is long gone.
    const b = atSea();
    const then = [...run(b.m, 0.1, { fire: true, bite: true }), ...run(b.m, 1.6, {})];
    expect([kinds(then, "chomp").map((e) => e.n), kinds(then, "mortar").length]).toEqual([[0], 0]);
  });

  it("bites while the gun is loading, and doesn't spend its shell", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    me.throwCd = 4;
    tap(m);
    expect(foe.out).toBeGreaterThan(0);
    const s = atSea();
    put(s.m, s.me, s.foe, 9);
    tap(s.m);
    expect(s.me.throwCd).toBe(0);
  });

  it("gapes for near half a second before it goes, and hurts nobody till its jaws shut", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 12);
    const z = me.z;
    let told = -1;
    let went = -1;
    let hurt = -1;
    let shut = -1;
    tap(m, 1.6, (t) => {
      if (told < 0 && m.events.some((e) => e.kind === "bite" && e.player === me.id && e.target === foe.id)) told = t;
      if (went < 0 && me.z - z > 0.8) went = t;
      if (hurt < 0 && foe.hp < foe.maxHp) hurt = t;
      if (shut < 0 && m.events.some((e) => e.kind === "chomp")) shut = t;
    });
    expect(told).toBeLessThan(0.15);
    expect(went - told).toBeGreaterThan(0.38);
    expect(hurt).toBeGreaterThan(went);
    expect(hurt).toBe(shut);
    expect(shut - told).toBeLessThan(1);
  });

  it("catches a swimmer who carries straight on across its bow", () => {
    for (const [ahead, from, pace] of [[10, -6, 14], [9, 5, -14], [13, -2, 10]]) {
      const { m, me, foe } = atSea();
      put(m, me, foe, ahead, from);
      const x = foe.x;
      const z = foe.z;
      const at = (t: number) => {
        if (foe.out > 0) return;
        Object.assign(foe, { x: x + pace * t, z, heading: (Math.sign(pace) * Math.PI) / 2, speed: Math.abs(pace), sx: pace, sz: 0, kx: 0, kz: 0 });
      };
      at(0);
      tap(m, 1.6, at);
      expect([ahead, from, pace, foe.out > 0]).toEqual([ahead, from, pace, true]);
    }
  });

  it("is beaten by a swimmer who turns off its line a third of a second after the jaws open, and by one who dives", () => {
    /** A swimmer at full tilt across the bow, steered as a person would: `late` seconds after the tell it does `then`. Whether it gets away whole. */
    const away = (animal: string, late: number, then: Pad): boolean => {
      const { m, me, foe } = atSea();
      put(m, me, foe, 11, -5, animal);
      foe.heading = Math.PI / 2;
      foe.speed = foe.sx = 14;
      let told = Infinity;
      let now = 0;
      tap(m, 1.6, (t) => {
        now = t;
        if (told === Infinity && m.events.some((e) => e.kind === "bite")) told = t;
      }, () => ({ ...NO_INPUT, dirX: 1, ...(now >= told + late ? then : {}) }));
      expect(told).toBeLessThan(0.2);
      return foe.hp === foe.maxHp && foe.out <= 0;
    };
    expect(away("goldfish", 99, {})).toBe(false);
    // Back the way it came, and off ahead of the ship.
    expect(away("goldfish", 0.33, { dirX: -1, dirZ: 0 })).toBe(true);
    expect(away("goldfish", 0.33, { dirX: -0.2, dirZ: 1 })).toBe(true);
    expect(away("croc", 0.33, { dive: true })).toBe(true);
  });

  it("snaps at where its prey was when they dive under it as FIRE goes up, and doesn't fire the gun instead", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9, 0, "croc");
    const seen = run(m, 0.1, { fire: true, bite: fireBites(m, me) });
    seen.push(...run(m, 1.6, {}, undefined, () => ({ ...NO_INPUT, dive: true })));
    expect(foe.hp).toBe(foe.maxHp);
    expect([kinds(seen, "chomp").map((e) => e.n), kinds(seen, "mortar").length]).toEqual([[0], 0]);
  });

  it("rests its jaws for a few seconds between bites", () => {
    const { m, me, foe } = atSea();
    const when: number[] = [];
    // FIRE mashed at somebody who never goes away.
    for (let i = 0; i < 180; i++) {
      put(m, me, foe, 9);
      me.throwCd = 9;
      if (run(m, 4 * STEP, i % 2 ? {} : { fire: true, bite: fireBites(m, me) }).some((e) => e.kind === "bite")) when.push(m.time);
    }
    expect(when.length).toBeGreaterThan(1);
    const gaps = when.slice(1).map((t, i) => t - when[i]);
    expect(Math.min(...gaps)).toBeGreaterThan(3);
    expect(Math.max(...gaps)).toBeLessThan(6);
  });

  it("takes less out of a ship than a rider has, whether its captain's aboard or away flying", () => {
    for (const away of [false, true]) {
      const { m, me, foe } = atSea();
      put(m, me, foe, 11, 0, "shark");
      foe.heading = Math.PI / 2;
      if (away) launch(m, foe, JETS);
      const hearts = () => (foe.craft > 0 ? foe.shipHp : foe.hp);
      const was = hearts();
      expect(was).toBe(5);
      expect(bitePrey(m, me)).toBe(foe);
      const seen = tap(m, 1.2);
      const took = was - hearts();
      expect([away, took >= 1 && took <= 2]).toEqual([away, true]);
      expect(kinds(seen, "chomp").map((e) => e.n)).toEqual([1]);
    }
  });

  it("catches a flyer coming in low over the water", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9, 0, "raven", 3);
    const { x, y, z } = foe;
    const seen = tap(m, 1.6, () => foe.out <= 0 && Object.assign(foe, { x, y, z, vy: 0, sx: 0, sz: 0, speed: 0 }));
    expect([kinds(seen, "chomp").map((e) => e.n), foe.out > 0]).toEqual([[1], true]);
  });

  it("takes everybody in its jaws at once, and no teammate", () => {
    const { m, me, foes, pal } = atSea();
    put(m, me, foes[0], 9, 0.8);
    put(m, me, foes[1], 9.5, -1);
    put(m, me, pal, 9, 0);
    const seen = tap(m);
    expect(foes.slice(0, 2).map((p) => p.out > 0)).toEqual([true, true]);
    expect(pal.hp).toBe(pal.maxHp);
    expect(kinds(seen, "chomp").map((e) => e.n)).toEqual([2]);
  });

  it("lands on things the way any close blow does: a rival's heal flag in its jaws takes a hit", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    m.healFlags.push({ id: 1, owner: foe.id, team: foe.team, x: foe.x, y: foe.y, z: foe.z, radius: 5, life: 60, shieldT: 0, hitsLeft: 1, healTick: 0 });
    tap(m);
    expect(m.healFlags).toHaveLength(0);
  });

  it("lets go when it's stunned in the middle of it", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 12);
    const seen = tap(m, 1.6, (t) => {
      if (Math.abs(t - 0.3) < STEP / 2) me.stun = 0.5;
    });
    expect([kinds(seen, "bite").length, kinds(seen, "chomp").length, foe.hp]).toEqual([1, 0, foe.maxHp]);
  });
});

// ---- Up a channel, where it's for (Harbor City, see tide.ts) ---------------------------------------------------------

const LANES = channelMarks(CONQUEST_MAP.scale * CONQUEST_MAP.wide, CONQUEST_MAP.scale).lanes;

function harbor(seed: number, perTeam: number, difficulty: Difficulty = "medium"): Match {
  const m = createMatch({ seed, humanAnimal: "shark", perTeam, duration: 900, flagsPerTeam: 0, mode: "conquest", world: "harbor", difficulty });
  m.time = 85;
  for (const p of m.players) {
    p.cpu = false;
    p.out = 9999;
  }
  m.players[0].out = 0;
  return m;
}

describe("Shark Carrier: the bite, as the game loads it", () => {
  // bite.ts and sim.ts need each other, so whichever is asked for first is read last. The game asks for sim.ts.
  it("gapes, surges and snaps with sim.ts asked for first too", async () => {
    vi.resetModules();
    const fresh = { ...(await import("./sim")), ...(await import("./bite")) };
    const { m, me, foe } = atSea();
    put(m, me, foe, 13);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 100; i++) {
      fresh.step(m, { ...NO_INPUT, fire: i < 6, bite: true }, STILL);
      seen.push(...m.events);
    }
    expect(seen.filter((e) => e.kind === "bite" || e.kind === "chomp").map((e) => e.kind)).toEqual(["bite", "chomp"]);
    expect([foe.out > 0, fresh.BITE.reach]).toEqual([true, 15]);
  });
});

describe("Shark Carrier: the bite up a channel", () => {
  it("never runs aground, whoever it goes for, from anywhere in a channel", () => {
    const m = harbor(3, 2);
    const [me] = m.players;
    const foe = m.players.find((p) => p.team !== me.team)!;
    const sea = seaRoom(m.field);
    let bites = 0;
    for (const lane of LANES) {
      for (const [x, z] of lane.slice(1)) {
        for (let k = 0; k < 8; k++) {
          m.time = 85;
          me.out = 0;
          me.hp = me.maxHp;
          me.bombCd = me.bashT = me.scopeT = 0;
          me.throwCd = 9;
          lay(me, x, z, (k / 8) * Math.PI * 2);
          put(m, me, foe, 13, k % 2 ? 3 : -3);
          const seen = tap(m, 1.1, () => {
            const water = m.field.level - m.field.heightAt(me.x, me.z);
            if (water < 0.9 || sea.room(me.x, me.z) < HULL_ROOM * 0.5) throw new Error(`aground at ${me.x.toFixed(0)}, ${me.z.toFixed(0)}: ${water.toFixed(2)} m of water`);
          });
          bites += kinds(seen, "bite").length;
        }
      }
    }
    expect(bites).toBeGreaterThan(20);
  });

  it("isn't on offer for a rival too far inland for its jaws", () => {
    const m = harbor(3, 2);
    const [me] = m.players;
    const foe = m.players.find((p) => p.team !== me.team)!;
    const sea = seaRoom(m.field);
    let banks = 0;
    for (const lane of LANES)
      for (const [x, z] of lane)
        for (let k = 0; k < 12; k++) {
          const h = (k / 12) * Math.PI * 2;
          // As far over that way as a ship can lie, with its bow to the bank.
          let s = 0;
          while (s < 40 && sea.room(x + Math.sin(h) * (s + 0.5), z + Math.cos(h) * (s + 0.5)) >= HULL_ROOM) s += 0.5;
          if (s === 0 || s >= 40 || sea.room(x + Math.sin(h) * (s + 4), z + Math.cos(h) * (s + 4)) > 0.5) continue;
          banks++;
          lay(me, x + Math.sin(h) * s, z + Math.cos(h) * s, h);
          put(m, me, foe, 14.5, 0, "wolf");
          foe.y = m.field.surfaceAt(foe.x, foe.z);
          expect(bitePrey(m, me)).toBeNull();
          // One on the bank right by it is another matter.
          put(m, me, foe, 7, 0, "wolf");
          if (foe.y < m.field.level + 2) expect(bitePrey(m, me)).toBe(foe);
        }
    expect(banks).toBeGreaterThan(10);
  });

  it("goes where its jaws take it while the ebb is carrying ships out: it isn't dragged back open-mouthed", () => {
    for (const lane of LANES) {
      const m = harbor(3, 2);
      const [me] = m.players;
      const foe = m.players.find((p) => p.team !== me.team)!;
      const [[ax, az], [bx, bz]] = lane.slice(-2);
      const h = Math.atan2(bx - ax, bz - az);
      m.time = 127;
      lay(me, ax, az, h);
      // It's on its way out by then, whichever way it points.
      run(m, 0.5);
      expect((me.x - ax) * Math.sin(h) + (me.z - az) * Math.cos(h)).toBeLessThan(-3);
      put(m, me, foe, 12);
      const [x, z] = [me.x, me.z];
      let on = 0;
      const seen = tap(m, 1.1, () => (on = Math.max(on, (me.x - x) * Math.sin(h) + (me.z - z) * Math.cos(h))));
      expect(on).toBeGreaterThan(4);
      expect(kinds(seen, "chomp").map((e) => e.n)).toEqual([1]);
      // And the sea has it again once they're shut.
      const [u, w] = [me.x, me.z];
      run(m, 1);
      expect((me.x - u) * Math.sin(h) + (me.z - w) * Math.cos(h)).toBeLessThan(-6);
    }
  });

  it("is out at sea before the channel shuts all the same, biting inland every time its jaws are rested", () => {
    for (const lane of LANES) {
      // (From one rest to the next, so some bite comes at the worst moment there is.)
      for (let wait = 0; wait < BITE.rest; wait += 0.4) {
        const m = harbor(3, 2);
        const [me] = m.players;
        const foe = m.players.find((p) => p.team !== me.team)!;
        m.time = 120;
        const [bx, bz] = lane[lane.length - 1];
        lay(me, bx, bz);
        me.bombCd = wait;
        let bites = 0;
        let shut = false;
        while (m.time < 160) {
          if (me.bombCd <= 0 && !lowRoom(m.field).open(me.x, me.z)) {
            me.heading = Math.atan2(bx - me.x, bz - me.z);
            put(m, me, foe, 14);
            bites += kinds(tap(m, 0.02), "bite").length;
          }
          step(m, NO_INPUT, STILL);
          const water = m.field.level - m.field.heightAt(me.x, me.z);
          if (water < 0.1) throw new Error(`aground at ${me.x.toFixed(0)}, ${me.z.toFixed(0)}, ${m.time.toFixed(1)} s: ${water.toFixed(2)} m of water`);
          if (shut || m.field.level >= -0.31) continue;
          shut = true;
          expect(lowRoom(m.field).open(me.x, me.z), `still in at ${me.x.toFixed(0)}, ${me.z.toFixed(0)}, the first bite after ${wait.toFixed(1)} s`).toBe(true);
        }
        expect([shut, bites > 2]).toEqual([true, true]);
      }
    }
  });

  it("pulls up short of a ship's side rather than run through it", () => {
    for (const turned of [0, Math.PI / 2]) {
      const { m, me, foe } = atSea();
      put(m, me, foe, 13, 0, "shark");
      foe.heading = turned;
      let near = Infinity;
      const seen = tap(m, 1.2, () => (near = Math.min(near, Math.hypot(shipAt(foe).x - me.x, shipAt(foe).z - me.z))));
      expect(kinds(seen, "chomp").map((e) => e.n)).toEqual([1]);
      expect(near).toBeGreaterThan(7);
    }
  });
});

describe("Shark Carrier: the bite online", () => {
  const go = (i: number): Input => ({ ...NO_INPUT, fire: i >= 10 && i < 16, bite: true, dirX: 0.3, dirZ: 1 });

  it("what the button showed goes along with the press", () => {
    const from = new InputSender();
    const to = new InputQueue();
    for (const press of [{ fire: true, bite: true }, { fire: true }, { fire: false }]) from.add({ ...NO_INPUT, ...press });
    to.push(JSON.parse(JSON.stringify(from.frames())) as unknown[]);
    expect([to.next(), to.next(), to.next()].map((i) => [!!i.fire, !!i.bite])).toEqual([[true, true], [true, false], [false, false]]);
  });

  it("a guest's own guess swings, surges and stops as the host's ship does, and hurts and tells nobody", () => {
    const host = atSea();
    const guest = atSea();
    for (const s of [host, guest]) put(s.m, s.me, s.foe, 12, 4);
    let apart = 0;
    let far = 0;
    const from = host.me.z;
    for (let i = 0; i < 120; i++) {
      step(host.m, go(i), STILL);
      predict(guest.m, guest.me, go(i));
      // (The host's word on who's knocked out comes later than this.)
      if (host.foe.out > 0) break;
      apart = Math.max(apart, Math.hypot(host.me.x - guest.me.x, host.me.z - guest.me.z), Math.abs(host.me.heading - guest.me.heading));
      far = Math.max(far, host.me.z - from);
    }
    expect(host.foe.out).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(4);
    expect(apart).toBeLessThan(0.02);
    expect(guest.foe.hp).toBe(guest.foe.maxHp);
    expect(guest.m.events.filter((e) => e.kind === "bite" || e.kind === "chomp")).toHaveLength(0);
  });

  it("carries on from the host's word in the middle of one, over both wires", () => {
    const wires: Array<(s: ReturnType<typeof atSea>) => Partial<Record<string, unknown>>> = [
      ({ me }) => JSON.parse(JSON.stringify(encodeMe(me))) as Partial<Record<string, unknown>>,
      ({ m, me }) => decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!.me as Partial<Record<string, unknown>>,
    ];
    for (const wire of wires) {
      for (const cut of [14, 30, 46, 60]) {
        const host = atSea();
        const guest = atSea();
        for (const s of [host, guest]) put(s.m, s.me, s.foe, 12, 4);
        for (let i = 0; i < cut; i++) step(host.m, go(i), STILL);
        applyMe(guest.m, wire(host));
        if (host.foe.out > 0) guest.foe.out = 9;
        for (let i = cut; i < 90; i++) {
          step(host.m, go(i), STILL);
          predict(guest.m, guest.me, go(i));
        }
        expect(Math.hypot(host.me.x - guest.me.x, host.me.z - guest.me.z)).toBeLessThan(0.9);
        // And both know how long the jaws still rest.
        expect(host.me.bombCd).toBeGreaterThan(1);
        expect(guest.me.bombCd).toBeCloseTo(host.me.bombCd, 1);
      }
    }
  });

  it("its two events are fit to play on a guest's phone, and broken ones aren't", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 12);
    const seen = tap(m).filter((e) => e.kind === "bite" || e.kind === "chomp");
    expect(seen.map((e) => e.kind)).toEqual(["bite", "chomp"]);
    for (const e of seen) {
      expect(eventOk(JSON.parse(JSON.stringify(e)), m.players.length)).toBe(true);
      expect(eventOk({ ...e, player: 99 }, m.players.length)).toBe(false);
    }
  });
});

describe("Shark Carrier: the bite and computer players", () => {
  /** A rival captain up a channel, with `foe` lying `ahead` of it (astern, if it's less than 0) till the jaws go for it. */
  const captain = (seed: number, difficulty: Difficulty, ahead: number, s: number): { seen: SimEvent[]; me: Player; foe: Player } => {
    const m = harbor(seed, 4, difficulty);
    const [foe] = m.players;
    const me = m.players.find((p) => p.team !== foe.team)!;
    setAnimal(me, "shark");
    me.out = 0;
    me.hp = me.maxHp;
    lay(me, ...LANES[1][3]);
    me.cpu = true;
    // (Its planes are for another test.)
    me.specialCd = 99;
    const seen: SimEvent[] = [];
    for (let i = 0; i < s / STEP; i++) {
      if (me.bashT <= 0 && !seen.some((e) => e.kind === "bite")) put(m, me, foe, ahead);
      seen.push(...run(m, STEP));
    }
    return { seen, me, foe };
  };
  const bites = (difficulty: Difficulty, ahead: number, s: number, n: number): number => {
    let k = 0;
    for (let seed = 1; seed <= n; seed++) if (kinds(captain(seed, difficulty, ahead, s).seen, "bite").length) k++;
    return k;
  };

  it("a captain bites a rival lying in reach of its jaws, and lets one astern be", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { seen, me, foe } = captain(seed, "medium", 10, 6);
      expect([seed, kinds(seen, "bite").length > 0, kinds(seen, "ko").some((e) => e.player === foe.id && e.by === me.id)]).toEqual([seed, true, true]);
      expect(kinds(captain(seed, "medium", -9, 4).seen, "bite")).toHaveLength(0);
    }
  });

  it("a better captain is quicker to it", () => {
    expect(bites("hard", 10, 1.2, 20)).toBeGreaterThan(bites("easy", 10, 1.2, 20) + 2);
  });

  it("computer swimmers get out of its way, the better ones more often, and none of them always", () => {
    /** The share of bites at rivals swimming about near a person's ship that catch them. */
    const caught = (difficulty: Difficulty): number => {
      let bites = 0;
      let n = 0;
      for (let seed = 1; seed <= 90; seed++) {
        const m = harbor(seed, 4, difficulty);
        const [me] = m.players;
        const foe = m.players.find((p) => p.team !== me.team)!;
        lay(me, ...LANES[1][3], (seed % 8) * 0.8);
        put(m, me, foe, 14, (seed % 5) * 3 - 6, seed % 2 ? "goldfish" : "croc");
        foe.cpu = true;
        foe.heading = seed;
        for (let i = 0; i < 120 && (i < 30 || !fireBites(m, me)); i++) run(m, STEP);
        if (!fireBites(m, me)) continue;
        bites++;
        foe.hp = foe.maxHp;
        if (kinds(tap(m, 1.2), "chomp").some((e) => e.n > 0)) n++;
      }
      expect(bites).toBeGreaterThan(40);
      return n / bites;
    };
    const [easy, medium, hard] = (["easy", "medium", "hard"] as const).map(caught);
    expect(easy).toBeGreaterThan(medium + 0.1);
    expect(medium).toBeGreaterThan(hard);
    expect(hard).toBeGreaterThan(0.2);
  });
});

describe("FIRE aboard the ship", () => {
  /**
   * A thumb on FIRE, as main.ts hears it: `pad(t)` is whether it's down at `t` seconds. Plays `s` seconds of the match
   * with what the button makes of it, and gathers the events and what the button said each step.
   */
  function thumb(m: Match, s: number, pad: (t: number) => boolean, each?: () => void) {
    const me = m.players[0];
    const button = new BiteButton();
    const seen: SimEvent[] = [];
    const said: Array<{ t: number; on: boolean; aims: boolean }> = [];
    let was = false;
    for (let i = 0; i < Math.round(s / STEP); i++) {
      const t = i * STEP;
      const down = pad(t);
      const press = button.step(m, me, down && !was, down, STEP);
      was = down;
      said.push({ t, on: button.on, aims: press.aims });
      step(m, { ...NO_INPUT, fire: press.fire, bite: press.bite, throwPressed: press.shoots }, STILL);
      seen.push(...m.events);
      each?.();
    }
    return { seen, said, count: (k: SimEvent["kind"]) => kinds(seen, k).length };
  }
  const tapAt = (...at: number[]) => (t: number) => at.some((a) => t >= a && t < a + 0.08);

  it("is the bite with a rival in reach, and the gun's without one", () => {
    const { m, me, foe } = atSea();
    const button = new BiteButton();
    const on = (ahead: number): boolean => {
      put(m, me, foe, ahead);
      button.step(m, me, false, false, STEP);
      return button.on;
    };
    expect([on(20), on(14.5), on(BITE.reach + 1), on(BITE.reach + 2), on(BITE.reach + 1)]).toEqual([false, true, true, false, false]);
  });

  it("tapped, it bites and never sets the gun off; with nobody near, it's the gun's", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const bite = thumb(m, 2, tapAt(0.1));
    expect([bite.count("bite"), bite.count("mortar"), foe.out > 0]).toEqual([1, 0, true]);
    expect(bite.said.some((s) => s.aims)).toBe(false);
    const alone = atSea();
    const gun = thumb(alone.m, 1, tapAt(0.1));
    expect([gun.count("bite"), gun.count("mortar")]).toEqual([0, 1]);
  });

  it("bites on a tap so quick it was up again before the game looked", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const button = new BiteButton();
    const seen: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      const press = button.step(m, me, i === 3, false, STEP);
      step(m, { ...NO_INPUT, fire: press.fire, bite: press.bite, throwPressed: press.shoots }, STILL);
      seen.push(...m.events);
    }
    expect([kinds(seen, "bite").length, kinds(seen, "mortar").length]).toEqual([1, 0]);
  });

  it("held, it's the deck gun's: the aim comes up a quarter second later, and letting go fires", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const { said, count } = thumb(m, 1.5, (t) => t >= 0.1 && t < 1.1, () => put(m, me, foe, 9));
    const up = said.find((s) => s.aims)!;
    expect(up.t).toBeGreaterThan(0.1 + BITE.tap - 0.05);
    expect(up.t).toBeLessThan(0.1 + BITE.tap + 0.05);
    // And says so from then on: it's the gun's till it's let go.
    for (const s of said) if (s.t > up.t && s.t < 1.05) expect([s.t, s.on, s.aims]).toEqual([s.t, false, true]);
    expect([count("bite"), count("mortar")]).toEqual([0, 1]);
  });

  it("hammered through a bite, it doesn't set the gun off as well, but a moment later it's the gun's again", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const hammer = (t: number): boolean => t < 1.35 && t % 0.16 < 0.09;
    const { count } = thumb(m, 1.5, hammer);
    expect([count("bite"), count("chomp"), count("mortar")]).toEqual([1, 1, 0]);
    const then = atSea();
    put(then.m, then.me, then.foe, 9);
    const next = thumb(then.m, 2.4, (t) => hammer(t) || tapAt(2)(t));
    expect([next.count("bite"), next.count("chomp"), next.count("mortar")]).toEqual([1, 1, 1]);
  });
});

describe("your own bite on a joining phone", () => {
  it("is heard the moment its own ship bites, once open and once shut, though the host's word comes a step early or late", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const own = new OwnBite();
    const button = new BiteButton();
    const heard: string[] = [];
    let opened = 0;
    for (let i = 0; i < 90; i++) {
      const press = button.step(m, me, i === 3, i >= 3 && i < 8, STEP);
      predict(m, me, { ...NO_INPUT, fire: press.fire, bite: press.bite });
      if (!opened && me.bashT > 0) opened = i;
      const say = own.step(me);
      if (say) heard.push(`${say} ${say === "bite" ? i - opened : me.bashT <= BITE.tail}`);
      // (The host's word, now and then, a step behind or ahead of its own.)
      if (i % 4 === 0 && me.bashT > 0) me.bashT = Math.max(0.01, me.bashT + (i % 8 ? STEP : -STEP));
    }
    expect(heard).toEqual(["bite 0", "chomp true"]);
  });

  it("says nothing more of one the host wouldn't have", () => {
    const { m, me, foe } = atSea();
    put(m, me, foe, 9);
    const own = new OwnBite();
    me.bashT = BITE.tail + 0.7;
    expect(own.step(me)).toBe("bite");
    me.bashT = 0;
    expect([own.step(me), own.step(me)]).toEqual([null, null]);
  });
});
