/**
 * The match an online room plays: both host and guests share the exact same canonical world coordinates and player
 * indices, with each client's local player stored in `match.localPlayerId`. Visual team coloring and minimap
 * orientation are purely presentation concerns (no coordinate mirroring).
 */
import { ANIMALS, isMedicAnimal } from "../animals";
import { DEATHMATCH_TIME, type Difficulty, type Match, type Mode, type Team, createMatch, isMode, setAnimal } from "../sim";
import { presetFor } from "../terrain";
import { WORLDS, worldById } from "../worlds";

/** Default team size for online rooms. */
export const ONLINE_PER_TEAM = 8;
/** Supported online team sizes (Conquest uses 128v128). */
export const ONLINE_SIZES = [8, 16, 32, 64, 128] as const;
/** Real players in one room at most (the host's phone sends the match to each of the others). */
export const ONLINE_MAX = 8;
/**
 * Bumped to 2 for the v1.1 bigger maps: host and guests must build the same island, so a phone on an
 * older build ignores a newer host's setup (and vice versa) instead of playing on mismatched ground.
 * Bumped to 3 for signed links (room.ts, peer.ts): a phone from before can't knock on a room from now, or the
 * other way round, so quick match only finds rooms of the same version and a typed code says to reload.
 * Bumped to 4 for deltas built on the snapshot each guest says it holds (codec.ts PeerDeltaState.ack): an older
 * phone sends no such word and reads deltas the old way, so the two can't share a room.
 * Bumped to 5 for the Night Bat's bomber: its guns and nuke ride in snapshots and events an older phone can't read.
 * Bumped to 6 for the Mech Frog: the two phones have to agree on how it moves and which form it's in.
 * Bumped to 7 for the Mech Frog's raised shield: a held button an older phone neither sends nor understands.
 * Bumped to 8 for the Night Bat's side gun: sniping, the two have to agree that it flies straight on and the stick aims.
 * Bumped to 9 for the Shark Carrier: a ship that keeps to the sea, and aircraft of its own that snapshots tell apart.
 * Bumped to 10 for the Big Rig Duck: its rocket, its horn and the riders it knocks over ride in snapshots and events.
 * Bumped to 11 for the Dash Panther's motorcycle: the two have to agree on how fast it crosses water, and its pistols
 * and sticky bomb come in events an older phone would drop.
 * Bumped to 12 for the Stealth Eagle: a laser held down to lock on, and a bombing run the two agree flies dead straight.
 * Bumped to 13 for its lift: who is in whose talons rides in snapshots, and the two have to agree where they hang.
 * Bumped to 14 for the Sled Penguin's snowmobile: ice that speeds one team up and slips the other, and snowflakes that
 * lie about, ride in snapshots, and the two have to agree on how fast everyone goes over them.
 * Bumped to 15 for the Dozer Mammoth's wider wall and the slide in behind it: the two have to agree how fast and where to.
 * Bumped to 16 for the chase: the two have to agree how fast you fly on a rival's tail, and how far under them.
 * Bumped to 17 for Harbor City's tide: the map has channels an older phone doesn't, and a sea that moves.
 * Bumped to 18 for the Patrol Python: a slipstream, a line that holds on to people, spikes that spin them out, and a truck
 * that hides, which the two have to agree on; who's on a line or marked rides in snapshots.
 * Bumped to 19 for the Shark Carrier's bite: a tap of FIRE an older phone takes for the gun, and a ship that surges.
 */
export const SETUP_VERSION = 19;

export interface Seat {
  team: Team;
  slot: number;
  animal: string;
  medic: boolean;
}

/** Everything a phone needs to build the same match as the host; sent when the match starts. */
export interface OnlineSetup {
  v: typeof SETUP_VERSION;
  seed: number;
  mode: Mode;
  world: string;
  difficulty: Difficulty;
  perTeam: number;
  duration: number;
  flagsPerTeam: number;
  /** Every real player, the host first (team 0, slot 0). */
  seats: Seat[];
  /** Every animal in the host's match, by canonical player id, CPUs included. */
  animals: string[];
  /** Optional Horde parameters when `mode === "horde"`. */
  horde?: { maxWaves: number; teamSize: number; enemyCap: number };
}

/** The setup the host plays, from its picks and the seats in its room. */
export function newSetup(
  seed: number,
  mode: Mode,
  world: string,
  difficulty: Difficulty,
  seats: Seat[],
  requestedPerTeam = ONLINE_PER_TEAM,
): OnlineSetup {
  const isConquest = mode === "conquest";
  const isHorde = mode === "horde";
  const perTeam = isConquest
    ? 128
    : isHorde
      ? Math.max(8, Math.min(32, requestedPerTeam))
      : (ONLINE_SIZES as readonly number[]).includes(requestedPerTeam)
        ? requestedPerTeam
        : ONLINE_PER_TEAM;
  const effectiveWorld = isConquest && !worldById(world).conquest ? "timberlands" : world;
  const map = presetFor(mode, perTeam);
  const horde = isHorde ? { maxWaves: 15, teamSize: perTeam, enemyCap: 40 } : undefined;
  return {
    v: SETUP_VERSION,
    seed,
    mode,
    world: effectiveWorld,
    difficulty,
    perTeam,
    duration: mode === "hoard" || isConquest ? 1200 : isHorde ? 1800 : mode === "deathmatch" ? DEATHMATCH_TIME : map.duration,
    flagsPerTeam: mode === "hoard" ? map.flagsPerTeam : 1,
    seats: seats.map((s) => ({ ...s, medic: isMedicAnimal(s.animal) })),
    animals: [],
    ...(horde ? { horde } : {}),
  };
}

function build(s: OnlineSetup, localPlayerId: number): Match {
  const hostSeat = s.seats.find((x) => x.team === 0 && x.slot === 0);
  const hostAnimal = hostSeat?.animal ?? "lion";
  const map = presetFor(s.mode, s.perTeam);
  return createMatch({
    seed: s.seed,
    humanAnimal: hostAnimal,
    humanMedic: isMedicAnimal(hostAnimal),
    perTeam: s.perTeam,
    duration: s.duration,
    flagsPerTeam: s.flagsPerTeam,
    mode: s.mode,
    map,
    difficulty: s.difficulty,
    world: s.world,
    seats: s.seats,
    evenBots: true,
    localPlayerId,
    horde: s.horde,
  });
}

/** The host's own match. Fills in `setup.animals` for the others. */
export function hostMatch(setup: OnlineSetup): Match {
  const m = build(setup, 0);
  setup.animals = m.players.map((p) => p.def.id);
  return m;
}

/** A phone's canonical copy of the host's match, controlled from seat `me`. */
export function guestMatch(setup: OnlineSetup, me: number): Match {
  const match = build(setup, me);
  setup.animals.forEach((id, h) => {
    if (ANIMALS[id] && match.players[h]) setAnimal(match.players[h], id);
  });
  return match;
}

/** A setup from another phone, checked before anything is built from it. */
export function checkSetup(raw: unknown): OnlineSetup | null {
  const s = raw as Partial<OnlineSetup> | null;
  if (!s || s.v !== SETUP_VERSION) return null;
  if (typeof s.seed !== "number" || !Number.isFinite(s.seed)) return null;
  if (!isMode(s.mode)) return null;
  if (!WORLDS.some((w) => w.id === s.world)) return null;
  if (s.difficulty !== "easy" && s.difficulty !== "medium" && s.difficulty !== "hard") return null;
  if (typeof s.perTeam !== "number" || !Number.isInteger(s.perTeam)) return null;
  if (s.mode === "conquest") {
    if (s.perTeam !== 128) return null;
  } else if (s.mode === "horde") {
    if (s.perTeam < 4 || s.perTeam > 32) return null;
  } else if (!(ONLINE_SIZES as readonly number[]).includes(s.perTeam)) {
    return null;
  }
  if (typeof s.duration !== "number" || s.duration < 20 || s.duration > 1800) return null;
  if (typeof s.flagsPerTeam !== "number" || !Number.isInteger(s.flagsPerTeam) || s.flagsPerTeam < 1 || s.flagsPerTeam > 20) return null;
  if (s.mode === "horde" && s.horde !== undefined) {
    const h = s.horde as Partial<NonNullable<OnlineSetup["horde"]>> | null;
    const whole = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
    // The same limits createMatch holds Horde to, and the defenders are the team: both phones build one match.
    if (!h || typeof h !== "object" || !whole(h.maxWaves, 1, 50) || h.teamSize !== s.perTeam || !whole(h.enemyCap, 1, 500)) return null;
  }
  if (!Array.isArray(s.seats) || s.seats.length < 1 || s.seats.length > ONLINE_MAX) return null;
  const used = new Set<number>();
  for (const seat of s.seats) {
    if (!seat || (seat.team !== 0 && seat.team !== 1) || !Number.isInteger(seat.slot) || seat.slot < 0 || seat.slot >= s.perTeam) return null;
    if (!ANIMALS[seat.animal]) return null;
    const id = seat.team * s.perTeam + seat.slot;
    if (used.has(id)) return null;
    used.add(id);
  }
  if (s.seats[0].team !== 0 || s.seats[0].slot !== 0) return null;
  const expectedPlayers = s.mode === "horde" ? s.perTeam + (s.horde?.enemyCap ?? 40) : s.perTeam * 2;
  if (!Array.isArray(s.animals) || s.animals.length !== expectedPlayers || !s.animals.every((a) => typeof a === "string" && !!ANIMALS[a])) return null;
  return s as OnlineSetup;
}
