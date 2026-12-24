import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { type CheckpointMeta, PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint } from "./codec";
import { eventOk } from "./net/room";
import { applyMe, applySnap, encodeSnap } from "./net/snap";
import { type Match, NO_INPUT, type Player, STEP, type SimEvent, createMatch, isShell, nukeReady, predict, setAnimal, snipeMount, snipeSights, step, tune } from "./sim";
import { WORLD_HALF_X, WORLD_HALF_Z } from "./terrain";

/** A match (two a side unless told) with the Night Bat in it at (0, z) facing the middle, everyone else parked out of the way. */
function battle(seed = 5, perTeam = 2) {
  const m = createMatch({ seed, humanAnimal: "bat", perTeam, duration: 600, flagsPerTeam: 2 });
  const me = m.players[0];
  me.x = 0;
  me.z = 0;
  me.heading = 0;
  me.alt = 6;
  me.y = m.field.surfaceAt(0, 0) + 6;
  me.onSurface = false;
  me.shieldT = 0;
  const foe = m.players.find((p) => p.team !== me.team)!;
  // Everyone else is a lion with nobody at the controls.
  for (const p of m.players) {
    if (p === me) continue;
    setAnimal(p, "lion");
    p.cpu = false;
    park(p);
  }
  return { m, me, foe };
}
function park(p: Player): void {
  p.out = 9999;
}
/** Stands someone still on the ground at (x, z), alive and unshielded. */
function stand(m: Match, p: Player, x: number, z: number): void {
  p.out = 0;
  p.x = x;
  p.z = z;
  p.y = m.field.surfaceAt(x, z);
  p.sx = p.sz = p.kx = p.kz = p.vy = p.speed = 0;
  p.onSurface = true;
  p.shieldT = p.starT = p.stun = 0;
  p.carrying = -1;
}
/** The stick that points the sniping gun at (x, y, z). */
function aimAt(p: Player, x: number, y: number, z: number): { dirX: number; dirZ: number; aimPitch: number } {
  const [mx, my, mz] = snipeMount(p, p.heading, Math.sign(Math.sin(Math.atan2(x - p.x, z - p.z) - p.heading)) || 1);
  const d = Math.hypot(x - mx, z - mz);
  return { dirX: (x - mx) / d, dirZ: (z - mz) / d, aimPitch: Math.atan2(y - my, d) };
}
/** Runs `s` seconds of `input`, holding `hold` before each step, and gathers the events. */
function run(m: Match, s: number, input: Partial<typeof NO_INPUT> = {}, hold?: () => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < Math.round(s / STEP); i++) {
    hold?.();
    step(m, { ...NO_INPUT, ...input });
    seen.push(...m.events);
  }
  return seen;
}

describe("the Night Bat's bomber", () => {
  it("flies higher than the other flyers", () => {
    const def = ANIMALS.bat;
    expect(flies(def)).toBe(true);
    expect(def.highFlyer!.cruise).toBeGreaterThan(tune.flyHeight);
    expect(def.highFlyer!.ceiling).toBeGreaterThan(tune.flyCeiling);
    const { m, me } = battle();
    run(m, 4, { dirZ: 0.3, climb: 1 } as never);
    expect(me.y - m.field.surfaceAt(me.x, me.z)).toBeGreaterThan(tune.flyCeiling);
    expect(me.alt).toBeLessThanOrEqual(def.highFlyer!.ceiling + 1e-6);
  });

  it("dips by itself over a flag it can take, and goes back up", () => {
    const { m, me } = battle();
    const flag = m.flags.find((f) => f.team !== me.team)!;
    me.x = flag.x;
    me.z = flag.z - Math.sign(flag.z) * 40;
    me.heading = flag.z > 0 ? 0 : Math.PI;
    me.y = m.field.surfaceAt(me.x, me.z) + 6;
    const high = () => me.y - m.field.surfaceAt(me.x, me.z);
    expect(high()).toBeGreaterThan(5);
    run(m, 5, { dirZ: Math.sign(flag.z) }, () => (me.item = null));
    expect(me.carrying).toBe(flag.id);
    // Up where it was put by hand it stays, over a flag or not.
    const { m: n, me: up } = battle();
    const f = n.flags.find((g) => g.team !== up.team)!;
    up.alt = 14;
    up.x = f.x;
    up.z = f.z - Math.sign(f.z) * 20;
    up.y = n.field.surfaceAt(up.x, up.z) + 14;
    up.heading = f.z > 0 ? 0 : Math.PI;
    run(n, 2, { dirZ: Math.sign(f.z) });
    expect(up.carrying).toBe(-1);
    expect(up.y - n.field.surfaceAt(up.x, up.z)).toBeGreaterThan(9);
  });

  it("tilts over and pours rounds down on a rival below it", () => {
    const { m, me, foe } = battle();
    const hold = () => {
      stand(m, foe, 2, 9);
      me.x = 0;
      me.z = 0;
      me.heading = 0;
    };
    const seen = run(m, 1.6, { fire: true }, hold);
    const shots = seen.filter((e) => e.kind === "belly" && e.player === me.id);
    expect(shots.length).toBeGreaterThan(12);
    expect(shots.every((e) => eventOk(e, m.players.length))).toBe(true);
    expect(me.tiltT).toBeGreaterThan(0);
    // The turret points down at them and off to their side.
    expect(me.closePitch).toBeLessThan(-0.3);
    expect(me.closeYaw).toBeGreaterThan(0.05);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    // It heats up if held, and cools again.
    run(m, 4, { fire: true }, hold);
    expect(seen.length).toBeGreaterThan(0);
    const hot = run(m, 1, { fire: true }, hold);
    expect(me.overheat > 0 || hot.some((e) => e.kind === "overheat")).toBe(true);
  });

  it("switches to the sniping position and back with SPECIAL", () => {
    const { m, me } = battle();
    expect(me.gunMode).toBe(0);
    let seen = run(m, STEP, { special: true });
    expect(me.gunMode).toBe(1);
    expect(seen.find((e) => e.kind === "gunSwap")).toMatchObject({ player: me.id, n: 1 });
    seen = run(m, 0.6);
    seen = run(m, STEP, { special: true });
    expect(me.gunMode).toBe(0);
    expect(seen.find((e) => e.kind === "gunSwap")).toMatchObject({ player: me.id, n: 0 });
  });

  it("banks into a straight run to snipe: up a little, slower, and the stick no longer turns it", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    run(m, 1);
    const [y0, h0, x0, z0] = [me.y, me.heading, me.x, me.z];
    // The stick hard over every way there is.
    for (let i = 0; i < 120; i++) {
      const a = (i * Math.PI) / 30;
      me.throwCd = 5;
      step(m, { ...NO_INPUT, fire: true, climb: i % 40 < 20 ? 1 : -1, dirX: Math.sin(a), dirZ: Math.cos(a), aimPitch: -0.8 });
    }
    expect(me.heading).toBe(h0);
    // Straight along its heading.
    const along = (me.x - x0) * Math.sin(h0) + (me.z - z0) * Math.cos(h0);
    expect(Math.hypot(me.x - x0, me.z - z0)).toBeCloseTo(along, 3);
    expect(me.speed).toBeCloseTo(me.def.airSpeed * tune.snipePace, 3);
    expect(me.y - y0 - (m.field.surfaceAt(me.x, me.z) - m.field.surfaceAt(x0, z0))).toBeGreaterThan(tune.snipeRise - 1);
    expect(me.alt).toBeLessThan(7);
    // Let go, it settles back to the height it was at.
    run(m, 2.5);
    expect(me.y - m.field.surfaceAt(me.x, me.z)).toBeLessThan(8);
  });

  it("fires its first round a second after the sights come up, then 2, 3 and after a longer wait the big one, and every one bursts", () => {
    const { m, me, foe } = battle(5, 3);
    const [near, far] = m.players.filter((p) => p.team !== me.team && p !== foe);
    me.gunMode = 1;
    const fired: { n: number; at: number }[] = [];
    const lost: { reach?: number; on: number; near: number; far: number }[] = [];
    const start = m.time;
    for (let i = 0; i < 60 * 5 && lost.length < 4; i++) {
      me.x = 0;
      me.z = 0;
      // One right where it's aimed, and two off to one side: for the first three in and out of their burst, then wider.
      const big = lost.length === 3;
      stand(m, foe, 24, 0);
      stand(m, near, 24, big ? 3.6 : 2.1);
      stand(m, far, 24, big ? -4.8 : -3.2);
      for (const p of [foe, near, far]) p.hp = p.maxHp = 9;
      step(m, { ...NO_INPUT, fire: true, ...aimAt(me, foe.x, foe.y + 0.6, foe.z) });
      for (const e of m.events) {
        if (e.kind === "snipe" && e.player === me.id) fired.push({ n: e.n, at: m.time - start });
        if (e.kind !== "boom" || e.player !== me.id) continue;
        expect(eventOk(e, m.players.length)).toBe(true);
        expect(e.small).toBe(true);
        lost.push({ reach: e.reach, on: 9 - foe.hp, near: 9 - near.hp, far: 9 - far.hp });
      }
    }
    expect(fired.map((f) => f.n)).toEqual([1, 2, 3, 4]);
    expect(tune.snipeAim).toBe(1);
    expect(fired[0].at).toBeCloseTo(tune.snipeSet + 1, 1);
    expect(fired[1].at - fired[0].at).toBeCloseTo(tune.snipeGap, 1);
    expect(fired[2].at - fired[1].at).toBeCloseTo(tune.snipeGap, 1);
    expect(fired[3].at - fired[2].at).toBeCloseTo(tune.snipeCharge, 1);
    // A heart each to everyone within two and a half meters, then two to everyone within four; nothing past that.
    const small = { reach: 2.5, on: 1, near: 1, far: 0 };
    expect(lost).toEqual([small, small, small, { reach: 4, on: 2, near: 2, far: 0 }]);
  });

  it("only its own rounds burst: the Tank Turtle's still hits just the one it strikes", () => {
    const { m, me, foe: turtle } = battle();
    setAnimal(turtle, Object.values(ANIMALS).find((a) => a.weapon === "sniper")!.id);
    const round = { id: 1, owner: me.id, team: me.team, x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, style: "sniper" as const };
    expect(isShell(m, round)).toBe(true);
    expect(isShell(m, { ...round, style: "bigshot" })).toBe(true);
    expect(isShell(m, { ...round, owner: turtle.id })).toBe(false);
    expect(isShell(m, { ...round, style: "tracer" })).toBe(false);
  });

  it("never locks on: every round goes just where it's pointed, past a rival standing close by", () => {
    const { m, me, foe } = battle();
    me.gunMode = 1;
    const spot = { x: 24, z: 0 };
    let rounds = 0;
    for (let i = 0; i < 60 * 4; i++) {
      me.x = me.z = 0;
      // Six meters from where it's aimed: just clear of the biggest burst.
      stand(m, foe, spot.x, spot.z + 6);
      const [x, y, z] = snipeMount(me, me.heading, 1);
      const aim = aimAt(me, spot.x, m.field.surfaceAt(spot.x, spot.z), spot.z);
      step(m, { ...NO_INPUT, fire: true, ...aim });
      if (!m.events.some((e) => e.kind === "snipe")) continue;
      rounds++;
      const f = m.fires[m.fires.length - 1];
      const v = Math.hypot(f.vx, f.vy, f.vz);
      // Carried on, it passes within a hand's width of the place aimed at.
      const d = Math.hypot(spot.x - x, m.field.surfaceAt(spot.x, spot.z) - y, spot.z - z);
      expect(Math.hypot(x + (f.vx / v) * d - spot.x, z + (f.vz / v) * d - spot.z)).toBeLessThan(0.25);
    }
    expect(rounds).toBeGreaterThanOrEqual(4);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it("only points down, and out of the side it started on", () => {
    for (const side of [1, -1]) {
      const { m, me } = battle();
      me.gunMode = 1;
      // (Its left is +x here.) Asked to point up, and then round to the other side.
      run(m, 1, { fire: true, dirX: side, aimPitch: 1 });
      expect(Math.sign(me.closeYaw)).toBe(side);
      expect(me.aimPitch).toBeCloseTo(-tune.snipeShallow, 5);
      run(m, 1.5, { fire: true, dirX: -side, dirZ: 0.4, aimPitch: -3 });
      expect(Math.abs(me.closeYaw - (side * Math.PI) / 2)).toBeLessThanOrEqual(tune.snipeArc + 1e-6);
      expect(me.aimPitch).toBeCloseTo(-tune.snipeSteep, 5);
    }
  });

  it("breaks off for a roll, a loop or a boost, and has to aim afresh after", () => {
    for (const out of [{ roll: 1 }, { loop: true }, { boost: true }] as Partial<typeof NO_INPUT>[]) {
      const { m, me } = battle();
      me.gunMode = 1;
      run(m, 0.8, { fire: true, dirX: 1 });
      expect(me.scopeT).toBeGreaterThan(0.7);
      step(m, { ...NO_INPUT, fire: true, ...out });
      step(m, { ...NO_INPUT, fire: true });
      if (out.boost) expect(me.scopeT).toBeLessThan(0.05);
      else expect(me.scopeT).toBe(0);
    }
  });

  it("comes round by itself at the edge of the map", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    for (const [x, z, h] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2 + 0.4], [0, 1, 0.3], [0, -1, Math.PI], [1, 1, 0.8]]) {
      me.x = x * (WORLD_HALF_X - 6);
      me.z = z * (WORLD_HALF_Z - 6);
      me.heading = h;
      run(m, 6, { fire: true, dirX: 1 }, () => (me.throwCd = 5));
      expect(Math.abs(me.x)).toBeLessThan(WORLD_HALF_X);
      expect(Math.abs(me.z)).toBeLessThan(WORLD_HALF_Z);
      expect(me.speed).toBeGreaterThan(4);
    }
  });

  it("only marks rivals its gun could reach out of that side", () => {
    const { m, me, foe } = battle();
    me.gunMode = 1;
    stand(m, foe, 24, 0);
    expect(snipeSights(m, me, 1)).toEqual([foe]);
    expect(snipeSights(m, me, 0)).toEqual([foe]);
    expect(snipeSights(m, me, -1)).toEqual([]);
    m.smokes.push(24, 0);
    expect(snipeSights(m, me, 1)).toEqual([]);
    m.smokes.length = 0;
    // Dead ahead and behind it can't.
    stand(m, foe, 0, 24);
    expect(snipeSights(m, me, 0)).toEqual([]);
    stand(m, foe, 0, -24);
    expect(snipeSights(m, me, 0)).toEqual([]);
    stand(m, foe, 24, 0);
    foe.team = me.team;
    expect(snipeSights(m, me, 1)).toEqual([]);
  });

  it("rides out a hit while sniping: no stun, no hop and hardly a shove, just a beat off the gun", () => {
    const fly = (sniping: boolean, shot: boolean, cpu = false, seed = 5) => {
      const { m, me, foe } = battle(seed);
      me.gunMode = 1;
      const at = { fire: sniping, dirX: sniping ? 1 : 0, aimPitch: -0.7 };
      stand(m, foe, -30, 0);
      run(m, 1.6, at, () => (me.throwCd = 5));
      me.throwCd = 0.05;
      me.cpu = cpu;
      if (shot) m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: me.x - 2, y: me.y + 0.8, z: me.z, vx: 60, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, confetti: true, damage: 1, style: "sniper" });
      const path: { x: number; y: number }[] = [];
      let stun = 0;
      let fired = 0;
      for (let i = 0; i < 40; i++) {
        step(m, { ...NO_INPUT, ...at });
        path.push({ x: me.x, y: me.y });
        stun = Math.max(stun, me.stun);
        if (!fired && m.events.some((e) => e.kind === "snipe")) fired = i * STEP;
      }
      return { path, stun, fired, hp: me.hp };
    };
    // How far the hit knocked it off the way it would have flown.
    const thrown = (sniping: boolean) => {
      const a = fly(sniping, true);
      const b = fly(sniping, false);
      expect(a.hp).toBe(b.hp - 1);
      return { stun: a.stun, late: a.fired - b.fired, up: Math.max(...a.path.map((p, i) => Math.abs(p.y - b.path[i].y))), side: Math.max(...a.path.map((p, i) => Math.abs(p.x - b.path[i].x))) };
    };
    const steady = thrown(true);
    const loose = thrown(false);
    expect(loose.stun).toBeGreaterThan(0.2);
    expect(steady.stun).toBe(0);
    expect(loose.up).toBeGreaterThan(0.1);
    expect(steady.up).toBeLessThan(0.05);
    expect(steady.side).toBeLessThan(loose.side * 0.4);
    // The gun loses the time the stun would have cost it.
    expect(steady.late).toBeGreaterThan(0.2);
    expect(steady.late).toBeLessThan(0.5);
    // Only for a person: a CPU's bomber flinches as it always has (unless it rolls out of the way).
    const hits = [1, 2, 3, 4, 5, 6].map((seed) => fly(true, true, true, seed)).filter((f) => f.hp < 3);
    expect(hits.length).toBeGreaterThan(0);
    for (const f of hits) expect(f.stun).toBeGreaterThan(0.2);
  });

  it("starts the count over once FIRE has been let go a while", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    run(m, 1.9, { fire: true, dirX: 1, aimPitch: -0.7 });
    expect(me.snipeN).toBeGreaterThan(0);
    run(m, tune.snipeKeep + 0.2);
    expect(me.snipeN).toBe(0);
  });

  it("flies and aims the same on its own phone as on the host's", () => {
    const { m, me } = battle();
    const guest = battle().m;
    me.gunMode = guest.players[0].gunMode = 1;
    for (let i = 0; i < 90; i++) {
      const input = { ...NO_INPUT, fire: true, dirX: -1, dirZ: Math.sin(i / 20) * 0.6, aimPitch: -0.5 - i / 300 };
      step(m, input);
      predict(guest, guest.players[0], input);
    }
    const g = guest.players[0];
    expect([g.x, g.y, g.z, g.heading, g.closeYaw, g.aimPitch, g.scopeT]).toEqual([me.x, me.y, me.z, me.heading, me.closeYaw, me.aimPitch, me.scopeT]);
  });

  it("earns its nuke at 30 knockouts, and only then", () => {
    const { m, me, foe } = battle();
    let ready = 0;
    for (let k = 1; k <= tune.nukeKills; k++) {
      expect(nukeReady(m, me)).toBe(false);
      stand(m, foe, 0, 6);
      foe.hp = 0.1;
      me.streak = 0;
      me.x = me.z = me.heading = 0;
      const seen = run(m, 1.5, { fire: true }, () => {
        if (foe.out <= 0) stand(m, foe, 0, 6);
        me.x = me.z = me.heading = me.heat = me.overheat = 0;
        me.gunMode = 0;
      });
      ready += seen.filter((e) => e.kind === "nukeReady").length;
      expect(me.nukeKills).toBe(k);
      expect(ready).toBe(k === tune.nukeKills ? 1 : 0);
      park(foe);
    }
    expect(nukeReady(m, me)).toBe(true);
    expect(tune.nukeKills).toBe(30);
    // More knockouts while it waits don't pile up toward a second.
    expect(me.nukeKills).toBe(tune.nukeKills);
  });

  it("climbs for the nuke, which flattens everything six bombs wide, then has to be earned again", () => {
    expect(tune.nukeRadius).toBe(6 * tune.bombRadius);
    const { m, me, foe } = battle();
    const other = m.players.find((p) => p.team !== me.team && p !== foe)!;
    const mate = m.players.find((p) => p.team === me.team && p !== me)!;
    me.nukeKills = tune.nukeKills;
    let top = 0;
    let at: Extract<SimEvent, { kind: "nuke" }> | undefined;
    let warned = false;
    for (let i = 0; i < 60 * 8 && !at; i++) {
      stand(m, foe, 0, 10);
      stand(m, other, 24, 14);
      stand(m, mate, 0, 6);
      me.x = 0;
      me.z = 0;
      step(m, { ...NO_INPUT, jump: i === 0 });
      top = Math.max(top, me.y - m.field.surfaceAt(me.x, me.z));
      for (const e of m.events) {
        if (e.kind === "nukeRun") warned = true;
        if (e.kind === "nuke") at = e;
      }
    }
    expect(warned).toBe(true);
    expect(at).toBeDefined();
    expect(eventOk(at, m.players.length)).toBe(true);
    expect(top).toBeGreaterThan(tune.flyCeiling + 8);
    expect(foe.out).toBeGreaterThan(0);
    // Out past the middle it's two hearts.
    expect(other.hp).toBeLessThanOrEqual(other.maxHp - tune.nukeDamage);
    expect(mate.hp).toBe(mate.maxHp);
    // Its own knockouts don't count toward the next.
    expect(me.nukeKills).toBe(0);
    expect(nukeReady(m, me)).toBe(false);
    // And back down to its usual height.
    run(m, 8);
    expect(me.y - m.field.surfaceAt(me.x, me.z)).toBeLessThanOrEqual(ANIMALS.bat.highFlyer!.ceiling + 0.5);
  });

  it("drops an ordinary bomb while the nuke isn't earned", () => {
    const { m, me } = battle();
    step(m, { ...NO_INPUT, jump: true });
    const bomb = m.fires.find((f) => f.owner === me.id);
    expect(bomb?.bomb).toBe(true);
    expect(bomb?.style).toBeUndefined();
    expect(me.nukeT).toBe(0);
  });

  it("gets the nuke back if it's knocked out before letting it go, and keeps its count through a respawn", () => {
    const { m, me } = battle();
    me.nukeKills = tune.nukeKills;
    step(m, { ...NO_INPUT, jump: true });
    expect(me.nukeT).toBeGreaterThan(0);
    me.out = 0.05;
    run(m, 0.2);
    expect(me.out).toBeLessThanOrEqual(0);
    expect(me.nukeT).toBe(0);
    expect(me.nukeKills).toBe(tune.nukeKills);
  });

  it("looks the same on a friend's phone: guns, tilt, big shell and nuke cross in snapshots", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    me.snipeN = 3;
    me.nukeKills = 17;
    me.closeYaw = 0.4;
    me.closePitch = -0.9;
    const base = { owner: me.id, team: me.team, x: 1, y: 5, z: 2, vx: 0, vy: -3, vz: 8, skidding: false, life: 1 };
    m.fires.length = 0;
    m.fires.push({ ...base, id: 900, bomb: false, confetti: true, style: "bigshot" }, { ...base, id: 901, bomb: true, style: "nuke" }, { ...base, id: 902, bomb: true }, { ...base, id: 903, bomb: false, confetti: true, style: "sniper" }, { ...base, id: 904, bomb: true, style: "grenade" });
    const guest = createMatch({ seed: 5, humanAnimal: "bat", perTeam: 2, duration: 600, flagsPerTeam: 2 });
    const check = () => {
      expect(guest.fires.map((f) => [f.id, f.style, !!f.bomb])).toEqual([[900, "bigshot", false], [901, "nuke", true], [902, undefined, true], [903, "sniper", false], [904, "grenade", true]]);
      expect(guest.players[0].gunMode).toBe(1);
    };
    const plain = encodeSnap(m);
    applySnap(guest, plain, plain, 1);
    check();
    const bin = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!;
    applySnap(guest, bin, bin, 1);
    check();
    applyMe(guest, bin.me!);
    expect(guest.players[0]).toMatchObject({ gunMode: 1, snipeN: 3, nukeKills: 17 });
    expect(guest.players[0].closeYaw).toBeCloseTo(0.4, 2);
    expect(guest.players[0].closePitch).toBeCloseTo(-0.9, 2);
    // Another phone sees it tilt over its turret and climb with its nuke.
    me.gunMode = 0;
    me.tiltT = 0.3;
    me.nukeT = 5;
    const next = decodeBinarySnap(encodeBinarySnap(m, m.players[1], new PeerDeltaState(), 0, true), null)!;
    applySnap(guest, next, next, 1);
    expect(guest.players[0].gunMode).toBe(0);
    expect(guest.players[0].tiltT).toBeGreaterThan(0);
    expect(guest.players[0].nukeT).toBeGreaterThan(0);
  });

  it("keeps its gun and its count when a match is picked up again", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    me.nukeKills = 22;
    const meta = {
      at: Date.now(),
      setup: { animal: "bat", per: 2, mode: "capture", world: "home", medic: false, difficulty: "medium", hordeWaves: 5, hordeTeamSize: 8, hordeMaxEnemies: 40 },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    } as CheckpointMeta;
    const saved = decodeCheckpoint(encodeCheckpoint(m, meta))!;
    expect(saved).not.toBeNull();
    const back = battle().m;
    expect(saved.apply(back)).toBe(true);
    expect(back.players[me.id]).toMatchObject({ gunMode: 1, nukeKills: 22 });
  });

  it("is used by the computer's Night Bats too", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 3; seed++) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 6, duration: 600, flagsPerTeam: 3, difficulty: "hard" });
      const bats = m.players.filter((p) => p.cpu && p.id % 2 === 1);
      for (const b of bats) setAnimal(b, "bat");
      bats[0].nukeKills = tune.nukeKills;
      for (let i = 0; i < 60 * 60; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if ((e.kind === "belly" || e.kind === "snipe" || e.kind === "gunSwap" || e.kind === "nukeRun" || e.kind === "nuke") && m.players[e.player].cpu) seen.add(e.kind);
          if (e.kind === "nukeRun") expect(m.players[e.player].cpu).toBe(true);
        }
        if (seen.size === 5) return;
      }
    }
    expect([...seen].sort()).toEqual(["belly", "gunSwap", "nuke", "nukeRun", "snipe"]);
  });
});
