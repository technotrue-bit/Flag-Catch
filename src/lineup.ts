/**
 * Which animals may play each world, and which ones the CPUs ride there. The worlds run from all land to all sea:
 * Rust Dunes has no water at all, so slow swimmers sit it out; Deep Lagoon is open sea, so land animals do; swimmers
 * can't cross Lava Loop; Storm Spire's wind shoves flyers about; on Frost Floe only the grippy animals hold the road.
 * An animal that can barely get about on a world isn't allowed there, for you or the CPUs (your rival rides your
 * animal, so yours has to be allowed too). Among the rest a CPU picks one that fits the world, and each team gets a
 * fair mix of jobs (raiders, hunters, guardians, a bomber, all rounders, a support). Each team gets a set number of healers, and
 * no more than its share of any one special ability (roleCap), so no side gets crowded with one kind of rider. The
 * sim gives both teams the same line up slot by slot, so neither side starts with the better animals.
 */
import { ANIMALS, ANIMAL_IDS, type AnimalDef, type Style } from "./animals";
import type { WorldId } from "./worlds";

/** How well each kind of animal gets about on each world, 1 being Home Isle's land animal. */
const GROUND: Record<WorldId, { land: number; water: number; air: number }> = {
  // All land: no water anywhere.
  dunes: { land: 1.1, water: 0, air: 0.9 },
  // Frozen channels: mostly land, a few holes of water.
  frost: { land: 0.95, water: 0.7, air: 0.8 },
  // Land necks across the channels.
  bluffs: { land: 1.1, water: 0.55, air: 0.8 },
  home: { land: 1, water: 0.85, air: 0.8 },
  storm: { land: 1, water: 0.8, air: 0.45 },
  // The channels burn.
  lava: { land: 1, water: 0.1, air: 1.1 },
  reef: { land: 0.7, water: 1.3, air: 0.85 },
  // Open sea: nothing to stand on but the sand bars.
  lagoon: { land: 0, water: 1.3, air: 1.1 },
  // Conquest Control battlegrounds: everyone can play!
  timberlands: { land: 1.1, water: 0.7, air: 0.85 },
  snowpeak: { land: 1.05, water: 0.75, air: 0.85 },
  harbor: { land: 0.95, water: 1.15, air: 0.95 },
};

/** Fastest land speed among the land animals; a swimmer on land is measured against it. */
const TOP_LAND = 15;

/** The Dash Panther hovering, or the Sled Penguin skimming, against a swimmer born to it: about as fast, but it can't dive out of trouble. */
const HOVER = 0.85;

/** Below this an animal is a poor pick for the world, and CPUs leave it alone when anything else will do. */
export const POOR_FIT = 0.35;

/** How well an animal suits a world: about 1 for a good pick, near 0 for one that can barely get about. */
export function worldFit(def: AnimalDef, world: string): number {
  const g = GROUND[world as WorldId] ?? GROUND.home;
  if (def.cls === "air") return g.air;
  // On ice only the grippy ones hold the road; the rest slide wide on every turn.
  const ice = world === "frost" ? (def.iceGrip ? 1.25 : 0.85) : 1;
  const onLand = g.land * ice;
  // The motorcycle and the snowmobile ride the land and get over the water as well, whichever there's more of.
  if (def.hover || def.skims) return Math.max(onLand, g.water * HOVER);
  if (def.cls === "land") return onLand;
  // A swimmer is as good as the water lets it be, or as its legs carry it on land: the bowl and the mech do well,
  // a slow waddle hardly counts.
  const legs = Math.min(1, def.landSpeed / TOP_LAND);
  return Math.max(g.water, onLand * legs * legs);
}

/** May this animal play this world? */
export function allowedOn(id: string, world: string): boolean {
  const def = ANIMALS[id];
  return !!def && worldFit(def, world) >= POOR_FIT;
}

/** Every animal allowed on a world, in the pick screen's order. */
export function allowedAnimals(world: string): string[] {
  return ANIMAL_IDS.filter((id) => allowedOn(id, world));
}

/**
 * `id` if it may play `world`, or else the allowed animal that best fits it (one of the same job first). An online
 * player's pick may not suit the world the host chose; this keeps every animal in a match allowed there.
 */
export function allowedPick(id: string, world: string): string {
  if (allowedOn(id, world)) return id;
  const style = ANIMALS[id]?.style;
  const best = (ids: string[]) => ids.reduce<string | null>((b, x) => (b === null || worldFit(ANIMALS[x], world) > worldFit(ANIMALS[b], world) ? x : b), null);
  const ok = allowedAnimals(world);
  return best(ok.filter((x) => ANIMALS[x].style === style)) ?? best(ok) ?? id;
}

/** Who plays a world, in a few words for the pick screen: "EVERYONE", or the kinds of animal and any odd ones out. */
export function whoPlays(world: string): string {
  const ok = new Set(allowedAnimals(world));
  if (ok.size === ANIMAL_IDS.length) return "EVERYONE";
  const names = { land: "LAND", water: "SWIMMERS", air: "FLYERS" } as const;
  const kinds: string[] = [];
  const extra: string[] = [];
  for (const cls of ["land", "water", "air"] as const) {
    const all = ANIMAL_IDS.filter((id) => ANIMALS[id].cls === cls);
    const some = all.filter((id) => ok.has(id));
    if (some.length === all.length) kinds.push(names[cls]);
    else extra.push(...some.map((id) => ANIMALS[id].name.split(" ").pop()!.toUpperCase()));
  }
  return [kinds.join(" & "), extra.length ? `+ ${extra.join(", ")}` : ""].filter(Boolean).join(" ");
}

/** The share of a team each job should take, about. */
const MIX: Record<Style, number> = { raider: 0.3, hunter: 0.23, guardian: 0.18, allrounder: 0.14, bomber: 0.08, support: 0.07 };

/**
 * The part a ride's kit plays that a team only needs so many of: "healer" for the medic, or the name of its
 * signature ability (the Lion's roar, the Mammoth's grenade launcher, the Mech Frog's shield bash, the Glide Fish's escorts, the Raven's lock-on
 * missile, the Dash Panther's sticky bomb, the Sled Penguin's snowball, the Patrol Python's two modes). Plain rides have none and may fill a team.
 */
export function roleOf(def: AnimalDef | undefined): string | null {
  if (!def) return null;
  if (def.medic) return "healer";
  return def.ability ?? (def.special && def.special !== "missiles" ? def.special : null);
}

/** One healer for every this many on a team (every nine in Conquest's big armies), the first in slot 3. */
export function healerEvery(mode: string): number {
  return mode === "conquest" ? 9 : 8;
}

/** The set number of healers a team of `size` gets: none under four, one from four, another every `every` more. */
export function healersFor(size: number, every = 8): number {
  return size < 4 ? 0 : 1 + Math.floor((size - 4) / every);
}

/**
 * The most riders of one role a team of `size` may have: its healers, one in five for an ability (at least 1), or one
 * in sixteen for a Shark Carrier: ships ten meters long need the sea to themselves, and each brings jets of its own.
 */
export function roleCap(role: string, size: number, every = 8): number {
  if (role === "launch") return Math.max(1, Math.ceil(size / 16));
  return role === "healer" ? Math.max(1, healersFor(size, every)) : Math.max(1, Math.ceil(size / 5));
}

/** Is a team of `size`, whose other riders hold `roles` (role to count), already full up on `id`'s role? */
export function roleFull(id: string, roles: ReadonlyMap<string, number>, size: number, every = 8): boolean {
  const role = roleOf(ANIMALS[id]);
  return !!role && (roles.get(role) ?? 0) >= roleCap(role, size, every);
}

/**
 * A whole team's line up for `world`, `size` riders long, slot by slot. `fixed` holds the slots people have picked
 * (yours in slot 0); the CPUs fill the rest around them. With `healers`, the team gets its set number of healers
 * (healersFor) in the healer slots (3, then every `healers` on), a healer someone picked counting toward it; no CPU rides a healer otherwise.
 * No role goes past its cap (roleCap), and among what's left a CPU takes a job the team is short of and an animal
 * that fits the world. `healers` is one healer per how many riders (healerEvery), or 0 for none. Same rng, same line up.
 */
export function teamLineup(rng: () => number, world: string, size: number, fixed: ReadonlyMap<number, string> = new Map(), healers = 8): string[] {
  const every = healers || 8;
  const healerSlot = (s: number) => s >= 3 && (s - 3) % every === 0;
  const fits = new Map(ANIMAL_IDS.map((id) => [id, worldFit(ANIMALS[id], world)]));
  const good = ANIMAL_IDS.filter((id) => fits.get(id)! >= POOR_FIT);
  const pool = good.length ? good : ANIMAL_IDS;
  const medic = good.find((id) => ANIMALS[id].medic);
  const jobs = new Map<Style, number>();
  const used = new Map<string, number>();
  const roles = new Map<string, number>();
  let placed = 0;
  const tally = (id: string) => {
    const s = ANIMALS[id].style;
    jobs.set(s, (jobs.get(s) ?? 0) + 1);
    used.set(id, (used.get(id) ?? 0) + 1);
    placed++;
  };
  const take = (id: string) => {
    const role = roleOf(ANIMALS[id]);
    if (role) roles.set(role, (roles.get(role) ?? 0) + 1);
  };
  for (const [s, id] of fixed) {
    if (s >= size || !ANIMALS[id]) continue;
    tally(id);
    take(id);
  }
  let healersLeft = healers && medic ? healersFor(size, every) - (roles.get("healer") ?? 0) : 0;
  /** A CPU never takes a healer outside the healer slots, nor a role the team is full up on. */
  const open = (id: string) => !ANIMALS[id].medic && !roleFull(id, roles, size, every);
  const out: string[] = [];
  for (let s = 0; s < size; s++) {
    const mine = fixed.get(s);
    if (mine && ANIMALS[mine]) {
      out.push(mine);
      continue;
    }
    // A job the team is short of weighs more, an animal it already has plenty of weighs less, and a better fit for
    // the world weighs most of all.
    const weigh = (from: readonly string[]) =>
      from.map((id) => {
        const def = ANIMALS[id];
        const short = MIX[def.style] * (placed + 1) - (jobs.get(def.style) ?? 0);
        const need = Math.max(0.08, 0.5 + short);
        const fit = fits.get(id)!;
        return fit * fit * need / (1 + 0.6 * (used.get(id) ?? 0));
      });
    const draw = (from: readonly string[], r0: number) => {
      const weights = weigh(from);
      let r = r0 * weights.reduce((a, b) => a + b, 0);
      let k = 0;
      while (k < from.length - 1 && r >= weights[k]) r -= weights[k++];
      return from[k];
    };
    const r0 = rng();
    let pick = draw(pool, r0);
    if (healersLeft > 0 && healerSlot(s)) {
      // The healer slot still draws, and the job it drew counts toward the team's mix, so the line up around it
      // comes out as it always has.
      healersLeft--;
      tally(pick);
      out.push(medic!);
      take(medic!);
      continue;
    }
    // Drew a role the team is full up on: the same draw over what's still open instead.
    if (!open(pick)) {
      const rest = pool.filter(open);
      pick = rest.length ? draw(rest, r0) : pick;
    }
    tally(pick);
    take(pick);
    out.push(pick);
  }
  return out;
}

/**
 * One team's CPU line up for `world`, `count` animals long, after `first` (the animal already in slot 0: yours, and
 * your rival's), which counts toward the mix and the caps. Same rng, same line up.
 */
export function pickLineup(rng: () => number, world: string, count: number, first?: string): string[] {
  if (!first || !ANIMALS[first]) return teamLineup(rng, world, count);
  return teamLineup(rng, world, count + 1, new Map([[0, first]])).slice(1);
}
