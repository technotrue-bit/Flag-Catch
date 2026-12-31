/**
 * What CPU players make of the tide in Conquest (Harbor City). A sea channel runs in past each flank zone, and lies
 * between one of them and each team's home. While the sandbars are dry the wheels raid that one straight over them, a
 * pack at a time. With the sea in the flanks are the swimmers' and the ships' to fight over, up the channels, and the
 * wheels hold the middle and the homes. The two that ride over water (the motorcycle and the snowmobile) fight wherever
 * they're sent, and raid at either tide. Plans only: nobody gets any faster or stronger for the tide.
 */
import { shunsWater } from "./animals";
import { REACH, channelMarks } from "./channels";
import { tideShare } from "./tide";
import type { ControlFlag, Match, Player } from "./sim";

/** They plan for the sea as it'll stand in this many seconds: about when they'd get there. */
const LEAD = 12;
/** The match's opening goes as ever (s): everyone to the nearest zones first. */
const OPENING = 20;
/** Out of ten of those the tide suits, how many go for the far flank. */
const GOERS = 5;
/** The wheels go over in packs: one every RAID seconds, after waiting for each other for GATHER of them. */
const RAID = 16;
const GATHER = 9;
/** Swimmers stay in the water off a zone with more rivals in it than their own side and this many more. */
const ODDS = 1;

/** Whether the channels will be full by the time a rider setting out now gets to them. */
export function seaIn(m: Match): boolean {
  return !!m.field.tide && tideShare(m.time + LEAD) > 0.5;
}

/** The zones as `team` finds them from its own end: its home, the middle, the rivals' home, its near flank, and the one across the channel. */
export function zonesFrom(m: Match, team: number): ControlFlag[] {
  const f = m.controlFlags;
  return team === 0 || f.length < 5 ? f : [f[2], f[1], f[0], f[4], f[3]];
}

/** Whether the tide has plans for CPU `p`: any swimmer with the sea in, and of the land riders sent to take zones, those it lets over. */
function called(m: Match, p: Player): boolean {
  if (!m.field.tide || m.controlFlags.length < 5 || m.time < OPENING || p.def.ship) return false;
  if (p.def.cls === "water") return seaIn(m) && p.conquestRole !== "medic";
  return p.def.cls === "land" && (p.conquestRole === "pusher" || p.conquestRole === "flanker") && !(shunsWater(p.def) && seaIn(m));
}

/** Whether CPU `p` is one of those who go for the far flank. Riders in the same place on both teams decide alike. */
function goes(m: Match, p: Player): boolean {
  return Math.floor((p.id % (m.players.length / 2)) / 10) % 10 < GOERS;
}

/** Whether zone `cf` is one for CPU `p` as the tide stands: with the sea in swimmers have the flanks, and wheels the rest. */
export function forRide(m: Match, p: Player, cf: ControlFlag): boolean {
  const swims = p.def.cls === "water";
  if (!m.field.tide || m.time < OPENING || !(swims || shunsWater(p.def)) || p.def.ship || p.conquestRole === "medic" || !seaIn(m)) return true;
  return swims === !!spotsBy(m, cf);
}

/** The zone CPU `p` goes for as the tide stands, when its team or its own mind would send it to `meant`. */
export function tideZone(m: Match, p: Player, meant: ControlFlag): ControlFlag {
  const [, middle, foeHome, near, far] = zonesFrom(m, p.team);
  if (called(m, p)) {
    if (goes(m, p) && far.owner !== p.team) return far;
    return p.def.cls === "water" ? near : meant;
  }
  // Kept off the flanks by the sea, wheels go for the middle, or on up the main road for the rivals' home.
  return forRide(m, p, meant) ? meant : goes(m, p) && foeHome.owner !== p.team ? foeHome : middle;
}

/** Whether zone `cf` is the far flank and CPU `p` is off to raid it: it goes straight there, by the bars or the channel. */
export function raids(m: Match, p: Player, cf: ControlFlag): boolean {
  return called(m, p) && goes(m, p) && cf.owner !== p.team && cf === zonesFrom(m, p.team)[4];
}

/** Where CPU `p` comes back in for what the tide has it do: out on the wing by the channel, or at the flank its team holds; null for the usual places. */
export function tideSpawn(m: Match, p: Player, halfX: number): [number, number] | null {
  if (!called(m, p)) return null;
  const [, , , near, far] = zonesFrom(m, p.team);
  if (goes(m, p) && far.owner !== p.team) return [Math.sign(far.x) * halfX * 0.48, m.bases[p.team].z * 0.72];
  if (p.def.cls !== "water") return null;
  // The flank it's bound for, if its team holds it and isn't being run out of it.
  const held = goes(m, p) ? far : near;
  return held.owner === p.team && held.capCount[1 - p.team] <= held.capCount[p.team] + 2 ? [held.x, held.z] : null;
}

/** By each flank zone: the water off it at high tide, and the spot on its team's far side where wheels gather to cross. */
interface Spots {
  water: readonly [number, number];
  bank: readonly [number, number];
}
const known = new Map<string, Map<number, Spots>>();

function spotsBy(m: Match, cf: ControlFlag): Spots | undefined {
  const key = m.field.key;
  let all = known.get(key);
  if (!all) {
    all = new Map();
    const { bars, lanes } = channelMarks(m.field.sx, m.field.sz);
    const nearest = (list: ReadonlyArray<readonly [number, number]>, z: ControlFlag) => list.reduce((b, c) => (Math.hypot(c[0] - z.x, c[1] - z.z) < Math.hypot(b[0] - z.x, b[1] - z.z) ? c : b));
    for (const z of m.controlFlags.slice(3)) {
      const mid = nearest(lanes.flat(), z);
      const d = Math.hypot(mid[0] - z.x, mid[1] - z.z);
      // From the channel's middle most of the way to the bank by the zone.
      const k = (REACH.high * 0.85) / d;
      const bar = nearest(bars.map(([a, b]) => (Math.abs(a[1]) > Math.abs(b[1]) ? a : b)).filter((s) => s[0] * z.x > 0 && Math.abs(s[0]) < Math.abs(z.x)), z);
      all.set(z.id, { water: [mid[0] + (z.x - mid[0]) * k, mid[1] + (z.z - mid[1]) * k], bank: [bar[0], bar[1] + Math.sign(bar[1]) * 6] });
    }
    known.set(key, all);
  }
  return all.get(cf.id);
}

/**
 * Where a swimmer keeps to the water off zone `cf` with the sea in, and fights from there, or null to go ashore: it
 * goes in once its team isn't well outnumbered there.
 */
export function lurkSpot(m: Match, p: Player, cf: ControlFlag): readonly [number, number] | null {
  if (!called(m, p) || p.def.cls !== "water" || p.def.weapon === "sword") return null;
  if (cf.capCount[1 - p.team] <= cf.capCount[p.team] + ODDS) return null;
  return spotsBy(m, cf)?.water ?? null;
}

/** Whether a swimmer stays to hold its team's zone `cf` with the sea in, though no rival's about: they'd come by the channel. */
export function keepsFlank(m: Match, p: Player, cf: ControlFlag): boolean {
  return called(m, p) && p.def.cls === "water" && !!spotsBy(m, cf);
}

/** The water a swimmer keeps at its back, holding a spot in the zone at (x, z) with the sea in. */
export function waterBy(m: Match, p: Player, x: number, z: number): readonly [number, number] | null {
  if (!called(m, p) || p.def.cls !== "water") return null;
  const cf = m.controlFlags.find((c) => c.x === x && c.z === z);
  return (cf && spotsBy(m, cf)?.water) ?? null;
}

/** Where wheels bound for the far flank wait for the rest of the pack, on their own side of the sandbars; null when it's time to go, once they're over, or with the sea in. */
export function packSpot(m: Match, p: Player, cf: ControlFlag): readonly [number, number] | null {
  if (p.def.cls !== "land" || m.time % RAID > GATHER || seaIn(m) || !raids(m, p, cf)) return null;
  const bank = spotsBy(m, cf)?.bank;
  // (Past the bank it's on its way over: it doesn't turn back.)
  return bank && Math.abs(p.z) > Math.abs(bank[1]) - 12 && p.z * bank[1] > 0 ? bank : null;
}
