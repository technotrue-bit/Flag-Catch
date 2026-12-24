import { describe, expect, it } from "vitest";
import { HIT_MEMORY, type Shooter, UnderFire, bearing } from "./underfire";

const me = { x: 0, y: 10, z: 0 };
/** People round you as you look along +z (yaw 0). On screen +x is to your left (see viewYaw's arrows). */
const who: Record<number, Shooter> = {
  1: { x: 0, y: 10, z: -20, flying: true },
  2: { x: 30, y: 5, z: 0, flying: false },
  3: { x: 0, y: 3, z: 40, flying: false },
  4: { x: -3, y: 0, z: 2, flying: false },
  5: { x: -25, y: 12, z: 5, flying: true },
};
const read = (u: UnderFire, now: number, hp = 3, yaw = 0) => u.read(now, me, hp, yaw, (id) => who[id]);

describe("hits down the sniper scope", () => {
  it("points clockwise from straight ahead, as the view turns", () => {
    expect(bearing(0, 10, 0)).toBeCloseTo(0, 5);
    expect(Math.abs(bearing(0, -10, 0))).toBeCloseTo(Math.PI, 5);
    // Turning toward someone brings their arrow to the top.
    expect(bearing(10, 0, Math.PI / 2)).toBeCloseTo(0, 5);
    expect(Math.sign(bearing(-10, 0, 0))).toBe(1);
    expect(Math.sign(bearing(10, 0, 0))).toBe(-1);
  });

  it("says which way a hit came from, and only that for a stray one", () => {
    const say = (id: number) => {
      const u = new UnderFire();
      u.note(id, 5);
      return read(u, 5.1).warning;
    };
    expect(say(2)).toEqual({ title: "HIT FROM THE LEFT!", tip: "", hot: false });
    expect(say(3)?.title).toBe("HIT FROM AHEAD!");
    expect(say(4)?.title).toBe("HIT FROM BELOW!");
  });

  it("tells you to move once the hits keep coming, and to break off when you're nearly out", () => {
    const u = new UnderFire();
    u.note(2, 5);
    u.note(2, 5.6);
    expect(read(u, 5.7).warning).toMatchObject({ tip: "LET GO OF FIRE AND MOVE", hot: true });
    expect(read(u, 5.7, 1).warning?.tip).toBe("LOW HEALTH: LET GO OF FIRE, BREAK OFF");
  });

  it("calls a rival flyer close by a dogfight, ahead of anyone else hitting you", () => {
    const u = new UnderFire();
    u.note(1, 5);
    u.note(2, 5.2);
    u.note(2, 5.4);
    const seen = read(u, 5.5);
    expect(seen.warning).toEqual({ title: "RIVAL ON YOUR TAIL!", tip: "TURN AND FIGHT, OR BREAK OFF", hot: true });
    expect(seen.arrows.map((a) => a.fighter)).toEqual([true, false]);
    const side = new UnderFire();
    side.note(5, 5);
    expect(read(side, 5.1).warning?.title).toBe("RIVAL ON YOUR RIGHT!");
  });

  it("fades and forgets, and keeps quiet about someone who's gone", () => {
    const u = new UnderFire();
    u.note(2, 5);
    expect(read(u, 5.5).arrows[0].k).toBe(1);
    expect(read(u, 5 + HIT_MEMORY - 0.2).arrows[0].k).toBeLessThan(0.5);
    expect(read(u, 5 + HIT_MEMORY + 0.1)).toEqual({ arrows: [], warning: null });
    u.note(99, 9);
    expect(read(u, 9.1)).toEqual({ arrows: [], warning: null });
    u.note(2, 10);
    u.clear();
    expect(read(u, 10.1).arrows).toEqual([]);
  });
});
