/**
 * FIRE aboard the Shark Carrier. Its button shows the bite while a rival is in the jaws' reach and the deck gun the
 * rest of the time, and does what it shows: tapped it bites, held it aims the gun (see bite.ts). This is the one place
 * that says which, for the button, the aim and the input alike.
 */
import { BITE, fireBites } from "./bite";
import type { Match, Player } from "./sim";

/** Meters: a rival this much past the jaws' reach still has the button showing the bite, so it doesn't flicker at the edge. */
const STAY = 1.5;
/** Seconds after a bite that a thumb may still be hammering away at it. */
const HAMMER = 0.35;

/** What a press of FIRE comes to this step. */
export interface FirePress {
  /** What the button showed (Input.bite), and whether it counts as held (Input.fire). */
  bite: boolean;
  fire: boolean;
  /** It's the deck gun's, held up to aim; or it's a press of whatever else FIRE fires. */
  aims: boolean;
  shoots: boolean;
}

export class BiteButton {
  /** Whether the button shows the bite. */
  on = false;
  /** Seconds since the last bite was over, and since a press that came before it quite was; no end of them for any other. */
  private since = Infinity;
  private late = Infinity;

  /** Once a step. `pressed`: FIRE went down since the last one, however short; `held`: it's down now. */
  step(m: Match, me: Player, pressed: boolean, held: boolean, dt: number): FirePress {
    if (!me.def.ship || me.out > 0) {
      this.on = false;
      this.since = this.late = Infinity;
      return { bite: false, fire: held, aims: false, shoots: pressed };
    }
    this.on = fireBites(m, me, this.on ? STAY : 0);
    // A thumb that hammers on through a bite is after another, not after the gun: that takes holding it.
    this.since = me.bashT > 0 ? 0 : this.since + dt;
    if (pressed) this.late = this.since < HAMMER ? 0 : Infinity;
    const stray = this.late <= BITE.tap || (this.late < Infinity && me.bashT > 0);
    this.late += dt;
    const fire = (held || pressed) && !stray;
    const jaws = this.on || me.gunCd > 0 || me.bashT > BITE.tail;
    return { bite: this.on, fire, aims: fire && !jaws, shoots: pressed && !jaws && !stray };
  }
}

/**
 * A joining phone moves its own ship ahead of the host's word (see predict), so its bite is seen and heard as it happens
 * here too. This says when, from nothing but the ship: the jaws opening, and shutting. The host's word may put the bite a
 * step or two back or on, which is neither.
 */
export class OwnBite {
  private was = 0;
  private open = false;

  /** Once a step, after the ship has moved. */
  step(me: Player): "bite" | "chomp" | null {
    const from = this.was;
    this.was = me.bashT;
    if (me.bashT > from + BITE.gape / 2 && me.bashT > BITE.tail) {
      this.open = true;
      return "bite";
    }
    if (!this.open || me.bashT > BITE.tail) return null;
    this.open = false;
    return me.bashT > 0 ? "chomp" : null;
  }

  reset(): void {
    this.was = 0;
    this.open = false;
  }
}
