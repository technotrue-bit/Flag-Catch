import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { type MatchRead, type Personality, type RideChoice, chooseRide, chooseStance, learn, lifeReward, makeAdapt, noteFight } from "./adapt";
import { NO_INPUT, createMatch, queueCharacter, readMatch, rideFull, step } from "./sim";
import { allowedAnimals, allowedOn, healersFor, roleCap, roleOf, worldFit } from "./lineup";

const plain: Personality = { aggression: 0.5, boldness: 0.5, objectiveFocus: 0.6, independence: 0.55, archetype: "maverick" };
const read = (r: Partial<MatchRead>): MatchRead => ({ lead: 0, late: 0.3, control: 0, fights: 0, form: 0, enemyAir: 0, ...r });
const still = () => 0.5;

describe("each bot's read of the match", () => {
  it("pushes when behind with time running out, and locks it down when ahead late", () => {
    const a = makeAdapt(plain);
    a.stance = "skirmish";
    expect(chooseStance(a, plain, read({ lead: -0.7, late: 0.85 }), still, 0)).toBe("attack");
    expect(a.why).toMatch(/behind/i);
    expect(chooseStance(a, plain, read({ lead: 0.7, late: 0.85 }), still, 0)).toBe("defend");
    expect(a.why).toMatch(/ahead/i);
  });

  it("sticks together after losing fight after fight, and presses when winning them", () => {
    const a = makeAdapt(plain);
    for (let i = 0; i < 20; i++) noteFight(a, false);
    expect(a.fightRead).toBeLessThan(-0.8);
    a.form = -0.6;
    expect(chooseStance(a, plain, read({ fights: a.fightRead, form: a.form }), still, 0)).toBe("support");
    for (let i = 0; i < 30; i++) noteFight(a, true);
    a.form = 0.6;
    const s = chooseStance(a, plain, read({ fights: a.fightRead, form: a.form }), still, 0);
    expect(["skirmish", "attack"]).toContain(s);
  });

  it("keeps a stance that's working rather than flipping on a small change", () => {
    const a = makeAdapt(plain);
    a.stance = "attack";
    a.stanceVal[0] = 0.6;
    expect(chooseStance(a, plain, read({ lead: 0.1 }), still, 0)).toBe("attack");
    expect(a.why).toBe("");
  });

  it("learns: a stance that keeps going badly gets dropped", () => {
    const a = makeAdapt(plain);
    const r = read({});
    const first = chooseStance(a, plain, r, still, 0);
    for (let life = 0; life < 12; life++) {
      learn(a, "lion", a.stance === first ? -0.9 : 0.3);
      chooseStance(a, plain, r, still, 0);
    }
    expect(a.stance).not.toBe(first);
    expect(a.rideVal.lion).toBeDefined();
  });

  it("scores a life: knockouts and holding on are good, a quick knockout is bad", () => {
    const a = makeAdapt(plain);
    a.lifeT = 10;
    a.lifeKos = 0;
    expect(lifeReward(a, 0, 14)).toBeLessThan(-0.5);
    a.lifeKos = 3;
    expect(lifeReward(a, 0.2, 80)).toBeGreaterThan(0.5);
  });

  it("picks a ride that suits its stance, and keeps one that's working", () => {
    const world = "home";
    const options = allowedAnimals(world).map((id) => ANIMALS[id]);
    const choice = (current: string, r = read({})): RideChoice => ({
      current: ANIMALS[current],
      options,
      fit: (d) => worldFit(d, world),
      teamStyles: {},
      teamSize: 8,
      teamMedics: 1,
      isMedic: false,
      allowMedic: true,
      read: r,
    });
    const a = makeAdapt(plain);
    a.stance = "defend";
    const raider = options.find((d) => d.style === "raider" && !d.medic)!;
    const next = chooseRide(a, choice(raider.id), still);
    expect(next).not.toBeNull();
    expect(ANIMALS[next!].style).not.toBe("raider");
    // The same raider, but it has been doing well on it: keep it.
    a.rideVal[raider.id] = 0.9;
    a.form = 0.8;
    expect(chooseRide(a, choice(raider.id, read({ lead: 0.5 })), still)).toBeNull();
  });
});

describe("Change character", () => {
  const make = () => createMatch({ seed: 77, humanAnimal: "lion", perTeam: 4, duration: 180, flagsPerTeam: 1, mode: "capture", world: "home" });

  it("waits for your next respawn, then puts you on the new ride", () => {
    const m = make();
    const me = m.players[0];
    const pick = allowedAnimals("home").find((id) => id !== "lion" && !ANIMALS[id].medic)!;
    expect(queueCharacter(m, 0, pick)).toBe(true);
    for (let i = 0; i < 30; i++) step(m, NO_INPUT);
    expect(me.def.id).toBe("lion");
    expect(me.nextAnimal).toBe(pick);
    me.out = 0.01;
    let swapped = false;
    for (let i = 0; i < 3; i++) {
      step(m, NO_INPUT);
      if (m.events.some((e) => e.kind === "swap" && e.player === 0 && e.to === pick)) swapped = true;
    }
    expect(swapped).toBe(true);
    expect(me.def.id).toBe(pick);
    expect(me.nextAnimal).toBe("");
  });

  it("cancels when you pick the ride you're on, and refuses one that can't play the map", () => {
    const m = make();
    const pick = allowedAnimals("home").find((id) => id !== "lion")!;
    queueCharacter(m, 0, pick);
    queueCharacter(m, 0, "lion");
    expect(m.players[0].nextAnimal).toBe("");
    const banned = Object.keys(ANIMALS).find((id) => !allowedOn(id, "home"));
    if (banned) expect(queueCharacter(m, 0, banned)).toBe(false);
    expect(queueCharacter(m, 0, "nope")).toBe(false);
  });

  it("lets you take any ride, even one the bots are capped on, and the bots fit around you", () => {
    // Four a side: one healer (a CPU's), and one rider per special ability.
    const m = make();
    const mates = m.players.filter((p) => p.team === 0);
    expect(mates.filter((p) => p.medic)).toHaveLength(1);
    // Full for a bot, but you may still take it.
    expect(rideFull(m, 0, "axolotl")).toBe(true);
    expect(queueCharacter(m, 0, "axolotl")).toBe(true);
    expect(m.players[0].nextAnimal).toBe("axolotl");
    // A plain ride is never full.
    expect(rideFull(m, 0, "panther")).toBe(false);
    expect(queueCharacter(m, 0, "panther")).toBe(true);
    // Your queued pick holds its place: a bot teammate won't take the same ability in the meantime.
    const mammothMate = mates.find((p) => p.id !== 0 && !p.medic && roleOf(p.def) !== roleOf(ANIMALS.mammoth))!;
    queueCharacter(m, 0, "mammoth");
    expect(rideFull(m, mammothMate.id, "mammoth")).toBe(true);
  });
});

describe("bots adapt over a match", () => {
  it("read the match, change their game, and only change ride on a respawn", () => {
    const m = createMatch({ seed: 4242, humanAnimal: "lion", perTeam: 8, duration: 240, flagsPerTeam: 1, mode: "capture", world: "home" });
    m.players[0].cpu = true;
    const rides = m.players.map((p) => p.def.id);
    const stances = new Set<string>();
    let swaps = 0;
    let respawned: Set<number>;
    for (let i = 0; i < 60 * 200 && !m.over; i++) {
      step(m, NO_INPUT);
      respawned = new Set<number>();
      for (const e of m.events) {
        if (e.kind === "respawn") respawned.add(e.player);
        if (e.kind === "swap") {
          swaps++;
          // A swap only ever comes with a respawn of the same player in the same step.
          expect(m.events.some((r) => r.kind === "respawn" && r.player === e.player)).toBe(true);
        }
      }
      for (const p of m.players) {
        if (p.def.id !== rides[p.id]) {
          expect(respawned.has(p.id)).toBe(true);
          rides[p.id] = p.def.id;
        }
        if (p.mind.adapt.settled) stances.add(p.mind.adapt.stance);
      }
    }
    expect(stances.size).toBeGreaterThanOrEqual(2);
    expect(swaps).toBeGreaterThan(0);
    const r = readMatch(m, m.players[1]);
    for (const v of [r.lead, r.control, r.fights, r.form]) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("bots keep the teams' roles balanced", () => {
  it("every team keeps its set number of healers, and no ability goes past its cap, as bots change rides", () => {
    const size = 12;
    const m = createMatch({ seed: 909, humanAnimal: "lion", perTeam: size, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
    m.players[0].cpu = true;
    let swaps = 0;
    for (let i = 0; i < 60 * 240 && !m.over; i++) {
      step(m, NO_INPUT);
      if (m.events.some((e) => e.kind === "swap")) swaps++;
      if (i % 30) continue;
      for (const t of [0, 1]) {
        const team = m.players.filter((p) => p.team === t);
        const tally = new Map<string, number>();
        for (const p of team) {
          const r = roleOf(p.def);
          if (r) tally.set(r, (tally.get(r) ?? 0) + 1);
        }
        expect(tally.get("healer") ?? 0).toBe(healersFor(size));
        for (const [r, n] of tally) expect(n, `team ${t} ${r}`).toBeLessThanOrEqual(roleCap(r, size));
      }
    }
    expect(swaps).toBeGreaterThan(0);
  }, 60_000);
});
