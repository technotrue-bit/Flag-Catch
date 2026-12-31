import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { christmasProfileFor, detectHoliday } from "./holiday";
import { mulberry32 } from "./rng";
import {
  CONQUEST_TARGET,
  type Input,
  NO_INPUT,
  STEP,
  createMatch,
  setAnimal,
  setSpawnTarget,
  step,
  tune,
} from "./sim";
import { CONQUEST_CAP_RADIUS, currentMap, isWater, surfaceHeight } from "./terrain";
import { RAIN_CHANCE, getWeatherForMatch, setWeatherProvider } from "./weather";
import { costOf } from "./progress";
import { WORLDS, worldById, worldsForMode } from "./worlds";

const BASE_OPTS = {
  seed: 12,
  humanAnimal: "lion",
  perTeam: 4,
  duration: 180,
  flagsPerTeam: 1,
  world: "home",
  mode: "capture" as const,
};

function placeDry(p: ReturnType<typeof createMatch>["players"][number], x: number, z: number) {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.vy = 0;
  p.speed = 0;
  p.sx = 0;
  p.sz = 0;
  p.kx = 0;
  p.kz = 0;
  p.onSurface = true;
  p.shieldT = 0;
  p.stun = 0;
}

/**
 * A spot picked on the v1.0 small map (scale 1.2, wide 1.0), moved to the same place on the current map. The v1.1
 * maps are bigger, so a hard-coded world coordinate near the home base can land in a lagoon; this keeps the
 * test on the same patch of island it was written for.
 */
function onSmallMapLayout(x: number, z: number): [number, number] {
  const def = currentMap();
  return [(x * def.scale * def.wide) / 1.2, (z * def.scale) / 1.2];
}

function freezeAllExcept(m: ReturnType<typeof createMatch>, keepIds: number[]) {
  const keep = new Set(keepIds);
  for (const p of m.players) {
    if (!keep.has(p.id)) {
      p.cpu = false;
      p.stun = 9999;
      p.x = 0;
      p.z = p.team === 0 ? 75 : -75;
      p.y = surfaceHeight(p.x, p.z);
    }
  }
}

describe("Flag Pop v0.5 mechanics", () => {
  it("water animals (including goldfish, but not the Mech Frog, which walks) are at least 2x slower on land and chain 2-stage hop-tap boosts", () => {
    const landMin = Math.min(
      ...Object.values(ANIMALS)
        .filter((a) => a.cls === "land")
        .map((a) => a.landSpeed),
    );
    const landAvg =
      Object.values(ANIMALS)
        .filter((a) => a.cls === "land")
        .reduce((s, a) => s + a.landSpeed, 0) / Object.values(ANIMALS).filter((a) => a.cls === "land").length;
    for (const a of Object.values(ANIMALS).filter((x) => x.cls === "water" && !x.leapForm)) {
      expect(a.landSpeed, a.id).toBeLessThanOrEqual(7.0);
      expect(a.landSpeed * 2, a.id).toBeLessThanOrEqual(landAvg);
    }
    expect(ANIMALS.goldfish.landSpeed).toBeLessThanOrEqual(7.0);
    // Devin asked for the frog's frog form to go about 5% slower than the karts, and the fighter is slower still.
    expect(tune.leapSpeed / 15).toBeCloseTo(0.95, 2);
    expect(ANIMALS.frog.landSpeed).toBeLessThan(landMin);
    // Every land rider keeps a quick pace, but for the Tank Turtle: Devin asked for it to be slower than the rest.
    expect(landMin).toBe(ANIMALS.turtle.landSpeed);
    const quickMin = Math.min(...Object.values(ANIMALS).filter((a) => a.cls === "land" && a.id !== "turtle").map((a) => a.landSpeed));
    expect(quickMin).toBeGreaterThanOrEqual(13.5);
    expect(ANIMALS.turtle.landSpeed).toBeLessThan(quickMin);

    // Timed jump-taps on landing chain a 1st and bigger 2nd hop boost.
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "goldfish", perTeam: 1 });
    freezeAllExcept(m, [0]);
    const p = m.players[0];
    p.cpu = false;
    placeDry(p, ...onSmallMapLayout(-10, 62));
    const drive: Input = { ...NO_INPUT, dirX: 1, dirZ: 0 };
    const jump: Input = { ...drive, jump: true };

    // Jump 1 (normal jump on dry ground)
    step(m, jump);
    expect(p.onSurface).toBe(false);
    while (!p.onSurface) step(m, drive);
    expect(p.hopWindowT).toBeGreaterThan(0);

    // Timed Jump 2 -> 1st boost!
    let chain1Speed = 0;
    let sawBoost1 = false;
    step(m, jump);
    if (m.events.some((e) => e.kind === "hopBoost" && e.chain === 1)) sawBoost1 = true;
    chain1Speed = p.speed;
    expect(sawBoost1).toBe(true);
    expect(p.hopChain).toBe(1);
    expect(chain1Speed).toBeGreaterThan(p.def.landSpeed * 1.3);

    // Wait to land and nail Jump 3 -> bigger 2nd boost!
    while (!p.onSurface) step(m, drive);
    expect(p.hopWindowT).toBeGreaterThan(0);
    let sawBoost2 = false;
    step(m, jump);
    if (m.events.some((e) => e.kind === "hopBoost" && e.chain === 2)) sawBoost2 = true;
    expect(sawBoost2).toBe(true);
    expect(p.hopChain).toBe(2);
    expect(p.speed).toBeGreaterThan(chain1Speed);
  });

  it("full stop brakes crisply on land while preserving ice slide on Frost Floe and flyers' air cruise", () => {
    // 1. Land animal stops crisply on normal land
    const landM = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 1, world: "home" });
    freezeAllExcept(landM, [0]);
    const lion = landM.players[0];
    lion.cpu = false;
    placeDry(lion, ...onSmallMapLayout(-15, 62));
    for (let i = 0; i < 40; i++) step(landM, { ...NO_INPUT, dirX: 1, dirZ: 0 });
    expect(lion.speed).toBeGreaterThan(10);
    // Release stick: full stop within 0.2s (12 frames)
    for (let i = 0; i < 12; i++) step(landM, NO_INPUT);
    expect(lion.speed).toBe(0);

    // 2. Frost Floe preserves ice slide (sx/sz keep gliding even after stick release)
    const iceM = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 1, world: "frost" });
    freezeAllExcept(iceM, [0]);
    const slider = iceM.players[0];
    slider.cpu = false;
    placeDry(slider, ...onSmallMapLayout(0, 58));
    for (let i = 0; i < 50; i++) step(iceM, { ...NO_INPUT, dirZ: -1 });
    for (let i = 0; i < 12; i++) step(iceM, NO_INPUT);
    expect(Math.hypot(slider.sx, slider.sz)).toBeGreaterThan(3);

    // 3. Flyer keeps air cruise speed when stick is released
    const airM = createMatch({ ...BASE_OPTS, humanAnimal: "eagle", perTeam: 1, world: "home" });
    freezeAllExcept(airM, [0]);
    const eagle = airM.players[0];
    eagle.cpu = false;
    for (let i = 0; i < 40; i++) step(airM, { ...NO_INPUT, dirZ: -1 });
    for (let i = 0; i < 30; i++) step(airM, NO_INPUT);
    expect(eagle.speed).toBeGreaterThan(eagle.def.airSpeed * tune.flyMinSpeed * 0.9);
  });

  it("AI bots drop everything to chase enemy flag carriers and defend friendly carriers", () => {
    const m = createMatch({ ...BASE_OPTS, perTeam: 4 });
    const allyCarrier = m.players[0];
    const allyBot = m.players[1];
    const enemyBot = m.players[4];
    freezeAllExcept(m, [0, 1, 4]);
    allyCarrier.cpu = false;
    allyBot.cpu = true;
    enemyBot.cpu = true;

    placeDry(allyCarrier, 0, 5);
    placeDry(allyBot, -6, 12);
    placeDry(enemyBot, 8, -4);

    // Give allyCarrier the enemy flag
    const enemyFlag = m.flags.find((f) => f.team === 1)!;
    enemyFlag.state = "carried";
    enemyFlag.carrier = allyCarrier.id;
    allyCarrier.carrying = enemyFlag.id;

    // Force immediate AI replan & think
    m.planCd = [0, 0];
    allyBot.thinkCd = 0;
    enemyBot.thinkCd = 0;
    for (let i = 0; i < 10; i++) step(m, NO_INPUT);

    expect(["escort", "fight"]).toContain(allyBot.goalTag);
    expect(["chase", "hunt"]).toContain(enemyBot.goalTag);
  });

  it("credits assists, restores 0.5 heart on kill, awards floating crown to kill leader and carries it to next round", () => {
    const m = createMatch({ ...BASE_OPTS, perTeam: 3 });
    const a1 = m.players[0];
    const a2 = m.players[1];
    const victim = m.players[3];
    freezeAllExcept(m, [0, 1, 3]);
    a1.cpu = false;
    a2.cpu = false;
    victim.cpu = false;

    placeDry(a1, 0, 10);
    placeDry(a2, -4, 10);
    placeDry(victim, 0, 15);
    a1.heading = 0; // facing +z toward victim
    a2.heading = Math.atan2(4, 5);
    // Damage a1 so we can verify +0.5 kill heal
    a1.hp = 1.5;
    a1.healCd = 10;
    // Give victim 2 HP (not healing) so a2 chips 1 HP (assist) and a1 finishes with shotgun (1.5 close)
    victim.hp = 2;
    victim.healCd = 10;

    // a2 (any animal) damages victim first
    setAnimal(a2, "lion");
    step(m, NO_INPUT, (p) => (p.id === a2.id ? { ...NO_INPUT, throwPressed: true } : NO_INPUT));
    expect(victim.hp).toBeLessThan(2);

    // a1 finishes victim with close-range shotgun
    step(m, { ...NO_INPUT, throwPressed: true }, () => NO_INPUT);
    expect(victim.out).toBeGreaterThan(0);
    expect(a1.kos).toBe(1);
    expect(a2.assists).toBe(1);
    expect(a1.hp).toBe(2.0); // 1.5 + 0.5 kill heal!
    expect(m.crownHolder).toBe(a1.id);

    // Next round carries the crown holder forward
    const nextRound = createMatch({ ...BASE_OPTS, perTeam: 3, initialCrownHolder: m.crownHolder });
    expect(nextRound.crownHolder).toBe(a1.id);
  });
});

describe("Flag Pop v0.5 character kits", () => {
  it("Mammoth is a full tank with no dynamite: 2-heart Forward Bash on a short recharge and a grenade launcher", () => {
    expect(ANIMALS.mammoth.weapon).toBe("bash");
    expect(ANIMALS.mammoth.ability).toBe("grenade");

    const m = createMatch({ ...BASE_OPTS, humanAnimal: "mammoth", perTeam: 2 });
    const mam = m.players[0];
    const foe = m.players[2];
    freezeAllExcept(m, [0, 2]);
    mam.cpu = false;
    foe.cpu = false;
    placeDry(mam, 0, 10);
    placeDry(foe, 0, 13);
    mam.heading = 0;

    // Primary attack triggers Forward Bash (no dynamite projectile spawned)
    step(m, { ...NO_INPUT, throwPressed: true });
    expect(m.fires.length).toBe(0);
    expect(foe.hp).toBe(foe.maxHp - 2);
    expect(mam.throwCd).toBeCloseTo(tune.bashCooldown, 1);
    expect(m.events.some((e) => e.kind === "bash")).toBe(true);

    // Special lobs a grenade at the rival ahead: it lands on them for a little less than a bomb's direct hit.
    foe.hp = 3;
    foe.stun = 0;
    placeDry(foe, 0, 20);
    step(m, { ...NO_INPUT, special: true });
    expect(m.events.some((e) => e.kind === "grenade")).toBe(true);
    expect(m.fires.filter((f) => f.style === "grenade" && f.owner === mam.id).length).toBe(tune.grenadeVolley);
    expect(mam.specialCd).toBeCloseTo(tune.grenadeCooldown, 1);
    let boomed = false;
    for (let i = 0; i < 120 && !boomed; i++) {
      step(m, NO_INPUT);
      boomed = m.events.some((e) => e.kind === "boom" && e.small);
    }
    expect(boomed).toBe(true);
    expect(foe.hp).toBe(3 - tune.grenadeCoreDamage);
    // A little less splash than a flyer's bomb, both in reach and in punch.
    expect(tune.grenadeRadius).toBeLessThan(tune.bombRadius);
    expect(tune.grenadeCoreDamage).toBeLessThan(2);
    expect(tune.grenadeDamage).toBeLessThanOrEqual(1);
  });

  it("Dozer Mammoth is the toughest tank: 4 hearts, a ram that leaves rivals dazed, and a blade shield that only covers its front", () => {
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "mammoth", perTeam: 2 });
    const mam = m.players[0];
    const foe = m.players.find((p) => p.team !== mam.team)!;
    freezeAllExcept(m, [mam.id, foe.id]);
    mam.cpu = false;
    foe.cpu = false;
    setAnimal(foe, "lion");
    expect(mam.maxHp).toBe(tune.maxHits + 1);
    expect(mam.hp).toBe(mam.maxHp);
    expect(foe.maxHp).toBe(tune.maxHits);

    // The ram: 2 hearts, and the rival it doesn't knock out is left dazed.
    placeDry(mam, 0, 10);
    placeDry(foe, 0, 13);
    mam.heading = 0;
    step(m, { ...NO_INPUT, throwPressed: true });
    expect(foe.hp).toBe(tune.maxHits - 2);
    expect(foe.stun).toBeGreaterThanOrEqual(tune.bashStun - 0.05);

    // Blade up, facing the lion: its shotgun blast is stopped by the wall, which takes the hit.
    const blast = (mamHeading: number) => {
      placeDry(mam, 0, 10);
      placeDry(foe, 0, 14);
      foe.stun = 0;
      foe.throwCd = 0;
      mam.heading = mamHeading;
      foe.heading = Math.PI;
      mam.hp = mam.maxHp;
      mam.shieldT = 0;
      mam.bladeHp = tune.bladeHp;
      mam.bladeBroken = false;
      // One step to raise it, one to fire into it.
      step(m, { ...NO_INPUT, dive: true });
      step(m, { ...NO_INPUT, dive: true }, (p) => (p.id === foe.id ? { ...NO_INPUT, throwPressed: true } : NO_INPUT));
    };
    blast(0);
    expect(mam.bladeOn).toBe(true);
    expect(mam.hp).toBe(mam.maxHp);
    expect(mam.bladeHp).toBe(tune.bladeHp - 1.5);
    expect(m.events.some((e) => e.kind === "block" && e.player === mam.id)).toBe(true);
    // Facing away, the same blast hits: the blade only covers the front.
    blast(Math.PI);
    expect(mam.hp).toBeLessThan(mam.maxHp);
    // Side on, too.
    blast(Math.PI / 2);
    expect(mam.hp).toBeLessThan(mam.maxHp);
  });

  it("Dozer Mammoth's blade wall covers teammates behind it, takes 5 hearts before it breaks, and mends 10s after the last hit", () => {
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "mammoth", perTeam: 3 });
    const mam = m.players[0];
    const mate = m.players.find((p) => p.team === mam.team && p.id !== mam.id)!;
    const foe = m.players.find((p) => p.team !== mam.team)!;
    freezeAllExcept(m, [mam.id, mate.id, foe.id]);
    for (const p of [mam, mate, foe]) p.cpu = false;
    setAnimal(mate, "lion");
    setAnimal(foe, "lion");
    const others = (fire: boolean) => (p: { id: number }) => (p.id === foe.id && fire ? { ...NO_INPUT, throwPressed: true } : NO_INPUT);
    const shoot = (mateX: number, foeX = 0) => {
      placeDry(mam, 0, 10);
      placeDry(mate, mateX, 9);
      placeDry(foe, foeX, 17);
      mam.heading = 0;
      foe.heading = Math.PI;
      foe.throwCd = 0;
      mate.hp = mate.maxHp;
      step(m, { ...NO_INPUT, dive: true }, others(false));
      step(m, { ...NO_INPUT, dive: true }, others(true));
    };
    // A teammate tucked in behind the wall, off to one side of the dozer, is covered.
    shoot(1.6);
    expect(mate.hp).toBe(mate.maxHp);
    expect(mam.hp).toBe(mam.maxHp);
    expect(mam.bladeHp).toBeLessThan(tune.bladeHp);
    // Damaged but standing: 10 s after the last hit it's whole again.
    for (let i = 0; i < Math.round((tune.bladeRegen - 0.5) / STEP); i++) step(m, NO_INPUT, others(false));
    expect(mam.bladeHp).toBeLessThan(tune.bladeHp);
    for (let i = 0; i < Math.round(1 / STEP); i++) step(m, NO_INPUT, others(false));
    expect(mam.bladeHp).toBe(tune.bladeHp);
    // One out past the wall's end isn't.
    shoot(tune.bladeWide / 2 + 3, tune.bladeWide / 2 + 3);
    expect(mate.hp).toBeLessThan(mate.maxHp);

    // A shot flying in is stopped at the wall, and five hearts of hits break it.
    expect(tune.bladeHp).toBe(5);
    mam.bladeHp = tune.bladeHp;
    mam.bladeBroken = false;
    mam.bladeMendT = 0;
    placeDry(mam, 0, 10);
    mam.heading = 0;
    step(m, { ...NO_INPUT, dive: true }, others(false));
    for (let k = 0; k < tune.bladeHp; k++) {
      expect(mam.bladeOn).toBe(true);
      m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: 0, y: mam.y + 1, z: 16, vx: 0, vy: 0, vz: -30, skidding: false, life: 1, bomb: false, confetti: true, damage: 1 });
      for (let i = 0; i < 20; i++) step(m, { ...NO_INPUT, dive: true }, others(false));
    }
    expect(mam.hp).toBe(mam.maxHp);
    expect(mam.bladeBroken).toBe(true);
    expect(mam.bladeOn).toBe(false);
    // Broken, it stays down even held, until it mends.
    for (let i = 0; i < Math.round((tune.bladeRegen - 0.5) / STEP); i++) step(m, { ...NO_INPUT, dive: true }, others(false));
    expect(mam.bladeOn).toBe(false);
    for (let i = 0; i < Math.round(1 / STEP); i++) step(m, { ...NO_INPUT, dive: true }, others(false));
    expect(mam.bladeOn).toBe(true);
    expect(mam.bladeHp).toBe(tune.bladeHp);
  });

  it("Dozer Mammoth's blade stays up as long as it's held, and slows it while up", () => {
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "mammoth", perTeam: 1 });
    const mam = m.players[0];
    freezeAllExcept(m, [mam.id]);
    mam.cpu = false;
    for (let i = 0; i < Math.round(20 / STEP); i++) step(m, { ...NO_INPUT, dive: true });
    expect(mam.bladeOn).toBe(true);
    step(m, NO_INPUT);
    expect(mam.bladeOn).toBe(false);
    // Driving flat out with the blade up is a crawl next to without.
    const speedWith = (blade: boolean) => {
      placeDry(mam, 0, 10);
      mam.heading = 0;
      for (let i = 0; i < 60; i++) step(m, { ...NO_INPUT, dirX: 0, dirZ: 1, dive: blade });
      return mam.speed;
    };
    expect(speedWith(true)).toBeLessThan(speedWith(false) * 0.8);
  });

  it("Lion Confetti Shotgun deals 1.5 close, 1.0 mid, 0.5 far, and Roar stuns enemies 1s + buffs teammates 1.5x for 2s", () => {
    const testShotgunAt = (dist: number) => {
      const m = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 2 });
      const lion = m.players[0];
      const foe = m.players[2];
      freezeAllExcept(m, [0, 2]);
      lion.cpu = false;
      foe.cpu = false;
      placeDry(lion, 0, 45);
      placeDry(foe, 0, 45 + dist);
      lion.heading = 0;
      foe.hp = 3;
      step(m, { ...NO_INPUT, throwPressed: true });
      return 3 - foe.hp;
    };

    expect(testShotgunAt(4)).toBe(1.5);
    expect(testShotgunAt(9)).toBe(1.0);
    expect(testShotgunAt(15)).toBe(0.5);

    // Lion Roar: stuns enemies for 3s (30s cd) and gives teammates 1.5x damage for 2s
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 2 });
    const lion = m.players[0];
    const ally = m.players[1];
    const foe = m.players[2];
    freezeAllExcept(m, [0, 1, 2]);
    lion.cpu = ally.cpu = foe.cpu = false;
    placeDry(lion, 0, 45);
    placeDry(ally, 5, 45);
    placeDry(foe, 0, 51);

    step(m, { ...NO_INPUT, special: true }, () => NO_INPUT);
    expect(foe.stun).toBeCloseTo(3.0, 1);
    expect(lion.specialCd).toBeCloseTo(30.0, 1);
    expect(ally.stun).toBe(0);
    expect(ally.buffT).toBeCloseTo(2.0, 1);
    expect(lion.buffT).toBeCloseTo(2.0, 1);
    expect(m.events.some((e) => e.kind === "roar")).toBe(true);
  });

  it("Wolf Confetti SMG fires rapid 4-round bursts", () => {
    expect(ANIMALS.wolf.weapon).toBe("smg");
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "wolf", perTeam: 1 });
    const wolf = m.players[0];
    freezeAllExcept(m, [0]);
    wolf.cpu = false;
    placeDry(wolf, 0, 58);

    let smgEvents = 0;
    step(m, { ...NO_INPUT, throwPressed: true });
    smgEvents += m.events.filter((e) => e.kind === "smg").length;
    for (let i = 0; i < 20; i++) {
      step(m, NO_INPUT);
      smgEvents += m.events.filter((e) => e.kind === "smg").length;
    }
    expect(smgEvents).toBe(tune.smgBurstCount);
  });
});

describe("Flag Pop v0.5 Horde Mode", () => {
  it("supports configurable waves (1-50), team size (4-32), enemy cap (1-500), 10 HP, 2x damage, 0.5x heal speed", () => {
    const m = createMatch({
      seed: 7,
      humanAnimal: "lion",
      perTeam: 8,
      duration: 9999,
      flagsPerTeam: 1,
      mode: "horde",
      world: "home",
      horde: { maxWaves: 25, teamSize: 12, enemyCap: 500 },
    });
    expect(m.horde).not.toBeNull();
    expect(m.horde!.maxWaves).toBe(25);
    expect(m.horde!.teamSize).toBe(12);
    expect(m.horde!.enemyCap).toBe(500);
    const defenders = m.players.filter((p) => p.team === 0);
    const enemies = m.players.filter((p) => p.team === 1);
    expect(defenders.length).toBe(12);
    expect(enemies.length).toBe(500);
    expect(defenders[0].maxHp).toBe(10);
    expect(defenders[0].hp).toBe(10);
    // Defenders have 1 flag to protect
    expect(m.flags.length).toBe(1);
    expect(m.flags[0].team).toBe(0);

    // Defender hits count 2x (close lion shotgun = 1.5 * 2 = 3 -> instant KO on 3-HP wave foe)
    const me = defenders[0];
    const foe = enemies[0];
    me.cpu = false;
    foe.cpu = false;
    foe.out = 0;
    foe.stun = 0;
    foe.hp = 3;
    placeDry(me, 0, 45);
    placeDry(foe, 0, 49);
    me.heading = 0;
    step(m, { ...NO_INPUT, throwPressed: true });
    expect(foe.hp).toBe(0);

    // Defender heal recharge is 0.5x slower (healCd = healTime * 2 = 12s)
    me.hp = 8;
    me.healCd = 0.01;
    step(m, NO_INPUT);
    expect(me.hp).toBe(9);
    expect(me.healCd).toBeCloseTo(tune.healTime * 2, 1);
  });
});

describe("Flag Pop v0.5 Conquest Control Mode", () => {
  it("loads 3 huge dedicated maps with 5 capture points, destructible buildings, scoring rates, dominance, revives, and rocket towers", () => {
    for (const wid of ["timberlands", "snowpeak", "harbor"]) {
      const w = worldById(wid);
      expect(w.conquest).toBe(true);
      expect(w.buildings?.length ?? 0).toBeGreaterThan(0);
    }

    const m = createMatch({
      seed: 3,
      humanAnimal: "lion",
      perTeam: 16,
      duration: 1800,
      flagsPerTeam: 0,
      mode: "conquest",
      world: "timberlands",
      humanMedic: true,
    });
    // v1.1: the 3 diagonal flags keep indices 0-2; West and East flank points are 3 and 4.
    expect(m.controlFlags.length).toBe(5);
    expect(m.controlFlags.map((f) => f.name)).toEqual(["Flag One", "Center Flag", "North Flag", "West Flank", "East Flank"]);
    expect(m.buildings.length).toBeGreaterThan(0);
    // Player 0 spawns near Flag One (closer to Flag One than to Center Flag)
    const dFlagOne = Math.hypot(m.players[0].x - m.controlFlags[0].x, m.players[0].z - m.controlFlags[0].z);
    const dCenter = Math.hypot(m.players[0].x - m.controlFlags[1].x, m.players[0].z - m.controlFlags[1].z);
    expect(dFlagOne).toBeLessThan(dCenter * 0.5);
    // Autumn Timberlands has stormy visual look (no wind physics)
    expect(m.weather.kind).toBe("storm");
    expect(m.weather.windPhysics).toBe(false);

    // Scoring rates: 0.75/s for 1 point, 1.0/s for 2, 1.5/s for 3+ (a majority of the 5)
    freezeAllExcept(m, [0, 1, 16]);
    m.players[0].cpu = m.players[1].cpu = m.players[16].cpu = false;
    // Owned points start fully captured so a frozen enemy standing on its home circle can't tip them in 1s.
    for (const cf of m.controlFlags) {
      cf.owner = -1;
      cf.progress = 0;
    }
    m.controlFlags[0].owner = 0;
    m.controlFlags[0].progress = 1;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(0.75, 1);

    m.controlFlags[1].owner = 0;
    m.controlFlags[1].progress = 1;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(1.0, 1);

    m.controlFlags[2].owner = 0;
    m.controlFlags[2].progress = 1;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(1.5, 1);

    // Holding every point still pays the 3+ rate (no runaway for a sweep of the flanks)
    m.controlFlags[3].owner = 0;
    m.controlFlags[3].progress = 1;
    m.controlFlags[4].owner = 0;
    m.controlFlags[4].progress = 1;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(1.5, 1);
    m.controlFlags[3].owner = -1;
    m.controlFlags[3].progress = 0;
    m.controlFlags[4].owner = -1;
    m.controlFlags[4].progress = 0;

    // Dominance: 400+ lead starts 60s timer; closing gap by 50+ stops it
    m.points = [450, 0];
    m.scores = [450, 0];
    step(m, NO_INPUT);
    expect(m.dominance.team).toBe(0);
    expect(m.dominance.timer).toBeCloseTo(60, 0);
    expect(m.dominance.peakLead).toBeGreaterThanOrEqual(450);

    // Trailing team closes gap by 50+ -> dominance cancelled
    m.points = [450, 60];
    m.scores = [450, 60];
    step(m, NO_INPUT);
    expect(m.dominance.team).toBe(-1);

    // Win at 1000 points
    expect(CONQUEST_TARGET).toBe(1000);

    // Medic respawn flag cooldown is 45s in Conquest
    const me = m.players[0];
    me.medic = true;
    me.medicCd = 0;
    placeDry(me, 0, 20);
    step(m, { ...NO_INPUT, plant: true });
    expect(me.medicCd).toBeCloseTo(45, 0);

    // Mini Rocket Tower: any player on 20s cooldown, max 1 active per player
    me.towerCd = 0;
    step(m, { ...NO_INPUT, tower: true }, () => NO_INPUT);
    expect(m.towers.length).toBe(1);
    expect(me.towerCd).toBeCloseTo(20, 0);
    // Placing a second after cooldown replaces the player's previous active tower (max 1)
    me.towerCd = 0;
    placeDry(me, 8, 20);
    step(m, { ...NO_INPUT, tower: true }, () => NO_INPUT);
    expect(m.towers.filter((t) => t.owner === me.id).length).toBe(1);

    // Broken-down ride (7s) + Medic 2.5s revive reduces killer's KO by 0.5
    const ally = m.players[1];
    const foe = m.players[16];
    placeDry(ally, 0, 22);
    placeDry(foe, 0, 25);
    foe.heading = Math.PI; // facing ally
    ally.hp = 1;
    ally.healCd = 10;
    step(m, NO_INPUT, (p) => (p.id === foe.id ? { ...NO_INPUT, throwPressed: true } : NO_INPUT));
    expect(ally.downed).toBe(true);
    expect(ally.out).toBeCloseTo(7, 0);
    expect(foe.kos).toBe(1);

    // Move enemy away, move medic `me` beside `ally` for 2.6 seconds to revive
    placeDry(foe, 0, -60);
    placeDry(me, 1.5, 22);
    for (let i = 0; i < Math.ceil(2.6 / STEP); i++) step(m, NO_INPUT);
    expect(ally.downed).toBe(false);
    expect(ally.out).toBe(0);
    expect(foe.kos).toBe(0.5);

    // Destructible buildings take damage -> damaged -> destroyed and stay destroyed
    const b = m.buildings[0];
    const origHp = b.hp;
    placeDry(me, b.x, b.z - 5);
    me.heading = 0;
    me.throwCd = 0;
    for (let s = 0; s < origHp + 2; s++) {
      me.throwCd = 0;
      step(m, { ...NO_INPUT, throwPressed: true });
    }
    expect(b.state).toBe("destroyed");
    expect(b.hp).toBe(0);
  });

  it("spreads Conquest flags diagonally, fans squads across both flanks, and supports owned-flag tactical respawning", () => {
    const m = createMatch({
      seed: 19,
      humanAnimal: "lion",
      perTeam: 32,
      duration: 900,
      flagsPerTeam: 0,
      mode: "conquest",
      world: "timberlands",
    });

    // 1. Wide diagonal point-symmetric flag layout plus two flank points, all with the widened v1.1 capture circle
    const [f1, f2, f3, fw, fe] = m.controlFlags;
    expect(f1.x).toBeCloseTo(-f3.x, 4);
    expect(f1.z).toBeCloseTo(-f3.z, 4);
    expect(Math.abs(f1.x)).toBeGreaterThan(80);
    expect(f2.x).toBe(0);
    expect(f2.z).toBe(0);
    expect(fw.x).toBeCloseTo(-fe.x, 4);
    expect(fw.z).toBe(0);
    expect(fe.z).toBe(0);
    expect(fe.x).toBeCloseTo(209, 0);
    for (const cf of m.controlFlags) expect(cf.capRadius).toBe(CONQUEST_CAP_RADIUS);
    expect(CONQUEST_CAP_RADIUS).toBeGreaterThan(16);

    // 2. Squads split into defenders, pushers, flankers, and medics & spread wide across the map (no single center line)
    for (let i = 0; i < Math.round(14 / STEP); i++) step(m, NO_INPUT);
    const activeBots = m.players.filter((p) => p.cpu && p.out <= 0);
    const roles = new Set(activeBots.map((p) => p.conquestRole));
    expect(roles.has("defender")).toBe(true);
    expect(roles.has("pusher")).toBe(true);
    expect(roles.has("flanker")).toBe(true);
    expect(roles.has("medic")).toBe(true);

    const westCount = activeBots.filter((p) => p.x < -45).length;
    const eastCount = activeBots.filter((p) => p.x > 45).length;
    expect(westCount).toBeGreaterThanOrEqual(8);
    expect(eastCount).toBeGreaterThanOrEqual(8);
    const meanX = activeBots.reduce((s, p) => s + p.x, 0) / activeBots.length;
    const stdX = Math.sqrt(activeBots.reduce((s, p) => s + (p.x - meanX) ** 2, 0) / activeBots.length);
    expect(stdX).toBeGreaterThan(50);

    // 3. Tactical owned-flag respawning: picking Center Flag when owned spawns Player 0 near Center
    const me = m.players[0];
    f2.owner = 0;
    f2.progress = 1;
    setSpawnTarget(m, 0, 1);
    me.out = STEP;
    me.downed = true;
    step(m, NO_INPUT);
    expect(me.out).toBe(0);
    expect(Math.hypot(me.x - f2.x, me.z - f2.z)).toBeLessThan(32);

    // Losing the selected flag falls back cleanly to an owned flag (Flag One)
    f1.owner = 0;
    f1.progress = 1;
    f2.owner = 1;
    f2.progress = -1;
    f3.owner = 1;
    f3.progress = -1;
    setSpawnTarget(m, 0, 1);
    me.out = STEP;
    me.downed = true;
    step(m, NO_INPUT);
    expect(me.out).toBe(0);
    expect(Math.hypot(me.x - f1.x, me.z - f1.z)).toBeLessThan(32);
  });
});

describe("Flag Pop v0.5 weather & holiday decor", () => {
  it("rolls rain ~30% of rounds and supports pluggable real-world weather providers", () => {
    expect(RAIN_CHANCE).toBeCloseTo(0.3, 2);
    const home = worldById("home");
    let wetRounds = 0;
    const total = 400;
    for (let i = 1; i <= total; i++) {
      const w = getWeatherForMatch(home, mulberry32(i * 97));
      if (w.rain > 0) wetRounds++;
    }
    expect(wetRounds / total).toBeGreaterThan(0.2);
    expect(wetRounds / total).toBeLessThan(0.4);

    // Pluggable real-world weather hook
    setWeatherProvider({
      resolve: () => ({
        kind: "rain",
        rain: 0.9,
        windVisual: 0.6,
        windPhysics: false,
        lightning: false,
        overcast: 0.4,
        source: "external",
      }),
    });
    const ext = getWeatherForMatch(home, mulberry32(1));
    expect(ext.source).toBe("external");
    expect(ext.kind).toBe("rain");
    setWeatherProvider(null);
  });

  it("lightning carves craters that can reveal power-ups and costs 1 heart on hit", () => {
    const m = createMatch({ ...BASE_OPTS, world: "storm", perTeam: 1 });
    freezeAllExcept(m, [0]);
    const me = m.players[0];
    me.cpu = false;
    placeDry(me, ...onSmallMapLayout(0, 58));
    expect(isWater(me.x, me.z)).toBe(false);
    // Drop a lightning bolt right on me
    m.strikes.push({ x: me.x, z: me.z, t: STEP });
    step(m, NO_INPUT);
    expect(me.hp).toBe(tune.maxHits - 1);
    expect(m.craters.length).toBe(1);
    expect(m.events.some((e) => e.kind === "crater")).toBe(true);
  });

  it("detects seasonal holidays from date, respects Settings override, and provides tailored Christmas profiles for all 11 maps", () => {
    expect(detectHoliday("auto", new Date(2026, 11, 1))).toBe("christmas");
    expect(detectHoliday("auto", new Date(2026, 11, 20))).toBe("christmas");
    expect(detectHoliday("auto", new Date(2027, 0, 2))).toBe("christmas");
    expect(detectHoliday("auto", new Date(2026, 9, 28))).toBe("halloween");
    expect(detectHoliday("auto", new Date(2026, 5, 15))).toBe("none");
    expect(detectHoliday("off", new Date(2026, 11, 25))).toBe("none");
    expect(detectHoliday("christmas", new Date(2026, 5, 15))).toBe("christmas");
    expect(detectHoliday("halloween", new Date(2026, 5, 15))).toBe("halloween");

    const hexRe = /^#[0-9a-f]{6}$/i;
    expect(WORLDS.length).toBe(11);
    for (const w of WORLDS) {
      const p = christmasProfileFor(w.id);
      expect(p.snowStrength, w.id).toBeGreaterThan(0);
      expect(p.snowStrength, w.id).toBeLessThanOrEqual(1);
      expect(p.frostTint, w.id).toMatch(hexRe);
      expect(p.skyTopTint, w.id).toMatch(hexRe);
      expect(p.skyHorizonTint, w.id).toMatch(hexRe);
      expect(p.fogTint, w.id).toMatch(hexRe);
      expect(p.snowfall.count, w.id).toBeGreaterThan(0);
      expect(p.snowfall.fall, w.id).toBeLessThan(0);
      expect(p.lightPalette.length, w.id).toBe(5);
      for (const c of p.lightPalette) expect(c, w.id).toMatch(hexRe);
    }
    // Biome-tailored differentiation: alpine snow maps get deeper snow than tropical/volcanic maps
    expect(christmasProfileFor("snowpeak").snowStrength).toBeGreaterThan(christmasProfileFor("lagoon").snowStrength);
    expect(christmasProfileFor("frost").snowStrength).toBeGreaterThan(christmasProfileFor("lava").snowStrength);
  });

  it("filters maps by selected game mode and ensures every mode has a starter map", () => {
    const conquestIds = worldsForMode("conquest").map((w) => w.id);
    expect(conquestIds).toEqual(["timberlands", "snowpeak", "harbor"]);

    const hordeWorlds = worldsForMode("horde");
    expect(hordeWorlds.length).toBe(10);
    expect(hordeWorlds.some((w) => w.id === "lagoon")).toBe(false);
    expect(hordeWorlds.slice(0, 4).map((w) => w.id)).toEqual(["home", "timberlands", "snowpeak", "harbor"]);

    for (const classic of ["capture", "hoard", "playful", "deathmatch"] as const) {
      const ids = worldsForMode(classic).map((w) => w.id);
      expect(ids).toEqual(["home", "reef", "bluffs", "frost", "lagoon", "storm", "dunes", "lava"]);
    }

    for (const m of ["capture", "conquest", "horde", "deathmatch", "hoard", "playful"] as const) {
      const maps = worldsForMode(m);
      expect(maps.length).toBeGreaterThan(0);
      expect(maps.some((w) => costOf(w.id) === 0)).toBe(true);
    }
  });
});

describe("Autonomous individual AI bot decisions", () => {
  it("gives every bot a unique personality and makes teammates diverge into distinct live decisions in Capture and Conquest", () => {
    // Capture mode: 12v12
    const cap = createMatch({ ...BASE_OPTS, mode: "capture", perTeam: 12, seed: 77, evenBots: true });
    for (let i = 0; i < 60 * 10; i++) step(cap, NO_INPUT);
    const capBots = cap.players.filter((p) => p.cpu && p.team === 0);
    const capArchetypes = new Set(capBots.map((p) => p.mind.archetype));
    const capIntents = new Set(capBots.map((p) => p.mind.intent));
    const capGoals = new Set(capBots.map((p) => p.goalTag).filter(Boolean));
    expect(capArchetypes.size).toBeGreaterThanOrEqual(3);
    expect(capIntents.size).toBeGreaterThanOrEqual(3);
    expect(capGoals.size).toBeGreaterThanOrEqual(2);

    // Conquest mode: 24v24
    const cqA = createMatch({ ...BASE_OPTS, mode: "conquest", world: "timberlands", perTeam: 24, seed: 314, evenBots: true });
    const cqB = createMatch({ ...BASE_OPTS, mode: "conquest", world: "timberlands", perTeam: 24, seed: 314, evenBots: true });
    const cqC = createMatch({ ...BASE_OPTS, mode: "conquest", world: "timberlands", perTeam: 24, seed: 999, evenBots: true });
    for (let i = 0; i < 60 * 8; i++) {
      step(cqA, NO_INPUT);
      step(cqB, NO_INPUT);
      step(cqC, NO_INPUT);
    }
    const cqBotsA = cqA.players.filter((p) => p.cpu && p.team === 0);
    const cqIntents = new Set(cqBotsA.map((p) => p.mind.intent));
    const cqGoals = new Set(cqBotsA.map((p) => p.goalTag).filter(Boolean));
    expect(cqIntents.size).toBeGreaterThanOrEqual(4);
    expect(cqGoals.size).toBeGreaterThanOrEqual(4);

    // Same seed replays identically; different seed produces different minds & positions
    for (let i = 0; i < cqA.players.length; i++) {
      expect(cqA.players[i].x).toBeCloseTo(cqB.players[i].x, 5);
      expect(cqA.players[i].z).toBeCloseTo(cqB.players[i].z, 5);
      expect(cqA.players[i].mind.intent).toBe(cqB.players[i].mind.intent);
    }
    const diffIntents = cqA.players.filter((p, i) => p.mind.archetype !== cqC.players[i].mind.archetype).length;
    expect(diffIntents).toBeGreaterThan(10);
  });

  it("records a personal grudge and shifts momentum when a CPU bot is knocked out by a rival", () => {
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "lion", perTeam: 2, seed: 15 });
    const attacker = m.players[0];
    const victim = m.players[2];
    freezeAllExcept(m, [0, 2]);
    attacker.cpu = false;
    victim.cpu = true;
    placeDry(attacker, 0, 45);
    placeDry(victim, 0, 49);
    attacker.heading = Math.atan2(victim.x - attacker.x, victim.z - attacker.z);
    victim.hp = 1;
    victim.healCd = 10;
    victim.throwCd = 5;
    victim.specialCd = 5;
    victim.mind.aggression = 0.85;
    victim.mind.boldness = 0.65;

    step(m, { ...NO_INPUT, throwPressed: true });
    expect(victim.out).toBeGreaterThan(0);
    expect(victim.mind.grudgeId).toBe(attacker.id);
    expect(victim.mind.grudgeT).toBeGreaterThan(10);
    expect(victim.mind.momentum).toBeLessThan(0);
    expect(victim.mind.mood).toBe("vengeful");
  });
});


