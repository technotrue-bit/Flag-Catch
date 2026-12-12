/**
 * Shaking the game: every mode on its worlds with players mashing every button (some of them sending garbage), and
 * snapshots and kept matches with their bytes spoiled. Nothing may throw, hang, turn into NaN or leave the island.
 */
import { describe, expect, it } from "vitest";
import { ANIMAL_IDS } from "./animals";
import { PeerDeltaState, decodeBinarySnap, decodeCheckpoint, encodeBinarySnap, encodeCheckpoint, type CheckpointMeta } from "./codec";
import { InputQueue } from "./net/inputs";
import { applyMe, applySnap, type Snap } from "./net/snap";
import { mulberry32 } from "./rng";
import { MODES, NO_INPUT, STEP, type Input, type Match, type Mode, createMatch, step } from "./sim";
import { WORLD_HALF_X, WORLD_HALF_Z, presetFor } from "./terrain";
import { WORLDS } from "./worlds";

type Rng = () => number;

/** Something that isn't a sensible number, now and then. */
const junk = (r: Rng): unknown => [NaN, Infinity, -1e308, 2 ** 53 + 2, "x", null, -5][Math.floor(r() * 7)];

/** An input frame as another phone might send it: mostly fine, sometimes the wrong length or full of junk. */
function frameFrom(r: Rng, seq: number): unknown {
  if (r() < 0.05) return junk(r);
  const len = [7, 9, 10, 12, 13, 13, 13, 3][Math.floor(r() * 8)];
  const f: unknown[] = [seq];
  for (let i = 1; i < len; i++) f.push(r() < 0.03 ? junk(r) : i === 3 ? Math.floor(r() * 4096) : i >= 4 && i < 12 ? Math.floor(seq / 3 + r() * 3) : (r() - 0.5) * 6);
  return f;
}

function masher(r: Rng): Input {
  return {
    ...NO_INPUT,
    dirX: r() * 2 - 1,
    dirZ: r() * 2 - 1,
    jump: r() < 0.1,
    dive: r() < 0.05,
    fire: r() < 0.3,
    throwPressed: r() < 0.1,
    useItem: r() < 0.05,
    plant: r() < 0.02,
    special: r() < 0.05,
    tower: r() < 0.02,
    bomb: r() < 0.03,
    back: r() < 0.05,
    climb: r() * 2 - 1,
    roll: r() < 0.02 ? (r() < 0.5 ? -1 : 1) : 0,
    loop: r() < 0.01,
    boost: r() < 0.3,
    aim: r() < 0.5,
    jumpHeld: r() < 0.2,
    aimPitch: r() < 0.5 ? (r() - 0.5) * 3 : undefined,
  };
}

/**
 * What's wrong with the match, or null. `island` also holds everyone to the island and below the clouds, as play
 * does; a spoiled kept match may start someone flying off at a silly speed, which is a glitch rather than a break.
 */
function wrong(m: Match, island = true): string | null {
  for (const p of m.players) {
    for (const k of ["x", "y", "z", "heading", "speed", "vy", "hp", "stun", "out", "score", "kx", "kz"] as const) {
      if (!Number.isFinite(p[k])) return `player ${p.id} (${p.def.id}) ${k} is ${p[k]}`;
    }
    if (island && (Math.abs(p.x) > WORLD_HALF_X + 40 || Math.abs(p.z) > WORLD_HALF_Z + 40 || p.y < -60 || p.y > 400)) return `player ${p.id} (${p.def.id}) left the island`;
  }
  for (const f of m.flags) if (![f.x, f.y, f.z].every(Number.isFinite)) return `a flag is at ${f.x},${f.y},${f.z}`;
  for (const f of m.fires) if (![f.x, f.y, f.z, f.vx, f.vy, f.vz].every(Number.isFinite)) return `a ${f.style ?? "shot"} is at ${f.x},${f.y},${f.z}`;
  if (![m.scores[0], m.scores[1], m.points[0], m.points[1], m.timeLeft].every(Number.isFinite)) return "the score or clock isn't a number";
  return null;
}

function shake(mode: Mode, world: string, seconds: number, seed: number): string | null {
  const r = mulberry32(seed);
  const perTeam = mode === "conquest" ? 128 : mode === "horde" ? 8 : 4;
  const pick = () => ANIMAL_IDS[Math.floor(r() * ANIMAL_IDS.length)];
  const seats = [1, 2, 3].map((slot) => ({ team: (mode === "horde" ? 0 : slot % 2) as 0 | 1, slot, animal: pick() }));
  const m = createMatch({
    seed,
    humanAnimal: pick(),
    perTeam,
    duration: 300,
    flagsPerTeam: mode === "hoard" ? 3 : 1,
    mode,
    map: presetFor(mode, perTeam),
    world,
    seats,
    horde: mode === "horde" ? { maxWaves: 5, teamSize: 8, enemyCap: 40 } : undefined,
  });
  const queues = new Map(seats.map((s) => [s.team * perTeam + s.slot, new InputQueue()]));
  let seq = 1;
  for (let i = 0; i < seconds / STEP && !m.over; i++) {
    if (i % 2 === 0) for (const q of queues.values()) q.push([frameFrom(r, seq++), frameFrom(r, seq++), frameFrom(r, seq++)]);
    try {
      step(m, masher(r), (p) => queues.get(p.id)?.next() ?? NO_INPUT);
    } catch (err) {
      return `${mode} on ${world}, step ${i}: threw ${(err as Error).message}`;
    }
    const bad = wrong(m);
    if (bad) return `${mode} on ${world}, step ${i}: ${bad}`;
  }
  return null;
}

describe("stress", () => {
  it("every mode on every world it plays, with every button mashed and some phones sending junk", () => {
    const problems: string[] = [];
    let seed = 11;
    for (const mode of MODES) {
      for (const w of WORLDS) {
        if (mode === "conquest" ? !w.conquest || w.id !== "timberlands" : false) continue;
        const bad = shake(mode, w.id, mode === "conquest" ? 8 : 12, seed++);
        if (bad) problems.push(bad);
      }
    }
    expect(problems).toEqual([]);
  }, 120_000);

  it("spoiled, cut short and made-up snapshot frames never break a phone drawing the match", () => {
    for (const mode of ["capture", "horde"] as const) {
      const make = () =>
        createMatch({ seed: 3, humanAnimal: "lion", perTeam: 8, duration: 300, flagsPerTeam: 1, mode, map: presetFor(mode, 8), world: "home", horde: mode === "horde" ? { maxWaves: 5, teamSize: 8, enemyCap: 40 } : undefined });
      const host = make();
      const guest = make();
      const state = new PeerDeltaState();
      const frames: Uint8Array[] = [];
      for (let i = 0; i < 450; i++) {
        step(host, NO_INPUT);
        if (i % 3 === 0) frames.push(encodeBinarySnap(host, host.players[1], state, i));
      }
      const r = mulberry32(9);
      let prev: Snap | null = null;
      for (let i = 0; i < 1500; i++) {
        const b = frames[r() < 0.8 ? i % frames.length : Math.floor(r() * frames.length)].slice();
        const kind = r();
        let buf = b;
        if (kind < 0.15) for (let k = 0; k < 1 + Math.floor(r() * 8); k++) b[Math.floor(r() * b.length)] = Math.floor(r() * 256);
        else if (kind < 0.2) buf = b.slice(0, Math.floor(r() * b.length));
        else if (kind < 0.25) buf = new Uint8Array(Math.floor(r() * 300)).map(() => Math.floor(r() * 256));
        const s = decodeBinarySnap(buf, prev);
        if (!s) continue;
        prev = s;
        applySnap(guest, s, s, 0.5, 1);
        if (s.me) applyMe(guest, s.me);
        step(guest, NO_INPUT);
      }
      expect(wrong(guest)).toBeNull();
    }
  });

  it("a kept match with spoiled bytes is either turned away or plays on", () => {
    const make = (seed: number) => createMatch({ seed, humanAnimal: "lion", perTeam: 8, duration: 300, flagsPerTeam: 1, mode: "capture", map: presetFor("capture", 8), world: "home" });
    const m = make(3);
    for (let i = 0; i < 900; i++) step(m, NO_INPUT);
    const meta = {
      at: Date.now(),
      setup: { animal: "lion", per: 8, mode: "capture", world: "home", medic: false, difficulty: "medium", hordeWaves: 5, hordeTeamSize: 8, hordeMaxEnemies: 40 },
      stats: { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 },
      said: { thirty: false, ten: false, almost: false },
    } as CheckpointMeta;
    const bytes = encodeCheckpoint(m, meta);
    const r = mulberry32(5);
    let opened = 0;
    for (let i = 0; i < 300; i++) {
      const b = bytes.slice();
      for (let k = 0; k < 1 + Math.floor(r() * 4); k++) b[20 + Math.floor(r() * (b.length - 20))] = Math.floor(r() * 256);
      const ck = decodeCheckpoint(b);
      if (!ck) continue;
      const next = make(ck.seed);
      if (!ck.apply(next)) continue;
      opened++;
      for (let s = 0; s < 60; s++) step(next, NO_INPUT);
      expect(wrong(next, false)).toBeNull();
    }
    expect(opened).toBeGreaterThan(50);
  }, 60_000);
});
