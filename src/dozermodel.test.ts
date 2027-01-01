import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { WALL } from "./bladeface";
import { buildAnimal } from "./critters";
import { DOZER, DOZER_TRACKS } from "./dozermodel";
import { TEAMS } from "./palette";
import { LINKS, PAINT, RUBBER, STEEL } from "./ride";
import { rollTrack } from "./trackshape";

const [US, THEM] = [TEAMS[0].color, TEAMS[1].color];

interface Corner { p: THREE.Vector3; color: string; soft: number }
/** Every corner under `o` that isn't an outline, in the space of `of`, but for what's in `skip`. */
function corners(o: THREE.Object3D, of?: THREE.Object3D, skip: readonly THREE.Object3D[] = []): Corner[] {
  const out: Corner[] = [];
  const back = of ? of.matrixWorld.clone().invert() : new THREE.Matrix4();
  const walk = (c: THREE.Object3D) => {
    if (skip.includes(c)) return;
    const mesh = c as THREE.Mesh;
    const a = mesh.geometry?.attributes;
    if (mesh.isMesh && a.aInk) {
      const at = back.clone().multiply(mesh.matrixWorld);
      for (let i = 0; i < a.position.count; i++) {
        if (a.aInk.getX(i) > 0.5) continue;
        out.push({ p: new THREE.Vector3().fromBufferAttribute(a.position as THREE.BufferAttribute, i).applyMatrix4(at), color: `#${new THREE.Color().fromBufferAttribute(a.color as THREE.BufferAttribute, i).getHexString()}`, soft: a.aSoft.getX(i) });
      }
    }
    for (const k of c.children) walk(k);
  };
  walk(o);
  return out;
}
const like = (color: string) => `#${new THREE.Color(color).getHexString()}`;
/** One with its wall all the way up, as main.ts stands it. */
function raised(team: string = US) {
  const rig = buildAnimal("mammoth", team);
  rig.bladeTop!.scale.y = 1;
  for (const w of rig.bladeWings!) w.scale.set(1, 1, 1);
  rig.root.updateMatrixWorld(true);
  return rig;
}
const dozer = buildAnimal("mammoth", US);
dozer.root.updateMatrixWorld(true);
const wall = raised();
const moving = [dozer.bladeTop!, ...dozer.bladeWings!];

describe("the Dozer Mammoth's bulldozer", () => {
  it("stands on its tracks and holds its blade just off the ground", () => {
    for (const g of dozer.treads!) {
      const low = Math.min(...corners(g).map((c) => c.p.y));
      expect(low).toBeGreaterThan(-0.015);
      expect(low).toBeLessThan(0.01);
    }
    const foot = Math.min(...corners(dozer.blade!, undefined, moving).map((c) => c.p.y));
    expect(foot).toBeGreaterThan(-0.02);
    expect(foot).toBeLessThan(0.08);
  });

  it("costs no more than the one before it: 8 draws, and as many triangles near and far", () => {
    let near = 0;
    let draws = 0;
    dozer.root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || o.userData.fur) return;
      draws++;
      near += (g.index?.count ?? g.attributes.position.count) / 3;
    });
    expect(draws).toBe(8);
    expect(near).toBeLessThanOrEqual(66_628);
    expect(dozer.far.index!.count / 3).toBeLessThanOrEqual(31_956);
  });

  it("its tracks roll over a drive wheel held high, behind the blade and clear of it", () => {
    const [idler, drive] = DOZER_TRACKS.belt.wheels;
    expect(drive.y).toBeGreaterThan(idler.y + 0.3);
    const behind = Math.min(...corners(dozer.blade!, undefined, moving).filter((c) => Math.abs(c.p.x) < 0.95 && Math.abs(c.p.x) > 0.62 && c.p.y > 0.15 && c.p.y < 0.6 && c.p.z > 1).map((c) => c.p.z));
    for (const g of dozer.treads!) {
      expect(Math.max(...corners(g).map((c) => c.p.z))).toBeLessThan(behind);
      expect(rollTrack(g, 0.07)).toBe(true);
      rollTrack(g, 0);
    }
  });

  it("its wall folds away to nothing, and up it's just the size the hits on it are drawn", () => {
    expect(dozer.bladeTop!.visible).toBe(false);
    for (const w of dozer.bladeWings!) expect(w.visible).toBe(false);
    const all = [wall.bladeTop!, ...wall.bladeWings!].flatMap((g) => corners(g, wall.blade!));
    const box = new THREE.Box3().setFromPoints(all.map((c) => c.p));
    expect(box.max.x).toBeCloseTo(WALL.half, 1);
    expect(box.min.x).toBeCloseTo(-WALL.half, 1);
    expect(box.min.y).toBeCloseTo(WALL.low, 1);
    expect(box.max.y).toBeCloseTo(WALL.high, 1);
    // The sheets the hits are drawn on lie just off its two faces.
    expect(box.max.z).toBeLessThan(WALL.front);
    expect(box.min.z).toBeGreaterThan(WALL.back - 0.02);
  });

  it("its blade is painted along the top and scraped to the metal toward its foot", () => {
    const at = corners(dozer.blade!, dozer.blade!, moving).filter((c) => c.soft < PAINT - 0.005 && c.soft > STEEL + 0.005);
    const gone = (low: number, high: number) => at.filter((c) => Math.abs(c.p.x) < 0.9 && c.p.y > low && c.p.y < high).map((c) => (PAINT - c.soft) / (PAINT - STEEL));
    const [top, foot] = [gone(0.05, 0.4), gone(-0.4, -0.33)];
    expect(top.length).toBeGreaterThan(20);
    expect(foot.length).toBeGreaterThan(20);
    for (const g of top) expect(g).toBeLessThan(0.1);
    for (const g of foot) expect(g).toBeGreaterThan(0.4);
  });

  it("nothing on its tracks is marked, or the marks would jump from link to link as they roll", () => {
    for (const g of dozer.treads!) for (const c of corners(g)) expect(Math.min(Math.abs(c.soft - RUBBER), Math.abs(c.soft - LINKS))).toBeLessThan(1e-5);
  });

  it("its exhaust and its launcher end where the smoke and the grenades come out", () => {
    const body = corners(dozer.body, undefined, [dozer.blade!, ...dozer.treads!, dozer.head]);
    const near = (at: readonly number[], within: number) => body.filter((c) => c.p.distanceTo(new THREE.Vector3(...at)) < within);
    expect(dozer.exhaust!.position.toArray()).toEqual([...DOZER.exhaust]);
    expect(near(DOZER.exhaust, 0.12).length).toBeGreaterThan(10);
    expect(near(DOZER.mouth, 0.14).length).toBeGreaterThan(10);
  });

  it("shows its team's color from ahead and from behind, and on the wall, and only its team's", () => {
    for (const [team, other] of [[US, THEM], [THEM, US]]) {
      const rig = raised(team);
      const all = corners(rig.root, undefined, [rig.head]);
      const mine = all.filter((c) => c.color === like(team));
      expect(mine.some((c) => c.p.z > 1.1 && c.p.y < 1), "blade").toBe(true);
      expect(mine.some((c) => c.p.z < -0.9 && c.p.y > 1.1), "seat").toBe(true);
      expect(mine.some((c) => Math.abs(c.p.x) > 3), "wall").toBe(true);
      expect(all.some((c) => c.color === like(other))).toBe(false);
    }
  });
});
