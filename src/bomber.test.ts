import { describe, expect, it } from "vitest";
import { ANIMALS, flies } from "./animals";
import { type CheckpointMeta, PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint } from "./codec";
import { eventOk } from "./net/room";
import { applyMe, applySnap, encodeSnap } from "./net/snap";
import { type Match, NO_INPUT, type Player, STEP, type SimEvent, createMatch, nukeReady, setAnimal, snipeSeek, snipeSights, snipeTarget, step, tune } from "./sim";

/** A two-a-side match with the Night Bat in it at (0, z) facing the middle, everyone else parked out of the way. */
function battle(seed = 5) {
  const m = createMatch({ seed, humanAnimal: "bat", perTeam: 2, duration: 600, flagsPerTeam: 2 });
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

  it("snipes 1, 2, 3, then after a longer wait one big shot that bursts 2 meters round", () => {
    const { m, me, foe } = battle();
    const other = m.players.find((p) => p.team !== me.team && p !== foe)!;
    me.gunMode = 1;
    const fired: { n: number; at: number }[] = [];
    let firstThree = 0;
    let bigLoss = 0;
    let sideLoss = 0;
    let boom: SimEvent | undefined;
    for (let i = 0; i < 60 * 4; i++) {
      // Off to one side, inside the big one's burst but clear of the plain rounds.
      stand(m, foe, 0, 40);
      stand(m, other, 1.7, 40);
      const [a, b] = [foe.hp, other.hp];
      me.x = 0;
      me.z = 0;
      me.heading = 0;
      step(m, { ...NO_INPUT, fire: true });
      for (const e of m.events) {
        if (e.kind === "snipe" && e.player === me.id) fired.push({ n: e.n, at: m.time });
        if (e.kind === "boom" && e.player === me.id) boom = e;
      }
      if (boom) {
        bigLoss = a - foe.hp;
        sideLoss = b - other.hp;
        break;
      }
      firstThree += Math.max(0, a - foe.hp);
    }
    expect(fired.map((f) => f.n)).toEqual([1, 2, 3, 4]);
    expect(fired[1].at - fired[0].at).toBeCloseTo(tune.snipeGap, 1);
    expect(fired[2].at - fired[1].at).toBeCloseTo(tune.snipeGap, 1);
    expect(fired[3].at - fired[2].at).toBeCloseTo(tune.snipeCharge, 1);
    expect(firstThree).toBeCloseTo(tune.snipeDamage * 3, 5);
    expect(boom).toMatchObject({ reach: 2, small: true });
    expect(eventOk(boom, m.players.length)).toBe(true);
    // Two hearts to whoever it lands on and to anyone within two meters.
    expect(bigLoss).toBeGreaterThan(0);
    expect(sideLoss).toBeCloseTo(tune.bigShotDamage, 5);
    expect(tune.bigShotDamage).toBe(2);
    expect(tune.bigShotRadius).toBe(2);
  });

  it("homes its sights in on the rival nearest the middle, and lets the stick take them elsewhere", () => {
    const { m, me, foe } = battle();
    const other = m.players.find((p) => p.team !== me.team && p !== foe)!;
    me.gunMode = 1;
    const off = () => Math.abs(Math.atan2(foe.x - me.x, foe.z - me.z) - me.heading);
    const place = () => {
      // One 17 degrees round to the side, and another further off the middle the other way.
      stand(m, foe, 14, 46);
      stand(m, other, -22, 46);
      me.x = me.z = 0;
      foe.hp = foe.maxHp;
    };
    place();
    expect(snipeSeek(m, me)).toBe(foe);
    expect(off()).toBeGreaterThan(0.25);
    let last = me.heading;
    let fastest = 0;
    for (let i = 0; i < 60; i++) {
      place();
      step(m, { ...NO_INPUT, fire: true });
      fastest = Math.max(fastest, Math.abs(me.heading - last) / STEP);
      last = me.heading;
    }
    // Onto them within a second, never faster than a gentle turn, and the gun has come down to them too.
    expect(off()).toBeLessThan(0.03);
    expect(fastest).toBeLessThanOrEqual(tune.snipeHome + 0.001);
    expect(snipeTarget(m, me)?.target).toBe(foe);
    // Steered hard the other way it goes, homing or not.
    run(m, 1, { fire: true, dirX: -1, dirZ: 0.2 }, place);
    expect(off()).toBeGreaterThan(0.6);
  });

  it("only picks out rivals it could see from there", () => {
    const { m, me, foe } = battle();
    me.gunMode = 1;
    stand(m, foe, 0, 40);
    expect(snipeSights(m, me, 0.5)).toEqual([foe]);
    m.smokes.push(0, 40);
    expect(snipeSights(m, me, 0.5)).toEqual([]);
    m.smokes.length = 0;
    stand(m, foe, 0, -40);
    expect(snipeSights(m, me, 0.5)).toEqual([]);
    stand(m, foe, 0, 40);
    foe.team = me.team;
    expect(snipeSights(m, me, 0.5)).toEqual([]);
  });

  it("rides out a hit while sniping: no stun, no hop and hardly a shove, just a beat off the gun", () => {
    const fly = (sniping: boolean, shot: boolean, cpu = false) => {
      const { m, me, foe } = battle();
      me.gunMode = 1;
      stand(m, foe, -30, 0);
      run(m, 0.5, { fire: sniping }, () => (me.throwCd = 5));
      me.throwCd = 0.05;
      me.cpu = cpu;
      if (shot) m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: me.x - 2, y: me.y + 0.8, z: me.z, vx: 60, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, confetti: true, damage: 1, style: "sniper" });
      const path: { x: number; y: number }[] = [];
      let stun = 0;
      let fired = 0;
      for (let i = 0; i < 40; i++) {
        step(m, { ...NO_INPUT, fire: sniping });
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
    expect(loose.up).toBeGreaterThan(0.2);
    expect(steady.up).toBeLessThan(0.05);
    expect(steady.side).toBeLessThan(loose.side * 0.4);
    // The gun loses the time the stun would have cost it.
    expect(steady.late).toBeGreaterThan(0.2);
    expect(steady.late).toBeLessThan(0.5);
    // Only for a person: a CPU's bomber flinches as it always has.
    expect(fly(true, true, true).stun).toBeGreaterThan(0.2);
  });

  it("starts the count over once FIRE has been let go a while", () => {
    const { m, me } = battle();
    me.gunMode = 1;
    run(m, 0.9, { fire: true });
    expect(me.snipeN).toBeGreaterThan(0);
    run(m, tune.snipeKeep + 0.2);
    expect(me.snipeN).toBe(0);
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
