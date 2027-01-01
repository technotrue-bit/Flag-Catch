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
import { COP, bumperOf, sideMuzzle } from "./patrol";
import { PATROL } from "./patrolmodel";
import { FLASH, PatrolBody, type PatrolMoment, patrolPose } from "./patrolpose";

const STILL: PatrolMoment = { speed: 0, turn: 0, pursuit: false, reach: false, holding: false, cruise: false, hidden: false, look: null, limp: false, air: false };
const DT = 1 / 60;

function pose(rig: AnimalRig, b: PatrolBody, t = 0): void {
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  patrolPose(rig, b, t);
  rig.root.updateMatrixWorld(true);
}
/** The python after `seconds` of `moment`. */
function posed(moment: Partial<PatrolMoment>, seconds = 1.5): { rig: AnimalRig; b: PatrolBody } {
  const rig = buildAnimal("python", TEAMS[0].color);
  const b = new PatrolBody();
  for (let i = 0; i < seconds * 60; i++) b.step({ ...STILL, ...moment }, DT);
  pose(rig, b, seconds);
  return { rig, b };
}
const facing = (rig: AnimalRig) => new THREE.Vector3(0, 0, 1).transformDirection(rig.head.matrixWorld);
const at = (o: THREE.Object3D, v = new THREE.Vector3()) => o.localToWorld(v);

describe("the Patrol Python on its truck", () => {
  it("has its guns inside and its lights off till it's in pursuit", () => {
    const [cruiser, pursuit] = [posed({}), posed({ pursuit: true })];
    for (const gun of ["gunL", "gunR"] as const) {
      expect(cruiser.rig.patrol![gun].visible).toBe(false);
      expect(pursuit.rig.patrol![gun].visible).toBe(true);
    }
    expect(cruiser.b.beacons()).toEqual([false, false]);
    expect([cruiser.rig.patrol!.red.visible, cruiser.rig.patrol!.blue.visible]).toEqual([false, false]);
    const b = new PatrolBody();
    const seen = new Set<string>();
    for (let i = 0; i < (FLASH * 1.1) / DT; i++) seen.add(b.step({ ...STILL, pursuit: true }, DT).beacons().join());
    // Red and then blue, never the two at once.
    expect(seen).toEqual(new Set(["true,false", "false,true", "false,false"]));
  });

  it("its lights never flash more than three times in a second", () => {
    for (const calm of [false, true]) {
      const b = new PatrolBody();
      const on: number[] = [];
      let was = "false,false";
      for (let i = 0; i < 6 / DT; i++) {
        const now = b.step({ ...STILL, pursuit: true }, DT, calm).beacons(calm).join();
        if (now !== was && now !== "false,false") on.push(i * DT);
        was = now;
      }
      expect(on.length).toBeGreaterThan(3);
      for (let k = 3; k < on.length; k++) expect(on[k] - on[k - 3]).toBeGreaterThan(0.98);
    }
  });

  it("its guns are where its rounds come from, and its bumper where the line does", () => {
    const { rig } = posed({ pursuit: true });
    for (const s of [1, -1] as const) {
      const gun = at(s > 0 ? rig.patrol!.gunL : rig.patrol!.gunR);
      const [x, y, z] = sideMuzzle({ x: 0, y: 0, z: 0, heading: 0 }, s);
      expect(Math.abs(gun.x - x)).toBeLessThan(0.35);
      expect(Math.abs(gun.y - y)).toBeLessThan(0.3);
      expect(z).toBeGreaterThan(gun.z - 0.1);
    }
    expect(Math.abs(bumperOf({ x: 0, y: 0, z: 0, heading: 0 })[2] - at(rig.patrol!.grab).z)).toBeLessThan(0.7);
  });

  it("brings the grapple down off its bumper as it locks on, and folds it up again after", () => {
    const end = (rig: AnimalRig) => at(rig.patrol!.grab, new THREE.Vector3(0, 0, PATROL.reach));
    const [up, down] = [posed({ pursuit: true }), posed({ pursuit: true, reach: true })];
    expect(end(down.rig).y).toBeLessThan(end(up.rig).y - 0.4);
    expect(end(down.rig).z).toBeGreaterThan(end(up.rig).z + 0.3);
    expect(end(down.rig).y).toBeGreaterThan(0.1);
    // Down by the time the lock can be on.
    const b = new PatrolBody();
    for (let i = 0; i < COP.grabLock / DT; i++) b.step({ ...STILL, pursuit: true, reach: true }, DT);
    expect(b.arm.x).toBeGreaterThan(0.85);
    for (let i = 0; i < 1.5 / DT; i++) b.step({ ...STILL, pursuit: true }, DT);
    expect(b.arm.x).toBeLessThan(0.05);
  });

  it("leans into a chase, lounges at a cruise, and lies low when it hides", () => {
    const head = (m: Partial<PatrolMoment>) => at(posed(m).rig.head);
    const [chase, cruise, still, hid] = [head({ pursuit: true, speed: 14 }), head({ cruise: true, speed: 15 }), head({}), head({ hidden: true })];
    expect(chase.z).toBeGreaterThan(cruise.z + 0.15);
    expect(hid.y).toBeLessThan(still.y - 0.15);
  });

  it("keeps its eyes on whoever it's after", () => {
    for (const look of [0.9, -0.9]) {
      const f = facing(posed({ pursuit: true, look }).rig);
      expect(Math.sign(f.x)).toBe(Math.sign(look));
      expect(Math.abs(Math.atan2(f.x, f.z))).toBeGreaterThan(0.4);
    }
    expect(Math.abs(facing(posed({}).rig).x)).toBeLessThan(0.25);
  });

  it("wears its cap through all of it", () => {
    for (const m of [{}, { pursuit: true, speed: 14, turn: 2 }, { cruise: true, speed: 15 }, { hidden: true }, { limp: true }]) {
      const { rig } = posed(m);
      const cap = at(rig.patrol!.hat);
      const crown = at(rig.head);
      expect(cap.y - crown.y, JSON.stringify(m)).toBeGreaterThan(0.2);
      expect(cap.distanceTo(crown)).toBeLessThan(0.5);
    }
  });

  it("celebrating, it stretches up tall with its lights going, sends its cap up and has it back on at the end", () => {
    const rig = buildAnimal("python", TEAMS[0].color);
    const b = new PatrolBody();
    const party = newParty(CELEBRATIONS.python, true);
    const o = partyPose();
    let [high, tall, lit] = [0, 0, 0];
    do {
      poseOf(party, o);
      Object.assign(b, { tall: o.tall, charm: o.charm, capUp: o.capUp, capTurn: o.capTurn, beacon: o.beacon });
      b.step(STILL, DT);
      pose(rig, b, party.t);
      high = Math.max(high, at(rig.patrol!.hat).y - at(rig.head).y);
      tall = Math.max(tall, at(rig.head).y);
      if (b.lit) lit++;
    } while (stepParty(party, true, DT, () => {}));
    expect(high).toBeGreaterThan(1);
    expect(tall).toBeGreaterThan(at(posed({}).rig.head).y + 0.2);
    expect(lit).toBeGreaterThan(60);
    expect(b.capUp).toBeLessThan(0.05);
  });
});
