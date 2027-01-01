import { describe, expect, it } from "vitest";
import { type Steps, drain, inSlices } from "./slices";

/** A clock that only moves when work is done, and counts the turns the page got. */
function clock(seen = true) {
  const c = { t: 0, turns: 0, longest: 0, since: 0, now: () => c.t, seen: () => seen, work(ms: number) { c.t += ms; c.longest = Math.max(c.longest, c.t - c.since); }, turn: async () => { c.turns++; c.since = c.t; } };
  return c;
}

function* steps(c: ReturnType<typeof clock>, n: number, ms: number): Steps<string> {
  for (let i = 0; i < n; i++) {
    c.work(ms);
    yield;
  }
  return "built";
}

describe("slices", () => {
  it("gives the page a turn every few milliseconds, and hands back what was built", async () => {
    const c = clock();
    expect(await inSlices(steps(c, 100, 3), 8, c)).toBe("built");
    expect(c.turns).toBeGreaterThan(30);
    // Never more than the slice and the step that ran past it.
    expect(c.longest).toBeLessThanOrEqual(9);
  });

  it("small steps run together, rather than waiting a turn each", async () => {
    const c = clock();
    await inSlices(steps(c, 100, 0.1), 8, c);
    expect(c.turns).toBeLessThanOrEqual(2);
  });

  it("works a little longer at a time where the page takes long over its turns, so opening isn't mostly waiting", async () => {
    const c = clock();
    const turn = c.turn;
    c.turn = async () => {
      c.t += 20;
      await turn();
    };
    await inSlices(steps(c, 200, 1), 8, c);
    // 200 ms of work: at 8 ms a slice it would stop 25 times.
    expect(c.turns).toBeLessThanOrEqual(8);
    expect(c.longest).toBeLessThanOrEqual(33);
  });

  it("out of sight it hardly stops, since a hidden page's timers run once a second", async () => {
    const c = clock(false);
    await inSlices(steps(c, 100, 3), 8, c);
    expect(c.turns).toBeLessThanOrEqual(2);
  });

  it("waits for a promise a step hands over", async () => {
    let ready = false;
    function* patient(): Steps<boolean> {
      yield new Promise<void>((ok) => setTimeout(() => ((ready = true), ok()), 5));
      return ready;
    }
    expect(await inSlices(patient())).toBe(true);
  });

  it("the same steps run in one go give the same", () => {
    const c = clock();
    expect(drain(steps(c, 100, 3))).toBe("built");
    expect(c.turns).toBe(0);
  });
});
