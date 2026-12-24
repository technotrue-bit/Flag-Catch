import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { DOGCAM, DogCam } from "./dogcam";
import { type Match, NO_INPUT, createMatch, setAnimal, step, tune } from "./sim";

type P = Match["players"][number];

/** You in the air heading along +z, and one rival flyer at `x`, `y`, `z` from you, facing `h`. Nobody else is about. */
function meet(rival: { x?: number; y?: number; z: number; h?: number; ride?: string }, mine = "eagle"): { m: Match; me: P; foe: P } {
  const m = createMatch({ seed: 5, humanAnimal: mine, perTeam: 3, duration: 600, flagsPerTeam: 1, mode: "deathmatch", world: "home" });
  const me = m.players[0];
  const foe = m.players.find((o) => o.team !== me.team)!;
  setAnimal(foe, rival.ride ?? "bat");
  for (let i = 0; i < 30; i++) step(m, NO_INPUT);
  for (const p of m.players) if (p !== me && p !== foe) p.out = 60;
  Object.assign(me, { x: 0, y: 14, z: 0, heading: 0, onSurface: false });
  Object.assign(foe, { x: rival.x ?? 0, y: 14 + (rival.y ?? 0), z: rival.z, heading: rival.h ?? 0, stun: 0, onSurface: false });
  return { m, me, foe };
}

/** You're firing at them. */
const after = (me: P, foe: P): void => void Object.assign(me, { engageId: foe.id, engageT: 4 });

/** The view once it has settled, `secs` on. */
function settle(m: Match, me: P, secs = 3, leftHanded = false): DogCam {
  const cam = new DogCam();
  for (let t = 0; t < secs; t += 1 / 60) cam.update(1 / 60, m, me, me.heading, leftHanded);
  return cam;
}

/** Where a flyer's middle, or `up` meters over its feet, lands on a phone held sideways: 0 to 1 from the top left. */
function seen(cam: DogCam, me: P, o: P, up = 1): { x: number; y: number; ahead: boolean; far: number } {
  cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
  const lens = new PerspectiveCamera(62, 932 / 430, 0.1, 500);
  lens.position.set(cam.eye.x, cam.eye.y, cam.eye.z);
  lens.lookAt(cam.at.x, cam.at.y, cam.at.z);
  lens.updateMatrixWorld();
  const v = new Vector3(o.x, o.y + up, o.z);
  const far = v.distanceTo(lens.position);
  v.project(lens);
  return { x: v.x / 2 + 0.5, y: 0.5 - v.y / 2, ahead: v.z < 1, far };
}

/**
 * How far apart the two of you look on the phone: 1 where your outlines just touch, less where one hides the other. A
 * flyer is about 1.1 m from its middle to its edge; `mine` is yours.
 */
function apart(cam: DogCam, me: P, foe: P, mine = 1.1): number {
  const a = seen(cam, me, me, 0.9);
  const b = seen(cam, me, foe, 0.9);
  const half = (r: number, far: number): number => r / (2 * far * Math.tan((31 * Math.PI) / 180));
  return Math.hypot((a.x - b.x) * (932 / 430), a.y - b.y) / (half(mine, a.far) + half(1.1, b.far));
}

const inside = (s: { x: number; y: number; ahead: boolean }): boolean => s.ahead && s.x > 0.08 && s.x < 0.92 && s.y > 0.08 && s.y < 0.92;

describe("the dogfight camera", () => {
  it("leaves the view alone with no rival flyer about, and for anyone on the ground", () => {
    const { m, me, foe } = meet({ z: 12 });
    expect(settle(m, me).k).toBe(0);
    after(me, foe);
    expect(settle(m, me).k).toBeGreaterThan(0.95);
    me.onSurface = true;
    expect(settle(m, me).k).toBe(0);
  });

  it("hunting, puts you big and low in the view with your rival clear above your head", () => {
    for (const z of [7, 10, 16]) {
      const { m, me, foe } = meet({ z });
      after(me, foe);
      const cam = settle(m, me);
      const you = seen(cam, me, me);
      const them = seen(cam, me, foe);
      expect(inside(you) && inside(them)).toBe(true);
      expect(you.y).toBeGreaterThan(0.65);
      expect(them.y).toBeLessThan(seen(cam, me, me, 2.1).y);
      expect(them.far).toBeGreaterThan(you.far * 1.8);
    }
  });

  it("swings after a rival breaking away to either side, but not round to one behind you", () => {
    for (const side of [1, -1]) {
      const { m, me, foe } = meet({ x: 9 * side, z: 6 });
      after(me, foe);
      const cam = settle(m, me);
      // Above 0 is to the left, where +x lies when you head along +z.
      expect(cam.yaw * side).toBeGreaterThan(0.4);
      expect(inside(seen(cam, me, foe))).toBe(true);
    }
    const { m, me, foe } = meet({ x: 2, z: -12, h: Math.PI });
    after(me, foe);
    expect(Math.abs(settle(m, me).yaw)).toBeLessThan(0.05);
  });

  it("with a rival right on top of you it climbs, so you're two shapes and not one", () => {
    // Any nearer than this and two flyers overlap from every side but straight above.
    for (const z of [3.5, 5]) {
      const { m, me, foe } = meet({ z });
      after(me, foe);
      const cam = settle(m, me);
      expect(apart(cam, me, foe)).toBeGreaterThan(1);
      expect(inside(seen(cam, me, me)) && inside(seen(cam, me, foe))).toBe(true);
    }
  });

  it("sees over the bomber to the rival below it, which it hunts from above", () => {
    for (const z of [6, 7, 10, 14]) {
      const { m, me, foe } = meet({ y: -2.4, z, ride: "eagle" }, "bat");
      after(me, foe);
      const cam = settle(m, me);
      // A wide plane, tilted over its belly gun.
      expect(apart(cam, me, foe, 1.6)).toBeGreaterThan(1);
      expect(inside(seen(cam, me, me)) && inside(seen(cam, me, foe))).toBe(true);
    }
  });

  it("drops back past a rival you're after who loops over you, so they don't hide you", () => {
    const { m, me, foe } = meet({ y: 0.2, z: 11 });
    after(me, foe);
    // Side on to you as they come down behind: not chasing you yet.
    foe.heading = Math.PI / 2;
    const cam = settle(m, me);
    let hidden = 0;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      foe.z = Math.max(-4.5, 11 - t * 28);
      cam.update(1 / 60, m, me, me.heading);
      if (apart(cam, me, foe) < 0.9) hidden += 1 / 60;
      expect(seen(cam, me, foe).far).toBeGreaterThan(3.9);
    }
    // They pass right through where you are, so you can't be apart the whole time.
    expect(hidden).toBeLessThan(0.3);
    expect(apart(cam, me, foe)).toBeGreaterThan(1);
    expect(inside(seen(cam, me, me)) && inside(seen(cam, me, foe))).toBe(true);
  });

  it("hunted, draws back until you and whoever is on your tail are both in the picture, apart", () => {
    for (const [x, y, z] of [[0, 0.8, -8], [1.5, 0, -7], [-1.5, 0.8, -9], [0, 3, -8]]) {
      const { m, me, foe } = meet({ x, y, z });
      const cam = settle(m, me);
      expect(cam.k).toBeGreaterThan(0.95);
      const you = seen(cam, me, me);
      const them = seen(cam, me, foe);
      expect(inside(you) && inside(them)).toBe(true);
      // They're the big one up front, below you, so they don't hide you.
      expect(them.far).toBeLessThan(you.far * 0.6);
      expect(seen(cam, me, foe, 1.8).y).toBeGreaterThan(you.y);
    }
  });

  it("keeps whoever is on your tail clear of your thumbs: the buttons on one side, the stick on the other", () => {
    for (const leftHanded of [false, true])
      for (const x of [-1.5, 0, 1.5]) {
        const { m, me, foe } = meet({ x, y: 0.8, z: -8 });
        const at = seen(settle(m, me, 3, leftHanded), me, foe).x;
        // The buttons take up the outer 35% of the right side (the left side, left handed), and the stick the other corner.
        const fromStick = leftHanded ? 1 - at : at;
        expect(fromStick).toBeGreaterThan(0.25);
        expect(fromStick).toBeLessThan(0.58);
      }
  });

  /** Plays your barrel roll from `from` to `to` seconds in, a drawn frame at a time. */
  const roll = (cam: DogCam, m: Match, me: P, from: number, to: number): void => {
    for (let t = from; t < to - 1e-6; t += 1 / 60) {
      me.rollT = Math.max(0, tune.rollTime - t);
      cam.update(1 / 60, m, me, me.heading);
    }
  };

  it("a barrel roll brings it in close and tips the horizon hard over, from the first frames, with you in the middle", () => {
    // The one on your tail may be right behind where it punches in to.
    for (const [dir, z] of [[1, -8], [-1, -6]]) {
      const { m, me } = meet({ y: 0.8, z });
      const cam = settle(m, me);
      const far = seen(cam, me, me).far;
      me.rollDir = dir;
      roll(cam, m, me, 0, 0.1);
      // Rolling to your right leans the view to the right, which is below 0.
      expect(-cam.roll * dir).toBeGreaterThan(0.3);
      expect(seen(cam, me, me).far).toBeLessThan(far * 0.6);
      let big = 0;
      for (let t = 0.1; t < tune.rollTime; t += 1 / 60) {
        roll(cam, m, me, t, t + 1 / 60);
        const you = seen(cam, me, me, 0.9);
        // Near enough the middle that however far the view tips, you're never at its edge: nearest of all while you're big.
        const tight = t > 0.13 && t < DOGCAM.rollStay * tune.rollTime;
        expect(Math.hypot((you.x - 0.5) * (932 / 430), you.y - 0.5)).toBeLessThan(tight ? 0.12 : 0.2);
        if (tight) expect(-cam.roll * dir).toBeGreaterThan(0.5);
        // A flyer stands about 1.8 m tall.
        big = Math.max(big, 1.8 / (2 * you.far * Math.tan((31 * Math.PI) / 180)));
      }
      expect(big).toBeGreaterThan(0.25);
    }
  });

  it("out of the roll it levels off and draws back at once, so you see the one you shook fly wide", () => {
    const { m, me, foe } = meet({ y: 0.8, z: -8 });
    const cam = settle(m, me);
    me.rollDir = 1;
    // They lose you as you flick aside, and fly on where they were going: off to your left, a little behind.
    Object.assign(foe, { foe: -1, offId: me.id, offT: 4, x: me.x + tune.rollShift, z: me.z - 5 });
    roll(cam, m, me, 0, tune.rollTime);
    me.rollT = 0;
    for (let i = 0; i < 12; i++) cam.update(1 / 60, m, me, me.heading);
    expect(inside(seen(cam, me, me)) && inside(seen(cam, me, foe))).toBe(true);
    for (let i = 0; i < 30; i++) cam.update(1 / 60, m, me, me.heading);
    expect(Math.abs(cam.roll)).toBeLessThan(0.08);
  });

  it("has someone further back on your tail in the picture too, as soon as they're near enough to make out", () => {
    for (const z of [-11, -13.5]) {
      const { m, me, foe } = meet({ y: 0.8, z });
      const cam = settle(m, me);
      const you = seen(cam, me, me);
      expect(inside(you) && inside(seen(cam, me, foe))).toBe(true);
      expect(seen(cam, me, foe, 1.8).y).toBeGreaterThan(you.y);
    }
  });

  it("keeps clear of a rival who comes right by it", () => {
    const { m, me, foe } = meet({ y: 0.8, z: -8 });
    const cam = settle(m, me);
    seen(cam, me, me);
    // They swing round and come straight at the lens.
    Object.assign(foe, { x: cam.eye.x + 0.8, y: cam.eye.y - 1, z: cam.eye.z + 1.5 });
    cam.update(1 / 60, m, me, me.heading);
    expect(seen(cam, me, foe).far).toBeGreaterThan(4);
  });

  it("stands off over the top of a loop, so you stay in the picture", () => {
    const { m, me } = meet({ z: -8 });
    const cam = settle(m, me);
    me.loopT = tune.loopTime / 2;
    for (let i = 0; i < 20; i++) cam.update(1 / 60, m, me, 0);
    expect(cam.k).toBeLessThan(0.7);
  });

  it("tips the horizon over into your turns", () => {
    for (const side of [1, -1]) {
      const { m, me, foe } = meet({ x: 9 * side, z: 6 });
      after(me, foe);
      const cam = new DogCam();
      for (let i = 0; i < 40; i++) cam.update(1 / 60, m, me, (i / 60) * 3 * side);
      expect(cam.roll * side).toBeGreaterThan(0.15);
    }
  });

  it("eases in, holds a moment after the fight, then lets go", () => {
    const { m, me, foe } = meet({ z: 12 });
    after(me, foe);
    const cam = settle(m, me, 0.1);
    expect(cam.k).toBeGreaterThan(0);
    expect(cam.k).toBeLessThan(0.5);
    for (let i = 0; i < 120; i++) cam.update(1 / 60, m, me, 0);
    foe.out = 5;
    for (let i = 0; i < 30; i++) cam.update(1 / 60, m, me, 0);
    expect(cam.k).toBeGreaterThan(0.9);
    for (let i = 0; i < 480; i++) cam.update(1 / 60, m, me, 0);
    expect(cam.k).toBeLessThan(0.02);
  });
});
