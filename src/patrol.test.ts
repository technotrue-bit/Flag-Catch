import { describe, expect, it } from "vitest";
import { ANIMALS, flies, shunsWater } from "./animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { allowedOn } from "./lineup";
import { tellsTeam } from "./net/room";
import { applyMe, applySnap, encodeSnap } from "./net/snap";
import { COP, bumperOf, camouflaged, held, inSlipstream, onStrip, spinning } from "./patrol";
import { type Input, type Match, NO_INPUT, STEP, type SimEvent, createMatch, predict, setAnimal, step as stepAll, tune } from "./sim";
import { hidden, unseen } from "./stealth";
import { isWater, surfaceHeight } from "./terrain";
import { WORLD_IDS } from "./worlds";

type P = Match["players"][number];

/** You in the patrol truck at home, everyone else parked far off and harmless but for a teammate and two rivals. */
function setup(foeAnimal = "wolf", mateAnimal = "lion"): { m: Match; me: P; mate: P; foe: P; foe2: P } {
  const m = createMatch({ seed: 7, humanAnimal: "python", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  for (const p of m.players) {
    p.cpu = p.id !== 0;
    p.stun = 999;
    p.x = p.team === 0 ? -70 : 70;
    p.z = 0;
  }
  const me = m.players[0];
  const mate = m.players.find((p) => p.team === 0 && p !== me)!;
  const [foe, foe2] = m.players.filter((p) => p.team === 1);
  setAnimal(foe, foeAnimal);
  setAnimal(foe2, "lion");
  setAnimal(mate, mateAnimal);
  for (const p of [me, mate, foe]) {
    p.cpu = false;
    p.stun = 0;
  }
  return { m, me, mate, foe, foe2 };
}

/** A spot with `len` meters of level (give or take `rough`), dry (or wet) ground north of it, and `wide` to each side. */
function runway(len: number, wet = false, wide = 0, rough = wide ? 2 : 0.8): [number, number] {
  for (let x = -46; x <= 46; x += 2) {
    for (let z = -70; z <= 70 - len; z += 2) {
      const h = surfaceHeight(x, z);
      let ok = true;
      for (let d = -2; d <= len && ok; d++)
        for (let s = -wide; s <= wide && ok; s += Math.max(1, wide)) if (isWater(x + s, z + d) !== wet || Math.abs(surfaceHeight(x + s, z + d) - h) > rough) ok = false;
      if (ok) return [x, z];
    }
  }
  throw new Error("no runway");
}

function put(p: P, x: number, z: number, heading = 0): void {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z) + (flies(p.def) ? tune.flyHeight : 0);
  p.vy = p.speed = p.kx = p.kz = p.shieldT = 0;
  // (No hearts growing back on their own meanwhile.)
  p.healCd = 99;
  p.sx = p.sz = 0;
  p.heading = heading;
  p.onSurface = !flies(p.def);
  p.medium = isWater(x, z) ? "water" : "land";
}

const hold = (extra: Partial<Input>): Input => ({ ...NO_INPUT, ...extra });
const GO = hold({ dirZ: 1 });
const TAP = hold({ throwPressed: true });
const MODE = hold({ dive: true });
const GRAPPLE = hold({ guard: true });
const SPIKES = hold({ special: true });
/** Steps for `seconds`, and every event on the way. The others do what `other` says. */
function run(m: Match, input: Input, seconds: number, other: (p: P) => Input = () => NO_INPUT, each?: () => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP - 1e-6; i++) {
    stepAll(m, input, other);
    seen.push(...m.events);
    each?.();
  }
  return seen;
}
const kinds = (es: SimEvent[], kind: SimEvent["kind"]) => es.filter((e) => e.kind === kind);
/** Into pursuit, lights on, and ready to go. */
function chase(m: Match, me: P): void {
  run(m, MODE, STEP);
  run(m, NO_INPUT, COP.shift + 0.05);
  expect(me.pursuit).toBe(true);
}
/** `me` with hold of `foe`, a few meters ahead on clear ground. */
function caught(foeAnimal = "wolf") {
  const s = setup(foeAnimal);
  const [x, z] = runway(20, false, 4, 2.5);
  put(s.me, x, z);
  put(s.foe, x, z + 5);
  chase(s.m, s.me);
  const es = run(s.m, GRAPPLE, COP.grabLock + 0.05);
  expect(kinds(es, "grapple")).toMatchObject([{ player: s.foe.id, by: s.me.id }]);
  return { ...s, x, z };
}
/** `me` sat still till it's hidden. */
function hide(s: ReturnType<typeof setup>, x: number, z: number): SimEvent[] {
  put(s.me, x, z);
  const es = run(s.m, NO_INPUT, COP.still + 0.05);
  expect(camouflaged(s.me)).toBe(true);
  return es;
}

describe("the Patrol Python", () => {
  it("is a tank with a mode button, that plays wherever the Dozer Mammoth does", () => {
    const def = ANIMALS.python;
    expect([def.name, def.style, def.weapon, def.ability, def.beat]).toEqual(["Patrol Python", "guardian", "sideguns", "patrol", true]);
    expect([shunsWater(def), flies(def), !!def.ship]).toEqual([true, false, false]);
    for (const world of WORLD_IDS) expect(allowedOn("python", world), world).toBe(allowedOn("mammoth", world));
    const { me, mate } = setup();
    expect(me.maxHp).toBeGreaterThan(mate.maxHp);
  });

  it("starts out in cruiser mode, and its mode button goes to pursuit and back, a press at a time", () => {
    const { m, me } = setup();
    const [x, z] = runway(16);
    put(me, x, z);
    expect(me.pursuit).toBe(false);
    expect(kinds(run(m, MODE, 1.5), "patrolMode")).toMatchObject([{ player: me.id, pursuit: true }]);
    expect(me.pursuit).toBe(true);
    run(m, NO_INPUT, STEP);
    expect(kinds(run(m, MODE, STEP), "patrolMode")).toMatchObject([{ pursuit: false }]);
    expect(me.pursuit).toBe(false);
  });

  describe("pursuit: the side guns", () => {
    it("fire a round a tap, out of one side and then the other", () => {
      const { m, me } = setup();
      const [x, z] = runway(20);
      put(me, x, z);
      chase(m, me);
      const sides: number[] = [];
      for (let i = 0; i < 4; i++) {
        const before = m.fires.length;
        const es = kinds(run(m, TAP, STEP), "copShot");
        expect(es.length).toBe(1);
        expect(m.fires.length).toBe(before + 1);
        sides.push(Math.sign(m.fires[m.fires.length - 1].x - me.x));
        run(m, NO_INPUT, 0.5);
      }
      expect(sides).toEqual([sides[0], -sides[0], sides[0], -sides[0]]);
    });

    it("take a heart a round that lands, and nothing when it doesn't", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      put(foe, x, z + 10);
      chase(m, me);
      foe.hp = foe.maxHp;
      run(m, TAP, STEP);
      run(m, NO_INPUT, 0.6);
      expect(foe.hp).toBe(foe.maxHp - 1);
      foe.stun = 0;
      foe.hp = foe.maxHp;
      put(foe, x + 7, z + 7);
      run(m, TAP, STEP);
      run(m, NO_INPUT, 0.6);
      expect(foe.hp).toBe(foe.maxHp);
    });

    it("stay in while it's cruising", () => {
      const { m, me } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      expect(kinds(run(m, TAP, STEP), "copShot").length).toBe(0);
      expect(m.fires.length).toBe(0);
    });
  });

  describe("pursuit: the grapple", () => {
    it("gets ready as it's held, locks on only up close, and catches them", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(24, false, 4, 2.5);
      put(me, x, z);
      put(foe, x, z + 14);
      chase(m, me);
      const far = run(m, GRAPPLE, 2);
      expect(kinds(far, "grabReady").length).toBe(1);
      expect(kinds(far, "grapple").length).toBe(0);
      expect(me.specialCd).toBe(0);
      run(m, NO_INPUT, 0.1);
      put(foe, x, z + 6);
      const near = run(m, GRAPPLE, COP.grabLock - 0.1);
      expect(kinds(near, "grabReady").length).toBe(1);
      expect(kinds(near, "grapple").length).toBe(0);
      expect(me.lockTarget).toBe(foe.id);
      expect(kinds(run(m, GRAPPLE, 0.15), "grapple")).toMatchObject([{ player: foe.id, by: me.id }]);
      expect(held(foe)).toBe(true);
      expect(me.hookOn).toBe(foe.id);
    });

    it("holds them back: on its line they get nowhere", () => {
      const { m, me, foe, x } = caught();
      run(m, NO_INPUT, 2, (p) => (p === foe ? GO : NO_INPUT));
      const [bx, , bz] = bumperOf(me);
      expect(Math.hypot(foe.x - bx, foe.z - bz)).toBeLessThan(COP.line + 0.1);
      expect(Math.abs(me.x - x)).toBeLessThan(0.5);
      expect(held(foe)).toBe(true);
    });

    it("leaves them open to its team's shots, and able to shoot back", () => {
      const { m, mate, foe } = caught();
      foe.hp = foe.maxHp;
      put(mate, foe.x, foe.z + 9, Math.PI);
      const es = run(m, NO_INPUT, 1.2, (p) => (p === mate ? TAP : p === foe ? TAP : NO_INPUT));
      expect(foe.hp).toBeLessThan(foe.maxHp);
      expect(es.some((e) => "player" in e && e.player === foe.id && e.kind !== "hit" && e.kind !== "sting")).toBe(true);
    });

    it("lasts four seconds, less if they mash JUMP, and takes fifteen to come back", () => {
      const s = caught();
      expect(s.me.specialCd).toBeGreaterThan(14.8);
      const es = run(s.m, NO_INPUT, COP.hold + 0.1);
      expect(kinds(es, "grappleEnd")).toMatchObject([{ player: s.foe.id, by: s.me.id, broke: false }]);
      expect(held(s.foe)).toBe(false);
      expect(s.me.hookOn).toBe(-1);
      run(s.m, NO_INPUT, 10.5);
      expect(s.me.specialCd).toBeGreaterThan(0);
      run(s.m, NO_INPUT, 0.6);
      expect(s.me.specialCd).toBe(0);
      const masher = caught();
      let t = 0;
      for (; held(masher.foe) && t < 5; t += STEP) stepAll(masher.m, NO_INPUT, (p) => (p === masher.foe ? hold({ jump: Math.floor(t / 0.1) % 2 === 0 }) : NO_INPUT));
      expect(t).toBeLessThan(2.4);
      expect(t).toBeGreaterThan(1.2);
    });

    it("slips when the truck is hit, and goes with the truck", () => {
      const { m, me, foe, foe2 } = caught();
      foe2.stun = 0;
      foe2.cpu = false;
      put(foe2, me.x, me.z - 8);
      const before = foe.hookT;
      me.hp = me.maxHp;
      for (let i = 0; i < 60 && me.hp >= me.maxHp; i++) stepAll(m, NO_INPUT, (p) => (p === foe2 ? TAP : NO_INPUT));
      expect(me.hp).toBeLessThan(me.maxHp);
      expect(foe.hookT).toBeLessThan(before - 1);
      me.out = 3;
      run(m, NO_INPUT, STEP * 2);
      expect(held(foe)).toBe(false);
    });

    it("hauls a flyer down that comes within reach, and can't hold a ship or a shielded rival", () => {
      const s = setup("parrot");
      const [x, z] = runway(20, false, 4, 2.5);
      put(s.me, x, z);
      put(s.foe, x, z + 5);
      chase(s.m, s.me);
      s.foe.alt = 3;
      const hover = (p: P) => (p === s.foe ? NO_INPUT : NO_INPUT);
      run(s.m, GRAPPLE, COP.grabLock + 0.6, hover, () => {
        if (!held(s.foe)) {
          s.foe.x = x;
          s.foe.z = z + 5;
          s.foe.y = s.me.y + 3;
          s.foe.alt = 3;
        }
      });
      expect(held(s.foe)).toBe(true);
      run(s.m, NO_INPUT, 1);
      expect(s.foe.alt).toBeLessThan(1.6);

      const t = setup();
      put(t.me, x, z);
      put(t.foe, x, z + 5);
      chase(t.m, t.me);
      t.foe.shieldT = 3;
      expect(kinds(run(t.m, GRAPPLE, COP.grabLock + 0.3), "grapple").length).toBe(0);
    });
  });

  describe("cruiser: the slipstream", () => {
    /** Top speed of a teammate 8 m behind it, with the cruise on or off. */
    const follow = (on: boolean) => {
      const s = setup();
      const [x, z] = runway(44, false, 0, 3);
      put(s.me, x, z + 9);
      put(s.mate, x, z);
      if (on) run(s.m, TAP, STEP);
      expect(s.me.cruiseOn).toBe(on);
      const es = run(s.m, GO, 2.1, (p) => (p === s.mate ? GO : NO_INPUT));
      return { top: s.mate.speed, truck: s.me.speed, es, mate: s.mate, me: s.me };
    };

    it("FIRE turns the cruise on, which is quicker, and off again", () => {
      const [on, off] = [follow(true), follow(false)];
      expect(on.truck).toBeGreaterThan(off.truck * 1.15);
      const { m, me } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      expect(kinds(run(m, TAP, STEP), "cruise")).toMatchObject([{ on: true }]);
      run(m, NO_INPUT, 0.4);
      expect(kinds(run(m, TAP, STEP), "cruise")).toMatchObject([{ on: false }]);
    });

    it("sweeps a teammate along behind it 25 to 30 percent faster", () => {
      const [on, off] = [follow(true), follow(false)];
      expect(kinds(on.es, "draft")).toMatchObject([{ player: on.mate.id, by: on.me.id }]);
      expect(on.top / off.top).toBeGreaterThan(1.24);
      expect(on.top / off.top).toBeLessThan(1.31);
    });

    it("isn't for rivals, for anyone beside it or ahead of it, or for its own truck", () => {
      const s = setup();
      const [x, z] = runway(44, false, 0, 3);
      put(s.me, x, z + 9);
      put(s.foe, x, z);
      run(s.m, TAP, STEP);
      const es = run(s.m, GO, 1.5, (p) => (p === s.foe ? GO : NO_INPUT));
      expect(kinds(es, "draft").length).toBe(0);
      expect(s.me.draftT).toBe(0);
      const at = (dx: number, dz: number) => inSlipstream({ ...s.me, x: 0, z: 0, heading: 0 } as P, { ...s.mate, x: dx, z: dz } as P);
      expect(at(0, -8)).toBeTruthy();
      expect(at(5, -8)).toBe(null);
      expect(at(0, 8)).toBe(null);
      expect(at(0, -30)).toBe(null);
    });
  });

  describe("cruiser: camouflage", () => {
    it("comes after three seconds without moving, not before, and only in cruiser mode", () => {
      const s = setup();
      const [x, z] = runway(16);
      put(s.me, x, z);
      expect(kinds(run(s.m, NO_INPUT, 2.9), "camo").length).toBe(0);
      expect(camouflaged(s.me)).toBe(false);
      expect(kinds(run(s.m, NO_INPUT, 0.15), "camo")).toMatchObject([{ player: s.me.id, on: true }]);
      expect(hidden(s.m, s.me)).toBe(true);
      const t = setup();
      put(t.me, x, z);
      chase(t.m, t.me);
      run(t.m, NO_INPUT, 4);
      expect(camouflaged(t.me)).toBe(false);
    });

    it("is up the moment it moves", () => {
      const s = setup();
      const [x, z] = runway(16);
      hide(s, x, z);
      expect(kinds(run(s.m, GO, STEP), "camo")).toMatchObject([{ on: false }]);
      expect(camouflaged(s.me)).toBe(false);
      run(s.m, GO, 0.3);
      expect(kinds(run(s.m, NO_INPUT, 2.5), "camo").length).toBe(0);
    });

    it("holds when it's shot: it hurts, and only a ripple shows", () => {
      const s = setup();
      const [x, z] = runway(20);
      hide(s, x, z);
      put(s.foe, x, z + 10, Math.PI);
      s.me.hp = s.me.maxHp;
      let es: SimEvent[] = [];
      for (let i = 0; i < 90 && s.me.hp >= s.me.maxHp; i++) es = [...es, ...run(s.m, NO_INPUT, STEP, (p) => (p === s.foe ? TAP : NO_INPUT))];
      expect(s.me.hp).toBeLessThan(s.me.maxHp);
      expect(kinds(es, "ripple").length).toBeGreaterThan(0);
      const hit = kinds(es, "hit").find((e) => "player" in e && e.player === s.me.id)!;
      expect(hit).toMatchObject({ veiled: true });
      expect(tellsTeam(hit, s.foe.team, s.m.players)).toBe(false);
      expect(tellsTeam(hit, s.me.team, s.m.players)).toBe(true);
      expect(camouflaged(s.me)).toBe(true);
      run(s.m, NO_INPUT, 1);
      expect(camouflaged(s.me)).toBe(true);
    });

    it("only Hard computer players can make it out from any way off", () => {
      const s = setup();
      const [x, z] = runway(20);
      hide(s, x, z);
      put(s.foe, x, z + 10, Math.PI);
      for (const [wits, blind] of [[0.3, true], [0.6, true], [0.85, true], [1, false]] as const) {
        s.foe.wits = wits;
        expect(unseen(s.foe, s.me), String(wits)).toBe(blind);
      }
      // Right up against it anyone would.
      put(s.foe, x, z + 2.5, Math.PI);
      s.foe.wits = 0.3;
      expect(unseen(s.foe, s.me)).toBe(false);
    });
  });

  describe("cruiser: the scan", () => {
    it("locks on to a rival in sight while it's hidden, and marks them for ten seconds", () => {
      const s = setup();
      const [x, z] = runway(24);
      put(s.foe, x, z + 16);
      hide(s, x, z);
      const es = run(s.m, NO_INPUT, 0.6 + COP.scanTime + 0.2);
      expect(kinds(es, "mark")).toMatchObject([{ player: s.foe.id, by: s.me.id }]);
      expect(s.foe.markT).toBeGreaterThan(9.5);
      // Driving off doesn't take it back.
      run(s.m, GO, 0.5);
      run(s.m, NO_INPUT, 9);
      expect(s.foe.markT).toBeGreaterThan(0);
      run(s.m, GO, 0.6);
      expect(s.foe.markT).toBe(0);
    });

    it("doesn't while it isn't hidden", () => {
      const s = setup();
      const [x, z] = runway(24);
      put(s.foe, x, z + 16);
      put(s.me, x, z);
      expect(kinds(run(s.m, NO_INPUT, 2.9), "mark").length).toBe(0);
    });

    it("is told to its own team and nobody else", () => {
      const s = setup();
      const e: SimEvent = { kind: "mark", x: 0, y: 0, z: 0, player: s.foe.id, by: s.me.id };
      expect(tellsTeam(e, s.me.team, s.m.players)).toBe(true);
      expect(tellsTeam(e, s.foe.team, s.m.players)).toBe(false);
    });
  });

  describe("cruiser: spikes", () => {
    it("go down behind it on the move and ahead of it standing, at most three at a time", () => {
      const s = setup();
      const [x, z] = runway(30, false, 0, 3);
      put(s.me, x, z);
      run(s.m, SPIKES, STEP);
      expect(s.m.spikes.length).toBe(1);
      expect(s.m.spikes[0].z).toBeGreaterThan(s.me.z + 3);
      expect(s.me.spikeCd).toBeCloseTo(COP.spikeCooldown, 1);
      s.me.spikeCd = 0;
      run(s.m, GO, 1);
      run(s.m, hold({ dirZ: 1, special: true }), STEP);
      expect(s.m.spikes[1].z).toBeLessThan(s.me.z - 2);
      for (let i = 0; i < 4; i++) {
        s.me.spikeCd = 0;
        run(s.m, SPIKES, STEP);
        expect(s.m.spikes.length).toBeLessThanOrEqual(COP.spikeMost);
      }
    });

    it("spin a rival out who drives over them: no hearts, no steering, and every shot counts", () => {
      const s = setup();
      const [x, z] = runway(34, false, 3, 3);
      put(s.me, x, z + 30);
      s.m.spikes.push({ id: 9000, owner: s.me.id, team: s.me.team, x, y: surfaceHeight(x, z + 9), z: z + 9, yaw: 0, until: s.m.time + 20 });
      put(s.foe, x, z);
      s.foe.hp = s.foe.maxHp;
      const es = run(s.m, NO_INPUT, 1.15, (p) => (p === s.foe ? GO : NO_INPUT));
      expect(kinds(es, "spun")).toMatchObject([{ player: s.foe.id, by: s.me.id }]);
      expect(spinning(s.foe)).toBe(true);
      expect(s.foe.hp).toBe(s.foe.maxHp);
      expect(s.m.spikes.length).toBe(0);
      const h = s.foe.heading;
      run(s.m, NO_INPUT, 0.2, (p) => (p === s.foe ? hold({ dirX: 1, throwPressed: true }) : NO_INPUT));
      expect(s.foe.heading).toBeCloseTo(h, 3);
      expect(s.m.fires.filter((f) => f.owner === s.foe.id).length).toBe(0);
      put(s.mate, s.foe.x, s.foe.z - 6);
      s.foe.spunT = 1.5;
      run(s.m, NO_INPUT, 0.6, (p) => (p === s.mate ? TAP : NO_INPUT));
      expect(s.foe.hp).toBeLessThan(s.foe.maxHp);
      // And then it's over, and no strip has them again at once.
      run(s.m, NO_INPUT, 1);
      expect(spinning(s.foe)).toBe(false);
    });

    it("don't catch its own team, a flyer, or anyone who jumps over", () => {
      const over = (animal: string, team: "mate" | "foe", input: (p: P) => Input) => {
        const s = setup(team === "foe" ? animal : "wolf", team === "mate" ? animal : "lion");
        const [x, z] = runway(34, false, 3, 3);
        put(s.me, x, z + 30);
        s.m.spikes.push({ id: 9000, owner: s.me.id, team: s.me.team, x, y: surfaceHeight(x, z + 9), z: z + 9, yaw: 0, until: s.m.time + 20 });
        const p = s[team];
        put(p, x, z);
        const es = run(s.m, NO_INPUT, 1.6, (o) => (o === p ? input(p) : NO_INPUT));
        expect(p.z).toBeGreaterThan(z + 11);
        return kinds(es, "spun").length;
      };
      expect(over("wolf", "foe", () => GO)).toBe(1);
      expect(over("lion", "mate", () => GO)).toBe(0);
      expect(over("parrot", "foe", () => GO)).toBe(0);
      const [, z] = runway(34, false, 3, 3);
      expect(over("wolf", "foe", (p) => hold({ dirZ: 1, jump: p.z > z + 5.5 }))).toBe(0);
    });

    it("won't go down on the water, and says so", () => {
      const s = setup();
      const [x, z] = runway(20, true);
      put(s.me, x, z);
      const es = run(s.m, SPIKES, STEP);
      expect(kinds(es, "spikesNo").length).toBe(1);
      expect(s.m.spikes.length).toBe(0);
      expect(onStrip({ id: 1, owner: 0, team: 0, x: 0, y: 0, z: 0, yaw: Math.PI / 2, until: 9 }, 0, 2)).toBe(true);
    });
  });

  describe("online", () => {
    it("goes over the wire whole to its own team: its mode, who it holds, who's spinning, who's marked, and its spikes", () => {
      const { m, me, mate, foe, foe2 } = caught();
      foe2.spunT = 1;
      foe2.markT = 7;
      m.spikes.push({ id: 5, owner: me.id, team: 0, x: me.x + 3, y: 0, z: me.z, yaw: 1.2, until: m.time + 9 });
      put(mate, me.x + 6, me.z);
      const snap = encodeSnap(m);
      const wire = decodeBinarySnap(encodeBinarySnap(m, mate, new PeerDeltaState(), 1, true), null)!;
      for (const s of [snap, wire]) {
        const { m: guest } = setup();
        applySnap(guest, s, s, 1);
        const g = guest.players;
        expect(g[me.id].pursuit).toBe(true);
        expect([g[foe.id].hookBy, g[me.id].hookOn]).toEqual([me.id, foe.id]);
        expect(g[foe.id].hookT).toBeCloseTo(foe.hookT, 1);
        expect(g[foe2.id].spunT).toBeCloseTo(1, 1);
        expect(g[foe2.id].markT).toBeCloseTo(7, 1);
        expect(guest.spikes).toMatchObject([{ owner: me.id, team: 0 }]);
        expect(guest.spikes[0].yaw).toBeCloseTo(1.2, 2);
        expect(guest.spikes[0].x).toBeCloseTo(me.x + 3, 1);
      }
    });

    it("its own driver's phone has all of it", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      Object.assign(me, { cruiseOn: true, stillT: 1.5, spikeCd: 4, draftT: 0.5, spunT: 0.8, hookBy: foe.id, hookT: 2.5 });
      const wire = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!;
      const { m: guest } = setup();
      applySnap(guest, wire, wire, 1, 0);
      applyMe(guest, wire.me!);
      const g = guest.players[0];
      expect([g.cruiseOn, g.pursuit, g.hookBy, g.hookOn]).toEqual([true, false, foe.id, -1]);
      for (const [a, b] of [[g.stillT, 1.5], [g.spikeCd, 4], [g.draftT, 0.5], [g.spunT, 0.8], [g.hookT, 2.5]]) expect(a).toBeCloseTo(b, 1);
    });

    it("a rival's phone isn't told where a hidden one is, nor whom it has marked, and hears where it is once it moves", () => {
      const s = setup();
      const [x, z] = runway(24);
      put(s.foe, x, z + 16);
      hide(s, x, z);
      const [theirs, ours] = [new PeerDeltaState(), new PeerDeltaState()];
      const send = (viewer: P, state: PeerDeltaState, seq: number, prev: ReturnType<typeof decodeBinarySnap>, whole = false) => {
        const snap = decodeBinarySnap(encodeBinarySnap(s.m, viewer, state, seq, whole), prev)!;
        state.ack(seq);
        return snap;
      };
      let [a, b] = [send(s.foe, theirs, 1, null, true), send(s.mate, ours, 1, null, true)];
      run(s.m, NO_INPUT, 2.2);
      expect(s.foe.markT).toBeGreaterThan(0);
      [a, b] = [send(s.foe, theirs, 2, a), send(s.mate, ours, 2, b)];
      const see = (snap: typeof a) => {
        const { m: guest } = setup();
        applySnap(guest, snap!, snap!, 1);
        return guest;
      };
      let [g1, g2] = [see(a), see(b)];
      // The team sees it where it is, and hidden; a rival only that there's one hidden, somewhere.
      expect(Math.hypot(g2.players[0].x - x, g2.players[0].z - z)).toBeLessThan(0.3);
      expect(camouflaged(g2.players[0])).toBe(true);
      expect(camouflaged(g1.players[0])).toBe(true);
      expect(Math.hypot(g1.players[0].x - x, g1.players[0].z - z)).toBeGreaterThan(5);
      expect(g1.players[0].y).toBeLessThan(-20);
      // The same goes for a whole one, sent afresh.
      const fresh = see(decodeBinarySnap(encodeBinarySnap(s.m, s.foe, new PeerDeltaState(), 1, true), null)!);
      expect(Math.hypot(fresh.players[0].x - x, fresh.players[0].z - z)).toBeGreaterThan(5);
      expect([g1.players[s.foe.id].markT > 0, g2.players[s.foe.id].markT > 0]).toEqual([false, true]);
      run(s.m, GO, 0.2);
      [a, b] = [send(s.foe, theirs, 3, a), send(s.mate, ours, 3, b)];
      [g1, g2] = [see(a), see(b)];
      for (const g of [g1, g2]) {
        expect(camouflaged(g.players[0])).toBe(false);
        expect(Math.hypot(g.players[0].x - s.me.x, g.players[0].z - s.me.z)).toBeLessThan(0.3);
      }
    });

    it("its own phone and a teammate's feel it at once: the cruise, the slipstream and hiding", () => {
      const s = setup();
      const [x, z] = runway(44, false, 0, 3);
      put(s.me, x, z + 9);
      put(s.mate, x, z);
      predict(s.m, s.me, TAP);
      expect(s.me.cruiseOn).toBe(true);
      for (let i = 0; i < 60; i++) {
        predict(s.m, s.me, GO);
        predict(s.m, s.mate, GO);
      }
      expect(s.mate.draftT).toBeGreaterThan(0);
      const t = setup();
      put(t.me, x, z);
      for (let i = 0; i < 3.1 / STEP; i++) predict(t.m, t.me, NO_INPUT);
      expect(camouflaged(t.me)).toBe(true);
    });
  });

  it("computer players use both modes: they shoot, grapple, cruise with company, hide, mark and lay spikes", () => {
    const seen: Record<string, number> = {};
    for (const seed of [2, 5, 9]) {
      const m = createMatch({ seed, humanAnimal: "python", perTeam: 5, duration: 100, flagsPerTeam: 3, mode: "capture", world: "home" });
      m.players[0].cpu = true;
      for (let i = 0; i < 95 / STEP && !m.over; i++) {
        stepAll(m, NO_INPUT);
        for (const e of m.events) seen[e.kind] = (seen[e.kind] ?? 0) + 1;
      }
    }
    console.log(JSON.stringify(Object.fromEntries(["patrolMode", "copShot", "grabReady", "grapple", "grappleEnd", "tug", "cruise", "draft", "camo", "ripple", "mark", "spikes", "spun"].map((k) => [k, seen[k] ?? 0]))));
    expect(seen.copShot).toBeGreaterThan(40);
    expect(seen.grapple).toBeGreaterThan(3);
    expect(seen.camo).toBeGreaterThan(3);
    expect(seen.mark).toBeGreaterThan(1);
    expect(seen.spikes).toBeGreaterThan(5);
    expect(seen.spun).toBeGreaterThan(0);
    expect(seen.draft).toBeGreaterThan(0);
  }, 90_000);

  it("computer teammates fall in behind a person's truck as it cruises, and go quicker for it", () => {
    let drafted = 0;
    for (const seed of [3, 4, 5, 6]) {
      const m = createMatch({ seed, humanAnimal: "python", perTeam: 6, duration: 120, flagsPerTeam: 1, mode: "capture", world: "home" });
      const me = m.players[0];
      let any = false;
      for (let i = 0; i < 24 / STEP; i++) {
        // Round and round its own land, cruising.
        const a = i * STEP * 0.3;
        stepAll(m, { ...NO_INPUT, dirX: Math.sin(a), dirZ: Math.cos(a), throttle: 1, throwPressed: !me.cruiseOn && me.throwCd <= 0 } as Input);
        for (const e of m.events) if (e.kind === "draft" && m.players[e.player].cpu && e.by === 0) any = true;
      }
      if (any) drafted++;
    }
    expect(drafted).toBeGreaterThanOrEqual(3);
  }, 60_000);
});
