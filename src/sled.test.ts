import { describe, expect, it } from "vitest";
import { ANIMALS, flies, shunsWater } from "./animals";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { allowedOn } from "./lineup";
import { applyMe, applySnap, encodeMe, encodeSnap } from "./net/snap";
import { type Input, type Match, NO_INPUT, STEP, type SimEvent, createMatch, predict, setAnimal, step as stepAll, tune } from "./sim";
import { SLED, cpuSledRun, hunched } from "./sled";
import { WORLD_IDS } from "./worlds";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

/** You on the snowmobile at home, everyone else parked far off and harmless but for a teammate and a rival. */
function setup(foeAnimal = "wolf", mateAnimal = "lion"): { m: Match; me: P; mate: P; foe: P } {
  const m = createMatch({ seed: 7, humanAnimal: "penguin", perTeam: 4, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  for (const p of m.players) {
    p.cpu = p.id !== 0;
    p.stun = 999;
    p.x = p.team === 0 ? -70 : 70;
    p.z = 0;
  }
  const me = m.players[0];
  const mate = m.players.find((p) => p.team === 0 && p !== me)!;
  const foe = m.players.find((p) => p.team === 1)!;
  setAnimal(foe, foeAnimal);
  setAnimal(mate, mateAnimal);
  for (const p of [me, mate, foe]) {
    p.cpu = false;
    p.stun = 0;
  }
  return { m, me, mate, foe };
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
const FIRE = hold({ fire: true });
const BALL = hold({ special: true });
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
/** A patch of `team`'s ice under (x, z), or a snowflake there. */
const lay = (m: Match, owner: P, x: number, z: number) => m.ices.push({ id: m.nextSnowId++, owner: owner.id, team: owner.team, x, y: surfaceHeight(x, z), z, until: m.time + SLED.iceLife });
const drop = (m: Match, owner: P, x: number, z: number) => m.flakes.push({ id: m.nextSnowId++, owner: owner.id, team: owner.team, x, y: surfaceHeight(x, z), z, until: m.time + SLED.flakeLife - 1 });
/** How far one of them gets north in `seconds` from a standing start on a clear stretch, with `before` done to them first. */
function dash(who: "me" | "mate" | "foe", seconds: number, before: (s: ReturnType<typeof setup>, x: number, z: number) => void): number {
  const s = setup();
  const [x, z] = runway(38, false, 0, 2.5);
  const p = s[who];
  put(p, x, z);
  before(s, x, z);
  run(s.m, who === "me" ? GO : NO_INPUT, seconds, (o) => (o === p ? GO : NO_INPUT));
  return p.z - z;
}

describe("the Sled Penguin", () => {
  it("is a support on a snowmobile, with guns and a snowball, that plays every map", () => {
    const def = ANIMALS.penguin;
    expect([def.name, def.style, def.weapon, def.ability, def.skims]).toEqual(["Sled Penguin", "support", "sledguns", "snowball", true]);
    expect(shunsWater(def)).toBe(false);
    for (const world of WORLD_IDS) expect(allowedOn("penguin", world), world).toBe(true);
  });

  it("rides out over water without sinking or slowing to a crawl", () => {
    const { m, me } = setup();
    const [x, z] = runway(24, true);
    put(me, x, z);
    run(m, GO, 1.5);
    expect(me.medium).toBe("water");
    expect(me.y).toBeGreaterThan(surfaceHeight(me.x, me.z) - 0.4);
    expect(me.speed).toBeGreaterThan(ANIMALS.lion.waterSpeed * 1.8);
  });

  it("keeps driving, the computer at the bars, when a rival is on exactly its own spot", () => {
    const { m, me, foe } = setup();
    [foe.x, foe.y, foe.z] = [me.x, me.y, me.z];
    const { dx, dz } = cpuSledRun(me, foe, m.tierSkills[me.team][me.mind.tier]);
    expect(Math.hypot(dx, dz)).toBeCloseTo(1);
  });

  describe("its guns", () => {
    it("pop out when it starts to shoot, fire two at a time, and go back in after a couple of seconds", () => {
      const { m, me } = setup();
      const [x, z] = runway(20);
      put(me, x, z);
      const es = run(m, FIRE, 1);
      expect(kinds(es, "sledOut").length).toBe(1);
      expect(kinds(es, "sledGun").length).toBeGreaterThanOrEqual(3);
      expect(me.gunsT).toBe(SLED.gunStay);
      run(m, NO_INPUT, SLED.gunStay - 0.2);
      expect(me.gunsT).toBeGreaterThan(0);
      run(m, NO_INPUT, 0.3);
      expect(me.gunsT).toBe(0);
      // And out again the next time.
      expect(kinds(run(m, FIRE, 0.4), "sledOut").length).toBe(1);
    });

    it("fire from both sides of the hood, one round each", () => {
      const { m, me } = setup();
      const [x, z] = runway(20);
      put(me, x, z);
      let sides: number[] = [];
      run(m, FIRE, 0.3, undefined, () => {
        if (m.fires.length === 2 && !sides.length) sides = m.fires.map((f) => Math.sign(f.x - me.x));
      });
      expect(sides.sort()).toEqual([-1, 1]);
    });

    it("a quick tap still gets a pair off, and holding on too long overheats them", () => {
      const { m, me } = setup();
      const [x, z] = runway(20);
      put(me, x, z);
      expect(kinds([...run(m, FIRE, STEP), ...run(m, NO_INPUT, 0.4)], "sledGun").length).toBe(1);
      const es = run(m, FIRE, SLED.gunHeat + 0.5);
      expect(kinds(es, "overheat").length).toBe(1);
      expect(me.overheat).toBeGreaterThan(0);
    });

    it("hurt a rival ahead", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      put(foe, x, z + 9);
      foe.hp = foe.maxHp;
      run(m, FIRE, 1.6);
      expect(foe.hp).toBeLessThan(foe.maxHp);
    });
  });

  describe("hunching down", () => {
    it("comes after five seconds without a fight, and makes it faster", () => {
      const { m, me } = setup();
      const [x, z] = runway(20);
      put(me, x, z);
      run(m, FIRE, 0.1);
      const es = run(m, NO_INPUT, 4.9);
      expect(hunched(me)).toBe(false);
      expect(kinds(es, "sledTuck").length).toBe(0);
      expect(kinds(run(m, NO_INPUT, 0.2), "sledTuck").length).toBe(1);
      expect(hunched(me)).toBe(true);
      const calm = dash("me", 2, (s) => (s.me.quietT = SLED.calm));
      const busy = dash("me", 2, (s) => (s.me.quietT = 0));
      expect(calm).toBeGreaterThan(busy * 1.05);
    });

    it("ends when it shoots or gets hit", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      me.quietT = SLED.calm;
      run(m, FIRE, 0.1);
      expect(hunched(me)).toBe(false);
      me.quietT = SLED.calm;
      put(foe, x, z + 8, Math.PI);
      me.hp = me.maxHp;
      for (let i = 0; i < 200 && me.hp >= me.maxHp; i++) stepAll(m, NO_INPUT, (p) => (p === foe ? hold({ fire: true, throwPressed: true }) : NO_INPUT));
      expect(me.hp).toBeLessThan(me.maxHp);
      expect(hunched(me)).toBe(false);
    });
  });

  describe("snowflakes", () => {
    it("come out behind it now and then as it rides, more of them tucked down, and never a heap", () => {
      const shed = (calm: boolean) => {
        const { m, me } = setup();
        let ids = new Set<number>();
        for (let i = 0; i < 40 / STEP; i++) {
          me.quietT = calm ? SLED.calm : 0;
          stepAll(m, hold({ dirX: Math.sin(i / 90), dirZ: Math.cos(i / 90) }), () => NO_INPUT);
          ids = new Set([...ids, ...m.flakes.map((f) => f.id)]);
          expect(m.flakes.length).toBeLessThanOrEqual(SLED.flakeMost);
        }
        return ids.size;
      };
      const [calm, busy] = [shed(true), shed(false)];
      expect(calm).toBeGreaterThanOrEqual(6);
      expect(calm).toBeLessThanOrEqual(14);
      expect(busy).toBeLessThan(calm);
      expect(busy).toBeGreaterThan(1);
    });

    it("one teammate gets half a heart from it, and it's gone", () => {
      const { m, me, mate } = setup();
      const [x, z] = runway(16);
      put(me, x, z + 14);
      put(mate, x, z);
      const other = m.players.find((p) => p.team === 0 && p !== me && p !== mate)!;
      other.stun = 0;
      other.cpu = false;
      put(other, x + 1, z);
      for (const p of [mate, other]) p.hp = 1;
      drop(m, me, x, z);
      const es = kinds(run(m, NO_INPUT, STEP * 2), "flake");
      expect(es).toMatchObject([{ by: me.id, heals: true }]);
      expect(m.flakes.length).toBe(0);
      expect([mate.hp, other.hp].sort()).toEqual([1, 1.5]);
    });

    it("isn't for the penguin itself, or wasted on somebody who's well", () => {
      const { m, me, mate } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      put(mate, x + 1, z);
      me.hp = 1;
      mate.hp = mate.maxHp;
      drop(m, me, x, z);
      run(m, NO_INPUT, 0.2);
      expect(m.flakes.length).toBe(1);
      expect(me.hp).toBe(1);
    });

    it("a rival who takes one is a tenth slower for two seconds", () => {
      const { m, me, foe } = setup();
      const [x, z] = runway(16);
      put(me, x, z + 14);
      put(foe, x, z);
      const hp = foe.hp;
      drop(m, me, x, z);
      expect(kinds(run(m, NO_INPUT, STEP * 2), "flake")).toMatchObject([{ player: foe.id, heals: false }]);
      expect(foe.hp).toBe(hp);
      expect(foe.chillT).toBeGreaterThan(1.9);
      run(m, NO_INPUT, 1.8);
      expect(foe.chillT).toBeGreaterThan(0);
      run(m, NO_INPUT, 0.2);
      expect(foe.chillT).toBe(0);
      const free = dash("foe", 1.9, () => {});
      const cold = dash("foe", 1.9, (s) => (s.foe.chillT = SLED.chillTime));
      expect(cold / free).toBeGreaterThan(0.86);
      expect(cold / free).toBeLessThan(0.94);
    });
  });

  describe("the snowball", () => {
    it("lands ahead and makes a patch of ice, and takes fifteen seconds to come back", () => {
      const { m, me } = setup();
      const [x, z] = runway(24);
      put(me, x, z);
      const es = run(m, BALL, STEP);
      expect(kinds(es, "snowball").length).toBe(1);
      expect(me.specialCd).toBeCloseTo(15, 1);
      expect(m.ices.length).toBe(0);
      expect(kinds(run(m, NO_INPUT, 1), "ice").length).toBe(1);
      expect(m.ices.length).toBe(1);
      expect(m.ices[0].z).toBeGreaterThan(z + 4);
      expect(kinds(run(m, BALL, 13.5), "snowball").length).toBe(0);
      expect(m.ices.length).toBe(0);
      expect(kinds(run(m, BALL, 0.6), "snowball").length).toBe(1);
    });

    it("makes the snowmobile a quarter faster for seven seconds", () => {
      const { m, me } = setup();
      const [x, z] = runway(16);
      put(me, x, z);
      lay(m, me, x, z);
      run(m, NO_INPUT, STEP * 2);
      expect(me.rushT).toBeCloseTo(7, 1);
      m.ices.length = 0;
      run(m, NO_INPUT, 6.8);
      expect(me.rushT).toBeGreaterThan(0);
      run(m, NO_INPUT, 0.3);
      expect(me.rushT).toBe(0);
      // Top speed: long enough at it to tell.
      const top = (rush: boolean) => {
        const s = setup();
        const [x, z] = runway(38, false, 0, 2.5);
        put(s.me, x, z);
        s.me.rushT = rush ? 7 : 0;
        run(s.m, GO, 1.8, undefined, () => (s.me.quietT = 0));
        return s.me.speed;
      };
      expect(top(true) / top(false)).toBeCloseTo(1.25, 1);
    });

    it("makes teammates a quarter faster too, and nobody on the other team", () => {
      const ride = (who: "mate" | "foe") => dash(who, 1.8, (s, x, z) => { lay(s.m, s.me, x, z); });
      const plain = (who: "mate" | "foe") => dash(who, 1.8, () => {});
      expect(ride("mate") / plain("mate")).toBeGreaterThan(1.15);
      expect(ride("foe")).toBeLessThanOrEqual(plain("foe") * 1.02);
    });

    it("throws a rival off a bit without them losing control", () => {
      const line = (ice: boolean) => {
        const { m, me, foe } = setup();
        const [x, z] = runway(24, false, 4, 2.5);
        put(foe, x, z);
        foe.speed = 12;
        if (ice) lay(m, me, x, z + 7);
        const es = run(m, NO_INPUT, 1.6, (p) => (p === foe ? GO : NO_INPUT));
        return { off: Math.abs(foe.x - x), gone: foe.z - z, slips: kinds(es, "iceSlip").length, foe, m };
      };
      const [dry, icy] = [line(false), line(true)];
      expect(icy.slips).toBe(1);
      expect(dry.slips).toBe(0);
      expect(icy.off).toBeGreaterThan(dry.off + 0.4);
      expect(icy.off).toBeLessThan(4);
      // Still on their way, and still steering.
      expect(icy.foe.stun).toBe(0);
      expect(icy.gone).toBeGreaterThan(dry.gone * 0.85);
      const h = icy.foe.heading;
      run(icy.m, NO_INPUT, 0.5, (p) => (p === icy.foe ? hold({ dirX: 1 }) : NO_INPUT));
      expect(Math.abs(icy.foe.heading - h)).toBeGreaterThan(0.6);
    });

    it("lies on water too, but melts in lava", () => {
      const { m, me } = setup();
      const [x, z] = runway(24, true);
      put(me, x, z);
      run(m, BALL, STEP);
      run(m, NO_INPUT, 1);
      expect(m.ices.length).toBe(1);
      const lava = createMatch({ seed: 7, humanAnimal: "penguin", perTeam: 1, duration: 300, flagsPerTeam: 1, mode: "deathmatch", world: "lava" });
      const p = lava.players[0];
      const spot: Array<[number, number]> = [];
      for (let a = -40; a <= 40 && !spot.length; a += 2) for (let b = -40; b <= 40 && !spot.length; b += 2) if (lava.field.isWater(a, b) && lava.field.isWater(a + 2, b) && lava.field.isWater(a - 2, b)) spot.push([a, b]);
      lava.fires.push({ id: lava.nextFireId++, owner: p.id, team: p.team, x: spot[0][0], y: lava.field.surfaceAt(...spot[0]) + 1, z: spot[0][1], vx: 0, vy: 0, vz: 0, skidding: false, life: 4, bomb: true, style: "snowball" });
      const es = run(lava, NO_INPUT, 1);
      expect(kinds(es, "iceMelt").length).toBe(1);
      expect(lava.ices.length).toBe(0);
    });
  });

  it("goes over the wire whole: its guns, how calm it is, the ice and the snowflakes", () => {
    const { m, me, mate } = setup();
    const [x, z] = runway(24);
    put(me, x, z);
    put(mate, x + 2, z);
    me.quietT = 3;
    me.gunsT = 1.5;
    me.rushT = 4;
    me.chillT = 1;
    lay(m, me, x, z + 6);
    drop(m, me, x + 3, z + 3);
    const snap = { ...encodeSnap(m), me: encodeMe(me) };
    const wire = decodeBinarySnap(encodeBinarySnap(m, me, new PeerDeltaState(), 1, true), null)!;
    for (const s of [snap, wire]) {
      const { m: guest } = setup();
      applySnap(guest, s, s, 1);
      applyMe(guest, s.me!);
      const mine = guest.players[0];
      expect(mine.quietT).toBeCloseTo(3, 1);
      expect(mine.gunsT).toBeCloseTo(1.5, 1);
      expect(mine.rushT).toBeCloseTo(4, 1);
      expect(mine.chillT).toBeCloseTo(1, 1);
      expect(guest.ices).toMatchObject([{ owner: me.id, team: 0 }]);
      expect(guest.ices[0].x).toBeCloseTo(x, 1);
      expect(guest.ices[0].y).toBeCloseTo(m.ices[0].y, 1);
      expect(guest.flakes).toMatchObject([{ owner: me.id, team: 0 }]);
      expect(guest.flakes[0].z).toBeCloseTo(z + 3, 1);
    }
  });

  it("another phone feels the ice at once: its own rider speeds up on it before the host says so", () => {
    const { m, me } = setup();
    const [x, z] = runway(38, false, 0, 2.5);
    put(me, x, z);
    lay(m, me, x, z + 3);
    for (let i = 0; i < 90; i++) predict(m, me, GO);
    expect(me.rushT).toBeGreaterThan(5);
    expect(me.speed).toBeGreaterThan(ANIMALS.penguin.landSpeed * 1.15);
  });

  it("CPUs ride it for their team: they shoot, lay ice, and their snowflakes heal", () => {
    const seen = { sledGun: 0, snowball: 0, iceRush: 0, heals: 0, tuck: 0 };
    for (const seed of [2, 5, 9]) {
      const m = createMatch({ seed, humanAnimal: "penguin", perTeam: 5, duration: 100, flagsPerTeam: 3, mode: "capture", world: "home" });
      m.players[0].cpu = true;
      const sleds = new Set(m.players.filter((p) => p.def.id === "penguin").map((p) => p.id));
      for (let i = 0; i < 90 / STEP && !m.over; i++) {
        stepAll(m, NO_INPUT);
        for (const e of m.events) {
          if (e.kind === "sledGun") seen.sledGun++;
          else if (e.kind === "snowball") seen.snowball++;
          else if (e.kind === "sledTuck") seen.tuck++;
          else if (e.kind === "iceRush" && !sleds.has(e.player)) seen.iceRush++;
          else if (e.kind === "flake" && e.heals) seen.heals++;
        }
      }
    }
    expect(seen.sledGun).toBeGreaterThan(60);
    expect(seen.snowball).toBeGreaterThan(8);
    expect(seen.iceRush).toBeGreaterThan(3);
    expect(seen.heals).toBeGreaterThan(3);
    expect(seen.tuck).toBeGreaterThan(5);
  }, 60_000);
});
