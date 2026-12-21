import { describe, expect, it } from "vitest";
import { ANIMALS, flies, isHeli } from "./animals";
import { HELI_YAW_ONLY, heliStick } from "./input";
import { type Input, type Match, NO_INPUT, STEP, createMatch, heliYawRate, setAnimal, step, tune } from "./sim";
import { isWater, surfaceHeight } from "./terrain";
import { PeerDeltaState, decodeBinarySnap, encodeBinarySnap } from "./codec";
import { applySnap, encodeSnap } from "./net/snap";

/** Everyone but player 0 parked far off, so player 0 flies alone, from a dry open spot mid-island. */
function alone(animal: string): Match {
  const m = createMatch({ seed: 5, humanAnimal: animal, perTeam: 3, duration: 300, flagsPerTeam: 1, mode: "capture", world: "home" });
  for (const p of m.players) {
    if (p.id === 0) continue;
    p.cpu = false;
    p.stun = 999;
  }
  const me = m.players[0];
  for (let z = -20; z <= 20; z += 2) {
    for (let x = -20; x <= 20; x += 2) {
      if (isWater(x, z) || isWater(x, z + 8) || isWater(x, z - 8)) continue;
      me.x = x;
      me.z = z;
      me.y = surfaceHeight(x, z);
      return m;
    }
  }
  return m;
}

const secs = (m: Match, s: number, input: () => Input = () => NO_INPUT) => {
  for (let i = 0; i < s / STEP; i++) step(m, input());
};

/** The player's stick through heliStick, as main.ts does it. */
const stick = (m: Match, sx: number, sy: number, climb = 0) => (): Input => {
  const me = m.players[0];
  const [dirX, dirZ, back] = heliStick(sx, sy, me.heading, heliYawRate(me) * STEP);
  return { ...NO_INPUT, dirX, dirZ, back, climb };
};

describe("flying a helicopter", () => {
  it("only the Heli Axolotl and Apache Parrot are helicopters", () => {
    expect(isHeli(ANIMALS.axolotl)).toBe(true);
    expect(isHeli(ANIMALS.parrot)).toBe(true);
    for (const def of Object.values(ANIMALS))
      if (def.id !== "axolotl" && def.id !== "parrot") expect(isHeli(def)).toBe(false);
    expect(flies(ANIMALS.axolotl)).toBe(true);
    expect(flies(ANIMALS.parrot)).toBe(true);
  });

  it("the stick: up flies forward, down backs up, sideways alone only turns, let go and it's still", () => {
    const step1 = 6 * STEP;
    expect(heliStick(0, 0, 0, step1)).toEqual([0, 0, false]);
    const [fx, fz, fb] = heliStick(0, 1, 0, step1);
    expect(fx).toBeCloseTo(0, 5);
    expect(fz).toBeCloseTo(1, 5);
    expect(fb).toBe(false);
    const [bx, bz, bb] = heliStick(0, -1, 0, step1);
    expect(Math.hypot(bx, bz)).toBeCloseTo(1, 5);
    expect(bz).toBeLessThan(0);
    expect(bb).toBe(true);
    // Stick right: a turn to the screen's right (a smaller heading), with too little push to move.
    const [rx, rz] = heliStick(1, 0, 0, step1);
    expect(Math.hypot(rx, rz)).toBeCloseTo(HELI_YAW_ONLY, 5);
    expect(Math.atan2(rx, rz)).toBeCloseTo(-step1, 5);
    // Inverted, both ways flip.
    const [ix, iz, ib] = heliStick(-1, -1, 0, step1, true);
    expect(ib).toBe(false);
    expect(Math.atan2(ix, iz)).toBeCloseTo(-step1, 5);
    expect(Math.hypot(ix, iz)).toBeCloseTo(1, 5);
  });

  it("let go, it slows to a hover and sits there holding its height", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    secs(m, 2, stick(m, 0, 1));
    expect(me.speed).toBeGreaterThan(me.def.airSpeed * 0.8);
    secs(m, 2.5);
    expect(Math.abs(me.speed)).toBeLessThan(0.05);
    const at = { x: me.x, z: me.z, alt: me.alt };
    secs(m, 3);
    expect(Math.hypot(me.x - at.x, me.z - at.z)).toBeLessThan(0.05);
    expect(me.alt).toBeCloseTo(at.alt, 5);
  });

  it("it turns on the spot, and far tighter than a plane", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    const at = { x: me.x, z: me.z, h: me.heading };
    secs(m, 0.5, stick(m, 1, 0));
    // Half a second of full right: most of a half turn, without going anywhere.
    let turned = at.h - me.heading;
    while (turned < 0) turned += Math.PI * 2;
    expect(turned).toBeGreaterThan(Math.PI * 0.8);
    expect(Math.hypot(me.x - at.x, me.z - at.z)).toBeLessThan(0.05);

    // Flat out with a full turn, its circle is far smaller than an eagle's.
    const circle = (animal: string, input: (m: Match) => () => Input): number => {
      const mm = alone(animal);
      const p = mm.players[0];
      secs(mm, 2, input(mm));
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < 4 / STEP; i++) {
        step(mm, input(mm)());
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z);
        maxZ = Math.max(maxZ, p.z);
      }
      return Math.max(maxX - minX, maxZ - minZ);
    };
    const heli = circle("axolotl", (mm) => stick(mm, 1, 1));
    const plane = circle("eagle", (mm) => () => {
      const p = mm.players[0];
      const want = p.heading - p.def.turnRate * STEP;
      return { ...NO_INPUT, dirX: Math.sin(want), dirZ: Math.cos(want) };
    });
    expect(heli).toBeLessThan(plane * 0.75);
  });

  it("it drifts a little wide through a turn rather than snapping round", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    secs(m, 2, stick(m, 0, 1));
    secs(m, 0.25, stick(m, 1, 1));
    // Its path lags its nose: the way it's going isn't yet the way it faces.
    const going = Math.atan2(me.sx, me.sz);
    const off = Math.abs(Math.atan2(Math.sin(going - me.heading), Math.cos(going - me.heading)));
    expect(off).toBeGreaterThan(0.15);
  });

  it("backs up slowly, still facing ahead", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    const h = me.heading;
    secs(m, 2, stick(m, 0, -1));
    expect(me.speed).toBeLessThan(0);
    expect(-me.speed).toBeLessThan(me.def.airSpeed * tune.heliBack + 0.01);
    expect(me.heading).toBeCloseTo(h, 5);
  });

  it("rises and sinks with Up and Down, gently, and holds the height when let go", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    const a0 = me.alt;
    secs(m, 1, stick(m, 0, 0, 1));
    expect(me.alt - a0).toBeCloseTo(tune.heliRise, 0);
    const a1 = me.alt;
    secs(m, 1);
    expect(me.alt).toBeCloseTo(a1, 5);
    secs(m, 0.5, stick(m, 0, 0, -1));
    expect(me.alt).toBeLessThan(a1);
    expect(me.swoopT).toBe(0);
  });

  it("ignores ROLL and LOOP (its buttons are Up and Down)", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    step(m, { ...NO_INPUT, roll: 1 });
    step(m, { ...NO_INPUT, loop: true });
    expect(me.rollT).toBe(0);
    expect(me.loopT).toBe(0);
  });

  it("slowed down over dry ground, Down sets it down on its skids, where it sits; the stick lifts it back off", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    secs(m, 0.5);
    secs(m, 2, stick(m, 0, 0, -1));
    expect(me.onSurface).toBe(true);
    expect(me.alt).toBe(0);
    expect(me.y).toBeCloseTo(surfaceHeight(me.x, me.z), 5);
    // Down there the stick turns it on its skids but doesn't slide it along.
    const at = { x: me.x, z: me.z, h: me.heading };
    secs(m, 0.3, stick(m, 1, 0));
    expect(me.heading).not.toBeCloseTo(at.h, 2);
    expect(Math.hypot(me.x - at.x, me.z - at.z)).toBeLessThan(0.01);
    // Pushed forward, it lifts off, climbs back to cruising height and flies on.
    secs(m, 1.5, stick(m, 0, 1));
    expect(me.onSurface).toBe(false);
    expect(me.alt).toBeCloseTo(tune.flyHeight, 5);
    expect(me.speed).toBeGreaterThan(5);
  });

  it("can't set down while flying fast", () => {
    const m = alone("axolotl");
    const me = m.players[0];
    // Down held while flying flat out: it stops at its cruising height.
    secs(m, 2, () => {
      const [dirX, dirZ, back] = heliStick(0, 1, me.heading, 0);
      return { ...NO_INPUT, dirX, dirZ, back, climb: -1 };
    });
    expect(me.alt).toBe(tune.flyHeight);
    expect(me.onSurface).toBe(false);
  });

  it("locks on slower than the jet missile, homes in on the locked rival, and keeps them stunned for 3 seconds", () => {
    expect(tune.netLockTime).toBeGreaterThan(tune.jetLockTime);
    const m = alone("axolotl");
    const me = m.players[0];
    const foe = m.players.find((p) => p.team !== me.team)!;
    setAnimal(foe, "lion");
    me.heading = 0;
    foe.stun = 0;
    foe.shieldT = 0;
    foe.x = me.x;
    foe.z = me.z + 18;
    foe.y = surfaceHeight(foe.x, foe.z);
    foe.onSurface = true;

    // Holding fire for the missile's lock time (0.9s) is NOT yet enough to lock the net.
    secs(m, tune.jetLockTime + 0.05, () => ({ ...NO_INPUT, fire: true }));
    expect(me.lockTarget).toBe(foe.id);
    expect(me.lockT).toBeLessThan(tune.netLockTime);

    // Holding past tune.netLockTime completes the lock-on and emits lockOn.
    let lockedEvent = false;
    for (let i = 0; i < Math.ceil((tune.netLockTime - tune.jetLockTime + 0.1) / STEP); i++) {
      step(m, { ...NO_INPUT, fire: true });
      if (m.events.some((e) => e.kind === "lockOn" && e.player === me.id && e.target === foe.id)) lockedEvent = true;
    }
    expect(lockedEvent).toBe(true);
    expect(me.lockT).toBeCloseTo(tune.netLockTime, 3);

    // Releasing fire launches a homing capture net locked onto the enemy.
    step(m, NO_INPUT);
    expect(me.throwCd).toBeCloseTo(tune.netCooldown, 1);
    const net = m.fires.find((f) => f.style === "net");
    expect(net).toBeDefined();
    expect(net!.homing).toBe(foe.id);
    expect(m.events.some((e) => e.kind === "netThrow" && e.player === me.id)).toBe(true);

    // Online snapshot round-trip preserves the net projectile style and homing target.
    const binMirror = alone("axolotl");
    const seen = decodeBinarySnap(encodeBinarySnap(m, foe, new PeerDeltaState(), 1, true), null)!;
    applySnap(binMirror, seen, seen, 1, foe.id);
    expect(binMirror.fires.some((f) => f.style === "net" && f.homing === foe.id)).toBe(true);
    const jsonMirror = alone("axolotl");
    applySnap(jsonMirror, JSON.parse(JSON.stringify(encodeSnap(m))), JSON.parse(JSON.stringify(encodeSnap(m))), 1, foe.id);
    expect(jsonMirror.fires.some((f) => f.style === "net" && f.homing === foe.id)).toBe(true);

    // Enemy tries to run sideways while the locked net is in flight — the homing net tracks and catches them!
    let caught = false;
    for (let i = 0; i < 120; i++) {
      step(m, NO_INPUT, (p) => (p.id === foe.id ? { ...NO_INPUT, dirX: 1, dirZ: 0 } : NO_INPUT));
      if (m.events.some((e) => e.kind === "netCatch" && e.player === foe.id && e.by === me.id)) {
        caught = true;
        break;
      }
    }
    expect(caught).toBe(true);
    expect(foe.stun).toBeCloseTo(3, 1);
    expect(foe.netT).toBeCloseTo(3, 1);
    expect(foe.speed).toBe(0);

    // Enemy remains stunned for ~3 seconds even while trying to steer away.
    for (let i = 0; i < 150; i++) {
      step(m, NO_INPUT, (p) => (p.id === foe.id ? { ...NO_INPUT, dirX: 1, dirZ: 0 } : NO_INPUT));
    }
    expect(foe.stun).toBeGreaterThan(0.3);
    expect(foe.netT).toBeGreaterThan(0.3);
    // After the remaining ~0.6s, stun and net clear.
    for (let i = 0; i < 45; i++) step(m, NO_INPUT);
    expect(foe.stun).toBe(0);
    expect(foe.netT).toBe(0);
  });
});
