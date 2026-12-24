/**
 * A look back at your own nuke. The Night Bat flies on as it falls, so it goes off behind you: for a moment the view
 * swings round in front of you to watch the cloud go up over your wings, then back. Only the picture turns; the way
 * you steer stays as it was. Firing, being knocked out or stunned brings it straight back, and Reduce motion skips it.
 */

/** Seconds it takes to swing round, to watch, and to swing back. */
export const LOOK_IN = 0.45;
export const LOOK_HOLD = 2.4;
export const LOOK_OUT = 0.55;
/** How far (m) the view stands from you, and above you, once it's round. */
const BACK = 9;
const UP = 1.6;
/** How high (m) up the cloud it looks. */
const LOOK_UP = 17;

export interface BlastEye {
  x: number;
  y: number;
  z: number;
  /** Where it looks. */
  tx: number;
  ty: number;
  tz: number;
}

const ease = (k: number) => k * k * (3 - 2 * k);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class BlastView {
  /** How far round the view is, 0 (behind you as usual) to 1 (in front of you, looking back at the cloud). */
  k = 0;
  private t = Infinity;
  private at = { x: 0, y: 0, z: 0 };

  /** Your nuke went off on the ground at (x, y, z). */
  start(x: number, y: number, z: number): void {
    this.t = 0;
    this.at = { x, y, z };
  }

  reset(): void {
    this.t = Infinity;
    this.k = 0;
  }

  /** Once a frame; `free` while nothing needs you to look where you're going. */
  update(dt: number, free: boolean): void {
    if (this.t > LOOK_IN + LOOK_HOLD + LOOK_OUT) {
      this.k = 0;
      return;
    }
    // Called away: swing back from wherever it had got to.
    if (!free && this.t < LOOK_IN + LOOK_HOLD) this.t = LOOK_IN + LOOK_HOLD + LOOK_OUT * (1 - Math.min(1, this.t / LOOK_IN));
    this.t += dt;
    const into = Math.min(1, this.t / LOOK_IN);
    const out = Math.max(0, Math.min(1, (this.t - LOOK_IN - LOOK_HOLD) / LOOK_OUT));
    this.k = ease(Math.min(into, 1 - out));
  }

  /** Turns `eye`, the usual view of you at (px, py, pz), as far round as it has got. */
  place(eye: BlastEye, px: number, py: number, pz: number): void {
    if (this.k <= 0) return;
    const was = Math.atan2(eye.tx - eye.x, eye.tz - eye.z);
    // Right over it there's no telling which way is back: look the way it came from.
    const gap = Math.hypot(this.at.x - px, this.at.z - pz);
    const to = gap > 2 ? Math.atan2(this.at.x - px, this.at.z - pz) : was + Math.PI;
    const yaw = was + wrap(to - was) * this.k;
    const mix = (a: number, b: number) => a + (b - a) * this.k;
    const back = mix(Math.hypot(eye.x - px, eye.z - pz), BACK);
    const reach = Math.max(1, Math.hypot(eye.tx - eye.x, eye.tz - eye.z));
    const far = gap + BACK;
    const slope = mix((eye.ty - eye.y) / reach, (this.at.y + LOOK_UP - (py + UP)) / far);
    eye.x = px - Math.sin(yaw) * back;
    eye.z = pz - Math.cos(yaw) * back;
    eye.y = mix(eye.y, py + UP);
    eye.tx = eye.x + Math.sin(yaw) * 20;
    eye.tz = eye.z + Math.cos(yaw) * 20;
    eye.ty = eye.y + slope * 20;
  }
}
