import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { CLUSTER_REACH, RIG } from "./bigrig";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { InputQueue, InputSender } from "./net/inputs";
import { type Match, NO_INPUT, type Player, STEP, type SimEvent, createMatch, setAnimal, step, tune } from "./sim";

type Pad = Partial<typeof NO_INPUT>;

/** A level, dry spot with room all round it. */
function levelSpot(m: Match, room = 13): [number, number] {
  let best: [number, number] = [0, 0];
  let least = Infinity;
  for (let x = -60; x <= 60; x += 4)
    for (let z = -80; z <= 80; z += 4) {
      const y = m.field.heightAt(x, z);
      if (y < 0.4) continue;
      let worst = 0;
      for (let r = 3; r <= room; r += 2) for (let k = 0; k < 12; k++) worst = Math.max(worst, Math.abs(m.field.heightAt(x + Math.sin((k / 12) * 6.283) * r, z + Math.cos((k / 12) * 6.283) * r) - y));
      if (worst < least) [best, least] = [[x, z], worst];
    }
  expect(least).toBeLessThan(1.6);
  return best;
}

/** Stands someone still at (x, z), alive, whole and unshielded. */
function stand(m: Match, p: Player, x: number, z: number, heading = 0): void {
  p.out = 0;
  p.x = x;
  p.z = z;
  p.y = m.field.surfaceAt(x, z);
  p.sx = p.sz = p.kx = p.kz = p.vy = p.speed = 0;
  p.heading = heading;
  p.onSurface = true;
  p.shieldT = p.starT = p.stun = p.tipT = 0;
  p.hp = p.maxHp;
  p.carrying = -1;
}

/** The truck on level ground facing +z, and everyone else parked off the field with nobody at the controls. */
function yard(seed = 5, perTeam = 3, mode: "capture" | "deathmatch" = "capture") {
  const m = createMatch({ seed, humanAnimal: "bird", perTeam, duration: 600, flagsPerTeam: 2, mode });
  const me = m.players[0];
  const [x, z] = levelSpot(m);
  for (const p of m.players) {
    if (p === me) continue;
    setAnimal(p, "wolf");
    p.cpu = false;
    p.out = 9999;
  }
  stand(m, me, x, z);
  const foes = m.players.filter((p) => p.team !== me.team);
  const pals = m.players.filter((p) => p.team === me.team && p !== me);
  return { m, me, x, z, foes, pals };
}

/** Runs `s` seconds of `input` and gathers the events. */
function run(m: Match, s: number, input: Pad = {}, each?: (t: number) => void): SimEvent[] {
  const seen: SimEvent[] = [];
  const n = Math.max(1, Math.round(s / STEP));
  for (let i = 0; i < n; i++) {
    step(m, { ...NO_INPUT, ...input });
    seen.push(...m.events);
    each?.((i + 1) * STEP);
  }
  return seen;
}

const kinds = <K extends SimEvent["kind"]>(seen: SimEvent[], kind: K) => seen.filter((e): e is Extract<SimEvent, { kind: K }> => e.kind === kind);

describe("Big Rig Duck", () => {
  it("is the duck, a land rider with a heart more than most, slower to turn and harder to push about", () => {
    const def = ANIMALS.bird;
    expect(def.name).toBe("Big Rig Duck");
    expect(def.cls).toBe("land");
    const { me, foes } = yard();
    expect(me.maxHp).toBe(foes[0].maxHp + 1);
    expect(def.turnRate).toBeLessThan(ANIMALS.wolf.turnRate);
    expect(def.toughness).toBeLessThan(0.6);
  });

  describe("the two machine guns", () => {
    it("fire side by side while FIRE is held, and five stings make a heart", () => {
      const { m, me, x, z, foes } = yard();
      stand(m, foes[0], x, z + 11);
      const seen = run(m, STEP, { fire: true });
      expect(kinds(seen, "rigGun")).toHaveLength(1);
      const shots = m.fires.filter((f) => f.owner === me.id);
      expect(shots).toHaveLength(2);
      // One from each side of the bumper, out in front of the truck.
      const sides = shots.map((f) => Math.sign(f.x - me.x)).sort();
      expect(sides).toEqual([-1, 1]);
      for (const f of shots) expect(f.z - me.z).toBeGreaterThan(1.5);
      const more = run(m, 1.2, { fire: true });
      expect(kinds(more, "sting").length).toBeGreaterThanOrEqual(tune.confettiStings);
      expect(foes[0].hp).toBeLessThan(foes[0].maxHp);
      expect(kinds(run(m, 0.6), "rigGun")).toHaveLength(0);
    });

    it("overheat when they're held too long, then come back", () => {
      const { m, me } = yard();
      const seen = run(m, RIG.gunHeat + 0.2, { fire: true });
      expect(kinds(seen, "overheat")).toHaveLength(1);
      expect(me.overheat).toBeGreaterThan(0);
      run(m, RIG.gunCool);
      expect(kinds(run(m, 0.3, { fire: true }), "rigGun").length).toBeGreaterThan(0);
    });
  });

  describe("the bash grill", () => {
    it("stuns for two seconds, knocks them over and sends them on ahead of the truck", () => {
      for (const heading of [0, 1.9, -2.6]) {
        const { m, me, x, z, foes } = yard();
        me.heading = heading;
        const [fx, fz] = [Math.sin(heading), Math.cos(heading)];
        // Off to one side a little: they still go the way the truck was going, not off to that side.
        stand(m, foes[0], x + fx * 4 + fz * 0.8, z + fz * 4 - fx * 0.8, heading + 2);
        const from = { x: foes[0].x, z: foes[0].z };
        let hitAt = -1;
        let upAt = -1;
        const seen = run(m, 3.2, {}, (t) => {
          if (hitAt < 0 && foes[0].tipT > 0) hitAt = t;
          if (hitAt >= 0 && upAt < 0 && foes[0].stun <= 0) upAt = t;
        });
        expect(hitAt).toBe(-1);
        expect(seen.some((e) => e.kind === "ram")).toBe(false);
        const bash = run(m, STEP, { special: true });
        bash.push(
          ...run(m, 3.2, {}, (t) => {
            if (hitAt < 0 && foes[0].tipT > 0) hitAt = t;
            if (hitAt >= 0 && upAt < 0 && foes[0].stun <= 0) upAt = t;
          }),
        );
        expect(kinds(bash, "ram")).toHaveLength(1);
        expect(kinds(bash, "tip").map((e) => e.player)).toEqual([foes[0].id]);
        expect(foes[0].hp).toBe(foes[0].maxHp - RIG.bashDamage);
        expect(upAt - hitAt).toBeGreaterThan(RIG.bashStun - 0.06);
        expect(upAt - hitAt).toBeLessThan(RIG.bashStun + 0.06);
        const [gx, gz] = [foes[0].x - from.x, foes[0].z - from.z];
        const ahead = gx * fx + gz * fz;
        expect(ahead).toBeGreaterThan(4);
        expect(Math.abs(gx * fz - gz * fx)).toBeLessThan(0.5);
        // It doesn't drive through them.
        expect(me.x * fx + me.z * fz).toBeLessThan(foes[0].x * fx + foes[0].z * fz - 2);
      }
    });

    it("moves a light rider farther than a heavy one, and misses whoever is behind it", () => {
      const gone = (id: string, dz: number) => {
        const { m, x, z, foes } = yard();
        setAnimal(foes[0], id);
        stand(m, foes[0], x, z + dz);
        run(m, STEP, { special: true });
        run(m, 1.5);
        return foes[0].z - (z + dz);
      };
      expect(gone("wolf", 3.5)).toBeGreaterThan(gone("mammoth", 3.5) + 0.8);
      expect(gone("mammoth", 3.5)).toBeGreaterThan(2);
      expect(gone("wolf", -3.5)).toBe(0);
    });

    it("waits its cooldown, and can't keep somebody down by hitting them again", () => {
      const { m, me, x, z, foes } = yard();
      stand(m, foes[0], x, z + 3.4);
      run(m, STEP, { special: true });
      expect(me.specialCd).toBeCloseTo(RIG.bashCooldown, 1);
      expect(kinds(run(m, 1, { special: true }), "ram")).toHaveLength(0);
      // A second truck catches them while they're down.
      const left = foes[0].stun;
      expect(left).toBeGreaterThan(0.5);
      stand(m, me, foes[0].x, foes[0].z - 3.4);
      me.specialCd = 0;
      foes[0].hp = foes[0].maxHp;
      const seen = run(m, 0.3, { special: true });
      expect(kinds(seen, "hit").length).toBe(1);
      expect(foes[0].stun).toBeLessThanOrEqual(left);
      expect(foes[0].stun).toBeGreaterThan(0);
    });

    it("is stopped by a shield", () => {
      const { m, x, z, foes } = yard();
      stand(m, foes[0], x, z + 3.4);
      foes[0].shieldT = 5;
      const seen = [...run(m, STEP, { special: true }), ...run(m, 0.8)];
      expect(kinds(seen, "block").length).toBeGreaterThan(0);
      expect(kinds(seen, "tip")).toHaveLength(0);
      expect(foes[0].stun).toBe(0);
      expect(foes[0].z).toBeCloseTo(z + 3.4, 2);
    });
  });

  describe("the rocket", () => {
    it("goes straight up past the highest anyone can fly and comes down where it was fired, as a cluster", () => {
      const { m, me } = yard();
      const ground = m.field.surfaceAt(me.x, me.z);
      const seen = run(m, STEP, { bomb: true });
      expect(kinds(seen, "rigRocket")).toHaveLength(1);
      const at = kinds(seen, "rigRocket")[0];
      let top = 0;
      let drift = 0;
      // The truck drives off meanwhile.
      const rest = run(m, 4, { dirX: 1, dirZ: 0 }, () => {
        for (const f of m.fires) {
          if (f.style !== "rigrocket") continue;
          top = Math.max(top, f.y - ground);
          drift = Math.max(drift, Math.hypot(f.x - at.x, f.z - at.z));
        }
      });
      const highest = Math.max(tune.flyCeiling, ...Object.values(ANIMALS).map((a) => a.highFlyer?.ceiling ?? 0));
      expect(top).toBeGreaterThan(highest + 1.5);
      expect(top).toBeLessThan(highest + 6);
      expect(drift).toBe(0);
      const split = kinds(rest, "cluster");
      expect(split).toHaveLength(1);
      expect(Math.hypot(split[0].x - at.x, split[0].z - at.z)).toBeLessThan(0.01);
      const down = kinds(rest, "bomblet");
      expect(down).toHaveLength(RIG.ring + 1);
      const far = down.map((e) => Math.hypot(e.x - at.x, e.z - at.z)).sort((a, b) => a - b);
      expect(far[0]).toBeLessThan(0.3);
      for (const d of far.slice(1)) expect(Math.abs(d - RIG.ringOut)).toBeLessThan(0.6);
      expect(m.fires).toHaveLength(0);
    });

    it("hits rivals round where it lands once each, hardest in the middle, and never the truck's own team", () => {
      const { m, me, x, z, foes, pals } = yard();
      stand(m, foes[0], x, z - 0.8);
      stand(m, foes[1], x + 5.4, z);
      stand(m, foes[2], x - CLUSTER_REACH - 2, z);
      stand(m, pals[0], x - 3, z + 1);
      const seen = [...run(m, STEP, { bomb: true }), ...run(m, 4)];
      const hits = kinds(seen, "hit");
      expect(hits.filter((e) => e.player === foes[0].id).map((e) => e.dmg)).toEqual([RIG.coreDamage]);
      expect(hits.filter((e) => e.player === foes[1].id).map((e) => e.dmg)).toEqual([RIG.bombletDamage]);
      expect(foes[2].hp).toBe(foes[2].maxHp);
      expect(pals[0].hp).toBe(pals[0].maxHp);
      expect(me.hp).toBe(me.maxHp);
    });

    it("takes thirty seconds to load again, and says when it has", () => {
      const { m, me } = yard();
      run(m, STEP, { bomb: true });
      expect(me.bombCd).toBeCloseTo(30, 1);
      const seen = run(m, 29.9, { bomb: true });
      expect(kinds(seen, "rigRocket")).toHaveLength(0);
      expect(kinds(seen, "bombReady")).toHaveLength(0);
      const then = run(m, 0.3, { bomb: true });
      expect(kinds(then, "bombReady")).toHaveLength(1);
      expect(kinds(then, "rigRocket")).toHaveLength(1);
    });

    it("hits a flyer right over the truck on its way up, and carries on", () => {
      const { m, me, x, z, foes } = yard();
      setAnimal(foes[0], "eagle");
      stand(m, foes[0], x, z - RIG.rocketBack);
      run(m, 2 * STEP);
      const seen = run(m, STEP, { bomb: true });
      const hold = () => {
        [foes[0].x, foes[0].z, foes[0].speed] = [x, z - RIG.rocketBack, 0];
        foes[0].y = me.y + 9;
        foes[0].alt = 9;
        foes[0].onSurface = false;
      };
      hold();
      seen.push(...run(m, 3.5, {}, hold));
      expect(kinds(seen, "hit").filter((e) => e.player === foes[0].id).map((e) => e.dmg)).toEqual([RIG.rocketHit]);
      expect(kinds(seen, "cluster")).toHaveLength(1);
    });
  });

  describe("the horn", () => {
    it("lifts the truck and teammates close by for five seconds: not one farther off, nor any rival", () => {
      const { m, me, x, z, foes, pals } = yard();
      stand(m, pals[0], x + 4.5, z);
      stand(m, pals[1], x, z + 5.6);
      stand(m, foes[0], x - 2, z);
      const seen = run(m, STEP, { loop: true });
      expect(kinds(seen, "rigHorn").map((e) => e.n)).toEqual([2]);
      expect(me.buffT).toBeCloseTo(5, 1);
      expect(pals[0].buffT).toBeCloseTo(5, 1);
      expect(pals[1].buffT).toBe(0);
      expect(foes[0].buffT).toBe(0);
      run(m, 4.9);
      expect(me.buffT).toBeGreaterThan(0);
      run(m, 0.2);
      expect(me.buffT).toBe(0);
    });

    it("makes a bash hit half as hard again, and takes fifteen seconds to come back", () => {
      const { m, me, x, z, foes } = yard();
      stand(m, foes[0], x, z + 3.4);
      run(m, STEP, { loop: true });
      expect(me.hornCd).toBeCloseTo(15, 1);
      const seen = [...run(m, STEP, { special: true }), ...run(m, 0.5)];
      expect(kinds(seen, "hit")[0].dmg).toBe(Math.round(RIG.bashDamage * tune.roarBuffMult * 2) / 2);
      expect(kinds(run(m, 14.2, { loop: true }), "rigHorn")).toHaveLength(0);
      expect(kinds(run(m, 0.6, { loop: true }), "rigHorn")).toHaveLength(1);
    });
  });

  it("does nothing of the sort while it's stunned", () => {
    const { m, me } = yard();
    me.stun = 1;
    const seen = run(m, 0.5, { fire: true, special: true, bomb: true, loop: true });
    for (const kind of ["rigGun", "ram", "rigRocket", "rigHorn"] as const) expect(kinds(seen, kind)).toHaveLength(0);
  });

  it("leaves every other rider's buttons as they were", () => {
    for (const id of ["lion", "wolf", "panther", "mammoth"]) {
      const { m, me } = yard();
      setAnimal(me, id);
      const seen = run(m, 1, { bomb: true, loop: true });
      for (const kind of ["rigRocket", "rigHorn"] as const) expect(kinds(seen, kind), id).toHaveLength(0);
    }
  });

  describe("online", () => {
    it("the rocket, its bomblets and a rider on their side come through whole, and so do the truck's own clocks", () => {
      const { m, me, x, z, foes } = yard();
      stand(m, foes[0], x, z + 3.4);
      run(m, STEP, { special: true, bomb: true, loop: true });
      run(m, 0.25);
      expect(foes[0].tipT).toBeGreaterThan(0);
      const show = () => {
        const guest = createMatch({ seed: 5, humanAnimal: "wolf", perTeam: 3, duration: 600, flagsPerTeam: 2 });
        const snap = encodeSnap(m);
        applySnap(guest, snap, snap, 1);
        const wire = decodeBinarySnap(encodeBinarySnap(m, foes[1], new PeerDeltaState(), 0, true), null)!;
        const far = createMatch({ seed: 5, humanAnimal: "wolf", perTeam: 3, duration: 600, flagsPerTeam: 2 });
        applySnap(far, wire, wire, 1);
        return [guest, far];
      };
      for (const g of show()) {
        expect(g.players[foes[0].id].tipT).toBeGreaterThan(1);
        expect(g.players[me.id].tipT).toBe(0);
        expect(g.fires.map((f) => f.style)).toEqual(["rigrocket"]);
        expect(g.fires[0].bomb).toBe(true);
      }
      while (!m.fires.some((f) => f.style === "bomblet")) run(m, STEP);
      for (const g of show()) expect(g.fires.map((f) => f.style)).toEqual(new Array(RIG.ring + 1).fill("bomblet"));
      const own = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 0, true), null)!;
      const mine = createMatch({ seed: 5, humanAnimal: "bird", perTeam: 3, duration: 600, flagsPerTeam: 2 });
      applyMe(mine, own.me!);
      expect(mine.players[0].hornCd).toBeCloseTo(me.hornCd, 1);
      expect(mine.players[0].bombCd).toBeCloseTo(me.bombCd, 1);
      expect(encodeMe(me).hornCd).toBe(me.hornCd);
    });

    it("a friend's phone can press every one of its buttons", () => {
      const sender = new InputSender();
      const queue = new InputQueue();
      sender.add({ ...NO_INPUT });
      sender.add({ ...NO_INPUT, fire: true, special: true, bomb: true, loop: true });
      queue.push(sender.frames());
      queue.next();
      const got = queue.next();
      expect([got.fire, got.special, got.bomb, got.loop].map(Boolean)).toEqual([true, true, true, true]);
    });
  });

  it("CPUs drive it: over a few matches they use both guns, bash people over, sound the horn and fire the rocket", () => {
    const n = { rigGun: 0, tip: 0, rigHorn: 0, rigRocket: 0, ram: 0 };
    let lifted = 0;
    for (const seed of [2, 9]) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 6, duration: 600, flagsPerTeam: 2, mode: "deathmatch" });
      for (const p of m.players) {
        p.cpu = true;
        if (p.id % 3 === 0) setAnimal(p, "bird");
      }
      for (let i = 0; i < 100 / STEP; i++) {
        step(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind in n) n[e.kind as keyof typeof n]++;
          if (e.kind === "rigHorn") lifted += e.n;
        }
      }
    }
    expect(n.rigGun).toBeGreaterThan(150);
    expect(n.ram).toBeGreaterThan(6);
    expect(n.tip).toBeGreaterThan(3);
    expect(n.rigHorn).toBeGreaterThan(4);
    expect(lifted).toBeGreaterThan(n.rigHorn);
    expect(n.rigRocket).toBeGreaterThan(2);
  });
});
