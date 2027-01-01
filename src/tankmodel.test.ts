import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { buildAnimal } from "./critters";
import { TEAMS } from "./palette";
import { LAMP, deckAt, sliceAt } from "./ride";
import { closeGunMount, tune } from "./sim";
import { HULL, TANK } from "./tankmodel";
import { rollTrack } from "./trackshape";

const [US, THEM] = [TEAMS[0].color, TEAMS[1].color];
const tank = buildAnimal("turtle", US);
tank.root.updateMatrixWorld(true);

/** Every corner under `o` that isn't an outline: where it is on the tank, its color and what it's made of. */
function corners(o: THREE.Object3D): Array<{ p: THREE.Vector3; color: string; soft: number }> {
  const out: Array<{ p: THREE.Vector3; color: string; soft: number }> = [];
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    const a = mesh.geometry?.attributes;
    if (!mesh.isMesh || !a.aInk) return;
    for (let i = 0; i < a.position.count; i++) {
      if (a.aInk.getX(i) > 0.5) continue;
      out.push({
        p: new THREE.Vector3().fromBufferAttribute(a.position as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld),
        color: `#${new THREE.Color().fromBufferAttribute(a.color as THREE.BufferAttribute, i).getHexString()}`,
        soft: a.aSoft.getX(i),
      });
    }
  });
  return out;
}
const like = (color: string) => `#${new THREE.Color(color).getHexString()}`;

describe("the Tank Turtle's tank", () => {
  it("stands on its tracks, with nothing under the ground", () => {
    const low = Math.min(...corners(tank.root).map((c) => c.p.y));
    expect(low).toBeGreaterThan(-0.015);
    expect(low).toBeLessThan(0.01);
    for (const g of tank.treads!) expect(Math.min(...corners(g).map((c) => c.p.y))).toBeCloseTo(low, 2);
  });

  it("costs no more than the one before it: 7 draws, and as many triangles near and far", () => {
    let near = 0;
    let draws = 0;
    tank.root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || o.userData.fur) return;
      draws++;
      near += (g.index?.count ?? g.attributes.position.count) / 3;
    });
    expect(draws).toBe(7);
    expect(near).toBeLessThanOrEqual(31_096);
    expect(tank.far.index!.count / 3).toBeLessThanOrEqual(13_476);
  });

  it("its tracks roll, each on its own, and every copy has the poses they blend through", () => {
    const [a, b] = [buildAnimal("turtle", US), buildAnimal("turtle", US)];
    for (const rig of [a, b]) {
      expect(rig.treads).toHaveLength(2);
      expect(rig.treads!.map((g) => g.userData.side)).toEqual([-1, 1]);
      for (const g of rig.treads!) expect(Math.sign(g.position.x)).toBe(g.userData.side);
    }
    const blend = (g: THREE.Object3D) => [...(g.children[0] as THREE.Mesh).morphTargetInfluences!];
    expect(rollTrack(a.treads![0], 0.05)).toBe(true);
    expect(blend(a.treads![0])[0]).toBeGreaterThan(0.1);
    expect(blend(a.treads![1])).toEqual([0, 0]);
    expect(blend(b.treads![0])).toEqual([0, 0]);
    // What marks the ground under them draws nothing, and is as wide as they are.
    expect(a.wheels).toHaveLength(4);
    for (const w of a.wheels) {
      expect(w.children).toHaveLength(0);
      expect(w.userData.tread).toBe(TANK.wide);
      expect(Math.abs(w.position.x)).toBe(TANK.track);
    }
  });

  it("its sniper barrel dips as far as it's aimed without going through the hull", () => {
    const gun = tank.gun!;
    gun.rotation.x = tune.sniperPitchDown;
    gun.updateMatrixWorld(true);
    const low = corners(gun).filter((c) => c.p.z > 0.8 && c.p.z < HULL[0].z);
    gun.rotation.x = 0;
    gun.updateMatrixWorld(true);
    expect(low.length).toBeGreaterThan(50);
    for (const { p } of low) expect(p.y, `at ${p.z.toFixed(2)}`).toBeGreaterThan(deckAt(sliceAt(HULL, p.z), p.x));
    expect(Math.max(...corners(gun).map((c) => c.p.z))).toBeCloseTo(TANK.gun[2] + TANK.reach, 1);
  });

  it("its close-in gun's barrel is where the sim fires it from, and swings clear of the sniper barrel", () => {
    const [x, y, z] = closeGunMount({ x: 0, y: 0, z: 0, heading: 0 });
    const gun = tank.closeGun!;
    expect([gun.position.x, gun.position.z]).toEqual([x, z]);
    const muzzle = corners(gun).filter((c) => c.p.z > z + 0.68);
    const middle = muzzle.reduce((s, c) => s.add(c.p), new THREE.Vector3()).divideScalar(muzzle.length);
    expect(middle.y).toBeCloseTo(y, 1);
    expect(middle.x).toBeCloseTo(x, 1);
  });

  it("wears its team's color along both sides and round its turret, and only its team's", () => {
    for (const [team, other] of [[US, THEM], [THEM, US]]) {
      const all = corners(buildAnimal("turtle", team).body);
      const mine = all.filter((c) => c.color === like(team));
      for (const s of [-1, 1]) expect(mine.some((c) => c.p.x * s > 1 && c.p.z > 1)).toBe(true);
      expect(mine.some((c) => Math.abs(c.p.x) > 0.6 && Math.abs(c.p.x) < 0.8 && Math.abs(c.p.y - 0.95) < 0.05)).toBe(true);
      expect(all.some((c) => c.color === like(other))).toBe(false);
    }
  });

  it("has two white lights ahead and two red ones behind", () => {
    const lights = corners(tank.body).filter((c) => Math.abs(c.soft - LAMP) < 0.05 && c.p.y < 1.1);
    expect(new Set(lights.filter((c) => c.p.z > 0).map((c) => c.color))).toEqual(new Set([like("#fff1c4")]));
    expect(new Set(lights.filter((c) => c.p.z < 0).map((c) => c.color))).toEqual(new Set([like("#ff3b3b")]));
  });

  it("keeps its anti-air pod folded away, out of the crowd's shape too", () => {
    expect(tank.turret!.visible).toBe(false);
    tank.far.computeBoundingBox();
    const head = new THREE.Box3().setFromObject(tank.head);
    expect(tank.far.boundingBox!.max.y).toBeLessThan(head.max.y + 0.1);
  });
});
