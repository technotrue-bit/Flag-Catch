import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { InputQueue, InputSender } from "./net/inputs";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { type Input, type Match, NO_INPUT, STEP, createMatch, predict, setAnimal, step as stepAll, tune } from "./sim";
import { riderFacts } from "./rider";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You on the Mech Frog at home, everyone else parked far off and harmless but for one rival. */
function setup(foeAnimal = "lion"): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 7, humanAnimal: "frog", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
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

/** A spot with `len` meters of level, dry (or wet) ground north of it. */
function runway(len: number, wet = false): [number, number] {
  for (let x = -40; x <= 40; x += 2) {
    for (let z = -60; z <= 60 - len; z += 2) {
      const h = surfaceHeight(x, z);
      let ok = true;
      for (let d = -2; d <= len && ok; d++) if (isWater(x, z + d) !== wet || Math.abs(surfaceHeight(x, z + d) - h) > 0.8) ok = false;
      if (ok) return [x, z];
    }
  }
  throw new Error("no runway");
}

function put(p: P, x: number, z: number): void {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z) + (flies(p.def) ? tune.flyHeight : 0);
  p.vy = p.speed = p.heading = p.kx = p.kz = p.shieldT = 0;
  p.onSurface = !flies(p.def);
  p.medium = isWater(x, z) ? "water" : "land";
}

/** One step: `input` is yours, and the others sit still. */
const step = (m: Match, input: Input) => stepAll(m, input, () => NO_INPUT);
const hold = (extra: Partial<Input>): Input => ({ ...NO_INPUT, ...extra });
const run = (m: Match, input: Input, seconds: number) => {
  for (let i = 0; i < seconds / STEP - 1e-6; i++) step(m, input);
};
const change = (m: Match) => {
  step(m, hold({ dive: true }));
  run(m, NO_INPUT, tune.morphTime + STEP);
};

describe("the Mech Frog", () => {
  it("is a sword and shield mech with a frog form, and its picker lines say so", () => {
    const def = ANIMALS.frog;
    expect([def.name, def.weapon, def.ability, def.leapForm]).toEqual(["Mech Frog", "sword", "shieldbash", true]);
    const facts = riderFacts(def);
    expect(facts.attack).toMatch(/sword/i);
    expect(facts.special).toMatch(/bash/i);
  });

  it("a sword swing takes half a heart, and only from rivals in front within reach", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    put(foe, x, z + 2.5);
    step(m, hold({ throwPressed: true }));
    expect(foe.hp).toBe(foe.maxHp - 0.5);
    expect(m.events.some((e) => e.kind === "slash")).toBe(true);
    // Not again until it has swung back.
    step(m, hold({ throwPressed: true }));
    expect(foe.hp).toBe(foe.maxHp - 0.5);
    for (const [dx, dz] of [[0, -2], [0, tune.slashRange + 1]]) {
      foe.hp = foe.maxHp;
      me.throwCd = 0;
      put(me, x, z);
      put(foe, x + dx, z + dz);
      step(m, hold({ throwPressed: true }));
      expect(foe.hp).toBe(foe.maxHp);
    }
  });

  it("the third swing in a row spins and comes down as a smash: half a heart to rivals all round, thrown back", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    // Behind it, out of a swing's reach.
    put(foe, x, z - 2.5);
    const seen: string[] = [];
    let down = -1;
    let third = -1;
    for (let i = 0; i < 2.2 / STEP; i++) {
      step(m, hold({ throwPressed: true }));
      for (const e of m.events) {
        if (e.kind === "slash") {
          seen.push(`slash${e.n}`);
          if (e.n === 2) third = i;
          expect(foe.hp).toBe(foe.maxHp);
        }
        if (e.kind === "smash") {
          seen.push("smash");
          down = i;
        }
      }
      if (down >= 0) break;
    }
    expect(seen).toEqual(["slash0", "slash1", "slash2", "smash"]);
    expect((down - third) * STEP).toBeCloseTo(tune.smashTime, 1);
    expect(foe.hp).toBe(foe.maxHp - 0.5);
    expect(foe.kz).toBeLessThan(-1);
    // Left too long between swings, it starts over; and a flinch breaks off the spin.
    const again = setup();
    put(again.me, x, z);
    const n = () => again.m.events.flatMap((e) => (e.kind === "slash" ? [e.n] : []));
    step(again.m, hold({ throwPressed: true }));
    expect(n()).toEqual([0]);
    run(again.m, NO_INPUT, tune.comboTime + 0.1);
    step(again.m, hold({ throwPressed: true }));
    expect(n()).toEqual([0]);
    again.me.smashT = 0.2;
    again.me.stun = 0.3;
    step(again.m, NO_INPUT);
    expect(again.me.smashT).toBe(0);
  });

  it("turns right round on its feet quicker than it steers", () => {
    const { m, me } = setup();
    put(me, ...runway(8));
    let i = 0;
    while (Math.cos(me.heading) > -0.95 && i < 120) {
      step(m, hold({ dirZ: -1, dirX: 0.02 }));
      i++;
    }
    expect(i * STEP).toBeLessThan((Math.PI / ANIMALS.frog.turnRate) * 0.8);
  });

  it("the shield bash charges forward and takes one whole heart, once", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(12);
    put(me, x, z);
    put(foe, x, z + 5);
    step(m, hold({ special: true }));
    expect(foe.hp).toBe(foe.maxHp);
    run(m, NO_INPUT, 0.8);
    expect(foe.hp).toBe(foe.maxHp - 1);
    expect(me.z - z).toBeGreaterThan(1.5);
    expect(me.specialCd).toBeGreaterThan(2);
    // Nobody there: it still charges, a good few meters.
    put(foe, 70, 0);
    put(me, x, z);
    me.specialCd = 0;
    step(m, hold({ special: true }));
    run(m, NO_INPUT, 0.8);
    expect(me.z - z).toBeGreaterThan(3);
    expect(me.z - z).toBeLessThan(6);
  });

  it("a hit that makes it flinch breaks off the charge", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(12);
    put(me, x, z);
    put(foe, x, z + 5.5);
    step(m, hold({ special: true }));
    me.stun = 0.2;
    me.kx = me.kz = 0;
    run(m, NO_INPUT, 0.6);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it("HOP folds it down into a frog that bounds along 5% slower than the karts, and stands it back up", () => {
    const { m, me } = setup();
    const [x, z] = runway(40);
    put(me, x, z);
    const go = hold({ dirZ: 1 });
    run(m, go, 1);
    expect(me.speed).toBeCloseTo(ANIMALS.frog.landSpeed, 1);
    put(me, x, z);
    change(m);
    expect(me.leaping).toBe(true);
    let bounds = 0;
    let air = 0;
    let was = true;
    for (let i = 0; i < 90; i++) {
      step(m, go);
      if (was && !me.onSurface) bounds++;
      if (!me.onSurface) air++;
      was = me.onSurface;
    }
    // 15 m/s is what the land riders average.
    expect(me.speed).toBeCloseTo(15 * 0.95, 1);
    expect(me.speed).toBeGreaterThan(ANIMALS.frog.landSpeed);
    expect(bounds).toBeGreaterThanOrEqual(2);
    expect(air).toBeGreaterThan(60);
    // Holding the button doesn't flap it back and forth.
    run(m, hold({ dive: true }), 1.5);
    expect(me.leaping).toBe(false);
  });

  it("Jump is a big leap in the frog form, from mid-bound too", () => {
    const peak = (frog: boolean) => {
      const { m, me } = setup();
      const [x, z] = runway(30);
      put(me, x, z);
      if (frog) change(m);
      const y = me.y;
      let top = 0;
      for (let i = 0; i < 90; i++) {
        step(m, hold({ dirZ: frog ? 1 : 0, jump: i >= 22, jumpHeld: i >= 22 }));
        top = Math.max(top, me.y - y);
      }
      return top;
    };
    expect(peak(false)).toBeLessThan(3);
    expect(peak(true)).toBeGreaterThan(3.3);
  });

  it("can't fight as a frog: FIRE stands it up and the swing follows; so does the bash", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    change(m);
    put(foe, x, z + 2.5);
    step(m, hold({ throwPressed: true }));
    expect(me.leaping).toBe(false);
    expect(foe.hp).toBe(foe.maxHp);
    run(m, NO_INPUT, tune.morphTime + 0.05);
    expect(foe.hp).toBe(foe.maxHp - 0.5);
    change(m);
    expect(me.leaping).toBe(true);
    put(foe, x, z + 4);
    put(me, x, z);
    step(m, hold({ special: true }));
    run(m, NO_INPUT, 0.6);
    expect(me.leaping).toBe(false);
    expect(foe.hp).toBe(foe.maxHp - 1.5);
  });

  it("SHIELD, held, takes two hits from any side; then it's down, and whole again five seconds after the last", () => {
    const { m, me, foe } = setup("frog");
    const [x, z] = runway(8);
    put(me, x, z);
    const guard = hold({ guard: true });
    step(m, guard);
    expect(me.guardOn).toBe(true);
    const seen: string[] = [];
    const cut = (dz: number) => {
      put(foe, x, z + dz);
      foe.heading = dz > 0 ? Math.PI : 0;
      Object.assign(foe, { throwCd: 0, swings: 0, swingT: 0 });
      Object.assign(me, { x, z, kx: 0, kz: 0 });
      stepAll(m, guard, (p) => (p === foe ? hold({ throwPressed: true }) : NO_INPUT));
      for (const e of m.events) if (e.kind === "block" || e.kind === "bladeBreak") seen.push(e.kind);
    };
    cut(2.4);
    expect([me.hp, me.bladeHp, me.stun]).toEqual([me.maxHp, 1, 0]);
    run(m, guard, 0.6);
    // From behind too.
    cut(-2.4);
    expect(seen).toEqual(["block", "block", "bladeBreak"]);
    expect([me.hp, me.guardOn, me.bladeBroken]).toEqual([me.maxHp, false, true]);
    put(foe, x, z + 30);
    run(m, guard, tune.guardGrace + 0.1);
    cut(2.4);
    expect(me.hp).toBe(me.maxHp - 0.5);
    put(foe, x, z + 30);
    run(m, guard, tune.guardRegen - tune.guardGrace - 0.4);
    expect(me.guardOn).toBe(false);
    run(m, guard, 0.6);
    expect([me.guardOn, me.bladeHp]).toEqual([true, 2]);
  });

  it("a burst of bullets counts as one hit on the shield", () => {
    const { m, me, foe } = setup("wolf");
    const [x, z] = runway(12);
    put(me, x, z);
    put(foe, x, z + 6);
    foe.heading = Math.PI;
    let hits = 0;
    for (let i = 0; i < 0.7 / STEP; i++) {
      Object.assign(me, { x, z });
      stepAll(m, hold({ guard: true }), (p) => (p === foe && i === 3 ? hold({ throwPressed: true, dirZ: -0.06 }) : NO_INPUT));
      hits += m.events.filter((e) => e.kind === "block").length;
    }
    expect(hits).toBe(1);
    expect([me.hp, me.bladeHp]).toEqual([me.maxHp, 1]);
  });

  it("walks slowly behind its shield, and with the stick let go turns to a rival ahead and edges up on them", () => {
    const { m, me, foe } = setup();
    const [x, z] = runway(12);
    put(me, x, z);
    put(foe, x + 40, z);
    run(m, hold({ guard: true, dirZ: 1 }), 1);
    expect(me.speed).toBeCloseTo(ANIMALS.frog.landSpeed * tune.guardPace, 1);
    // Nobody ahead: it stands its ground.
    put(me, x, z);
    run(m, hold({ guard: true }), 1);
    expect(me.z).toBeCloseTo(z, 1);
    put(foe, x + 3, z + 9);
    foe.stun = 99;
    run(m, hold({ guard: true }), 1);
    expect(me.z).toBeGreaterThan(z + 1);
    expect(me.z).toBeLessThan(z + 4);
    expect(Math.abs(Math.atan2(foe.x - me.x, foe.z - me.z) - me.heading)).toBeLessThan(0.15);
    run(m, hold({ guard: true }), 6);
    expect(Math.hypot(foe.x - me.x, foe.z - me.z)).toBeGreaterThan(2);
  });

  it("bashes from behind its shield, which stays up; the bash recharges on its own five seconds", () => {
    for (const press of [{ special: true }, { throwPressed: true }]) {
      const { m, me, foe } = setup();
      const [x, z] = runway(10);
      put(me, x, z);
      run(m, hold({ guard: true }), 0.1);
      put(foe, x, z + 4);
      step(m, hold({ guard: true, ...press }));
      expect(m.events.some((e) => e.kind === "shieldBash")).toBe(true);
      expect(me.specialCd).toBeCloseTo(5, 1);
      run(m, hold({ guard: true }), 0.6);
      expect(foe.hp).toBe(foe.maxHp - 1);
      expect([me.guardOn, me.bladeHp]).toEqual([true, 2]);
      // Not ready: no bash and no swing from behind the shield.
      const cd = me.specialCd;
      me.throwCd = 0;
      step(m, hold({ guard: true, ...press }));
      expect(m.events.some((e) => e.kind === "shieldBash" || e.kind === "slash")).toBe(false);
      expect(me.specialCd).toBeLessThan(cd);
    }
  });

  it("raising the shield stands it up from the frog form, and it can't hop or swim off behind it", () => {
    const { m, me } = setup();
    const [x, z] = runway(8);
    put(me, x, z);
    change(m);
    run(m, hold({ guard: true }), tune.morphTime + 0.1);
    expect([me.leaping, me.guardOn]).toEqual([false, true]);
    step(m, hold({ guard: true, dive: true }));
    expect(me.leaping).toBe(false);
    put(me, ...runway(4, true));
    run(m, hold({ guard: true }), 0.2);
    expect(me.guardOn).toBe(false);
  });

  it("online: the held shield goes to the host, everyone sees it up, and its hits left and mending come back", () => {
    const sender = new InputSender();
    sender.add(hold({ guard: true }));
    const queue = new InputQueue();
    queue.push(sender.frames());
    expect(queue.next().guard).toBe(true);
    const { m, me } = setup();
    put(me, ...runway(8));
    step(m, hold({ guard: true }));
    Object.assign(me, { bladeHp: 1, bladeMendT: 3.2 });
    const back = () => decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!;
    const { m: guest } = setup();
    let s = back();
    applySnap(guest, s, s, 1);
    applyMe(guest, s.me!);
    const mine = guest.players[0];
    expect([mine.guardOn, mine.bladeOn, mine.bladeHp, mine.bladeBroken]).toEqual([true, false, 1, false]);
    expect(mine.bladeMendT).toBeCloseTo(3.2, 1);
    Object.assign(me, { bladeHp: 2, bladeMendT: 0 });
    s = back();
    applyMe(guest, s.me!);
    expect([mine.bladeHp, mine.bladeMendT]).toEqual([2, 0]);
  });

  it("in the water the button dives as it always did", () => {
    const { m, me } = setup();
    const [x, z] = runway(4, true);
    put(me, x, z);
    run(m, hold({ dive: true }), 0.3);
    expect(me.diving).toBe(true);
    expect(me.leaping).toBe(false);
  });

  it("comes back from a knockout standing, and swapping rides drops the frog form", () => {
    const { m, me } = setup();
    put(me, ...runway(4));
    change(m);
    me.out = STEP / 2;
    step(m, NO_INPUT);
    expect(me.leaping).toBe(false);
    me.leaping = true;
    setAnimal(me, "lion");
    expect(me.leaping).toBe(false);
  });

  it("online: guests see the form, and a guest's own guess changes with its button", () => {
    const { m, me } = setup();
    const [x, z] = runway(20);
    put(me, x, z);
    change(m);
    const snap = { ...encodeSnap(m), me: encodeMe(me) };
    const wire = decodeBinarySnap(encodeBinarySnap(m, m.players[1], new PeerDeltaState(), 1, true), null);
    for (const s of [snap, wire!]) {
      const { m: guest } = setup();
      applySnap(guest, s, s, 1);
      expect(guest.players[0].leaping).toBe(true);
    }
    predict(m, me, hold({ dive: true }));
    expect(me.leaping).toBe(false);
  });

  it("online: your own combo and smash come back from the host as they stood", () => {
    const { m, me } = setup();
    const back = () => decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!.me!;
    Object.assign(me, { swings: 2, swingT: 0.8, smashT: 0, morphT: 0.2, leaping: true });
    let got = back();
    expect([got.swings, got.smashT, got.leaping]).toEqual([2, 0, true]);
    expect(got.swingT).toBeCloseTo(0.8, 5);
    expect(got.morphT).toBeCloseTo(0.2, 5);
    Object.assign(me, { swings: 0, swingT: 0, smashT: 0.3, morphT: 0, leaping: false });
    got = back();
    expect([got.swings, got.swingT, got.leaping]).toEqual([0, 0, false]);
    expect(got.smashT).toBeCloseTo(0.3, 5);
  });

  it("CPUs ride it well: they fight up close, land hits and use the frog form to get about", () => {
    let hits = 0;
    let bashes = 0;
    let guards = 0;
    let frogT = 0;
    let fightT = 0;
    for (const seed of [3, 4, 5]) {
      const m = createMatch({ seed, humanAnimal: "frog", perTeam: 4, duration: 120, flagsPerTeam: 1, mode: "capture", world: "home" });
      for (const p of m.players) {
        p.cpu = true;
        if (p.team === 0) setAnimal(p, "frog");
      }
      for (let i = 0; i < 90 / STEP && !m.over; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind === "shieldBash") bashes++;
          if ((e.kind === "hit" || e.kind === "ko") && e.by >= 0 && m.players[e.by].team === 0) hits++;
        }
        guards += m.players.filter((p) => p.guardOn).length * STEP;
        for (const p of m.players) if (p.team === 0 && p.out <= 0 && p.medium === "land") p.leaping ? frogT++ : fightT++;
      }
    }
    expect(guards).toBeGreaterThan(10);
    expect(hits).toBeGreaterThan(20);
    expect(bashes).toBeGreaterThan(3);
    expect(frogT / (frogT + fightT)).toBeGreaterThan(0.1);
    expect(fightT / (frogT + fightT)).toBeGreaterThan(0.1);
  });
});
