import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { buildAnimal } from "./critters";
import { RESCUE, buildMedicBadge } from "./helimodel";
import { TEAMS } from "./palette";
import { LAMP, PAINT } from "./ride";

const [US, THEM] = [TEAMS[0].color, TEAMS[1].color];
const heli = buildAnimal("axolotl", US);
heli.root.updateMatrixWorld(true);

/** Every corner under `o` that's drawn up close and isn't an outline: where it is on the helicopter, its color and what it's made of. */
function corners(o: THREE.Object3D): Array<{ p: THREE.Vector3; color: string; soft: number; occ: number }> {
  const out: Array<{ p: THREE.Vector3; color: string; soft: number; occ: number }> = [];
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
        occ: a.aOcc.getX(i),
      });
    }
  });
  return out;
}
const all = corners(heli.root);
const like = (color: string) => `#${new THREE.Color(color).getHexString()}`;

describe("the rescue helicopter", () => {
  it("stands on its skids, with nothing under the ground", () => {
    const low = Math.min(...all.map((c) => c.p.y));
    expect(low).toBeGreaterThan(-0.005);
    expect(low).toBeLessThan(0.02);
  });

  it("costs no more than the one before it: 5 draws, and as many triangles near and far", () => {
    let near = 0;
    let draws = 0;
    heli.root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || o.userData.fur) return;
      draws++;
      near += (g.index?.count ?? g.attributes.position.count) / 3;
    });
    expect(draws).toBe(5);
    expect(near).toBeLessThanOrEqual(24_264);
    expect(heli.far.index!.count / 3).toBeLessThanOrEqual(10_964);
  });

  it("its blades turn over the pilot's hat, clear of it, the engine and the tail", () => {
    const [hx, hy, hz] = RESCUE.rotor;
    const rotor = heli.rotors![0];
    expect(rotor.position.toArray()).toEqual([hx, hy, hz]);
    const blades = corners(rotor).filter((c) => Math.hypot(c.p.x - hx, c.p.z - hz) > 0.45);
    const reach = Math.max(...blades.map((c) => Math.hypot(c.p.x - hx, c.p.z - hz)));
    expect(reach).toBeCloseTo(RESCUE.reach, 1);
    const sweep = Math.min(...blades.map((c) => c.p.y));
    const still = all.filter((c) => Math.hypot(c.p.x - hx, c.p.z - hz) < reach + 0.05 && Math.hypot(c.p.x - hx, c.p.z - hz) > 0.45 && !blades.some((b) => b.p.equals(c.p)));
    expect(Math.max(...still.map((c) => c.p.y))).toBeLessThan(sweep - 0.1);
  });

  it("its tail fan turns inside its duct without touching it", () => {
    const [, y, z] = RESCUE.fan;
    const fan = heli.tailRotor!;
    expect(fan.position.toArray()).toEqual([...RESCUE.fan]);
    for (const { p } of corners(fan)) {
      expect(Math.hypot(p.y - y, p.z - z)).toBeLessThan(RESCUE.hole);
      expect(Math.abs(p.x)).toBeLessThan(0.095);
    }
  });

  it("wears its team's color underneath, down its back and on its tail, and only its team's", () => {
    for (const [team, other] of [[US, THEM], [THEM, US]]) {
      const mine = corners(buildAnimal("axolotl", team).root).filter((c) => c.color === like(team) && c.soft < -0.1);
      expect(mine.length, team).toBeGreaterThan(300);
      expect(mine.some((c) => c.p.y < 0.45), "belly").toBe(true);
      expect(mine.some((c) => c.p.z < -2 && c.p.y > 1.8), "fin").toBe(true);
      expect(mine.some((c) => c.p.y > 1.7 && Math.abs(c.p.x) < 0.1 && c.p.z > -0.6), "cowl").toBe(true);
      expect(corners(buildAnimal("axolotl", team).root).some((c) => c.color === like(other))).toBe(false);
    }
  });

  it("has a red light on its left and a green one on its right, as aircraft do", () => {
    const lights = all.filter((c) => Math.abs(c.soft - LAMP) < 0.05 && Math.abs(c.p.x) > 0.3);
    const [red, green] = [new THREE.Color("#ff2f3d"), new THREE.Color("#2bff74")].map((c) => `#${c.getHexString()}`);
    expect(new Set(lights.filter((c) => c.p.x > 0).map((c) => c.color))).toEqual(new Set([red]));
    expect(new Set(lights.filter((c) => c.p.x < 0).map((c) => c.color))).toEqual(new Set([green]));
  });

  it("the pilot sits down in a dark cockpit, and its glass isn't part of the crowd's shape", () => {
    // Nothing bright under the glass, inside the padded edge.
    const [cx, cz] = RESCUE.cockpit;
    const [hx, hz] = RESCUE.opening;
    const inside = all.filter((c) => Math.hypot((c.p.x - cx) / hx, (c.p.z - cz) / hz) < 0.8 && c.p.y > 0.85 && c.p.y < 1.25 && c.soft <= 0.05 && c.soft > -0.5);
    expect(inside.length).toBeGreaterThan(0);
    for (const c of inside) expect(c.occ, c.color).toBeLessThan(0.55);
    const glass = heli.root.getObjectByName("windscreen") as THREE.Mesh;
    expect((glass.material as THREE.Material).transparent).toBe(true);
    expect((glass.material as THREE.Material).depthWrite).toBe(false);
    // Below the pilot's eyes.
    const box = new THREE.Box3().setFromObject(glass);
    expect(box.max.y).toBeLessThan(heli.head.position.y);
    expect(heli.far.attributes.position.count).toBeGreaterThan(0);
  });
});

describe("the medic's badge", () => {
  it("is one draw, painted, with a cross standing out on both its faces", () => {
    const badge = buildMedicBadge();
    badge.updateMatrixWorld(true);
    const meshes: THREE.Object3D[] = [];
    badge.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
    expect(meshes).toHaveLength(1);
    const at = corners(badge);
    expect(at.every((c) => Math.abs(c.soft - PAINT) < 0.01)).toBe(true);
    const red = at.filter((c) => c.color === like("#d5202f"));
    const face = Math.max(...red.map((c) => Math.abs(c.p.z)));
    for (const side of [1, -1]) expect(at.some((c) => c.p.z * side > face + 0.02 && c.color !== like("#d5202f"))).toBe(true);
    const box = new THREE.Box3().setFromObject(badge);
    expect(box.max.x).toBeCloseTo(0.42, 2);
    expect(box.max.y).toBeCloseTo(0.42, 2);
    // The crowd's copy of it isn't kept, and the next one shares its shape.
    badge.traverse((o) => expect(o.userData.plain).toBeUndefined());
    expect((buildMedicBadge().children[0] as THREE.Mesh).geometry).toBe((meshes[0] as THREE.Mesh).geometry);
  });

  it("faces whoever's looking, standing upright over its ride, whichever way that's heading", () => {
    const camera = new THREE.PerspectiveCamera();
    const ride = new THREE.Group();
    const badge = buildMedicBadge();
    badge.position.y = 2.95;
    ride.add(badge);
    const mesh = badge.children[0] as THREE.Mesh;
    const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const heading of [0, 1, 2.5, -1.7]) {
      for (const [cx, cz] of [[0, 9], [9, 0], [-6, -6]]) {
        ride.position.set(20, 1, -5);
        ride.rotation.set(0.1, heading, -0.1);
        ride.scale.setScalar(1.2);
        camera.position.set(20 + cx, 5, -5 + cz);
        camera.updateMatrixWorld();
        ride.updateMatrixWorld(true);
        const at = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
        mesh.onBeforeRender(null!, null!, camera, null!, null!, null!);
        mesh.matrixWorld.extractBasis(x, y, z);
        expect(y.clone().normalize().y).toBeCloseTo(1);
        expect(y.length()).toBeCloseTo(1.2);
        const look = camera.position.clone().sub(at).setY(0);
        expect(z.angleTo(look)).toBeCloseTo(0.3);
        expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).distanceTo(at)).toBeLessThan(1e-6);
      }
    }
  });
});
