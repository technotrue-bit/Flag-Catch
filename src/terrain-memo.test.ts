import { describe, expect, it } from "vitest";
import { CONQUEST_MAP, MAPS, groundHeight, setMap, setWorld } from "./terrain";
import { WORLDS } from "./worlds";

describe("ground height memo", () => {
  it("gives the same heights as a fresh island, across worlds and maps", () => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 3000; i++) pts.push([Math.sin(i * 12.9898) * 300, Math.cos(i * 78.233) * 600]);
    const fresh = (w: number, m: typeof CONQUEST_MAP) => {
      setWorld(WORLDS[w]);
      setMap(m);
      return pts.map(([x, z]) => groundHeight(x, z));
    };
    for (const m of [MAPS[0], CONQUEST_MAP]) {
      for (let w = 0; w < WORLDS.length; w++) {
        const a = fresh(w, m);
        // Asked again, in another order, the answers are the same.
        const b = [...pts].reverse().map(([x, z]) => groundHeight(x, z)).reverse();
        expect(b).toEqual(a);
        // And switching away and back changes nothing.
        fresh((w + 1) % WORLDS.length, m);
        expect(fresh(w, m)).toEqual(a);
      }
    }
    setWorld(WORLDS[0]);
    setMap(MAPS[0]);
  });
});
