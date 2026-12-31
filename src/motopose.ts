/**
 * How the Dash Panther rides its race motorcycle. MotoBody keeps what it's in the middle of: which pistols are out and
 * where they point, their kick, the twirl they load with, the sticky bomb held out at whoever it's beside, and the
 * wheels folding flat to hover. motoPose puts the rig's joints there: tucked in at speed, hanging off the side toward
 * whoever it's shooting, sat up with both pistols out when it stops. Only moves the rig's joints, head, wheels and
 * body, so the tests can pose it (main.ts calls it from animate()).
 */
import * as THREE from "three";
import { type AnimalRig, BIKE } from "./critters";
import { type Spring, springTo } from "./feel";

/** Seconds a pistol stays up after its last shot, riding; how far its kick throws it up (radians); how high it hovers (m). */
export const DRAW_HOLD = 0.75;
const KICK = 0.55;
export const HOVER_LIFT = 0.26;
/** How far a folded wheel drops, so its flat top clears the forks (m). */
const FOLD_DROP = 0.2;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (v: number) => {
  const u = clamp(v, 0, 1);
  return u * u * (3 - 2 * u);
};

/** One pistol: how far out it is (0 in its holster, 1 leveled), the way it points in the world, and its kick. */
interface Hand {
  out: Spring;
  yaw: number;
  pitch: number;
  /** Seconds it stays up yet. */
  hold: number;
  kick: number;
}

export interface MotoMoment {
  heading: number;
  speed: number;
  /** Standing still, so both pistols are out. */
  dual: boolean;
  /** Seconds till its pistols are loaded (0: they are), out of `reload`. */
  reloadT: number;
  reload: number;
  /** Over water, on its folded wheels. */
  hover: boolean;
  /** The way to the rival it's getting a bomb onto (radians in the world), or null; and how far along it is, 0 to 1. */
  bomb: number | null;
  bombed: number;
  /** Out of it: stunned, or knocked out. */
  limp: boolean;
  t: number;
}

/** What it's in the middle of. */
export class MotoBody {
  /** Left, then right. */
  readonly hands: [Hand, Hand] = [this.hand(), this.hand()];
  /** 0 on its wheels, 1 hovering on them folded flat. */
  readonly fold: Spring = { x: 0, v: 0 };
  /** Tucked in behind the screen; sat up with both pistols; hung off to one side (+ its left). */
  readonly tuck: Spring = { x: 0, v: 0 };
  readonly up: Spring = { x: 0, v: 0 };
  readonly hang: Spring = { x: 0, v: 0 };
  /** The bomb held out, and which way (in the world). */
  readonly reach: Spring = { x: 0, v: 0 };
  bombYaw = 0;
  bombed = 0;
  /** How far through loading, 0 to 1; or -1. */
  load = -1;
  sway = 0;
  /** Its celebration (see celebrate.ts): how far up off its seat with its pistols in the air (0 to 1), and how far round they've twirled. */
  cheer = 0;
  twirl = 0;
  /** Whether it was hovering last time main.ts asked, for the sound of its wheels folding. */
  hover = false;

  private hand(): Hand {
    return { out: { x: 0, v: 0 }, yaw: 0, pitch: 0, hold: 0, kick: 0 };
  }

  /** The pistol in `hand` (1 left, -1 right) fired along `yaw` and `pitch`. */
  shot(hand: number, yaw: number, pitch = 0): void {
    const h = this.hands[hand > 0 ? 0 : 1];
    h.yaw = yaw;
    h.pitch = pitch;
    h.hold = DRAW_HOLD;
    h.kick = 1;
    // Fired from the hip: it's out at once.
    h.out.x = Math.max(h.out.x, 0.7);
  }

  step(m: MotoMoment, dt: number): this {
    const fast = clamp(Math.abs(m.speed) / 16, 0, 1);
    const loading = m.reloadT > 0;
    this.load = loading ? clamp(1 - m.reloadT / m.reload, 0, 1) : -1;
    const [l, r] = this.hands;
    let aim = 0;
    for (const h of this.hands) {
      h.hold = Math.max(0, h.hold - dt);
      h.kick = Math.max(0, h.kick - dt * 9);
      // Nobody in its sights: standing, it brings that pistol back to the ready, out ahead and a little wide.
      if (h.hold <= 0) {
        const ready = m.heading + (h === l ? 0.45 : -0.45);
        h.yaw += wrap(ready - h.yaw) * Math.min(1, dt * 7);
        h.pitch += (0.18 - h.pitch) * Math.min(1, dt * 7);
      }
      springTo(h.out, !m.limp && (m.dual || h.hold > 0 || (loading && h.out.x > 0.3)) ? 1 : 0, dt, 260, 0.75);
      aim += h.hold > 0 ? wrap(h.yaw - m.heading) : 0;
    }
    springTo(this.up, m.dual && !m.limp ? 1 : 0, dt, 90, 0.7);
    springTo(this.tuck, m.limp ? 0 : fast * (1 - 0.45 * Math.max(l.out.x, r.out.x)), dt, 60, 0.8);
    // Riding, it hangs off toward whoever it's shooting, further the more they're to the side.
    const shooting = l.hold > 0 || r.hold > 0;
    const side = shooting && !m.dual && !m.limp ? Math.sign(aim) * clamp(0.45 + Math.abs(Math.sin(clamp(aim, -Math.PI / 2, Math.PI / 2))) * 0.75, 0, 1) : 0;
    springTo(this.hang, side, dt, 80, 0.62);
    springTo(this.fold, m.hover ? 1 : 0, dt, 130, 0.6);
    springTo(this.reach, m.bomb !== null && !m.limp ? 1 : 0, dt, 200, 0.7);
    if (m.bomb !== null) this.bombYaw = m.bomb;
    this.bombed = m.bombed;
    this.sway += dt * (2 + fast * 5);
    return this;
  }
}

const way = new THREE.Vector3();
const spot = new THREE.Vector3();
const toBody = new THREE.Quaternion();
const toRider = new THREE.Quaternion();
const grip = new THREE.Quaternion();
const aimed = new THREE.Quaternion();
const turn = new THREE.Euler();

/**
 * Pose `rig` (its body already leaned, pitched and placed for its ride by main.ts) as `b` has it, facing `heading`.
 * The body leans further with it as it hangs off, and rises when it hovers.
 */
export function motoPose(rig: AnimalRig, b: MotoBody, heading: number, t: number): void {
  const j = rig.moto;
  if (!j) return;
  const { body, head } = rig;
  const { hip, shoulder, neck, reach } = BIKE;
  const tuck = b.tuck.x;
  const up = b.up.x;
  const hang = b.hang.x;
  // Pulled up onto its back wheel or down onto its front one, that wheel stays on the ground.
  if (Math.abs(body.rotation.x) < 1) body.position.y += Math.abs(Math.sin(body.rotation.x)) * Math.abs(body.rotation.x > 0 ? BIKE.front : BIKE.rear) * 0.92;
  body.rotation.z -= hang * 0.25;

  // Over water: the wheels fold flat, hub down, and spin like fans over a ring of light.
  const fold = b.fold.x;
  body.position.y += fold * HOVER_LIFT;
  for (const w of rig.wheels) {
    w.rotation.order = "ZYX";
    w.rotation.z = (fold * Math.PI) / 2;
    w.position.y = BIKE.wheel - FOLD_DROP * fold;
  }
  j.glow.visible = fold > 0.2;
  if (j.glow.visible) {
    const beat = 1 + Math.sin(t * 9) * 0.05;
    j.glow.position.y = -0.03 - 0.04 * fold;
    j.glow.scale.set(fold * beat, 1, 1);
  }

  // The rider: over the tank at speed, upright with both pistols out, off to the side to shoot.
  const [l, r] = b.hands;
  let look = 0;
  const seen = Math.max(l.hold, r.hold) > 0 ? (l.hold >= r.hold ? l : r) : null;
  if (seen) look = wrap(seen.yaw - heading);
  const holdOut = Math.max(l.out.x, r.out.x);
  const twist = clamp(look, -1.5, 1.5) * 0.5 * holdOut;
  j.rider.position.set(hip[0] + hang * 0.16, hip[1] - tuck * 0.04 - Math.abs(hang) * 0.05, hip[2] + tuck * 0.05);
  j.rider.rotation.set(0.2 + tuck * 0.42 - up * 0.28, twist, -hang * 0.34);
  if (b.cheer > 0) {
    // Stood on the pegs.
    j.rider.position.y += 0.3 * b.cheer;
    j.rider.position.z += 0.12 * b.cheer;
    j.rider.rotation.x += (-0.08 - j.rider.rotation.x) * b.cheer;
    j.rider.rotation.y *= 1 - b.cheer;
  }

  // The head goes with the shoulders but keeps its eyes level, on whoever it's shooting at.
  spot.set(neck[0], neck[1], neck[2]).applyEuler(j.rider.rotation).add(j.rider.position);
  head.position.copy(spot);
  head.rotation.x += (j.rider.rotation.x - 0.2) * 0.35;
  head.rotation.y += clamp(look, -1.9, 1.9) * 0.75 * holdOut;
  head.rotation.z += j.rider.rotation.z * 0.35;

  toBody.setFromEuler(body.rotation).invert();
  toRider.setFromEuler(j.rider.rotation).invert();
  const bombSide = Math.sin(b.bombYaw - heading) >= 0 ? 1 : -1;
  const bombOn = b.reach.x > 0.05;
  for (const s of [1, -1] as const) {
    const arm = s > 0 ? j.armL : j.armR;
    const gun = s > 0 ? j.gunL : j.gunR;
    const h = b.hands[s > 0 ? 0 : 1];
    // On the grip: the paw goes where the bar is, however it sits.
    way.set(s * BIKE.grip[0], BIKE.grip[1] + 0.06, BIKE.grip[2]).sub(j.rider.position).applyQuaternion(toRider).sub(arm.position);
    const far = clamp(way.length() / reach, 0.75, 1.3);
    grip.setFromEuler(turn.set(-Math.atan2(way.y, Math.hypot(way.x, way.z)), Math.atan2(way.x, way.z), 0, "YXZ"));
    const bombing = bombOn && bombSide === s;
    const out = clamp(bombing ? b.reach.x : h.out.x, 0, 1.1);
    // Or leveled at them: the way in the world, turned into the leaning bike's terms and then the rider's.
    const yaw = (bombing ? b.bombYaw : h.yaw) - heading;
    const lift = bombing ? -0.25 - Math.sin(b.bombed * Math.PI * 6) * 0.06 : h.pitch + h.kick * KICK + (b.load >= 0 ? Math.sin(b.load * Math.PI) * 0.75 : 0);
    way.set(Math.sin(yaw) * Math.cos(lift), Math.sin(lift), Math.cos(yaw) * Math.cos(lift)).applyQuaternion(toBody).applyQuaternion(toRider);
    aimed.setFromEuler(turn.set(-Math.asin(clamp(way.y, -1, 1)), Math.atan2(way.x, way.z), 0, "YXZ"));
    arm.quaternion.slerpQuaternions(grip, aimed, clamp(out, 0, 1));
    arm.scale.z = far + (1 - (bombing ? 0 : h.kick * 0.14) - far) * clamp(out, 0, 1);
    arm.position.set(s * shoulder[0], shoulder[1], shoulder[2]);
    gun.visible = !bombing && h.out.x > 0.15;
    if (gun.visible) {
      const k = clamp(h.out.x * 1.2, 0.2, 1);
      gun.scale.set(k, k, k / arm.scale.z);
      // Loading, it twirls them on a claw, twice round.
      gun.rotation.x = b.load >= 0 ? -ease(b.load) * Math.PI * 4 : 0;
    }
    if (b.cheer > 0 && !bombing) {
      // Both paws up and a little out, twirling its pistols on a claw.
      way.set(s * 0.42, 1, 0.18).normalize();
      aimed.setFromEuler(turn.set(-Math.asin(way.y), Math.atan2(way.x, way.z), 0, "YXZ"));
      arm.quaternion.slerp(aimed, b.cheer);
      arm.scale.z += (1 - arm.scale.z) * b.cheer;
      if (b.cheer > 0.25) {
        const k = clamp(b.cheer * 1.3, 0.2, 1);
        gun.visible = true;
        gun.scale.set(k, k, k / arm.scale.z);
        gun.rotation.x = -b.twirl;
      }
    }
    if (bombing && j.bomb.parent !== arm) arm.add(j.bomb);
  }
  j.bomb.visible = bombOn;
  if (bombOn) j.bomb.scale.setScalar(clamp(b.reach.x, 0.2, 1.1) * (1 + Math.max(0, Math.sin(b.bombed * b.bombed * 40)) * 0.12));

  // Its tail streams out behind at speed and curls up when it stops, swishing all the while.
  j.tail.rotation.set(0.05 - tuck * 0.5 + up * 0.15 + Math.sin(b.sway * 1.3) * 0.08, Math.sin(b.sway) * (0.28 + 0.2 * up) - 0.25 - hang * 0.4, Math.sin(b.sway * 0.7) * 0.2);
}
