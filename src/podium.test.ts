import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DAILY_PODIUM_DANCES, DAILY_PODIUM_HATS, PODIUM_SIZE, PODIUM_SLOTS, PODIUM_TAUNT_LIMIT, podiumDistance, podiumLoadoutForRank, podiumSpot, podiumStage, topPlayers } from "./podium";
import { createMatch } from "./sim";
import { isWater } from "./terrain";

function match(mode: "capture" | "horde" = "capture") {
  return createMatch({ seed: 7, humanAnimal: "lion", perTeam: 6, duration: 300, flagsPerTeam: 1, mode, world: "home" });
}

describe("the end-of-match lineup", () => {
  it("shows the five best players, best first: points, then knockouts, then fewest times out", () => {
    const m = match();
    m.players.forEach((p, i) => {
      p.score = (i * 7) % 11;
      p.kos = i % 3;
      p.outs = i % 4;
    });
    // Ties on points broken by knockouts, then by fewer outs.
    m.players[2].score = 50;
    m.players[2].kos = 1;
    m.players[5].score = 50;
    m.players[5].kos = 4;
    m.players[8].score = 50;
    m.players[8].kos = 4;
    m.players[8].outs = 0;
    m.players[5].outs = 3;
    const top = topPlayers(m);
    expect(top).toHaveLength(PODIUM_SIZE);
    expect(top.slice(0, 3).map((p) => p.id)).toEqual([8, 5, 2]);
    for (let i = 1; i < top.length; i++) expect(top[i - 1].score).toBeGreaterThanOrEqual(top[i].score);
    // Nobody left out scored more than the last one in.
    const out = m.players.filter((p) => !top.includes(p));
    for (const p of out) expect(p.score).toBeLessThanOrEqual(top[PODIUM_SIZE - 1].score);
  });

  it("only counts the defenders in Horde", () => {
    const m = match("horde");
    for (const p of m.players) p.score = p.team === 1 ? 999 : p.id;
    const top = topPlayers(m);
    expect(top.length).toBeGreaterThan(0);
    for (const p of top) expect(p.team).toBe(0);
  });

  it("stands in front of the winners' base, on dry land, facing out over the island", () => {
    const m = match();
    for (const team of [0, 1] as const) {
      const s = podiumStage(m, team);
      const base = m.bases.find((b) => b.team === team && b.main)!;
      expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1, 5);
      expect(isWater(s.x, s.z)).toBe(false);
      // Out past the pad, toward the middle of the island.
      const d = Math.hypot(s.x - base.x, s.z - base.z);
      expect(d).toBeGreaterThan(m.baseRadius);
      expect(Math.hypot(s.x, s.z)).toBeLessThan(Math.hypot(base.x, base.z));
    }
  });

  it("lines the five up across the screen, 1st in the middle, 2nd left, 3rd right, 4th and 5th outside", () => {
    const m = match();
    const s = podiumStage(m, 0);
    for (const aspect of [16 / 9, 4 / 3, 2.2]) {
      const fov = 60;
      const dist = podiumDistance(fov, aspect);
      const cam = new THREE.PerspectiveCamera(fov, aspect, 0.3, 400);
      cam.position.set(s.x + s.dx * dist, 1.5, s.z + s.dz * dist);
      cam.lookAt(s.x, 1.5, s.z);
      cam.updateMatrixWorld();
      const across = PODIUM_SLOTS.map((_, rank) => {
        const [x, z] = podiumSpot(s, rank, dist, fov, aspect);
        const v = new THREE.Vector3(x, 1.5, z).project(cam);
        return v.x * 0.5 + 0.5;
      });
      PODIUM_SLOTS.forEach((slot, rank) => expect(across[rank]).toBeCloseTo(slot.across, 3));
      // Left to right on screen: 4th, 2nd, 1st, 3rd, 5th.
      expect(across[3]).toBeLessThan(across[1]);
      expect(across[1]).toBeLessThan(across[0]);
      expect(across[0]).toBeLessThan(across[2]);
      expect(across[2]).toBeLessThan(across[4]);
      // And far enough apart in the world not to stand in each other.
      const spots = PODIUM_SLOTS.map((_, rank) => podiumSpot(s, rank, dist, fov, aspect));
      for (let i = 0; i < spots.length; i++)
        for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1])).toBeGreaterThan(2.2);
    }
  });
});

describe("top-3 podium taunt combos", () => {
  it("limits Daily Challenge dances and hats to the top 3 winners only (ranks 4 & 5 stay on happy spin)", () => {
    const open = new Set(["none", "spin", "flagcrown", "beret", "sunhalo", "starjump", "victoryroll"]);
    for (let rank = 0; rank < PODIUM_SIZE; rank++) {
      const bot = podiumLoadoutForRank({ rank, you: false, seed: 42, open, wornHat: "flagcrown", wornDance: "starjump" });
      const human = podiumLoadoutForRank({ rank, you: true, seed: 42, open, wornHat: "flagcrown", wornDance: "starjump" });
      if (rank < PODIUM_TAUNT_LIMIT) {
        expect(bot.eligible).toBe(true);
        expect(DAILY_PODIUM_HATS).toContain(bot.hat);
        expect(DAILY_PODIUM_DANCES).toContain(bot.dance);
        expect(human.eligible).toBe(true);
        expect(human.hat).toBe("flagcrown");
        expect(human.dance).toBe("starjump");
        expect(human.dances).toEqual(expect.arrayContaining(["spin", "starjump", "victoryroll"]));
      } else {
        expect(bot.eligible).toBe(false);
        expect(bot.hat).toBeNull();
        expect(bot.dance).toBe("spin");
        expect(human.eligible).toBe(false);
        expect(human.hat).toBeNull();
        expect(human.dance).toBe("spin");
        expect(human.dances).toEqual([]);
      }
    }
  });

  it("uses unlocked Daily Challenge hat for human in top 3 if equipped is none, and never grants unearned unlocks", () => {
    const withDaily = new Set(["none", "spin", "beret", "victoryroll"]);
    const h1 = podiumLoadoutForRank({ rank: 1, you: true, seed: 7, open: withDaily, wornHat: "none", wornDance: "spin" });
    expect(h1.hat).toBe("beret");
    expect(h1.dance).toBe("spin");
    expect(h1.dances).toEqual(["spin", "victoryroll"]);

    const starterOnly = new Set(["none", "spin"]);
    const h2 = podiumLoadoutForRank({ rank: 0, you: true, seed: 7, open: starterOnly, wornHat: "flagcrown", wornDance: "starjump" });
    expect(h2.hat).toBeNull();
    expect(h2.dance).toBe("spin");
    expect(h2.dances).toEqual(["spin"]);
    // Bot in top 3 showcases Daily Challenge cosmetics without mutating the player's open set.
    const b2 = podiumLoadoutForRank({ rank: 2, you: false, seed: 7, open: starterOnly, wornHat: "none", wornDance: "spin" });
    expect(b2.eligible).toBe(true);
    expect(DAILY_PODIUM_HATS).toContain(b2.hat);
    expect(DAILY_PODIUM_DANCES).toContain(b2.dance);
    expect(starterOnly.has(b2.hat!)).toBe(false);
  });

  it("gives distinct Daily Challenge hats to bots across ranks 1-3", () => {
    const open = new Set(["none", "spin"]);
    const hats = [0, 1, 2].map((rank) => podiumLoadoutForRank({ rank, you: false, seed: 13, open, wornHat: "none", wornDance: "spin" }).hat);
    expect(new Set(hats).size).toBe(3);
  });
});
