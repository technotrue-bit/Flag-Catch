/**
 * Animal stats and kits for Flag Pop v0.5. Each class rules its own ground:
 * land animals are fast on land, water animals are fast in water (and at least
 * 2x slower on land, where timed jump-taps chain into hop-boosts), and flyers
 * cruise low over land and sea alike. Speeds are meters per second.
 */
export type AnimalClass = "land" | "water" | "air";

/**
 * How a CPU animal likes to play, the way a real player picks a job that
 * suits their animal. Raiders steal and run flags home, hunters run down
 * thieves, guardians hold home and bodyguard carriers, bombers clear the
 * way from the air, all rounders fill whatever the team is short of, and a
 * support rides with the others and keeps them going.
 */
export type Style = "raider" | "hunter" | "guardian" | "bomber" | "allrounder" | "support";

export const STYLE_NAMES: Record<Style, string> = {
  raider: "Raider",
  hunter: "Hunter",
  guardian: "Guardian",
  bomber: "Bomber",
  allrounder: "All rounder",
  support: "Support",
};

/** Signature primary weapon kit (defaults to classic firecracker if omitted). */
export type PrimaryWeapon = "firecracker" | "bash" | "shotgun" | "smg" | "minigun" | "sniper" | "net" | "dualmg" | "sword" | "belly" | "mortar" | "rockets" | "rigguns" | "pistols" | "gatling" | "sledguns" | "sideguns";

/** Signature secondary ability on Special button (Q / F / HUD button). */
export type KitAbility = "grenade" | "roar" | "escort" | "healflag" | "aaturret" | "flares" | "shieldbash" | "gunswap" | "launch" | "ram" | "stickybomb" | "laser" | "snowball" | "patrol";

export interface AnimalDef {
  id: string;
  name: string;
  cls: AnimalClass;
  landSpeed: number;
  waterSpeed: number;
  airSpeed: number;
  /** Radians per second at full stick. */
  turnRate: number;
  jumpSpeed: number;
  /** Seconds of hold-to-float after a jump. */
  floatTime: number;
  /** Firecracker / weapon multipliers: launch speed, arc lift and cooldown. */
  shotSpeed: number;
  shotLift: number;
  shotCooldown: number;
  /** Can hold Dive in water to slip under firecrackers. */
  dive: boolean;
  /** Stun and knockback multiplier when popped; under 1 shrugs it off faster. */
  toughness: number;
  /** One line for the pick screen. */
  perk: string;
  /** The job its CPU plays best. */
  style: Style;
  /** How well it holds the road on ice; the default slides. */
  iceGrip?: number;
  /**
   * A flyer's special on Jump: standard bomb if omitted, or Glide Fish water-dive / Axolotl heal beam / the Raven's
   * jet missile (hold to lock on, let go to fire; a tap fires it straight) / Apache Parrot's ground-attack missiles /
   * the Night Bat's bomb, which is a nuke once it has earned one (tune.nukeKills knockouts). The Shark Carrier's
   * aircraft carry no bombs: held, Jump flies them home to their ship (see carrier.ts). The Stealth Eagle's is a
   * whole line of little fat bombs (see stealth.ts).
   */
  special?: "missiles" | "glidedive" | "healbeam" | "jetmissile" | "groundmissile" | "nuke" | "recall" | "rain";
  /** Signature primary weapon kit (v0.5). */
  weapon?: PrimaryWeapon;
  /** Signature active ability (v0.5/v1.0). */
  ability?: KitAbility;
  /** True only for the Axolotl: the exclusive medic able to plant respawn flags and revive rides. */
  medic?: boolean;
  /**
   * A helicopter (the Axolotl's rescue chopper): it flies like one rather than like a plane. It hovers when let go,
   * flies forward and back, spins round on the spot, drifts a little through its turns and holds its height until
   * told to rise or sink (see isHeli).
   */
  heli?: boolean;
  /** Flies higher than the other flyers: the height it comes out at, and the highest it can climb (the Night Bat's bomber). */
  highFlyer?: { cruise: number; ceiling: number };
  /** Extra hearts over everyone's (the Mammoth's and the Tank Turtle's armor). */
  armor?: number;
  /**
   * A bulldozer blade (the Mammoth's): held up on BLADE (the Dive slot) it shields the front, and the bash rams with
   * it (see tune.blade* in sim.ts).
   */
  blade?: boolean;
  /** Its Dive button lays a smoke screen that breaks missile locks (the Tank Turtle). */
  smoke?: boolean;
  /**
   * A small close-in gun turret that's always out and fires heavy rounds by itself at rivals close by (the Tank
   * Turtle's; see tune.closeGun* in sim.ts).
   */
  closeGun?: boolean;
  /**
   * A mech that folds down into a second form (the Mech Frog): its Dive button on land switches between the standing
   * fighter and a low frog that hops along nearly as fast as the karts (see tune.leap* in sim.ts).
   */
  leapForm?: boolean;
  /**
   * An aircraft carrier (the Shark Carrier): a ship that never leaves the water, with a mortar for a deck gun and
   * aircraft to launch and fly (see carrier.ts).
   */
  ship?: boolean;
  /**
   * A war semi (the Big Rig Duck): two machine guns on the bumper, a grill to bash with, a rocket on the Dive slot and
   * a horn on the Loop slot (see bigrig.ts).
   */
  bigRig?: boolean;
  /**
   * A race motorcycle whose wheels fold flat to hover over water (the Dash Panther's): it goes over water nearly as
   * fast as over land, so water is no obstacle to it (see shunsWater). Its guns and bomb are in moto.ts.
   */
  hover?: boolean;
  /**
   * A snowmobile that skims over water on its skis (the Sled Penguin's): water is no obstacle to it either. Its guns,
   * its snowball and the snowflakes it sheds are in sled.ts.
   */
  skims?: boolean;
  /**
   * A patrol truck with two modes (the Patrol Python's): its Dive button changes over between pursuit (side guns and a
   * grapple) and cruiser (a slipstream, camouflage, a scan and spikes). See patrol.ts.
   */
  beat?: boolean;
  /** Exactly this many hearts, whatever the mode gives everyone (the Shark Carrier's little aircraft). */
  hearts?: number;
  /** Drawn as this model rather than as its own animal's (the Shark Carrier's aircraft: see critters.ts). */
  look?: string;
}

const BASE = {
  airSpeed: 10,
  turnRate: 3.4,
  jumpSpeed: 9,
  floatTime: 0.55,
  shotSpeed: 1,
  shotLift: 1,
  shotCooldown: 1,
  dive: false,
  toughness: 1,
};

function animal(def: Pick<AnimalDef, "id" | "name" | "cls" | "landSpeed" | "waterSpeed" | "perk" | "style"> & Partial<AnimalDef>): AnimalDef {
  return { ...BASE, ...def };
}

export const ANIMALS: Record<string, AnimalDef> = {
  lion: animal({
    id: "lion",
    style: "allrounder",
    name: "Rally Lion",
    cls: "land",
    landSpeed: 15,
    waterSpeed: 5,
    toughness: 0.8,
    weapon: "shotgun",
    ability: "roar",
    perk: "Confetti shotgun (1.5 close) & team-buffing stun roar",
  }),
  penguin: animal({
    id: "penguin",
    style: "support",
    name: "Sled Penguin",
    cls: "land",
    landSpeed: 15.5,
    // Skimming over water it's a little slower than the swimmers (they run from 15 to 15.8).
    waterSpeed: 14.5,
    airSpeed: 10,
    turnRate: 3.9,
    jumpSpeed: 9,
    toughness: 0.85,
    iceGrip: 9,
    skims: true,
    weapon: "sledguns",
    ability: "snowball",
    perk: "Support: sheds snowflakes that heal, a snowball of ice that speeds up your team, pop-out twin guns",
  }),
  croc: animal({
    id: "croc",
    style: "guardian",
    name: "Ski Croc",
    cls: "water",
    landSpeed: 6.5,
    waterSpeed: 15,
    airSpeed: 8.5,
    turnRate: 3.2,
    jumpSpeed: 8.5,
    shotSpeed: 1.1,
    shotCooldown: 0.82,
    dive: true,
    toughness: 0.75,
    perk: "Tough swimmer, dives, timed hop bursts on land",
  }),
  bird: animal({
    id: "bird",
    style: "hunter",
    name: "Big Rig Duck",
    cls: "land",
    landSpeed: 14,
    waterSpeed: 4.6,
    airSpeed: 11,
    turnRate: 2.8,
    jumpSpeed: 7.6,
    floatTime: 0.3,
    toughness: 0.45,
    iceGrip: 5,
    weapon: "rigguns",
    ability: "ram",
    armor: 1,
    bigRig: true,
    perk: "War semi: twin guns, a grill that bashes, a cluster rocket & a horn that lifts your team",
  }),
  eagle: animal({
    id: "eagle",
    style: "bomber",
    name: "Stealth Eagle",
    cls: "air",
    landSpeed: 10.5,
    waterSpeed: 10,
    airSpeed: 12.5,
    turnRate: 3.0,
    jumpSpeed: 8,
    floatTime: 3.2,
    weapon: "gatling",
    ability: "laser",
    special: "rain",
    perk: "Stealth bomber: cloaks in peace, carries teammates. Mini gun, laser & ten-bomb run",
  }),
  mammoth: animal({
    id: "mammoth",
    style: "guardian",
    name: "Dozer Mammoth",
    cls: "land",
    landSpeed: 13.5,
    waterSpeed: 5,
    airSpeed: 9,
    turnRate: 2.9,
    jumpSpeed: 8,
    toughness: 0.35,
    iceGrip: 6,
    armor: 1,
    blade: true,
    weapon: "bash",
    ability: "grenade",
    perk: "Toughest tank: 4 hearts, blade shield, stunning ram & grenade launcher",
  }),
  wolf: animal({
    id: "wolf",
    style: "hunter",
    name: "Turbo Wolf",
    cls: "land",
    landSpeed: 17,
    waterSpeed: 4.5,
    turnRate: 3.0,
    jumpSpeed: 8.5,
    floatTime: 0.45,
    shotSpeed: 1.35,
    shotLift: 0.35,
    shotCooldown: 0.55,
    weapon: "smg",
    perk: "Fastest car with rapid-burst confetti SMG",
  }),
  shark: animal({
    id: "shark",
    style: "bomber",
    name: "Shark Carrier",
    cls: "water",
    // Never on land at all (see carrier.ts), so its land speed only ever says so.
    landSpeed: 1,
    waterSpeed: 13,
    turnRate: 1.15,
    jumpSpeed: 0,
    toughness: 0.2,
    armor: 2,
    ship: true,
    weapon: "mortar",
    ability: "launch",
    perk: "Stays at sea: bites up close, a mortar for far, 3 fighter jets & a rocket heli to fly",
  }),
  goldfish: animal({
    id: "goldfish",
    style: "allrounder",
    name: "Bowl Goldfish",
    cls: "water",
    landSpeed: 6.8,
    waterSpeed: 15,
    airSpeed: 9,
    turnRate: 4.6,
    jumpSpeed: 9.8,
    floatTime: 0.7,
    shotSpeed: 1.15,
    shotCooldown: 0.72,
    toughness: 0.8,
    perk: "Agile bowl swimmer; timed double-hops boost on land",
  }),
  panther: animal({
    id: "panther",
    style: "raider",
    name: "Dash Panther",
    cls: "land",
    landSpeed: 16.4,
    // Hovering, it keeps up with the swimmers (they run from 15 to 15.2).
    waterSpeed: 15.8,
    turnRate: 4.5,
    jumpSpeed: 9.5,
    toughness: 0.78,
    hover: true,
    weapon: "pistols",
    ability: "stickybomb",
    perk: "Race bike that hovers over water: lean & shoot, twin pistols at a stop, sticky bomb",
  }),
  flyfish: animal({
    id: "flyfish",
    style: "raider",
    name: "Glide Fish",
    cls: "air",
    landSpeed: 7,
    waterSpeed: 13.5,
    airSpeed: 13.0,
    turnRate: 4.0,
    jumpSpeed: 10,
    floatTime: 2.6,
    toughness: 0.82,
    special: "glidedive",
    ability: "escort",
    perk: "Over-water 2x dive boost & 3 mini-fish rocket escorts",
  }),
  bat: animal({
    id: "bat",
    style: "bomber",
    name: "Night Bat",
    cls: "air",
    landSpeed: 9,
    waterSpeed: 6,
    airSpeed: 14,
    turnRate: 4.0,
    jumpSpeed: 8.5,
    floatTime: 3.6,
    toughness: 0.95,
    weapon: "belly",
    special: "nuke",
    ability: "gunswap",
    highFlyer: { cruise: 6, ceiling: 18 },
    perk: "Bat-winged bomber: belly gun, 1-2-3-BIG sniper & a nuke at 30 KOs",
  }),
  frog: animal({
    id: "frog",
    style: "hunter",
    name: "Mech Frog",
    // Still a strong swimmer. On land the fighter strides along slower than the karts; its frog form keeps up with
    // them (tune.leapSpeed).
    cls: "water",
    landSpeed: 11.5,
    waterSpeed: 15.2,
    airSpeed: 11.5,
    turnRate: 4.0,
    jumpSpeed: 9.5,
    floatTime: 0.6,
    toughness: 0.7,
    dive: true,
    weapon: "sword",
    ability: "shieldbash",
    leapForm: true,
    perk: "Sword, a raised shield that takes 2 hits, a shield bash (a heart) & a hopping frog form",
  }),
  axolotl: animal({
    id: "axolotl",
    style: "allrounder",
    name: "Heli Axolotl",
    cls: "air",
    landSpeed: 9.5,
    waterSpeed: 10,
    airSpeed: 12.2,
    turnRate: 3.6,
    jumpSpeed: 8.5,
    floatTime: 3.0,
    toughness: 0.7,
    weapon: "net",
    special: "healbeam",
    ability: "healflag",
    medic: true,
    heli: true,
    perk: "Only medic! Lock-on 3s capture net, hold-to-heal beam & 16m heal flag",
  }),
  raven: animal({
    id: "raven",
    style: "bomber",
    name: "Jet Raven",
    cls: "air",
    landSpeed: 10,
    waterSpeed: 9,
    airSpeed: 13.5,
    turnRate: 2.8,
    jumpSpeed: 8,
    floatTime: 3,
    toughness: 1.2,
    weapon: "minigun",
    special: "jetmissile",
    perk: "Stealth jet: confetti minigun & lock-on missile",
  }),
  turtle: animal({
    id: "turtle",
    style: "hunter",
    name: "Tank Turtle",
    cls: "land",
    // About 15% slower than the other land riders (they average about 15 m/s on land), and slow in water too.
    landSpeed: 13,
    waterSpeed: 3.8,
    airSpeed: 8,
    turnRate: 2.5,
    jumpSpeed: 7.5,
    floatTime: 0.4,
    toughness: 0.65,
    iceGrip: 5,
    weapon: "sniper",
    ability: "aaturret",
    armor: 1,
    smoke: true,
    closeGun: true,
    perk: "4 hearts: stop & snipe, close-in gun, smoke screen, anti-air missiles",
  }),
  parrot: animal({
    id: "parrot",
    style: "bomber",
    name: "Apache Parrot",
    cls: "air",
    landSpeed: 10.5,
    waterSpeed: 10.5,
    airSpeed: 13.0,
    turnRate: 4.5,
    jumpSpeed: 8.5,
    floatTime: 3.0,
    toughness: 1.15,
    weapon: "dualmg",
    special: "groundmissile",
    ability: "flares",
    heli: true,
    perk: "Agile attack heli: dual wing MGs, 2-shot ground missiles & auto-flares/chaff",
  }),
  python: animal({
    id: "python",
    style: "guardian",
    name: "Patrol Python",
    cls: "land",
    landSpeed: 13.8,
    waterSpeed: 4.6,
    airSpeed: 9,
    turnRate: 3.0,
    jumpSpeed: 7.8,
    floatTime: 0.35,
    toughness: 0.45,
    iceGrip: 5,
    armor: 1,
    beat: true,
    weapon: "sideguns",
    ability: "patrol",
    perk: "Police tank, 2 modes: side guns & a grapple, or slipstream, hide, scan & spikes",
  }),
};
// Names come from other phones, saves and the address bar, and every check is `ANIMALS[name]`: with no prototype,
// "toString", "constructor" or "__proto__" are no animal at all, rather than a function that passes for one.
Object.setPrototypeOf(ANIMALS, null);

export const ANIMAL_IDS = Object.keys(ANIMALS);

/**
 * What the Shark Carrier flies off its deck, by Player.craft: 1 its fighter jets, 2 its mini helicopter. They're the
 * shark still (same id: same player, same pick), so they're not animals of their own on the pick screen.
 */
export const CRAFT: Readonly<Record<number, AnimalDef>> = {
  1: animal({
    id: "shark",
    name: "Shark Jets",
    look: "sharkjet",
    style: "bomber",
    cls: "air",
    landSpeed: 10,
    waterSpeed: 10,
    airSpeed: 15,
    turnRate: 3.6,
    jumpSpeed: 8,
    toughness: 0.6,
    hearts: 1.5,
    weapon: "minigun",
    special: "recall",
    perk: "",
  }),
  2: animal({
    id: "shark",
    name: "Shark Heli",
    look: "sharkheli",
    style: "bomber",
    cls: "air",
    landSpeed: 10,
    waterSpeed: 10,
    airSpeed: 12,
    turnRate: 4,
    jumpSpeed: 8,
    toughness: 0.6,
    hearts: 2,
    heli: true,
    weapon: "rockets",
    special: "recall",
    perk: "",
  }),
};

/** The model `def` is drawn as: its own animal's, unless it says otherwise. */
export function lookOf(def: AnimalDef): string {
  return def.look ?? def.id;
}

/** True only for the Axolotl — the exclusive medic in Flag Pop v1.0. */
export function isMedicAnimal(id: string): boolean {
  return id === "axolotl";
}

/** Flyers are always in the air: the stick steers and sets the speed, Jump drops a bomb and Throw fires the confetti gun. */
export function flies(def: AnimalDef): boolean {
  return def.cls === "air";
}

/** The highest a flyer climbs on its own: tune.flyCeiling for most, more for one that flies high (see highFlyer). */
export function ceilingOf(def: AnimalDef, usual: number): number {
  return def.highFlyer?.ceiling ?? usual;
}

/** The height a flyer comes out at: tune.flyHeight for most. */
export function cruiseOf(def: AnimalDef, usual: number): number {
  return def.highFlyer?.cruise ?? usual;
}

/** Whether water is somewhere this ride would rather not go: land animals crawl in it, all but the ones that hover or skim over it. */
export function shunsWater(def: AnimalDef): boolean {
  return def.cls === "land" && !def.hover && !def.skims;
}

/** Helicopters: flyers that hover, turn on the spot and fly forward or back as asked, rather than always onward. */
export function isHeli(def: AnimalDef): boolean {
  return def.cls === "air" && !!def.heli;
}

/** Planes boost (hold BOOST): every flyer except helicopters. */
export function canBoost(def: AnimalDef): boolean {
  return def.cls === "air" && !def.heli;
}
