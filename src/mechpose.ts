/**
 * How the Mech Frog holds itself: striding along with its shield up in front, swinging its sword across, charging
 * with the shield out and the sword leveled past it, and folding down into a frog that kicks off with its haunches.
 * Only moves the rig's limbs, head and body, so the tests can pose it (main.ts calls it from animate()).
 */
import type * as THREE from "three";
import { type AnimalRig, MECH_DROP, MECH_FIGHT, MECH_FROG } from "./critters";

/** Seconds a sword swing takes to look at, and the bash's lunge and recovery (the sim's charge lasts a bit less). */
export const SLASH_TIME = 0.3;
export const BASH_LOOK = 0.62;

export interface MechPose {
  /** 0 standing to fight, 1 folded down as a frog (it may spring a touch past). */
  frog: number;
  /** How far through its stride it is (radians), and how hard it's striding (0 still, 1 flat out). */
  walk: number;
  stride: number;
  /** How far through a sword swing (0 to 1, or -1 for none), and which way it sweeps (1 from its right, -1 back). */
  slash: number;
  side: number;
  /** How far through a shield bash, 0 to 1, or -1 for none. */
  bash: number;
  /** Off the ground, and how fast it's rising (m/s). */
  air: boolean;
  vy: number;
  /** Clock for its idle breathing. */
  t: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (a: number, b: number, v: number) => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Where a limb's joint sits when it's at rest (kept from the first look at it). */
function rest(o: THREE.Object3D): THREE.Vector3 {
  return (o.userData.rest ??= o.position.clone()) as THREE.Vector3;
}

/** How far out a bash's lunge is: out fast, held, and drawn back in. */
export function bashReach(u: number): number {
  return u < 0 ? 0 : u < 0.18 ? ease(0, 0.18, u) : 1 - ease(0.62, 1, u);
}

export function mechPose(r: AnimalRig, s: MechPose): void {
  const m = r.mech;
  if (!m) return;
  const k = clamp01(s.frog);
  // One form's limbs fold into their joints before the other's grow out.
  const fight = Math.max(0.01, 1 - ease(0, 0.55, k));
  const frog = Math.max(0.01, ease(0.4, 1, k));
  for (const n of MECH_FIGHT) {
    m[n].visible = fight > 0.02;
    m[n].scale.setScalar(fight);
  }
  for (const n of MECH_FROG) {
    m[n].visible = frog > 0.02;
    m[n].scale.setScalar(frog);
  }
  const h = rest(r.head);
  r.head.position.set(h.x, mix(h.y, h.y - 0.24, k), mix(h.z, h.z + 0.3, k));
  r.body.position.y -= MECH_DROP * Math.max(0, s.frog);

  const lunge = bashReach(s.bash) * (1 - k);
  // The stride: each leg swings from the hip and lifts as it comes through. In the air they trail.
  for (const side of [1, -1]) {
    const leg = side > 0 ? m.legL : m.legR;
    const at = rest(leg);
    const a = s.walk + (side > 0 ? 0 : Math.PI);
    leg.rotation.x = s.air ? (side > 0 ? 0.5 : -0.25) : Math.sin(a) * 0.7 * s.stride * (1 - lunge) + lunge * (side > 0 ? -0.75 : 0.7);
    leg.position.y = at.y + (s.air ? 0 : Math.max(0, Math.cos(a)) * 0.13 * s.stride);
  }
  r.body.position.y += (s.air ? 0 : Math.abs(Math.sin(s.walk)) * 0.07 * s.stride - lunge * 0.12) * (1 - k);
  r.body.rotation.x += (0.06 * s.stride + lunge * 0.24) * (1 - k);

  // The sword arm: at rest it hangs, the blade up out of its fist and leaning forward. A swing lifts the arm, levels
  // the blade and sweeps both across; the bash points them straight out past the shield.
  const sword = m.sword;
  sword.rotation.order = "YXZ";
  let lift = Math.sin(s.walk) * 0.18 * s.stride;
  let pitch = 0.3 + Math.sin(s.t * 2.2) * 0.03;
  let yaw = -0.1;
  if (s.slash >= 0) {
    const up = ease(0, 0.16, s.slash) * (1 - ease(0.72, 1, s.slash));
    const sweep = mix(-1.2, 0.95, ease(0.1, 0.68, s.slash)) * s.side;
    lift = mix(lift, -1.0, up);
    pitch = mix(pitch, 1.5, up);
    yaw = mix(yaw, sweep, up);
    r.body.rotation.y += sweep * 0.3 * up;
  }
  lift = mix(lift, -1.05, lunge);
  pitch = mix(pitch, 1.36, lunge);
  yaw = mix(yaw, 0.06, lunge);
  sword.rotation.set(lift, yaw, 0);
  // How far the blade itself tips over, whatever the arm does.
  m.blade.rotation.x = pitch - lift;

  // The shield arm: up in front, drawn in to swing, punched out ahead in a bash.
  const shield = m.shield;
  const sat = rest(shield);
  shield.position.set(sat.x - 0.06 * lunge, sat.y + Math.sin(s.t * 2.2 + 1) * 0.015, sat.z + 0.22 * lunge);
  shield.rotation.set(-0.3 * lunge, 0, 0);
  // animate() leaves z to us.
  r.body.position.z = 0.4 * lunge;

  // The frog's haunches: kicked out behind as it takes off, drawn back in under it to land.
  const kick = s.air ? Math.max(-0.25, Math.min(1.15, 0.45 + s.vy * 0.1)) : 0;
  for (const leg of [m.hindL, m.hindR]) leg.rotation.x = kick;
  m.pack.rotation.x = s.air ? Math.max(-0.12, Math.min(0.12, -s.vy * 0.02)) : 0;
}
