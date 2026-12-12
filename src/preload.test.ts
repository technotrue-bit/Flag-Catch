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
});
