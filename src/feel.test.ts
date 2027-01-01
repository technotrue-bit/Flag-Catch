/**
 * Game feel: the trauma shake, springs and stick curve (feel.ts), the jump's
 * arc and aim assist in the match (sim.ts), and the new input bits online.
 */
import { describe, expect, it } from "vitest";
import { CHASE_FAST, CHASE_REST, chaseRun, chaseTurn, groundRush, Kick, Landing, LENS_CLEAR, LENS_GLSL, LENS_GONE, lensFade, lensGap, noise1, SHAKE_MOVE, shakeAt, sightFade, springTo, stickResponse, surgeStep, wheelDust } from "./feel";
import { InputQueue, InputSender } from "./net/inputs";
import { type Input, type Match, NO_INPUT, STEP, aimTarget, createMatch, step, tune } from "./sim";
import { isWater, surfaceHeight } from "./terrain";

type P = Match["players"][number];

function place(p: P, x: number, z: number): void {
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(x, z);
  p.vy = 0;
  p.speed = 0;
  p.sx = 0;
  p.sz = 0;
  p.kx = 0;
  p.kz = 0;
  p.onSurface = p.def.cls !== "air";
  p.shieldT = 0;
}

/** A match where only you move: everyone else is parked far off and stunned. */
function quiet(animal = "panther"): Match {
  const m = createMatch({ seed: 5, humanAnimal: animal, perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  for (const p of m.players) {
    if (p.id === 0) continue;
    p.cpu = false;
    p.stun = 999;
    place(p, p.team === 0 ? -40 : 40, p.team === 0 ? 55 : -55);
  }
  return m;
}

function flatSpot(): [number, number] {
  for (let z = -50; z <= 50; z += 2) {
    for (let x = -25; x <= 25; x += 2) {
      if (isWater(x, z)) continue;
      const h = surfaceHeight(x, z);
      let flat = true;
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
        if (isWater(x + dx, z + dz) || Math.abs(surfaceHeight(x + dx, z + dz) - h) > 0.3) flat = false;
      }
      if (flat) return [x, z];
    }
  }
  throw new Error("expected a flat dry spot");
}

/** Jump from standing, feeding `input(i)` each step; returns the peak height, the speed on landing and steps in the air. */
function jumpWith(input: (i: number) => Input): { peak: number; landVy: number; air: number } {
  const m = quiet();
  const me = m.players[0];
  const [x, z] = flatSpot();
  place(me, x, z);
  const ground = me.y;
  let peak = 0;
  let landVy = 0;
  let air = 0;
  for (let i = 0; i < 180; i++) {
    const vyBefore = me.vy;
    step(m, input(i), () => NO_INPUT);
    if (i > 0 && !me.onSurface) air++;
    peak = Math.max(peak, me.y - ground);
    if (i > 2 && me.onSurface) {
      landVy = vyBefore;
      break;
    }
  }
  return { peak, landVy, air };
}

describe("trauma shake", () => {
  it("is still at no trauma and grows with trauma squared", () => {
    const zero = shakeAt(0, 1.234);
    expect(Math.abs(zero.x)).toBe(0);
    expect(Math.abs(zero.y)).toBe(0);
    expect(Math.abs(zero.roll)).toBe(0);
    let half = 0;
    let full = 0;
    for (let i = 0; i < 200; i++) {
      half = Math.max(half, Math.abs(shakeAt(0.5, i * 0.013).x));
      full = Math.max(full, Math.abs(shakeAt(1, i * 0.013).x));
    }
    expect(full).toBeLessThanOrEqual(SHAKE_MOVE + 1e-9);
    expect(half / full).toBeCloseTo(0.25, 5);
  });

  it("moves smoothly from frame to frame instead of jumping about", () => {
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const a = shakeAt(1, i / 120).x;
      const b = shakeAt(1, (i + 1) / 120).x;
      worst = Math.max(worst, Math.abs(a - b));
    }
    // At 120 frames a second, a frame's step is a small part of the full swing.
    expect(worst).toBeLessThan(SHAKE_MOVE * 0.4);
    expect(noise1(3, 1)).toBeCloseTo(noise1(3.0000001, 1), 5);
  });
});

describe("springs", () => {
  it("overshoot a little when underdamped, then settle on the target", () => {
    const s = { x: 0, v: 0 };
    let over = 0;
    for (let i = 0; i < 120; i++) {
      springTo(s, 1, 1 / 60, 70, 0.5);
      over = Math.max(over, s.x);
    }
    expect(over).toBeGreaterThan(1.05);
    expect(over).toBeLessThan(1.4);
    expect(s.x).toBeCloseTo(1, 2);
  });

  it("stay steady through a long frame", () => {
    const s = { x: 1, v: 0 };
    springTo(s, 0, 0.5, 240, 0.32);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(1);
  });

  it("a camera kick pushes away and comes back to rest", () => {
    const k = new Kick();
    k.push(1, 0, 0, 3);
    let far = 0;
    for (let i = 0; i < 90; i++) {
      k.update(1 / 60);
      far = Math.max(far, k.x.x);
    }
    expect(far).toBeGreaterThan(0.05);
    expect(Math.abs(k.x.x)).toBeLessThan(0.01);
    expect(k.y.x).toBe(0);
  });
});

describe("the driving camera", () => {
  it("hangs back standing or high up, and is all the way in flat out on the ground", () => {
    expect(chaseRun(0, 0)).toBe(0);
    expect(chaseRun(-5, 0)).toBe(0);
    expect(chaseRun(14, 0)).toBe(1);
    expect(chaseRun(14, 1)).toBe(1);
    expect(chaseRun(14, 10)).toBe(0);
    expect(CHASE_FAST.back).toBeLessThan(CHASE_REST.back);
    expect(CHASE_FAST.up).toBeLessThan(CHASE_REST.up);
  });

  it("rises in a hard turn either way, and ignores small steering", () => {
    expect(chaseTurn(0.1)).toBe(0);
    expect(chaseTurn(1)).toBe(1);
    expect(chaseTurn(-0.5)).toBeCloseTo(chaseTurn(0.5), 9);
  });

  it("streaks the air only near top speed, and most on Turbo", () => {
    expect(groundRush(8, 15, false)).toBe(0);
    expect(groundRush(15, 15, false)).toBeGreaterThan(0);
    expect(groundRush(15, 15, true)).toBeGreaterThan(groundRush(15, 15, false));
  });
});

describe("Turbo's camera kick", () => {
  it("jumps out fast, settles further back while Turbo lasts, and comes all the way home", () => {
    const s = { x: 0, v: 0 };
    let peak = 0;
    let at = 0;
    for (let i = 0; i < 180; i++) {
      surgeStep(s, 1 / 60, true, i === 0);
      if (s.x > peak) [peak, at] = [s.x, i / 60];
    }
    expect(peak).toBeGreaterThan(0.6);
    expect(peak).toBeLessThan(1.3);
    expect(at).toBeLessThan(0.35);
    expect(s.x).toBeCloseTo(0.25, 2);
    for (let i = 0; i < 180; i++) surgeStep(s, 1 / 60, false, false);
    expect(s.x).toBeCloseTo(0, 2);
  });
});

describe("wheel dust", () => {
  it("is nothing standing, a haze at speed, thick pulling away or turning hard", () => {
    expect(wheelDust(0, 0, 0)).toBe(0);
    const cruise = wheelDust(15, 0, 0);
    expect(cruise).toBeGreaterThan(0.2);
    expect(wheelDust(15, 0, 2.6)).toBeGreaterThan(cruise);
    expect(wheelDust(5, 18, 0)).toBeGreaterThan(wheelDust(5, 0, 0));
    expect(wheelDust(20, 40, -9)).toBeLessThanOrEqual(1);
  });
});

describe("props right up against the lens", () => {
  it("measures the gap to the outside of an upright capsule, below 0 inside it", () => {
    // Level with the middle of a trunk, 5 m off, round a 2 m capsule: 3 m clear.
    expect(lensGap(5, 3, 0, 0, 0, 1, 5, 2)).toBeCloseTo(3, 9);
    // Above its top, the height counts too.
    expect(lensGap(0, 9, 3, 0, 0, 1, 5, 2)).toBeCloseTo(5 - 2, 9);
    // Inside it.
    expect(lensGap(0.5, 3, 0, 0, 0, 1, 5, 2)).toBeLessThan(0);
  });

  it("is gone up close, solid well clear, and fades smoothly between", () => {
    expect(lensFade(-1)).toBe(1);
    expect(lensFade(LENS_GONE)).toBe(1);
    expect(lensFade(LENS_CLEAR)).toBe(0);
    expect(lensFade(LENS_CLEAR + 4)).toBe(0);
    let last = 1;
    for (let g = LENS_GONE; g <= LENS_CLEAR; g += 0.05) {
      const k = lensFade(g);
      expect(k).toBeLessThanOrEqual(last + 1e-12);
      last = k;
    }
  });

  it("starts further out for a bigger prop", () => {
    const gap = LENS_CLEAR * 1.2;
    expect(lensFade(gap)).toBe(0);
    expect(lensFade(gap, 1.8)).toBeGreaterThan(0.1);
  });

  it("gives shaders the same edges", () => {
    expect(LENS_GLSL).toContain(`smoothstep(${LENS_GONE.toFixed(2)} * reach, ${LENS_CLEAR.toFixed(2)} * reach, gap)`);
  });
});

describe("stick response", () => {
  it("keeps no push and a full push, and makes a small push finer", () => {
    expect(stickResponse(0)).toBe(0);
    expect(stickResponse(1)).toBe(1);
    expect(stickResponse(0.4)).toBeLessThan(0.4);
    expect(stickResponse(0.4)).toBeGreaterThan(0.25);
    expect(stickResponse(0.6)).toBeGreaterThan(stickResponse(0.5));
  });
});

describe("the jump's arc", () => {
  const cpu = (i: number): Input => ({ ...NO_INPUT, jump: i === 1 });
  const tap = (i: number): Input => ({ ...NO_INPUT, jump: i === 1, jumpHeld: i === 1 });
  const hold = (i: number): Input => ({ ...NO_INPUT, jump: i >= 1, jumpHeld: i >= 1 });

  it("a full jump still reaches its full height", () => {
    const full = jumpWith(cpu);
    const v = 9.5;
    // At least as high as a plain jump under ordinary gravity (the arc only changes the way down).
    expect(full.peak).toBeGreaterThan(Math.min(v, 9) ** 2 / (2 * tune.gravity) - 0.05);
    expect(jumpWith(hold).peak).toBeGreaterThanOrEqual(full.peak - 0.01);
  });

  it("letting go of Jump early cuts it to a short hop", () => {
    const full = jumpWith(cpu);
    const hop = jumpWith(tap);
    expect(hop.peak).toBeLessThan(full.peak * 0.5);
    expect(hop.peak).toBeGreaterThan(0.3);
  });

  it("hangs at the top, then comes down with weight", () => {
    const m = quiet();
    const me = m.players[0];
    place(me, ...flatSpot());
    let up = 0;
    let down = 0;
    let fastest = 0;
    for (let i = 0; i < 120; i++) {
      step(m, { ...NO_INPUT, jump: i === 0, jumpHeld: false }, () => NO_INPUT);
      if (i > 2 && me.onSurface) break;
      if (Math.abs(me.vy) < tune.apexBand) {
        if (me.vy > 0) up++;
        else down++;
      }
      fastest = Math.min(fastest, me.vy);
    }
    // Longer near the top on the way down than on the way up...
    expect(down).toBeGreaterThan(up + 2);
    // ...and still falling about as fast as it rose by the time it lands, from the heavier fall.
    expect(-fastest).toBeGreaterThan(me.def.jumpSpeed * 0.95);
  });

  it("CPUs, who send no held state, keep the plain arc and are never cut short", () => {
    const once = jumpWith(cpu);
    const twice = jumpWith((i) => ({ ...NO_INPUT, jump: i === 1 || i === 2 }));
    expect(Math.abs(once.peak - twice.peak)).toBeLessThan(0.01);
    const m = quiet();
    const me = m.players[0];
    place(me, ...flatSpot());
    step(m, { ...NO_INPUT, jump: true }, () => NO_INPUT);
    expect(me.jumpArc).toBe(false);
  });

  it("a super jump or a pop keeps plain gravity", () => {
    const m = quiet();
    const me = m.players[0];
    place(me, ...flatSpot());
    step(m, { ...NO_INPUT, jump: true, jumpHeld: true }, () => NO_INPUT);
    expect(me.jumpArc).toBe(true);
    for (let i = 0; i < 120 && !me.onSurface; i++) step(m, NO_INPUT, () => NO_INPUT);
    expect(me.onSurface).toBe(true);
    expect(me.jumpArc).toBe(false);
  });
});

describe("aim assist", () => {
  function setup(angle: number, dist = 10): { m: Match; me: P; foe: P } {
    // (A rider that throws: the panther's pistols aim themselves.)
    const m = quiet("croc");
    const me = m.players[0];
    const [x, z] = flatSpot();
    place(me, x, z);
    me.heading = 0;
    const foe = m.players.find((p) => p.team !== me.team)!;
    place(foe, x + Math.sin(angle) * dist, z + Math.cos(angle) * dist);
    foe.heading = 0;
    foe.stun = 999;
    return { m, me, foe };
  }

  function throwDir(m: Match, aim: boolean): number {
    const before = new Set(m.fires.map((f) => f.id));
    step(m, { ...NO_INPUT, throwPressed: true, aim }, () => NO_INPUT);
    const f = m.fires.find((x) => !before.has(x.id));
    expect(f).toBeDefined();
    return Math.atan2(f!.vx, f!.vz);
  }

  it("bends a throw toward a rival a little off straight ahead", () => {
    const { m, foe, me } = setup(0.15);
    expect(aimTarget(m, me)?.target.id).toBe(foe.id);
    expect(throwDir(m, true)).toBeCloseTo(0.15, 1);
  });

  it("leaves the throw alone when it's off, or the rival is outside the cone", () => {
    const a = setup(0.15);
    expect(throwDir(a.m, false)).toBeCloseTo(0, 5);
    const b = setup(0.6);
    expect(aimTarget(b.m, b.me)).toBeNull();
    expect(throwDir(b.m, true)).toBeCloseTo(0, 5);
  });

  it("never bends toward a teammate or a rival out of range", () => {
    const { m, me, foe } = setup(0.1, tune.aimRange + 3);
    expect(aimTarget(m, me)).toBeNull();
    foe.team = me.team;
    place(foe, me.x + 1, me.z + 8);
    expect(aimTarget(m, me)).toBeNull();
  });
});

describe("online input bits", () => {
  it("send whether Jump is held and aim assist, and treat an older phone as neither", () => {
    const sender = new InputSender();
    const queue = new InputQueue();
    sender.add({ ...NO_INPUT, jump: true, jumpHeld: true, aim: true });
    sender.add({ ...NO_INPUT, jump: false, jumpHeld: false, aim: true });
    queue.push(sender.frames());
    const a = queue.next();
    const b = queue.next();
    expect(a.jumpHeld).toBe(true);
    expect(a.aim).toBe(true);
    expect(b.jumpHeld).toBe(false);
    expect(b.aim).toBe(true);

    const old = new InputQueue();
    old.push([[1, 0, 0, 1, 0, 0, 0, 0, 0, 0]]);
    const c = old.next();
    expect(c.jump).toBe(true);
    expect(c.jumpHeld).toBeUndefined();
    expect(c.aim).toBe(false);
  });
});

describe("timing", () => {
  it("runs at the match's fixed step", () => {
    expect(STEP).toBeCloseTo(1 / 60, 9);
  });
});

describe("a tree between the camera and you", () => {
  // Off the line by `d`, `k` of the way along it, a crown `r` round covers some of you if its near edge is inside the
  // lane you're seen down, which is as wide as you at your end and nothing at the lens.
  const covers = (d: number, k: number, r: number) => d - r < 0.9 * k;
  /** The chase camera sits about this far behind you. */
  const BACK = 8;

  it("is wholly gone wherever its crown would be over you, however big it is", () => {
    for (const r of [1, 2, 3]) {
      for (let k = 0.1; k <= 1; k += 0.1) {
        for (let d = 0; d < 6; d += 0.1) if (covers(d, k, r)) expect(sightFade(d, k, r, BACK)).toBe(1);
      }
    }
  });

  it("shrinks away before it gets there, so no part of it is ever over you, half gone or whole", () => {
    for (const r of [1, 2, 3]) {
      for (let k = 0.1; k <= 1; k += 0.1) {
        for (let d = 0; d < 6; d += 0.05) {
          const left = r * (1 - sightFade(d, k, r, BACK));
          if (left > 0) expect(d - left).toBeGreaterThan(0.9 * k);
        }
      }
    }
  });

  it("is solid as soon as it's clear of you, so a small one beside the road stays", () => {
    for (const r of [1, 2, 3]) expect(sightFade(r + 2, 0.6, r, BACK)).toBe(0);
    expect(sightFade(2.6, 0.5, 1, BACK)).toBe(0);
  });

  it("is left alone behind the camera", () => {
    expect(sightFade(0, -0.1, 2, BACK)).toBe(0);
  });

  it("is gone by the time you draw level with it, but one you're up against stands in front of you as it should", () => {
    for (const back of [5, 8, 11]) {
      const ahead = (m: number) => 1 + m / back;
      for (const m of [0, 0.25, 0.5]) expect(sightFade(1.5, ahead(m), 2, back)).toBeCloseTo(1, 6);
      // A kart stops with its middle about 1.3 m from a trunk.
      expect(sightFade(0, ahead(1.3), 2, back)).toBeCloseTo(0, 6);
    }
  });
});

describe("the camera on a landing", () => {
  const GRAVITY = 26;
  /** Falls from a standstill in the air to land at `speed`, then stays down for a second. Gives how far over its place the camera is, each frame. */
  const drop = (speed: number, { fps = 60, shoot = (_t: number): boolean => false } = {}) => {
    const cam = new Landing();
    const dt = 1 / fps;
    const frames = Math.round((speed / GRAVITY) * fps);
    const fall = Array.from({ length: frames }, (_, i) => cam.step(dt, (-speed * (i + 1)) / frames, speed, false, shoot((i + 1 - frames) * dt)));
    const down = Array.from({ length: fps }, (_, i) => cam.step(dt, 0, 0, true, shoot((i + 1) * dt)));
    return { fall, down, hit: fall[fall.length - 1], lowest: Math.min(...down), lowestAt: (down.indexOf(Math.min(...down)) + 1) * dt };
  };
  const HOP = 7.2;

  it("hangs back as you fall, so you drop through the picture", () => {
    const { fall, hit } = drop(HOP);
    expect(hit).toBeGreaterThan(0.9);
    // (Already plain to see halfway down.)
    expect(fall[Math.floor(fall.length / 2)]).toBeGreaterThan(0.35);
  });

  it("waits for the top of a jump, and starts from there without a jolt", () => {
    const cam = new Landing();
    for (let vy = 9; vy > 0; vy -= GRAVITY / 60) expect(cam.step(1 / 60, vy, 9, false, false)).toBe(0);
    expect(cam.step(1 / 60, -0.2, 9, false, false)).toBeLessThan(0.02);
  });

  it("never hangs so far back that you leave the picture", () => {
    for (const speed of [HOP, 12, 16, 30]) expect(Math.max(...drop(speed).fall)).toBeLessThan(1.1);
  });

  it("dips under its place as you land, deeper the faster you fell", () => {
    expect(drop(HOP).lowest).toBeLessThan(-0.22);
    expect(drop(15).lowest).toBeLessThan(drop(HOP).lowest - 0.03);
    expect(drop(40).lowest).toBeGreaterThan(-0.35);
  });

  it("is at its lowest in a fifth of a second and has settled by 0.4", () => {
    for (const speed of [HOP, 12, 16]) {
      const { down, lowestAt } = drop(speed);
      expect(lowestAt).toBeLessThanOrEqual(0.2);
      for (const up of down.slice(24)) expect(Math.abs(up)).toBeLessThan(0.03);
    }
  });

  it("takes no notice of a small bump", () => {
    const { fall, down } = drop(3);
    for (const up of [...fall, ...down]) expect(Math.abs(up)).toBeLessThan(0.01);
  });

  it("holds still for a player who's shooting", () => {
    const { fall, down } = drop(HOP, { shoot: () => true });
    for (const up of [...fall, ...down]) expect(up).toBe(0);
  });

  it("lets go gently, without the dip, when you start shooting on the way down or just after", () => {
    for (const from of [-0.08, 0, 0.05]) {
      const { fall, down } = drop(HOP, { shoot: (t) => t >= from });
      const all = [...fall, ...down];
      const first = fall.length + Math.round(from * 60);
      for (let i = first; i < all.length; i++) {
        expect(all[i]).toBeGreaterThanOrEqual(0);
        expect(Math.abs(all[i] - all[i - 1]) * 60).toBeLessThan(3);
      }
      expect(all[all.length - 1]).toBeLessThan(0.05);
    }
  });

  it("eases back up, without a jump, whenever in the dip you start shooting", () => {
    const dip = drop(HOP).down.flatMap((up, i) => (up < -0.02 ? [i] : []));
    expect(dip.length).toBeGreaterThan(4);
    for (const i of dip) {
      // (From the frame after this one.)
      const { down } = drop(HOP, { shoot: (t) => t > (i + 1.5) / 60 });
      for (let k = i + 1; k < down.length; k++) expect(Math.abs(down[k] - down[k - 1]) * 60).toBeLessThan(1);
      expect(Math.abs(down[down.length - 1])).toBeLessThan(0.05);
    }
  });

  it("does the same at 30, 60 and 120 frames a second", () => {
    const [slow, mid, quick] = [30, 60, 120].map((fps) => drop(HOP, { fps }));
    for (const d of [slow, quick]) {
      expect(Math.abs(d.hit - mid.hit)).toBeLessThan(0.12);
      expect(Math.abs(d.lowest - mid.lowest)).toBeLessThan(0.05);
    }
  });

  it("is back in its place at once when it's told to be", () => {
    const cam = new Landing();
    for (let i = 0; i < 20; i++) cam.step(1 / 60, -i * 0.5, 10, false, false);
    cam.reset();
    expect(cam.up.x).toBe(0);
    expect(cam.step(1 / 60, 0, 0, true, false)).toBe(0);
  });
});
