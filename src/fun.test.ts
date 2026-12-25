import { describe, expect, it, vi } from "vitest";

// cosmetics.ts loads models.ts, which paints its toon ramp on a canvas; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { Coach, type CoachView, TIPS } from "./coach";
import { daytimeAt, lightFor, matteLight, mixHex, pickDaytime } from "./daytime";
import {
  COSMETICS,
  cosmeticsOpen,
  giftFor,
  LEVELS,
  MAX_LEVEL,
  masteryLevel,
  masteryOf,
  STAR,
  totalStars,
  wornLook,
} from "./mastery";
import { award, findSecret, fresh, merge, parse } from "./progress";
import { acornSpot, reaches } from "./secret";
import { danceAt } from "./cosmetics";
import { WORLDS } from "./worlds";

const view = (over: Partial<CoachView> = {}): CoachView => ({
  time: 10,
  mode: "capture",
  carrying: false,
  theirFlagNear: false,
  rivalNear: false,
  hasItem: false,
  ourFlagTaken: false,
  specialReady: false,
  deepWater: false,
  slowOnLand: false,
  canDive: false,
  lowHealth: false,
  pickSpawn: false,
  zoneNear: false,
  waveBreak: false,
  deckReady: false,
  flyingOut: false,
  ...over,
});

describe("coach", () => {
  it("opens a flag match with the goal, then lets it go", () => {
    const c = new Coach([]);
    expect(c.update(view({ time: 0.5 })).tip).toBe("goal");
    expect(c.update(view({ time: 6 })).tip).toBe(null);
    // It never comes back once it has had its showing.
    expect(c.update(view({ time: 1 })).tip).toBe(null);
  });

  it("opens every mode with its own goal, once", () => {
    expect(new Coach([]).update(view({ time: 0.5, mode: "deathmatch" })).tip).toBe("goalKo");
    expect(new Coach([]).update(view({ time: 0.5, mode: "conquest" })).tip).toBe("goalZone");
    expect(new Coach([]).update(view({ time: 0.5, mode: "horde" })).tip).toBe("goalHorde");
    expect(new Coach([]).update(view({ time: 0.5, mode: "hoard" })).tip).toBe("goalHoard");
    // A player who knows Capture still hears what Conquest is about.
    const c = new Coach(["goal"]);
    expect(c.update(view({ time: 0.5 })).tip).toBe(null);
    expect(c.update(view({ time: 0.5, mode: "conquest" })).text).toContain("zone");
  });

  it("teaches each step when its moment comes, and never again once done", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ theirFlagNear: true })).tip).toBe("grab");
    c.did("grab", 11);
    expect(c.update(view({ time: 11.5 })).text).toBe("Nice!");
    expect(c.update(view({ time: 13, carrying: true })).tip).toBe("home");
    c.did("home", 14);
    expect(c.update(view({ time: 20, theirFlagNear: true })).tip).toBe(null);
  });

  it("puts the most urgent tip first", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ rivalNear: true })).tip).toBe("fire");
    // You grab a flag mid-tip: heading home matters more.
    expect(c.update(view({ time: 10.5, rivalNear: true, carrying: true })).tip).toBe("home");
  });

  it("names your attack button", () => {
    expect(new Coach(["goal"]).update(view({ rivalNear: true }), { fire: "SHOTGUN" }).text).toContain("SHOTGUN");
    expect(new Coach(["goal"]).update(view({ specialReady: true }), { special: "ROAR (Q)" }).text).toBe("ROAR (Q) is ready! Use it while rivals are close");
  });

  it("rests a tip you ignore instead of nagging", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ time: 10, hasItem: true })).tip).toBe("item");
    expect(c.update(view({ time: 20, hasItem: true })).tip).toBe(null);
    expect(c.update(view({ time: 30, hasItem: true })).tip).toBe(null);
    expect(c.update(view({ time: 50, hasItem: true })).tip).toBe("item");
  });

  it("teaches each rider its own moves", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ slowOnLand: true }), { jump: "JUMP" }).text).toContain("Tap JUMP just as you land");
    c.did("hop", 11);
    expect(c.update(view({ time: 13, canDive: true }), { dive: "DIVE (LB)" }).text).toContain("Hold DIVE (LB)");
    c.did("dive", 14);
    expect(c.update(view({ time: 30, slowOnLand: true, canDive: true })).tip).toBe(null);
  });

  it("lets a moment's tip go for good once it has been seen", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ time: 10, mode: "horde", waveBreak: true })).tip).toBe("wave");
    expect(c.update(view({ time: 13, mode: "horde" })).tip).toBe(null);
    expect(c.update(view({ time: 60, mode: "horde", waveBreak: true })).tip).toBe(null);
    expect(c.learned).toContain("wave");
  });

  it("puts staying alive and coming back ahead of attacking", () => {
    const c = new Coach(["goal"]);
    expect(c.update(view({ rivalNear: true, lowHealth: true })).tip).toBe("health");
    expect(new Coach(["goal"]).update(view({ rivalNear: true, pickSpawn: true })).tip).toBe("respawn");
  });

  it("is finished once every tip is learned, and ignores unknown names in the save", () => {
    const c = new Coach([...TIPS, "bogus"]);
    expect(c.finished).toBe(true);
    expect(c.learned).not.toContain("bogus");
  });
});

describe("mastery and stars", () => {
  it("levels an animal up from the matches played on it", () => {
    const p = fresh();
    expect(masteryLevel(0)).toBe(1);
    expect(masteryLevel(LEVELS[LEVELS.length - 1] + 99999)).toBe(MAX_LEVEL);
    const a = award(p, "home", 300, "win", "dev1", { animal: "lion" });
    expect(a.mastery).toEqual({ animal: "lion", from: 1, to: 2, gained: 380 });
    expect(masteryOf(p, "lion")).toBe(380);
    expect(masteryOf(p, "wolf")).toBe(0);
  });

  it("gives a world its win star, and its Hard star only for beating Hard rivals", () => {
    const p = fresh();
    award(p, "home", 10, "loss", "d", { animal: "lion", hard: true });
    expect(p.stars.home ?? 0).toBe(0);
    const a = award(p, "home", 10, "win", "d", { animal: "lion" });
    expect(a.stars).toBe(STAR.win);
    const b = award(p, "home", 10, "win", "d", { animal: "lion", hard: true });
    expect(b.stars).toBe(STAR.hard);
    expect(award(p, "home", 10, "win", "d", { animal: "lion", hard: true }).stars).toBeUndefined();
  });

  it("finds each world's acorn once, for its secret star", () => {
    const p = fresh();
    // The acorn is a star like any other: the first star opens the party hat.
    expect(findSecret(p, "reef")).toEqual(["party"]);
    expect(findSecret(p, "reef")).toBeNull();
    expect(p.stars.reef).toBe(STAR.secret);
  });

  it("opens cosmetics as stars and levels add up", () => {
    const p = fresh();
    expect(cosmeticsOpen(p)).toEqual(new Set(["none", "notrail", "spin"]));
    award(p, "home", 10, "win", "d", { animal: "lion" });
    expect(totalStars(p)).toBe(1);
    expect(cosmeticsOpen(p).has("party")).toBe(true);
    // Gift-only looks only come as gifts.
    expect(cosmeticsOpen(p).has("bow")).toBe(false);
  });

  it("rolls the same surprise gift for the same level every time", () => {
    const p = fresh();
    let gifts = 0;
    for (const animal of ["lion", "wolf", "mammoth", "penguin", "croc"]) {
      for (let level = 2; level <= MAX_LEVEL; level++) {
        const g = giftFor(p, "dev", animal, level);
        expect(giftFor(p, "dev", animal, level)).toBe(g);
        if (g) {
          gifts++;
          expect(COSMETICS.find((c) => c.id === g)?.need.gift).toBe(true);
        }
      }
    }
    // About 40% of level ups bring a gift.
    expect(gifts).toBeGreaterThan(4);
    expect(gifts).toBeLessThan(24);
  });

  it("falls back to the default look for anything not open", () => {
    expect(wornLook(fresh(), { hat: "wizard", trail: "rainbow", dance: "flip" })).toEqual({ hat: "none", trail: "notrail", dance: "spin" });
  });

  it("merges two phones' mastery and stars without losing or doubling any", () => {
    const a = fresh();
    const b = fresh();
    award(a, "home", 200, "win", "phone", { animal: "lion" });
    award(b, "reef", 100, "win", "tablet", { animal: "lion", hard: true });
    findSecret(b, "home");
    const merged = parse(JSON.parse(JSON.stringify(a)), "x");
    merge(merged, parse(JSON.parse(JSON.stringify(b)), "y"));
    merge(merged, parse(JSON.parse(JSON.stringify(b)), "y"));
    expect(masteryOf(merged, "lion")).toBe(masteryOf(a, "lion") + masteryOf(b, "lion"));
    expect(merged.stars).toEqual({ home: STAR.win | STAR.secret, reef: STAR.win | STAR.hard });
  });

  it("drops junk from a save", () => {
    const p = parse({ stars: { home: 99, "bad id!": 1 }, mx: { d: { lion: -5, wolf: 30 }, e: "x" } }, "d");
    expect(p.stars).toEqual({ home: 99 & 7 });
    expect(p.mx).toEqual({ d: { wolf: 30 } });
  });
});

describe("time of day", () => {
  it("follows the clock when asked", () => {
    expect(daytimeAt(6)).toBe("morning");
    expect(daytimeAt(12)).toBe("day");
    expect(daytimeAt(18)).toBe("sunset");
    expect(daytimeAt(23)).toBe("night");
    expect(daytimeAt(2)).toBe("night");
    expect(pickDaytime("clock", 0.99, 12)).toBe("day");
    expect(pickDaytime("day", 0.99, 23)).toBe("day");
  });

  it("is mostly midday when mixed, with every light now and then", () => {
    const seen = new Set<string>();
    let day = 0;
    for (let i = 0; i < 100; i++) {
      const d = pickDaytime("random", i / 100, 12);
      seen.add(d);
      if (d === "day") day++;
    }
    expect(seen.size).toBe(4);
    expect(day).toBeGreaterThan(45);
  });

  it("leaves midday as made and darkens the night without losing it", () => {
    const pal = WORLDS[0].palette;
    // Midday keeps the world's own colors; only its light warms and its fill takes the sky's blue.
    const noon = lightFor(pal, "day").palette;
    expect([noon.skyTop, noon.grassLow, noon.waterShallow]).toEqual([pal.skyTop, pal.grassLow, pal.waterShallow]);
    const night = lightFor(pal, "night");
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11;
    };
    expect(lum(night.palette.skyTop)).toBeLessThan(lum(pal.skyTop));
    expect(night.sunPower).toBeLessThan(1);
    expect(night.fillPower).toBeGreaterThan(0.5);
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });

  it("lights blown dust like the ground: full at midday, dim and blue at night", () => {
    // Linear colors, as three.js keeps them.
    const lin = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const c = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      return { r: c((n >> 16) & 255), g: c((n >> 8) & 255), b: c(n & 255) };
    };
    const SUN_UP = 80 / Math.hypot(40, 80, 30);
    const lit = (time: "day" | "sunset" | "night") => {
      const d = lightFor(WORLDS[0].palette, time);
      const P = d.palette;
      return matteLight(lin(P.hemiSky), lin(P.hemiGround), 1.45 * d.fillPower, lin(P.sun), 2.5 * d.sunPower, SUN_UP, { r: 0, g: 0, b: 0 });
    };
    const lum = (c: { r: number; g: number; b: number }) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const day = lit("day");
    const sunset = lit("sunset");
    const night = lit("night");
    expect(lum(day)).toBeGreaterThan(0.85);
    expect(lum(day)).toBeLessThan(1.1);
    expect(lum(night)).toBeLessThan(lum(day) * 0.4);
    expect(lum(night)).toBeGreaterThan(0.1);
    expect(night.b).toBeGreaterThan(night.r);
    expect(sunset.r).toBeGreaterThan(sunset.b);
    // A lightning flash brightens it, but only so far.
    const flash = matteLight(lin("#ffffff"), lin("#ffffff"), 8, lin("#ffffff"), 2.5, SUN_UP, { r: 0, g: 0, b: 0 });
    expect(Math.max(flash.r, flash.g, flash.b)).toBeLessThanOrEqual(1.15);
  });
});

describe("the golden acorn", () => {
  // A round island: land inside 60 m, a hill to the north east.
  const ground = (x: number, z: number) => (Math.hypot(x, z) < 60 ? 2 + Math.max(0, 6 - Math.hypot(x - 30, z - 30) / 4) : -4);
  const bases = [{ x: 0, z: -40 }, { x: 0, z: 40 }];

  it("hides on dry land, away from the bases, in the same place every time", () => {
    const a = acornSpot("home", 80, 80, ground, 0, bases)!;
    const b = acornSpot("home", 80, 80, ground, 0, bases)!;
    expect(a).toEqual(b);
    expect(ground(a.x, a.z)).toBeGreaterThan(0.4);
    for (const base of bases) expect(Math.hypot(a.x - base.x, a.z - base.z)).toBeGreaterThan(25);
  });

  it("differs from world to world, and is null with no land", () => {
    expect(acornSpot("home", 80, 80, ground, 0, bases)).not.toEqual(acornSpot("reef", 80, 80, ground, 0, bases));
    expect(acornSpot("x", 80, 80, () => -5, 0, bases)).toBeNull();
  });

  it("is picked up only up close", () => {
    expect(reaches({ x: 0, z: 0 }, 1, 1)).toBe(true);
    expect(reaches({ x: 0, z: 0 }, 5, 0)).toBe(false);
  });
});

describe("victory dances", () => {
  it("each starts and ends on the ground", () => {
    for (const d of ["spin", "flip", "wiggle", "bounce", "twirl"]) {
      expect(Math.abs(danceAt(d, 0).y)).toBeLessThan(1e-9);
      expect(Math.abs(danceAt(d, 1).y)).toBeLessThan(1e-6);
    }
  });
});
