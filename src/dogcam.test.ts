import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ANIMALS, type AnimalDef } from "./animals";
import { brimOf, brimWide, overlaps, thumbsOf, viewBoxes } from "./clearview";
import { WINGTIPS } from "./contrail";
import { DOGCAM, DogCam, fitBurst, flyerBox, raider, slimShot } from "./dogcam";
import { onTail } from "./dogfight";
import { type Rect, dsLayout } from "./ds";
import { type Match, NO_INPUT, createMatch, setAnimal, step, tune } from "./sim";
import { STEALTH } from "./stealth";
import { allThumbs, restingThumbs, type Thumb, thumbBoxes } from "./thumbs";
import { type Goal, markerBand, stepsAside } from "./wayfind";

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

/** The view on a phone held sideways, and on the squarer top screen with it held upright: its width over its height, and the angle it takes in. */
const SIDEWAYS = { shape: 932 / 430, fov: 62 };
const UPRIGHT = { shape: 1.1, fov: 70 };

/** Where a flyer's middle, or `up` meters over its feet, lands on the phone: 0 to 1 from the top left. */
function seen(cam: DogCam, me: P, o: P, up = 1, held = SIDEWAYS): { x: number; y: number; ahead: boolean; far: number } {
  cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
  const lens = new PerspectiveCamera(held.fov * cam.lens, held.shape, 0.1, 500);
  lens.position.set(cam.eye.x, cam.eye.y, cam.eye.z);
  lens.lookAt(cam.at.x, cam.at.y, cam.at.z);
  lens.updateMatrixWorld();
  const v = new Vector3(o.x, o.y + up, o.z);
  const far = v.distanceTo(lens.position);
  v.project(lens);
  return { x: v.x / 2 + 0.5, y: 0.5 - v.y / 2, ahead: v.z < 1, far };
}

/** The same as it's drawn: the whole picture leans about its middle. */
function drawn(cam: DogCam, me: P, o: P, up = 0.9, held = SIDEWAYS): ReturnType<typeof seen> {
  const s = seen(cam, me, o, up, held);
  const left = (1 - 2 * s.x) * held.shape;
  const over = 1 - 2 * s.y;
  const [c, n] = [Math.cos(cam.roll), Math.sin(cam.roll)];
  return { ...s, x: 0.5 - (left * c - over * n) / (2 * held.shape), y: 0.5 - (left * n + over * c) / 2 };
}

/**
 * How far apart the two of you look on the phone: 1 where your outlines just touch, less where one hides the other. A
 * flyer is about 1.1 m from its middle to its edge; `mine` is yours.
 */
function apart(cam: DogCam, me: P, foe: P, mine = 1.1): number {
  const a = seen(cam, me, me, 0.9);
  const b = seen(cam, me, foe, 0.9);
  const half = (r: number, far: number): number => r / (2 * far * Math.tan((31 * cam.lens * Math.PI) / 180));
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

  it("on a rival's tail, comes down behind you on a longer lens, so they grow as you close in on them", () => {
    /** The view on the tail of a rival `gap` meters ahead of you, and how tall they are in the picture, as a share of it. */
    const chase = (gap: number, set: Parameters<typeof meet>[0] | object = {}, mine = "eagle") => {
      const { m, me, foe } = meet({ y: 2.8, z: gap, ride: "raven", ...set }, mine);
      after(me, foe);
      const cam = settle(m, me);
      const them = seen(cam, me, foe, 0.9);
      return { cam, me, foe, them, tall: 1.1 / (them.far * Math.tan((31 * cam.lens * Math.PI) / 180)) };
    };
    for (const gap of [6, 8, 11, 15]) {
      const { cam, me, foe, them } = chase(gap);
      expect(cam.chase, `${gap} m behind them`).toBeGreaterThan(0.9);
      // Clear above you against the sky, and all of you in the picture.
      expect(inside(them) && inside(seen(cam, me, me, 0.9)), `${gap} m behind them`).toBe(true);
      expect(them.y, `${gap} m behind them`).toBeLessThan(0.48);
      expect(apart(cam, me, foe), `${gap} m behind them`).toBeGreaterThan(1.2);
    }
    // Level with them, before you've got under them, it looks over your head at them.
    for (const gap of [7, 10, 14]) {
      const { cam, me, foe } = chase(gap, { y: 0 });
      expect(apart(cam, me, foe), `level, ${gap} m behind them`).toBeGreaterThan(1.1);
    }
    // From 15 m to 7 m behind them, they come up to nearly twice the size.
    expect(chase(7).tall / chase(15).tall).toBeGreaterThan(1.7);
    expect(chase(7).tall).toBeGreaterThan(0.18);
    // One coming at you, or out to your side, isn't a chase yet; nor is it one from the bomber or a helicopter.
    expect(chase(12, { h: Math.PI }).cam.chase).toBeLessThan(0.05);
    expect(chase(4, { x: 9, h: Math.PI / 2 }).cam.chase).toBeLessThan(0.1);
    for (const mine of ["bat", "parrot"]) expect(chase(10, {}, mine).cam.chase).toBe(0);
  });

  it("but only once you're under them: level, the skyline stays well down the picture, and your own wings don't fill it", () => {
    // The Stealth Eagle has the widest, and FIRE never takes it down under anybody.
    for (const gap of [7, 10, 14]) {
      const { m, me, foe } = meet({ z: gap, ride: "raven" }, "eagle");
      me.alt = 8;
      after(me, foe);
      const cam = settle(m, me);
      const you = seen(cam, me, me, 0.9);
      const high = 2 * Math.tan((31 * cam.lens * Math.PI) / 180);
      const skyline = 0.5 + (cam.at.y - cam.eye.y) / (Math.hypot(cam.at.x - cam.eye.x, cam.at.z - cam.eye.z) * high);
      expect(skyline, `${gap} m behind them`).toBeGreaterThan(0.28);
      expect((2 * WINGTIPS.eagle[0]) / (you.far * high * SIDEWAYS.shape), `${gap} m behind them`).toBeLessThan(0.38);
    }
  });

  it("and widens again as they loop up over you, so you see them go", () => {
    for (const held of [SIDEWAYS, UPRIGHT]) {
      const { m, me, foe } = meet({ y: 2.8, z: 7, ride: "raven" });
      after(me, foe);
      const cam = settle(m, me);
      // Up over the top of it, coming back over your head: the first half of it is out ahead of you.
      for (let t = 0; t < 0.55; t += 1 / 60) {
        const u = t / tune.loopTime;
        foe.y = me.y + 2.8 + 5 * Math.sin(Math.PI * u);
        foe.z = 7 - 6 * u;
        cam.update(1 / 60, m, me, me.heading);
        const them = seen(cam, me, foe, 0.9, held);
        expect(them.ahead && them.y > 0.06, `${t.toFixed(2)} s in: ${them.y.toFixed(2)} down`).toBe(true);
        expect(seen(cam, me, me, 0.9, held).y).toBeLessThan(0.95);
      }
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

  it("keeps the whole of the bomber in the picture with a rival level with it or high above it, and them too", () => {
    for (const y of [0, 2, 4, 6, 8]) {
      for (const [x, z] of [[0, 6], [0, 10], [0, 16], [6, 8], [-9, 6], [-8, 14]]) {
        const { m, me, foe } = meet({ x, y, z, ride: "raven" }, "bat");
        after(me, foe);
        const cam = settle(m, me);
        const you = seen(cam, me, me, 0.9);
        // Its wings reach 2.4 m out, and in a hard turn one of them points nearly straight down.
        const half = 2.2 / (2 * you.far * Math.tan((31 * cam.lens * Math.PI) / 180));
        expect(you.y + half, `${y} m above, at ${x}, ${z}: your lower wing`).toBeLessThan(1);
        expect(inside(seen(cam, me, foe, 0.9)), `${y} m above, at ${x}, ${z}: them`).toBe(true);
        expect(apart(cam, me, foe, 1.6), `${y} m above, at ${x}, ${z}: apart`).toBeGreaterThan(1);
      }
    }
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

  it("hunted, looks past them from the side, so the two of you are never one shape", () => {
    // A CPU flyer sits a little above you, right behind: seen from straight behind you both, it hides you.
    for (const z of [-6, -8, -11])
      for (const y of [0, 0.8, 1.6, 3])
        for (const x of [-1.5, 0, 1.5]) {
          const { m, me, foe } = meet({ x, y, z });
          const cam = settle(m, me);
          expect(apart(cam, me, foe)).toBeGreaterThan(1);
          expect(inside(seen(cam, me, me)) && inside(seen(cam, me, foe))).toBe(true);
        }
  });

  it("tells the arrows on screen which way it looks, so one to whoever is on your tail points at them", () => {
    for (const leftHanded of [false, true])
      for (const x of [-3, -1, 0, 1, 3]) {
        const { m, me, foe } = meet({ x, z: -7, h: Math.atan2(-x, 7) });
        const cam = settle(m, me, 3, leftHanded);
        const right = seen(cam, me, foe).x - seen(cam, me, me).x;
        // The arrow's turn, clockwise from straight up, as the HUD works it out.
        const turn = cam.looks - Math.atan2(foe.x - me.x, foe.z - me.z);
        expect(Math.abs(right)).toBeGreaterThan(0.05);
        expect(Math.sign(Math.sin(turn))).toBe(Math.sign(right));
        expect(Math.cos(turn)).toBeLessThan(0);
      }
  });

  it("turns to one you've shaken off as they fly on past you, as you could be after them now", () => {
    for (const x of [-6, 6]) {
      const { m, me, foe } = meet({ x: 0, y: 0.8, z: -7 });
      const cam = settle(m, me);
      const before = seen(cam, me, me).far;
      // They sail by to one side, looking for you.
      foe.offId = me.id;
      foe.offT = 9;
      foe.x = x;
      for (let t = 0; t < 1.5; t += 1 / 60) {
        foe.z = -7 + 14 * t;
        cam.update(1 / 60, m, me, me.heading);
      }
      expect(onTail(m, me)).toBeUndefined();
      expect(inside(seen(cam, me, foe))).toBe(true);
      expect(Math.sign(cam.yaw)).toBe(Math.sign(x));
      expect(seen(cam, me, me).far).toBeLessThan(before * 0.7);
    }
  });

  it("starts every fight afresh from the usual view", () => {
    const { m, me, foe } = meet({ x: 3, y: 1, z: -8, h: Math.atan2(-3, 8) });
    const run = (cam: DogCam, secs: number): void => {
      for (let t = 0; t < secs; t += 1 / 60) {
        cam.update(1 / 60, m, me, me.heading);
        cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
      }
    };
    const cam = new DogCam();
    run(cam, 3);
    foe.out = 60;
    const fresh = new DogCam();
    run(cam, 7);
    run(fresh, 7);
    expect(cam.k).toBe(0);
    // Now a missile's after you, from nobody you can see.
    m.missileLock = true;
    run(cam, 0.5);
    run(fresh, 0.5);
    for (const at of ["x", "y", "z"] as const) {
      expect(cam.eye[at]).toBeCloseTo(fresh.eye[at], 3);
      expect(cam.at[at]).toBeCloseTo(fresh.at[at], 3);
    }
  });

  it("held upright, still has the whole of you both", () => {
    for (const z of [-6, -8, -11]) {
      const { m, me, foe } = meet({ y: 0.8, z });
      const cam = settle(m, me);
      for (const o of [me, foe]) {
        const at = seen(cam, me, o, 1, UPRIGHT);
        // From its middle to the edge of its outline.
        const half = DOGCAM.half / (2 * at.far * Math.tan((UPRIGHT.fov * cam.lens * Math.PI) / 360) * UPRIGHT.shape);
        expect(Math.abs(at.x - 0.5) + half).toBeLessThan(0.42);
      }
    }
  });

  it("never turns so far after one who's swung wide that it loses you", () => {
    for (const x of [-10, -6, 6, 10])
      for (const z of [-4, -8, -12]) {
        const { m, me, foe } = meet({ x, z, h: Math.atan2(-x, -z) });
        const you = seen(settle(m, me), me, me).x;
        expect(onTail(m, me)).toBe(foe);
        expect(you).toBeGreaterThan(0.2);
        expect(you).toBeLessThan(0.8);
      }
  });

  it("goes down with one who's below you, over a hill say, so they aren't cut off at the bottom", () => {
    for (const z of [-6, -8, -11])
      for (const y of [-1, -3]) {
        const { m, me, foe } = meet({ y, z });
        me.alt = foe.alt = 8;
        // Their feet.
        expect(seen(settle(m, me), me, foe, 0).y).toBeLessThan(0.97);
      }
  });

  it("goes up and looks down on you both when they're well below you, with neither of you off the edge of the picture", () => {
    let tried = 0;
    for (const mine of ["bat", "eagle", "raven"])
      for (const y of [-3, -4, -5, -6, -7.5, -9])
        for (const z of [-3, -4.5, -6, -8, -11])
          for (const x of [-2, 0, 2]) {
            const { m, me, foe } = meet({ x, y, z, ride: "raven" }, mine);
            if (onTail(m, me) !== foe) continue;
            tried++;
            const cam = settle(m, me);
            const at = `${mine}: ${-y} m below, ${-z} behind, ${x} across`;
            const you = seen(cam, me, me, 0.9);
            const them = seen(cam, me, foe, 0.9);
            // Clear of the score at the top, and of the phone's edge at the bottom.
            expect(you.y, `${at}: you`).toBeGreaterThan(0.22);
            expect(inside(them), `${at}: them, at ${them.x.toFixed(2)}, ${them.y.toFixed(2)}`).toBe(true);
            expect(them.y, at).toBeGreaterThan(you.y);
            expect(apart(cam, me, foe, mine === "bat" ? 1.6 : 1.1), `${at}: apart`).toBeGreaterThan(1);
          }
    expect(tried).toBeGreaterThan(150);
  });

  it("keeps one who hangs back about there in the picture, and doesn't keep changing its mind", () => {
    const { m, me, foe } = meet({ y: 1, z: -13 });
    const cam = settle(m, me);
    for (let t = 0; t < 12; t += 1 / 60) {
      foe.z = -(14.5 + 1.8 * Math.sin(t * 1.3));
      cam.update(1 / 60, m, me, me.heading);
      expect(inside(seen(cam, me, foe))).toBe(true);
    }
  });

  it("and until they're near enough to be in the picture, leaves you where you were, however high or low they are", () => {
    for (const alt of [2.2, 8])
      for (const y of [-6, 0, 6]) {
        const { m, me } = meet({ y, z: -24 });
        me.alt = alt;
        const you = seen(settle(m, me), me, me);
        expect(you.y).toBeGreaterThan(0.6);
        expect(you.y).toBeLessThan(0.75);
      }
  });

  it("and stands well off their line of fire, so their shots don't come by the lens", () => {
    for (const z of [-14.5, -18, -22, -27])
      for (const y of [0, 1, 3])
        for (const alt of [2.2, 8]) {
          const { m, me, foe } = meet({ y, z });
          me.alt = alt;
          foe.alt = alt + y;
          const cam = settle(m, me);
          expect(cam.k).toBeGreaterThan(0.95);
          cam.place(me.x, me.y, me.z, me.heading, 1);
          // The line from their gun to you, where it goes by under the lens.
          const line = me.y + 0.9 + (y * cam.eye.z) / z;
          expect(cam.eye.y - line).toBeGreaterThan(3.2);
        }
  });

  it("and stays off the line between you as they drift about behind you", () => {
    const { m, me, foe } = meet({ y: 1.6, z: -8 });
    const cam = settle(m, me);
    let one = 0;
    const secs = 8;
    for (let t = 0; t < secs; t += 1 / 60) {
      foe.x = Math.sin(t * 1.9);
      foe.y = me.y + 1.6 + Math.sin(t * 1.3) * 1.4;
      cam.update(1 / 60, m, me, me.heading);
      if (apart(cam, me, foe) < 0.8) one += 1 / 60;
    }
    expect(one / secs).toBeLessThan(0.1);
  });

  it("nor do they stand over you for long as they weave about close behind you", () => {
    for (const wide of [1.5, 2.5, 3.5])
      for (const time of [2, 3]) {
        const { m, me, foe } = meet({ y: 2, z: -6, ride: "raven" });
        const cam = settle(m, me);
        let over = 0;
        for (let i = 0; i < 540; i++) {
          foe.x = wide * Math.sin((Math.PI * i) / (30 * time));
          cam.update(1 / 60, m, me, me.heading);
          if (apart(cam, me, foe) < 1) over++;
        }
        expect(over / 540, `${wide} m out to each side, there and back in ${time} s`).toBeLessThan(0.3);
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

  /**
   * You turn at `rate` rad/s with a rival facing you at `from` (to your left, up, ahead), who after a second flies by to `to` in
   * 0.6 s and on. Gives how far the view ends up leaning, and the highest the top of them gets in it: 1 is its top edge.
   */
  function turning(rate: number, from = [0, 1, 12], to = from, mine = "eagle"): { roll: number; top: number } {
    const { m, me, foe } = meet({ z: 12, ride: "raven" }, mine);
    after(me, foe);
    const cam = new DogCam();
    let top = 0;
    for (let i = 0; i < 108; i++) {
      const h = (me.heading = (i / 60) * rate);
      const [x, y, z] = from.map((a, k) => a + (to[k] - a) * Math.max(0, i / 36 - 5 / 3));
      Object.assign(foe, { x: x * Math.cos(h) + z * Math.sin(h), y: 14 + y, z: z * Math.cos(h) - x * Math.sin(h), heading: h + Math.PI });
      cam.update(1 / 60, m, me, h);
      const s = seen(cam, me, foe, 0.9);
      const half = 1.1 / (s.far * Math.tan((31 * cam.lens * Math.PI) / 180));
      top = Math.max(top, (1 - 2 * s.y) * Math.cos(cam.roll) + (1 - 2 * s.x) * SIDEWAYS.shape * Math.sin(cam.roll) + half);
    }
    return { roll: cam.roll, top };
  }

  it("leans hard into a hard turn, as your plane does, and a helicopter's only a little", () => {
    for (const side of [1, -1]) {
      expect(turning(2 * side).roll * side).toBeGreaterThan(0.35);
      expect(turning(5 * side).roll * side).toBeLessThan(0.5);
      expect(turning(0.5 * side).roll * side).toBeLessThan(0.12);
      expect(turning(2 * side, undefined, undefined, "parrot").roll * side).toBeLessThan(0.1);
    }
  });

  it("but not so far that a rival flying by high on the inside of the bomber's turn goes out over the top", () => {
    for (const side of [1, -1]) {
      for (const [from, to] of [[[0, 4, 12], [8, 6, 2]], [[-3, 5, 10], [6, 6, 4]], [[0, 5, 14], [6, 5, 3]]]) {
        const flip = ([x, y, z]: number[]): number[] => [x * side, y, z];
        const { roll, top } = turning(2.2 * side, flip(from), flip(to), "bat");
        expect(top, `from ${from} to ${to}`).toBeLessThan(1);
        expect(roll * side, `from ${from} to ${to}`).toBeGreaterThan(0.15);
      }
    }
  });

  it("and however little room there is, it still leans some way into a hard turn", () => {
    for (const mine of ["eagle", "raven"])
      for (const way of [1, -1])
        for (const up of [3, 4, 5])
          for (const off of [9, 12]) {
            const { m, me, foe } = meet({ y: up, z: off, ride: "raven" }, mine);
            after(me, foe);
            const cam = new DogCam();
            Object.assign(cam, { shape: 844 / 390, brim: 0.2, brimWide: 0.72 });
            for (let t = 0; t < 2; t += 1 / 60) {
              me.heading = 2.2 * way * t;
              const to = me.heading + 1.5 * way;
              Object.assign(foe, { x: off * Math.sin(to), z: off * Math.cos(to), heading: to + Math.PI });
              cam.update(1 / 60, m, me, me.heading);
              cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
            }
            expect(cam.roll * way, `${mine}, turning ${way}, one ${up} m up and ${off} m off, well round to the inside`).toBeGreaterThan(0.19);
          }
  });

  describe("your own plane, as the view leans", () => {
    /**
     * Three seconds of turning at `rate` rad/s after a Raven `gap` meters off, `up` over you and `round` to the inside of the turn, facing
     * `faces` off your way there. Your plane is `own` over by itself (rad, as a model turns: below 0 to its left). Gives how far over
     * it's drawn, how far over that looks on the picture, and how far down the picture its lowest wingtip is (1 is its bottom edge).
     */
    const turn = (mine: string, own: number, { rate = 2.2, gap = 9, up = 2.8, round = 0, faces = 0.3 } = {}) => {
      const { m, me, foe } = meet({ y: up, z: gap, ride: "raven" }, mine);
      const cam = new DogCam();
      Object.assign(cam, { shape: 844 / 390, brim: 0.2, brimWide: 0.72 });
      const way = Math.sign(rate) || 1;
      let over = own;
      for (let t = 0; t < 3; t += 1 / 60) {
        me.heading = rate * t;
        const to = me.heading + round * way;
        after(me, foe);
        Object.assign(foe, { x: gap * Math.sin(to), z: gap * Math.cos(to), heading: to + faces * way });
        cam.update(1 / 60, m, me, me.heading);
        over = cam.bank(own, false);
        cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
      }
      const held = { shape: 844 / 390, fov: 62 };
      const size = (far: number): number => 1 / (2 * far * Math.tan((31 * cam.lens * Math.PI) / 180));
      const you = drawn(cam, me, me, 0.9, held);
      const them = drawn(cam, me, foe, 0.9, held);
      const looks = over + cam.roll;
      const wing = Math.max(1.1, Math.abs(Math.sin(looks)) * WINGTIPS[mine][0]);
      return { m, cam, me, over, looks, low: you.y + wing * size(you.far), high: them.y - WINGTIPS.raven[0] * size(them.far) };
    };

    it("goes over with it, so it looks as far over on the picture as it is in the air, and not level", () => {
      for (const mine of ["eagle", "raven", "flyfish"])
        for (const way of [1, -1]) {
          const { cam, over, looks } = turn(mine, -0.57 * way, { rate: 2.2 * way });
          expect(cam.roll * way, `${mine}, ${way}`).toBeGreaterThan(0.35);
          expect(looks, `${mine}, ${way}`).toBeCloseTo(-0.57 * way, 2);
          expect(over * way, `${mine}, ${way}`).toBeLessThan(-0.9);
        }
    });

    it("up to a point: no wing goes edge-on for it, and one that's further over by itself is drawn just as far over as ever", () => {
      for (const way of [1, -1]) {
        expect(turn("raven", -1.05 * way, { rate: 2.2 * way }).looks * -way).toBeCloseTo(DOGCAM.bankMost, 2);
        // The bomber, over onto its belly turret too.
        expect(turn("bat", -1.35 * way, { rate: 2.2 * way }).over * -way).toBeCloseTo(1.35, 2);
      }
    });

    it("is drawn as it ever was with no such lean in the picture: flying straight, down the bomber's scope, in a stunt, and with Reduce motion", () => {
      const all = [-1.2, -0.3, 0, 0.8];
      const now = (cam: DogCam, shown?: number): number[] => all.map((own) => cam.bank(own, false, shown));
      expect(now(new DogCam())).toEqual(all);
      const { m, cam, me } = turn("eagle", -0.57);
      expect(now(cam, 0)).toEqual(all);
      // Out of that turn into a barrel roll: your plane spins round as it always has.
      for (let t = 0.02; t < 0.3; t += 1 / 60) {
        me.rollT = tune.rollTime - t;
        me.rollDir = 1;
        cam.update(1 / 60, m, me, (me.heading += 2.2 / 60));
      }
      for (const [i, over] of now(cam).entries()) expect(over).toBeCloseTo(all[i], 1);
      cam.reset();
      expect(now(cam)).toEqual(all);
    });

    it("and it's whole at the bottom of the picture, its lower wing and all", () => {
      for (const [mine, own] of [["eagle", 0.57], ["raven", 0.7], ["bat", 1.07]] as const)
        for (const way of [1, -1])
          for (const gap of [6, 9, 12]) for (const up of [2, 3.5, 5]) expect(turn(mine, -own * way, { rate: 2.2 * way, gap, up }).low, `${mine}, ${way}, ${gap} m behind them, ${up} m under`).toBeLessThan(1);
    });

    it("with a rival so high over you that you don't both fit, it stands back: you're both whole, they're off the words, and it still leans", () => {
      for (const [mine, up, gap] of [["bat", 8, 5], ["bat", 8, 7], ["bat", 8, 9], ["eagle", 4, 9], ["raven", 4, 9]] as const)
        for (const round of [0.3, 0.9, 1.4])
          for (const rate of [0, 2, -2]) {
            const at = `${mine}, one ${up} m up and ${gap} m off, ${round} round, turning ${rate}`;
            const { cam, low, high } = turn(mine, -rate * 0.26, { rate, gap, up, round, faces: Math.PI });
            expect(high, at).toBeGreaterThan(0.2);
            expect(low, at).toBeLessThan(1.005);
            if (rate) expect(cam.roll * Math.sign(rate), at).toBeGreaterThan(0.35);
          }
    });
  });

  it("looks down in time for a rival dropping past you, so they go by over your head and not behind it", () => {
    for (const mine of ["eagle", "raven", "bat"])
      for (const gap of [6, 8, 10]) {
        const { m, me, foe } = meet({ y: 3, z: gap, ride: "raven" }, mine);
        const cam = new DogCam();
        let least = Infinity;
        for (let t = 0; t < 3; t += 1 / 60) {
          after(me, foe);
          foe.y = 14 + (t < 2 ? 3 : Math.max(-0.5, 3 - 7 * (t - 2)));
          cam.update(1 / 60, m, me, 0);
          if (t > 1.9) least = Math.min(least, apart(cam, me, foe));
        }
        expect(least, `${mine}, ${gap} m ahead`).toBeGreaterThan(1.2);
      }
  });

  describe("with a rival coming at you", () => {
    /** One `off` meters out and `up` over you, facing you from `round` to your left (rad), as the view settles on them. */
    const coming = (off: number, { up = 2.5, round = 0.4, held = SIDEWAYS, mine = "bat" } = {}) => {
      const { m, me, foe } = meet({ x: Math.sin(round) * off, y: up, z: Math.cos(round) * off, h: round + Math.PI, ride: "raven" }, mine);
      after(me, foe);
      const cam = new DogCam();
      cam.shape = held.shape;
      for (let i = 0; i < 180; i++) {
        cam.update(1 / 60, m, me, 0);
        cam.place(me.x, me.y, me.z, cam.yaw, 1);
      }
      const half = (r: number, far: number): number => r / (2 * far * Math.tan((held.fov * cam.lens * Math.PI) / 360));
      const them = seen(cam, me, foe, 0.9, held);
      const you = seen(cam, me, me, 0.9, held);
      return { m, cam, me, foe, them, you, tall: 2 * half(1.1, them.far), wing: half(2.2, you.far), body: half(1.1, them.far) };
    };

    it("closes in, so they start small and are at their biggest as they go by", () => {
      for (const round of [0, 0.4, -0.8]) {
        const far = coming(16, { round });
        const near = coming(5, { round });
        expect(far.cam.lens, `from ${round}`).toBeGreaterThan(0.97);
        expect(near.tall / far.tall, `from ${round}`).toBeGreaterThan(2);
        expect(near.tall, `from ${round}`).toBeGreaterThan(0.19);
        expect(near.cam.rush).toBeGreaterThan(0.8);
      }
    });

    it("has all of you both in the picture the whole way, however you hold the phone", () => {
      for (const held of [SIDEWAYS, UPRIGHT]) {
        for (const round of [0, 0.4, -0.8, 1.5]) {
          for (const up of [0.5, 2.5, 5, 7.5]) {
            for (const off of [14, 11, 8, 6, 4]) {
              const { them, you, wing, body } = coming(off, { up, round, held });
              const at = `${off} m off at ${round}, ${up} m up, ${held === UPRIGHT ? "upright" : "sideways"}`;
              expect(you.y + wing, `your lower wing, ${at}`).toBeLessThan(1);
              expect(them.y - body, `the top of them, ${at}`).toBeGreaterThan(0);
              expect(Math.abs(them.x - 0.5) + body / held.shape, `the side of them, ${at}`).toBeLessThan(0.5);
            }
          }
        }
      }
    });

    it("doesn't close in on one well round to your side with the phone upright, or they'd be off the edge of it", () => {
      for (const off of [10, 8, 6]) {
        const { them, body } = coming(off, { round: 1.8, held: UPRIGHT });
        expect(Math.abs(them.x - 0.5) + body / UPRIGHT.shape, `${off} m off`).toBeLessThan(0.5);
      }
    });

    it("opens up again once they've gone by, or under you", () => {
      const { m, cam, me, foe } = coming(5);
      expect(cam.lens).toBeLessThan(0.8);
      foe.heading = 0.4;
      for (let i = 0; i < 60; i++) cam.update(1 / 60, m, me, 0);
      expect(cam.lens).toBeGreaterThan(0.97);
      expect(coming(5, { up: -2.4 }).cam.lens).toBeGreaterThan(0.97);
    });

    it("whatever you fly", () => {
      for (const mine of ["eagle", "raven", "flyfish", "parrot"]) {
        const far = coming(16, { mine });
        const near = coming(5, { mine });
        expect(near.cam.rush, mine).toBeGreaterThan(0.8);
        expect(near.tall / far.tall, mine).toBeGreaterThan(1.9);
      }
    });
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

describe("the words along the top of the picture", () => {
  const NO = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Phones held sideways and upright, and the angle the view takes in on each at its narrowest in the air (see resize and runFov in main.ts). */
  const PHONES = [[568, 320, 65], [667, 375, 65], [844, 390, 61], [932, 430, 61], [320, 568, 69], [390, 844, 69]] as const;
  const SCREENS = PHONES.flatMap(([w, h, fov]) =>
    [false, true].map((conquest) => {
      const boxes = viewBoxes({ w, h, inset: NO, split: h > w ? dsLayout(w, h, NO) : null, conquest, hearts: 3, leftHanded: false });
      return { name: `${w}x${h}${conquest ? " in Conquest" : ""}`, boxes, held: { shape: boxes.view.w / boxes.view.h, fov } };
    }),
  );
  type Screen = (typeof SCREENS)[number];

  /** Where a flyer stands on that screen, wings and all, in its pixels. */
  const boxOn = (at: Screen, cam: DogCam, me: P, o: P) => {
    const v = at.boxes.view;
    const s = seen(cam, me, o, 0.9, at.held);
    return flyerBox(o, v.x + s.x * v.w, v.y + s.y * v.h, v.h / (2 * s.far * Math.tan((at.held.fov * cam.lens * Math.PI) / 360)));
  };
  /** The words over that screen's view: the message (between the two screens, upright), the score and the zones. */
  const words = (at: Screen) => [at.boxes.line, at.boxes.score, at.boxes.zones].filter((q) => !!q);
  /** The view of a rival `gap` meters ahead and `up` over you, once it has settled. */
  const chase = (at: Screen, gap: number, up: number, ride = "raven") => {
    const { m, me, foe } = meet({ y: up, z: gap, ride });
    after(me, foe);
    const cam = new DogCam();
    cam.brim = brimOf(at.boxes);
    for (let t = 0; t < 3; t += 1 / 60) cam.update(1 / 60, m, me, me.heading);
    return { m, me, foe, cam };
  };

  it("never stand on the rival you're after, on any phone, held sideways or upright, and all of you stays in the picture", () => {
    for (const ride of ["raven", "eagle", "flyfish"])
      for (const at of SCREENS)
        for (const gap of [5, 7, 10, 14, 20])
          for (const up of [0, 1, 2, 3, 4, 5]) {
            const { me, foe, cam } = chase(at, gap, up, ride);
            const where = `${ride}, ${at.name}, ${gap} m ahead, ${up} m up`;
            const them = boxOn(at, cam, me, foe);
            for (const q of words(at)) expect(overlaps(them, q), where).toBe(false);
            const mine = seen(cam, me, me, 0.9, at.held);
            expect(mine.y + 1 / (2 * mine.far * Math.tan((at.held.fov * cam.lens * Math.PI) / 360)), where).toBeLessThan(1.01);
          }
  });

  it("which takes up as much room as its wings reach", () => {
    const wide = (ride: string): number => {
      const { foe } = meet({ z: 9, ride });
      const box = flyerBox(foe, 100, 100, 10);
      expect(box.x + box.w / 2).toBeCloseTo(100);
      // Banked right over, a wing points up.
      expect(100 - box.y).toBeCloseTo(box.w / 2);
      return box.w / 20;
    };
    expect(wide("eagle")).toBeCloseTo(WINGTIPS.eagle[0]);
    expect(wide("raven")).toBeCloseTo(WINGTIPS.raven[0]);
    // (A helicopter has no wingtips, but a rotor.)
    expect(wide("parrot")).toBeGreaterThan(1.7);
  });

  it("nor as they loop up over you", () => {
    for (const at of SCREENS) {
      const { m, me, foe, cam } = chase(at, 7, 2.8);
      for (let t = 0; t < 0.45; t += 1 / 60) {
        const u = t / tune.loopTime;
        foe.y = me.y + 2.8 + 5 * Math.sin(Math.PI * u);
        foe.z = 7 - 6 * u;
        cam.update(1 / 60, m, me, me.heading);
        const them = boxOn(at, cam, me, foe);
        for (const q of words(at)) expect(overlaps(them, q), `${at.name}, ${t.toFixed(2)} s in`).toBe(false);
      }
    }
  });

  it("and it leaves more room over one who's climbing, as the picture trails it by a moment", () => {
    const at = SCREENS[4];
    const over = (c: ReturnType<typeof chase>): number => (boxOn(at, c.cam, c.me, c.foe).y - at.boxes.view.y) / at.boxes.view.h;
    const level = chase(at, 9, 3);
    const climbs = chase(at, 9, 0);
    for (let t = 0; t < 0.375; t += 1 / 60) {
      climbs.foe.y = climbs.me.y + 8 * Math.min(0.375, t + 1 / 60);
      climbs.cam.update(1 / 60, climbs.m, climbs.me, climbs.me.heading);
    }
    expect(climbs.foe.y - climbs.me.y).toBeCloseTo(3);
    expect(over(climbs)).toBeGreaterThan(over(level) + 0.02);
  });

  it("nor does the marker, whatever it points at, and it isn't drawn for the one you're after", () => {
    const flag: Goal = { kind: "steal", x: 0, z: 40, dist: 40, label: "FLAG", color: "#fff", ref: -1, flag: 0 };
    for (const at of SCREENS)
      for (const gap of [5, 7, 10, 14, 20])
        for (const up of [0, 1, 2, 3, 4, 5]) {
          const { me, foe, cam } = chase(at, gap, up);
          const them = boxOn(at, cam, me, foe);
          const near = { id: foe.id, dist: gap, box: them };
          const v = at.boxes.view;
          const top = Math.max(...words(at).filter((q) => overlaps(q, v)).map((q) => q.y + q.h)) + 5;
          const s = seen(cam, me, foe, 0.9, at.held);
          const spot = markerBand(s.x * 2 - 1, 1 - s.y * 2, false, 0, { left: v.x, top: v.y, width: v.w, height: v.h }, { top, half: 44, tall: 10 });
          const chip = { x: spot.x - 44, y: spot.y - 10, w: 88, h: 20 };
          expect(stepsAside({ ...flag, kind: "rival", dist: gap, ref: foe.id }, chip, near)).toBe(true);
          expect(stepsAside(flag, chip, near) || !overlaps(chip, them), `${at.name}, ${gap} m ahead, ${up} m up`).toBe(true);
        }
  });
});

describe("the thumb buttons", () => {
  const NO = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Each phone, the angle its view takes in at its narrowest in the air, and which hand is on the buttons. */
  const PHONES = [[568, 320, 65], [667, 375, 65], [844, 390, 61], [932, 430, 61], [320, 568, 69], [390, 844, 69]] as const;
  const SCREENS = PHONES.flatMap(([w, h, fov]) => [false, true].map((leftHanded) => ({ w, h, fov, leftHanded, name: `${w}x${h}${leftHanded ? ", left-handed" : ""}` })));
  /** The buttons up: none to spare, then with an item held and a teammate in reach, then with a flag as well. */
  const HANDS = { empty: (def: AnimalDef) => restingThumbs(def, false), full: (def: AnimalDef) => allThumbs(def, { conquest: false, flag: false }), flag: (def: AnimalDef) => allThumbs(def, { conquest: false, flag: true }) };

  /** That phone in the hands of someone flying `mine`: its view, its words and its buttons. (Upright they're all under the view.) */
  const phone = ({ w, h, fov, leftHanded }: (typeof SCREENS)[number], mine: string, hands: keyof typeof HANDS = "empty", big = false) => {
    const at = (list: Thumb[]): Rect[] => (h > w ? [] : Object.values(thumbBoxes(ANIMALS[mine], list, { w, h, inset: NO, leftHanded, big })));
    const buttons = at(HANDS[hands](ANIMALS[mine]));
    const boxes = viewBoxes({ w, h, inset: NO, split: h > w ? dsLayout(w, h, NO) : null, conquest: false, hearts: 3, leftHanded, buttons: at(HANDS[hands === "flag" ? "flag" : "full"](ANIMALS[mine])) });
    return { boxes, buttons, leftHanded, held: { shape: boxes.view.w / boxes.view.h, fov } };
  };

  /** The view on it with the match running: `move` puts you both where you are `t` seconds in. */
  const film = (on: ReturnType<typeof phone>, m: Match, me: P, secs: number, move: (t: number) => void = () => {}): DogCam => {
    const cam = new DogCam();
    cam.brim = brimOf(on.boxes);
    cam.thumbs = thumbsOf(on.boxes.view, on.buttons);
    cam.shape = on.held.shape;
    for (let t = 0; t < secs; t += 1 / 60) {
      move(t);
      cam.update(1 / 60, m, me, me.heading, on.leftHanded);
      cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
    }
    return cam;
  };

  /** How many pixels the outline of `o` stands clear of the nearest button by. Below 0 it's behind one. */
  const clearOf = (on: ReturnType<typeof phone>, cam: DogCam, me: P, o: P): { clear: number; x: number; size: number } => {
    const v = on.boxes.view;
    const s = drawn(cam, me, o, 0.9, on.held);
    const [x, y] = [v.x + s.x * v.w, v.y + s.y * v.h];
    const size = ((o.def.highFlyer ? DOGCAM.halfWide : DOGCAM.half) * v.h) / (2 * s.far * Math.tan((on.held.fov * cam.lens * Math.PI) / 360));
    return { clear: Math.min(...on.buttons.map((b) => Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2) - b.w / 2)) - size, x: (x - v.x) / v.w, size: size / v.w };
  };

  it.each([false, true])("never hide you with someone on your tail, on any phone, whichever hand they're under and however many are up (big ones: %s)", (big) => {
    for (const mine of ["bat", "eagle", "raven"])
      for (const screen of SCREENS)
        for (const hands of ["empty", "full", "flag"] as const)
          for (const z of [-5, -7, -9, -11])
            for (const x of [-1.5, 0, 1.5]) {
              const on = phone(screen, mine, hands, big);
              const { m, me, foe } = meet({ x, y: 0.8, z, ride: "raven" }, mine);
              const cam = film(on, m, me, 3);
              const at = `${mine}, ${screen.name}, ${hands}, a Raven ${-z} m behind, ${x} m across`;
              // (With the big ones on the smallest phone, all of them up, it may just touch: by less than a tenth of you.)
              const you = clearOf(on, cam, me, me);
              expect(you.clear, at).toBeGreaterThan(big ? -0.1 * you.size * on.boxes.view.w : 0);
              // And they're whole in the picture, on its other side where there are buttons over it.
              const them = clearOf(on, cam, me, foe);
              const across = screen.leftHanded ? 1 - them.x : them.x;
              expect(across - them.size, `${at}: them`).toBeGreaterThan(0.06);
              if (on.buttons.length) expect(across, `${at}: them`).toBeLessThan(0.65);
              else expect(across + them.size, `${at}: them`).toBeLessThan(0.94);
            }
  });

  it("and the picture is the other way round for the other hand", () => {
    for (const [w, h, fov] of PHONES)
      for (const x of [-1.5, 0, 1.5]) {
        const [right, left] = [false, true].map((leftHanded) => {
          const on = phone({ w, h, fov, leftHanded, name: "" }, "bat");
          const { m, me, foe } = meet({ x: leftHanded ? -x : x, y: 0.8, z: -5, ride: "raven" }, "bat");
          const cam = film(on, m, me, 3);
          return [clearOf(on, cam, me, me).x, clearOf(on, cam, me, foe).x];
        });
        expect(left[0], `you, ${w}x${h}`).toBeCloseTo(1 - right[0], 3);
        expect(left[1], `them, ${w}x${h}`).toBeCloseTo(1 - right[1], 3);
      }
  });

  /** Whether the words along the top would stand on `o` as it's drawn, its wings reaching `tips` of their length up and out. */
  const under = (on: ReturnType<typeof phone>, cam: DogCam, me: P, o: P, tips = 1): boolean => {
    const v = on.boxes.view;
    const s = drawn(cam, me, o, 0.9, on.held);
    const m = v.h / (2 * s.far * Math.tan((on.held.fov * cam.lens * Math.PI) / 360));
    const box = flyerBox(o, v.x + s.x * v.w, v.y + s.y * v.h, m * tips);
    return [on.boxes.line, on.boxes.score].some((q) => overlaps(q, v) && overlaps(q, box));
  };

  it("and with someone on your tail the words along the top stand on neither of you", () => {
    for (const mine of ["bat", "eagle", "raven", "flyfish"])
      for (const ride of ["raven", "eagle"])
        for (const screen of SCREENS.filter((q) => !q.leftHanded))
          for (const z of [-6, -8, -10])
            for (const y of [-0.5, 1, 2.5]) {
              const on = phone(screen, mine, "full");
              const { m, me, foe } = meet({ x: 0.5, y, z, ride }, mine);
              const cam = film(on, m, me, 3);
              const at = `${mine}, ${screen.name}, ${ride} ${-z} m behind, ${y} m up`;
              expect(under(on, cam, me, me, 0.75), `${at}: you`).toBe(false);
              expect(under(on, cam, me, foe, 0.75), `${at}: them`).toBe(false);
            }
  });

  it("nor in a hard turn after a rival, who stays clear of the buttons and the words too, with the picture leaning", () => {
    for (const mine of ["raven", "eagle", "bat"])
      for (const screen of SCREENS)
        for (const rate of [2.2, -2.2])
          for (const gap of [7, 11])
            for (const inside of [0, 0.3]) {
              const on = phone(screen, mine, "flag");
              const { m, me, foe } = meet({ y: 2.8, z: gap, ride: "raven" }, mine);
              const cam = film(on, m, me, 3, (t) => {
                me.heading = rate * t;
                const to = me.heading + inside * Math.sign(rate);
                Object.assign(me, { engageId: foe.id, engageT: 4 });
                Object.assign(foe, { x: gap * Math.sin(to), z: gap * Math.cos(to), heading: to + 0.3 * Math.sign(rate) });
              });
              const at = `${mine}, ${screen.name}, turning ${rate}, a Raven ${gap} m ahead, ${inside} round`;
              expect(cam.roll * Math.sign(rate), at).toBeGreaterThan(0.2);
              expect(clearOf(on, cam, me, me).clear, `${at}: you`).toBeGreaterThan(0);
              expect(clearOf(on, cam, me, foe).clear, `${at}: them`).toBeGreaterThan(0);
              expect(under(on, cam, me, foe), `${at}: them`).toBe(false);
              const you = drawn(cam, me, me, 0.9, on.held);
              expect(you.y + 1.1 / (2 * you.far * Math.tan((on.held.fov * cam.lens * Math.PI) / 360)), `${at}: you, whole`).toBeLessThan(1.01);
            }
  });
});

describe("beside the words along the top", () => {
  it("it's clear up to the edge: the view leans on into a turn after someone out at the side, and they stay whole in it, off the words", () => {
    for (const [w, h, fov] of [[844, 390, 61], [932, 430, 61]])
      for (const mine of ["raven", "eagle"])
        for (const way of [1, -1])
          for (const gap of [7, 8]) {
            const boxes = viewBoxes({ w, h, inset: { top: 0, right: 0, bottom: 0, left: 0 }, split: null, conquest: false, hearts: 3, leftHanded: false, buttons: [] });
            const { m, me, foe } = meet({ y: 2, z: gap, ride: "raven" }, mine);
            const cam = new DogCam();
            Object.assign(cam, { brim: brimOf(boxes), brimWide: brimWide(boxes), shape: w / h });
            for (let t = 0; t < 3; t += 1 / 60) {
              me.heading = 2.2 * way * t;
              const to = me.heading + 2 * way;
              after(me, foe);
              Object.assign(foe, { x: gap * Math.sin(to), z: gap * Math.cos(to), heading: to + way });
              cam.update(1 / 60, m, me, me.heading);
              cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
            }
            const at = `${w}x${h}, ${mine}, turning ${way}, a Raven ${gap} m off`;
            const s = drawn(cam, me, foe, 0.9, { shape: w / h, fov });
            const box = flyerBox(foe, s.x * w, s.y * h, h / (2 * s.far * Math.tan((fov * cam.lens * Math.PI) / 360)));
            expect(cam.roll * way, at).toBeGreaterThan(0.3);
            expect(box.y, at).toBeGreaterThan(0);
            expect([boxes.line, boxes.score].some((q) => overlaps(q, box)), at).toBe(false);
          }
  });
});

describe("how smoothly the picture moves", () => {
  it("doesn't jump as a rival lands back on your tail, or is gone from it, with their missile still after you", () => {
    for (const mine of ["raven", "flyfish", "bat"])
      for (const y of [-1, 1.5, 4.7])
        for (const z of [-5, -8.6, -12]) {
          const { m, me, foe } = meet({ x: 0.5, y, z, ride: "raven" }, mine);
          const cam = new DogCam();
          cam.brim = 0.23;
          m.missileLock = true;
          let last: number | undefined;
          for (let t = 0; t < 12; t += 1 / 60) {
            // There for 3 s, gone for 5, back for 4.
            foe.out = t > 3 && t < 8 ? 5 : 0;
            cam.update(1 / 60, m, me, me.heading);
            cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
            const now = Math.atan2(cam.at.y - cam.eye.y, Math.hypot(cam.at.x - cam.eye.x, cam.at.z - cam.eye.z));
            // (Once it's all the way in: until then there's little of it.)
            if (last !== undefined && t > 1) expect(Math.abs(now - last), `${mine}, ${-z} m behind, ${y} m up, ${t.toFixed(2)} s`).toBeLessThan(0.05);
            last = now;
          }
        }
  });

  it("levels at once with Reduce motion, back to the usual lens and the middle of the picture", () => {
    const { m, me, foe } = meet({ y: 1, z: -5, ride: "raven" });
    /** Two seconds of a hard turn with one on your tail: every frame of the view, and how far over you're drawn. */
    const fly = (cam: DogCam): number[][] =>
      Array.from({ length: 120 }, (_, i) => {
        me.heading = (2.2 * i) / 60;
        Object.assign(foe, { x: -5 * Math.sin(me.heading), z: -5 * Math.cos(me.heading), heading: me.heading });
        cam.update(1 / 60, m, me, me.heading);
        const over = cam.bank(-0.57, false);
        cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
        return [cam.eye.x, cam.eye.y, cam.eye.z, cam.at.x, cam.at.y, cam.at.z, cam.lens, cam.roll, over];
      });
    const cam = new DogCam();
    cam.thumbs = [{ x: 0.6, y: -0.1, r: 0.3 }];
    const first = fly(cam);
    expect(cam.roll).toBeGreaterThan(0.2);
    expect(cam.k).toBeGreaterThan(0.9);
    cam.reset();
    expect([cam.k, cam.roll, cam.yaw, cam.lens, cam.rush, cam.chase, cam.bank(-0.57, false)]).toEqual([0, 0, 0, 1, 0, 0, -0.57]);
    // And nothing is left over from before: the next fight looks just like the first one, from its first frame.
    expect(fly(cam)).toEqual(first);
  });
});

describe("a rival who cloaks", () => {
  /** The picture for 4 s from the moment they do, with them flying off `way` (rad) from there. */
  const film = (mine: string, hunting: boolean, way: number): number[][] => {
    const { m, me, foe } = meet(hunting ? { y: 2.8, z: 9, ride: "eagle" } : { y: 1, z: -10, ride: "eagle" }, mine);
    if (hunting) after(me, foe);
    const cam = settle(m, me, 2);
    cam.brim = 0.2;
    expect(cam.k).toBeGreaterThan(0.9);
    foe.quietT = STEALTH.cloakAfter;
    const shots: number[][] = [];
    for (let t = 0; t < 4; t += 1 / 60) {
      Object.assign(foe, { x: foe.x + Math.sin(way) * 0.25, y: foe.y + way * 0.05, z: foe.z + Math.cos(way) * 0.25, heading: way });
      cam.update(1 / 60, m, me, me.heading);
      cam.place(me.x, me.y, me.z, me.heading + cam.yaw, 1);
      shots.push([cam.k, cam.lens, cam.chase, cam.roll, cam.eye.x, cam.eye.y, cam.eye.z, cam.at.x, cam.at.y, cam.at.z]);
    }
    return shots;
  };

  it("is let go at once, whichever of you was after the other: the picture is the same wherever they go, and eases back to the usual one", () => {
    for (const mine of ["raven", "flyfish", "eagle", "bat", "axolotl"])
      for (const hunting of [false, true]) {
        const left = film(mine, hunting, 1);
        expect(left, `${mine}, ${hunting ? "after them" : "with them on its tail"}`).toEqual(film(mine, hunting, -1));
        expect(left[left.length - 1][0]).toBeLessThan(0.05);
      }
  });
});

describe("a shot going by the lens", () => {
  const lens = { x: 0, y: 5, z: 0 };
  /** How thick a shot flying along +z looks, for its real thickness, with its head `off` to the side of the lens and `z` ahead of it, and its tail `long` behind. */
  const looks = (off: number, z: number, long: number): number => {
    let near = Infinity;
    for (let back = 0; back <= long; back += 0.05) near = Math.min(near, Math.hypot(off, z - back));
    return slimShot(lens, off, 5, z, 0, 0, 46, long) / near;
  };

  it("is drawn as it always was from `slim` meters off", () => {
    expect(slimShot(lens, DOGCAM.slim + 0.01, 5, 3, 0, 0, 46, 5)).toBe(1);
    expect(slimShot(lens, 0, 5, DOGCAM.slim + 5.01, 0, 0, 46, 5)).toBe(1);
  });

  it("gets thinner the closer it comes, by any part of it, so it's a streak and never a slab over the picture", () => {
    for (const long of [0, 4.6, 6])
      for (const off of [0.3, 0.6, 1, 2, 3, 5]) {
        // It never looks thicker than it does from there, and the closer it comes the thinner it looks.
        for (let z = -10; z < 20; z += 0.25) expect(looks(off, z, long)).toBeLessThan(1.05 / DOGCAM.slim);
        expect(looks(off, long / 2, long)).toBeLessThan(looks(off + 1, long / 2, long));
      }
  });

  it("still has some thickness when it goes right through the lens", () => {
    expect(slimShot(lens, 0, 5, 2, 0, 0, 46, 5)).toBeGreaterThan(0);
    expect(slimShot(lens, 0, 5, 0, 0, 0, 0, 0)).toBeGreaterThan(0);
  });
});

describe("a rival making an attack run at you", () => {
  /**
   * You flying straight on at 12 m/s, and a Raven coming at you from 30 m ahead, `round` to your left, at 17 m/s, on a line that goes
   * `wide` meters by you to your left and `up` over you. You aren't firing at it. Gives the picture every 60th of a second till it's well gone.
   */
  const dive = ({ round = 0, wide = 3.5, up = 2, held = SIDEWAYS, mine = "bat", still = false, turn = 0 } = {}) => {
    const { m, me, foe } = meet({ z: 30, ride: "raven" }, mine);
    const way = round + Math.PI;
    const cam = new DogCam();
    cam.shape = held.shape;
    const film: { them: ReturnType<typeof seen>; you: ReturnType<typeof seen>; width: number; wing: number; gap: number; k: number; facing: number; braced: number; lens: number }[] = [];
    Object.assign(me, { heading: 0, speed: 12 });
    Object.assign(foe, { heading: way, speed: 17 });
    // Where they'd go by, and back along their way from there.
    const from = { x: Math.sin(round) * 30 + Math.cos(round) * wide, z: Math.cos(round) * 30 - Math.sin(round) * wide };
    for (let i = 0; i < 150; i++) {
      const t = i / 60;
      me.heading = turn * Math.max(0, t - 0.6);
      me.x += (Math.sin(me.heading) * 12) / 60;
      me.z += (Math.cos(me.heading) * 12) / 60;
      Object.assign(foe, { x: from.x + Math.sin(way) * 17 * t, y: 14 + up, z: 12 * Math.min(t, 1) + from.z + Math.cos(way) * 17 * t });
      if (still) cam.reset();
      else cam.update(1 / 60, m, me, me.heading);
      const them = seen(cam, me, foe, 0.9, held);
      const you = seen(cam, me, me, 0.9, held);
      const share = (r: number, far: number): number => r / (far * Math.tan((held.fov * cam.lens * Math.PI) / 360) * held.shape);
      const gap = Math.hypot(foe.x - cam.eye.x, foe.y + 0.9 - cam.eye.y, foe.z - cam.eye.z);
      film.push({ them, you, width: share(WINGTIPS.raven[0], them.far), wing: (2.2 * held.shape * share(1, you.far)) / 2, gap, k: cam.k, facing: me.heading + cam.yaw, braced: cam.braced, lens: cam.lens });
    }
    return { film, cam, m, me, foe, shown: film.filter((f) => f.them.ahead && Math.abs(f.them.x - 0.5) < 0.5 && Math.abs(f.them.y - 0.5) < 0.5) };
  };

  it("is whoever has their nose on you and is closing fast, near enough, in the air", () => {
    const { m, me, foe } = meet({ z: 24, h: Math.PI, ride: "raven" });
    Object.assign(me, { speed: 10 });
    Object.assign(foe, { speed: 17 });
    expect(raider(m, me)).toBe(foe);
    const but = (change: object): P | undefined => {
      const was = { ...foe };
      Object.assign(foe, change);
      const got = raider(m, me);
      Object.assign(foe, was);
      return got;
    };
    expect(but({ heading: Math.PI + 1.2 }), "nose elsewhere").toBeUndefined();
    expect(but({ z: 40 }), "too far off").toBeUndefined();
    expect(but({ out: 3 }), "out").toBeUndefined();
    expect(but({ stun: 1 }), "stunned").toBeUndefined();
    expect(but({ speed: -10 }), "not closing").toBeUndefined();
    expect(but({ team: me.team }), "on your side").toBeUndefined();
    expect(but({ z: -20, heading: 0 }), "on your tail, which has a view of its own").toBeUndefined();
  });

  it("brings the view in at once, without you firing at them", () => {
    for (const round of [0, 0.5, -0.8]) {
      const { film } = dive({ round });
      expect(film[30].k, `from ${round}`).toBeGreaterThan(0.9);
      expect(film[30].braced, `from ${round}`).toBeGreaterThan(0.7);
    }
  });

  it("but not one who's only flying by, wide of you", () => {
    for (const wide of [14, -14, 18]) for (const f of dive({ wide }).film.slice(0, 40)) expect(f.k, `${wide} m wide`).toBe(0);
  });

  it("they loom up from a speck and tear by the lens, a third of the picture wide or more, on either side and whatever you fly", () => {
    for (const mine of ["bat", "eagle", "raven"])
      for (const wide of [3.5, -3.5, 5, -5])
        for (const up of [0.5, 2, 3.5]) {
          const at = `${mine}, ${wide} m wide, ${up} m up`;
          const { film, shown } = dive({ wide, up, mine });
          expect(film[3].width, at).toBeLessThan(0.09);
          expect(Math.max(...shown.map((f) => f.width)), at).toBeGreaterThan(1 / 3);
          // Near, and never through it.
          const nearest = Math.min(...film.map((f) => f.gap));
          expect(nearest, at).toBeGreaterThan(1.8);
          expect(nearest, at).toBeLessThan(6);
        }
  });

  it("and it holds still for that, where it would have turned with them", () => {
    const { film } = dive({ wide: 4 });
    const by = film.findIndex((f) => !f.them.ahead);
    expect(by).toBeGreaterThan(20);
    const swung = Math.abs(film[by].facing - film[by - 20].facing);
    expect(swung).toBeLessThan(0.15);
  });

  it("with all of you in the picture the whole time, however you hold the phone and whichever way you turn", () => {
    for (const held of [SIDEWAYS, UPRIGHT])
      for (const turn of [0, 1.5, -1.5])
        for (const wide of [3.5, -4.5]) {
          const at = `${held === UPRIGHT ? "upright" : "sideways"}, turning ${turn}, ${wide} m wide`;
          for (const f of dive({ held, turn, wide }).film) {
            expect(f.you.y + f.wing, at).toBeLessThan(1.02);
            expect(f.you.y - f.wing, at).toBeGreaterThan(0);
            expect(Math.abs(f.you.x - 0.5) + f.wing / held.shape, at).toBeLessThan(0.5);
          }
        }
  });

  it("then goes back to looking where you fly, and lets go", () => {
    const { film, cam, m, me, foe } = dive();
    expect(Math.abs(film[149].facing)).toBeLessThan(0.2);
    foe.out = 9;
    for (let i = 0; i < 360; i++) cam.update(1 / 60, m, me, me.heading);
    expect(cam.braced).toBeLessThan(0.02);
    expect(cam.k).toBeLessThan(0.02);
  });

  it("has none of this with Reduce motion, nor anything left over from one", () => {
    for (const f of dive({ still: true }).film) expect([f.k, f.braced, f.lens]).toEqual([0, 0, 1]);
    const { cam } = dive();
    cam.reset();
    expect([cam.k, cam.braced, cam.yaw, cam.roll, cam.raider]).toEqual([0, 0, 0, 0, undefined]);
  });
});

describe("a burst or a missile right by the lens", () => {
  it("is no bigger in the picture than from the usual view", () => {
    expect(fitBurst(12, 62)).toBe(1);
    expect(fitBurst(30, 40)).toBe(1);
    for (const [far, fov] of [[8, 62], [8, 40], [5, 62]]) expect(fitBurst(far, fov) / (far * fov)).toBeCloseTo(1 / (12 * 62), 6);
    expect(fitBurst(0.5, 40)).toBe(0.25);
  });
});
