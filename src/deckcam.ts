/**
 * The camera round the Shark Carrier. Aboard ship it stands well back and high, so ten meters of ship and the shore
 * beyond it both fit. Launch the jets or the helicopter and it zooms in on them down the deck and flies off with
 * them; when they're lost or fly home it sweeps back over the water to the ship. Aiming the deck gun it goes up and out
 * over the water, to look down on where the shell will land.
 *
 * Only the picture moves: which way you steer is never touched. Reduce motion cuts instead of sweeping.
 */
import { FLEET } from "./carrier";

export interface DeckEye {
  x: number;
  y: number;
  z: number;
  /** Where it looks. */
  tx: number;
  ty: number;
  tz: number;
}

/** How much farther back and higher (m) the view stands for a ship, and how much higher up it looks. */
export const SHIP_VIEW = { back: 5.5, up: 4.3, look: 1.4 } as const;
/** How much nearer than usual it stands to the little aircraft: a share of the usual distance. */
export const CRAFT_NEAR = 0.8;
/** The sweep home: seconds it stays on a wreck first, and the least and the most it takes to get back. */
export const SWEEP = { hold: 0.35, least: 0.7, most: 1.25 } as const;

const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** Having fired, it stays up there to watch the shell land this long after it does, unless you're off somewhere. */
export const WATCH = 0.75;

/** What it needs to know of the player. */
export interface Captain {
  def: { ship?: boolean };
  craft: number;
  launchT: number;
}

export class DeckCam {
  /** How far the view is the ship's, 1 aboard to 0 out flying (or never aboard a ship). */
  ship = 0;
  /** How far it's the little aircraft's, closer in than for a full-size flyer. */
  near = 0;
  /** How far it's up over the deck gun's aim, 0 to 1. */
  gun = 0;
  private was = -1;
  private t = Infinity;
  private hold = 0;
  private time = 1;
  private far = 0;
  private from: DeckEye = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

  /** A new match, or nobody's captain any more. */
  reset(): void {
    this.ship = this.near = this.gun = 0;
    this.was = -1;
    this.t = Infinity;
  }

  /** Whether it's on its way back to the ship. */
  get sweeping(): boolean {
    return this.t < this.hold + this.time;
  }

  /**
   * Once a frame, before the view is placed: `now` is where the camera is and looks at this moment, and (`shipX`,
   * `shipZ`) where the ship lies. `aiming` while the deck gun is held up to aim, `lost` if the aircraft were shot down.
   * Says true as the captain comes back aboard, so the way the view faces can follow the ship at once.
   */
  update(dt: number, me: Captain, now: DeckEye, shipX: number, shipZ: number, aiming: boolean, lost: boolean, still: boolean): boolean {
    const aboard = !!me.def.ship;
    const craft = me.craft;
    const home = aboard && this.was > 0;
    this.was = aboard || craft > 0 ? craft : -1;
    // The zoom in: down from the ship's view to the aircraft's over the launch run.
    const run = craft > 0 ? me.launchT / FLEET.launchTime : 0;
    this.ship = aboard ? 1 : craft > 0 ? (still ? 0 : ease(run)) : 0;
    this.near = craft > 0 ? 1 - this.ship : 0;
    this.gun += ((aiming && aboard ? 1 : 0) - this.gun) * (still ? 1 : Math.min(1, dt * 6));
    if (!aboard || this.gun < 0.002) this.gun = 0;
    if (home) {
      this.far = Math.hypot(now.x - shipX, now.z - shipZ);
      this.from = { ...now };
      this.hold = lost ? SWEEP.hold : 0;
      this.time = Math.min(SWEEP.most, SWEEP.least + this.far / 130);
      this.t = still ? Infinity : 0;
      this.gun = 0;
    } else if (!aboard) this.t = Infinity;
    else this.t += dt;
    return home;
  }

  /**
   * The view up over the deck gun: from out over the water behind the ship, along the line to (x, y, z), high enough to
   * look down into the whole ring a shell takes in. Written into `eye`, which holds the usual view.
   */
  aim(eye: DeckEye, shipX: number, shipZ: number, x: number, y: number, z: number, zoom: number): void {
    if (this.gun <= 0) return;
    const k = ease(this.gun);
    const r = Math.max(1, Math.hypot(x - shipX, z - shipZ));
    const ux = (x - shipX) / r;
    const uz = (z - shipZ) / r;
    // Close in it stands right back behind the ship; far out it goes along with the aim, but never as far.
    const along = r * 0.5 - 14 * zoom;
    const up = (11 + r * 0.24) * zoom;
    const mix = (a: number, b: number) => a + (b - a) * k;
    eye.x = mix(eye.x, shipX + ux * along);
    eye.y = mix(eye.y, Math.max(y, 0) * 0.6 + up);
    eye.z = mix(eye.z, shipZ + uz * along);
    // A little short of the spot, so it stands in the upper half of the picture, over the buttons.
    eye.tx = mix(eye.tx, x - ux * 2.5);
    eye.ty = mix(eye.ty, y);
    eye.tz = mix(eye.tz, z - uz * 2.5);
  }

  /** The sweep back to the ship, if it's under way: `eye` holds the view to end on, and comes back as the view now. */
  sweep(eye: DeckEye): void {
    if (!this.sweeping) return;
    const k = ease((this.t - this.hold) / this.time);
    const f = this.from;
    const mix = (a: number, b: number) => a + (b - a) * k;
    eye.x = mix(f.x, eye.x);
    eye.z = mix(f.z, eye.z);
    // Up and over on the way, higher the farther it has to go.
    eye.y = mix(f.y, eye.y) + Math.sin(Math.PI * k) * Math.min(10, this.far * 0.14);
    eye.tx = mix(f.tx, eye.tx);
    eye.ty = mix(f.ty, eye.ty);
    eye.tz = mix(f.tz, eye.tz);
  }
}
