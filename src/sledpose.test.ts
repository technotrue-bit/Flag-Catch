import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { CELEBRATIONS, newParty, partyPose, poseOf, stepParty } from "./celebrate";
import { type AnimalRig, buildAnimal } from "./critters";
import { TEAMS } from "./palette";
import { SledBody, type SledMoment, sledPose } from "./sledpose";
import { SNOWMO } from "./sledmodel";

const STILL: SledMoment = { heading: 0, speed: 0, turn: 0, hunch: false, guns: false, air: false, busy: false, limp: false };
const DT = 1 / 60;

/** Its joints put as `b` has them, the body and head at rest first (main.ts does that part). */
function pose(rig: AnimalRig, b: SledBody, t = 0): void {
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  sledPose(rig, b, t);
  rig.root.updateMatrixWorld(true);
}
/** The penguin after `seconds` of `moment`. */
function posed(moment: Partial<SledMoment>, seconds = 1.5): { rig: AnimalRig; b: SledBody } {
  const rig = buildAnimal("penguin", TEAMS[0].color);
  const b = new SledBody();
  for (let i = 0; i < seconds * 60; i++) b.step({ ...STILL, ...moment }, DT);
  pose(rig, b, seconds);
  return { rig, b };
}
const hand = (rig: AnimalRig, s: 1 | -1) => (s > 0 ? rig.sled!.armL : rig.sled!.armR).localToWorld(new THREE.Vector3(0, 0, SNOWMO.reach));
const facing = (rig: AnimalRig) => new THREE.Vector3(0, 0, 1).transformDirection(rig.head.matrixWorld);

describe("the Sled Penguin on its snowmobile", () => {
  it("holds on to the handles with both flippers, sat up, tucked down and through a turn", () => {
    for (const m of [{ speed: 6 }, { speed: 16, hunch: true }, { speed: 14, turn: 2 }, { guns: true, busy: true }]) {
      const { rig, b } = posed(m);
      const steer = b.steer.x;
      for (const s of [1, -1] as const) {
        const grip = new THREE.Vector3(s * SNOWMO.grip[0], SNOWMO.grip[1] + 0.07, SNOWMO.grip[2] - s * Math.sin(steer) * 0.4);
        expect(hand(rig, s).distanceTo(grip), JSON.stringify(m)).toBeLessThan(0.16);
      }
    }
  });

  it("smiles all the while, and most of all in the air or with a flipper up", () => {
    const jaw = (m: Partial<SledMoment>) => posed(m).b.grin.x;
    for (const m of [{}, { speed: 15 }, { speed: 15, hunch: true }]) expect(jaw(m)).toBeGreaterThan(0.35);
    expect(jaw({ speed: 15, air: true })).toBeGreaterThan(0.85);
    // Every so often, out of a fight, up goes a flipper; never while its guns are out.
    let [up, armed] = [0, 0];
    const [free, busy] = [new SledBody(), new SledBody()];
    for (let i = 0; i < 20 * 60; i++) {
      if (free.step({ ...STILL, speed: 12 }, DT).wave >= 0) up++;
      if (busy.step({ ...STILL, speed: 12, guns: true, busy: true }, DT).wave >= 0) armed++;
    }
    expect(up).toBeGreaterThan(120);
    expect(up).toBeLessThan(500);
    expect(armed).toBe(0);
  });

  it("sways to the music when there's some on", () => {
    for (const bpm of [104, 134]) {
      const b = new SledBody();
      let far = 0;
      for (let i = 0; i < 6 * 60; i++) {
        const beats = ((i * DT) / 60) * bpm + 0.3;
        b.step({ ...STILL, speed: 10, music: beats }, DT);
        const off = beats * Math.PI - b.beat;
        if (i > 120) far = Math.max(far, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
      }
      // Within a tenth of a beat or so.
      expect(far / Math.PI, `${bpm}`).toBeLessThan(0.12);
    }
  });

  it("hunches forward over the bars at a run, and keeps its eyes up", () => {
    const [up, down] = [posed({ speed: 15 }), posed({ speed: 17, hunch: true })];
    expect(down.rig.sled!.rider.rotation.x).toBeGreaterThan(up.rig.sled!.rider.rotation.x + 0.45);
    expect(down.rig.head.position.y).toBeLessThan(up.rig.head.position.y - 0.15);
    expect(facing(down.rig).y).toBeGreaterThan(-0.35);
  });

  it("its guns come out of the hood and go back inside", () => {
    const [away, out] = [posed({}), posed({ guns: true })];
    expect(away.rig.sled!.barrels.visible).toBe(false);
    expect(out.rig.sled!.barrels.visible).toBe(true);
    expect(out.rig.sled!.guns.position.y).toBeGreaterThan(away.rig.sled!.guns.position.y + 0.15);
    // Out within a tenth of a second or so of the trigger; back in once it's let go.
    const b = new SledBody();
    let frames = 0;
    while (b.step({ ...STILL, guns: true }, DT).out.x < 0.9) frames++;
    expect(frames).toBeLessThan(10);
    for (let i = 0; i < 45; i++) b.step(STILL, DT);
    expect(b.out.x).toBeLessThan(0.05);
  });

  it("celebrating, it hops up off the seat, goes all the way round with its face showing, claps, and lands back on it", () => {
    const rig = buildAnimal("penguin", TEAMS[0].color);
    const b = new SledBody();
    const party = newParty(CELEBRATIONS.penguin, true);
    const o = partyPose();
    const seat = SNOWMO.hip[1];
    const was = new THREE.Vector3();
    const now = new THREE.Vector3();
    const looks = new Set<number>();
    let high = 0;
    let claps = 0;
    let shut = false;
    let closest = Infinity;
    let grin = 0;
    let first = true;
    do {
      poseOf(party, o);
      [b.leap, b.whirl, b.arms, b.clap, b.joy] = [o.leap, o.whirl, o.flippers, o.clap, o.grin];
      b.step(STILL, DT);
      pose(rig, b, party.t);
      const rider = rig.sled!.rider.position;
      high = Math.max(high, rider.y - seat);
      const f = facing(rig);
      if (o.leap > 0.3) looks.add(Math.floor(((Math.atan2(f.x, f.z) + Math.PI) / (Math.PI * 2)) * 8) % 8);
      if (o.clap > 0.9 && !shut) claps++;
      shut = o.clap > 0.9 || (shut && o.clap > 0.4);
      closest = Math.min(closest, hand(rig, 1).distanceTo(hand(rig, -1)));
      grin = Math.max(grin, b.grin.x);
      now.copy(rig.head.position);
      if (!first) expect(now.distanceTo(was), `at ${party.t.toFixed(2)}`).toBeLessThan(0.14);
      was.copy(now);
      first = false;
    } while (stepParty(party, true, DT, () => {}));
    expect(high).toBeGreaterThan(0.6);
    expect(high).toBeLessThan(1.3);
    // Its face goes by every side.
    expect(looks.size).toBe(8);
    expect(claps).toBeGreaterThanOrEqual(4);
    expect(closest).toBeLessThan(0.3);
    expect(grin).toBeGreaterThan(0.9);
    // And there it is again, on the seat with its flippers on the handles.
    expect(rig.sled!.rider.position.y - seat).toBeLessThan(0.1);
    [b.leap, b.whirl, b.arms, b.clap, b.joy] = [0, 0, 0, 0, 0];
    for (let i = 0; i < 30; i++) b.step(STILL, DT);
    pose(rig, b);
    expect(hand(rig, 1).distanceTo(new THREE.Vector3(SNOWMO.grip[0], SNOWMO.grip[1] + 0.07, SNOWMO.grip[2]))).toBeLessThan(0.16);
  });
});
