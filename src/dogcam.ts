/**
 * The camera in a dogfight. Flying about, the view hangs far back and high, so the island lies open below you; in a
 * fight that made two specks over a map of you and your rival. So a fight gets a camera of its own, with two views:
 *
 * - Hunting (you're firing at a rival flyer, or locking on to one), it's tight behind you: you fill the lower middle of
 *   the picture and they sit clear above your head. As they break to one side the view swings after them, so you see
 *   which way to turn.
 * - Hunted (one is on your tail), it drops back past them: they're big up front, with you off ahead of them, so you see
 *   who it is and how close. They sit low in the middle, in the gap between the stick and the buttons. Shake them off
 *   and it turns to them as they sail past, for you to go after.
 *
 * In both the horizon tips over as you turn. A barrel roll punches it in close behind you and throws the horizon hard
 * over with you, then draws back out to show you who flew wide. Your steering in the air doesn't go by the camera (see
 * flyStick), so it's exactly as it was. With Reduce motion it isn't used: the view stays where it always is. Kept free
 * of three.js, so the tests can drive it.
 */
import { flies, isHeli } from "./animals";
import { WINGTIPS } from "./contrail";
import { onTail } from "./dogfight";
import type { Rect } from "./ds";
import { type Match, type Player, tune } from "./sim";
import { cloaked } from "./stealth";

export const DOGCAM = {
  /** Hunting: how far behind you it flies, how far over you, how far ahead of you it looks and how high (m). */
  back: 5.6,
  up: 4.3,
  ahead: 8,
  look: 2.2,
  /**
   * On a rival's tail (behind them, both pointed the same way) it's a chase, and the view goes back to this far behind you
   * and over you (m), on a lens this much longer: `zoomFar` from chaseFar behind them, up to `zoomNear` at chaseNear (m). So
   * they grow in the picture as you close in on them, clear above you, with the ground racing by under you both.
   */
  chaseBack: 7.5,
  chaseUp: 3,
  /**
   * Level with them you'd hide them. So it stays as high as ever and goes only this share of the way back, its lens this
   * share of the way in, till you've got under them: all of it by `chaseUnder` below them (m).
   */
  chaseLevel: 0.25,
  zoomLevel: 0.4,
  chaseUnder: 2.8,
  zoomFar: 0.22,
  zoomNear: 0.42,
  chaseFar: 16,
  chaseNear: 6,
  /**
   * With them going up over you, that lens opens up again: from this steeply above you, all the way by this (rad). And the
   * view stands back by this many times `crowd`, so you see them loop.
   */
  highFrom: 0.24,
  highTo: 0.42,
  highBack: 2,
  /** With the rival right on top of you it stands back by this much more, to keep you both in the picture. */
  crowd: 2.6,
  /**
   * A rival below you would be hidden behind you, so for each meter they are it climbs this much and looks down this
   * much. The Night Bat's bomber hunts from above, and it's a wide plane: this much higher again. As a rival gets over
   * it that turns into this much further back, for its wings, all of it by `wideTo` above (m).
   */
  under: 1.6,
  underLook: 1.2,
  wide: 2.1,
  wideTo: 3,
  wideBack: 1.6,
  /**
   * However high over you a rival is, it never looks up so far that you drop out of the bottom of the picture: half the
   * height of the view, as a share of how far off it looks, and how far you reach below your middle, banked right over (m).
   */
  sees: 0.6,
  reachDown: 1.1,
  reachWide: 2.2,
  /**
   * And a rival you're after stays clear below the words along the top of it (see `brim`), wings and all (see flyerBox; a
   * helicopter's rotor reaches this far, m), with this much of its height to spare. The picture trails one who's
   * climbing by about this long, so it looks where they'll be by then (s).
   */
  rotor: 1.9,
  spare: 0.04,
  trail: 0.1,
  /** Hunted: how far from the one on your tail it flies, never less than `behind` back from them, and how far over you (m). */
  shoulder: 6.6,
  behind: 5,
  over: 3.4,
  /**
   * They sit straight behind you, so from straight behind them you'd be one shape. It comes round them to the side they
   * aren't on (the buttons' side, if they're dead behind), just far enough to show a gap between you, `apart` times your
   * outlines: at least `side` over, at most `sideMax` (m). They have to drift `cross` over to its side before it changes sides.
   */
  side: 1.4,
  sideMax: 4.6,
  apart: 1.2,
  cross: 1.4,
  /**
   * It faces this share of the way from you to them, so they never end up under your thumbs, but never turns further off
   * you than this (across, for each meter ahead), or one who swung wide would take you out of the picture.
   */
  between: 0.6,
  offYou: 0.3,
  /** And how high it looks (m): lower than hunting, or they'd be cut off at the bottom under a picture full of sky. */
  lookBack: -1.2,
  /** From back past them you'd both be small, so its lens is this much longer: the view takes in this much less. */
  zoom: 0.3,
  /** How far it is from a flyer's middle to the edge of its outline, and the wide bomber's (m). */
  half: 1.1,
  halfWide: 1.6,
  /** It goes up this much for each meter they are above you (they'd hide you), and down with one below you as far as `sink` (m). */
  climb: 1.35,
  sink: -2.5,
  /**
   * One further below you than that would be off the bottom of the picture, and you up under the score. So from `deepFrom`
   * below you, all of it by `deepTo` (m), it goes up to this far over you instead, this much further back, and looks
   * down between you, this share of the way from you to them, with the whole width of its lens.
   */
  deepFrom: 1.5,
  deepTo: 4.5,
  deepUp: 6.5,
  deepBack: 3,
  deepAim: 0.42,
  /** Flying lower than this it goes up by this much more for each meter, to see over the trees. */
  low: 6,
  lowUp: 0.35,
  /**
   * One further back than tailMax isn't in the picture yet: until they are, the view waits this far behind you (m). Once
   * they are, they stay in it till they're `keep` further off, so it doesn't swap to and fro with one hanging back.
   */
  tailMax: 14,
  keep: 4,
  wait: 9.5,
  /**
   * There it's right by their line of fire, so it waits at least this far over you, and goes up by `waitRise` for each
   * meter they're above you, as far as `waitHigh` of them (m).
   */
  waitUp: 4.8,
  waitRise: 0.5,
  waitHigh: 3,
  /** A shot going by closer to the lens than this is drawn thinner, the closer the thinner: a streak, not a slab over the picture (m). */
  slim: 7,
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
  /** It follows the rival you were firing at out to this far (m), and while they're no further round than this off your nose (rad). */
  reach: 42,
  beside: 1.9,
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
    return o && o.team !== me.team && o.out <= 0 && !cloaked(o) && flies(o.def) && Math.hypot(o.x - me.x, o.z - me.z) < DOGCAM.reach ? o : undefined;
  };
  return (me.lockHoldT > 0 ? near(me.lockTarget) : undefined) ?? (me.engageT > 0 ? near(me.engageId) : undefined);
}

/**
 * How thick to draw a shot, as a share of its usual self, so one going right by the `lens` doesn't cover the picture.
 * It's at x, y, z, flying at vx, vy, vz, and its tail trails `long` meters behind it. Only how it looks: where it goes
 * and what it hits are the sim's.
 */
export function slimShot(lens: { x: number; y: number; z: number }, x: number, y: number, z: number, vx: number, vy: number, vz: number, long: number): number {
  const v = Math.hypot(vx, vy, vz) || 1;
  // The nearest of it to the lens, this far back from its head.
  const back = clamp(((x - lens.x) * vx + (y - lens.y) * vy + (z - lens.z) * vz) / v, 0, long) / v;
  const near = Math.hypot(x - vx * back - lens.x, y - vy * back - lens.y, z - vz * back - lens.z);
  return clamp((near / DOGCAM.slim) ** 2, 0.002, 1);
}

/** How far flyer `o`'s wings reach from its middle (m): out to each side, or up in a steep bank. */
const wingspan = (o: Player): number => WINGTIPS[o.def.id]?.[0] ?? DOGCAM.rotor;

/** The room flyer `o` takes up in the picture, wings and all: its middle stands at `x`, `y`, and a meter is `m` long there. */
export function flyerBox(o: Player, x: number, y: number, m: number): Rect {
  const r = wingspan(o) * m;
  return { x: x - r, y: y - r, w: 2 * r, h: r + DOGCAM.half * m };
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
  /** How much of a chase it is: 1 right on a rival's tail with the view all the way in. */
  get chase(): number {
    return this.tight * this.on;
  }
  /** How far down the picture there may be words, as a share of its height (see brimOf in clearview.ts). */
  brim = 0;
  /** How much of the usual width of view it takes in, 1 or a little less. In a roll or loop it's all of it, to see them go by. */
  get lens(): number {
    const hunted = DOGCAM.zoom * this.long * (1 - this.under) * (1 - this.hunt);
    const chasing = this.on * mix(DOGCAM.zoomFar, DOGCAM.zoomNear, this.closing) * mix(DOGCAM.zoomLevel, 1, this.tucked) * (1 - this.high) * this.hunt;
    return Math.max(1 - (hunted + chasing) * this.k * (1 - this.punch) * (1 - this.loop), this.open * this.hunt);
  }
  /** How much higher than usual it flies to hunt a rival above (it drops a little) or below you (m). */
  private get climb(): number {
    return -this.lift * (this.lift < 0 ? DOGCAM.under : 0.35) + (this.wide ? DOGCAM.wide * (1 - this.beneath) : 0);
  }
  /** How far you've got down under the rival you're chasing, 0 (level, or over them) to 1. */
  private get tucked(): number {
    return clamp(this.lift / DOGCAM.chaseUnder, 0, 1);
  }
  /** How far the rival you're hunting has got over you, 0 (level, or below) to 1. */
  private get beneath(): number {
    return smooth(0, DOGCAM.wideTo, this.lift);
  }
  /** Where it flies and what it looks at, as `place` last had them. */
  readonly eye = { x: 0, y: 0, z: 0 };
  readonly at = { x: 0, y: 0, z: 0 };
  /** Which way that is (rad), for the arrows on screen. */
  get looks(): number {
    return Math.atan2(this.at.x - this.eye.x, this.at.z - this.eye.z);
  }
  /** How far in it has come, before it goes back out for a loop. */
  private near = 0;
  private loop = 0;
  /** 1 hunting, 0 hunted. */
  private hunt = 1;
  /** Hunting: how much higher (above 0) or lower the rival is than you (m), and how close they are, 0 to 1. */
  private lift = 0;
  private crowd = 0;
  /** How much of a chase it is (see chaseBack), 0 to 1, and how far you've closed in, 0 (chaseFar behind them) to 1 (chaseNear). */
  private on = 0;
  private closing = 0;
  /** How far they've gone up over you, 0 to 1 (see highFrom). */
  private high = 0;
  /** Who you're hunting, how high they were a frame ago and how fast they're climbing (m/s), and the least lens that takes you both in below the words. */
  private prey: Player | undefined;
  private preyY = 0;
  private soar = 0;
  private open = 0;
  /** Hunted: how far behind you it flies, how much higher than you the chaser is, and how far out it has slid (above 0 to your left). */
  private tail: number = DOGCAM.wait;
  private rise: number = DOGCAM.waitUp - DOGCAM.over;
  private slid = 0;
  /** How far down under you they've got, 0 to 1 (see deepFrom). */
  private under = 0;
  /** How far to the side the point it looks at is (above 0 to your left). */
  private aim = 0;
  /** How far it has dropped back past them, looking down more and with its lens longer, 0 to 1. */
  private long = 0;
  /** Which side it's out on: 1 your left, -1 your right, 0 not chosen yet. And the way the view faced when last placed. */
  private out = 0;
  private facing = Number.NaN;
  private extra = 0;
  /** Whoever is on your tail, or was in the last `foeT` seconds. */
  private foe: Player | undefined;
  private foeT = 0;
  private heli = false;
  private wide = false;
  private wait = 0;
  private turn = 0;
  private lastH = Number.NaN;

  reset(): void {
    this.k = this.loop = this.yaw = this.roll = this.punch = this.foeT = this.lift = this.crowd = this.on = this.closing = this.high = this.extra = this.wait = this.turn = 0;
    this.foe = this.prey = undefined;
    this.soar = this.open = 0;
    this.lastH = Number.NaN;
    this.settle();
  }

  /** Back to the usual view, not yet turned to anyone. */
  private settle(): void {
    this.near = this.slid = this.under = this.aim = this.long = this.out = 0;
    this.tail = DOGCAM.wait;
    this.rise = DOGCAM.waitUp - DOGCAM.over;
    this.facing = Number.NaN;
  }

  /** One drawn frame, with your heading as it's drawn. The buttons are on the right, or on the left for `leftHanded` play. */
  update(dt: number, m: Match, me: Player, heading: number, leftHanded = false): void {
    const up = flies(me.def) && me.out <= 0 && !me.onSurface;
    const bearing = (o: Player): number => wrap(Math.atan2(o.x - me.x, o.z - me.z) - heading);
    let rival = up ? quarry(m, me) : undefined;
    const chaser = up ? onTail(m, me) : undefined;
    const ease = (rate: number): number => Math.min(1, dt * rate);
    this.heli = isHeli(me.def);
    this.wide = !!me.def.highFlyer;
    this.foeT = chaser ? 3 : this.foeT - dt;
    this.foe = chaser ?? (this.foeT > 0 && this.foe && this.foe.out <= 0 && !cloaked(this.foe) ? this.foe : undefined);
    // Shaken off, they fly on past you: it turns to them like any rival you're after, as you could well be now.
    if (up && !rival && !chaser && this.foe && Math.abs(bearing(this.foe)) < DOGCAM.beside) rival = this.foe;
    const soar = rival && rival === this.prey && dt > 0 ? clamp((rival.y - this.preyY) / dt, 0, 14) : 0;
    this.soar += (soar - this.soar) * ease(14);
    this.prey = rival;
    this.preyY = rival?.y ?? 0;
    this.wait = up && (rival || chaser || m.missileLock) ? DOGCAM.hold : Math.max(0, this.wait - dt);
    const inn = this.wait > 0 && up;

    let yaw = 0;
    let lift = 0;
    let crowd = 0;
    let after = false;
    let on = 0;
    let closing = 0;
    let high = 0;
    if (rival) {
      const d = Math.hypot(rival.x - me.x, rival.z - me.z);
      const off = bearing(rival);
      after = Math.abs(off) < DOGCAM.beside || !chaser;
      // Eyes on them while they're ahead or to the side; once they're round behind you it looks where you're going.
      const see = (1 - smooth(1.7, 2.5, Math.abs(off))) * smooth(1.5, 6, d);
      yaw = clamp(off * DOGCAM.swing, -DOGCAM.swingMax, DOGCAM.swingMax) * see;
      lift = clamp(rival.y - me.y, -6, 6) * see;
      crowd = 1 - smooth(3, 9, d);
      if (after && !this.heli && !this.wide) {
        const away = wrap(Math.atan2(rival.x - me.x, rival.z - me.z) - rival.heading);
        on = (1 - smooth(0.55, 1.05, Math.abs(off))) * (1 - smooth(1, 1.7, Math.abs(away))) * (1 - smooth(22, 30, d));
        closing = 1 - smooth(DOGCAM.chaseNear, DOGCAM.chaseFar, d);
        high = smooth(DOGCAM.highFrom, DOGCAM.highTo, Math.atan2(rival.y - me.y, d + DOGCAM.chaseBack));
      }
    }
    // One view or the other; with neither (you've just shaken them off, say) it stays as it is.
    if (after || chaser || m.missileLock) this.hunt += ((after ? 1 : 0) - this.hunt) * (this.near < 0.05 ? 1 : ease(3));
    if (chaser) {
      const d = Math.hypot(chaser.x - me.x, chaser.z - me.z);
      const seen = d < DOGCAM.tailMax + (this.long > 0.5 ? DOGCAM.keep : 0);
      const above = clamp(chaser.y - me.y, DOGCAM.sink, 5);
      const rise = seen
        ? above * (above > 0 ? DOGCAM.climb : 1) - Math.max(0, d - 8) * DOGCAM.overFar
        : Math.max(0, DOGCAM.waitUp + clamp(above, 0, DOGCAM.waitHigh) * DOGCAM.waitRise - DOGCAM.over - this.extra);
      this.rise += (rise - this.rise) * ease(4);
      this.under += ((seen ? smooth(DOGCAM.deepFrom, DOGCAM.deepTo, me.y - chaser.y) : 0) - this.under) * ease(4);
      const to = seen ? this.round(me, chaser, Number.isNaN(this.facing) ? heading : this.facing, leftHanded) : { tail: DOGCAM.wait, side: 0, aim: 0 };
      this.tail += (to.tail - this.tail) * ease(3);
      this.slid += (to.side - this.slid) * ease(4);
      this.aim += (to.aim - this.aim) * ease(4);
      this.long += ((seen ? 1 : 0) - this.long) * ease(3);
    } else this.aim += ((-this.slid * DOGCAM.ahead) / this.tail - this.aim) * ease(4);
    this.extra += (Math.max(0, DOGCAM.low - me.alt) * DOGCAM.lowUp - this.extra) * ease(3);

    this.near += ((inn ? 1 : 0) - this.near) * ease(inn ? DOGCAM.inRate : DOGCAM.outRate);
    // All the way out, it's ready to start the next one afresh.
    if (!inn && this.near < 0.002) this.settle();
    const over = me.loopT > 0 ? Math.min(1, 1.6 * Math.sin(Math.PI * (1 - me.loopT / tune.loopTime))) : 0;
    this.loop += (over - this.loop) * ease(9);
    this.k = this.near * (1 - mix(DOGCAM.loopHunted, DOGCAM.loop, this.hunt) * this.loop);

    // How fast you're turning, off the heading as drawn.
    const spun = Number.isNaN(this.lastH) || dt <= 0 ? 0 : wrap(heading - this.lastH) / dt;
    this.lastH = heading;
    this.turn += (clamp(spun, -6, 6) - this.turn) * ease(7);
    this.yaw += (yaw - this.yaw) * ease(5);
    this.lift += (lift - this.lift) * ease(5);
    this.crowd += (Math.max(crowd * (1 - on), high * DOGCAM.highBack) - this.crowd) * ease(high > 0.1 ? 10 : 3);
    this.on += (on - this.on) * ease(on > this.on ? 2.5 : 4);
    this.closing += (closing - this.closing) * ease(4);
    this.high += (high - this.high) * ease(high > this.high ? 14 : 3);
    let tip = clamp(this.turn * (this.heli ? DOGCAM.tipHeli : DOGCAM.tip), -DOGCAM.tipMax, DOGCAM.tipMax);
    const rolling = up && me.rollT > 0;
    const u = rolling ? 1 - me.rollT / tune.rollTime : 1;
    if (rolling) tip -= me.rollDir * DOGCAM.rollTip * (1 - smooth(DOGCAM.rollLevel, 1, u));
    const tight = u < DOGCAM.rollStay;
    this.punch += ((tight ? 1 : 0) - this.punch) * ease(tight ? DOGCAM.rollIn : DOGCAM.rollOut);
    this.roll += ((up ? tip : 0) - this.roll) * ease(rolling ? 16 : 9);
  }

  /**
   * Hunted by `foe`, with the view facing `yaw`: how far behind you to fly, how far out to the side, and how far to the
   * side to look (both above 0 to your left), to show the two of you apart.
   */
  private round(me: Player, foe: Player, yaw: number, leftHanded: boolean): { tail: number; side: number; aim: number } {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const across = (foe.x - me.x) * fz - (foe.z - me.z) * fx;
    const d = Math.max(3, (me.x - foe.x) * fx + (me.z - foe.z) * fz);
    this.out ||= leftHanded ? 1 : -1;
    if (across * this.out > DOGCAM.cross) this.out = -this.out;
    const mine = this.wide ? DOGCAM.halfWide : DOGCAM.half;
    const theirs = foe.def.highFlyer ? DOGCAM.halfWide : DOGCAM.half;
    // The gap between you, as it's drawn, grows with how far out the view is and with how far over the other way they are.
    const reach = DOGCAM.shoulder;
    const need = (DOGCAM.apart * (theirs * (reach + d) + mine * reach) + across * this.out * (reach + d)) / d;
    const side = this.out * clamp(need, DOGCAM.side, DOGCAM.sideMax);
    // Round them, not away from them: they stay as big.
    const over = across - side;
    const near = Math.max(DOGCAM.behind, Math.sqrt(Math.max(0, reach ** 2 - over ** 2)));
    const you = -side / (near + d);
    // In a barrel roll it's you it looks at.
    const off = me.rollT > 0 ? 0 : clamp((over / near - you) * DOGCAM.between, -DOGCAM.offYou, DOGCAM.offYou);
    return { tail: near + d, side, aim: side + (you + off) * (near + d + DOGCAM.ahead) };
  }

  /** Works out `eye` and `at` for you at x, y, z with the view facing `yaw`, `zoom` times as far out as usual. */
  place(x: number, y: number, z: number, yaw: number, zoom: number): void {
    this.facing = yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const h = this.hunt;
    const p = this.punch;
    const tight = mix(DOGCAM.back, DOGCAM.chaseBack, this.on * mix(DOGCAM.chaseLevel, 1, this.tucked)) + DOGCAM.crowd * this.crowd + (this.wide ? DOGCAM.wideBack * this.beneath : 0);
    const back = (mix(mix(this.tail + DOGCAM.deepBack * this.under, tight, h), DOGCAM.rollBack, p) + (this.heli ? DOGCAM.heliBack : 0)) * zoom;
    const up = (mix(mix(mix(DOGCAM.over + this.rise, DOGCAM.deepUp, this.under), mix(DOGCAM.up, DOGCAM.chaseUp, this.on * this.tucked) + this.climb, h), DOGCAM.rollUp, p) + this.extra * (1 - p) + (this.heli ? DOGCAM.heliUp : 0)) * zoom;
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
    const aim = this.aim * (1 - h) * (1 - p) * zoom;
    this.at.x = x + fx * ahead + fz * aim;
    // Hunted low over the trees it's higher up, and one below you is lower down: it looks down more, to keep them in the picture.
    const past = mix(DOGCAM.look, DOGCAM.lookBack - this.extra + Math.min(0, this.rise), this.long);
    const look = mix(past, DOGCAM.look + this.lift * (this.lift < 0 ? DOGCAM.underLook : 0.45), h);
    this.at.y = y + mix(look, DOGCAM.rollLook, p);
    this.at.z = z + fz * ahead - fx * aim;
    // With one well below you, it looks down between you.
    if (this.under > 0 && this.foe) {
      const down = (ox: number, oy: number, oz: number): number => Math.atan2(this.eye.y - oy - 0.9, Math.hypot(ox - this.eye.x, oz - this.eye.z));
      const mid = mix(down(x, y, z), down(this.foe.x, this.foe.y, this.foe.z), DOGCAM.deepAim);
      const to = this.eye.y - Math.tan(Math.min(mid, 1.2)) * Math.hypot(this.at.x - this.eye.x, this.at.z - this.eye.z);
      this.at.y = mix(this.at.y, to, this.under * (1 - h) * (1 - p));
    }
    // Hunting, whoever you're after stays below the words along the top, and its lens opens up for that if it has to...
    const over = this.eye.y - y - 0.9;
    const off = Math.hypot(this.eye.x - x, this.eye.z - z);
    const you = -Math.atan2(over, off);
    const reach = (this.wide ? DOGCAM.reachWide : DOGCAM.reachDown) / Math.hypot(off, over);
    const flat = Math.hypot(this.at.x - this.eye.x, this.at.z - this.eye.z);
    const all = Math.atan(DOGCAM.sees);
    this.open = 0;
    if (this.prey && this.brim > 0) {
      const dx = this.prey.x - this.eye.x;
      const dy = this.prey.y + this.soar * DOGCAM.trail + 0.9 - this.eye.y;
      const dz = this.prey.z - this.eye.z;
      const out = Math.hypot(dx, dz);
      const them = Math.atan2(dy, out);
      const wings = wingspan(this.prey) / Math.max(1, Math.hypot(out, dy));
      const clear = 1 - this.brim - DOGCAM.spare;
      // (Only while they're ahead of it: round to the side they're off the picture.)
      const ahead = 1 - smooth(0.7, 1.1, Math.abs(wrap(Math.atan2(dx, dz) - yaw)));
      this.open = clamp((them + wings - you + reach) / (2 * clear * all), 0, 1) * ahead;
      const least = this.eye.y + Math.tan(them - Math.atan(Math.tan(all * this.lens) * (2 * clear - 1) - wings)) * flat;
      this.at.y += Math.max(0, least - this.at.y) * ahead * h * (1 - p);
    }
    // ...and you stay whole at the bottom, whoever is up there.
    const most = this.eye.y + Math.tan(you + Math.atan(Math.tan(all * this.lens) - reach)) * flat;
    this.at.y += Math.min(0, most - this.at.y) * h * (1 - p);
  }
}
