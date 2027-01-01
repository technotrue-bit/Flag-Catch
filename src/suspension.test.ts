import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Build, HEAVY, KART, type Motion, Suspension, buildOf, plant } from "./suspension";

const motion = (over: Partial<Motion> = {}): Motion => ({ speed: 0, turn: 0, y: 0, vy: 0, slope: 0, ground: true, turbo: false, limp: false, ...over });
/** Drive for `seconds`, `how` saying how it's moving at each moment. Returns every frame's lean. */
const drive = (s: Suspension, seconds: number, how: (t: number) => Partial<Motion>, { fps = 60, build = KART as Build, still = false } = {}) => {
  const seen: Array<{ t: number; pitch: number; roll: number; up: number; nod: number; sway: number; air: number }> = [];
  for (let i = 1; i <= Math.round(seconds * fps); i++) {
    const t = i / fps;
    s.step(motion(how(t)), build, 1 / fps, still);
    seen.push({ t, pitch: s.pitch.x, roll: s.roll.x, up: s.up, nod: s.nod.x, sway: s.sway.x, air: s.air });
  }
  return seen;
};
const most = (seen: ReturnType<typeof drive>, k: "pitch" | "roll" | "up" | "nod" | "sway" | "air") => Math.max(...seen.map((f) => f[k]));
const least = (seen: ReturnType<typeof drive>, k: "pitch" | "roll" | "up" | "nod" | "sway" | "air") => Math.min(...seen.map((f) => f[k]));
const cruise = () => {
  const s = new Suspension();
  drive(s, 2, () => ({ speed: 15 }));
  return s;
};
/** A full stop, as the sim brakes: 15 m/s to nothing in a tenth of a second. */
const stop = (t: number) => ({ speed: Math.max(0, 15 - 156 * t) });
/** Off the ground at 9 m/s and back down again. */
const hop = (t: number) => {
  const y = 9 * t - 13 * t * t;
  return y > 0 ? { speed: 15, y, vy: 9 - 26 * t, ground: false } : { speed: 15 };
};

describe("a ride's body on its springs", () => {
  it("holds still through a frame with no time in it: a paused replay", () => {
    const s = cruise();
    s.step(motion({ speed: 15, turn: 3 }), KART, 1 / 60);
    const was = [s.pitch.x, s.roll.x, s.up, s.nod.x, s.sway.x, s.air, s.steer];
    for (let i = 0; i < 3; i++) s.step(motion({ speed: 9, turn: -3, y: 0.2 }), KART, 0);
    expect([s.pitch.x, s.roll.x, s.up, s.nod.x, s.sway.x, s.air, s.steer]).toEqual(was);
    for (const f of drive(s, 1, () => ({ speed: 15 }))) expect(Object.values(f).every(Number.isFinite)).toBe(true);
  });

  it("dips its nose braking, then comes back up past level and settles", () => {
    const seen = drive(cruise(), 2.5, stop);
    const dip = most(seen, "pitch");
    expect(dip).toBeGreaterThan(0.12);
    const after = seen.slice(seen.findIndex((f) => f.pitch === dip));
    expect(least(after, "pitch")).toBeLessThan(-0.015);
    expect(Math.abs(seen[seen.length - 1].pitch)).toBeLessThan(0.004);
  });

  it("lifts its nose pulling away, and further as Turbo kicks in", () => {
    const away = drive(new Suspension(), 0.5, (t) => ({ speed: Math.min(15, 26 * t) }));
    expect(least(away, "pitch")).toBeLessThan(-0.1);
    const faster = (turbo: boolean) => least(drive(cruise(), 0.6, (t) => ({ speed: Math.min(21.7, 15 + 26 * t), turbo })), "pitch");
    expect(faster(true)).toBeLessThan(faster(false) - 0.04);
  });

  it("rolls to the outside of a turn, the harder the further", () => {
    // Its left is +x, so its left side up is a turn about +z. Heading up is a left turn.
    const left = drive(cruise(), 1, () => ({ speed: 15, turn: 3.4 }));
    expect(left[left.length - 1].roll).toBeGreaterThan(0.12);
    const right = drive(cruise(), 1, () => ({ speed: 15, turn: -3.4 }));
    expect(right[right.length - 1].roll).toBeCloseTo(-left[left.length - 1].roll, 6);
    const gentle = drive(cruise(), 1, () => ({ speed: 15, turn: 1 }));
    expect(gentle[gentle.length - 1].roll).toBeGreaterThan(0.02);
    expect(gentle[gentle.length - 1].roll).toBeLessThan(left[left.length - 1].roll / 2);
    // Spinning on the spot throws nobody about.
    expect(most(drive(new Suspension(), 1, () => ({ turn: 3.4 })), "roll")).toBeLessThan(0.02);
  });

  it("keeps the driver's head up in a turn, and thrown forward braking", () => {
    const turn = drive(cruise(), 1.5, () => ({ speed: 15, turn: 3.4 }));
    const end = turn[turn.length - 1];
    expect(end.sway).toBeLessThan(-end.roll * 0.8);
    expect(most(drive(cruise(), 1, stop), "nod")).toBeGreaterThan(0.08);
  });

  it("drops onto its springs landing, bounces up past level and settles", () => {
    const s = cruise();
    const seen = drive(s, 3, hop);
    const down = seen.findIndex((f) => hop(f.t).ground !== false);
    expect(seen[down - 1].up).toBeGreaterThan(0.03);
    const landed = seen.slice(down);
    expect(least(landed, "up")).toBeLessThan(-0.06);
    const bottom = landed.findIndex((f) => f.up === least(landed, "up"));
    expect(bottom / 60).toBeLessThan(0.2);
    expect(most(landed.slice(bottom), "up")).toBeGreaterThan(0.015);
    expect(Math.abs(landed[landed.length - 1].up)).toBeLessThan(0.004);
  });

  it("lands as hard when nobody says how fast it was falling: a replay only knows where it was", () => {
    const silent = (t: number) => ({ ...hop(t), vy: 0 });
    const [told, seen] = [drive(cruise(), 2, hop), drive(cruise(), 2, silent)];
    expect(least(seen, "up")).toBeCloseTo(least(told, "up"), 1);
    expect(least(seen, "up")).toBeLessThan(-0.06);
    expect(least(seen, "air")).toBeLessThan(-0.05);
    expect(most(seen, "air")).toBeGreaterThan(0.05);
  });

  it("goes down further the harder it lands, but never through its wheels", () => {
    const fall = (vy: number) => least(drive(cruise(), 1, (t) => (t < 0.1 ? { speed: 15, y: 2, vy, ground: false } : { speed: 15, y: 2 })), "up");
    expect(fall(-4)).toBeLessThan(-0.02);
    expect(fall(-9)).toBeLessThan(fall(-4));
    expect(fall(-60)).toBeGreaterThan(-0.2);
  });

  it("noses up off the ground and down toward it again, level as soon as it lands", () => {
    const seen = drive(cruise(), 1, hop);
    expect(least(seen, "air")).toBeLessThan(-0.08);
    const down = seen.findIndex((f) => hop(f.t).ground !== false);
    expect(seen[down - 1].air).toBeGreaterThan(0.05);
    expect(Math.abs(seen[down + 12].air)).toBeLessThan(0.02);
  });

  it("rides over a bump: squashed where the ground comes up, light over the top", () => {
    const bump = (t: number) => ({ speed: 15, y: t > 0.5 && t < 0.8 ? 0.35 * Math.sin(((t - 0.5) / 0.3) * Math.PI) ** 2 : 0 });
    const seen = drive(cruise(), 2, bump);
    expect(least(seen, "up")).toBeLessThan(-0.02);
    expect(most(seen, "up")).toBeGreaterThan(0.02);
    expect(Math.abs(seen[seen.length - 1].up)).toBeLessThan(0.005);
  });

  it("looks the same at 30, 60 and 120 frames a second", () => {
    for (const how of [stop, hop, () => ({ speed: 15, turn: 3.4 })]) {
      for (const k of ["pitch", "roll", "up"] as const) {
        const at = [30, 60, 120].map((fps) => drive(cruise(), 1.5, how, { fps }));
        for (const seen of at) {
          expect(Math.abs(most(seen, k) - most(at[1], k))).toBeLessThan(0.03);
          expect(Math.abs(least(seen, k) - least(at[1], k))).toBeLessThan(0.03);
        }
      }
    }
  });

  it("never comes down on a tire in a turn or braking", () => {
    for (const build of [KART, HEAVY]) {
      const s = new Suspension();
      const seen = drive(s, 4, (t) => ({ speed: t % 1 < 0.8 ? 15 : 3, turn: Math.sin(t * 3) * 4.6 }), { build });
      for (const f of seen) expect(Math.abs(f.roll) * build.wide + Math.abs(f.pitch) * build.long - f.up).toBeLessThan(build.room + 0.02);
    }
  });

  it("stays within its springs whatever it's told, and through a respawn", () => {
    const s = cruise();
    const wild = drive(s, 1, (t) => ({ speed: t % 0.1 < 0.05 ? 60 : -60, turn: t % 0.07 < 0.03 ? 180 : -180, y: t > 0.5 ? 40 : 0, vy: t % 0.2 < 0.1 ? -90 : 90, ground: t % 0.2 < 0.1, slope: Math.sin(t * 90) }), { fps: 240 });
    for (const f of wild) {
      for (const k of ["pitch", "roll", "up", "nod", "sway", "air"] as const) expect(Math.abs(f[k])).toBeLessThan(0.5);
    }
    // Put down somewhere else, it stands still there.
    const there = new Suspension();
    drive(there, 1, () => ({ speed: 15, y: 0 }));
    const moved = drive(there, 0.2, () => ({ speed: 15, y: 9 }));
    expect(Math.abs(least(moved, "up"))).toBeLessThan(0.01);
  });

  it("leans half as far and never swings with Reduce motion", () => {
    const lively = drive(cruise(), 2.5, stop);
    const still = drive(cruise(), 2.5, stop, { still: true });
    expect(most(still, "pitch")).toBeLessThan(most(lively, "pitch") * 0.65);
    expect(least(still, "pitch")).toBeGreaterThan(-0.004);
  });

  it("leans a heavy ride less, and slower", () => {
    const turn = () => ({ speed: 12, turn: 2.8 });
    const light = drive(cruise(), 2, turn);
    const heavy = drive(cruise(), 2, turn, { build: HEAVY });
    expect(heavy[heavy.length - 1].roll).toBeLessThan(light[light.length - 1].roll * 0.8);
    const half = (seen: typeof light) => seen.findIndex((f) => f.roll > seen[seen.length - 1].roll / 2);
    expect(half(heavy)).toBeGreaterThan(half(light));
  });

  it("lets go when it's knocked over or stunned", () => {
    const s = cruise();
    drive(s, 1, () => ({ speed: 15, turn: 3.4 }));
    const over = drive(s, 2, () => ({ speed: 15, turn: 3.4, turbo: true, limp: true }));
    expect(Math.abs(over[over.length - 1].roll)).toBeLessThan(0.004);
    expect(Math.abs(over[over.length - 1].pitch)).toBeLessThan(0.004);
  });
});

describe("wheels that stay on the ground", () => {
  const rig = () => {
    const body = new THREE.Group();
    const wheels = [[-0.86, 0.7], [0.86, 0.7], [-0.86, -0.7], [0.86, -0.7]].map(([x, z]) => {
      const w = new THREE.Group();
      w.position.set(x, 0.4, z);
      body.add(w);
      return w;
    });
    return { body, wheels };
  };

  it("are where they'd be if the body hadn't moved", () => {
    const { body, wheels } = rig();
    const homes = wheels.map((w) => w.position.clone());
    for (const [pitch, roll, up] of [[0.18, 0, -0.1], [-0.15, 0.17, 0.12], [0.05, -0.19, 0.05]]) {
      body.rotation.set(pitch, 0, roll);
      body.position.y = up;
      for (const w of wheels) plant(w, pitch, roll, up, 0);
      body.updateMatrixWorld(true);
      wheels.forEach((w, i) => {
        expect(w.getWorldPosition(new THREE.Vector3()).distanceTo(homes[i])).toBeLessThan(0.005);
        // Upright: its axle is level.
        const axle = new THREE.Vector3(1, 0, 0).transformDirection(w.matrixWorld);
        expect(Math.abs(axle.y)).toBeLessThan(0.02);
      });
    }
  });

  it("keep rolling as they were, and turn with the steering", () => {
    const { wheels: [w] } = rig();
    w.rotation.x = 5;
    plant(w, 0.1, 0.1, 0, 0.3);
    expect(w.rotation.x).toBe(5);
    w.rotation.x += 1;
    plant(w, 0, 0, 0, 0);
    expect(w.rotation.x).toBe(6);
    expect(w.rotation.y).toBe(0);
    expect(w.position.toArray()).toEqual([-0.86, 0.4, 0.7]);
  });

  it("steer into the turn, whichever way it's going", () => {
    const s = new Suspension();
    drive(s, 0.5, () => ({ speed: 12, turn: 3 }));
    expect(s.steer).toBeGreaterThan(0.15);
    expect(s.steer).toBeLessThan(0.5);
    drive(s, 0.5, () => ({ speed: -6, turn: 3 }));
    expect(s.steer).toBeLessThan(-0.15);
    drive(s, 0.5, () => ({ speed: 12 }));
    expect(Math.abs(s.steer)).toBeLessThan(0.01);
  });

  it("tell how wide and long a ride stands", () => {
    const { wheels } = rig();
    const b = buildOf(wheels, KART);
    expect(b.wide).toBeCloseTo(0.86);
    expect(b.long).toBeCloseTo(0.7);
    expect(b.lean).toBe(KART.lean);
  });
});
