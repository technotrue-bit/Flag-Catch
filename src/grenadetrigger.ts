/**
 * The Mammoth's GRENADE button: a quick tap fires one grenade, holding it fires every grenade loaded at once. The
 * tap goes when you let go; the hold goes the moment it has lasted GRENADE_HOLD, without waiting for you to let go.
 */

/** Seconds the GRENADE button must be held to fire everything at once. */
export const GRENADE_HOLD = 0.28;

export type GrenadeShot = "one" | "all";

export class GrenadeTrigger {
  private armed = false;
  private t = 0;

  /**
   * Once a step. `pressed`: the button went down since the last step (so a tap too quick to be seen held still
   * counts). `down`: it is held now. Returns the shot to fire this step, if any.
   */
  step(pressed: boolean, down: boolean, dt: number): GrenadeShot | null {
    if (pressed && !this.armed) {
      this.armed = true;
      this.t = 0;
    }
    if (!this.armed) return null;
    if (!down) {
      this.armed = false;
      return "one";
    }
    this.t += dt;
    if (this.t >= GRENADE_HOLD) {
      this.armed = false;
      return "all";
    }
    return null;
  }

  /** How far a hold has got toward firing everything (0 to 1), for the button's fill. */
  get charge(): number {
    return this.armed ? Math.min(1, this.t / GRENADE_HOLD) : 0;
  }

  reset(): void {
    this.armed = false;
    this.t = 0;
  }
}
