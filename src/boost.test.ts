import { describe, expect, it } from "vitest";
import { ANIMALS, canBoost } from "./animals";
import { InputQueue, InputSender } from "./net/inputs";
import { playerBits } from "./net/snap";
import { type Input, type Match, NO_INPUT, STEP, createMatch, step, tune } from "./sim";

/** Player 0 on `animal`, everyone else frozen far off, so it flies alone. */
function alone(animal: string): Match {
  const m = createMatch({ seed: 5, humanAnimal: animal, perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  for (const p of m.players) {
    if (p.id === 0) continue;
    p.cpu = false;
    p.stun = 999;
  }
  return m;
}

const fly = (m: Match, s: number, input: Input = NO_INPUT) => {
  for (let i = 0; i < Math.round(s / STEP); i++) step(m, input);
};
const HOLD: Input = { ...NO_INPUT, boost: true };

describe("plane boost", () => {
  it("every plane boosts; the helicopter and everything on the ground or in the water don't", () => {
    for (const id of ["eagle", "flyfish", "bat", "raven"]) expect(canBoost(ANIMALS[id])).toBe(true);
    for (const id of ["axolotl", "lion", "wolf", "shark", "frog"]) expect(canBoost(ANIMALS[id])).toBe(false);
  });

  it("held, a plane flies much faster than flat out, for five seconds of meter at most", () => {
    const m = alone("raven");
    const me = m.players[0];
    fly(m, 2);
    const cruise = me.speed;
    expect(me.boostFuel).toBe(tune.boostTime);
    fly(m, 1, HOLD);
    expect(me.boostOn).toBe(true);
    expect(me.speed).toBeGreaterThan(cruise * 1.5);
    expect(me.boostFuel).toBeCloseTo(tune.boostTime - 1, 1);
    fly(m, 4.2, HOLD);
    // Dry: still held, but it's stopped and slowing back down.
    expect(me.boostFuel).toBeLessThan(0.2);
    expect(me.boostOn).toBe(false);
    expect(me.boostDry).toBe(true);
    fly(m, 1.5, HOLD);
    expect(me.boostOn).toBe(false);
    expect(me.speed).toBeLessThan(cruise * 1.05);
  });

  it("let go, the meter fills back up from where it was left, and it boosts again on the next press", () => {
    const m = alone("flyfish");
    const me = m.players[0];
    fly(m, 1);
    fly(m, 2, HOLD);
    const left = me.boostFuel;
    expect(left).toBeCloseTo(tune.boostTime - 2, 1);
    fly(m, 2);
    expect(me.boostOn).toBe(false);
    expect(me.boostFuel).toBeCloseTo(left + (2 * tune.boostTime) / tune.boostRecharge, 1);
    fly(m, 0.5, HOLD);
    expect(me.boostOn).toBe(true);
    // Run dry, let go a moment and it's back on as soon as there's any meter.
    fly(m, 6, HOLD);
    expect(me.boostDry).toBe(true);
    fly(m, 0.5);
    expect(me.boostDry).toBe(false);
    fly(m, STEP, HOLD);
    expect(me.boostOn).toBe(true);
    // Empty to full in boostRecharge seconds.
    fly(m, 6, HOLD);
    fly(m, tune.boostRecharge + 0.1);
    expect(me.boostFuel).toBe(tune.boostTime);
  });

  it("the helicopter ignores it", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    fly(m, 2, HOLD);
    expect(me.boostOn).toBe(false);
    expect(me.boostFuel).toBe(tune.boostTime);
  });

  it("goes over the wire: held from a guest's phone to the host, and boosting from the host to everyone's screen", () => {
    const sender = new InputSender();
    const queue = new InputQueue();
    sender.add({ ...NO_INPUT, boost: true });
    queue.push(sender.frames());
    expect(queue.next().boost).toBe(true);
    sender.add(NO_INPUT);
    queue.push(sender.frames());
    expect(queue.next().boost).toBe(false);

    const m = alone("bat");
    fly(m, 0.5, HOLD);
    expect(playerBits(m.players[0]) & 4096).toBe(4096);
  });

  it("CPU planes boost when it counts: often running a flag home, but not all the time", () => {
    let planeSteps = 0;
    let on = 0;
    let carry = 0;
    let carryOn = 0;
    for (const seed of [1, 2]) {
      const m = createMatch({ seed, humanAnimal: "lion", perTeam: 10, duration: 600, flagsPerTeam: 1, mode: "capture", world: "home" });
      for (const p of m.players) p.cpu = true;
      for (let i = 0; i < 180 / STEP; i++) {
        step(m, NO_INPUT);
        for (const p of m.players) {
          if (!canBoost(p.def) || p.out > 0) continue;
          planeSteps++;
          if (p.boostOn) on++;
          if (p.carrying >= 0) {
            carry++;
            if (p.boostOn) carryOn++;
          }
        }
      }
    }
    expect(carry).toBeGreaterThan(1000);
    // A carrier boosts about as much as its meter lets it.
    expect(carryOn / carry).toBeGreaterThan(0.3);
    expect(on / planeSteps).toBeGreaterThan(0.03);
    expect(on / planeSteps).toBeLessThan(0.35);
  }, 60_000);
});
