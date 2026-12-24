/**
 * Down the Night Bat's sniper scope you see a small round piece of the world, and a hit from outside it used to leave
 * you lost. This keeps who has hit you in the last few seconds, which way they are from where you're looking, and what
 * to do about it: turn and fight a rival flyer, or let go and get out from under the rest.
 */

/** Seconds a hit is remembered: its arrow holds, then fades. */
export const HIT_MEMORY = 2.6;
const FADE = 0.8;
/** A rival flyer this near (m) makes it a dogfight rather than someone's potshot. */
const DOGFIGHT_RANGE = 60;

export interface Shooter {
  x: number;
  y: number;
  z: number;
  /** Up in the air themselves. */
  flying: boolean;
}

export interface HitArrow {
  /** Which way they are, clockwise from straight ahead (the top of the scope), in radians. */
  angle: number;
  /** How strongly it shows, 0 to 1. */
  k: number;
  /** A rival flyer close by. */
  fighter: boolean;
}

export interface Warning {
  title: string;
  /** What to do about it, or "" for a single stray hit. */
  tip: string;
  /** Worth leaving the scope for. */
  hot: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Which way something at (dx, dz) from you is on screen when you look along `yaw`: clockwise, 0 straight ahead. */
export function bearing(dx: number, dz: number, yaw: number): number {
  return wrap(yaw - Math.atan2(dx, dz));
}

export class UnderFire {
  private hits: Array<{ by: number; at: number; n: number }> = [];

  /** Player `by` hit you at `now` (seconds). */
  note(by: number, now: number): void {
    const known = this.hits.find((h) => h.by === by);
    if (known) {
      known.n = now - known.at < HIT_MEMORY ? known.n + 1 : 1;
      known.at = now;
    } else this.hits.push({ by, at: now, n: 1 });
  }

  clear(): void {
    this.hits.length = 0;
  }

  /** What to show now, you being at `me` with `hp` hearts and looking along `yaw`; `find` says where a player is. */
  read(now: number, me: { x: number; y: number; z: number }, hp: number, yaw: number, find: (id: number) => Shooter | undefined): { arrows: HitArrow[]; warning: Warning | null } {
    this.hits = this.hits.filter((h) => now - h.at < HIT_MEMORY && now >= h.at);
    const arrows: HitArrow[] = [];
    let first: { angle: number; below: boolean; fighter: boolean } | null = null;
    let worst = -1;
    let count = 0;
    // The latest last, so with several it's the freshest that's drawn on top.
    this.hits.sort((a, b) => a.at - b.at);
    for (const h of this.hits) {
      const s = find(h.by);
      if (!s) continue;
      const dx = s.x - me.x;
      const dz = s.z - me.z;
      const flat = Math.hypot(dx, dz);
      const angle = bearing(dx, dz, yaw);
      const fighter = s.flying && flat < DOGFIGHT_RANGE;
      arrows.push({ angle, k: Math.min(1, (HIT_MEMORY - (now - h.at)) / FADE), fighter });
      count += h.n;
      // Speak about a flyer on you before anyone else, then whoever has hit you most, then the latest.
      const weight = (fighter ? 100 : 0) + h.n;
      if (weight >= worst) {
        worst = weight;
        first = { angle, below: me.y - s.y > flat * 0.9, fighter };
      }
    }
    if (!first) return { arrows, warning: null };
    const turn = Math.abs(first.angle);
    const side = turn < 0.7 ? "AHEAD" : turn > 2.3 ? "BEHIND" : first.angle > 0 ? "RIGHT" : "LEFT";
    const low = hp <= 1;
    let title: string;
    if (first.fighter) title = side === "BEHIND" ? "RIVAL ON YOUR TAIL!" : side === "AHEAD" ? "RIVAL HEAD ON!" : `RIVAL ON YOUR ${side}!`;
    else title = first.below ? "HIT FROM BELOW!" : side === "AHEAD" || side === "BEHIND" ? `HIT FROM ${side}!` : `HIT FROM THE ${side}!`;
    const tip = low ? "LOW HEALTH: LET GO OF FIRE, BREAK OFF" : first.fighter ? "TURN AND FIGHT, OR BREAK OFF" : count > 1 ? "LET GO OF FIRE AND MOVE" : "";
    return { arrows, warning: { title, tip, hot: tip !== "" } };
  }
}
