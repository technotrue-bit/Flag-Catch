import { describe, expect, it } from "vitest";
import { IdleQueue } from "./preload";

function clock() {
  const timers: Array<() => void> = [];
  return { later: (cb: () => void) => void timers.push(cb), tick: () => timers.splice(0).forEach((cb) => cb()), pending: () => timers.length };
}

describe("IdleQueue", () => {
  it("runs one job per tick, only while idle", () => {
    const c = clock();
    let idle = false;
    const done: number[] = [];
    const q = new IdleQueue(() => idle, c.later);
    q.add(() => done.push(1), () => done.push(2));
    c.tick();
    expect(done).toEqual([]);
    idle = true;
    c.tick();
    expect(done).toEqual([1]);
    c.tick();
    expect(done).toEqual([1, 2]);
    c.tick();
    expect(c.pending()).toBe(0);
    expect(q.left).toBe(0);
  });

  it("goes on past a job that throws", () => {
    const c = clock();
    const done: number[] = [];
    const q = new IdleQueue(() => true, c.later);
    q.add(() => {
      throw new Error("no");
    }, () => done.push(2));
    c.tick();
    c.tick();
    expect(done).toEqual([2]);
  });

  it("works through a long job's steps a few milliseconds a tick, and then the next job", () => {
    const c = clock();
    let t = 0;
    const done: string[] = [];
    function* long() {
      for (let i = 0; i < 6; i++) {
        t += 4;
        done.push(`step ${i}`);
        yield;
      }
    }
    const q = new IdleQueue(() => true, c.later, 120, () => t);
    q.add(long, () => done.push("next"));
    c.tick();
    expect(done).toEqual([]);
    c.tick();
    expect(done).toEqual(["step 0", "step 1"]);
    c.tick();
    c.tick();
    expect(done).toHaveLength(6);
    expect(q.left).toBe(2);
    c.tick();
    c.tick();
    expect(done[6]).toBe("next");
    expect(q.left).toBe(0);
    expect(c.pending()).toBe(0);
  });
});
