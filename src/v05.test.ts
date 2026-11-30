import { describe, expect, it } from "vitest";
import { ANIMALS } from "./animals";
import { detectHoliday } from "./holiday";
import { mulberry32 } from "./rng";
import {
  CONQUEST_TARGET,
  type Input,
  NO_INPUT,
  STEP,
  createMatch,
  setAnimal,
  step,
  tune,
} from "./sim";
import { isWater, surfaceHeight } from "./terrain";
import { RAIN_CHANCE, getWeatherForMatch, setWeatherProvider } from "./weather";
import { costOf } from "./progress";
import { worldById, worldsForMode } from "./worlds";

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
  it("water animals (including goldfish and frog) are at least 2x slower on land and chain 2-stage hop-tap boosts", () => {
    const landMin = Math.min(
      ...Object.values(ANIMALS)
        .filter((a) => a.cls === "land")
        .map((a) => a.landSpeed),
    );
    const landAvg =
      Object.values(ANIMALS)
        .filter((a) => a.cls === "land")
        .reduce((s, a) => s + a.landSpeed, 0) / Object.values(ANIMALS).filter((a) => a.cls === "land").length;
    for (const a of Object.values(ANIMALS).filter((x) => x.cls === "water")) {
      expect(a.landSpeed, a.id).toBeLessThanOrEqual(7.0);
      expect(a.landSpeed * 2, a.id).toBeLessThanOrEqual(landAvg);
    }
    expect(ANIMALS.goldfish.landSpeed).toBeLessThanOrEqual(7.0);
    expect(ANIMALS.frog.landSpeed).toBeLessThanOrEqual(7.0);
    expect(landMin).toBeGreaterThanOrEqual(13.5);

    // Timed jump-taps on landing chain a 1st and bigger 2nd hop boost.
    const m = createMatch({ ...BASE_OPTS, humanAnimal: "frog", perTeam: 1 });
    freezeAllExcept(m, [0]);
    const p = m.players[0];
    p.cpu = false;
    placeDry(p, -10, 62);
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
    placeDry(lion, -15, 62);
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
    placeDry(slider, 0, 58);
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
  it("Mammoth is a full tank with no dynamite: 2-heart Forward Bash (3s cd) and stunning Trunk Cannon", () => {
    expect(ANIMALS.mammoth.weapon).toBe("bash");
    expect(ANIMALS.mammoth.ability).toBe("trunk");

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
    expect(foe.hp).toBe(tune.maxHits - 2);
    expect(mam.throwCd).toBeCloseTo(tune.bashCooldown, 1);
    expect(m.events.some((e) => e.kind === "bash")).toBe(true);

    // Special triggers Trunk Cannon stun
    foe.hp = 3;
    foe.stun = 0;
    placeDry(foe, 0, 20);
    step(m, { ...NO_INPUT, special: true });
    expect(foe.stun).toBeGreaterThan(1.0);
    expect(m.events.some((e) => e.kind === "trunk")).toBe(true);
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

    // Lion Roar: stuns enemies for 1s and gives teammates 1.5x damage for 2s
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
    expect(foe.stun).toBeCloseTo(1.0, 1);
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
  it("loads 3 huge dedicated maps with 3 capture flags, destructible buildings, scoring rates, dominance, revives, and rocket towers", () => {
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
    expect(m.controlFlags.length).toBe(3);
    expect(m.controlFlags[0].name).toBe("Flag One");
    expect(m.buildings.length).toBeGreaterThan(0);
    // Player 0 spawns near Flag One (closer to Flag One than to Center Flag)
    const dFlagOne = Math.hypot(m.players[0].x - m.controlFlags[0].x, m.players[0].z - m.controlFlags[0].z);
    const dCenter = Math.hypot(m.players[0].x - m.controlFlags[1].x, m.players[0].z - m.controlFlags[1].z);
    expect(dFlagOne).toBeLessThan(dCenter * 0.5);
    // Autumn Timberlands has stormy visual look (no wind physics)
    expect(m.weather.kind).toBe("storm");
    expect(m.weather.windPhysics).toBe(false);

    // Scoring rates: 0.75/s for 1 flag, 1.0/s for 2, 1.5/s for 3
    freezeAllExcept(m, [0, 1, 16]);
    m.players[0].cpu = m.players[1].cpu = m.players[16].cpu = false;
    m.controlFlags[0].owner = 0;
    m.controlFlags[1].owner = -1;
    m.controlFlags[2].owner = -1;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(0.75, 1);

    m.controlFlags[1].owner = 0;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(1.0, 1);

    m.controlFlags[2].owner = 0;
    m.points = [0, 0];
    for (let i = 0; i < 60; i++) step(m, NO_INPUT);
    expect(m.points[0]).toBeCloseTo(1.5, 1);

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
    placeDry(me, 0, 58);
    expect(isWater(me.x, me.z)).toBe(false);
    // Drop a lightning bolt right on me
    m.strikes.push({ x: me.x, z: me.z, t: STEP });
    step(m, NO_INPUT);
    expect(me.hp).toBe(tune.maxHits - 1);
    expect(m.craters.length).toBe(1);
    expect(m.events.some((e) => e.kind === "crater")).toBe(true);
  });

  it("detects seasonal holidays from date and respects Settings override", () => {
    expect(detectHoliday("auto", new Date(2026, 11, 20))).toBe("christmas");
    expect(detectHoliday("auto", new Date(2026, 9, 28))).toBe("halloween");
    expect(detectHoliday("auto", new Date(2026, 5, 15))).toBe("none");
    expect(detectHoliday("off", new Date(2026, 11, 25))).toBe("none");
    expect(detectHoliday("christmas", new Date(2026, 5, 15))).toBe("christmas");
    expect(detectHoliday("halloween", new Date(2026, 5, 15))).toBe("halloween");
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

