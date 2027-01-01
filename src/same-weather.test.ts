/**
 * What you see is what you play. The sky, clouds, rain and wet ground are drawn into the island when it's built, while
 * the rain you hear, wet tires, the wind in the leaves and the lightning that knocks you out go by the match's own
 * weather. So however a match starts, the two have to be the same.
 *
 * main.ts needs WebGL, so this lifts its own functions out of its source and runs them with the screen left out: any
 * name they use that a page here isn't given stands for nothing at all.
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ANIMALS, isMedicAnimal } from "./animals";
import { base64ToBytes, bytesToBase64, decodeCheckpoint, encodeCheckpoint } from "./codec";
import { type Daily, dailyFor } from "./daily";
import mainSource from "./main.ts?raw";
import { type OnlineSetup, guestMatch, hostMatch, newSetup } from "./net/match";
import { mulberry32 } from "./rng";
import { type Match, createMatch, isMode } from "./sim";
import { drain } from "./slices";
import { mapFor, presetFor } from "./terrain";
import * as weather from "./weather";
import type { WeatherKind, WeatherState } from "./weather";
import { WORLDS, worldById } from "./worlds";

/** What starts a match, in main.ts, and what those lean on. */
const LIFTED = [
  "makeWorld", "islandSteps", "resumeSteps", "installMatch", "newMatch", "clampInt", "bootsToTitle",
  "freshMatch", "titleDemoMatch", "startTitleDemo", "startDaily",
  "hostStart", "guestStart", "beginOnlineMatch",
  "saveSession", "clearSession", "resumeSession", "SESSION_KEY", "SESSION_PREFIX", "SESSION_MAX_MS",
];
/** What a page has once it's loaded, in the order main.ts sets it up: its first match, and that one's island. (What sets them up is lifted as well.) */
const LOADED = ["match", "islandPlayed", "world"];

const code = (() => {
  const src = ts.createSourceFile("main.ts", mainSource, ts.ScriptTarget.Latest, true);
  const named = (s: ts.Statement): string[] =>
    ts.isFunctionDeclaration(s) && s.name ? [s.name.text] : ts.isVariableStatement(s) ? s.declarationList.declarations.map((d) => d.name.getText(src)) : [];
  const own = new Set(src.statements.filter(ts.isFunctionDeclaration).flatMap(named));
  const calls = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && own.has(n.expression.text)) calls.add(n.expression.text);
    ts.forEachChild(n, visit);
  };
  for (const s of src.statements) if (ts.isVariableStatement(s) && LOADED.includes(named(s)[0])) visit(s);
  const all = [...LIFTED, ...LOADED, ...calls];
  const missing = all.filter((n) => !src.statements.some((s) => named(s).includes(n)));
  if (missing.length) throw new Error(`main.ts has no ${missing.join(", ")}`);
  // The page's own variables stay outside, where a test can look at them.
  const text = src.statements
    .filter((s) => named(s).some((n) => all.includes(n)))
    .map((s) => (ts.isVariableStatement(s) && LOADED.includes(named(s)[0]) ? `${named(s)[0]} = ${s.declarationList.declarations[0].initializer!.getText(src)};` : s.getText(src)));
  // (Opening, the page builds its island a little at a time. Here it's all done at once.)
  return ts.transpile(text.join("\n").replace(/\bawait /g, ""), { target: ts.ScriptTarget.ES2022 });
})();

/** Anything on the screen: call it, read it or set it, and nothing happens. */
const nothing: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : nothing),
  set: () => true,
  apply: () => nothing,
  construct: () => nothing as object,
});

interface Page {
  match: Match;
  /** The weather the island standing now was drawn with, and how many islands were built, the first one included. */
  drawn: WeatherState;
  builds: number;
  /** The island picked. */
  worldId: string;
  freshMatch(carryCrown?: boolean): void;
  startTitleDemo(): void;
  startDaily(d: Daily, again: boolean): void;
  hostStart(room: unknown): void;
  guestStart(room: unknown, setup: OnlineSetup, seat: number): void;
  saveSession(): boolean;
  resumeSession(): boolean;
}

const HOME = { world: "home", mode: "capture", per: 8 } as const;
const matchOn = (seed: number): Match =>
  createMatch({ seed, humanAnimal: "lion", perTeam: HOME.per, duration: 180, flagsPerTeam: 1, mode: HOME.mode, map: mapFor(HOME.per), world: HOME.world });

/** A page whose island is drawn in this weather. */
const openIn = (kind: WeatherKind): Page => open(`?autostart=1&seed=${seedFor(kind)}`);

/** The first seed whose match has this weather. */
function seedFor(kind: WeatherKind): number {
  for (let s = 1; s < 500; s++) if (matchOn(s).weather.kind === kind) return s;
  throw new Error(`no match in ${kind}`);
}

/** A page of the game, loaded: its first match, on an island built for it. `stored` is what the phone keeps between pages. */
function open(query: string, stored: Map<string, string> = new Map()): Page {
  const dice = mulberry32(5);
  const state: Record<PropertyKey, unknown> = {
    // The picks, as the pick screen leaves them.
    mode: HOME.mode, worldId: HOME.world, perTeam: HOME.per, humanAnimal: "lion", humanMedic: false, difficulty: "medium", hordeTeamSize: 8, hordeWaves: 10, hordeMaxEnemies: 40,
    rules: { mode: HOME.mode, world: HOME.world, difficulty: "medium", perTeam: HOME.per },
    phase: "play", net: null, leaving: false, dailyRun: null, lastPlans: [], timeParam: 0, sessionCrownMode: "", sessionCrownLeader: -1,
    params: new URLSearchParams(query), names: new Map(), stats: {}, said: {}, freshStats: () => ({}), resumedBefore: () => false,
    settings: { graphics: "normal", daytime: "day", holiday: "off" },
    localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
    Math: Object.assign(Object.create(Math), { random: () => dice() }),
    // The game itself, for real.
    ...weather, ANIMALS, WORLDS, createMatch, dailyFor, isMedicAnimal, isMode, mapFor, presetFor, worldById, newSetup, hostMatch, guestMatch, encodeCheckpoint, decodeCheckpoint, bytesToBase64, base64ToBytes,
    drawn: undefined, builds: 0,
    drain, inSlices: drain, riderSteps: function* () {},
    worldSteps: function* (_scene: unknown, m: Match) {
      state.drawn = { ...m.weather };
      state.builds = (state.builds as number) + 1;
      return { weather: { ...m.weather }, dispose() {} };
    },
  };
  const scope = new Proxy(state, {
    has: () => true,
    get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : k in globalThis ? (globalThis as Record<PropertyKey, unknown>)[k] : nothing),
  });
  const lifted = new Function("scope", `with (scope) { ${code}\nreturn { ${LIFTED.join(", ")} }; }`)(scope) as Record<string, unknown>;
  // (A seed in the address is for tests like these: from here on it rolls its own.)
  state.params = new URLSearchParams();
  return new Proxy(lifted, { get: (t, k) => (k in t ? t[k as string] : state[k]), set: (_t, k, v) => ((state[k] = v), true) }) as unknown as Page;
}

/** That it sounds, blows and strikes as it looks. (A kept match's numbers are rounded a hair when it's written.) */
function expectSame(p: Page, what: string): void {
  const { kind, rain, windVisual, windPhysics, lightning, overcast } = p.match.weather;
  expect({ kind, windPhysics, lightning }, what).toEqual({ kind: p.drawn.kind, windPhysics: p.drawn.windPhysics, lightning: p.drawn.lightning });
  expect([rain, windVisual, overcast].map((v) => v.toFixed(3)), what).toEqual([p.drawn.rain, p.drawn.windVisual, p.drawn.overcast].map((v) => v.toFixed(3)));
}

// The island standing, and a match that rolled something else.
describe.each<[WeatherKind, WeatherKind]>([
  ["clear", "storm"],
  ["rain", "clear"],
  ["storm", "rain"],
])("on an island drawn in %s, the weather you see is the one you play", (drawn, rolled) => {
  const other = seedFor(rolled);

  it("playing again keeps it, and never builds the island again", () => {
    const p = openIn(drawn);
    for (let i = 0; i < 12; i++) {
      p.freshMatch(true);
      expectSame(p, `rematch ${i + 1}`);
    }
    expect(p.builds).toBe(1);
  });

  it("going back to the title keeps it", () => {
    const p = openIn(drawn);
    for (let i = 0; i < 12; i++) {
      p.startTitleDemo();
      expectSame(p, `title ${i + 1}`);
    }
    expect(p.builds).toBe(1);
  });

  it("the daily has its own, the same for everyone, and gets an island drawn with it", () => {
    const p = openIn(drawn);
    const daily: Daily = { ...dailyFor("2026-01-01"), ...HOME, seed: other };
    p.startDaily(daily, false);
    expect(p.match.weather).toEqual(matchOn(other).weather);
    expectSame(p, "the daily");
    p.startDaily(daily, true);
    expectSame(p, "the daily again");
    expect(p.builds).toBe(2);
  });

  it("an online match has the room's, on the host's phone and on a guest's", () => {
    const setup = newSetup(other, HOME.mode, HOME.world, "medium", [], HOME.per);
    const guest = openIn(drawn);
    guest.guestStart({ state: () => ({ members: [] }), relayed: false }, { ...setup, animals: hostMatch(setup).players.map((q) => q.def.id) }, 1);
    expect(guest.match.weather).toEqual(hostMatch(setup).weather);
    expectSame(guest, "a guest");
    // The host rolls the room's seed itself: enough starts for both kinds of weather.
    const kinds = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const host = openIn(drawn);
      for (let k = 0; k < i; k++) host.freshMatch(false);
      let sent: OnlineSetup | undefined;
      host.hostStart({ seats: () => [], members: () => [], start: (s: OnlineSetup) => (sent = s) });
      expect(host.match.weather).toEqual(hostMatch(sent!).weather);
      expectSame(host, `host ${i + 1}`);
      kinds.add(host.match.weather.rain > 0 ? "wet" : "dry");
    }
    expect(kinds.size).toBe(2);
  });
});

describe.each<WeatherKind>(["clear", "rain", "storm"])("a match left in %s and opened again", (left) => {
  const stored = new Map<string, string>();
  const reopen = (): Page => {
    const before = open(`?autostart=1&seed=${seedFor(left)}`, stored);
    expect(before.saveSession()).toBe(true);
    const p = open("", stored);
    expect(p.resumeSession()).toBe(true);
    return p;
  };

  it("is in the weather it was left in, and looks it", () => {
    const p = reopen();
    expect(p.match.weather.kind).toBe(left);
    expectSame(p, "the kept match");
  });

  it("opens on the first island built, not on a second one", () => {
    expect(reopen().builds).toBe(1);
  });
});

it("a match kept on another island opens on that one, in its own weather", () => {
  const stored = new Map<string, string>();
  const before = open("", stored);
  // Back and forth until Reef comes up in the rain.
  for (let i = 0; i < 200 && !(before.match.world.id === "reef" && before.match.weather.kind === "rain"); i++) {
    before.worldId = i % 2 ? "home" : "reef";
    before.freshMatch(false);
  }
  expect(before.saveSession()).toBe(true);
  const p = open("", stored);
  expect(p.resumeSession()).toBe(true);
  expect(p.match.world.id).toBe("reef");
  expect(p.match.weather.kind).toBe("rain");
  expectSame(p, "the kept match");
});

it("a kept match that can't be read doesn't stop the game from opening", () => {
  const stored = new Map<string, string>();
  expect(open("", stored).saveSession()).toBe(true);
  const [[key, whole]] = [...stored];
  for (const broken of ["", "{}", "FC2:", "FC2:%%%", whole.slice(0, 200), whole.slice(0, -40), "FC1:" + whole.slice(4)]) {
    const p = open("", new Map([[key, broken]]));
    expect(p.builds, broken.slice(0, 12)).toBe(1);
    expectSame(p, "its first match");
  }
});

it("a new island comes with weather of its own, not the last one's", () => {
  const p = openIn("clear");
  const kinds = new Set<string>();
  for (let i = 0; i < 24; i++) {
    p.worldId = i % 2 ? "home" : "reef";
    p.freshMatch(false);
    expectSame(p, `island ${i + 1}`);
    kinds.add(p.match.weather.kind);
  }
  expect(p.builds).toBe(25);
  expect([...kinds].sort()).toEqual(["clear", "rain", "storm"]);
});
