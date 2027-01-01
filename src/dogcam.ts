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
 * In both it leans into your turns, and your plane goes over with it. The picture slides over so you're both in the clear
 * part of it, below the words and off the thumb buttons. A rival coming at you starts small and ends big. A barrel roll
 * punches it in close behind you and throws the horizon hard over with you, then draws back out to show you who flew
 * wide. Your steering in the air doesn't go by the camera (see flyStick), so it's exactly as it was. With Reduce motion
 * it isn't used: the view stays where it always is. Kept free of three.js, so the tests can drive it.
 */
import { flies, isHeli } from "./animals";
import type { ThumbSpot } from "./clearview";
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
  /**
   * A rival coming at you starts small and ends big: as they come in from `passFar` to `passNear` (m) its lens gets longer, by up
   * to this much, as far as it can with you both whole. It opens up again once they've gone by, or this far under you (m).
   */
  passFar: 15,
  passNear: 4.5,
  passZoom: 0.3,
  passUnder: 1.5,
  /**
   * An attack run: a rival comes at you from ahead or the side, nose on you and closing this fast (m/s), from this far off (m).
   * The view comes in for it whether or not you're firing at them, quickly (`raidIn`), as it's over in a second. It's with them
   * till they've been gone by this long, or while they're this near (s, m), and stays in this long for the next one (s).
   */
  raidFrom: 32,
  raidClosing: 7,
  raidNose: 0.8,
  /** And they're really on their way to you: they'd go by within this far if they flew straight on (m, or that share of how far off they are). */
  raidMiss: 6.5,
  raidWide: 0.4,
  raidStay: 0.5,
  raidNear: 10,
  raidIn: 9,
  raidHold: 2.6,
  /**
   * It flies this far behind you, and as they come in from `duckFrom` to `duckTo` it ducks down to this far over you, under the
   * line they're on by `duckUnder` at least, and `duckMost` if it can, so they come over the top against the sky (m).
   */
  raidBack: 6.2,
  raidUp: 3.4,
  duckFrom: 20,
  duckTo: 9,
  duckUp: 1.3,
  duckUnder: 1,
  duckMost: 1.8,
  /**
   * It slides over toward where they'll go by, up to half the way there and this far (m), but never nearer to the line
   * they're on than `raidBy`, moving out of it by up to `raidOut`. So they tear past the lens big, and never through it.
   */
  raidBy: 3.4,
  raidSide: 4,
  raidOut: 3,
  /**
   * From this near (m) it stops turning with them and holds the way it's looking, for this long at most (s), so they tear past
   * it. Turning with them, you'd always be between it and them.
   */
  heldFrom: 13,
  heldMost: 1,
  /**
   * And its lens closes in on the pair of you by up to this much, as far as it can with you both whole: from `loomFrom` off, all
   * the way by `loomTo` (m), which is where they open fire. So they start as a speck and loom up over you.
   */
  raidZoom: 0.44,
  loomFrom: 27,
  loomTo: 11,
  /** How far off the usual view is from a burst next to you (m), and how much it takes in (degrees): see fitBurst. */
  burstFar: 12,
  burstFov: 62,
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
  /** One dropping past you would be gone behind you before it had looked down after them, so it's this far ahead of them (s). */
  drop: 0.2,
  /** One so high over you that you don't both fit, its lens wide open and all: it stands back, by up to this share of how far off it is. */
  standBack: 0.35,
  /** Beside those words it's clear right up to the picture's edge: all of it from this far past the end of them (halves of its height). */
  besideWords: 0.3,
  /** Hunted: how far from the one on your tail it flies, never less than `behind` back from them, and how far over you (m). */
  shoulder: 6.6,
  behind: 5,
  over: 3.4,
  /**
   * They sit straight behind you, so from straight behind them you'd be one shape. It comes round them to the side they
   * aren't on (the buttons' side, if they're dead behind), just far enough to show a gap between you, `apart` times your
   * outlines (theirs as wide as `wings` of how far their wings reach), and no further, or you'd be at the two ends of the
   * picture. So with them well over to one side it's behind them. That's up to `sideMax` out either way (m). They have to
   * drift `cross` over to its side before it changes sides.
   */
  sideMax: 4.6,
  apart: 1.2,
  wings: 0.6,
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
  /**
   * It leans into your turns as your plane does: by this much for each rad/s, up to this far (rad); a helicopter's a good deal
   * less. Leaning lifts whoever is on the inside of the turn. Once that would have one of you out of the clear part of the
   * picture (see `fit`) it's held back, and from this much over (halves of its height) it goes only as far as you both fit.
   * But never to less than this, or it would lie flat just as you turn hard to get at them, or away.
   */
  tip: 0.2,
  tipMax: 0.48,
  tipHeli: 0.035,
  tipOver: 0.15,
  tipLeast: 0.2,
  /**
   * Your own plane is drawn over by that lean too, or it would look level just as everything else tips. So on the picture it's as
   * far over as it is in the air, up to this far (rad): any further and a wide one would be edge-on.
   */
  bankMost: 0.72,
  /**
   * The picture slides up and down to keep you both in that part of it. Hunted, that's with this much of your wings below the
   * words, as long as the middle of whoever is lower stays this near its own middle (halves of its height).
   */
  tips: 0.8,
  keepIn: 0.8,
  /**
   * And it slides over, by up to this much, to keep you both off the thumb buttons with this much between (halves of its height).
   * That never takes the other flyer further than this toward its other side, where your steering thumb is (1 is its edge).
   */
  slide: 0.75,
  slideGap: 0.03,
  slideTo: 0.62,
  /** As they go out at the side of it, from this far over to this (1 is its edge), they count for less and less. */
  sideFrom: 0.8,
  sideTo: 1.1,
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
 * The rival flyer making an attack run at `me` (see raidFrom), if there is one. It goes by where they are, which way they point
 * and how fast they're going, as that's all another phone knows of them online.
 */
export function raider(m: Match, me: Player): Player | undefined {
  let best: Player | undefined;
  let bestD: number = DOGCAM.raidFrom;
  for (const o of m.players) {
    if (o.team === me.team || o.out > 0 || o.stun > 0 || !flies(o.def) || cloaked(o)) continue;
    const dx = me.x - o.x;
    const dz = me.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= bestD || d < 0.5) continue;
    const nose = (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d;
    const mine = (dx * Math.sin(me.heading) + dz * Math.cos(me.heading)) / d;
    // (One behind you that you're flying away from is on your tail, which has a view of its own.)
    if (nose < DOGCAM.raidNose || mine > 0.3 || o.speed * nose - me.speed * mine < DOGCAM.raidClosing) continue;
    best = o;
    bestD = d;
  }
  return best;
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

/** How far it is from flyer `o`'s middle to the edge of its outline (m). */
const halfOf = (o: Player): number => (o.def.highFlyer ? DOGCAM.halfWide : DOGCAM.half);

/** The room flyer `o` takes up in the picture, wings and all: its middle stands at `x`, `y`, and a meter is `m` long there. */
export function flyerBox(o: Player, x: number, y: number, m: number): Rect {
  const r = wingspan(o) * m;
  return { x: x - r, y: y - r, w: 2 * r, h: r + DOGCAM.half * m };
}

/**
 * How big to draw a burst or a missile `far` meters from the lens of a dogfight, as a share of its usual self, with the view `fov` degrees high:
 * no bigger in the picture than it was from `DOGCAM.burstFar` off on the usual lens, or it would hide you both.
 */
export const fitBurst = (far: number, fov: number): number => clamp((far * fov) / (DOGCAM.burstFar * DOGCAM.burstFov), 0.25, 1);

export class DogCam {
  /** How far in it is, 0 (the view as ever) to 1. */
  k = 0;
  /** How far the view is swung round from your heading (rad), and how far the horizon is tipped. */
  yaw = 0;
  roll = 0;
  /** How far it has punched in for a barrel roll, 0 to 1. */
  punch = 0;
  /** The shape of the picture: how many times as wide as it is high. And the thumb buttons that stand over it (see thumbsOf in clearview.ts). */
  shape = 2;
  thumbs: readonly ThumbSpot[] = [];
  /** How tight behind you it is: 1 hunting, 0 when it's anywhere further out. */
  get tight(): number {
    return this.k * this.hunt;
  }
  /** How much of a chase it is: 1 right on a rival's tail with the view all the way in. */
  get chase(): number {
    return this.tight * this.on;
  }
  /** How much of an attack run on you it is, 0 to 1: the view has to be quick to be there in time. */
  get braced(): number {
    return this.raid * this.hunt * (1 - this.punch);
  }
  /** Whoever is making one, if anyone is. */
  get raider(): Player | undefined {
    return this.raids;
  }
  /** How near a rival coming at you has got: 1 as they go by, with the view all the way in. */
  get rush(): number {
    return this.tight * this.pass;
  }
  /** How far down the picture there may be words, as a share of its height, and how far out from its middle, in halves of it (see brimOf and brimWide in clearview.ts). */
  brim = 0;
  brimWide = Infinity;
  /** How much of the usual width of view it takes in, 1 or a little less. In a roll or loop it's all of it, to see them go by. */
  get lens(): number {
    const hunted = DOGCAM.zoom * this.long * (1 - this.under) * (1 - this.hunt);
    const chasing = this.on * mix(DOGCAM.zoomFar, DOGCAM.zoomNear, this.closing) * mix(DOGCAM.zoomLevel, 1, this.tucked) * (1 - this.high) * this.hunt;
    const passing = Math.max(DOGCAM.passZoom * this.pass, DOGCAM.raidZoom * this.loom) * this.hunt;
    return Math.max(1 - (hunted + chasing + passing) * this.k * (1 - this.punch) * (1 - this.loop), this.open);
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
  /** How far over you they were a frame ago (m), and how fast they're dropping past you (m/s, below 0). */
  private preyOver = 0;
  private fall = 0;
  /** How far it should stand back to have you both in the picture, as a share of how far off it is, and what that has eased to. */
  private stand = 0;
  private stood = 0;
  /** How near they've got, coming at you, 0 to 1 (see passFar). */
  private pass = 0;
  /** Whoever is making an attack run at you, for `raidT` more seconds, and how far the view has gone over to that, 0 to 1. */
  private raids: Player | undefined;
  private raidT = 0;
  private raid = 0;
  /** Whoever it's watching for one, where they are from you and which way they're going past you (m, m/s), and how far over and up it should slide for that, and has. */
  private mark: Player | undefined;
  private from = { x: 0, y: 0, z: 0 };
  private past = { x: 0, y: 0, z: 0 };
  private over = { side: 0, up: 0 };
  private overNow = { side: 0, up: 0 };
  /** Which side of it they're going by, 1 to your left. 0 with nobody coming. */
  private way = 0;
  /** Which way it's holding its look as they go by (not a number when it isn't), for how much longer, and how free it is to turn again. */
  private held = Number.NaN;
  private heldT = 0;
  private free = 1;
  /** How far it has ducked for them, and how far its lens has closed in on them, 0 to 1. */
  private duck = 0;
  private loom = 0;
  /** The furthest it should lean to your left and to your right (rad), and what that has eased to. */
  private leanLeft: number = DOGCAM.tipMax;
  private leanRight: number = DOGCAM.tipMax;
  private tipLeft: number = DOGCAM.tipMax;
  private tipRight: number = DOGCAM.tipMax;
  /** Which side the thumb buttons are on: 1 your right, -1 your left. */
  private hand = 1;
  /** How far the picture should be slid over, away from the buttons, and up (halves of its height), and what those have eased to. */
  private aside = 0;
  private raise = 0;
  private asideNow = 0;
  private raiseNow = 0;
  /** 0 in a barrel roll, when it's you it looks at, and otherwise 1. */
  private still = 1;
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
  /** How far your wings reach, and your outline (m). */
  private span: number = DOGCAM.rotor;
  private half: number = DOGCAM.half;
  private wait = 0;
  private turn = 0;
  private lastH = Number.NaN;
  /** How far it leans into your turn, without what a barrel roll throws in (rad). */
  private into = 0;
  /** How far over your plane looks on the picture, to either side (rad), and what that has eased to. */
  private tilted = 0;
  private banked = 0;

  reset(): void {
    this.k = this.loop = this.yaw = this.roll = this.punch = this.foeT = this.lift = this.crowd = this.on = this.closing = this.high = this.pass = this.raid = this.raidT = this.extra = this.wait = this.turn = 0;
    this.foe = this.prey = this.raids = this.mark = undefined;
    this.overNow.side = this.overNow.up = this.duck = this.loom = this.heldT = 0;
    this.held = Number.NaN;
    this.free = 1;
    this.soar = this.open = this.fall = this.into = this.tilted = this.banked = 0;
    this.lastH = Number.NaN;
    this.settle();
  }

  /**
   * How far over to draw your own plane (rad, as a model turns: below 0 to its left) when it's `own` over by itself, with
   * `shown` of the view's lean in the picture (see bankMost). In a `stunt` it spins as it likes.
   */
  bank(own: number, stunt: boolean, shown = 1): number {
    const lean = this.into * this.k * shown;
    const most = Math.max(DOGCAM.bankMost, Math.min(Math.abs(own), Math.abs(own + lean)));
    const looks = clamp(own, -most, most);
    this.tilted = stunt ? 0 : Math.abs(looks);
    return looks - lean;
  }

  /** How far your plane reaches below its middle on the picture (m): its outline, `least`, or a wing with it banked right over. */
  private foot(least: number): number {
    return Math.max(least, Math.sin(this.banked) * this.span);
  }

  /** Back to the usual view, not yet turned to anyone. */
  private settle(): void {
    this.near = this.slid = this.under = this.aim = this.long = this.out = this.aside = this.asideNow = this.raise = this.raiseNow = this.stand = this.stood = 0;
    this.leanLeft = this.leanRight = this.tipLeft = this.tipRight = DOGCAM.tipMax;
    this.still = 1;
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
    this.span = wingspan(me);
    this.half = halfOf(me);
    this.hand = leftHanded ? -1 : 1;
    this.foeT = chaser ? 3 : this.foeT - dt;
    this.foe = chaser ?? (this.foeT > 0 && this.foe && this.foe.out <= 0 && !cloaked(this.foe) ? this.foe : undefined);
    // Shaken off, they fly on past you: it turns to them like any rival you're after, as you could well be now.
    if (up && !rival && !chaser && this.foe && Math.abs(bearing(this.foe)) < DOGCAM.beside) rival = this.foe;
    // One diving on you is the one to watch, whether or not you're firing at them, till they've gone by.
    const mark = up && !chaser ? (raider(m, me) ?? this.raids) : undefined;
    const coming = !!mark && this.track(dt, mark, me);
    const near = (o: Player): boolean => Math.hypot(o.x - me.x, o.y - me.y, o.z - me.z) < DOGCAM.raidNear && Math.abs(bearing(o)) < DOGCAM.beside;
    const still = coming || (!!this.raids && (!Number.isNaN(this.held) || (this.raidT > 0 && near(this.raids))));
    this.raidT = still ? DOGCAM.raidStay : this.raidT - dt;
    this.raids = mark && this.raidT > 0 && mark.out <= 0 && !cloaked(mark) ? mark : undefined;
    rival ??= this.raids;
    const raid = rival && rival === this.raids ? 1 : 0;
    this.raid += (raid - this.raid) * ease(raid ? 5 : 2.5);
    this.hold(dt, raid > 0 && up && !chaser);
    this.overNow.side += (this.over.side * raid - this.overNow.side) * ease(8);
    this.overNow.up += (this.over.up * raid - this.overNow.up) * ease(8);
    const soar = rival && rival === this.prey && dt > 0 ? clamp((rival.y - this.preyY) / dt, 0, 14) : 0;
    this.soar += (soar - this.soar) * ease(14);
    const over = rival ? rival.y - me.y : 0;
    const fall = rival && rival === this.prey && dt > 0 ? clamp((over - this.preyOver) / dt, -14, 0) : 0;
    this.fall += (fall - this.fall) * ease(14);
    this.prey = rival;
    this.preyY = rival?.y ?? 0;
    this.preyOver = over;
    this.wait = up && (rival || chaser || m.missileLock) ? Math.max(this.raids ? DOGCAM.raidHold : DOGCAM.hold, this.wait - dt) : Math.max(0, this.wait - dt);
    const inn = this.wait > 0 && up;

    let yaw = 0;
    let lift = 0;
    let crowd = 0;
    let after = false;
    let on = 0;
    let closing = 0;
    let high = 0;
    let pass = 0;
    let loom = 0;
    if (rival) {
      const d = Math.hypot(rival.x - me.x, rival.z - me.z);
      const off = bearing(rival);
      after = Math.abs(off) < DOGCAM.beside || !chaser;
      // Eyes on them while they're ahead or to the side; once they're round behind you it looks where you're going.
      const see = (1 - smooth(1.7, 2.5, Math.abs(off))) * smooth(1.5, mix(6, 3, raid), d);
      yaw = clamp(off * DOGCAM.swing, -DOGCAM.swingMax, DOGCAM.swingMax) * see;
      // (One diving on you isn't dropping away under you: they're coming over the top.)
      lift = clamp(over + this.fall * DOGCAM.drop * (1 - this.raid), -6, 6) * see;
      crowd = 1 - smooth(3, 9, d);
      if (after && !this.heli && !this.wide) {
        const away = wrap(Math.atan2(rival.x - me.x, rival.z - me.z) - rival.heading);
        on = (1 - smooth(0.55, 1.05, Math.abs(off))) * (1 - smooth(1, 1.7, Math.abs(away))) * (1 - smooth(22, 30, d));
        closing = 1 - smooth(DOGCAM.chaseNear, DOGCAM.chaseFar, d);
        high = smooth(DOGCAM.highFrom, DOGCAM.highTo, Math.atan2(rival.y - me.y, d + DOGCAM.chaseBack));
      }
      if (after) {
        const near = 1 - smooth(DOGCAM.passNear, DOGCAM.passFar, Math.hypot(d, rival.y - me.y));
        const facing = Math.cos(wrap(Math.atan2(me.x - rival.x, me.z - rival.z) - rival.heading));
        pass = near * smooth(0, 0.6, facing) * smooth(-DOGCAM.passUnder, 0, rival.y - me.y) * (1 - smooth(1.7, 2.5, Math.abs(off)));
        // Diving on you it has to be there before they fire, and stays while they turn away to go by.
        loom = raid * (1 - smooth(DOGCAM.loomTo, DOGCAM.loomFrom, d)) * (Number.isNaN(this.held) ? 1 - smooth(1.6, 2.1, Math.abs(off)) : 1);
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
      this.slid += (to.side - this.slid) * ease(6);
      this.aim += (to.aim - this.aim) * ease(4);
      this.long += ((seen ? 1 : 0) - this.long) * ease(3);
    } else this.aim += ((-this.slid * DOGCAM.ahead) / this.tail - this.aim) * ease(4);
    this.extra += (Math.max(0, DOGCAM.low - me.alt) * DOGCAM.lowUp - this.extra) * ease(3);

    this.near += ((inn ? 1 : 0) - this.near) * ease(inn ? mix(DOGCAM.inRate, DOGCAM.raidIn, this.raid) : DOGCAM.outRate);
    // All the way out, it's ready to start the next one afresh.
    if (!inn && this.near < 0.002) this.settle();
    const loop = me.loopT > 0 ? Math.min(1, 1.6 * Math.sin(Math.PI * (1 - me.loopT / tune.loopTime))) : 0;
    this.loop += (loop - this.loop) * ease(9);
    this.k = this.near * (1 - mix(DOGCAM.loopHunted, DOGCAM.loop, this.hunt) * this.loop);

    // How fast you're turning, off the heading as drawn.
    const spun = Number.isNaN(this.lastH) || dt <= 0 ? 0 : wrap(heading - this.lastH) / dt;
    this.lastH = heading;
    this.turn += (clamp(spun, -6, 6) - this.turn) * ease(7);
    const holding = !Number.isNaN(this.held);
    this.free += ((holding ? 0 : 1) - this.free) * ease(holding ? 30 : 3);
    if (holding) this.yaw = clamp(wrap(this.yaw + wrap(this.held - this.facing) * ease(14)), -DOGCAM.swingMax, DOGCAM.swingMax);
    else this.yaw += wrap(yaw - this.yaw) * ease(5 * this.free);
    this.lift += (lift - this.lift) * ease(5);
    this.crowd += (Math.max(crowd * (1 - on), high * DOGCAM.highBack) - this.crowd) * ease(high > 0.1 ? 10 : 3);
    this.on += (on - this.on) * ease(on > this.on ? 2.5 : 4);
    this.closing += (closing - this.closing) * ease(4);
    this.high += (high - this.high) * ease(high > this.high ? 14 : 3);
    this.pass += (pass - this.pass) * ease(pass > this.pass ? 10 : 4);
    this.loom += (loom - this.loom) * ease(loom > this.loom ? 9 : 7);
    const close = rival ? 1 - smooth(DOGCAM.duckTo, DOGCAM.duckFrom, Math.hypot(this.from.x, this.from.y, this.from.z)) : 0;
    this.duck += (close * raid - this.duck) * ease(9);
    this.asideNow += (this.aside - this.asideNow) * ease(5);
    this.raiseNow += (this.raise - this.raiseNow) * ease(12);
    this.stood += (this.stand - this.stood) * ease(5);
    this.banked += (this.tilted - this.banked) * ease(8);
    this.tipLeft += (this.leanLeft - this.tipLeft) * ease(8);
    this.tipRight += (this.leanRight - this.tipRight) * ease(8);
    let tip = clamp(this.turn * (this.heli ? DOGCAM.tipHeli : DOGCAM.tip), -this.tipRight, this.tipLeft);
    const rolling = up && me.rollT > 0;
    this.into += ((up && !rolling ? tip : 0) - this.into) * ease(rolling ? 16 : 9);
    const u = rolling ? 1 - me.rollT / tune.rollTime : 1;
    if (rolling) tip -= me.rollDir * DOGCAM.rollTip * (1 - smooth(DOGCAM.rollLevel, 1, u));
    const tight = u < DOGCAM.rollStay;
    this.punch += ((tight ? 1 : 0) - this.punch) * ease(tight ? DOGCAM.rollIn : DOGCAM.rollOut);
    this.still += ((rolling ? 0 : 1) - this.still) * ease(rolling ? DOGCAM.rollIn : DOGCAM.rollOut);
    this.roll += ((up ? tip : 0) - this.roll) * ease(rolling ? 16 : 9);
  }

  /** Keeps up with where `o` is from you and which way they're going past you. Says whether that's an attack run: fast, and right by you. */
  private track(dt: number, o: Player, me: Player): boolean {
    const { from, past } = this;
    const fresh = o !== this.mark;
    this.mark = o;
    for (const k of ["x", "y", "z"] as const) {
      const now = o[k] - me[k];
      const v = fresh || dt <= 0 ? 0 : clamp((now - from[k]) / dt, -60, 60);
      past[k] += (v - past[k]) * (fresh ? 1 : Math.min(1, dt * 14));
      from[k] = now;
    }
    const d = Math.hypot(from.x, from.y, from.z) || 1;
    const along = this.closing3() * d;
    const speed = Math.hypot(past.x, past.y, past.z) || 1;
    const miss = Math.sqrt(Math.max(0, d * d - (along / speed) ** 2));
    return along / d > DOGCAM.raidClosing && miss < Math.max(DOGCAM.raidMiss, DOGCAM.raidWide * d);
  }

  /** How fast they're closing on you (m/s). */
  private closing3(): number {
    const { from, past } = this;
    return -(from.x * past.x + from.y * past.y + from.z * past.z) / (Math.hypot(from.x, from.y, from.z) || 1);
  }

  /** Whether it holds the way it's looking, for the rival making an attack run to go by (see heldFrom). */
  private hold(dt: number, raid: boolean): void {
    const { from } = this;
    const d = Math.hypot(from.x, from.y, from.z);
    if (Number.isNaN(this.held)) {
      const ahead = Math.cos(wrap(Math.atan2(from.x, from.z) - this.facing));
      if (raid && d < DOGCAM.heldFrom && this.closing3() > DOGCAM.raidClosing && ahead > 0.5) {
        this.held = this.facing;
        this.heldT = DOGCAM.heldMost;
      }
      return;
    }
    this.heldT -= dt;
    // Till they're behind it, or drawing off ahead of it again.
    const along = from.x * Math.sin(this.held) + from.z * Math.cos(this.held);
    if (!raid || this.heldT <= 0 || along < -DOGCAM.raidBack - 2 || (d > DOGCAM.heldFrom && along > 0)) this.held = Number.NaN;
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
    const theirs = Math.max(halfOf(foe), wingspan(foe) * DOGCAM.wings);
    // The gap between you, as it's drawn, grows with how far out the view is and with how far over the other way they are.
    const reach = DOGCAM.shoulder;
    const need = (DOGCAM.apart * (theirs * (reach + d) + this.half * reach) + across * this.out * (reach + d)) / d;
    const side = this.out * clamp(need, -DOGCAM.sideMax, DOGCAM.sideMax);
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
    const raid = this.raid * h * (1 - p);
    const far = mix(DOGCAM.back, DOGCAM.chaseBack, this.on * mix(DOGCAM.chaseLevel, 1, this.tucked)) + DOGCAM.crowd * this.crowd + (this.wide ? DOGCAM.wideBack * this.beneath : 0);
    const tight = mix(far, DOGCAM.raidBack + (this.wide ? DOGCAM.wideBack : 0), raid);
    const back = (mix(mix(this.tail + DOGCAM.deepBack * this.under, tight * (1 + this.stood), h), DOGCAM.rollBack, p) + (this.heli ? DOGCAM.heliBack : 0)) * zoom;
    const up = (mix(mix(mix(DOGCAM.over + this.rise, DOGCAM.deepUp, this.under), mix(DOGCAM.up, DOGCAM.chaseUp, this.on * this.tucked) + this.climb, h), DOGCAM.rollUp, p) + this.extra * (1 - p) + (this.heli ? DOGCAM.heliUp : 0)) * zoom;
    const side = this.slid * (1 - h) * (1 - p) * zoom;
    this.eye.x = x - fx * back + fz * side;
    // One over you comes over the top of a low view, against the sky.
    this.eye.y = y + mix(up, Math.min(up, mix(DOGCAM.raidUp, DOGCAM.duckUp, this.duck) * zoom), raid * smooth(-1.5, 0, this.from.y));
    this.eye.z = z - fz * back - fx * side;
    this.meet(x, y, z, raid);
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
    /** Which way someone is from the eye, up and round to your left (rad), and how big a meter looks there. */
    const sight = (ox: number, oy: number, oz: number) => {
      const out = Math.hypot(ox - this.eye.x, oz - this.eye.z);
      const rise = oy + 0.9 - this.eye.y;
      return { up: Math.atan2(rise, out), left: wrap(Math.atan2(ox - this.eye.x, oz - this.eye.z) - yaw), m: 1 / Math.max(1, Math.hypot(out, rise)) };
    };
    const you = sight(x, y, z);
    const reach = this.foot(this.wide ? DOGCAM.reachWide : DOGCAM.reachDown) * you.m;
    const flat = Math.hypot(this.at.x - this.eye.x, this.at.z - this.eye.z);
    const all = Math.atan(DOGCAM.sees);
    const clear = 1 - this.brim - DOGCAM.spare;
    const [cos, sin] = [Math.cos(this.lean), Math.sin(this.lean)];
    this.open = this.stand = 0;
    // Hunting, whoever you're after stays below the words along the top, and its lens opens up for that if it has to (and then it stands back)...
    if (this.prey) {
      const them = sight(this.prey.x, this.prey.y + this.soar * DOGCAM.trail, this.prey.z);
      const wings = wingspan(this.prey) * them.m;
      // (Only while they're ahead of it: round to the side they're off the picture.)
      const ahead = 1 - smooth(0.7, 1.1, Math.abs(them.left));
      // Leaning toward them lifts them further over you. One coming at you has to be whole at the side of it too.
      const tall = (them.up - you.up) * cos + them.left * sin + wings + reach;
      const wide = Math.atan(Math.tan(Math.min(1.4, Math.abs(them.left) + wings)) / this.shape) * smooth(0, 0.4, Math.max(this.pass, this.loom));
      const need = Math.max(tall / (2 * clear), wide) / all;
      this.open = clamp(need, 0, 1) * ahead * h;
      this.stand = clamp(need * (1 + this.stood) - 1, 0, DOGCAM.standBack) * ahead * h * (1 - p);
      const least = this.eye.y + Math.tan(them.up - Math.atan(Math.tan(all * this.lens) * (2 * clear - 1) - wings)) * flat;
      this.at.y += Math.max(0, least - this.at.y) * ahead * h * (1 - p);
    }
    // (Slid over for one diving on you, you're off to the side of it, and have to be whole there too.)
    const mine = Math.atan(Math.tan(Math.min(1.4, Math.abs(you.left) + 1.05 * this.half * you.m)) / this.shape) / all;
    if (raid > 0) this.open = Math.max(this.open, Math.min(1, mine) * raid);
    // ...and you stay whole at the bottom, whoever is up there.
    const most = this.eye.y + Math.tan(you.up + Math.atan(Math.tan(all * this.lens) - reach)) * flat;
    this.at.y += Math.min(0, most - this.at.y) * h * (1 - p);
    // Hunted, its lens opens up the same way for the pair of you.
    if (this.foe) {
      const them = sight(this.foe.x, this.foe.y, this.foe.z);
      const over = (them.up - you.up) * cos + wrap(them.left - you.left) * sin;
      const top = Math.max(DOGCAM.tips * this.span * you.m, over + DOGCAM.tips * wingspan(this.foe) * them.m);
      const foot = Math.max(this.half * you.m, halfOf(this.foe) * them.m - over);
      this.open = Math.max(this.open, clamp((top + foot) / (2 * clear * all), 0, 1) * this.long * (1 - h));
    }
    this.fit(x, y, z);
  }

  /**
   * For a rival's attack run: how far the eye should slide, to your left and up, for the line they're on to go by it over the
   * top or to one side, near but not through it. And slides it as far as that has eased to.
   */
  private meet(x: number, y: number, z: number, raid: number): void {
    this.over.side = this.over.up = 0;
    if (raid < 0.01) {
      this.way = 0;
      return;
    }
    const [lx, lz] = [Math.cos(this.facing), -Math.sin(this.facing)];
    const v = this.past;
    const speed = Math.hypot(v.x, v.y, v.z);
    const rel = { x: x + this.from.x - this.eye.x, y: y + this.from.y + 0.9 - this.eye.y, z: z + this.from.z - this.eye.z };
    // Where they'd be nearest to it, if they flew straight on. (Alongside you, going nowhere much, that's about where they are.)
    const t = clamp(-(rel.x * v.x + rel.y * v.y + rel.z * v.z) / Math.max(1, speed ** 2), 0, 1.5) * smooth(3, 9, speed);
    const side = (rel.x + v.x * t) * lx + (rel.z + v.z * t) * lz;
    const up = rel.y + v.y * t;
    // Under their line by a little, but not so far that they're gone over the top of the picture, then to the side of it.
    this.over.up = (up < DOGCAM.duckUnder ? Math.max(-1, up - DOGCAM.duckUnder) : clamp(up - DOGCAM.duckMost, 0, 1.5)) * this.duck;
    const clear = Math.sqrt(Math.max(0, DOGCAM.raidBy ** 2 - (up - this.over.up) ** 2));
    const to = Math.abs(side);
    // (Coming straight down the middle they'd be hidden behind you: it moves out from behind, and sticks to the side it took.)
    if (to > 1 || !this.way) this.way = Math.sign(side) || 1;
    // (Held upright the picture is narrower: so far over and you'd be off the other edge of it.)
    const room = Math.min(1, this.shape / 1.8);
    this.over.side = this.way * clamp(Math.min(to / 2, to - clear), -DOGCAM.raidOut * room, DOGCAM.raidSide * room);
    this.eye.x += lx * this.overNow.side * raid;
    this.eye.y += this.overNow.up * raid;
    this.eye.z += lz * this.overNow.side * raid;
  }

  /** How far over the picture leans as it's drawn (rad, above 0 to your left). */
  private get lean(): number {
    return this.roll * this.k;
  }

  /**
   * Slides the picture so the two of you are in the clear part of it as it leans: the upper one below the words, the lower one
   * over its bottom edge, and you both off the thumb buttons. Level, and with no button near you, it's left as it is. Also
   * works out how far it may lean from here.
   */
  private fit(x: number, y: number, z: number): void {
    const { eye, at } = this;
    const dx = at.x - eye.x;
    const dy = at.y - eye.y;
    const dz = at.z - eye.z;
    const flat = Math.hypot(dx, dz) || 1;
    const long = Math.hypot(flat, dy);
    const half = Math.tan(Math.atan(DOGCAM.sees) * this.lens);
    const [cos, sin] = [Math.cos(this.lean), Math.sin(this.lean)];
    /** Where someone is in the picture, right of its middle and up from it, level and as it leans (x, y), and how big a meter looks there, all in halves of its height. */
    const spot = (ox: number, oy: number, oz: number) => {
      const ex = ox - eye.x;
      const ey = oy + 0.9 - eye.y;
      const ez = oz - eye.z;
      const along = (ex * dx + ez * dz) / flat;
      const far = (along * flat + ey * dy) / long;
      const m = 1 / (Math.max(1, far) * half);
      const right = ((ez * dx - ex * dz) / flat) * m;
      const up = ((ey * flat - along * dy) / long) * m;
      return { far, right, up, m, x: right * cos + up * sin, y: up * cos - right * sin };
    };
    const you = spot(x, y, z);
    /** How far up it's clear for someone that far over who reaches `r`: as far as the words, or beside them to its edge. */
    const clearTo = (over: number, r: number): number => 1 - 2 * (DOGCAM.spare + this.brim * (1 - smooth(0, DOGCAM.besideWords, Math.abs(over) - r - this.brimWide)));
    const both = [{ x: you.x, y: you.y, r: this.half * you.m }];
    this.raise = 0;
    this.leanLeft = this.leanRight = DOGCAM.tipMax;
    for (const hunting of [true, false]) {
      const o = hunting ? this.prey : this.foe;
      const share = hunting ? this.hunt : (1 - this.hunt) * this.long;
      if (!o || share < 0.01) continue;
      const them = spot(o.x, o.y, o.z);
      const seen = (1 - smooth(DOGCAM.sideFrom, DOGCAM.sideTo, Math.abs(them.right) / this.shape)) * smooth(1, 3, them.far);
      if (seen <= 0) continue;
      const above = them.up > you.up;
      const [upper, lower] = above ? [them, you] : [you, them];
      const tips = hunting ? 1 : DOGCAM.tips;
      const reach = (above ? wingspan(o) : this.span) * tips * upper.m;
      const foot = (above ? this.foot(this.half) : halfOf(o)) * lower.m;
      // Up till the lower one is whole, or as they'd be with it level. Down till the words are clear of you both. (Hunting, it's
      // seen to already that they are with it level. Hunted, whoever is behind you is so much nearer that it goes by both of you.)
      const low = Math.min(foot - 1, lower.up) - lower.y;
      const top = clearTo(upper.x, reach);
      const high = hunting ? Math.max(top - reach, upper.up) - upper.y : clearTo(0, 0) - Math.max(you.y + this.span * tips * you.m, them.y + wingspan(o) * tips * them.m);
      // Without the room for both, the words come first, but hunting not before the whole of you, and hunted not before most of them.
      const least = hunting ? low : Math.min(-DOGCAM.keepIn, lower.up) - lower.y;
      this.raise += Math.max(least, Math.min(high, Math.max(0, low))) * share * seen * this.still;
      if (share < 0.5) continue;
      both.push({ x: them.x, y: them.y, r: halfOf(o) * them.m });
      // Leaning toward the side the upper one is on lifts it further over the other, the most with it right above.
      const room = Math.max(top + 1 - reach - foot, upper.up - lower.up);
      const left = lower.right - upper.right;
      const apart = Math.hypot(left, upper.up - lower.up);
      if (apart > room) {
        const most = Math.abs(Math.atan2(left, upper.up - lower.up)) - Math.acos(room / apart);
        const held = mix(DOGCAM.tipMax, clamp(most, DOGCAM.tipLeast, DOGCAM.tipMax), smooth(0, DOGCAM.tipOver, apart - room) * seen);
        if (left > 0) this.leanLeft = held;
        else this.leanRight = held;
      }
    }
    const up = this.raiseNow;
    // Off the buttons, as far as the other one stays in the picture on its other side.
    let push = 0;
    for (const q of both)
      for (const b of this.thumbs) {
        const reach = b.r + q.r + DOGCAM.slideGap;
        const over = Math.abs(q.y + up - b.y);
        if (over < reach) push = Math.max(push, (q.x - b.x) * this.hand + Math.sqrt(reach ** 2 - over ** 2));
      }
    const spare = Math.min(...both.map((q) => q.x * this.hand)) + DOGCAM.slideTo * this.shape;
    this.aside = Math.min(push, DOGCAM.slide, Math.max(0, spare)) * this.still;
    // Moving the picture one way is turning the view the other.
    const over = this.asideNow * this.hand;
    const right = (over * cos + up * sin) * half * long;
    const rise = (over * sin - up * cos) * half * long;
    at.x += (-right * dz) / flat - (rise * dx * dy) / (flat * long);
    at.y += (rise * flat) / long;
    at.z += (right * dx) / flat - (rise * dz * dy) / (flat * long);
  }
}
