/**
 * Aiming the Night Bat's sniping gun out of the side of its bomber. The bomber flies straight on while the gun looks
 * down at the ground, so what you aim at is a place on the ground: leave the stick alone and the sights stay on that
 * place as you fly past it, until the gun can't swing any further round and they slide along with you. The stick moves
 * them. They never go to a rival by themselves.
 *
 * It says which way to point the gun; sim.ts (aimSideGun) points it.
 */
import { barrelDir, snipeMount, snipePitch, snipeYaw, tune } from "./sim";

export interface Plane {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** How fast the sights move at full stick, in radians a second round and up or down, and how far forward they start. */
export const SIDE_AIM = { round: 0.95, tilt: 0.65, ahead: 0.45 } as const;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** A light touch moves the sights gently, a full push as fast as they go. */
const fine = (v: number) => {
  const a = Math.min(1, Math.abs(v));
  return a < 0.1 ? 0 : Math.sign(v) * Math.pow((a - 0.1) / 0.9, 1.6);
};

/** Where a line from (x, y, z) along `yaw` and `pitch` meets the ground, or how far the gun reaches along it. */
export function groundAlong(x: number, y: number, z: number, yaw: number, pitch: number, ground: (x: number, z: number) => number): [number, number, number] {
  const [ux, uy, uz] = barrelDir(yaw, pitch);
  const under = (d: number) => y + uy * d <= ground(x + ux * d, z + uz * d);
  let near = 0;
  let far = tune.snipeRange;
  for (let d = 2; d <= tune.snipeRange; d += 2) {
    if (under(d)) {
      far = d;
      break;
    }
    near = d;
  }
  if (near < far) {
    for (let k = 0; k < 8; k++) {
      const mid = (near + far) / 2;
      if (under(mid)) far = mid;
      else near = mid;
    }
  }
  return [x + ux * far, y + uy * far, z + uz * far];
}

export class SideAim {
  /** Which side the gun is out of: 1 left, -1 right; 0 while it's put away. */
  side: 1 | -1 | 0 = 0;
  /** The place it's aimed at. */
  x = 0;
  y = 0;
  z = 0;

  stop(): void {
    this.side = 0;
  }

  /** Out of `side`, a little forward (it's about to fly past) and down at the ground. */
  start(p: Plane, side: 1 | -1, ground: (x: number, z: number) => number): void {
    this.side = side;
    const [mx, my, mz] = snipeMount(p, p.heading, side);
    // (From where it's about to climb to.)
    [this.x, this.y, this.z] = groundAlong(mx, my + tune.snipeRise, mz, p.heading + side * (Math.PI / 2 - SIDE_AIM.ahead), -tune.snipeDown, ground);
  }

  /** One step of `dt` seconds with the stick at (sx, sy), right and up: the world direction to point the gun, and its pitch. */
  step(p: Plane, sx: number, sy: number, dt: number, ground: (x: number, z: number) => number): [number, number] {
    const side = this.side || 1;
    const [mx, my, mz] = snipeMount(p, p.heading, side);
    const [dx, dy, dz] = [this.x - mx, this.y - my, this.z - mz];
    const to = wrap(Math.atan2(dx, dz) - p.heading);
    const down = Math.atan2(dy, Math.hypot(dx, dz));
    const yaw = snipeYaw(to - fine(sx) * SIDE_AIM.round * dt, side);
    const pitch = snipePitch(down + fine(sy) * SIDE_AIM.tilt * dt);
    // Moved, or at the end of its swing: on to a new place. Otherwise it keeps the one it has.
    if (Math.abs(wrap(yaw - to)) > 1e-6 || Math.abs(pitch - down) > 1e-6) {
      [this.x, this.y, this.z] = groundAlong(mx, my, mz, p.heading + yaw, pitch, ground);
    }
    return [p.heading + yaw, pitch];
  }
}
