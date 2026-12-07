/**
 * The coach: the first matches teach by doing. A tip shows only when its
 * moment comes ("their flag is right there: drive into it") and stays only
 * until you've done the thing once. Done tips are kept on the phone, so a
 * player who knows the game never sees them again.
 *
 * Pure, so the tests can play it through; main.ts tells it what's around you
 * each frame and what you just did, and the HUD shows the tip it picks.
 */

export type Tip = "goal" | "grab" | "home" | "save" | "fire" | "item";

/** Every tip, most urgent first: when two apply, the earlier one shows. */
export const TIPS: readonly Tip[] = ["home", "save", "grab", "fire", "item", "goal"];

/** What's going on round you this frame. */
export interface CoachView {
  /** Seconds since the match started. */
  time: number;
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
  /** The match is about flags (Capture, Hoard): the opening goal only makes sense there. */
  flagMode: boolean;
}

/** The words for each tip. `{fire}` is your attack button's name. */
export const TIP_TEXT: Record<Tip, string> = {
  goal: "Grab the rival flag and bring it home!",
  grab: "Their flag is right there: drive into it to grab it!",
  home: "Got it! Now bring it back to your base",
  save: "They took your flag! Knock out the carrier to send it home",
  fire: "Rival close! Tap {fire} to pop them",
  item: "You got an item! Tap ITEM to use it",
};

/** A tip stays up at least this long once shown, so it can be read. */
const MIN_SHOW = 2.5;
/** A tip that isn't done is let go after this long, and rests before it can come back. */
const MAX_SHOW = 9;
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
    return TIPS.every((t) => this.done.has(t));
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
        return v.flagMode && v.time < GOAL_SHOW;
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
    }
  }

  /** The tip to show now, given what's round you. */
  update(v: CoachView, fireName = "FIRE"): Shown {
    if (v.time < this.praiseUntil) return { tip: null, text: "Nice!", praise: true };
    const t = v.time;
    if (this.current) {
      const held = t - this.since;
      const still = this.wants(this.current, v);
      if (held > MAX_SHOW || (!still && held >= MIN_SHOW)) {
        // "goal" only ever has its one showing at the start.
        if (this.current === "goal") this.done.add("goal");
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
    return { tip: this.current, text: TIP_TEXT[this.current].replace("{fire}", fireName), praise: false };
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
