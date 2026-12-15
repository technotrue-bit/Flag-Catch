import { describe, expect, it } from "vitest";
import { type Match, NO_INPUT, STEP, createMatch, evading, step, tune } from "./sim";

type P = Match["players"][number];

/** You on an eagle cruising level along +z in the middle of the island, everyone else parked and harmless. */
function cruising(): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 5, humanAnimal: "eagle", perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  for (const p of m.players) {
    if (p.id === 0) continue;
    p.cpu = false;
    p.stun = 999;
  }
  const me = m.players[0];
  me.x = 0;
  me.z = -20;
  me.heading = 0;
  for (let i = 0; i < 1.5 / STEP; i++) step(m, { ...NO_INPUT, dirX: 0, dirZ: 1 });
  const foe = m.players.find((o) => o.team !== me.team)!;
  return { m, me, foe };
}

const ahead = { ...NO_INPUT, dirX: 0, dirZ: 1 };

/** A lock-on missile (the Jet Raven's) `back` meters behind you, flying at you and locked on. */
function jetMissileOnTail(m: Match, me: P, foe: P, back: number): Match["fires"][number] {
  const f: Match["fires"][number] = {
    id: m.nextFireId++,
    owner: foe.id,
    team: foe.team,
    x: me.x,
    y: me.y + 0.8,
    z: me.z - back,
    vx: 0,
    vy: 0,
    vz: tune.jetMissileSpeed,
    skidding: false,
    life: tune.jetMissileLife,
    bomb: false,
    homing: me.id,
    style: "jetmissile",
  };
  m.fires.push(f);
  return f;
}

/** Whether you were hit (or lost hearts) over `secs` seconds of flying on with `input`. */
function hitOver(m: Match, me: P, secs: number, input = ahead): boolean {
  const hp = me.hp;
  let hit = false;
  for (let i = 0; i < secs / STEP; i++) {
    step(m, input);
    if (m.events.some((e) => (e.kind === "hit" || e.kind === "ko") && "player" in e && e.player === me.id)) hit = true;
  }
  return hit || me.hp < hp || me.out > 0;
}

describe("shaking off a missile with a barrel roll or loop", () => {
  it("a locked missile left alone catches you", () => {
    const { m, me, foe } = cruising();
    jetMissileOnTail(m, me, foe, 14);
    expect(hitOver(m, me, 3)).toBe(true);
  });

  it("a barrel roll shakes off a locked missile for good, and it flies on past", () => {
    const { m, me, foe } = cruising();
    const f = jetMissileOnTail(m, me, foe, 14);
    step(m, { ...ahead, roll: 1 });
    expect(evading(me)).toBe(true);
    expect(f.homing).toBe(-2);
    expect(f.dodged).toBe(me.id);
    expect(m.missileLock).toBe(false);
    expect(hitOver(m, me, 3)).toBe(false);
  });

  it("a loop shakes it off too", () => {
    const { m, me, foe } = cruising();
    const f = jetMissileOnTail(m, me, foe, 14);
    step(m, { ...ahead, loop: true });
    expect(f.homing).toBe(-2);
    expect(hitOver(m, me, 3)).toBe(false);
  });

  it("a paper missile shaken off never comes back for you", () => {
    const { m, me, foe } = cruising();
    const f: Match["fires"][number] = {
      id: m.nextFireId++,
      owner: foe.id,
      team: foe.team,
      x: me.x + 20,
      y: me.y,
      z: me.z,
      vx: -tune.missileSpeed,
      vy: 0,
      vz: 0,
      skidding: false,
      life: 4,
      bomb: false,
      homing: me.id,
    };
    m.fires.push(f);
    step(m, { ...ahead, roll: -1 });
    expect(f.homing).not.toBe(me.id);
    expect(f.dodged).toBe(me.id);
    // Long after the roll it still won't pick you again.
    for (let i = 0; i < (tune.rollTime + 1) / STEP && m.fires.includes(f); i++) {
      step(m, ahead);
      expect(f.homing).not.toBe(me.id);
    }
  });

  it("only while rolling or looping", () => {
    const { me } = cruising();
    expect(evading(me)).toBe(false);
  });
});
