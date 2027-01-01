/**
 * The coach: the first matches teach by doing. A tip shows only when its
 * moment comes ("their flag is right there: drive into it") and stays only
 * until you've done the thing once. Done tips are kept on the phone, so a
 * player who knows the game never sees them again.
 *
 * Pure, so the tests can play it through; main.ts tells it what's around you
 * each frame and what you just did, and the HUD shows the tip it picks.
 */

export type Tip =
  | "goal"
  | "grab"
  | "home"
  | "save"
  | "fire"
  | "item"
  | "goalHoard"
  | "goalChase"
  | "goalKo"
  | "goalZone"
  | "goalHorde"
  | "special"
  | "swim"
  | "hop"
  | "dive"
  | "health"
  | "respawn"
  | "zone"
  | "wave"
  | "launch"
  | "aboard"
  | "stick"
  | "ice"
  | "lights"
  | "hide";

/** Every tip, most urgent first: when two apply, the earlier one shows. */
export const TIPS: readonly Tip[] = [
  "home",
  "save",
  "health",
  "respawn",
  "swim",
  "hop",
  "grab",
  "stick",
  "ice",
  "lights",
  "hide",
  "special",
  "fire",
  "dive",
  "item",
  "zone",
  "wave",
  "goal",
  "goalHoard",
  "goalChase",
  "goalKo",
  "goalZone",
  "goalHorde",
  "launch",
  "aboard",
];

/** Tips only a Shark Carrier's captain, a Dash Panther, a Sled Penguin or a Patrol Python ever needs: the rest of the coaching can be over without them. */
const CAPTAIN: ReadonlySet<Tip> = new Set<Tip>(["launch", "aboard", "stick", "ice", "lights", "hide"]);

/** The tip that opens a match of each mode. */
export const GOAL_TIP: Record<string, Tip> = {
  capture: "goal",
  hoard: "goalHoard",
  playful: "goalChase",
  deathmatch: "goalKo",
  conquest: "goalZone",
  horde: "goalHorde",
};

/**
 * Tips about a moment rather than a button: they count as learned once
 * they've had their showing (you can't "do" a wave break).
 */
const SEEN: ReadonlySet<Tip> = new Set<Tip>(["goal", "goalHoard", "goalChase", "goalKo", "goalZone", "goalHorde", "swim", "health", "wave"]);

/** What's going on round you this frame. */
export interface CoachView {
  /** Seconds since the match started. */
  time: number;
  /** The match's mode: capture, hoard, playful, deathmatch, conquest or horde. */
  mode: string;
  /** You're carrying a flag. */
  carrying: boolean;
  /** A rival flag you could take is close by. */
  theirFlagNear: boolean;
  /** A rival is within shot. */
  rivalNear: boolean;
  /** You hold an item you haven't used. */
  hasItem: boolean;
  /** A rival is carrying one of your team's flags. */
  ourFlagTaken: boolean;
  /** Your special is ready and there's a rival to use it on. */
  specialReady: boolean;
  /** A land rider has been wading through deep water. */
  deepWater: boolean;
  /** A water rider is crawling along on land. */
  slowOnLand: boolean;
  /** A swimmer in the water, not under it. */
  canDive: boolean;
  /** One heart left, with rivals about. */
  lowHealth: boolean;
  /** Down in Conquest, with a choice of where to come back. */
  pickSpawn: boolean;
  /** Next to a Conquest zone your team doesn't hold. */
  zoneNear: boolean;
  /** Horde: the break between waves. */
  waveBreak: boolean;
  /** Aboard a Shark Carrier with its deck ready to launch. */
  deckReady: boolean;
  /** Out flying from one, with nothing in tow. */
  flyingOut: boolean;
  /** On the motorcycle, a sticky bomb ready and a rival nearly in reach of it. */
  bombNear?: boolean;
  /** On the snowmobile, a snowball ready and room ahead to ride over its ice. */
  iceReady?: boolean;
  /** In the patrol truck with its lights off, and a rival about. */
  lightsOff?: boolean;
  /** In the patrol truck with its lights off, and nobody about: a good time to hide. */
  quiet?: boolean;
}

/** The words for each tip: one short line, as they show during play (see TIP_LETTERS in clearview.ts). `{fire}` and the like are your buttons' names. */
export const TIP_TEXT: Record<Tip, string> = {
  goal: "Grab their flag, bring it home!",
  goalHoard: "Steal flags, stack them at base!",
  goalChase: "Grab the flag, race it to base!",
  goalKo: "The most knockouts wins!",
  goalZone: "Stand in a zone to capture it",
  goalHorde: "Keep the waves off your flag!",
  grab: "Drive into their flag to grab it",
  home: "Got it! Bring it to your base",
  save: "Stop the thief: save your flag!",
  fire: "Rival close! Tap {fire}",
  item: "Tap {item} to use what you got",
  special: "{special} is ready: use it!",
  swim: "Slow in deep water: head for land",
  hop: "Tap {jump} as you land for speed",
  dive: "Hold {dive} to swim under water",
  health: "Last heart! Back off to heal",
  respawn: "Pick a spot, or tap the map",
  zone: "Stay in the ring to take it",
  wave: "Wave cleared! Heal up",
  launch: "Tap {jump} or {special} to fly",
  aboard: "Hold {jump} to fly home",
  stick: "Ride beside them, hold {special}",
  ice: "{special}, then ride on its ice!",
  lights: "{dive}: lights on, guns out!",
  hide: "Stop for 3 seconds to hide",
};

/** The names your buttons go by, for the tips' words. */
export interface ButtonNames {
  fire: string;
  item: string;
  special: string;
  jump: string;
  dive: string;
}

const DEFAULT_NAMES: ButtonNames = { fire: "FIRE", item: "ITEM", special: "Your special", jump: "JUMP", dive: "DIVE" };

/** A tip stays up at least this long once shown, so it can be read. */
const MIN_SHOW = 1.8;
/** A tip that isn't done is let go after this long, and rests before it can come back: long enough to read, no more. */
const MAX_SHOW = 3.8;
const REST = 25;
/** "Nice!" after a tip is done, for this long. */
const PRAISE = 1.4;
/** The opening goal shows for this long at the start. */
const GOAL_SHOW = 5;

export interface Shown {
  tip: Tip | null;
  /** The words to show, or null for nothing. */
  text: string | null;
  /** True for the short "Nice!" after doing a tip. */
  praise: boolean;
}

export class Coach {
  private done: Set<Tip>;
  private current: Tip | null = null;
  private since = 0;
  private resting = new Map<Tip, number>();
  private praiseUntil = -1;

  constructor(done: Iterable<string>) {
    this.done = new Set([...done].filter((t): t is Tip => (TIPS as readonly string[]).includes(t)));
  }

  /** Tips done so far, for the save. */
  get learned(): Tip[] {
    return [...this.done];
  }

  /** True once every tip has been done: the coach has nothing more to say. */
  get finished(): boolean {
    return TIPS.every((t) => this.done.has(t) || CAPTAIN.has(t));
  }

  /** You did the thing a tip asks for (even before it showed). Returns true if it was new. */
  did(tip: Tip, time: number): boolean {
    if (this.done.has(tip)) return false;
    this.done.add(tip);
    if (this.current === tip) {
      this.current = null;
      this.praiseUntil = time + PRAISE;
    }
    // Once you've grabbed a flag you've got the idea of the opening goal too.
    if (tip === "grab" || tip === "home") this.done.add("goal");
    return true;
  }

  private wants(tip: Tip, v: CoachView): boolean {
    switch (tip) {
      case "goal":
      case "goalHoard":
      case "goalChase":
      case "goalKo":
      case "goalZone":
      case "goalHorde":
        return GOAL_TIP[v.mode] === tip && v.time < GOAL_SHOW;
      case "grab":
        return v.theirFlagNear && !v.carrying;
      case "home":
        return v.carrying;
      case "save":
        return v.ourFlagTaken && !v.carrying;
      case "fire":
        return v.rivalNear;
      case "item":
        return v.hasItem;
      case "special":
        return v.specialReady;
      case "swim":
        return v.deepWater;
      case "hop":
        return v.slowOnLand && !v.carrying;
      case "dive":
        return v.canDive && !v.carrying;
      case "health":
        return v.lowHealth;
      case "respawn":
        return v.pickSpawn;
      case "zone":
        return v.zoneNear;
      case "wave":
        return v.waveBreak;
      case "launch":
        return v.deckReady;
      case "aboard":
        return v.flyingOut;
      case "stick":
        return !!v.bombNear;
      case "ice":
        return !!v.iceReady;
      case "lights":
        return !!v.lightsOff && !v.carrying;
      case "hide":
        return !!v.quiet && !v.carrying;
    }
  }

  /** The tip to show now, given what's round you. */
  update(v: CoachView, names: Partial<ButtonNames> = {}): Shown {
    if (v.time < this.praiseUntil) return { tip: null, text: "Nice!", praise: true };
    const t = v.time;
    if (this.current) {
      const held = t - this.since;
      const still = this.wants(this.current, v);
      if (held > MAX_SHOW || (!still && held >= MIN_SHOW)) {
        // A goal or a moment only ever has its one showing.
        if (SEEN.has(this.current)) this.done.add(this.current);
        else this.resting.set(this.current, t + REST);
        this.current = null;
      }
    }
    if (!this.current) {
      for (const tip of TIPS) {
        if (this.done.has(tip) || (this.resting.get(tip) ?? -1) > t || !this.wants(tip, v)) continue;
        this.current = tip;
        this.since = t;
        break;
      }
    } else {
      // Something more urgent came up: it takes over at once.
      const at = TIPS.indexOf(this.current);
      for (const tip of TIPS.slice(0, at)) {
        if (this.done.has(tip) || (this.resting.get(tip) ?? -1) > t || !this.wants(tip, v)) continue;
        this.current = tip;
        this.since = t;
        break;
      }
    }
    if (!this.current) return { tip: null, text: null, praise: false };
    const n = { ...DEFAULT_NAMES, ...names };
    const text = TIP_TEXT[this.current].replace(/\{(fire|item|special|jump|dive)\}/g, (_, k: keyof ButtonNames) => n[k]);
    return { tip: this.current, text, praise: false };
  }

  /** A new match: whatever was showing goes; what's learned stays. */
  restart(): void {
    this.current = null;
    this.resting.clear();
    this.praiseUntil = -1;
  }
}

export const COACH_KEY = "flagcatch.coach";

export function loadCoach(store: { getItem(k: string): string | null } | null): Coach {
  try {
    const raw = store?.getItem(COACH_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Coach(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Coach([]);
  }
}

export function saveCoach(store: { setItem(k: string, v: string): void } | null, c: Coach): void {
  try {
    store?.setItem(COACH_KEY, JSON.stringify(c.learned));
  } catch {
    // Private mode: the tips come back next visit.
  }
}
