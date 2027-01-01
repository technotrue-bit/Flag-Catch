import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Steps, breathing, finish, holdKeys } from "./steps";
import { warmSlices } from "./warm";

function* work(log: string[]): Steps<number> {
  for (const s of ["a", "b"]) {
    log.push(s);
    yield;
  }
  return 7;
}

describe("long work in steps", () => {
  it("runs straight through, or with a turn for the browser at every stop", async () => {
    const log: string[] = [];
    expect(finish(work(log))).toBe(7);
    expect(log).toEqual(["a", "b"]);
    log.length = 0;
    expect(await breathing(work(log), async () => void log.push("turn"))).toBe(7);
    expect(log).toEqual(["a", "turn", "b", "turn"]);
  });

  it("really lets other things happen between steps, and passes an error on", async () => {
    let other = 0;
    const beat = setInterval(() => other++, 0);
    await breathing(
      (function* (): Steps<void> {
        for (let i = 0; i < 2000 && !other; i++) yield;
      })(),
    );
    clearInterval(beat);
    expect(other).toBeGreaterThan(0);
    await expect(
      breathing(
        (function* (): Steps<void> {
          yield;
          throw new Error("no island");
        })(),
      ),
    ).rejects.toThrow("no island");
  });

  it("keeps key presses from the game only while it is held", () => {
    // A page with one listener at a time, in the capture phase (Node's own EventTarget loses a listener taken off again).
    let held: ((e: Event) => void) | null = null;
    const page = {
      addEventListener: (type: string, f: (e: Event) => void, capture: boolean) => type === "keydown" && capture && (held = f),
      removeEventListener: (type: string, f: (e: Event) => void, capture: boolean) => type === "keydown" && capture && f === held && (held = null),
    };
    const give = holdKeys(page as unknown as EventTarget);
    let stopped = 0;
    held!({ stopImmediatePropagation: () => stopped++ } as unknown as Event);
    expect(stopped).toBe(1);
    give();
    expect(held).toBeNull();
  });
});

describe("the warm-up in slices", () => {
  const scene = () => {
    const root = new THREE.Scene();
    const mats = [new THREE.MeshBasicMaterial(), new THREE.MeshToonMaterial(), new THREE.MeshBasicMaterial({ transparent: true }), new THREE.MeshLambertMaterial()];
    mats.forEach((m, i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
      mesh.visible = i !== 1;
      if (i === 2) mesh.layers.enable(3);
      root.add(mesh);
    });
    // A second of the first kind: nothing new to build.
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), mats[0]), new THREE.DirectionalLight());
    return root;
  };
  const state = (root: THREE.Object3D) => root.children.map((o) => [o.visible, o.layers.mask, o.castShadow, o.frustumCulled]);

  it("shows each kind of thing once, a few at a time, with the lights always on, and puts everything back", () => {
    const root = scene();
    const before = state(root);
    const camera = new THREE.Camera();
    const seen: number[] = [];
    let slices = 0;
    for (const _ of warmSlices(root, 3)) {
      slices++;
      expect(root.children[5].layers.test(camera.layers)).toBe(true);
      root.children.slice(0, 5).forEach((o, i) => o.visible && o.layers.test(camera.layers) && seen.push(i));
    }
    expect(slices).toBe(2);
    expect(seen).toEqual([0, 1, 2, 3]);
    expect(state(root)).toEqual(before);
  });

  it("puts everything back when a draw fails", () => {
    const root = scene();
    const before = state(root);
    expect(() => {
      for (const _ of warmSlices(root, 1)) throw new Error("lost");
    }).toThrow("lost");
    expect(state(root)).toEqual(before);
  });
});
