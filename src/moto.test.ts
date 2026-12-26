import { describe, expect, it } from "vitest";
import { ANIMALS, flies, shunsWater } from "./animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { MOTO, cpuConvoy, dualWielding, pistolTargets, roundsLeft, stickCandidate } from "./moto";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { type Input, type Match, NO_INPUT, STEP, type SimEvent, createMatch, setAnimal, step as stepAll, tune, updateMissileLock } from "./sim";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You on the Dash Panther's motorcycle at home, everyone else parked far off and harmless but for one rival. */
function setup(foeAnimal = "lion"): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 7, humanAnimal: "panther", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  for (const p of m.players) {
    p.cpu = p.id !== 0;
    p.stun = 999;
    p.x = p.team === 0 ? -70 : 70;
    p.z = 0;
  }
  const me = m.players[0];
  me.stun = 0;
  me.cpu = false;
  const foe = m.players.find((p) => p.team === 1)!;
  setAnimal(foe, foeAnimal);
  foe.cpu = false;
  foe.stun = 0;
  return { m, me, foe };
}

/** A spot with `len` meters of level, dry (or wet) ground north of it, and `wide` to each side. */
function runway(len: number, wet = false, wide = 0): [number, number] {
  for (let x = -46; x <= 46; x += 2) {
    for (let z = -70; z <= 70 - len; z += 2) {
      const h = surfaceHeight(x, z);
      let ok = true;
      for (let d = -2; d <= len && ok; d++)
        for (let s = -wide; s <= wide && ok; s += Math.max(1, wide)) if (isWater(x + s, z + d) !== wet || Math.abs(surfaceHeight(x + s, z + d) - h) > (wide ? 2 : 0.8)) ok = false;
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
  p.sx = p.sz = 0;
  p.heading = heading;
  p.onSurface = !flies(p.def);
  p.medium = isWater(x, z) ? "water" : "land";
}

const hold = (extra: Partial<Input>): Input => ({ ...NO_INPUT, ...extra });
const FIRE = hold({ fire: true });
const BOMB = hold({ guard: true });
/** Steps for `seconds`, and every event on the way. The rival does what `other` says. */
function run(m: Match, input: Input, seconds: number, other: Input = NO_INPUT, each?: () => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP - 1e-6; i++) {
    stepAll(m, input, () => other);
    seen.push(...m.events);
    each?.();
  }
  return seen;
}
const shots = (es: SimEvent[]) => es.flatMap((e) => (e.kind === "pistol" ? [e] : []));

describe("the Dash Panther's motorcycle", () => {
  it("has pistols and a sticky bomb, and water is nothing to it", () => {
    const def = ANIMALS.panther;
    expect([def.name, def.weapon, def.ability, def.hover]).toEqual(["Dash Panther", "pistols", "stickybomb", true]);
    expect(shunsWater(def)).toBe(false);
    expect(shunsWater(ANIMALS.lion)).toBe(true);
  });

  it("hovers over water fast enough to keep up with the swimmers", () => {
    const swimmers = Object.values(ANIMALS).filter((d) => d.cls === "water" && !d.ship);
    expect(swimmers.length).toBeGreaterThan(3);
    const usual = swimmers.map((d) => d.waterSpeed).sort((a, b) => a - b)[Math.floor(swimmers.length / 2)];
    expect(ANIMALS.panther.waterSpeed).toBeGreaterThan(usual * 0.95);
    // Out on the water, side by side with one of them for a second and a half.
    const gone = ["panther", "croc"].map((id) => {
      const { m, me } = setup();
      setAnimal(me, id);
      const [x, z] = runway(24, true);
      put(me, x, z);
      run(m, hold({ dirZ: 1 }), 1.5);
      expect(me.medium).toBe("water");
      expect(me.y).toBeGreaterThan(surfaceHeight(me.x, me.z) - 0.6);
      return me.z - z;
    });
    expect(gone[0]).toBeGreaterThan(gone[1] * 0.95);
  });

  it("riding, it leans and fires one pistol at a rival off to either side", () => {
    for (const side of [1, -1]) {
      const { m, me, foe } = setup();
      const [x, z] = runway(14, false, 5);
      put(me, x, z);
      put(foe, x + side * 5, z + 7);
      me.speed = 10;
      const seen = shots(run(m, hold({ dirZ: 1, fire: true }), 0.7));
      expect(seen.length).toBeGreaterThanOrEqual(2);
      for (const e of seen) {
        expect(e.dual).toBe(false);
        // It shoots with the hand on that side: +x is its left while it heads north.
        expect(e.hand).toBe(side);
        expect(Math.sign(e.yaw)).toBe(side);
      }
      expect(me.clipB).toBe(MOTO.clip);
      expect(foe.hp).toBeLessThan(foe.maxHp);
    }
  });

  it("riding, it can't shoot what's right behind it", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(24);
    put(me, x, z + 8);
    put(foe, x, z);
    me.speed = 12;
    expect(pistolTargets(m, me)).toEqual([]);
    me.speed = 0;
    expect(dualWielding(me)).toBe(true);
    expect(pistolTargets(m, me)[0]).toBe(foe);
  });

  it("standing still, it shoots both pistols at whoever is round it, one each when there are two", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(16);
    put(me, x, z + 7);
    put(foe, x, z + 13);
    const other = m.players.find((p) => p.team === 1 && p !== foe)!;
    other.stun = 0;
    other.cpu = false;
    put(other, x, z);
    for (const p of [foe, other]) p.hp = p.maxHp = 9;
    const seen = shots(run(m, FIRE, 1.5));
    expect(seen.every((e) => e.dual)).toBe(true);
    expect(new Set(seen.map((e) => e.hand))).toEqual(new Set([1, -1]));
    // One goes north and the other south.
    expect(seen.some((e) => Math.abs(e.yaw) < 0.3)).toBe(true);
    expect(seen.some((e) => Math.abs(e.yaw) > 2.8)).toBe(true);
    expect(foe.hp).toBeLessThan(9);
    expect(other.hp).toBeLessThan(9);
  });

  it("each pistol holds 10, and takes a second to load again", () => {
    const { m, me } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    expect([me.clipA, me.clipB]).toEqual([10, 10]);
    let fired = 0;
    let t = 0;
    while (me.reloadT <= 0 && t < 10) {
      fired += shots(run(m, FIRE, STEP)).length;
      t += STEP;
    }
    expect(fired).toBe(20);
    expect(me.reloadT).toBeCloseTo(1, 1);
    expect(shots(run(m, FIRE, 0.9)).length).toBe(0);
    expect(shots(run(m, FIRE, 0.3)).length).toBeGreaterThan(0);
    // Riding, it has the one pistol's ten.
    me.clipA = me.clipB = 10;
    me.reloadT = me.throwCd = 0;
    me.speed = 10;
    expect(roundsLeft(me)).toBe(10);
  });

  it("loads up again by itself once it lets go of the trigger", () => {
    const { m, me } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    run(m, FIRE, 0.6);
    const left = me.clipA + me.clipB;
    expect(left).toBeLessThan(20);
    run(m, NO_INPUT, MOTO.topUp + MOTO.reload + 0.1);
    expect(me.clipA + me.clipB).toBe(20);
  });

  it("lands a sticky bomb after 1.5 seconds beside a rival: 1.5 hearts, and stunned for 2 seconds", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(10);
    put(me, x, z);
    put(foe, x, z + 3.5);
    foe.hp = foe.maxHp = 5;
    expect(stickCandidate(m, me)).toBe(foe);
    let on = -1;
    let boom = -1;
    for (let i = 0; i < 3 / STEP && boom < 0; i++) {
      for (const e of run(m, BOMB, STEP)) {
        if (e.kind === "stick") {
          on = i * STEP;
          expect([e.player, e.by]).toEqual([foe.id, me.id]);
          expect(foe.hp).toBe(5);
        }
        if (e.kind === "stickBoom") boom = i * STEP;
      }
    }
    expect(on).toBeGreaterThanOrEqual(1.5 - 0.02);
    expect(on).toBeLessThan(1.6);
    expect(boom - on).toBeCloseTo(MOTO.stickFuse, 1);
    expect(foe.hp).toBe(3.5);
    expect(foe.stun).toBeGreaterThan(1.9);
    expect(foe.stun).toBeLessThanOrEqual(2 + 1e-6);
    // It loads for a while before the next one.
    expect(me.specialCd).toBeGreaterThan(MOTO.stickCooldown - 1);
    expect(run(m, BOMB, 3).some((e) => e.kind === "stick")).toBe(false);
  });

  it("has to stay close: the lock runs down when it falls behind, and lets go with the button", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(20);
    put(me, x, z);
    put(foe, x, z + 3.5);
    run(m, BOMB, 1.2);
    expect(me.lockT).toBeCloseTo(1.2, 1);
    put(foe, x, z + 12);
    run(m, BOMB, 0.6);
    expect(me.lockT).toBeCloseTo(0.6, 1);
    expect(me.lockTarget).toBe(foe.id);
    run(m, BOMB, 0.7);
    expect(me.lockTarget).toBe(-1);
    put(foe, x, z + 3.5);
    run(m, BOMB, 1);
    run(m, NO_INPUT, STEP);
    expect(me.lockT).toBe(0);
    expect(run(m, BOMB, 1.4).some((e) => e.kind === "stick")).toBe(false);
  });

  it("works on swimmers and ships from the water too, and a ship isn't stunned", () => {
    const { m, me, foe } = setup("shark");
    const [x, z] = runway(20, true, 8);
    put(me, x, z + 8);
    put(foe, x + 5, z + 8);
    run(m, NO_INPUT, STEP);
    const before = foe.hp;
    const seen = run(m, BOMB, MOTO.stickTime + MOTO.stickFuse + 0.2);
    expect(seen.some((e) => e.kind === "stickBoom")).toBe(true);
    expect(foe.hp).toBe(before - 1.5);
    expect(foe.stun).toBe(0);
  });

  it("warns whoever it's being put on", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(10);
    put(me, x, z);
    put(foe, x, z + 3.5);
    foe.hp = foe.maxHp = 5;
    m.localPlayerId = foe.id;
    run(m, BOMB, 0.5, NO_INPUT);
    updateMissileLock(m);
    expect([m.bombLock, m.missileLock]).toEqual([1, false]);
    while (foe.stickyT <= 0 && m.time < 5) run(m, BOMB, STEP);
    updateMissileLock(m);
    expect(m.bombLock).toBe(2);
    run(m, NO_INPUT, 1);
    updateMissileLock(m);
    expect(m.bombLock).toBe(0);
  });

  it("CPUs ride it: they shoot from the saddle, stop to shoot with both, and stick bombs on", () => {
    const got = { ride: 0, dual: 0, stick: 0, boom: 0, reload: 0, wet: 0, steps: 0 };
    for (const world of ["home", "lagoon"]) {
      const m = createMatch({ seed: 11, humanAnimal: "lion", perTeam: 4, duration: 90, flagsPerTeam: 1, mode: "deathmatch", world, humans: 0 } as never);
      for (const p of m.players) {
        p.cpu = true;
        if (p.team === 0) setAnimal(p, "panther");
      }
      for (let i = 0; i < 80 / STEP; i++) {
        stepAll(m, NO_INPUT, undefined);
        for (const e of m.events) {
          if (e.kind === "pistol") got[e.dual ? "dual" : "ride"]++;
          else if (e.kind === "stick") got.stick++;
          else if (e.kind === "stickBoom") got.boom++;
          else if (e.kind === "reload") got.reload++;
        }
        for (const p of m.players) if (p.team === 0 && p.out <= 0) {
          got.steps++;
          if (p.medium === "water") got.wet++;
        }
      }
    }
    expect(got.ride).toBeGreaterThan(20);
    expect(got.dual).toBeGreaterThan(20);
    expect(got.stick).toBeGreaterThan(1);
    expect(got.boom).toBeGreaterThan(1);
    expect(got.reload).toBeGreaterThan(3);
    expect(got.wet / got.steps).toBeGreaterThan(0.02);
  }, 60000);

  it("CPUs going in on a point ease off for a teammate not far behind, rather than race in over the water alone", () => {
    const m = createMatch({ seed: 7, humanAnimal: "panther", perTeam: 4, duration: 300, flagsPerTeam: 0, mode: "conquest", world: "home" });
    const cf = m.controlFlags.find((c) => c.owner !== 0)!;
    const [me, mate] = m.players.filter((p) => p.team === 0);
    /** Me `mine` meters south of the point and my teammate `theirs`, both going for it. */
    const pace = (mine: number, theirs: number, tag = `cap_${cf.id}`) => {
      for (const p of m.players) {
        p.stun = 999;
        put(p, -75, p.id * 3);
      }
      put(me, cf.x, cf.z - mine);
      put(mate, cf.x, cf.z - theirs);
      stepAll(m, NO_INPUT);
      for (const p of m.players) p.goalTag = "";
      me.goalTag = `cap_${cf.id}`;
      mate.goalTag = tag;
      me.foe = -1;
      return cpuConvoy(m, me);
    };
    const near = cf.capRadius + 10;
    expect(pace(near, near + 25)).toBeLessThan(0.5);
    // With them now, or nobody coming, or the teammate off to somewhere else, or still a long way out: flat out.
    expect(pace(near, near + 8)).toBe(1);
    expect(pace(near, near + MOTO.mates + 5)).toBe(1);
    expect(pace(near, near + 25, "defend_9")).toBe(1);
    expect(pace(cf.capRadius + MOTO.convoy + 10, cf.capRadius + MOTO.convoy + 35)).toBe(1);
  });

  it("goes over the wire: rounds, loading and the lock", () => {
    const { m, me } = setup();
    me.clipA = 7;
    me.clipB = 3;
    me.reloadT = 0.5;
    me.lockT = 0.9;
    me.lockTarget = 5;
    const snap = { ...encodeSnap(m), me: encodeMe(me) };
    const wire = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!;
    for (const s of [snap, wire]) {
      const { m: guest } = setup();
      applySnap(guest, s, s, 1);
      applyMe(guest, s.me!);
      const mine = guest.players[0];
      expect([mine.clipA, mine.clipB, mine.lockTarget]).toEqual([7, 3, 5]);
      expect(mine.reloadT).toBeCloseTo(0.5, 1);
      expect(mine.lockT).toBeCloseTo(0.9, 1);
    }
  });
});
