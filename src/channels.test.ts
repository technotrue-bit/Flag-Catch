/** Harbor City's ground for the tide (channels.ts, worlds.ts, terrain.ts): what has to stay dry, and what the sea may take. */
import { afterAll, describe, expect, it } from "vitest";
import { channelMarks } from "./channels";
import {
  BASE_Z,
  CONQUEST_MAP,
  GIGANTIC_STATION_SPOTS,
  MAPS,
  type MapDef,
  STATION_SPOTS,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  conquestFlagSpots,
  fromLayout,
  groundHeight,
  outposts,
  setMap,
  setWorld,
  worldBuildingSpots,
  worldCaveSpots,
} from "./terrain";
import { WORLDS, worldById } from "./worlds";

const HARBOR = worldById("harbor");
const { low: LOW, high: HIGH } = HARBOR.tide!;
/** Conquest's map, and the three Horde is played on. */
const SIZES: MapDef[] = [CONQUEST_MAP, MAPS[0], MAPS[1], MAPS[2]];
/** Dry means this far over high water, at least (m). */
const CLEAR = 0.5;

const on = (map: MapDef): void => {
  setWorld(HARBOR);
  setMap(map);
};
/** The lowest ground within `r` meters of (x, z). */
const lowest = (x: number, z: number, r: number): number => {
  let least = Infinity;
  for (let a = 0; a < 40; a++) for (let q = 0; q <= 10; q++) least = Math.min(least, groundHeight(x + Math.cos((a / 40) * Math.PI * 2) * r * (q / 10), z + Math.sin((a / 40) * Math.PI * 2) * r * (q / 10)));
  return least;
};

describe("Harbor City's channels", () => {
  afterAll(() => {
    setWorld(WORLDS[0]);
    setMap(MAPS[0]);
  });

  it("gives both teams the same ground, on every size of the map", () => {
    for (const map of SIZES) {
      on(map);
      for (let x = -WORLD_HALF_X; x <= WORLD_HALF_X; x += WORLD_HALF_X / 60) for (let z = 0; z <= WORLD_HALF_Z; z += WORLD_HALF_Z / 60) expect(groundHeight(x, z)).toBeCloseTo(groundHeight(-x, -z), 9);
    }
  });

  it("keeps all five zones dry at high tide", () => {
    on(CONQUEST_MAP);
    for (const f of conquestFlagSpots()) expect(lowest(f.x, f.z, 26), f.name).toBeGreaterThan(HIGH + CLEAR);
  });

  it("keeps the main road between the homes dry at high tide, 8 m either side of its middle", () => {
    for (const map of SIZES) {
      on(map);
      const road = ([[0, 84], [-24, 52], [0, 0], [24, -52], [0, -84]] as const).map(([u, v]) => fromLayout(u, v));
      for (let i = 1; i < road.length; i++) {
        const [ax, az] = road[i - 1];
        const [bx, bz] = road[i];
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s <= len; s += 2)
          for (const off of [-8, -4, 0, 4, 8]) {
            const x = ax + ((bx - ax) * s) / len - ((bz - az) / len) * off;
            const z = az + ((bz - az) * s) / len + ((bx - ax) / len) * off;
            expect(groundHeight(x, z), `${map.name} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(HIGH + CLEAR);
          }
      }
    }
  });

  it("keeps homes, outposts, power ups, buildings and caves dry at high tide, and every one of them there", () => {
    for (const map of SIZES) {
      on(map);
      const at = (what: string, x: number, z: number, r: number) => expect(lowest(x, z, r), `${map.name}: ${what} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(HIGH + CLEAR);
      for (const z of [BASE_Z, -BASE_Z, 0]) at("home", 0, z, map.baseRadius + 2);
      for (const [x, z] of outposts()) at("outpost", x, z, map.baseRadius + 2);
      for (const [u, v] of map.gigantic ? [...STATION_SPOTS, ...GIGANTIC_STATION_SPOTS] : STATION_SPOTS) at("power up", ...fromLayout(u, v), 3);
      const houses = worldBuildingSpots();
      expect(houses).toHaveLength(HARBOR.buildings!.length);
      for (const b of houses) at("building", b.x, b.z, Math.hypot(b.w, b.d) / 2);
      const caves = worldCaveSpots();
      expect(caves).toHaveLength(HARBOR.caves!.length);
      for (const c of caves) at("cave", c.x, c.z, c.span / 2);
    }
  });

  it("lays three sandbars across each channel: dry from bank to bank at low tide, deep enough for a ship at high", () => {
    on(CONQUEST_MAP);
    const { bars } = channelMarks(CONQUEST_MAP.scale * CONQUEST_MAP.wide, CONQUEST_MAP.scale);
    expect(bars).toHaveLength(6);
    for (const [[ax, az], [bx, bz]] of bars) {
      let under = -Infinity;
      for (let k = 0; k <= 40; k++) {
        const h = groundHeight(ax + ((bx - ax) * k) / 40, az + ((bz - az) * k) / 40);
        expect(h, `bar at ${ax.toFixed(0)}`).toBeGreaterThan(LOW + 0.3);
        under = Math.max(under, HIGH - h);
      }
      expect(under).toBeGreaterThan(1.3);
      // Its ends are on dry land at any tide.
      expect(groundHeight(ax, az)).toBeGreaterThan(HIGH);
      expect(groundHeight(bx, bz)).toBeGreaterThan(HIGH);
    }
  });

  it("is open water from the sea to the basin at high tide", () => {
    on(CONQUEST_MAP);
    const { lanes } = channelMarks(CONQUEST_MAP.scale * CONQUEST_MAP.wide, CONQUEST_MAP.scale);
    expect(lanes).toHaveLength(2);
    for (const lane of lanes)
      for (let i = 1; i < lane.length; i++)
        for (let k = 0; k <= 20; k++) {
          const x = lane[i - 1][0] + ((lane[i][0] - lane[i - 1][0]) * k) / 20;
          const z = lane[i - 1][1] + ((lane[i][1] - lane[i - 1][1]) * k) / 20;
          expect(HIGH - groundHeight(x, z), `at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(1.3);
        }
  });

  it("floods nothing the sea can't reach but the two home ponds", () => {
    for (const map of SIZES) {
      on(map);
      const step = WORLD_HALF_X / 75;
      const nx = 151;
      const nz = Math.floor((WORLD_HALF_Z * 2) / step) + 1;
      const X = (i: number) => (i - 75) * step;
      const Z = (j: number) => (j - (nz - 1) / 2) * step;
      const wet = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) wet[j * nx + i] = groundHeight(X(i), Z(j)) <= HIGH ? 1 : 0;
      // The sea, spreading in from the edge of the world.
      const queue = [0];
      wet[0] = 2;
      while (queue.length) {
        const c = queue.pop()!;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const i = (c % nx) + di;
          const j = Math.floor(c / nx) + dj;
          if (i < 0 || j < 0 || i >= nx || j >= nz || wet[j * nx + i] !== 1) continue;
          wet[j * nx + i] = 2;
          queue.push(j * nx + i);
        }
      }
      const [px, pz] = fromLayout(14, 68);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          if (wet[j * nx + i] !== 1) continue;
          const near = Math.min(Math.hypot((X(i) - px) / (map.scale * map.wide), (Z(j) - pz) / map.scale), Math.hypot((X(i) + px) / (map.scale * map.wide), (Z(j) + pz) / map.scale));
          expect(near, `${map.name}: water at ${X(i).toFixed(0)}, ${Z(j).toFixed(0)}`).toBeLessThan(13);
        }
    }
  });

  it("is on Harbor City alone", () => {
    for (const w of WORLDS) {
      expect(!!w.tide, w.id).toBe(w.id === "harbor");
      expect(!!w.cut, w.id).toBe(w.id === "harbor");
    }
  });
});
