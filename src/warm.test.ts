import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { restore, shaderKey, warmUp } from "./warm";

const toon = () => new THREE.MeshToonMaterial({ color: "#ff0000" });

/** A crowd of `n` animals built like the game's: a group holding a body, each with its own copy of the material. */
function crowd(n: number, hidden = false): THREE.Group {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry();
  for (let i = 0; i < n; i++) {
    const rig = new THREE.Group();
    rig.visible = !hidden;
    rig.add(new THREE.Mesh(geo, toon()));
    root.add(rig);
  }
  return root;
}

function drawn(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverseVisible((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
}

describe("shader warm-up", () => {
  it("gives copies of a material the same key, and a different kind a different one", () => {
    const geo = new THREE.BoxGeometry();
    const a = new THREE.Mesh(geo, toon());
    const b = new THREE.Mesh(geo, toon());
    expect(shaderKey(a)).toBe(shaderKey(b));
    expect(shaderKey(a)).not.toBe(shaderKey(new THREE.Mesh(geo, new THREE.MeshBasicMaterial())));
    expect(shaderKey(a)).not.toBe(shaderKey(new THREE.InstancedMesh(geo, toon(), 2)));
    const mapped = toon();
    mapped.map = new THREE.Texture();
    expect(shaderKey(a)).not.toBe(shaderKey(new THREE.Mesh(geo, mapped)));
    expect(shaderKey(new THREE.Group())).toBeNull();
  });

  it("draws one of a big hidden crowd, not all of it, and puts everything back", () => {
    const scene = new THREE.Scene();
    scene.add(crowd(256, true));
    const undo = warmUp(scene);
    expect(drawn(scene)).toHaveLength(1);
    restore(undo);
    expect(drawn(scene)).toHaveLength(0);
  });

  it("hides repeats of a kind already met, so a crowd in view isn't drawn in full", () => {
    const scene = new THREE.Scene();
    scene.add(crowd(128));
    const before = scene.children[0].children.map((r) => r.children[0].castShadow);
    const undo = warmUp(scene);
    expect(drawn(scene)).toHaveLength(1);
    expect(drawn(scene)[0].castShadow).toBe(true);
    expect(drawn(scene)[0].frustumCulled).toBe(false);
    restore(undo);
    expect(drawn(scene)).toHaveLength(128);
    expect(scene.children[0].children.map((r) => r.children[0].castShadow)).toEqual(before);
    expect(drawn(scene).every((m) => m.frustumCulled)).toBe(true);
  });

  it("gives an empty instance list one instance for the draw", () => {
    const scene = new THREE.Scene();
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), toon(), 8);
    inst.count = 0;
    scene.add(inst);
    const undo = warmUp(scene);
    expect(inst.count).toBe(1);
    restore(undo);
    expect(inst.count).toBe(0);
  });
});
