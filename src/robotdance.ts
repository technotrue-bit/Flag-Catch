/**
 * The Mech Frog's celebration (see celebrate.ts): the robot, of course. A pose a beat, snapped into and held, then a jump
 * with its sword to the sky. Only numbers here; mechpose.ts puts the joints there.
 */
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const ease = (a: number, b: number, v: number) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Its joints in its celebration, the robot dance: how much it has them (0 to 1), and where. */
export class RobotPose {
  k = 0;
  /** Chest, head and knees. */
  yaw = 0;
  look = 0;
  knee = 0;
  /** Sword arm: raised, out to its side, elbow, and how far over its blade leans. */
  armR = 0;
  outR = 0;
  elbowR = 0;
  tip = 0;
  /** Shield arm. */
  armL = 0;
  outL = 0;
  elbowL = 0;

  clear(): void {
    this.k = this.yaw = this.look = this.knee = this.armR = this.outR = this.elbowR = this.tip = this.armL = this.outL = this.elbowL = 0;
  }
}

/** The robot dance: each beat's pose, [chest, look, knees, sword arm, its elbow, blade, shield arm, its elbow]. */
const BEATS: ReadonlyArray<readonly [number, number, number, number, number, number, number, number]> = [
  [0.5, -0.5, 0.1, -1.5, -1.55, 0.1, -0.1, -1.5],
  [-0.5, 0.5, 0.4, -0.1, -1.5, 1.5, -1.5, -1.55],
  [0.5, 0.6, 0.1, -1.5, -1.55, 0.1, -0.1, -1.5],
  [0, -0.6, 0.55, -1.5, -0.1, 1.55, -1.5, -0.1],
  [-0.65, -0.6, 0.1, -0.1, -1.5, 1.5, -1.5, -1.55],
  [0.65, 0.6, 0.4, -1.5, -1.55, 0.1, -0.1, -1.5],
  [0, 0, 0.6, -0.4, -1.9, 0.1, -0.4, -1.9],
];
/** Seconds a beat, and how much of one it takes to snap to the next pose. */
const BEAT = 0.29;
const SNAP = 0.3;

/** Where it is `s` seconds into its celebration: a pose a beat, then a jump with its sword to the sky and its shield out. */
export function robotAt(s: number, out: RobotPose): void {
  const last = BEATS.length - 1;
  const n = Math.min(last, Math.max(0, Math.floor(s / BEAT)));
  const a = BEATS[Math.max(0, n - 1)];
  const b = BEATS[n];
  const u = ease(0, SNAP, s / BEAT - n);
  // Up it goes, and holds it.
  const up = ease(last * BEAT + 0.42, last * BEAT + 0.58, s);
  const at = (i: number, end: number) => mix(mix(a[i], b[i], u), end, up);
  out.k = ease(0, 0.12, s) * (1 - ease(2.85, 3.15, s));
  out.yaw = at(0, -0.3);
  out.look = at(1, 0) * out.k;
  out.knee = at(2, -0.1);
  out.armR = at(3, -2.95);
  out.outR = mix(0, -0.12, up);
  out.elbowR = at(4, -0.08);
  out.tip = at(5, 0);
  out.armL = at(6, -0.9);
  out.outL = mix(0, 0.95, up);
  out.elbowL = at(7, -0.35);
}
