import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PODIUM_SIZE, PODIUM_SLOTS, podiumDistance, podiumSpot, podiumStage, topPlayers } from "./podium";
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
