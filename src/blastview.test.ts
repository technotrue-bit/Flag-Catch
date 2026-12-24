import { describe, expect, it } from "vitest";
import { BlastView, LOOK_HOLD, LOOK_IN, LOOK_OUT } from "./blastview";

/** The usual view: 10 m behind you as you fly toward +z at 30 m, looking on ahead. */
const usual = () => ({ x: 0, y: 34, z: -10, tx: 0, ty: 30, tz: 8 });
const run = (v: BlastView, seconds: number, free = true) => {
  for (let t = 0; t < seconds; t += 1 / 60) v.update(1 / 60, free);
};

describe("the look back at your own nuke", () => {
  it("leaves the view alone until one goes off", () => {
    const v = new BlastView();
    run(v, 1);
    const eye = usual();
    v.place(eye, 0, 30, 0);
    expect(eye).toEqual(usual());
  });

  it("swings round in front of you, facing the cloud, and back by itself", () => {
    const v = new BlastView();
    v.start(0, 2, -20);
    run(v, LOOK_IN + 0.2);
    expect(v.k).toBe(1);
    const eye = usual();
    v.place(eye, 0, 30, 0);
    // In front of you now, looking back past you at the cloud.
    expect(eye.z).toBeGreaterThan(5);
    expect(eye.tz).toBeLessThan(eye.z);
    expect(Math.hypot(eye.x, eye.z)).toBeCloseTo(9, 5);
    run(v, LOOK_HOLD + LOOK_OUT + 0.2);
    expect(v.k).toBe(0);
  });

  it("never jumps, wherever the cloud is and whenever you're called away", () => {
    for (const [x, z] of [[0, -20], [15, 3], [-8, -30], [0.2, 0.1]]) {
      for (const at of [0.1, 0.3, 1, 2.5, 9]) {
        const v = new BlastView();
        v.start(x, 2, z);
        let last = usual();
        for (let t = 0; t < 5; t += 1 / 60) {
          v.update(1 / 60, t < at);
          const eye = usual();
          v.place(eye, 0, 30, 0);
          // Half a turn in 0.45 s, eased, is at most 1.7 m a frame at this distance.
          expect(Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z)).toBeLessThan(1.8);
          last = eye;
        }
        expect(last).toEqual(usual());
      }
    }
  });

  it("comes straight back when you fire or get hit", () => {
    const v = new BlastView();
    v.start(0, 2, -20);
    run(v, 1);
    run(v, LOOK_OUT + 0.05, false);
    expect(v.k).toBe(0);
  });
});
