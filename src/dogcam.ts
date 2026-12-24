/**
 * The camera in a dogfight. Flying about, the view hangs far back and high, so the island lies open below you; in a
 * fight that made two specks over a map of you and your rival. So a fight gets a camera of its own, with two views:
 *
 * - Hunting (you're firing at a rival flyer, or locking on to one), it's tight behind you: you fill the lower middle of
 *   the picture and they sit clear above your head. As they break to one side the view swings after them, so you see
 *   which way to turn.
 * - Hunted (one is on your tail), it drops back past them: they're big up front, with you off ahead of them, so you see
 *   who it is and how close. They sit low in the middle, in the gap between the stick and the buttons. Shake them off
 *   and you see them sail past.
 *
 * In both the horizon tips over as you turn. A barrel roll punches it in close behind you and throws the horizon hard
 * over with you, then draws back out to show you who flew wide. Your steering in the air doesn't go by the camera (see
 * flyStick), so it's exactly as it was. With Reduce motion it isn't used: the view stays where it always is. Kept free
 * of three.js, so the tests can drive it.
 */
import { flies, isHeli } from "./animals";
import { onTail } from "./dogfight";
import { type Match, type Player, tune } from "./sim";

export const DOGCAM = {
  /** Hunting: how far behind you it flies, how far over you, how far ahead of you it looks and how high (m). */
  back: 5.6,
  up: 4.3,
  ahead: 8,
  look: 2.2,
  /** With the rival right on top of you it stands back by this much more, and climbs by this much, to show two of you and not one. */
  crowd: 2.6,
  close: 4,
  /** One you're after who gets round behind you (looping over you, say) is seen like one on your tail, this close by (m). */
  round: 8,
  /**
   * A rival below you would be hidden behind you, so for each meter they are it climbs this much and looks down this
   * much. The Night Bat's bomber always hunts from above, and it's a wide plane: this much higher again.
   */
  under: 1.6,
  underLook: 1.2,
  wide: 2.1,
  /** Hunted: how far behind the one on your tail it flies, how far over you, and how far out toward the buttons (m). */
  shoulder: 6.6,
  over: 4,
  side: 1.4,
  /** Flying lower than this it goes up by this much more for each meter, to see over the trees. */
  low: 6,
  lowUp: 0.35,
  /** One further back than tailMax isn't in the picture yet: until it is, the view waits this far behind you (m). */
  tailMax: 14,
  wait: 9.5,
  /** Past 8 m back it flies this much lower over you for each meter, so they stay up in the picture. */
  overFar: 0.16,
  /** It keeps this far from whoever is on your tail, or was a moment ago, however close they come by (m). */
  clear: 4.6,
  /** A helicopter is bigger: it stands back and up by this much more for one. */
  heliBack: 1.8,
  heliUp: 0.6,
  /** Over the top of a loop you come back past where it flies, so it goes back out by this share: hunting, and hunted. */
  loop: 0.85,
  loopHunted: 0.5,
  /** Hunting, it swings by this share of the rival's bearing off your nose, up to this far (rad). */
  swing: 0.72,
  swingMax: 0.95,
  /** The horizon tips by this much for each rad/s of turn, up to this far (rad); a helicopter's a good deal less. */
  tip: 0.085,
  tipMax: 0.3,
  tipHeli: 0.035,
  /** A barrel roll: it punches in to this far behind you and over you, looking right at you: this far past you and this high (m). */
  rollBack: 5,
  rollUp: 2,
  rollAhead: 1.5,
  rollLook: 1.1,
  /** It's there almost at once, stays till this far through the roll (0 to 1), and is back out as you come round. */
  rollIn: 18,
  rollStay: 0.45,
  rollOut: 7,
  /** The horizon goes this far over with you (rad), and from this far through the roll (0 to 1) it levels off again. */
  rollTip: 0.8,
  rollLevel: 0.5,
  /** It comes in this quickly, and waits this long after the fight before it goes back out this slowly. */
  inRate: 3.2,
  outRate: 1.3,
  hold: 1.2,
  /** It follows the rival you were firing at out to this far (m). */
  reach: 42,
} as const;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The rival flyer you're after: the one you're locking a missile or net on to, or were last firing at. */
export function quarry(m: Match, me: Player): Player | undefined {
  const near = (id: number): Player | undefined => {
    const o = id >= 0 ? m.players[id] : undefined;
    return o && o.team !== me.team && o.out <= 0 && flies(o.def) && Math.hypot(o.x - me.x, o.z - me.z) < DOGCAM.reach ? o : undefined;
  };
  return (me.lockHoldT > 0 ? near(me.lockTarget) : undefined) ?? (me.engageT > 0 ? near(me.engageId) : undefined);
}

export class DogCam {
  /** How far in it is, 0 (the view as ever) to 1. */
  k = 0;
  /** How far the view is swung round from your heading (rad), and how far the horizon is tipped. */
  yaw = 0;
  roll = 0;
  /** How far it has punched in for a barrel roll, 0 to 1. */
  punch = 0;
  /** How tight behind you it is: 1 hunting, 0 when it's anywhere further out. */
  get tight(): number {
    return this.k * this.hunt;
  }
  /** How much higher than usual it flies to hunt a rival above (it drops a little) or below you (m). */
  private get climb(): number {
    return -this.lift * (this.lift < 0 ? DOGCAM.under : 0.35) + (this.wide ? DOGCAM.wide : 0) + DOGCAM.close * this.high;
  }
  /** Where it flies and what it looks at, as `place` last had them. */
  readonly eye = { x: 0, y: 0, z: 0 };
  readonly at = { x: 0, y: 0, z: 0 };
  /** How far in it has come, before it goes back out for a loop. */
  private near = 0;
  private loop = 0;
  /** 1 hunting, 0 hunted. */
  private hunt = 1;
  /** Hunting: how much higher (above 0) or lower the rival is than you (m), and how close they are, 0 to 1. */
  private lift = 0;
  private crowd = 0;
  /** How far it has climbed for one close by, ahead or behind, 0 to 1. */
  private high = 0;
  /** Hunted: how far behind you it flies, how much higher than you the chaser is, and how far out it has slid (above 0 to your left). */
  private tail: number = DOGCAM.wait;
  private rise = 0;
  private slid = 0;
  private extra = 0;
  /** Whoever is behind you, on your tail or just past you, or was in the last `foeT` seconds. */
  private foe: Player | undefined;
  private foeT = 0;
  private heli = false;
  private wide = false;
  private wait = 0;
  private turn = 0;
  private lastH = Number.NaN;

  reset(): void {
    this.k = this.near = this.loop = this.yaw = this.roll = this.punch = this.foeT = this.lift = this.crowd = this.high = this.rise = this.slid = this.extra = this.wait = this.turn = 0;
    this.tail = DOGCAM.wait;
    this.foe = undefined;
    this.lastH = Number.NaN;
  }

  /** One drawn frame, with your heading as it's drawn. The buttons are on the right, or on the left for `leftHanded` play. */
  update(dt: number, m: Match, me: Player, heading: number, leftHanded = false): void {
    const up = flies(me.def) && me.out <= 0 && !me.onSurface;
    const rival = up ? quarry(m, me) : undefined;
    const chaser = up ? onTail(m, me) : undefined;
    const ease = (rate: number): number => Math.min(1, dt * rate);
    this.heli = isHeli(me.def);
    this.wide = !!me.def.highFlyer;
    this.wait = up && (rival || chaser || m.missileLock) ? DOGCAM.hold : Math.max(0, this.wait - dt);
    const inn = this.wait > 0 && up;

    /** Whoever it drops back past. */
    let behind = chaser;
    let yaw = 0;
    let lift = 0;
    let crowd = 0;
    let high = 0;
    let after = false;
    if (rival) {
      const dx = rival.x - me.x;
      const dz = rival.z - me.z;
      const d = Math.hypot(dx, dz);
      const off = wrap(Math.atan2(dx, dz) - heading);
      after = Math.abs(off) < 1.9 || (!chaser && d > DOGCAM.round);
      if (!after) behind ??= rival;
      high = 1 - smooth(2.5, 6.5, d);
      // Eyes on them while they're ahead or to the side; once they're round behind you it looks where you're going.
      const see = (1 - smooth(1.7, 2.5, Math.abs(off))) * smooth(1.5, 6, d);
      yaw = clamp(off * DOGCAM.swing, -DOGCAM.swingMax, DOGCAM.swingMax) * see;
      lift = clamp(rival.y - me.y, -6, 6) * see;
      crowd = 1 - smooth(3, 9, d);
    }
    this.foeT = behind ? 3 : this.foeT - dt;
    this.foe = behind ?? (this.foeT > 0 && this.foe && this.foe.out <= 0 ? this.foe : undefined);
    // They can be past you in a tenth of a second, so it's quicker about it with them close by.
    const swift = 3 + 6 * crowd;
    // One view or the other; with neither (you've just shaken them off, say) it stays as it is.
    if (after || behind || m.missileLock) this.hunt += ((after ? 1 : 0) - this.hunt) * (this.near < 0.05 ? 1 : ease(swift));
    if (behind) {
      const d = Math.hypot(behind.x - me.x, behind.z - me.z);
      high = 1 - smooth(2.5, 6.5, d);
      const seen = d < DOGCAM.tailMax;
      this.tail += ((seen ? Math.max(3, d) + DOGCAM.shoulder : DOGCAM.wait) - this.tail) * ease(swift);
      const low = seen ? Math.max(0, d - 8) * DOGCAM.overFar : 0;
      this.rise += (clamp(behind.y - me.y, 0, 5) - low - this.rise) * ease(4);
      this.slid += ((seen ? (leftHanded ? DOGCAM.side : -DOGCAM.side) : 0) - this.slid) * ease(3);
    }
    this.extra += (Math.max(0, DOGCAM.low - me.alt) * DOGCAM.lowUp - this.extra) * ease(3);

    this.near += ((inn ? 1 : 0) - this.near) * ease(inn ? DOGCAM.inRate : DOGCAM.outRate);
    if (!inn && this.near < 0.002) this.near = 0;
    const over = me.loopT > 0 ? Math.min(1, 1.6 * Math.sin(Math.PI * (1 - me.loopT / tune.loopTime))) : 0;
    this.loop += (over - this.loop) * ease(9);
    this.k = this.near * (1 - mix(DOGCAM.loopHunted, DOGCAM.loop, this.hunt) * this.loop);

    // How fast you're turning, off the heading as drawn.
    const spun = Number.isNaN(this.lastH) || dt <= 0 ? 0 : wrap(heading - this.lastH) / dt;
    this.lastH = heading;
    this.turn += (clamp(spun, -6, 6) - this.turn) * ease(7);
    this.yaw += (yaw - this.yaw) * ease(5);
    this.lift += (lift - this.lift) * ease(5);
    this.crowd += (crowd - this.crowd) * ease(swift);
    this.high += (high - this.high) * ease(3 + 6 * high);
    let tip = clamp(this.turn * (this.heli ? DOGCAM.tipHeli : DOGCAM.tip), -DOGCAM.tipMax, DOGCAM.tipMax);
    const rolling = up && me.rollT > 0;
    const u = rolling ? 1 - me.rollT / tune.rollTime : 1;
    if (rolling) tip -= me.rollDir * DOGCAM.rollTip * (1 - smooth(DOGCAM.rollLevel, 1, u));
    const tight = u < DOGCAM.rollStay;
    this.punch += ((tight ? 1 : 0) - this.punch) * ease(tight ? DOGCAM.rollIn : DOGCAM.rollOut);
    this.roll += ((up ? tip : 0) - this.roll) * ease(rolling ? 16 : 9);
  }

  /** Works out `eye` and `at` for you at x, y, z with the view facing `yaw`, `zoom` times as far out as usual. */
  place(x: number, y: number, z: number, yaw: number, zoom: number): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const h = this.hunt;
    const p = this.punch;
    const back = (mix(mix(this.tail, DOGCAM.back + DOGCAM.crowd * this.crowd, h), DOGCAM.rollBack, p) + (this.heli ? DOGCAM.heliBack : 0)) * zoom;
    const up = (mix(mix(DOGCAM.over + this.rise + DOGCAM.close * 0.3 * this.high, DOGCAM.up + this.climb, h), DOGCAM.rollUp, p) + this.extra * (1 - p) + (this.heli ? DOGCAM.heliUp : 0)) * zoom;
    const side = this.slid * (1 - h) * (1 - p) * zoom;
    this.eye.x = x - fx * back + fz * side;
    this.eye.y = y + up;
    this.eye.z = z - fz * back - fx * side;
    // Never in the way of a rival coming by, or they'd fill the picture and hide you. One still behind it isn't in the picture.
    if (this.foe) {
      const dx = this.eye.x - this.foe.x;
      const dy = this.eye.y - this.foe.y - 0.9;
      const dz = this.eye.z - this.foe.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const off = (Math.max(0, DOGCAM.clear - d) / d) * smooth(-0.5, 1, -dx * fx - dz * fz);
      this.eye.x += dx * off;
      this.eye.y += dy * off;
      this.eye.z += dz * off;
    }
    const ahead = mix(DOGCAM.ahead, DOGCAM.rollAhead, p);
    this.at.x = x + fx * ahead + fz * side * 0.4;
    this.at.y = y + mix(DOGCAM.look + this.lift * (this.lift < 0 ? DOGCAM.underLook : 0.45) * h, DOGCAM.rollLook, p);
    this.at.z = z + fz * ahead - fx * side * 0.4;
  }
}
