import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { ANIMAL_IDS } from "./animals";
import { prepareAnimal, prepareSteps } from "./critters";
import { TEAMS } from "./palette";
import { inSlices } from "./slices";

/** Every baked number of a rider but its colors, as one list per mesh. */
function shape(root: THREE.Object3D): Array<[string, number, number]> {
  const out: Array<[string, number, number]> = [];
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    for (const name of ["position", "normal", "aOcc", "aSoft", "aInk"]) {
      const a = g.attributes[name];
      if (!a) continue;
      let sum = 0;
      for (let i = 0; i < a.array.length; i++) sum += a.array[i] * ((i % 97) + 1);
      out.push([name, a.count, Math.round(sum * 100) / 100]);
    }
  });
  return out;
}

const [BLUE, RED] = TEAMS.map((t) => t.color);

describe("building riders", () => {
  it("the second team's rider, which borrows the first's shading, comes out just as one built from scratch", () => {
    for (const id of ANIMAL_IDS) {
      prepareAnimal(id, BLUE);
      const borrowed = shape(prepareAnimal(id, RED).root);
      // (Another way to write the same red: a rider of its own, and the shading it could borrow is used up.)
      const fresh = shape(prepareAnimal(id, RED.toUpperCase()).root);
      expect(borrowed, id).toEqual(fresh);
      expect(borrowed.filter(([name]) => name === "aOcc").length, id).toBeGreaterThan(1);
    }
  });

  it("two riders built a little at a time, by turns, come out as they do built in one go", async () => {
    const same = (id: string, team: string) => shape(prepareAnimal(id, team).root);
    const green = "#3bb54a";
    const turn = { now: (() => { let t = 0; return () => (t += 50); })(), turn: () => new Promise<void>((ok) => setTimeout(ok, 0)), seen: () => true };
    const [lion, frog] = await Promise.all([inSlices(prepareSteps("lion", green), 8, turn), inSlices(prepareSteps("frog", green), 8, turn)]);
    expect(shape(lion.root)).toEqual(same("lion", green.toUpperCase()));
    expect(shape(frog.root)).toEqual(same("frog", green.toUpperCase()));
    // And the one that was built is the one kept.
    expect(prepareAnimal("lion", green)).toBe(lion);
  });

  it("is never held up long by one of them: the Shark Carrier, with its jaws to cut out of its hull, the most work of all", () => {
    // The quickest each step has been, over a few goes: a busy machine can hold up any one of them.
    const best: number[] = [];
    for (let go = 0; go < 4; go++) {
      // (A color of its own each time, or it's the one already made.)
      const steps = prepareSteps("sharkship", `#3d8b0${go}`);
      for (let i = 0; ; i++) {
        const from = performance.now();
        const done = steps.next().done;
        best[i] = Math.min(best[i] ?? Infinity, performance.now() - from);
        if (done) break;
      }
    }
    const all = best.reduce((a, b) => a + b, 0);
    expect(Math.max(...best) / all).toBeLessThan(0.1);
  }, 60_000);
});
