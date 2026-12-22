import { describe, expect, it } from "vitest";
import { flies } from "./animals";
import { flyStick, reverseStick } from "./input";
import { type Match, NO_INPUT, STEP, createMatch, step, tune } from "./sim";
import { isWater, surfaceHeight } from "./terrain";

/** Everyone but player 0 parked far off, so player 0 moves alone. */
function alone(animal: string): Match {
  const m = createMatch({ seed: 5, humanAnimal: animal, perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  for (const p of m.players) {
    if (p.id === 0) continue;
    p.cpu = false;
    p.stun = 999;
  }
  return m;
}

/** A dry, open spot in the middle to start from. */
function dryMiddle(m: Match): void {
  const me = m.players[0];
  for (let z = -20; z <= 20; z += 2) {
    for (let x = -20; x <= 20; x += 2) {
      if (isWater(x, z) || isWater(x, z + 8) || isWater(x, z - 8)) continue;
      me.x = x;
      me.z = z;
      me.y = surfaceHeight(x, z);
      return;
    }
  }
}

const secs = (m: Match, s: number, input = NO_INPUT) => {
  for (let i = 0; i < s / STEP; i++) step(m, input);
};

describe("reversing with the stick", () => {
  it("pulled straight back reverses; pushed forward or out to the side doesn't", () => {
    expect(reverseStick(0, -1, false)).toBe(true);
    expect(reverseStick(0.5, -0.8, false)).toBe(true);
    expect(reverseStick(0, 1, false)).toBe(false);
    expect(reverseStick(1, 0, false)).toBe(false);
    expect(reverseStick(-0.9, -0.4, false)).toBe(false);
    expect(reverseStick(0, -0.2, false)).toBe(false);
  });

  it("once reversing, carries on through a wider swing so it doesn't flicker", () => {
    expect(reverseStick(0.8, -0.6, false)).toBe(false);
    expect(reverseStick(0.8, -0.6, true)).toBe(true);
    expect(reverseStick(0, -0.25, true)).toBe(true);
    expect(reverseStick(0, -0.1, true)).toBe(false);
    expect(reverseStick(1, -0.2, true)).toBe(false);
  });
});

describe("flying like a plane", () => {
  const turnStep = 3 * STEP;

  it("hands off, it flies straight on at full speed and holds its height", () => {
    const [x, z, climb] = flyStick(0, 0, Math.PI / 2, turnStep);
    expect(x).toBeCloseTo(1, 5);
    expect(z).toBeCloseTo(0, 5);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 5);
    expect(climb).toBe(0);
  });

  it("left and right turn it, harder the further you push; up climbs and down dives", () => {
    const [x1] = flyStick(-0.5, 0, 0, turnStep);
    const [x2] = flyStick(-1, 0, 0, turnStep);
    expect(x1).toBeGreaterThan(0);
    expect(x2).toBeCloseTo(2 * x1, 3);
    expect(flyStick(0, 1, 0, turnStep)[2]).toBe(1);
    expect(flyStick(0, -1, 0, turnStep)[2]).toBe(-1);
    // A turn with the thumb a little off level doesn't climb.
    expect(flyStick(1, 0.15, 0, turnStep)[2]).toBe(0);
  });

  it("stick right turns toward the screen's right, the way a ground animal goes", () => {
    for (const heading of [0, 1, -2.5]) {
      // The camera sits behind the flyer: screen right is (-cos, sin) of its heading.
      const rightX = -Math.cos(heading);
      const rightZ = Math.sin(heading);
      const [x, z] = flyStick(1, 0, heading, turnStep);
      const [x0, z0] = flyStick(0, 0, heading, turnStep);
      expect((x - x0) * rightX + (z - z0) * rightZ).toBeGreaterThan(0);
    }
  });

  it("with flying inverted, down climbs, up dives, and left and right swap", () => {
    expect(flyStick(0, -1, 0, turnStep, true)[2]).toBe(1);
    expect(flyStick(0, 1, 0, turnStep, true)[2]).toBe(-1);
    expect(flyStick(0, 0.6, 0, turnStep, true)[2]).toBeCloseTo(-flyStick(0, 0.6, 0, turnStep)[2], 9);
    const [x, z] = flyStick(0.7, 0.5, 0.3, turnStep, true);
    const [x0, z0] = flyStick(-0.7, 0.5, 0.3, turnStep);
    expect(x).toBeCloseTo(x0, 12);
    expect(z).toBeCloseTo(z0, 12);
  });

  it("an eagle on the stick turns, climbs and dives, and never stops", () => {
    const m = alone("eagle");
    const me = m.players[0];
    me.x = 0;
    me.z = 0;
    secs(m, 1);
    const fly = (sx: number, sy: number, s: number) => {
      for (let i = 0; i < s / STEP; i++) {
        const [dirX, dirZ, climb] = flyStick(sx, sy, me.heading, me.def.turnRate * STEP);
        step(m, { ...NO_INPUT, dirX, dirZ, climb });
        expect(me.speed).toBeGreaterThan(0);
      }
    };
    fly(0, 0, 1);
    expect(me.speed).toBeCloseTo(me.def.airSpeed, 0);
    const h0 = me.heading;
    fly(1, 0, 0.5);
    expect(Math.abs(me.heading - h0)).toBeGreaterThan(0.5);
    fly(0, 1, 1.2);
    expect(me.alt).toBeGreaterThan(tune.flyHeight + 5);
    const high = me.alt;
    fly(0, 0, 1);
    expect(me.alt).toBeCloseTo(high, 5);
    fly(0, -1, 1.5);
    expect(me.alt).toBe(tune.flyHeight);
  });
});

describe("backing up", () => {
  it("held on its own, the animal backs straight up, still facing the way it was", () => {
    const m = alone("lion");
    dryMiddle(m);
    const me = m.players[0];
    me.heading = 0;
    const z0 = me.z;
    secs(m, 1, { ...NO_INPUT, back: true });
    expect(me.heading).toBeCloseTo(0, 5);
    expect(me.z).toBeLessThan(z0 - 1);
    expect(me.speed).toBeLessThan(0);
    expect(Math.abs(me.speed)).toBeLessThanOrEqual(me.def.landSpeed * tune.reverseSpeed + 0.01);
    expect(me.reversing).toBe(true);
    // Let go: it stops, then walks forward again.
    secs(m, 0.5);
    expect(me.speed).toBe(0);
  });

  it("with a direction, it moves that way tail first, facing the other way", () => {
    const m = alone("lion");
    dryMiddle(m);
    const me = m.players[0];
    me.heading = 0;
    const x0 = me.x;
    // Point screen right (+x): it turns to face -x and backs toward +x.
    secs(m, 1.5, { ...NO_INPUT, dirX: 1, dirZ: 0, back: true });
    expect(Math.abs(Math.abs(me.heading) - Math.PI / 2)).toBeLessThan(0.1);
    expect(Math.sin(me.heading)).toBeLessThan(-0.9);
    expect(me.x).toBeGreaterThan(x0 + 1);
  });

  it("flyers back up too, but slower than on the ground", () => {
    const m = alone("eagle");
    const me = m.players[0];
    secs(m, 2);
    secs(m, 2, { ...NO_INPUT, back: true });
    expect(me.speed).toBeLessThan(0);
    expect(Math.abs(me.speed)).toBeCloseTo(me.def.airSpeed * tune.flyReverse, 1);
    expect(me.onSurface).toBe(false);
  });
});

describe("flying up and down", () => {
  it("climbs while Up is held, holds the height when let go, and stops at the ceiling", () => {
    const m = alone("eagle");
    const me = m.players[0];
    secs(m, 2);
    const h = () => me.y - surfaceHeight(me.x, me.z);
    expect(h()).toBeCloseTo(tune.flyHeight, 0);
    secs(m, 0.6, { ...NO_INPUT, climb: 1 });
    const mid = me.alt;
    expect(mid).toBeGreaterThan(tune.flyHeight + 3);
    secs(m, 2);
    expect(me.alt).toBeCloseTo(mid, 5);
    expect(Math.abs(h() - mid)).toBeLessThan(1.5);
    secs(m, 4, { ...NO_INPUT, climb: 1 });
    expect(me.alt).toBe(tune.flyCeiling);
  });

  it("a fast dive is a swoop: it comes down quick and picks up speed", () => {
    const m = alone("eagle");
    const me = m.players[0];
    // Hands off it cruises at its slowest, round the middle of the island, well clear of the edge.
    me.x = 0;
    me.z = 0;
    secs(m, 1);
    secs(m, 2, { ...NO_INPUT, climb: 1 });
    secs(m, 1);
    const cruising = me.speed;
    let fastest = 0;
    let swooped = false;
    for (let i = 0; i < 1.5 / STEP; i++) {
      step(m, { ...NO_INPUT, climb: -1 });
      fastest = Math.max(fastest, me.speed);
      swooped ||= me.swoopT > 0;
    }
    expect(swooped).toBe(true);
    expect(me.alt).toBe(tune.flyHeight);
    expect(fastest).toBeGreaterThan(cruising * 1.15);
  });

  it("a flyer carrying a flag can't climb out of reach", () => {
    const m = alone("eagle");
    const me = m.players[0];
    me.carrying = m.flags.findIndex((f) => f.team !== me.team);
    secs(m, 3, { ...NO_INPUT, climb: 1 });
    expect(me.alt).toBeLessThanOrEqual(tune.flyCarryCeiling);
  });

  it("ground animals ignore Up and Down", () => {
    const m = alone("lion");
    dryMiddle(m);
    const me = m.players[0];
    secs(m, 1, { ...NO_INPUT, climb: 1 });
    expect(me.onSurface).toBe(true);
  });
});

describe("CPUs use the sky and back up", () => {
  it("flyers cruise high, come down low to fight and grab, and ground animals sometimes back off facing their rival", () => {
    let high = 0;
    let low = 0;
    let flyerSteps = 0;
    let backing = 0;
    for (const seed of [3, 4]) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 90, flagsPerTeam: 3 });
      for (let i = 0; i < 60 / STEP; i++) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          if (p.out > 0 || !p.cpu) continue;
          if (flies(p.def)) {
            flyerSteps++;
            if (p.alt > 5) high++;
            if (p.alt < tune.flyHeight + 0.5) low++;
          } else if (p.reversing) backing++;
        }
      }
    }
    expect(flyerSteps).toBeGreaterThan(0);
    expect(high / flyerSteps).toBeGreaterThan(0.15);
    expect(low / flyerSteps).toBeGreaterThan(0.15);
    expect(backing).toBeGreaterThan(0);
  });
});

describe("barrel roll and loop", () => {
  /** An eagle cruising level along +z in the middle of the island, everyone else parked. */
  function cruising(): Match {
    const m = alone("eagle");
    const me = m.players[0];
    me.x = 0;
    me.z = -20;
    me.heading = 0;
    secs(m, 1.5, { ...NO_INPUT, dirX: 0, dirZ: 1 });
    return m;
  }

  it("a barrel roll flicks the flyer sideways, shots slip past it, and it reloads", () => {
    const m = cruising();
    const me = m.players[0];
    const h = me.heading;
    const side = (x: number, z: number) => -Math.cos(h) * x + Math.sin(h) * z;
    const s0 = side(me.x, me.z);
    step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h), roll: 1 });
    expect(m.events.some((e) => e.kind === "stunt" && e.move === "roll" && e.dir === 1)).toBe(true);
    expect(me.rollT).toBeGreaterThan(0);
    // Mid roll: a blast that would pop it does nothing.
    const foe = m.players.find((o) => o.team !== me.team)!;
    const hp = me.hp;
    for (let i = 0; i < 6; i++) step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h) });
    m.fires.push({ id: m.nextFireId++, owner: foe.id, team: foe.team, x: me.x, y: me.y + 0.3, z: me.z, vx: 0, vy: 0, vz: 0, skidding: false, life: 1, bomb: false, confetti: true });
    step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h) });
    expect(me.stings).toBe(0);
    expect(me.hp).toBe(hp);
    secs(m, tune.rollTime, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h) });
    expect(side(me.x, me.z) - s0).toBeGreaterThan(tune.rollShift * 0.8);
    // Reloading: another press does nothing yet.
    step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h), roll: -1 });
    expect(me.rollT).toBe(0);
    secs(m, tune.rollCooldown, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h) });
    step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h), roll: -1 });
    expect(me.rollT).toBeGreaterThan(0);
    expect(me.rollDir).toBe(-1);
  });

  it("a neutral loop goes up and over, hangs back so a chaser overshoots, and comes out on the same heading", () => {
    const m = cruising();
    const me = m.players[0];
    const h = me.heading;
    const z0 = me.z;
    const y0 = me.y;
    step(m, { ...NO_INPUT, dirX: Math.sin(h), dirZ: Math.cos(h), loop: true });
    expect(me.loopT).toBeGreaterThan(0);
    let top = 0;
    for (let i = 0; i < tune.loopTime / STEP; i++) {
      // Neutral steering preserves heading through the loop.
      step(m, NO_INPUT);
      top = Math.max(top, me.y - y0);
    }
    expect(top).toBeGreaterThan(tune.loopHeight * 0.8);
    expect(Math.abs(me.heading - h)).toBeLessThan(0.1);
    // A straight flight would have covered speed x time; the loop pulled it back behind where it started instead.
    expect(me.z - z0).toBeLessThan(-tune.loopBack * 0.8);
    expect(me.z - z0).toBeGreaterThan(-tune.loopBack * 1.3);
    expect(Math.abs(me.y - y0)).toBeLessThan(1);
  });

  it("steering and climb during a roll or loop interactively redirect the exit flight path", () => {
    // Interactive loop exit: steering right turns heading right out of the flip, climb raises exit altitude.
    const mLoop = cruising();
    const meLoop = mLoop.players[0];
    const h0 = meLoop.heading;
    const y0 = meLoop.y;
    step(mLoop, { ...NO_INPUT, dirX: Math.sin(h0), dirZ: Math.cos(h0), loop: true });
    for (let i = 0; i < tune.loopTime / STEP; i++) {
      step(mLoop, { ...NO_INPUT, dirX: 1, dirZ: 0, climb: 1 });
    }
    expect(meLoop.heading - h0).toBeGreaterThan(0.8);
    expect(meLoop.y).toBeGreaterThan(y0 + 2);

    // Interactive roll exit: steering left turns sharply out of the barrel roll.
    const mRoll = cruising();
    const meRoll = mRoll.players[0];
    const r0 = meRoll.heading;
    step(mRoll, { ...NO_INPUT, dirX: Math.sin(r0), dirZ: Math.cos(r0), roll: 1 });
    for (let i = 0; i < tune.rollTime / STEP; i++) {
      step(mRoll, { ...NO_INPUT, dirX: -1, dirZ: 0 });
    }
    expect(r0 - meRoll.heading).toBeGreaterThan(0.7);
  });

  it("the jet's loop pulls it back behind a chaser on its tail, pointed at them", () => {
    const m = alone("raven");
    const me = m.players[0];
    me.x = 0;
    me.z = -20;
    me.heading = 0;
    secs(m, 1.5, { ...NO_INPUT, dirX: 0, dirZ: 1 });
    const z0 = me.z;
    // A chaser 8 m behind, flying the same way just as fast.
    let chaser = z0 - 8;
    const speed = me.def.airSpeed;
    step(m, { ...NO_INPUT, dirX: 0, dirZ: 1, loop: true });
    chaser += speed * STEP;
    // Partway over the top it's already moving backward along the ground.
    let backward = false;
    let last = me.z;
    while (me.loopT > 0) {
      step(m, { ...NO_INPUT, dirX: 0, dirZ: 1 });
      chaser += speed * STEP;
      if (me.z < last - 0.05) backward = true;
      last = me.z;
    }
    expect(backward).toBe(true);
    // It comes out behind where it pulled up, and the chaser has flown past it: now it's the one on their tail.
    expect(me.z).toBeLessThan(z0 - tune.loopBack * 0.8);
    expect(chaser - me.z).toBeGreaterThan(8);
    expect(Math.abs(me.heading)).toBeLessThan(0.1);
  });
});
