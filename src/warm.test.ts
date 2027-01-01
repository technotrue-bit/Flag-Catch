import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { inSlices } from "./slices";
import { restore, shaderKey, warmSteps, warmUp } from "./warm";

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

  it("spread out, draws each kind once, a couple at a time, and puts everything back", async () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.DirectionalLight());
    scene.add(crowd(40, true), crowd(40));
    const geo = new THREE.BoxGeometry();
    for (const m of [new THREE.MeshBasicMaterial(), new THREE.MeshNormalMaterial(), new THREE.MeshLambertMaterial(), new THREE.MeshPhongMaterial()]) scene.add(new THREE.Mesh(geo, m), new THREE.Mesh(geo, m));
    const inst = new THREE.InstancedMesh(geo, toon(), 8);
    inst.count = 0;
    inst.layers.enable(3);
    scene.add(inst);
    const camera = new THREE.PerspectiveCamera();
    const state = () => {
      const out: unknown[] = [];
      scene.traverse((o) => out.push([o.visible, o.layers.mask, o.castShadow, o.frustumCulled, (o as THREE.InstancedMesh).count]));
      return out;
    };
    const before = state();
    const compiled: THREE.Object3D[] = [];
    const draws: THREE.Object3D[][] = [];
    let waited = false;
    const draw = () => {
      expect(waited).toBe(true);
      const seen: THREE.Object3D[] = [];
      let lights = 0;
      scene.traverseVisible((o) => {
        if (!o.layers.test(camera.layers)) return;
        if ((o as THREE.Light).isLight) lights++;
        else if ((o as THREE.Mesh).isMesh) seen.push(o);
      });
      expect(lights).toBe(1);
      draws.push(seen);
    };
    await inSlices(warmSteps(scene, draw, (o) => void compiled.push(o), async () => void (waited = true)));
    // One toon for the 80 animals, four others, and the empty list.
    expect(compiled).toHaveLength(6);
    const kinds = draws.slice(0, 3);
    expect(kinds.flat()).toEqual(compiled);
    expect(Math.max(...kinds.map((d) => d.length))).toBe(2);
    // Then the rest of what shows, each once, a handful a draw.
    const rest = draws.slice(3);
    expect(new Set(rest.flat())).toEqual(new Set(drawn(scene).filter((o) => !compiled.includes(o))));
    expect(rest.flat()).toHaveLength(new Set(rest.flat()).size);
    expect(Math.max(...rest.map((d) => d.length))).toBe(16);
    expect(state()).toEqual(before);
  });
});
