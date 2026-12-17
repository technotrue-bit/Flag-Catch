import { describe, expect, it } from "vitest";
import { ALL_DAILY_CHALLENGES, challengeModeLabel, dailyChallengesFor, dayKey, timeUntilDailyReset } from "./daily";
import { cosmetic, cosmeticsOpen, needText, wornLook } from "./mastery";
import { challengeStatusFor, fresh, merge, parse, recordChallengeProgress } from "./progress";

describe("Daily Challenges (Capture-the-Flag & Conquest Control)", () => {
  it("generates 2 Capture-the-Flag and 2 Conquest Control challenges deterministically per date", () => {
    const a = dailyChallengesFor("2026-12-16");
    const b = dailyChallengesFor(new Date(2026, 11, 16, 22, 15));
    expect(a).toEqual(b);
    expect(a.challenges).toHaveLength(4);
    expect(a.challenges.filter((c) => c.mode === "capture")).toHaveLength(2);
    expect(a.challenges.filter((c) => c.mode === "conquest")).toHaveLength(2);
    // All challenge IDs are distinct within a day
    expect(new Set(a.challenges.map((c) => c.id)).size).toBe(4);
    expect(challengeModeLabel("capture")).toBe("Capture the Flag");
    expect(challengeModeLabel("conquest")).toBe("Conquest Control");
  });

  it("rotates across the Capture & Conquest pools over a full year with valid daily-exclusive cosmetics", () => {
    const seen = new Set<string>();
    const [y, m, d] = [2026, 11, 1];
    for (let i = 0; i < 365; i++) {
      const key = dayKey(new Date(y, m - 1, d + i, 12));
      const set = dailyChallengesFor(key);
      for (const ch of set.challenges) {
        seen.add(ch.id);
        const item = cosmetic(ch.reward.cosmeticId);
        expect(item).toBeDefined();
        expect(item?.need.daily).toBe(true);
        expect(needText(item!)).toBe("Daily Challenge");
      }
      const sweepCos = cosmetic(set.sweepReward.cosmeticId);
      expect(sweepCos?.need.daily).toBe(true);
    }
    expect(seen.size).toBe(ALL_DAILY_CHALLENGES.length);
  });

  it("registers all 7 daily-exclusive cosmetics as locked until earned and wearable once unlocked", () => {
    const p = fresh();
    const ids = ["flagcrown", "beret", "sunhalo", "starlight", "aurora", "starjump", "victoryroll"];
    for (const id of ids) {
      expect(cosmetic(id)?.need.daily).toBe(true);
      expect(cosmeticsOpen(p).has(id)).toBe(false);
    }
    expect(wornLook(p, { hat: "flagcrown", trail: "aurora", dance: "starjump" })).toEqual({
      hat: "none",
      trail: "notrail",
      dance: "spin",
    });
    p.extra.push("flagcrown", "aurora", "starjump");
    expect(wornLook(p, { hat: "flagcrown", trail: "aurora", dance: "starjump" })).toEqual({
      hat: "flagcrown",
      trail: "aurora",
      dance: "starjump",
    });
  });

  it("tracks live Capture & Conquest progress, enforces mode isolation, unlocks unique cosmetics immediately, and triggers Daily Sweep", () => {
    const day = "2026-12-16";
    const set = dailyChallengesFor(day);
    const p = fresh();

    // Modes other than capture/conquest do nothing
    const ignored = recordChallengeProgress(p, day, "deathmatch", { knockouts: 10, win: 1 });
    expect(ignored.changed).toBe(false);
    expect(ignored.completed).toHaveLength(0);

    // Complete both Capture challenges one by one
    const captureChals = set.challenges.filter((c) => c.mode === "capture");
    for (const ch of captureChals) {
      // Conquest deltas must NOT advance Capture challenges
      const wrongMode = recordChallengeProgress(p, day, "conquest", { [ch.metric]: ch.target });
      expect(wrongMode.completed.some((c) => c.id === ch.id)).toBe(false);

      const res = recordChallengeProgress(p, day, "capture", { [ch.metric]: ch.target }, { device: "d1", animal: "lion" });
      expect(res.changed).toBe(true);
      const hit = res.completed.find((c) => c.id === ch.id);
      expect(hit).toBeDefined();
      expect(hit!.points).toBeGreaterThanOrEqual(ch.reward.points);
      expect(hit!.mastery).toBe(ch.reward.mastery);
      expect(cosmeticsOpen(p).has(ch.reward.cosmeticId)).toBe(true);

      // Repeating the same delta never pays out twice
      const repeat = recordChallengeProgress(p, day, "capture", { [ch.metric]: ch.target }, { device: "d1", animal: "lion" });
      expect(repeat.completed.some((c) => c.id === ch.id)).toBe(false);
    }

    expect(challengeStatusFor(p, day).completedCount).toBe(2);
    expect(challengeStatusFor(p, day).sweepDone).toBe(false);

    // Complete both Conquest challenges -> should trigger Daily Sweep & unlock Sunburst Halo!
    const conquestChals = set.challenges.filter((c) => c.mode === "conquest");
    let sawSweep = false;
    for (const ch of conquestChals) {
      const res = recordChallengeProgress(p, day, "conquest", { [ch.metric]: ch.target }, { device: "d1", animal: "wolf" });
      for (const c of res.completed) {
        if (c.mode === "sweep") {
          sawSweep = true;
          expect(c.unlockedCosmetic?.id).toBe("sunhalo");
        }
      }
    }
    expect(sawSweep).toBe(true);
    const snap = challengeStatusFor(p, day);
    expect(snap.completedCount).toBe(4);
    expect(snap.sweepDone).toBe(true);
    expect(cosmeticsOpen(p).has("sunhalo")).toBe(true);
  });

  it("resets challenge counts on a new day while permanently keeping unlocked daily cosmetics and paying fallback bonus points", () => {
    const day1 = "2026-12-16";
    const day2 = "2026-12-17";
    const p = fresh();
    const set1 = dailyChallengesFor(day1);
    const first = set1.challenges[0];
    const r1 = recordChallengeProgress(p, day1, first.mode, { [first.metric]: first.target }, { device: "a", animal: "lion" });
    expect(r1.completed[0].unlockedCosmetic?.id).toBe(first.reward.cosmeticId);

    // Next day starts fresh at 0/4 while cosmetic stays permanently owned
    const snap2 = challengeStatusFor(p, day2);
    expect(snap2.completedCount).toBe(0);
    expect(cosmeticsOpen(p).has(first.reward.cosmeticId)).toBe(true);

    // Completing a challenge whose cosmetic is already owned pays the extra fallback bonus points instead
    const sameCosmetic = dailyChallengesFor(day2).challenges.find((c) => c.reward.cosmeticId === first.reward.cosmeticId);
    if (sameCosmetic) {
      const r2 = recordChallengeProgress(p, day2, sameCosmetic.mode, { [sameCosmetic.metric]: sameCosmetic.target }, { device: "a", animal: "lion" });
      expect(r2.completed[0].unlockedCosmetic).toBeNull();
      expect(r2.completed[0].points).toBe(sameCosmetic.reward.points + sameCosmetic.reward.ownedBonusPoints);
    }
  });

  it("persists, validates, and merges daily challenges commutatively and idempotently", () => {
    const day = "2026-12-16";
    const set = dailyChallengesFor(day);
    const a = fresh();
    const b = fresh();
    const c0 = set.challenges[0];
    const c2 = set.challenges[2];
    recordChallengeProgress(a, day, c0.mode, { [c0.metric]: c0.target }, { device: "a" });
    recordChallengeProgress(b, day, c2.mode, { [c2.metric]: c2.target }, { device: "b" });

    const ab = parse(JSON.parse(JSON.stringify(a)), "z");
    merge(ab, b);
    const ba = parse(JSON.parse(JSON.stringify(b)), "z");
    merge(ba, a);
    expect(ab.challenges).toEqual(ba.challenges);
    expect(ab.challenges.done).toHaveLength(2);
    expect(merge(ab, b)).toBe(false);

    // Malformed challenge state is dropped safely
    expect(parse({ challenges: { day: "bad-date", prog: { x: 99 }, done: ["x"] } }, "z").challenges).toEqual(fresh().challenges);
  });

  it("formats reset countdown cleanly", () => {
    expect(timeUntilDailyReset(new Date(2026, 11, 16, 14, 30, 0))).toBe("9h 30m");
    expect(timeUntilDailyReset(new Date(2026, 11, 16, 23, 45, 0))).toBe("15m");
  });
});
