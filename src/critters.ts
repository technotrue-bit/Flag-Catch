/**
 * The animals: round, soft toy figures with big friendly eyes, each riding
 * its own little vehicle (or flying). Parts are smooth balls, capsules,
 * cones and rounded boxes on the shared toon ramp, outlined with a thin ink
 * shell, and baked down to a few meshes per animal so 128 of them stay cheap.
 *
 * The rig gives the animator something to move: the body leans and bounces,
 * the head looks about, wings and flippers flap, wheels spin and the frog, a
 * robot, walks, swings its sword and folds itself up into a hopping frog.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { type Rib, bladeGeo, clawGeo, flankGeo, huggerGeo, shellGeo } from "./bikeshape";
import { WING_BONES, type Ring, type WingEnd, barGeo, hullGeo, panelGeo, skinGeo } from "./bomber";
import { GATLING, LASER_EYE, TALON, beakGeo, featherGeo, wingGeo } from "./stealthshape";
import { EYE_SHAPE, type Face, FACE_PARS_FRAGMENT, FACE_PARS_VERTEX, FACE_VERTEX, faced } from "./face";
import { RAMP } from "./models";
import { fenderShapes } from "./fendershape";
import { type Place, type Spot, bent, cord, curve, edge, outline, pad, seam, span } from "./skinshape";
import { Mesher, type Rung, caliperGeo, turn, wheelShapes } from "./wheelshape";
import { LAMP, PAINT, RIDE_GLOW, RIDE_LIGHTS, RUBBER, STEEL, type Slice, band, deckAt, flank, hull, loft, sliceAt } from "./ride";
import { PILE_CELLS, pileTexture } from "./pile";
import { type Blob, blobOf, contactShadeSteps, INK_FAR, INK_NEAR, PLUSH_LIGHTS } from "./plush";
import { sculptSteps, SCULPT_BLEND, SCULPT_BLEND_HEAD, SCULPT_CELL, SCULPT_MIN_RADIUS, type Sculpted, type SculptPart } from "./sculpt";
import type { Graphics } from "./settings";
import { buildRescueHeli } from "./helimodel";
import { type Steps, drain } from "./slices";
import { SLED_PARTS, SNOWMO, type SledPart, buildSled } from "./sledmodel";
import { backGeo, bellyGeo, deckGeo, finBandGeo, finGeo, mouthGeo, stripeGeo, teethGeo } from "./shipshape";

/**
 * The Mech Frog's joints, outer ones after what they hang from. The same parts make both its forms: its legs fold up
 * into haunches, its arms come down as front legs and the shield swings round onto its back (see mechpose.ts).
 */
export const MECH_PARTS = ["torso", "legL", "legR", "shinL", "shinR", "armL", "armR", "foreL", "foreR", "blade", "shield"] as const;
export type MechPart = (typeof MECH_PARTS)[number];
/** Its measures (m), which its joints are posed by: hip height, thigh, shin (to the sole), waist, shoulders, arms and neck. */
export const MECH = { hipY: 0.98, hipX: 0.28, thigh: 0.4, shin: 0.58, waist: 1.06, shoulderX: 0.66, shoulderY: 0.6, arm: 0.36, fore: 0.38, neck: 0.98 };

/**
 * The Dash Panther's joints on its race motorcycle: the cat from the hips up, its tail, its two arms (each reaching along
 * its own +z from the shoulder), the pistol in each paw, the sticky bomb in its left one, and the glow under the wheels
 * when it hovers (see motopose.ts).
 */
export const MOTO_PARTS = ["rider", "tail", "armL", "armR", "gunL", "gunR", "bomb", "glow"] as const;
export type MotoPart = (typeof MOTO_PARTS)[number];
/**
 * Its measures (m), which its joints are posed by: the seat; the shoulders and neck, from the seat; the grips; an arm's
 * reach; and each wheel's size, place and width.
 */
export const BIKE = {
  hip: [0, 1.12, -0.46], shoulder: [0.33, 0.52, 0.12], neck: [0, 0.88, 0.12], grip: [0.45, 1.3, 0.52], reach: 0.72,
  wheel: 0.47, front: 0.95, rear: -0.93, frontWide: 0.46, rearWide: 0.58,
} as const;

/** The Big Rig Duck's truck: what moves on it (see AnimalRig.semi). */
const SEMI_BITS = ["grill", "guns", "trailer", "rocket"] as const;
type SemiBit = (typeof SEMI_BITS)[number];
/** How far behind its middle the trailer is hitched, which it swings round. */
const SEMI_HITCH = -0.72;

const SHIP_BITS = ["tail", "radar", "jets", "heli"] as const;
type ShipBit = (typeof SHIP_BITS)[number];

export interface AnimalRig {
  root: THREE.Group;
  /** Tilts, bobs and squashes with movement. */
  body: THREE.Group;
  /** Looks around and nods; a child of the body. */
  head: THREE.Group;
  wings: THREE.Object3D[];
  wheels: THREE.Object3D[];
  /** Spinning top helicopter rotor(s), rotated around Y. */
  rotors?: THREE.Object3D[];
  /** Spinning tail helicopter rotor, rotated around X. */
  tailRotor?: THREE.Object3D;
  /**
   * The Mech Frog's joints (see MECH_PARTS): the torso turns at its waist and carries the arms and the shield; the
   * shins hang from the thighs, the forearms from the upper arms and the blade from the right fist.
   */
  mech?: Record<MechPart, THREE.Object3D>;
  /** The Dash Panther's joints (see MOTO_PARTS). The pistols, the bomb and the glow are hidden until they're wanted. */
  moto?: Record<MotoPart, THREE.Object3D>;
  /** The Sled Penguin's joints (see sledmodel.ts). Its guns are down inside the hood, their barrels hidden, until they're wanted. */
  sled?: Record<SledPart, THREE.Object3D>;
  /** The Night Bat's two propellers, or the Stealth Eagle's mini gun barrels, rotated around Z. */
  props?: THREE.Object3D[];
  /** The Stealth Eagle's bay doors, right (-x) then left: swung open about their outer edges (rotate z). */
  doors?: THREE.Object3D[];
  /** Its talons, right (-x) then left: each hangs from its hip, and grows and swings out to take hold (see lift.ts). */
  talons?: THREE.Object3D[];
  /** The Tank Turtle's anti-air pod: rises out of the shell and turns about while its turret is up. */
  turret?: THREE.Object3D;
  /** The Tank Turtle's sniper barrel, tilting up and down about its root as it aims; or the Night Bat's side gun. */
  gun?: THREE.Object3D;
  /**
   * The Tank Turtle's close-in gun (a little turret on a post) or the Night Bat's belly turret: turns (y) and tilts (x)
   * onto rivals.
   */
  closeGun?: THREE.Object3D;
  /**
   * The Dozer Mammoth's bulldozer: the blade on its push arms (rotate x to raise it, move z to ram), the shield
   * wall's center panel on its top edge (scale.y from 0 hidden to 1 up), the cleats along the top of each
   * track (userData.side 1 left / -1 right; slide each along z by its track's travel modulo TREAD_GAP),
   * and the tip of its exhaust stack.
   */
  blade?: THREE.Object3D;
  bladeTop?: THREE.Object3D;
  /** The wall's side wings, left (+x) then right: grow them out by scale x and y (0 hidden to 1 full). */
  bladeWings?: THREE.Object3D[];
  treads?: THREE.Object3D[];
  exhaust?: THREE.Object3D;
  /**
   * The Shark Carrier's ship: its tail, which sways; its radar, which turns; and the flight of jets and the helicopter
   * on its deck, hidden while they're out. (Its deck gun is `closeGun`.)
   */
  ship?: Record<ShipBit, THREE.Object3D>;
  /**
   * The Big Rig Duck's truck: its bash grill, which punches out along z; its two machine guns, which kick back along z;
   * its trailer, which swings round its hitch (rotate y) in turns; and the rocket in its tube on that, hidden while the
   * next one loads.
   */
  semi?: Record<SemiBit, THREE.Object3D>;
  /** Its axles, each both wheels in one: rotate x as it rolls (its `wheels` only mark where they meet the ground). */
  axles?: THREE.Object3D[];
  /** How it moves, for the animator. */
  style: "ride" | "fly" | "swim";
  /** Where a carried flag rides. */
  flagMount: THREE.Object3D;
  /**
   * The whole animal in its resting pose as one shape, in its body's space,
   * without the ink outline (a fraction of a pixel by then). Crowds of
   * animals farther off are drawn from it, every one of a kind in one batch.
   */
  far: THREE.BufferGeometry;
  /** How big it stands, for the tiny stand-ins drawn far off. */
  size: THREE.Vector3;
  /** Its main color, for the same. */
  tint: THREE.Color;
  /**
   * The baked head, with two expressions as morph targets: FACE_BLINK shuts
   * the eyes, FACE_HAPPY squints them into happy arcs. Set its
   * morphTargetInfluences. Missing on an animal without the standard eyes.
   */
  face?: THREE.Mesh;
  /**
   * Fluffy shell fur over a furry animal's head (see furCoat): costly, so
   * show it only on High and only on the near, fully drawn animals.
   */
  fur?: THREE.Mesh;
}

/** Animals with fur: they get a tuft on the head, and shell fur on High. */
const FURRY = new Set(["lion", "mammoth", "wolf", "panther", "bat"]);
/** Animals in feathers, a little less soft than fur. The rest have skin: soft vinyl. */
const FEATHERED = new Set(["penguin", "bird", "eagle", "raven", "parrot"]);

/** How soft an animal's coat is (see plush.ts): fur 1, feathers 0.8, skin 0.45. */
function coatOf(id: string): number {
  return FURRY.has(id) ? 1 : FEATHERED.has(id) ? 0.8 : 0.45;
}

/**
 * An animal's own colors on its body that its head and wings don't show
 * (wings, bellies, legs, tails, fins), so they're drawn soft too: every other
 * color on the body is its ride, drawn as hard toy plastic.
 */
const COAT_EXTRA: Record<string, readonly string[]> = {
  croc: ["#1f5a34", "#d8dd7a"],
  bird: ["#f2b33d", "#fff0b3"],
  eagle: ["#fbf7ec"],
  mammoth: ["#8a5a3b", "#9d6b48"],
  shark: ["#6a7c96"],
  sharkship: ["#6a7c96"],
  wolf: ["#a3aed2", "#eef1f8"],
  panther: ["#8288d2"],
  penguin: ["#3b53ab"],
  goldfish: ["#ff5f3a"],
  flyfish: ["#dff4ff"],
  bat: ["#4d4166", "#8a7aa8"],
  axolotl: ["#ffb6cf", "#ffdce8"],
  turtle: ["#8fca6a", "#b9e08f"],
  parrot: ["#e63946", "#ffd166", "#1d84e8"],
};
/** A lion's mane: rust at the roots, which rim its face, lightening to a warm orange at the tips; its back a touch lighter. */
const MANE_ROOT = "#84391a";
const MANE_BACK = "#94421a";
const MANE_TIP = "#dc8638";
/**
 * How long a coat's fur grows, by its color (1 the usual): a lion's mane (and
 * its tail tuft) in long locks, a mammoth's shaggy hair longer, and pale
 * muzzles, paws and bellies short and tight.
 */
const FUR_LONG: Record<string, number> = {
  [MANE_ROOT]: 1.6,
  [MANE_BACK]: 1.6,
  "#9d6b48": 1.5,
  "#ffe3a3": 0.55,
  "#f4f1e8": 0.55,
  "#d2d9ea": 0.55,
  "#8288d2": 0.55,
  "#f4e6cf": 0.55,
  "#e6cfd3": 0.55,
  "#7a5f78": 0.55,
};

/** Knitted hats and scarves in the team color: soft, but less than fur. */
const KNIT = 0.6;
/** Animals whose team-colored headgear is a hard helmet, not a knit. */
const HARD_HATS = new Set(["mammoth", "turtle", "raven", "frog"]);
/** Eyes, and the small wet bits on a face (noses, goggle lenses): glossy. */
const GLOSSY = -1;

/** Cleats on each run of a dozer track: how many, where the first sits and how far apart. */
export const TREAD_GAP = 0.25;
const TREAD_CLEATS = 7;
const TREAD_FROM = -0.97;

/** Morph target slots on AnimalRig.face. */
export const FACE_BLINK = 0;
export const FACE_HAPPY = 1;

const INK = new THREE.Color("#2a2238");
const PUPIL = "#231c33";
const WHITE = "#fffdf6";
const BLUSH = "#ff8fa3";
const TIRE = "#2b2d36";
/** The tire color, as drawn (see TireCoat in spray.ts). */
export const TIRE_COLOR = new THREE.Color(TIRE);
const METAL = "#c9ced8";

// Shared unit shapes. A ball is a unit sphere scaled to its size (diameters).
const sphereHi = new THREE.SphereGeometry(0.5, 12, 8);
const sphereLo = new THREE.SphereGeometry(0.5, 8, 6);
/** Smoother ones for a face, which is looked at up close: an eyeball, and a nose, a hat or a bobble. */
const sphereEye = new THREE.SphereGeometry(0.5, 24, 16);
const sphereFine = new THREE.SphereGeometry(0.5, 16, 12);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 10);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
/** A rounder one for a ride's lamps and barrels. */
const cylFine = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
const torusGeo = new THREE.TorusGeometry(0.5, 0.12, 6, 16);
/** A scarf's roll, lying flat, a meter across the middle of it. */
const scarfGeo = new THREE.TorusGeometry(0.5, 0.16, 10, 28).rotateX(Math.PI / 2);

const capCache = new Map<string, THREE.BufferGeometry>();
const rboxCache = new Map<string, THREE.BufferGeometry>();

type V3 = readonly [number, number, number];

/** A part to be baked: its color, and whether it gets an ink outline. */
function part(geo: THREE.BufferGeometry, color: string, ink = true): THREE.Mesh {
  const m = new THREE.Mesh(geo);
  m.userData.color = color;
  m.userData.ink = ink;
  // Balls, capsules and cones can be an animal's soft body; boxes, wheels and rings never are.
  m.userData.round = geo === sphereHi || geo === sphereLo || geo === sphereEye || geo === sphereFine || geo === coneGeo || geo instanceof THREE.CapsuleGeometry;
  return m;
}

function ball(color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, ink = true): THREE.Mesh {
  const m = part(Math.max(sx, sy, sz) > 0.45 ? sphereHi : sphereLo, color, ink);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

/** A low-poly ball with no outline: thin trim and stripes that stay cheap. */
function flat(color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = part(sphereLo, color, false);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

function rbox(color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, r = 0.1): THREE.Mesh {
  const rr = Math.min(r, sx / 2 - 0.001, sy / 2 - 0.001, sz / 2 - 0.001);
  const key = `${sx}|${sy}|${sz}|${rr}`;
  let g = rboxCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(sx, sy, sz, 2, rr);
    rboxCache.set(key, g);
  }
  const m = part(g, color);
  m.position.set(x, y, z);
  return m;
}

/**
 * An armor plate: a hard-edged box that narrows (or widens) to `topX` by `topZ` of its width and depth at the top, and
 * leans `lean` meters forward there.
 */
function plate(color: string, sx: number, sy: number, sz: number, x: number, y: number, z: number, topX = 1, topZ = 1, lean = 0): THREE.Mesh {
  const key = `plate|${sx}|${sy}|${sz}|${topX}|${topZ}|${lean}`;
  let g = rboxCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(0.03, sx / 4, sy / 4, sz / 4));
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getY(i) / sy + 0.5;
      p.setX(i, p.getX(i) * (1 + (topX - 1) * u));
      p.setZ(i, p.getZ(i) * (1 + (topZ - 1) * u) + lean * u);
    }
    rboxCache.set(key, g);
  }
  const m = part(g, color);
  m.position.set(x, y, z);
  return m;
}

/** A rounded tube from `a` to `b`: arms, legs, tails, poles. */
function limb(color: string, r: number, a: V3, b: V3, ink = true): THREE.Mesh {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = Math.max(0.01, dir.length());
  const key = `${r.toFixed(3)}|${len.toFixed(3)}`;
  let g = capCache.get(key);
  if (!g) {
    g = new THREE.CapsuleGeometry(r, len, 3, 8);
    capCache.set(key, g);
  }
  const m = part(g, color, ink);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/**
 * A lock of long fur from `a` to `b`: thick at its root, narrowing to a round
 * tip, its color lightening from `color` to `tip` along it as if by the sun.
 */
function lock(color: string, tip: string, r: number, rTip: number, a: V3, b: V3): THREE.Mesh {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length();
  // It can't narrow faster than it runs: one ball would swallow the other, and there's no cone between them.
  rTip = Math.max(rTip, r - len * 0.9);
  const key = `lock|${r.toFixed(3)}|${rTip.toFixed(3)}|${len.toFixed(3)}`;
  let g = capCache.get(key);
  if (!g) {
    // Its outline from the bottom up: round the root, straight to the tip, round that.
    const lean = Math.asin((r - rTip) / len);
    const line: THREE.Vector2[] = [];
    for (let i = 0; i <= 3; i++) {
      const t = -Math.PI / 2 + ((lean + Math.PI / 2) * i) / 3;
      line.push(new THREE.Vector2(Math.max(0, Math.cos(t)) * r, Math.sin(t) * r - len / 2));
    }
    for (let i = 0; i <= 2; i++) {
      const t = lean + ((Math.PI / 2 - lean) * i) / 2;
      line.push(new THREE.Vector2(Math.max(0, Math.cos(t)) * rTip, Math.sin(t) * rTip + len / 2));
    }
    g = new THREE.LatheGeometry(line, 8);
    g.userData.lock = { r, rTip, len };
    capCache.set(key, g);
  }
  const m = part(g, color);
  m.userData.round = true;
  m.userData.tip = tip;
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** A cone with its tip along +y, then turned by (rx, ry, rz). */
function cone(color: string, r: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, ink = true): THREE.Mesh {
  const m = part(coneGeo, color, ink);
  m.scale.set(r * 2, h, r * 2);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function cyl(color: string, r: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, ink = true): THREE.Mesh {
  const m = part(cylGeo, color, ink);
  m.scale.set(r * 2, h, r * 2);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function ring(color: string, r: number, x: number, y: number, z: number, rx = Math.PI / 2, ink = false): THREE.Mesh {
  const m = part(torusGeo, color, ink);
  m.scale.setScalar(r * 2);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  return m;
}

/**
 * Two big friendly eyes looking forward from the face at depth `z`, or `out`
 * to its sides (radians): smooth glassy balls, their pupils, lids and
 * catchlights drawn on (see face.ts).
 */
function eyes(g: THREE.Group, sep: number, y: number, z: number, r = 0.13, iris = PUPIL, out = 0): void {
  // Small and set back into the fur, like a soft toy's button eyes.
  z -= r * 0.16;
  r *= 0.86;
  setFace(g, { eyes: [sep, y, z, r], out });
  for (const s of [-1, 1]) {
    const eye = part(sphereEye, WHITE);
    eye.scale.set(r * 2 * EYE_SHAPE[0], r * 2 * EYE_SHAPE[1], r * 2 * EYE_SHAPE[2]);
    eye.position.set(s * sep, y, z);
    eye.rotation.y = s * out;
    eye.userData.eye = true;
    eye.userData.iris = iris;
    eye.userData.lid = nearestBall(g, s * sep, y + r * 1.1, z - r * 0.3) ?? iris;
    // Far off, a few plain balls do.
    const far = [
      ball(WHITE, r * 2, r * 2.3, r * 1.4),
      ball(iris, r * 1.66, r * 1.95, r * 1.1, 0, -r * 0.04, r * 0.3),
      ...(iris !== PUPIL ? [ball(PUPIL, r * 1, r * 1.4, r * 0.7, 0, -r * 0.04, r * 0.54)] : []),
      ball(WHITE, r * 0.5, r * 0.5, r * 0.3, r * 0.28, r * 0.35, r * 0.82),
    ];
    for (const m of far) {
      m.position.applyQuaternion(eye.quaternion).add(eye.position);
      m.quaternion.copy(eye.quaternion);
    }
    eye.userData.far = far;
    // The cheek swells up under it, so it sits in the head and not on it.
    const under = nearestBall(g, s * sep, y - r * 1.1, z - r * 0.3);
    if (under) g.add(ball(under, r * 2.1, r * 1.1, r * 1.6, s * sep, y - r * 1.12, z - r * 0.46));
    g.add(eye);
  }
}

/** Pink cheeks, breathed onto the coat (see face.ts); far off, a flat pink ball. */
function blush(g: THREE.Group, sep: number, y: number, z: number): void {
  setFace(g, { blush: [sep, y, z] });
  g.userData.far = [-1, 1].map((s) => ball(BLUSH, 0.2, 0.11, 0.06, s * sep, y, z, false));
}

/** Note where a head's eyes or blush are, for its bake. */
function setFace(g: THREE.Group, more: Partial<Face>): void {
  g.userData.face = { ...(g.userData.face as Face | undefined), ...more };
}

/** The color of the head's own ball whose surface passes nearest a point. (Its eyes go in before any hat goes on.) */
function nearestBall(g: THREE.Group, x: number, y: number, z: number): string | null {
  let best: string | null = null;
  let nearest = 1.6;
  for (const c of g.children) {
    const mesh = c as THREE.Mesh;
    if ((mesh.geometry !== sphereHi && mesh.geometry !== sphereLo) || !mesh.userData.ink || mesh.userData.color === WHITE) continue;
    const { position: p, scale: k } = mesh;
    const out = Math.hypot((x - p.x) / k.x, (y - p.y) / k.y, (z - p.z) / k.z) * 2;
    if (out < nearest) [best, nearest] = [mesh.userData.color as string, out];
  }
  return best;
}

/** Mark a part as fine detail: drawn up close, left out of the crowd shape far off. */
function fine<T extends THREE.Object3D>(o: T): T {
  o.userData.fine = true;
  return o;
}

/** Mark a part as the crowd shape's plain stand-in for fine detail: never drawn up close. */
function farOnly<T extends THREE.Object3D>(o: T): T {
  o.userData.farOnly = true;
  return o;
}

/**
 * Mark `parts` as pieces of the crowd shape's plainer ones: up close they're shaded by everything else on the animal but
 * those, which cast its shade for them.
 */
function pieces<T extends THREE.Object3D>(parts: readonly T[], plain: readonly THREE.Mesh[]): readonly T[] {
  for (const m of [...parts, ...plain]) m.userData.of = plain;
  return parts;
}

/** Mark a part as out in the open: it neither casts shade on the parts round it nor takes any, which is quicker to bake. */
function lit<T extends THREE.Object3D>(o: T): T {
  o.userData.lit = true;
  return o;
}

/** What a part is made of: one of ride.ts's PAINT, STEEL, RUBBER and LAMP. */
function finish<T extends THREE.Mesh>(m: T, soft: number): T {
  m.userData.soft = soft;
  return m;
}

/** A wheel's rim, brake disc and lettering (see wheelshape.ts). */
const RIM = "#7e8696";
const RIM_DARK = "#23252e";
const LETTERS = "#a9acb6";
/** The dark frame slung under a kart's bodywork, which its suspension hangs from. */
const CHASSIS = "#3a3d4b";
const DARK_STEEL = "#6a7080";

/**
 * A spinning wheel (see wheelshape.ts): a treaded rubber tire round a deep, spoked rim with a brake disc behind it, on
 * its outer face (both faces of a wheel in the middle, a bike's). The crowd far off gets a plain drum of the same size.
 * A racer's `slick` tire is round across and has no tread.
 */
function wheel(x: number, y: number, z: number, r: number, w: number, rim = RIM, slick = false): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // Its size, for the spray and tracks it leaves (see spray.ts).
  g.userData.radius = r;
  g.userData.tread = w;
  const s = wheelShapes(r, w, slick, x === 0);
  const tire = finish(part(s.tire, TIRE), RUBBER);
  tire.userData.outline = s.outline;
  const near = [tire];
  for (const side of x === 0 ? [1, -1] : [Math.sign(x)]) {
    const face = [finish(part(s.rim, rim, false), STEEL), finish(part(s.steel, "#a4a9b4", false), STEEL), finish(part(s.back, RIM_DARK, false), 0)];
    if (s.letters) face.push(finish(part(s.letters, LETTERS, false), RUBBER));
    // Made for the right side: turned about for the left.
    if (side < 0) for (const m of face) m.rotation.y = Math.PI;
    near.push(...face);
  }
  // Out of the ride's own shade, which would go round with it.
  g.add(...near.map((m) => lit(fine(m))));
  g.add(farOnly(cyl(TIRE, r, w, 0, 0, 0, 0, 0, Math.PI / 2)), farOnly(cyl(rim, r * 0.58, w + 0.03, 0, 0, 0, 0, 0, Math.PI / 2)));
  return g;
}

/** A little hard-edged block with no outline: a grille's slats, vents, louvers. Twelve triangles, up close only. */
const blockGeo = new THREE.BoxGeometry(1, 1, 1);
function block(color: string, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh {
  const m = fine(part(blockGeo, color, false));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

/** A straight eight-sided rod from `a` to `b`: suspension arms and struts, cheaper than a limb. */
const rodGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
function rod(color: string, r: number, a: V3, b: V3): THREE.Mesh {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = part(rodGeo, color, false);
  m.scale.set(r * 2, Math.max(0.01, dir.length()), r * 2);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** The same rod cheaper still, six-sided and open at its ends, for one whose ends are both buried in something. */
const armGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true);
const arm = (color: string, r: number, a: V3, b: V3) => smooth(rod(color, r, a, b), armGeo);

/**
 * What holds a wheel (`y` its radius too) out from the chassis: a hub on a stub axle, two wishbones from the chassis
 * side (at x = `inner`), a coil spring over its damper, leaning in, and the caliper on its brake disc. They're the
 * body's, so they don't spin, and only drawn up close.
 */
function suspension(x: number, y: number, z: number, w: number, inner: number, spring: string): THREE.Mesh[] {
  const s = Math.sign(x);
  const hub = x - s * (w * 0.36);
  const base = s * (inner - 0.06);
  const top: V3 = [s * (inner + 0.02), y + 0.42, z];
  const foot: V3 = [hub - s * 0.08, y - 0.04, z];
  const at = (t: number): V3 => [top[0] + (foot[0] - top[0]) * t, top[1] + (foot[1] - top[1]) * t, z];
  // How far apart a wishbone's two arms start, on a small wheel less so they stay under the bodywork.
  const spread = Math.min(0.2, y * 0.45);
  const parts = [cyl("#5a5f6e", y * 0.3, 0.1, hub, y, z, 0, 0, Math.PI / 2, false), arm(METAL, 0.045, [base, y, z], [hub, y, z]), arm(METAL, 0.035, top, foot)];
  for (const d of [-1, 1]) {
    parts.push(arm("#4a4f5e", 0.034, [base, y + 0.13, z + d * spread], [hub, y + 0.1, z]));
    parts.push(arm("#4a4f5e", 0.034, [base, y - 0.1, z + d * spread], [hub, y - 0.09, z]));
  }
  // The spring's turns.
  for (let k = 0; k < 4; k++) parts.push(rod(spring, 0.075, at(0.16 + k * 0.18), at(0.26 + k * 0.18)));
  const grip = lit(fine(finish(part(caliperGeo(y, w, s), "#d8303a", false), PAINT)));
  grip.position.set(x, y, z);
  return [...parts.map((m) => fine(finish(m, m.userData.color === spring ? 0 : STEEL))), grip];
}

/**
 * A painted fender over the wheel at (x, y, z), from the chassis side (x = `inner`) out, in a rolled metal edge (see
 * fendershape.ts). `vents`: with slots let into its crown.
 */
function fender(color: string, x: number, y: number, z: number, r: number, inner: number, w: number, from = 0.45, to = 2.75, vents = false): THREE.Mesh[] {
  const s = Math.sign(x);
  const shape = fenderShapes(r, w, s, from, to);
  const shell = fine(finish(part(shape.shell, color), PAINT));
  shell.userData.outline = shape.plain;
  const near = [
    shell,
    fine(finish(part(shape.liner, CHASSIS, false), 0)),
    fine(finish(part(shape.lip, DARK_STEEL, false), STEEL)),
    fine(finish(part(shape.bolts, "#98a0b0", false), STEEL)),
    ...(vents ? [fine(finish(part(shape.vents, "#14171d", false), RUBBER))] : []),
  ];
  const plain = [farOnly(finish(part(shape.plain, color, false), PAINT))];
  const all = [...pieces(near, plain), ...plain];
  for (const m of all) m.position.set(s * inner, y, z);
  return all;
}

/** The same part on a finer shape. */
function smooth(m: THREE.Mesh, geo: THREE.BufferGeometry): THREE.Mesh {
  m.geometry = geo;
  return m;
}

/**
 * A part turned round its own length (see wheelshape.ts `turn`): `rungs` are its outline from back to front, `half` of its
 * length to each end and `r` across, laid along the ride.
 */
function turnedPart(rungs: readonly Rung[], r: number, half: number, segments: number, color: string, x: number, y: number, z: number, ink = false): THREE.Mesh {
  const m = new Mesher();
  turn(m, rungs, r, half, segments);
  const mesh = part(m.build(), color, ink);
  mesh.rotation.y = -Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}

/** The wolf's launcher, from the receiver on the hood to its muzzle out past the nose: a slotted steel jacket on a thinner barrel, clamped down twice, with a toy's bright tip and a bore that goes in. */
function launcher(team: string): THREE.Mesh[] {
  const [Y, steel] = [1.24, "#474b5a"];
  const jacket = turnedPart([[-1, 0, 0.5], [-1, 0.84, 0.7], [-0.95, 0.94, 1], [-0.1, 0.94, 1], [-0.08, 1, 1], [0.9, 1, 1], [0.94, 0.95, 1], [0.94, 0.8, 0.3]], 0.152, 0.72, 20, steel, 0, Y, 0.88);
  const out = [
    farOnly(finish(cyl(steel, 0.145, 1.75, 0, Y, 1.05, Math.PI / 2), STEEL)),
    farOnly(cyl("#ff6b5b", 0.19, 0.16, 0, Y, 1.95, Math.PI / 2)),
    farOnly(ball("#1a1524", 0.22, 0.22, 0.04, 0, Y, 2.03, false)),
    fine(finish(jacket, STEEL)),
    fine(finish(turnedPart([[-1, 0.9, 0.3], [-0.9, 1, 0.8], [1, 1, 1]], 0.118, 0.2, 18, "#5b6070", 0, Y, 1.7), STEEL)),
    fine(finish(turnedPart([[-1, 0.62, 0.4], [-1, 0.9, 0.8], [-0.84, 1, 1], [0.5, 1, 1], [0.86, 0.97, 1], [1, 0.9, 1], [0.94, 0.8, 0.85], [0.6, 0.7, 0.5], [-0.5, 0.66, 0.06], [-0.5, 0, 0.03]], 0.198, 0.095, 20, "#ff6b5b", 0, Y, 1.955), PAINT)),
  ];
  // Slots round the jacket, in rows that miss each other.
  for (const [row, a] of [-1.5, -0.75, 0, 0.75, 1.5].entries()) {
    const facing = new THREE.Vector3(Math.sin(a), Math.cos(a), 0);
    for (let k = 0; k < 4; k++) {
      const z = 1.0 + k * 0.155 + (row % 2) * 0.077;
      const slot: Place = (s, t) => {
        const n = facing.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), -s * 0.14);
        return { p: n.clone().multiplyScalar(0.1545).add(new THREE.Vector3(0, Y, z + t * 0.05)), n };
      };
      out.push(fine(finish(part(pad(slot, 2.4, 10, 1, 0.05, 0.5), "#14171d", false), RUBBER)));
    }
  }
  // The receiver: a block with a plate on each side, a drum of ammo in the team's color under it, and a sight on top.
  out.push(plate("#343846", 0.34, 0.2, 0.5, 0, 1.11, 0.46));
  for (const s of [-1, 1]) out.push(finish(block(DARK_STEEL, 0.025, 0.12, 0.34, s * 0.176, 1.12, 0.46), STEEL));
  const drum = finish(turnedPart([[-1, 0, 1], [-1, 0.84, 1], [-0.8, 1, 1], [0.8, 1, 1], [1, 0.84, 1], [1, 0, 1]], 0.135, 0.075, 18, team, 0.28, 1.08, 0.5), PAINT);
  drum.rotation.y = 0;
  const cap = finish(turnedPart([[-1, 0.9, 0.6], [0.4, 1, 1], [1, 0.7, 1], [1, 0, 1]], 0.06, 0.02, 10, "#98a0b0", 0.365, 1.08, 0.5), STEEL);
  cap.rotation.y = 0;
  out.push(drum, fine(cap));
  for (const z of [0.42, 0.86]) {
    out.push(fine(finish(turnedPart([[-1, 0.9, 0.4], [-0.8, 1, 1], [0.8, 1, 1], [1, 0.9, 0.4]], 0.172, 0.035, 16, "#7d8596", 0, Y, z), STEEL)));
    out.push(fine(finish(block("#7d8596", 0.07, 0.05, 0.06, 0, Y + 0.18, z), STEEL)));
  }
  return out;
}

/** An exhaust pipe pointing back from (x, y, z), `long` meters of it, tipped up a little: a thicker polished tip, and dark inside. */
function tailpipe(x: number, y: number, z: number, r: number, long: number): THREE.Mesh {
  const pipe = finish(turnedPart([[-1, 0.8, 0.5], [0.2, 0.82, 1], [0.3, 0.98, 0.8], [0.9, 1, 1], [1, 0.95, 1], [0.92, 0.82, 0.7], [0.1, 0.74, 0.06], [0.1, 0, 0.03]], r, long / 2, 12, METAL, x, y, z - long / 2), STEEL);
  pipe.rotation.set(0, Math.PI / 2, 0.15, "YXZ");
  return pipe;
}

/** An engine's grille let into a flat panel that faces `way` along z (1 ahead, -1 back): a dark mouth in a steel rim with `bars` slats down or across it. */
function grille(w: number, h: number, y: number, z: number, way: number, bars: number, across = false): THREE.Mesh[] {
  const mouth: Place = (a, b) => ({ p: new THREE.Vector3(a * w, y + b * h, z), n: new THREE.Vector3(0, 0, way) });
  const out = [finish(part(pad(mouth, 5, 16, 1, 0.08, 0.5), "#14171d", false), RUBBER), finish(part(cord(edge(mouth, 5, 16), 0.013, 4, true), DARK_STEEL, false), STEEL)];
  for (let k = 0; k < bars; k++) {
    const t = ((k + 0.5) / bars) * 2 - 1;
    out.push(finish(across ? block(METAL, w * 1.8, 0.016, 0.022, 0, y + t * h * 0.95, z + way * 0.008) : block(METAL, 0.02, h * 1.8, 0.022, t * w * 0.95, y, z + way * 0.008), STEEL));
  }
  return out.map(fine);
}

/** The quad's handlebar: a swept steel bar on a painted stem, rubber grips under the rider's paws with a brake lever ahead of each, and a dial in the middle. */
function handlebar(color: string): THREE.Mesh[] {
  const out = [
    finish(part(loft([[0.84, 0.12, 0.15, 0.78], [1.05, 0.06, 0.075, 0.74], [1.2, 0.055, 0.05, 0.715], [1.27, 0.09, 0.07, 0.71]].map(([y, wide, deep, z]) =>
      ([[1, 0.4], [0.55, 1], [-0.55, 1], [-1, 0.4], [-1, -0.7], [-0.6, -1], [0.6, -1], [1, -0.7]] as const).map(([a, b]) => [a * wide, y, z + b * deep] as const)), 1.1), color), PAINT),
    finish(part(cord(curve([[-0.56, 1.32, 0.655], [-0.38, 1.315, 0.69], [-0.14, 1.29, 0.72], [0.14, 1.29, 0.72], [0.38, 1.315, 0.69], [0.56, 1.32, 0.655]], 14), 0.032, 7), DARK_STEEL), STEEL),
  ];
  const dial = finish(turnedPart([[-1, 0.8, 0.5], [-0.2, 1, 1], [0.8, 1, 1], [1, 0.9, 1], [0.7, 0.84, 0.5]], 0.07, 0.035, 16, "#98a0b0", 0, 1.33, 0.7), STEEL);
  const face = finish(turnedPart([[0.72, 0.84, 1], [0.72, 0, 1]], 0.07, 0.035, 16, "#eef1f6", 0, 1.33, 0.7), LAMP);
  for (const m of [dial, face]) {
    // Tipped back to look at the rider.
    m.rotation.set(0, Math.PI / 2, 0.95, "YXZ");
    out.push(fine(m));
  }
  for (const s of [-1, 1]) {
    out.push(finish(part(cord(curve([[s * 0.34, 1.318, 0.695], [s * 0.62, 1.32, 0.645]], 3), 0.05, 8), TIRE), RUBBER));
    out.push(fine(finish(part(cord(curve([[s * 0.2, 1.3, 0.72], [s * 0.27, 1.295, 0.79], [s * 0.4, 1.29, 0.84]], 5), 0.013, 5), "#98a0b0", false), STEEL)));
  }
  return out;
}

/** A lens: a shallow dome bulging along +y from its rim, a meter across. */
const lensGeo = new THREE.LatheGeometry([[0.5, 0], [0.42, 0.12], [0.24, 0.2], [0, 0.23]].map(([a, b]) => new THREE.Vector2(a, b)), 16);
/**
 * A round headlight on the front of a ride, or a tail light on its `back`: a steel housing with a rolled bezel, and in it
 * four bright LEDs behind dark glass, or a red lens that's lit all over. Far off both are a lit disc.
 */
function lamp(color: string, r: number, x: number, y: number, z: number, back = false): THREE.Mesh[] {
  const d = back ? -1 : 1;
  const lens = part(lensGeo, color, false);
  lens.scale.setScalar(r * 2);
  lens.position.set(x, y, z + d * r * 0.62);
  lens.rotation.x = (d * Math.PI) / 2;
  const plain = [finish(cyl("#5a5f6e", r * 1.3, r * 1.1, x, y, z, Math.PI / 2, 0, 0, false), STEEL), finish(lens, LAMP)];
  if (back) return [...plain, fine(finish(cyl(METAL, r * 1.12, r * 0.2, x, y, z - r * 0.52, Math.PI / 2, 0, 0, false), STEEL))];
  const onLens = (size: number, cx: number, cy: number, lift: number): Place => (a, b) => {
    const [u, v] = [cx + a * size, cy + b * size];
    return { p: new THREE.Vector3(x + u * r, y + v * r, z + r * (0.5 + lift + 0.26 * (1 - u * u - v * v))), n: new THREE.Vector3(u * 0.5, v * 0.5, 1).normalize() };
  };
  return [
    ...plain.map(farOnly),
    fine(finish(turnedPart([[-1, 0.5, 0.6], [-0.86, 0.8, 0.9], [-0.1, 0.97, 1], [0.7, 1, 1], [1, 0.95, 1], [0.94, 0.84, 0.9], [0.5, 0.8, 0.4]], r * 1.32, r * 0.72, 16, "#8a92a3", x, y, z), STEEL)),
    fine(finish(part(pad(onLens(1.02, 0, 0, 0), 2, 16, 2, 1, 0.5), "#1b2130", false), PAINT)),
    ...[[-0.4, 0.4], [0.4, 0.4], [-0.4, -0.4], [0.4, -0.4]].map(([cx, cy]) => fine(finish(part(pad(onLens(0.33, cx, cy, 0.05), 2, 9, 1), color, false), LAMP))),
  ];
}

/** The roll of a scarf round a neck. */
function scarfRoll(team: string, y: number, z: number, w: number, d: number): THREE.Mesh[] {
  const knot = part(scarfGeo, team);
  // Round the outside it's 1.14 times `w` across, resting on the shoulders.
  knot.scale.set(w / 1.16, 0.78, d / 1.16);
  knot.position.set(0, y, z);
  knot.userData.soft = KNIT;
  return [knot];
}

/** A neck scarf in the team color, a soft padded roll with a tail hanging down behind. */
function scarf(g: THREE.Group, team: string, y: number, z: number, w: number, d = w): void {
  const [knot] = scarfRoll(team, y, z, w, d);
  const tail = ball(team, 0.22, 0.32, 0.12, w * 0.22, y - 0.16, z - d * 0.42);
  knot.userData.soft = tail.userData.soft = KNIT;
  g.add(knot, tail);
}

/** The Shark Carrier's colors, the ship's and its aircraft's. */
const SHARK = { back: "#5f7fa3", dark: "#3f5876", belly: "#f1f4f8", deck: "#474d5e", steel: "#a9b7c9" } as const;
/** How high its flight deck is over the water (FLEET.deckUp in carrier.ts, which the aircraft start from). */
const FLEET_DECK = 1.75;
/** The flat paint of its deck lines, a unit square laid down and scaled. */
const lineGeo = new THREE.BoxGeometry(1, 1, 1);

const once = (make: () => THREE.BufferGeometry): (() => THREE.BufferGeometry) => {
  let g: THREE.BufferGeometry | undefined;
  return () => (g ??= make());
};
/** Its shapes, each made the first time it's wanted (see shipshape.ts). */
const SHIP = {
  back: once(backGeo),
  belly: once(bellyGeo),
  stripe: once(() => stripeGeo(0.1, 0.3, 0.03)),
  trim: once(() => stripeGeo(0.02, 0.07, 0.032)),
  mouth: once(mouthGeo),
  teeth: once(teethGeo),
  deck: once(deckGeo),
  fin: once(() => finGeo(2.9, 2.1, 0.34)),
  flash: once(() => finBandGeo(2.9, 2.1, 0.34, 0.55, 0.5, 0.64)),
  pectoral: once(() => finGeo(1.5, 1.35, 0.2, 0.7)),
  pectoralTip: once(() => finBandGeo(1.5, 1.35, 0.2, 0.7, 0.55, 0.74)),
  tailUp: once(() => finGeo(2.0, 1.15, 0.26, 1.0)),
  tailDown: once(() => finGeo(1.0, 1.05, 0.26, 0.9)),
  tailFlash: once(() => finBandGeo(2.0, 1.15, 0.26, 1.0, 0.5, 0.66)),
  jetBody: once(() => hullGeo([[-1.0, 0.13, 0.13, 0.02], [-0.72, 0.21, 0.2, 0.01], [-0.1, 0.3, 0.27, 0], [0.45, 0.28, 0.24, 0], [0.82, 0.2, 0.17, 0.01], [1.08, 0.09, 0.08, 0.03], [1.16, 0.03, 0.03, 0.03]], 14)),
  jetFin: once(() => finGeo(0.55, 0.6, 0.09, 0.6)),
  heliBody: once(() => hullGeo([[-0.85, 0.1, 0.12, 0.08], [-0.6, 0.27, 0.28, 0.04], [-0.1, 0.42, 0.43, 0], [0.4, 0.4, 0.38, -0.02], [0.75, 0.27, 0.24, -0.05], [0.98, 0.1, 0.09, -0.06]], 16)),
  heliFin: once(() => finGeo(0.62, 0.5, 0.08, 0.95)),
};

/** A share of its size, about its group's middle: parts, their places and everything hung from them. */
function shrink(o: THREE.Object3D, k: number): void {
  o.position.multiplyScalar(k);
  if ((o as THREE.Mesh).isMesh) o.scale.multiplyScalar(k);
  else for (const c of o.children) shrink(c, k);
}

const UP = new THREE.Vector3(0, 1, 0);
/** `parts` made round the origin, set down at (x, y, z), turned by `yaw` and `k` times the size. */
function place(parts: THREE.Mesh[], x: number, y: number, z: number, yaw: number, k: number): THREE.Mesh[] {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  for (const m of parts) {
    m.position.multiplyScalar(k).applyQuaternion(q);
    m.position.x += x;
    m.position.y += y;
    m.position.z += z;
    m.quaternion.premultiply(q);
    m.scale.multiplyScalar(k);
  }
  return parts;
}

/** A flat wing panel, both sides of it: from its root to its tip, each a leading edge, a chord and a thickness. */
function wingPair(color: string, root: WingEnd, tip: WingEnd, ink = true): THREE.Mesh[] {
  return [1, -1].map((s) => part(panelGeo({ ...root, x: root.x * s }, { ...tip, x: tip.x * s }), color, ink));
}

/**
 * The carrier's little fighter jet, two meters long: a shark's face, back fin and swept wings with team tips. `close`:
 * every tooth of it. The ones parked on the deck, seen small and from above, go without what's under them.
 */
function sharkJet(team: string, close: boolean): THREE.Mesh[] {
  const out = [
    part(SHIP.jetBody(), SHARK.back),
    ball("#ffd27a", 0.27, 0.24, 0.62, 0, 0.2, 0.28, close),
    ...wingPair(SHARK.back, { x: 0.18, y: 0, z: 0.4, chord: 1.0, thick: 0.16 }, { x: 0.98, y: 0.03, z: -0.32, chord: 0.42, thick: 0.08 }),
    ...wingPair(team, { x: 0.98, y: 0.03, z: -0.32, chord: 0.44, thick: 0.1 }, { x: 1.2, y: 0.05, z: -0.52, chord: 0.26, thick: 0.06 }),
    ...wingPair(SHARK.dark, { x: 0.1, y: 0.03, z: -0.58, chord: 0.46, thick: 0.09 }, { x: 0.52, y: 0.05, z: -0.86, chord: 0.24, thick: 0.05 }),
    cyl("#2a2d3a", 0.15, 0.2, 0, 0.02, -1.02, Math.PI / 2),
  ];
  if (close) out.push(ball(SHARK.belly, 0.44, 0.34, 1.7, 0, -0.085, 0.08, false), ball("#ff9a3c", 0.22, 0.22, 0.2, 0, 0.02, -1.1, false));
  const fin = part(SHIP.jetFin(), SHARK.back);
  fin.position.set(0, 0.17, -0.5);
  out.push(fin);
  const flash = rbox(team, 0.11, 0.13, 0.34, 0, 0.5, -0.68, 0.03);
  out.push(flash);
  for (const s of [-1, 1]) {
    out.push(finish(ball(WHITE, 0.08, 0.17, 0.2, s * 0.215, 0.07, 0.68, false), GLOSSY));
    if (close) out.push(finish(ball(PUPIL, 0.06, 0.12, 0.1, s * 0.245, 0.07, 0.71, false), GLOSSY), finish(limb("#3a4052", 0.045, [s * 0.36, -0.08, 0.1], [s * 0.36, -0.08, 0.72]), STEEL));
  }
  if (close) {
    // The grin under its nose.
    const grin = ball("#6d1a30", 0.42, 0.13, 0.5, 0, -0.06, 0.78, false);
    grin.rotation.x = 0.1;
    out.push(grin);
    for (let k = 0; k < 7; k++) {
      const a = (k - 3) * 0.44;
      const [x, z] = [Math.sin(a) * 0.21, 0.78 + Math.cos(a) * 0.25];
      out.push(cone(WHITE, 0.036, 0.1, x, -0.045, z, Math.PI, 0, 0, false));
    }
  }
  return out;
}

/** The carrier's mini helicopter: a stubby shark with a rocket pod on each side. Its rotor comes apart from the rest, to spin on `mast`. */
function sharkHeli(team: string): { still: THREE.Mesh[]; rotor: THREE.Mesh[]; mast: THREE.Vector3 } {
  const still = [
    part(SHIP.heliBody(), SHARK.back),
    ball(SHARK.belly, 0.68, 0.52, 1.4, 0, -0.14, 0.08, false),
    ball("#ffd27a", 0.56, 0.42, 0.72, 0, 0.17, 0.42),
    limb(SHARK.back, 0.12, [0, 0.12, -0.7], [0, 0.26, -1.55]),
    rbox(team, 0.62, 0.05, 0.22, 0, 0.24, -1.32, 0.02),
    rbox(SHARK.dark, 0.34, 0.2, 0.6, 0, 0.46, -0.2, 0.07),
    cyl(METAL, 0.06, 0.3, 0, 0.62, -0.15),
  ];
  const fin = part(SHIP.heliFin(), SHARK.back);
  fin.position.set(0, 0.22, -1.42);
  const band = rbox(team, 0.1, 0.12, 0.3, 0, 0.6, -1.6, 0.03);
  still.push(fin, band);
  const grin = ball("#6d1a30", 0.66, 0.2, 0.66, 0, -0.16, 0.66, false);
  grin.rotation.x = -0.12;
  still.push(grin);
  for (let k = 0; k < 7; k++) {
    const a = (k - 3) * 0.42;
    still.push(cone(WHITE, 0.046, 0.12, Math.sin(a) * 0.33, -0.15, 0.66 + Math.cos(a) * 0.33, Math.PI, 0, 0, false));
  }
  for (const s of [-1, 1]) {
    still.push(finish(ball(WHITE, 0.1, 0.2, 0.22, s * 0.335, 0.03, 0.62, false), GLOSSY), finish(ball(PUPIL, 0.07, 0.14, 0.12, s * 0.375, 0.03, 0.66, false), GLOSSY));
    // Skids, and a pod of three rockets on a stub wing (sim.ts shootRocket fires from here).
    still.push(limb(METAL, 0.04, [s * 0.36, -0.62, -0.5], [s * 0.36, -0.62, 0.55]), limb(TIRE, 0.035, [s * 0.36, -0.6, 0.25], [s * 0.24, -0.3, 0.2]), limb(TIRE, 0.035, [s * 0.36, -0.6, -0.25], [s * 0.24, -0.3, -0.2]));
    still.push(rbox(SHARK.dark, 0.5, 0.07, 0.3, s * 0.58, 0.0, 0, 0.02), finish(cyl("#3a4052", 0.19, 0.8, s * 0.85, -0.06, 0.08, Math.PI / 2), STEEL), cyl(team, 0.2, 0.12, s * 0.85, -0.06, -0.1, Math.PI / 2));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
      still.push(cone("#e8455b", 0.06, 0.16, s * 0.85 + Math.cos(a) * 0.09, -0.06 + Math.sin(a) * 0.09, 0.54, Math.PI / 2, 0, 0, false));
    }
  }
  const rotor = [cyl(team, 0.13, 0.12, 0, 0, 0), rbox(TIRE, 2.6, 0.045, 0.18, 0, 0.04, 0, 0.015), rbox(TIRE, 0.18, 0.045, 2.6, 0, 0.04, 0, 0.015)];
  for (const s of [-1, 1]) rotor.push(rbox("#ffd166", 0.3, 0.05, 0.19, s * 1.18, 0.04, 0, 0.015), rbox("#ffd166", 0.19, 0.05, 0.3, 0, 0.04, s * 1.18, 0.015));
  return { still, rotor, mast: new THREE.Vector3(0, 0.78, -0.15) };
}

/** The race motorcycle's colors, and the panther's own. */
const BIKE_COLOR = { shell: "#3b23a6", dark: "#1c1a33", frame: "#4b4f63", gold: "#e0a83c", pink: "#ff5fa2", lime: "#c9f25c", fang: WHITE } as const;
const PANTHER = { coat: "#2a2d66", mid: "#5259a6", pale: "#8288d2", ear: "#7a5f78" } as const;
/** Its bodywork, front to back: the cat's face of a nose, the fairing and the tank; the belly pan; and the tail. */
const FAIRING: readonly Rib[] = [
  [1.42, 0.05, 0.1, 0.05, 1.02, 1.08, 1.13, 1.15],
  [1.3, 0.16, 0.25, 0.14, 1.0, 1.08, 1.2, 1.24],
  [1.08, 0.26, 0.4, 0.25, 0.99, 1.1, 1.33, 1.39],
  [0.8, 0.3, 0.47, 0.3, 0.98, 1.13, 1.38, 1.45],
  [0.56, 0.3, 0.48, 0.28, 0.93, 1.12, 1.33, 1.4],
  [0.4, 0.33, 0.49, 0.28, 0.6, 1.02, 1.3, 1.4],
  [0.14, 0.33, 0.46, 0.27, 0.54, 0.96, 1.27, 1.37],
  [-0.12, 0.27, 0.37, 0.22, 0.6, 0.92, 1.15, 1.23],
  [-0.3, 0.2, 0.28, 0.18, 0.72, 0.92, 1.02, 1.06],
];
const BELLY: readonly Rib[] = [
  [0.5, 0.12, 0.26, 0.24, 0.52, 0.62, 0.72, 0.72],
  [0.38, 0.24, 0.43, 0.38, 0.28, 0.5, 0.7, 0.7],
  [0.0, 0.29, 0.46, 0.38, 0.22, 0.46, 0.68, 0.68],
  [-0.34, 0.22, 0.35, 0.28, 0.28, 0.46, 0.64, 0.64],
  [-0.5, 0.12, 0.2, 0.16, 0.36, 0.48, 0.6, 0.6],
];
const TAIL: readonly Rib[] = [
  [-0.24, 0.17, 0.25, 0.2, 0.84, 0.95, 1.03, 1.05],
  [-0.6, 0.2, 0.31, 0.25, 0.92, 1.03, 1.1, 1.12],
  [-0.95, 0.15, 0.26, 0.19, 1.06, 1.16, 1.25, 1.29],
  [-1.3, 0.06, 0.13, 0.09, 1.24, 1.31, 1.38, 1.41],
  [-1.46, 0.02, 0.05, 0.03, 1.35, 1.38, 1.42, 1.43],
];

/** A paw print, `r` across its pad, laid flat on a side facing `s` along x. */
function pawPrint(color: string, r: number, s: number, x: number, y: number, z: number, tilt = 0): THREE.Mesh[] {
  const [c, k] = [Math.cos(tilt), Math.sin(tilt)];
  const at = (up: number, fwd: number, w: number, h: number) => {
    const m = flat(color, 0.035, h, w, s * x, y + up * c - fwd * k, z + up * k + fwd * c);
    m.rotation.x = tilt;
    return fine(m);
  };
  return [at(-r * 0.25, 0, r * 1.15, r * 0.95), at(r * 0.45, -r * 0.62, r * 0.42, r * 0.56), at(r * 0.72, -r * 0.22, r * 0.42, r * 0.6), at(r * 0.72, r * 0.22, r * 0.42, r * 0.6), at(r * 0.45, r * 0.62, r * 0.42, r * 0.56)];
}

/** The sticky bomb: a round black charge with a cat's ears and a light, on a pink sticky pad (its +z is up). */
export function stickyBombParts(team: string): THREE.Mesh[] {
  const parts = [
    ball(BIKE_COLOR.dark, 0.36, 0.36, 0.36),
    finish(ring(BIKE_COLOR.pink, 0.175, 0, 0, 0, 0), 0),
    finish(cyl(team, 0.15, 0.08, 0, 0, -0.16, Math.PI / 2), 0),
    finish(ball("#ff3b3b", 0.12, 0.12, 0.12, 0, 0, 0.18, false), LAMP),
  ];
  for (const s of [-1, 1]) parts.push(cone(BIKE_COLOR.dark, 0.07, 0.14, s * 0.11, 0.17, 0, 0, 0, -s * 0.4), finish(ball(BIKE_COLOR.lime, 0.075, 0.095, 0.05, s * 0.075, 0.03, 0.155, false), LAMP));
  return parts;
}

/**
 * The Dash Panther's race motorcycle: a thick superbike whose nose is a panther's face (slit headlights for eyes, ears,
 * whiskers for winglets, a fanged intake), fat tires, gold forks and claw marks down its flanks. The cat sits up on it
 * in leathers of the team's color.
 */
function raceBike(team: string, body: THREE.Group, head: THREE.Group, wheelAt: (w: THREE.Group) => void): Record<MotoPart, THREE.Group> {
  const C = BIKE_COLOR;
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  const turn = <T extends THREE.Object3D>(o: T, rx: number, ry = 0, rz = 0): T => {
    o.rotation.set(rx, ry, rz);
    return o;
  };
  const { hip, shoulder, neck, grip, reach, wheel: R, front, rear, frontWide, rearWide } = BIKE;

  // The bodywork: a glossy shell over a dark belly pan, and a tail kicked up behind.
  add(finish(part(shellGeo(FAIRING), C.shell), PAINT), finish(part(shellGeo(BELLY), C.dark), PAINT), finish(part(shellGeo(TAIL), C.shell), PAINT));
  for (const s of [-1, 1]) {
    // The team's color runs along its flank and up the tail.
    add(finish(part(flankGeo(FAIRING.slice(2, 8), s, 0.12, 0.5), team, false), PAINT));
    add(finish(part(flankGeo(TAIL.slice(0, 4), s, 0.05, 0.75), team, false), PAINT));
    add(finish(part(flankGeo(BELLY.slice(1, 4), s, 0.1, 0.55), C.pink, false), PAINT));
  }
  // The frame, and the engine showing between shell and belly pan.
  add(rbox(C.frame, 0.6, 0.34, 0.74, 0, 0.64, -0.02, 0.08));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) add(block(C.dark, 0.03, 0.03, 0.5, s * 0.315, 0.6 + k * 0.07, -0.05));
    // The swing arm to the back wheel, and the fat exhaust can high on each side of the tail.
    add(finish(limb(C.frame, 0.075, [s * 0.32, 0.56, -0.25], [s * 0.34, R, rear]), STEEL));
    add(finish(cyl(METAL, 0.11, 0.07, s * 0.35, R, rear, 0, 0, Math.PI / 2, false), STEEL));
    const can = (color: string, r: number, len: number, along: number, ink = true) => turn(cyl(color, r, len, s * 0.35, 0.86 + along * 0.34, -0.72 - along * 0.94, 0, 0, 0, ink), -1.22);
    add(finish(can("#7b8296", 0.135, 0.6, 0.24), STEEL), finish(can(C.dark, 0.15, 0.12, 0.56), STEEL), fine(finish(can("#ff8a3c", 0.1, 0.02, 0.625, false), LAMP)));
    add(finish(limb("#7b8296", 0.06, [s * 0.3, 0.62, -0.2], [s * 0.34, 0.86, -0.7], false), STEEL));
    // Gold forks.
    add(finish(limb(C.gold, 0.065, [s * 0.285, R, front], [s * 0.24, 1.12, 0.66]), STEEL));
    add(finish(cyl(METAL, 0.1, 0.09, s * 0.28, R, front, 0, 0, Math.PI / 2, false), STEEL));
    add(fine(finish(limb("#c8322f", 0.05, [s * 0.27, R + 0.16, front - 0.14], [s * 0.27, R + 0.02, front - 0.18], false), PAINT)));
  }
  // Fat tires on pink rims, a hugger over each.
  wheelAt(wheel(0, R, front, R, frontWide, C.pink, true));
  wheelAt(wheel(0, R, rear, R, rearWide, C.pink, true));
  const hugger = (z: number, w: number, from: number, to: number) => {
    const m = finish(part(huggerGeo(R + 0.035, w, from, to), team), PAINT);
    m.position.set(0, R, z);
    add(m);
  };
  hugger(front, frontWide * 0.86, 0.85, 2.5);
  hugger(rear, rearWide * 0.8, 1.0, 2.4);

  // The face: slanted eyes that are its headlights, a pink nose over a fanged intake, whiskers, and its ears.
  for (const s of [-1, 1]) {
    const eye = finish(ball(C.lime, 0.24, 0.15, 0.1, s * 0.215, 1.18, 1.22, false), LAMP);
    turn(eye, -0.5, s * 0.62, s * 0.42);
    const slit = turn(finish(ball(PUPIL, 0.045, 0.14, 0.06, s * 0.225, 1.183, 1.255, false), GLOSSY), -0.4, s * 0.62, s * 0.2);
    const brow = turn(rbox(C.dark, 0.3, 0.05, 0.1, s * 0.215, 1.265, 1.17, 0.02), -0.5, s * 0.62, s * 0.42);
    add(eye, slit, brow);
    // Ears of folded metal, pink inside.
    const ear = part(bladeGeo([[0, -0.2], [0, 0.16], [0.36, -0.06], [0.33, -0.12]], 0.13), C.shell);
    ear.position.set(s * 0.29, 1.34, 0.72);
    turn(ear, -0.2, 0, -s * 0.24);
    const inner = part(bladeGeo([[0.03, -0.1], [0.03, 0.1], [0.27, -0.05]], 0.16), C.pink, false);
    inner.position.copy(ear.position);
    inner.quaternion.copy(ear.quaternion);
    add(finish(ear, PAINT), inner);
    // Whiskers: three thin winglets a side.
    for (let k = 0; k < 3; k++) {
      const w = finish(rbox(k === 1 ? C.pink : WHITE, 0.32, 0.022, 0.07 - k * 0.01, s * (0.46 - k * 0.035), 1.13 - k * 0.06, 1.08 + k * 0.05, 0.01), PAINT);
      add(turn(w, 0, s * 0.55, s * (0.22 - k * 0.2)));
    }
    // Fangs either side of the intake.
    add(cone(C.fang, 0.045, 0.17, s * 0.1, 0.915, 1.27, Math.PI, 0, 0));
    // Claw marks slashed down the flank, and its paw print on the tank.
    for (let k = 0; k < 3; k++) add(fine(finish(part(clawGeo(FAIRING, s, 0.5 - k * 0.13, 0.34), C.lime, false), LAMP)));
    add(...pawPrint(C.pink, 0.11, s, 0.31, 1.2, 0.12, -0.3));
    // Bars, with a rubber grip each side.
    add(finish(limb(C.frame, 0.04, [s * 0.14, 1.36, 0.62], [s * (grip[0] - 0.08), grip[1], grip[2]], false), STEEL), finish(limb(TIRE, 0.055, [s * (grip[0] - 0.08), grip[1], grip[2]], [s * (grip[0] + 0.1), grip[1] - 0.01, grip[2] - 0.03]), RUBBER));
    add(...lamp("#ff3b5c", 0.055, s * 0.07, 1.34, -1.36, true));
  }
  add(finish(ball(C.pink, 0.15, 0.1, 0.1, 0, 1.1, 1.42, false), GLOSSY));
  add(rbox(C.dark, 0.3, 0.12, 0.2, 0, 0.98, 1.24, 0.05));
  // A smoked screen over the dials, and the seat.
  const screen = finish(ball("#3b3560", 0.5, 0.34, 0.6, 0, 1.4, 0.82), GLOSSY);
  add(turn(screen, 0.35));
  add(rbox(C.dark, 0.42, 0.1, 0.62, 0, 1.1, -0.45, 0.05));

  // The legs, tucked in against the tank: racing leathers, knee sliders and boots on the pegs.
  for (const s of [-1, 1]) {
    add(ball(team, 0.36, 0.36, 0.4, s * 0.17, hip[1] + 0.02, hip[2]));
    add(limb(team, 0.155, [s * 0.22, hip[1], hip[2] + 0.02], [s * 0.42, 1.02, 0.06]));
    add(finish(ball(WHITE, 0.24, 0.26, 0.2, s * 0.47, 1.01, 0.1), PAINT));
    add(limb(C.dark, 0.125, [s * 0.43, 0.98, 0.04], [s * 0.42, 0.6, -0.3]));
    add(limb(C.dark, 0.12, [s * 0.42, 0.54, -0.34], [s * 0.42, 0.5, -0.08]));
    add(fine(finish(limb(METAL, 0.035, [s * 0.3, 0.44, -0.2], [s * 0.52, 0.44, -0.2], false), STEEL)));
  }

  const joints = {} as Record<MotoPart, THREE.Group>;
  const joint = (name: MotoPart, on: THREE.Object3D, x: number, y: number, z: number, ...parts: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.name = `moto_${name}`;
    g.position.set(x, y, z);
    // Turned about its own upright first, then up and down.
    g.rotation.order = "YXZ";
    if (parts.length) g.add(...parts);
    on.add(g);
    return (joints[name] = g);
  };
  // The cat from the hips up, leaning over the tank: leathers in the team's color with a dark back, its spots across
  // the shoulders, and a speed hump.
  const rider = joint(
    "rider", body, hip[0], hip[1], hip[2],
    ball(team, 0.62, 0.6, 0.58, 0, 0.16, 0.02),
    turn(ball(team, 0.74, 0.7, 0.62, 0, 0.44, 0.1), 0.3),
    turn(ball(C.dark, 0.5, 0.62, 0.34, 0, 0.38, -0.12), 0.3),
    ball(PANTHER.mid, 0.38, 0.26, 0.3, 0, 0.6, 0.3),
    ...[-1, 1].map((s) => ball(team, 0.36, 0.34, 0.36, s * shoulder[0], shoulder[1], shoulder[2])),
  );
  for (const m of rider.children) if (m.userData.color === team) m.userData.soft = 0;
  // Its paw print on the back.
  for (const [x, y, d] of [[0, 0.33, 0.2], [-0.13, 0.5, 0.095], [-0.045, 0.56, 0.1], [0.045, 0.56, 0.1], [0.13, 0.5, 0.095]] as const) {
    rider.add(turn(flat(C.lime, d, d * 0.95, 0.06, x, y, -0.275 + (y - 0.38) * 0.3), 0.3));
  }
  // Its tail streams out behind over the seat, tipped in the team's color.
  joint(
    "tail", body, 0, hip[1] + 0.16, hip[2] - 0.24,
    limb(PANTHER.coat, 0.08, [0, 0, 0.05], [0, 0.06, -0.36]),
    limb(PANTHER.coat, 0.08, [0, 0.06, -0.36], [0, 0.3, -0.66]),
    limb(PANTHER.coat, 0.08, [0, 0.3, -0.66], [0, 0.6, -0.76]),
    limb(team, 0.105, [0, 0.62, -0.765], [0, 0.8, -0.74]),
  );
  for (const s of [-1, 1]) {
    // An arm along +z: a leather sleeve, elbow out, to a furry paw.
    const arm = joint(
      s > 0 ? "armL" : "armR", rider, s * shoulder[0], shoulder[1], shoulder[2],
      limb(team, 0.13, [0, 0, 0.02], [s * 0.07, -0.03, 0.34]),
      limb(team, 0.115, [s * 0.07, -0.03, 0.34], [s * 0.01, 0, 0.56]),
      finish(cyl(C.dark, 0.135, 0.09, s * 0.012, 0, 0.55, Math.PI / 2), 0),
      ball(PANTHER.coat, 0.27, 0.25, 0.27, 0, 0, reach),
      ...[-1, 0, 1].map((f) => ball(PANTHER.pale, 0.09, 0.1, 0.1, f * 0.075, -0.05, reach + 0.12)),
    );
    for (const m of arm.children) if (m.userData.color === team) m.userData.soft = 0;
    // The pistol in it: a chunky slide with a cat's ears for a back sight.
    joint(
      s > 0 ? "gunL" : "gunR", arm, 0, 0.04, reach + 0.02,
      finish(rbox("#343a4c", 0.15, 0.17, 0.56, 0, 0.13, 0.16, 0.035), PAINT),
      finish(rbox("#8d96aa", 0.1, 0.07, 0.6, 0, 0.13, 0.17, 0.02), STEEL),
      rbox(team, 0.16, 0.06, 0.3, 0, 0.17, 0.1, 0.02),
      turn(rbox(C.pink, 0.115, 0.26, 0.14, 0, -0.03, -0.02, 0.04), 0.22),
      cyl("#14121d", 0.05, 0.05, 0, 0.13, 0.46, Math.PI / 2, 0, 0, false),
      ...[-1, 1].map((e) => cone("#343a4c", 0.045, 0.1, e * 0.05, 0.255, -0.06, 0, 0, -e * 0.2)),
      finish(ball(C.lime, 0.05, 0.05, 0.05, 0, 0.225, 0.4, false), LAMP),
    );
  }
  joint("bomb", joints.armL, 0, 0.02, reach + 0.2, ...stickyBombParts(team));

  // What's under the wheels when they fold flat over water: a ring of light each.
  const glow = joint("glow", body, 0, 0, 0);
  const light = new THREE.MeshBasicMaterial({ color: C.lime, transparent: true, opacity: 0.8, depthWrite: false });
  const rings = mergeGeometries([front, rear].flatMap((z) => [
    new THREE.TorusGeometry(R * 0.72, 0.06, 6, 28).rotateX(Math.PI / 2).translate(0, 0, z),
    new THREE.CircleGeometry(R * 0.6, 24).rotateX(Math.PI / 2).translate(0, 0.02, z),
  ].map((g) => g.toNonIndexed())))!;
  const lit = new THREE.Mesh(rings, light);
  lit.userData.keep = true;
  glow.add(lit);

  // The head: sleek, with neat ears, two short tufts swept back off each cheek and sly brows.
  // At rest the cat leans on the bars.
  rider.rotation.x = 0.2;
  head.position.set(...neck).applyEuler(rider.rotation).add(rider.position);
  head.add(ball(PANTHER.coat, 0.76, 0.68, 0.72));
  head.add(ball(PANTHER.mid, 0.38, 0.26, 0.3, 0, -0.14, 0.3));
  head.add(ball("#ff8fb1", 0.12, 0.08, 0.08, 0, -0.06, 0.44, false));
  for (const s of [-1, 1]) {
    head.add(lock(PANTHER.coat, "#3c4288", 0.15, 0.036, [s * 0.22, 0.2, -0.02], [s * 0.35, 0.55, -0.05]));
    head.add(lock(PANTHER.pale, PANTHER.pale, 0.09, 0.04, [s * 0.235, 0.25, -0.1], [s * 0.3, 0.4, -0.08]));
    head.add(lock(PANTHER.ear, PANTHER.ear, 0.09, 0.03, [s * 0.235, 0.26, 0.055], [s * 0.32, 0.46, 0.01]));
    head.add(lock(PANTHER.coat, PANTHER.mid, 0.12, 0.05, [s * 0.26, -0.05, 0.0], [s * 0.46, -0.12, -0.14]));
    head.add(lock(PANTHER.coat, PANTHER.mid, 0.11, 0.05, [s * 0.23, -0.17, 0.04], [s * 0.4, -0.3, -0.08]));
  }
  setFace(head, { mouth: -0.13 });
  eyes(head, 0.17, 0.08, 0.31, 0.12, C.lime);
  blush(head, 0.28, -0.1, 0.3);
  for (const s of [-1, 1]) {
    const brow = rbox(PANTHER.mid, 0.2, 0.05, 0.06, s * 0.17, 0.22, 0.36, 0.02);
    brow.rotation.z = s * 0.3;
    head.add(brow);
  }
  head.add(ball(team, 0.78, 0.13, 0.75, 0, 0.17, -0.02));

  // Its paws on the grips.
  body.updateMatrixWorld(true);
  for (const s of [1, -1]) {
    const arm = s > 0 ? joints.armL : joints.armR;
    const to = rider.worldToLocal(body.localToWorld(new THREE.Vector3(s * grip[0], grip[1] + 0.06, grip[2]))).sub(arm.position);
    arm.rotation.set(-Math.atan2(to.y, Math.hypot(to.x, to.z)), Math.atan2(to.x, to.z), 0);
  }
  return joints;
}

const built = new Map<string, AnimalRig>();

/**
 * An animal for a team. The first of each kind is built and baked; the rest
 * are copies sharing its geometry, so a 64 a side match loads fast.
 */
export function buildAnimal(id: string, team: string): AnimalRig {
  const master = prepareAnimal(id, team);
  const root = master.root.clone(true);
  const find = (name: string) => root.getObjectByName(name)!;
  const count = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => find(`${prefix}${i}`));
  const body = find("body") as THREE.Group;
  return {
    face: root.getObjectByName("face") as THREE.Mesh | undefined,
    fur: linkFur(root),
    root,
    body,
    // One crowd shape per kind and team, shared by every copy.
    far: master.far,
    size: master.size,
    tint: master.tint,
    head: find("head") as THREE.Group,
    wings: count("wing", master.wings.length),
    wheels: count("wheel", master.wheels.length),
    rotors: master.rotors?.length ? count("rotor", master.rotors.length) : undefined,
    tailRotor: master.tailRotor ? find("tailRotor") : undefined,
    mech: master.mech ? (Object.fromEntries(MECH_PARTS.map((n) => [n, find(`mech_${n}`)])) as AnimalRig["mech"]) : undefined,
    sled: master.sled ? (Object.fromEntries(SLED_PARTS.map((n) => [n, find(`sled_${n}`)])) as AnimalRig["sled"]) : undefined,
    moto: master.moto ? (Object.fromEntries(MOTO_PARTS.map((n) => [n, find(`moto_${n}`)])) as AnimalRig["moto"]) : undefined,
    props: master.props?.length ? count("prop", master.props.length) : undefined,
    doors: master.doors?.length ? count("door", master.doors.length) : undefined,
    talons: master.talons?.length ? count("talon", master.talons.length) : undefined,
    turret: master.turret ? find("turret") : undefined,
    gun: master.gun ? find("gun") : undefined,
    closeGun: master.closeGun ? find("closeGun") : undefined,
    blade: master.blade ? find("blade") : undefined,
    bladeTop: master.bladeTop ? find("bladeTop") : undefined,
    bladeWings: master.bladeWings?.length ? count("bladeWing", master.bladeWings.length) : undefined,
    treads: master.treads?.length ? count("tread", master.treads.length) : undefined,
    exhaust: master.exhaust ? find("exhaust") : undefined,
    ship: master.ship ? (Object.fromEntries(SHIP_BITS.map((n) => [n, find(`ship_${n}`)])) as AnimalRig["ship"]) : undefined,
    semi: master.semi ? (Object.fromEntries(SEMI_BITS.map((n) => [n, find(`semi_${n}`)])) as AnimalRig["semi"]) : undefined,
    axles: master.axles?.length ? count("axle", master.axles.length) : undefined,
    style: master.style,
    flagMount: find("flagMount"),
  };
}

/**
 * Builds and bakes the first of a kind for a team, if it isn't yet, without making a copy: the idle-time preload
 * (see preload.ts) calls it so a match's first animals of each kind are ready when it starts.
 */
export function prepareAnimal(id: string, team: string): AnimalRig {
  return drain(prepareSteps(id, team));
}

/** The same, in steps that can be spread out (see slices.ts): one rider is up to a tenth of a second's work on a phone. */
export function* prepareSteps(id: string, team: string): Steps<AnimalRig> {
  const key = `${id}|${team}`;
  const have = built.get(key);
  if (have) return have;
  const made = yield* makeAnimal(id, team);
  // Somebody else may have needed it, and built it in one go, while these steps were being spread out.
  const master = built.get(key) ?? made;
  built.set(key, master);
  return master;
}

/** Runs the baking steps of one animal with its own plush setup in place, so two built by turns never mix. */
function* asPlush(own: Plush, steps: Steps<void>): Steps<void> {
  for (;;) {
    plush = own;
    try {
      if (steps.next().done) return;
    } finally {
      plush = null;
    }
    yield;
  }
}

function* makeAnimal(id: string, team: string): Steps<AnimalRig> {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  root.add(body);
  body.add(head);
  const wings: THREE.Object3D[] = [];
  const wheels: THREE.Object3D[] = [];
  const rotors: THREE.Object3D[] = [];
  let tailRotor: THREE.Group | undefined;
  const props: THREE.Group[] = [];
  const doors: THREE.Group[] = [];
  const talons: THREE.Group[] = [];
  const flagMount = new THREE.Object3D();
  let mech: Record<MechPart, THREE.Group> | undefined;
  let moto: Record<MotoPart, THREE.Group> | undefined;
  let sled: Record<SledPart, THREE.Group> | undefined;
  let turret: THREE.Group | undefined;
  let gun: THREE.Group | undefined;
  let closeGun: THREE.Group | undefined;
  let blade: THREE.Group | undefined;
  let bladeTop: THREE.Group | undefined;
  const bladeWings: THREE.Group[] = [];
  const treads: THREE.Group[] = [];
  const exhaust = new THREE.Object3D();
  let ship: Record<ShipBit, THREE.Group> | undefined;
  let semi: Record<SemiBit, THREE.Group> | undefined;
  const axles: THREE.Group[] = [];
  let style: AnimalRig["style"] = "ride";
  const add = (...m: THREE.Object3D[]) => body.add(...m);
  const flap = (x: number, y: number, z: number, ...parts: THREE.Object3D[]) => {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.add(...parts);
    body.add(p);
    wings.push(p);
    return p;
  };
  const wheelAt = (w: THREE.Group) => {
    body.add(w);
    wheels.push(w);
  };

  switch (id) {
    case "lion": {
      // Quad bike.
      const RED = "#dc3044";
      const frame: Slice[] = [
        { z: 1.12, belly: 0.2, wide: 0.27, deck: 0.18, low: 0.52, line: 0.62, top: 0.7 },
        { z: 0.98, belly: 0.3, wide: 0.38, deck: 0.27, low: 0.48, line: 0.66, top: 0.8, crown: 0.04 },
        { z: 0.55, belly: 0.4, wide: 0.48, deck: 0.34, low: 0.46, line: 0.7, top: 0.88, crown: 0.05 },
        { z: 0.1, belly: 0.4, wide: 0.48, deck: 0.34, low: 0.46, line: 0.7, top: 0.86, crown: 0.03 },
        { z: -0.6, belly: 0.4, wide: 0.48, deck: 0.36, low: 0.46, line: 0.7, top: 0.86 },
        { z: -0.98, belly: 0.32, wide: 0.42, deck: 0.32, low: 0.54, line: 0.74, top: 0.9 },
      ];
      add(finish(part(hull(frame), RED), PAINT));
      add(finish(part(band(frame, 0.13, 0.012), team, false), PAINT));
      add(plate(CHASSIS, 0.86, 0.26, 1.8, 0, 0.42, 0));
      for (const [x, z] of [[-0.86, 0.7], [0.86, 0.7], [-0.86, -0.7], [0.86, -0.7]] as const) {
        add(...fender(RED, x, 0.42, z, 0.47, 0.44, 0.62));
        add(...suspension(x, 0.4, z, 0.34, 0.48, "#ffd166"));
        wheelAt(wheel(x, 0.4, z, 0.4, 0.34));
      }
      add(rbox(TIRE, 0.7, 0.16, 0.7, 0, 0.92, -0.3, 0.07));
      for (const s of [-1, 1]) {
        add(...lamp("#fff1c4", 0.1, s * 0.3, 0.8, 1.04), ...lamp("#ff3b3b", 0.06, s * 0.28, 0.76, -1.0, true));
        // Footrests between the wheels.
        add(fine(finish(limb(DARK_STEEL, 0.045, [s * 0.4, 0.44, 0.02], [s * 0.74, 0.44, 0.02], false), STEEL)));
      }
      // At the back, a grille over a bent bumper, and an exhaust to one side.
      add(...grille(0.15, 0.05, 0.76, -0.988, -1, 3, true));
      add(finish(part(cord(bent([[-0.38, 0.47, -0.84], [-0.34, 0.47, -1.08], [0.34, 0.47, -1.08], [0.38, 0.47, -0.84]], [0, 1, 0], 0.06), 0.036, 8), DARK_STEEL), STEEL));
      add(tailpipe(-0.18, 0.56, -0.93, 0.055, 0.24));
      // A bull bar up the nose: a bent hoop with a bar across it.
      add(finish(part(cord(bent([[-0.17, 0.42, 1.12], [-0.23, 0.76, 1.24], [0.23, 0.76, 1.24], [0.17, 0.42, 1.12]], [0, -0.33, 1], 0.06), 0.036, 8), DARK_STEEL), STEEL));
      add(fine(finish(part(cord(bent([[-0.3, 0.54, 1.18], [0.3, 0.54, 1.18]], [0, 1, 0]), 0.03, 7), DARK_STEEL, false), STEEL)));
      add(...handlebar(RED));
      // The lion: a round, chubby body and belly; short fat arms, each a shoulder, a thick upper arm and a forearm
      // that narrows to the wrist, ending in a padded paw wrapped round the grip with three plump fingers curled over
      // the bar; stubby legs with feet; a tufted tail.
      add(ball("#f2b33d", 1.02, 1.0, 0.9, 0, 1.4, -0.15));
      add(ball("#ffe3a3", 0.68, 0.66, 0.34, 0, 1.33, 0.22));
      for (const s of [-1, 1]) {
        add(ball("#f2b33d", 0.38, 0.38, 0.38, s * 0.4, 1.6, -0.02));
        add(limb("#f2b33d", 0.17, [s * 0.42, 1.58, 0], [s * 0.46, 1.4, 0.32]));
        add(limb("#f2b33d", 0.13, [s * 0.46, 1.4, 0.32], [s * 0.45, 1.33, 0.6]));
        add(ball("#ffe3a3", 0.3, 0.26, 0.3, s * 0.45, 1.31, 0.7));
        for (let f = -1; f <= 1; f++) add(ball("#ffe3a3", 0.1, 0.1, 0.11, s * 0.45 + f * 0.085, 1.4, 0.8));
        add(limb("#f2b33d", 0.17, [s * 0.3, 1.05, 0], [s * 0.5, 0.95, 0.35]));
        add(ball("#ffe3a3", 0.26, 0.18, 0.3, s * 0.52, 0.9, 0.42));
      }
      add(limb("#f2b33d", 0.06, [0, 1.15, -0.55], [0, 1.55, -1.0]));
      add(lock(MANE_ROOT, MANE_TIP, 0.14, 0.055, [0, 1.56, -1.0], [0, 1.79, -1.17]));
      // The head sits up clear of the shoulders, so the chest, shoulders and scarf read under it.
      head.position.set(0, 2.14, 0.05);
      mane(head);
      head.add(ball("#f2b33d", 0.82, 0.76, 0.72, 0, 0, 0.16));
      head.add(ball("#ffe3a3", 0.46, 0.32, 0.32, 0, -0.15, 0.48));
      head.add(ball("#7a3d2a", 0.17, 0.12, 0.1, 0, -0.06, 0.63, false));
      // Round ears standing in front of the mane, so the head's outline reads.
      for (const s of [-1, 1]) head.add(ball("#f2b33d", 0.28, 0.28, 0.18, s * 0.35, 0.36, 0.34));
      setFace(head, { mouth: -0.155 });
      eyes(head, 0.18, 0.1, 0.46);
      blush(head, 0.3, -0.1, 0.44);
      scarf(body, team, 1.72, 0.0, 0.88, 0.78);
      flagMount.position.set(0, 1.7, -0.7);
      break;
    }
    case "penguin": {
      sled = buildSled(team, body, head, wheelAt);
      flagMount.position.set(0, 1.1, -1.42);
      break;
    }
    case "croc": {
      // Two water skis, long snout forward.
      for (const x of [-0.36, 0.36]) {
        add(rbox("#ffd166", 0.28, 0.1, 2.7, x, 0.08, 0.0, 0.04));
        add(ball("#ffd166", 0.28, 0.18, 0.4, x, 0.16, 1.35));
        add(rbox(team, 0.08, 0.03, 2.4, x, 0.14, 0, 0.01));
      }
      add(ball("#4f9d5a", 0.95, 0.9, 1.3, 0, 0.85, -0.1));
      add(ball("#a6d98a", 0.66, 0.72, 0.42, 0, 0.8, 0.38));
      // A dark back with a row of pale scutes, running on down the tail.
      add(ball("#1f5a34", 0.5, 0.74, 1.16, 0, 0.98, -0.26));
      for (const up of [1.35, 0.85, 0.35]) add(cone("#d8dd7a", 0.15, 0.32, 0, 0.94 + Math.sin(up) * 0.46, -0.2 - Math.cos(up) * 0.7, up - Math.PI / 2));
      for (let k = 0; k < 3; k++) add(cone("#d8dd7a", 0.13 - k * 0.015, 0.25, 0, 0.74 - k * 0.1, -0.88 - k * 0.26, -0.35));
      add(limb("#4f9d5a", 0.2, [0, 0.62, -0.65], [0, 0.32, -1.45]));
      add(ball("#4f9d5a", 0.22, 0.22, 0.3, 0, 0.3, -1.55));
      for (const s of [-1, 1]) add(ball("#4f9d5a", 0.3, 0.3, 0.42, s * 0.3, 0.32, 0.1));
      // Arms with a ski pole in each hand, planted out to the sides so both show from the front.
      for (const s of [-1, 1]) {
        flap(
          s * 0.44,
          1.05,
          0.25,
          limb("#4f9d5a", 0.11, [0, 0, 0], [s * 0.12, -0.4, 0.15]),
          ball("#4f9d5a", 0.22, 0.2, 0.22, s * 0.13, -0.42, 0.17),
          limb(TIRE, 0.05, [s * 0.15, -0.26, 0.2], [s * 0.18, -0.5, 0.15]),
          limb(METAL, 0.035, [s * 0.16, -0.4, 0.17], [s * 0.74, -0.98, 0.0]),
          ball(TIRE, 0.16, 0.05, 0.16, s * 0.7, -0.9, 0.0),
        );
      }
      head.position.set(0, 1.45, 0.32);
      head.add(ball("#4f9d5a", 0.82, 0.62, 0.78));
      head.add(ball("#4f9d5a", 0.62, 0.3, 1.0, 0, -0.12, 0.55));
      head.add(ball("#a6d98a", 0.56, 0.18, 0.86, 0, -0.27, 0.5));
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) head.add(cone(WHITE, 0.035, 0.09, s * 0.22, -0.19, 0.4 + k * 0.17, 0, 0, 0, false));
        head.add(ball("#2a5a33", 0.06, 0.05, 0.05, s * 0.09, -0.02, 1.02, false));
        head.add(ball("#4f9d5a", 0.3, 0.3, 0.3, s * 0.2, 0.24, 0.12));
      }
      eyes(head, 0.2, 0.3, 0.24, 0.11);
      blush(head, 0.28, 0.04, 0.33);
      head.add(ball(team, 0.84, 0.15, 0.8, 0, 0.1, -0.02));
      flagMount.position.set(0, 1.6, -0.6);
      style = "swim";
      break;
    }
    case "bird": {
      // A war semi, front to back: a spiked V of a ram plate for a bash grill, a machine gun over each front wheel, a
      // long armored hood with a blower sticking out of it, a cab with a visor and a row of amber lights and the duck
      // up through its roof, two tall chrome stacks, and behind a gap a short armored trailer, which swings round
      // after the truck, with a rocket standing in its tube and a spare wheel on the back.
      const BODY = "#5b6272";
      const PLATE = "#3b3f4c";
      const EDGE = "#7c8495";
      const HAZARD = "#ffc23a";
      const RUST = "#a2592f";
      const DUCK = "#ffcf56";
      const WING = "#f2b33d";
      const BILL = "#ff9f1c";
      const trailer = new THREE.Group();
      trailer.position.set(0, 0, SEMI_HITCH);
      /** Onto the trailer, given where on the whole truck. */
      const tow = (...ms: THREE.Object3D[]) => {
        for (const m of ms) {
          m.position.z -= SEMI_HITCH;
          trailer.add(m);
        }
      };

      // Three axles, each both of its wheels as one draw, spinning together; empty wheels mark where each one meets the
      // ground, for the spray and tracks it leaves (see spray.ts).
      const axle = (z: number, x: number, r: number, w: number, towed = false) => {
        const g = new THREE.Group();
        g.position.set(0, r, z);
        for (const s of [-1, 1]) {
          for (const m of [...wheel(s * x, 0, 0, r, w, METAL).children] as THREE.Mesh[]) {
            m.position.x += s * x;
            g.add(lit(m));
          }
          // A spike on each hub.
          g.add(lit(fine(finish(cone(DARK_STEEL, r * 0.2, 0.2, s * (x + w / 2 + 0.1), 0, 0, 0, 0, (-s * Math.PI) / 2, false), STEEL))));
          const mark = new THREE.Group();
          mark.position.set(s * x, r, z);
          mark.userData.radius = r;
          mark.userData.tread = w;
          wheelAt(mark);
        }
        if (towed) tow(g);
        else add(g);
        axles.push(g);
      };
      axle(1.2, 0.7, 0.42, 0.32);
      axle(-0.72, 0.68, 0.42, 0.42);
      axle(-1.86, 0.68, 0.42, 0.42, true);

      // The frame, and steps and a strapped-down fuel tank along each side.
      add(rbox(CHASSIS, 0.8, 0.24, 2.9, 0, 0.58, 0.2, 0.05));
      for (const s of [-1, 1]) {
        add(finish(rbox(DARK_STEEL, 0.26, 0.09, 0.98, s * 0.62, 0.44, 0.22, 0.03), STEEL));
        add(finish(cyl(METAL, 0.19, 0.74, s * 0.62, 0.68, 0.22, Math.PI / 2), STEEL));
        for (const z of [0.0, 0.44]) add(fine(cyl(PLATE, 0.2, 0.06, s * 0.62, 0.68, z, Math.PI / 2, 0, 0, false)));
        add(...fender(BODY, s * 0.7, 0.42, 1.2, 0.5, 0.5, 0.44));
        // Quarter fenders over the drive wheels.
        add(...fender(PLATE, s * 0.68, 0.42, -0.72, 0.52, 0.46, 0.46, 0.7, 2.45));
      }

      // The hood, narrowing toward the top, with a tall chrome-framed grille, louvers down each side and a team stripe.
      add(finish(plate(BODY, 1.02, 0.76, 1.12, 0, 1.06, 1.08, 0.84, 0.95), PAINT));
      add(finish(rbox(METAL, 0.84, 0.66, 0.08, 0, 1.06, 1.63, 0.05), STEEL), rbox(PLATE, 0.72, 0.54, 0.05, 0, 1.06, 1.665, 0.03));
      for (let k = -3; k <= 3; k++) add(block(METAL, 0.045, 0.5, 0.03, k * 0.1, 1.06, 1.7));
      for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const slat = block(PLATE, 0.03, 0.3, 0.09, s * 0.49, 1.08, 0.8 + k * 0.16);
          slat.rotation.z = s * 0.12;
          add(slat);
        }
        add(rbox(team, 0.13, 0.03, 1.0, s * 0.29, 1.45, 1.08, 0.01));
        add(...lamp("#fff1c4", 0.1, s * 0.36, 1.4, 1.62));
      }
      // The blower: a chrome box with a scoop, and pulleys in front.
      add(finish(rbox(METAL, 0.32, 0.18, 0.42, 0, 1.52, 1.06, 0.04), STEEL));
      add(finish(plate(PLATE, 0.36, 0.16, 0.34, 0, 1.67, 1.08, 1.15, 0.8, 0.06), 0));
      add(fine(cyl("#14121d", 0.05, 0.04, -0.08, 1.69, 1.26, Math.PI / 2, 0, 0, false)), fine(cyl("#14121d", 0.05, 0.04, 0.08, 1.69, 1.26, Math.PI / 2, 0, 0, false)));
      add(fine(finish(cyl(DARK_STEEL, 0.09, 0.05, 0, 1.5, 1.3, Math.PI / 2, 0, 0, false), STEEL)));

      // The cab: doors with riveted plates, a windshield under a visor, amber lights along the roof's edge, open windows
      // and a hatch the size of a duck.
      add(finish(rbox(BODY, 1.32, 0.8, 1.02, 0, 1.08, 0.04, 0.08), PAINT));
      add(finish(rbox(BODY, 1.26, 0.86, 0.16, 0, 1.64, -0.42, 0.06), PAINT));
      for (const s of [-1, 1]) {
        add(plate(PLATE, 0.08, 0.52, 0.8, s * 0.67, 1.06, 0.04, 1, 0.86));
        add(rbox(team, 0.1, 0.13, 0.84, s * 0.665, 1.4, 0.04, 0.02));
        for (const [y, z] of [[0.9, -0.26], [0.9, 0.34], [1.22, -0.24], [1.22, 0.32]] as const) add(fine(finish(ball(METAL, 0.05, 0.06, 0.06, s * 0.72, y, z, false), STEEL)));
        add(limb(BODY, 0.055, [s * 0.58, 1.46, 0.52], [s * 0.54, 2.0, 0.36]));
        add(rbox(BODY, 0.16, 0.12, 0.86, s * 0.53, 2.02, -0.02, 0.05));
        add(fine(limb(DARK_STEEL, 0.02, [s * 0.62, 1.7, 0.5], [s * 0.86, 1.72, 0.54], false)));
        add(finish(rbox(METAL, 0.06, 0.34, 0.15, s * 0.89, 1.7, 0.54, 0.03), STEEL));
      }
      const glass = rbox("#8fd0e8", 1.06, 0.48, 0.05, 0, 1.72, 0.45, 0.02);
      glass.rotation.x = -0.28;
      add(glass);
      add(fine(rod(PLATE, 0.03, [0, 1.5, 0.54], [0, 1.94, 0.42])));
      const visor = rbox(PLATE, 1.24, 0.07, 0.34, 0, 1.99, 0.54, 0.03);
      visor.rotation.x = 0.3;
      add(visor, rbox(BODY, 1.2, 0.12, 0.2, 0, 2.03, 0.36, 0.05));
      for (const x of [-0.46, -0.23, 0, 0.23, 0.46]) add(finish(ball("#ffa62b", 0.11, 0.1, 0.12, x, 2.12, 0.4, false), LAMP));

      // The stacks, cut off at a slant, with heat shields.
      for (const s of [-1, 1]) {
        add(finish(cyl(METAL, 0.08, 1.9, s * 0.6, 1.72, -0.62), STEEL));
        add(finish(cyl(DARK_STEEL, 0.11, 0.86, s * 0.6, 1.5, -0.62), STEEL));
        add(finish(cyl(METAL, 0.09, 0.18, s * 0.6, 2.7, -0.65, -0.4), STEEL), fine(cyl("#14121d", 0.065, 0.03, s * 0.6, 2.78, -0.69, -0.4, 0, 0, false)));
      }
      exhaust.position.set(0.6, 2.84, -0.69);
      // The hitch, and the hoses to the trailer, red and yellow.
      add(finish(cyl(DARK_STEEL, 0.36, 0.08, 0, 0.78, SEMI_HITCH), STEEL));
      for (const s of [-1, 1]) add(fine(limb(s < 0 ? "#e8455b" : HAZARD, 0.025, [s * 0.16, 1.5, -0.5], [s * 0.2, 1.12, -0.86], false)), fine(limb(s < 0 ? "#e8455b" : HAZARD, 0.025, [s * 0.2, 1.12, -0.86], [s * 0.16, 1.24, -1.12], false)));

      // The trailer: a low armored box with rust-colored plates, a team band round its top and spikes along its sides.
      tow(rbox(CHASSIS, 0.7, 0.16, 1.9, 0, 0.8, -1.5, 0.04));
      tow(rbox(PLATE, 1.4, 0.6, 1.36, 0, 1.12, -1.84, 0.06));
      tow(rbox(team, 1.46, 0.15, 1.42, 0, 1.38, -1.84, 0.04));
      for (const s of [-1, 1]) {
        for (const [z, c] of [[-1.5, BODY], [-2.17, RUST]] as const) {
          tow(plate(c, 0.08, 0.4, 0.6, s * 0.72, 1.08, z, 1, 0.92));
          for (const [dy, dz] of [[-0.12, -0.21], [-0.12, 0.21], [0.1, -0.21], [0.1, 0.21]] as const) tow(fine(finish(ball(METAL, 0.05, 0.05, 0.05, s * 0.77, 1.08 + dy, z + dz, false), STEEL)));
        }
        for (const z of [-1.34, -1.68, -2.02, -2.36]) tow(finish(cone(METAL, 0.05, 0.22, s * 0.82, 1.38, z, 0, 0, (-s * Math.PI) / 2), STEEL));
        tow(...lamp("#ff3b3b", 0.07, s * 0.52, 0.96, -2.55, true));
        // The landing legs behind the hitch, folded up.
        tow(fine(rod(DARK_STEEL, 0.05, [s * 0.5, 0.84, -1.22], [s * 0.5, 0.5, -1.22])), fine(cyl(DARK_STEEL, 0.1, 0.04, s * 0.5, 0.47, -1.22)));
        // Mud flaps, striped like a hazard sign.
        tow(rbox(TIRE, 0.42, 0.38, 0.04, s * 0.66, 0.42, -2.42, 0.02));
        for (const k of [-1, 0, 1]) {
          const stripe = block(HAZARD, 0.07, 0.32, 0.02, s * 0.66 + k * 0.13, 0.43, -2.45);
          stripe.rotation.z = 0.5;
          tow(stripe);
        }
      }
      // The rocket's tube, ringed in yellow, with braces; and an ammo crate and a drum strapped down behind it.
      const T = -1.5;
      tow(finish(cyl(DARK_STEEL, 0.31, 0.34, 0, 1.58, T), STEEL), cyl(HAZARD, 0.325, 0.09, 0, 1.72, T), cyl("#14121d", 0.26, 0.02, 0, 1.765, T, 0, 0, 0, false));
      for (const a of [0.8, 2.35, 3.95, 5.5]) tow(fine(rod(PLATE, 0.04, [Math.sin(a) * 0.3, 1.66, T + Math.cos(a) * 0.3], [Math.sin(a) * 0.52, 1.44, T + Math.cos(a) * 0.44])));
      tow(rbox(RUST, 0.52, 0.28, 0.38, -0.36, 1.58, -2.24, 0.04), fine(rbox(HAZARD, 0.54, 0.05, 0.4, -0.36, 1.62, -2.24, 0.02)));
      tow(finish(cyl(BODY, 0.19, 0.5, 0.36, 1.63, -2.22, 0, 0, Math.PI / 2), PAINT));
      for (const x of [0.22, 0.5]) tow(fine(cyl(EDGE, 0.2, 0.04, x, 1.63, -2.22, 0, 0, Math.PI / 2, false)));
      // The spare, hung on the back.
      for (const m of [...wheel(0.0001, 0, 0, 0.31, 0.2, METAL).children] as THREE.Mesh[]) {
        m.position.applyAxisAngle(UP, Math.PI / 2);
        m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2));
        m.position.add(new THREE.Vector3(0, 1.08, -2.6));
        tow(lit(m));
      }

      // The bash grill: two thick plates in a V, hazard-striped along the bottom, spikes, a bar across the top. It
      // punches out as the truck bashes (main.ts).
      const grill = new THREE.Group();
      grill.position.set(0, 0, 1.8);
      for (const s of [-1, 1]) {
        const wing = plate(EDGE, 0.98, 0.8, 0.14, s * 0.43, 0.7, 0.08, 1, 1, -0.1);
        wing.rotation.y = s * 0.4;
        finish(wing, STEEL);
        const lip = finish(rbox(PLATE, 1.0, 0.12, 0.2, s * 0.43, 0.3, 0.11, 0.03), 0);
        lip.rotation.y = s * 0.4;
        grill.add(wing, lip);
        for (let k = 0; k < 3; k++) {
          const x = 0.16 + k * 0.27;
          const band = block(HAZARD, 0.1, 0.3, 0.02, s * x, 0.52, 0.32 - x * 0.42);
          band.rotation.set(0, s * 0.4, 0.55);
          grill.add(band);
        }
        for (const [x, y] of [[0.3, 0.88], [0.7, 0.88], [0.5, 0.62]] as const) grill.add(finish(cone(METAL, 0.08, 0.34, s * x, y, 0.38 - x * 0.42, Math.PI / 2, 0, -s * 0.2), STEEL));
        grill.add(finish(limb(DARK_STEEL, 0.05, [s * 0.04, 1.14, 0.2], [s * 0.86, 1.14, -0.13]), STEEL));
        for (const x of [0.2, 0.5, 0.8]) grill.add(fine(finish(limb(DARK_STEEL, 0.03, [s * x, 1.14, 0.16 - x * 0.36], [s * x, 0.94, 0.2 - x * 0.42], false), STEEL)));
        // The arms it slides on.
        grill.add(finish(limb(DARK_STEEL, 0.07, [s * 0.34, 0.56, -0.62], [s * 0.34, 0.6, 0.04]), STEEL));
      }
      grill.add(finish(cone(METAL, 0.11, 0.46, 0, 0.74, 0.5, Math.PI / 2), STEEL));

      // The two machine guns, side by side over the front wheels, with their ammo boxes; they kick back as they fire.
      const guns = new THREE.Group();
      guns.position.set(0, 1.24, 1.26);
      for (const s of [-1, 1]) {
        add(cyl(PLATE, 0.09, 0.26, s * 0.7, 1.06, 1.18));
        guns.add(rbox(PLATE, 0.22, 0.22, 0.52, s * 0.7, 0.02, -0.04, 0.04));
        guns.add(finish(cyl(DARK_STEEL, 0.085, 0.44, s * 0.7, 0.03, 0.4, Math.PI / 2), STEEL));
        guns.add(finish(limb("#2f3340", 0.048, [s * 0.7, 0.03, 0.5], [s * 0.7, 0.03, 0.92]), STEEL));
        guns.add(finish(cyl("#2f3340", 0.072, 0.12, s * 0.7, 0.03, 0.98, Math.PI / 2), STEEL));
        guns.add(rbox(team, 0.13, 0.2, 0.28, s * 0.88, 0.0, -0.06, 0.03));
        for (let k = 0; k < 3; k++) guns.add(block(HAZARD, 0.05, 0.05, 0.05, s * 0.8, 0.12 + (k === 1 ? 0.03 : 0), -0.12 + k * 0.07));
      }

      // The rocket standing in its tube (main.ts hides it while the next one loads).
      const missile = new THREE.Group();
      missile.position.set(0, 1.72, T - SEMI_HITCH);
      missile.add(cyl(WHITE, 0.2, 0.5, 0, 0.12, 0), cyl("#e8455b", 0.21, 0.08, 0, 0.26, 0), cone("#e8455b", 0.2, 0.36, 0, 0.55, 0));
      for (let k = 0; k < 4; k++) {
        const fin = rbox("#e8455b", 0.04, 0.2, 0.16, 0, -0.04, 0, 0.015);
        fin.position.add(new THREE.Vector3(Math.sin((k * Math.PI) / 2) * 0.23, 0, Math.cos((k * Math.PI) / 2) * 0.23));
        fin.rotation.y = (k * Math.PI) / 2;
        missile.add(fin);
      }
      semi = { grill, guns, trailer, rocket: missile };
      for (const [name, g] of Object.entries(semi)) {
        g.name = `semi_${name}`;
        (g === missile ? trailer : body).add(g);
      }

      // The duck: a plump yellow body in the cab, wings on a big wheel, and a trucker's cap in its team's color.
      add(ball(DUCK, 0.84, 0.86, 0.74, 0, 1.7, -0.06));
      add(ball("#fff0b3", 0.54, 0.56, 0.32, 0, 1.66, 0.18));
      add(ring(TIRE, 0.25, 0, 1.66, 0.3, 1.05, true));
      for (const s of [-1, 1]) {
        add(ball(WING, 0.2, 0.44, 0.42, s * 0.42, 1.74, -0.06));
        add(limb(WING, 0.1, [s * 0.42, 1.72, 0.02], [s * 0.3, 1.7, 0.24]));
        add(ball(WING, 0.2, 0.18, 0.2, s * 0.25, 1.72, 0.28));
      }
      head.position.set(0, 2.36, 0.02);
      head.add(ball(DUCK, 0.84, 0.78, 0.78));
      // A broad flat bill, the lower half a shade darker.
      head.add(ball(BILL, 0.54, 0.12, 0.48, 0, -0.07, 0.5));
      head.add(ball(BILL, 0.3, 0.18, 0.26, 0, -0.01, 0.38));
      head.add(ball("#e8820f", 0.44, 0.09, 0.36, 0, -0.155, 0.46));
      for (const s of [-1, 1]) head.add(ball("#8a4a10", 0.035, 0.03, 0.05, s * 0.07, 0.005, 0.56, false));
      setFace(head, { mouth: -0.2 });
      eyes(head, 0.2, 0.09, 0.33, 0.13);
      blush(head, 0.31, -0.1, 0.28);
      head.add(ball(team, 0.9, 0.5, 0.88, 0, 0.23, -0.05));
      head.add(ball(WHITE, 0.52, 0.36, 0.24, 0, 0.35, 0.27));
      const brim = ball(team, 0.64, 0.07, 0.5, 0, 0.31, 0.5);
      brim.rotation.x = -0.18;
      head.add(brim);
      head.add(ball(HAZARD, 0.17, 0.15, 0.05, 0, 0.42, 0.38, false));
      head.add(ball(WHITE, 0.09, 0.07, 0.09, 0, 0.49, -0.05, false));
      flagMount.position.set(0, 1.75, -2.2 - SEMI_HITCH);
      trailer.add(flagMount);
      break;
    }
    case "eagle": {
      // A stealth bomber that is an eagle: a flying wing in charcoal whose back edge is rows of feathers, with a white
      // tail, long black fingers at the wingtips, gold talons under its belly, and the eagle's own white head for a
      // nose, scowling, with a hooked beak. Its mini gun spins under the beak and its bay doors open under the wing.
      const HULL = "#3c424e";
      const HULL_PALE = "#565e6d";
      const HULL_DARK = "#272b34";
      const QUILL = "#1b1e26";
      const VOID = "#0f1117";
      const SNOW = "#fbf7ec";
      const SNOW_DIM = "#d9d6d0";
      const GOLD = "#ffb627";
      const GOLD_DARK = "#d8841a";
      const up: V3 = [0, 1, 0];

      // The body: a smooth hump down the middle of the wing, with an engine bulge either side of it.
      add(part(hullGeo([[-1.45, 0.06, 0.03, 1.0], [-1.15, 0.3, 0.1, 1.02], [-0.5, 0.48, 0.22, 1.05], [0.15, 0.54, 0.31, 1.06], [0.7, 0.48, 0.31, 1.06], [1.05, 0.36, 0.26, 1.08], [1.3, 0.24, 0.19, 1.12]]), HULL));
      for (const s of [-1, 1]) {
        const x = s * 0.72;
        add(part(hullGeo([[-0.95, 0.12, 0.03, 1.08], [-0.55, 0.2, 0.1, 1.11], [0.05, 0.23, 0.15, 1.14], [0.42, 0.22, 0.13, 1.14]]).translate(x, 0, 0), HULL_PALE));
        // Its intake: a dark mouth under a toothed lip.
        add(rbox(VOID, 0.36, 0.13, 0.08, x, 1.15, 0.43, 0.03));
        for (const k of [-1, 0, 1]) add(cone(HULL_PALE, 0.065, 0.1, x + k * 0.12, 1.2, 0.47, Math.PI * 0.85, 0, 0, false));
        // The exhaust: a flat slot glowing over the feathers.
        add(rbox(VOID, 0.34, 0.05, 0.2, x, 1.135, -0.82, 0.02));
        add(flat("#ff7a2a", 0.24, 0.03, 0.12, x, 1.155, -0.86));
      }
      // The cockpit glass behind the head, and a spine back from it.
      add(ball("#10151f", 0.36, 0.2, 0.5, 0, 1.36, 0.52));
      add(flat("#6fd6ff", 0.12, 0.04, 0.2, -0.07, 1.445, 0.6));
      add(rbox(HULL_DARK, 0.1, 0.06, 0.95, 0, 1.3, -0.32, 0.03));

      // The fixed wing, swept back from the shoulders, lifting toward the ends as a soaring eagle's does.
      const root: WingEnd = { x: 0.1, y: 1.03, z: 1.02, chord: 2.1, thick: 0.4 };
      const mid: WingEnd = { x: 0.95, y: 1.06, z: 0.52, chord: 1.32, thick: 0.28 };
      const end: WingEnd = { x: 1.62, y: 1.15, z: 0.1, chord: 0.92, thick: 0.18 };
      const between = (a: WingEnd, b: WingEnd, u: number, wide = 0): WingEnd => ({
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        z: a.z + (b.z - a.z) * u + wide,
        chord: a.chord + (b.chord - a.chord) * u + wide * 2,
        thick: a.thick + (b.thick - a.thick) * u + wide,
      });
      const left = (e: WingEnd, s: number): WingEnd => ({ ...e, x: e.x * s });
      for (const s of [-1, 1]) {
        const panel = (a: WingEnd, b: WingEnd, c: string, ink = true) => part(wingGeo(left(a, s), left(b, s)), c, ink);
        add(panel(root, mid, HULL), panel(mid, end, HULL));
        // A pale edge along the front, and a seam where the panels meet.
        for (const [a, b] of [[root, mid], [mid, end]] as const) {
          const lip = (e: WingEnd): WingEnd => ({ ...e, z: e.z + 0.03, chord: 0.16, thick: e.thick * 0.62 });
          add(panel(lip(a), lip(b), HULL_PALE, false));
        }
        add(panel(between(root, mid, 0.97, 0.01), between(root, mid, 1, 0.01), HULL_DARK, false));
        // Feathers along the back edge, in two rows: long dark ones, and shorter ones over them tipped with white.
        for (let k = 0; k < 6; k++) {
          const u = (k + 0.5) / 6;
          const e = u < 0.55 ? between(root, mid, 0.3 + (u / 0.55) * 0.7) : between(mid, end, (u - 0.55) / 0.45);
          const te = e.z - e.chord;
          const out = s * (0.1 + u * 0.3);
          add(part(featherGeo([s * e.x, e.y - 0.01, te + 0.24], [out, 0, -1], 0.72 - u * 0.08, 0.3, up, 0.05), QUILL));
          add(part(featherGeo([s * (e.x + 0.02), e.y + 0.035, te + 0.34], [out, 0, -1], 0.6 - u * 0.08, 0.27, up, 0.04), SNOW_DIM, false));
          add(part(featherGeo([s * (e.x + 0.02), e.y + 0.055, te + 0.42], [out, 0, -1], 0.56 - u * 0.08, 0.27, up, 0.03), HULL_PALE));
        }
      }
      // The tail: a bald eagle's white fan.
      for (let k = -3; k <= 3; k++) {
        const a = k * 0.2;
        add(part(featherGeo([Math.sin(a) * 0.12, 1.02 - Math.abs(k) * 0.012, -1.02], [Math.sin(a), 0, -Math.cos(a)], 0.98 - Math.abs(k) * 0.07, 0.27, up, -0.05), k % 2 ? SNOW_DIM : SNOW));
      }
      for (let k = -1; k <= 1; k++) add(part(featherGeo([k * 0.14, 1.08, -0.86], [k * 0.22, 0, -1], 0.5, 0.26, up, 0.04), HULL_PALE));

      // Underneath: the bay, dark inside with its first bombs showing, and the talons gripping either side of it.
      add(rbox(VOID, 0.56, 0.1, 1.1, 0, 0.768, -0.1, 0.03));
      for (const z of [0.18, -0.4]) {
        const nose = ball("#4d5a36", 0.24, 0.24, 0.42, 0, 0.8, z);
        add(nose, flat("#ffd23d", 0.245, 0.245, 0.06, 0, 0.8, z + 0.04));
      }
      for (const s of [-1, 1]) {
        const door = new THREE.Group();
        door.position.set(s * 0.3, 0.698, -0.1);
        door.add(rbox(HULL_DARK, 0.3, 0.05, 1.12, -s * 0.15, 0, 0, 0.02));
        door.add(rbox("#ffd23d", 0.03, 0.055, 0.9, -s * 0.27, -0.002, 0, 0.01));
        body.add(door);
        doors.push(door);
        // A leg in white feathers, then a gold foot with its claws curled under.
        // (Its hip is where it swings from, to take hold of a teammate.)
        const leg = new THREE.Group();
        leg.position.set(s * TALON.x, TALON.y, TALON.z);
        const x0 = s * 0.04;
        leg.add(limb(SNOW, 0.12, [0, 0, 0], [x0, -0.16, -0.04]));
        leg.add(limb(GOLD, 0.065, [x0, -0.18, -0.04], [x0, -0.3, 0.06]));
        for (const k of [-1, 0, 1]) {
          const x = x0 + k * 0.1;
          leg.add(limb(GOLD, 0.045, [x0, -0.31, 0.08], [x + k * 0.03, -0.34, 0.28]));
          leg.add(cone(QUILL, 0.045, 0.17, x + k * 0.045, -0.41, 0.35, Math.PI * 0.86, 0, 0, false));
        }
        leg.add(limb(GOLD, 0.042, [x0, -0.31, 0.06], [x0, -0.33, -0.1]));
        leg.add(cone(QUILL, 0.04, 0.14, x0, -0.39, -0.15, -Math.PI * 0.86, 0, 0, false));
        body.add(leg);
        talons.push(leg);
      }

      // The wingtips, which flex: a last panel with a broad team-colored band, and five long feathers spread like fingers.
      for (const s of [-1, 1]) {
        const a: WingEnd = { x: 0, y: 0, z: end.z, chord: end.chord, thick: end.thick };
        const b: WingEnd = { x: s * 0.72, y: 0.14, z: end.z - 0.42, chord: 0.52, thick: 0.1 };
        const parts: THREE.Object3D[] = [part(wingGeo(a, b), HULL)];
        parts.push(part(wingGeo(between(a, b, 0.22, 0.014), between(a, b, 0.52, 0.014)), team, false));
        parts.push(part(wingGeo(between(a, b, 0.56, 0.012), between(a, b, 0.62, 0.012)), SNOW, false));
        for (let k = 0; k < 5; k++) {
          const u = k / 4;
          const ang = 0.42 + u * 1.0;
          const dir: V3 = [s * Math.cos(ang), 0.2 - u * 0.16, -Math.sin(ang)];
          const from: V3 = [s * (0.6 - u * 0.3), 0.12 - u * 0.05, end.z - 0.42 - u * 0.36];
          parts.push(part(featherGeo(from, dir, 1.02 - u * 0.28, 0.2, up, -0.12 * (1 - u)), k % 2 ? team : QUILL));
        }
        // Two short ones closing the back edge.
        for (let k = 0; k < 2; k++) parts.push(part(featherGeo([s * (0.12 + k * 0.24), 0.03 + k * 0.04, end.z - 0.72 - k * 0.06], [s * 0.45, 0, -1], 0.52, 0.27, up, 0.03), HULL_PALE));
        flap(s * end.x, end.y, 0, ...parts);
      }

      // The mini gun under the beak: a housing, and six barrels that spin.
      add(part(hullGeo([[-0.42, 0.08, 0.08, 0], [-0.2, 0.15, 0.14, 0], [0.02, 0.15, 0.14, 0], [0.08, 0.12, 0.11, 0]], 12).translate(0, GATLING.y, GATLING.z), HULL_DARK));
      const barrels = new THREE.Group();
      barrels.position.set(0, GATLING.y, GATLING.z);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const [x, y] = [Math.cos(a) * 0.075, Math.sin(a) * 0.075];
        barrels.add(limb(k % 2 ? "#6b7280" : "#8a93a3", 0.026, [x, y, 0.02], [x, y, GATLING.reach], false));
      }
      for (const z of [0.26, 0.62]) barrels.add(cyl(QUILL, 0.115, 0.06, 0, 0, z, Math.PI / 2));
      barrels.add(cyl(GOLD_DARK, 0.09, 0.03, 0, 0, 0.7, Math.PI / 2, 0, 0, false));
      body.add(barrels);
      props.push(barrels);

      // The neck: a ruff of white feathers laid back over the wing, on a row of longer ones in the team color.
      const ruff = (color: string, a: number, len: number, wide: number, lift: number) => {
        const dir: V3 = [Math.sin(a) * 0.45, Math.cos(a) * 0.1, -1];
        return part(featherGeo([Math.sin(a) * (0.27 + lift), 1.13 + Math.cos(a) * (0.24 + lift), 1.14], dir, len, wide, [Math.sin(a), Math.cos(a), 0.2], 0.02), color);
      };
      for (let k = 0; k < 8; k++) add(ruff(team, (k - 3.5) * 0.4, 0.92, 0.28, 0));
      for (let k = -4; k <= 4; k++) add(ruff(k % 2 ? SNOW_DIM : SNOW, k * 0.36, 0.56 - Math.abs(k) * 0.03, 0.24, 0.035));
      head.position.set(0, 1.22, 1.3);
      head.add(ball(SNOW, 0.62, 0.56, 0.7, 0, 0.04, 0));
      head.add(ball(SNOW, 0.5, 0.42, 0.4, 0, -0.06, 0.14));
      const beak = part(beakGeo(0.92), GOLD);
      beak.position.set(0, -0.02, 0.3);
      head.add(beak);
      head.add(ball(GOLD_DARK, 0.2, 0.09, 0.26, 0, -0.14, 0.38));
      for (const s of [-1, 1]) head.add(flat(GOLD_DARK, 0.03, 0.035, 0.06, s * 0.09, 0.08, 0.42));
      eyes(head, LASER_EYE.x, LASER_EYE.y - 1.22, 0.235, 0.13, "#ff9d1e");
      for (const s of [-1, 1]) {
        // The scowl: a heavy brow raked down to the beak, dark underneath.
        const brow = rbox(SNOW, 0.32, 0.09, 0.2, s * 0.165, 0.225, 0.275, 0.04);
        brow.rotation.set(0.15, s * 0.42, s * 0.42);
        const shade = rbox(QUILL, 0.25, 0.05, 0.12, s * 0.16, 0.185, 0.29, 0.02);
        shade.rotation.set(0.15, s * 0.42, s * 0.42);
        head.add(brow, shade);
      }
      // Hackles raised off the back of its head.
      for (let k = -1; k <= 1; k++) head.add(part(featherGeo([k * 0.13, 0.26 - Math.abs(k) * 0.03, -0.1], [k * 0.3, 0.5, -0.9], 0.5 - Math.abs(k) * 0.08, 0.2, [0, 1, 0.4], 0.06), SNOW));
      flagMount.position.set(0, 1.42, -0.55);
      style = "fly";
      break;
    }
    case "mammoth": {
      // A bulldozer: two crawler tracks, a yellow hull with the engine up front and an exhaust stack, an open seat,
      // and the blade on two push arms. The Mammoth drives it in a team hard hat.
      const YEL = "#f2b42c";
      const DARK = "#3b3550";
      for (const s of [-1, 1]) {
        const x = s * 0.8;
        // The track's loop (the tread belt), with the cleats riding on it (see treads), guards over its ends.
        add(rbox(TIRE, 0.38, 0.6, 2.4, x, 0.3, -0.05, 0.28));
        add(rbox(YEL, 0.44, 0.08, 0.36, x, 0.66, 0.95, 0.03));
        add(rbox(YEL, 0.44, 0.08, 0.34, x, 0.66, -1.09, 0.03));
        // Road wheels on the outside of the belt.
        for (const z of [-0.5, 0, 0.45]) add(cyl(METAL, 0.12, 0.05, s * 1.0, 0.2, z, 0, 0, Math.PI / 2, false));
        // Drive sprocket (back) and idler (front) hubs. Their wheels are empty: they mark where the track meets the
        // ground, for the spray and tracks it leaves (see spray.ts), and cost no draws; the cleats show it rolling.
        for (const z of [-0.98, 0.88]) {
          add(cyl(METAL, 0.19, 0.06, s * 1.0, 0.3, z, 0, 0, Math.PI / 2, false));
          add(rbox("#fffdf6", 0.07, 0.24, 0.24, s * 1.02, 0.3, z, 0.04));
          const w = new THREE.Group();
          w.position.set(x, 0.3, z);
          w.userData.radius = 0.3;
          w.userData.tread = 0.38;
          wheelAt(w);
        }
        // The cleats along the top of the belt: one draw a track, crawling round as it drives (see treads). The
        // bottom of the belt lies on the ground, out of sight.
        const g = new THREE.Group();
        g.position.set(x, 0.6, 0);
        for (let k = 0; k < TREAD_CLEATS; k++) g.add(rbox("#5a5370", 0.41, 0.07, 0.1, 0, 0, TREAD_FROM + k * TREAD_GAP, 0.02));
        g.userData.side = s;
        body.add(g);
        treads.push(g);
      }
      // Hull, engine hood with a grille and a team stripe, and the exhaust stack.
      add(rbox(YEL, 1.24, 0.5, 2.1, 0, 0.62, -0.05, 0.12));
      add(rbox(YEL, 1.0, 0.46, 0.85, 0, 1.08, 0.5, 0.12));
      add(rbox(DARK, 0.7, 0.28, 0.04, 0, 1.06, 0.93, 0.02));
      for (let k = 0; k < 3; k++) add(rbox("#5a5370", 0.66, 0.03, 0.02, 0, 0.98 + k * 0.08, 0.955, 0.01));
      add(rbox(team, 0.24, 0.03, 0.86, 0, 1.32, 0.5, 0.01));
      add(cyl("#4a4558", 0.07, 0.62, 0.4, 1.5, 0.8));
      add(cyl("#2b2738", 0.09, 0.08, 0.4, 1.82, 0.8));
      exhaust.position.set(0.4, 1.88, 0.8);
      // The grenade launcher on the hood's other front corner: a stubby olive tube cocked up and forward (sim's
      // fireGrenade fires from its mouth).
      add(rbox("#5f6b3a", 0.2, 0.14, 0.3, -0.4, 1.36, 0.45, 0.04));
      add(limb("#5f6b3a", 0.09, [-0.4, 1.36, 0.4], [-0.4, 1.6, 0.8]));
      add(cyl("#2b2738", 0.1, 0.05, -0.4, 1.62, 0.83, 0.55));
      // An amber work light on the hood's back corner, and a ripper tooth at the back.
      add(ball("#ffb21f", 0.14, 0.12, 0.14, -0.38, 1.36, 0.18));
      add(rbox(YEL, 0.9, 0.3, 0.18, 0, 0.55, -1.18, 0.06));
      add(limb(METAL, 0.06, [0, 0.5, -1.25], [0, 0.12, -1.45]));
      // Seat and backrest; levers in its front paws.
      add(rbox(DARK, 0.92, 0.28, 0.78, 0, 0.98, -0.5, 0.1));
      add(rbox(DARK, 0.92, 0.62, 0.16, 0, 1.3, -0.95, 0.08));
      for (const s of [-1, 1]) {
        add(limb(METAL, 0.035, [s * 0.3, 0.9, 0.0], [s * 0.34, 1.3, 0.12]));
        add(ball("#e8455b", 0.1, 0.1, 0.1, s * 0.34, 1.33, 0.13, false));
      }
      // The Mammoth itself, sitting in the seat.
      add(ball("#8a5a3b", 1.3, 1.2, 1.4, 0, 1.62, -0.4));
      // A shaggy saddle of wool: a lumpy ridge along its back, and a ragged fringe hanging round the rim.
      add(ball("#9d6b48", 1.3, 0.72, 1.36, 0, 1.92, -0.42));
      for (let k = 0; k < 4; k++) add(ball("#9d6b48", 0.5, 0.36, 0.5, Math.sin(k * 2.1) * 0.26, 2.14, -0.75 + k * 0.26));
      for (let k = 0; k <= 8; k++) {
        // From one flank round the back to the other, no two as long.
        const a = Math.PI * (1 + k / 8);
        const v = (k * 0.618034) % 1;
        const [c, d] = [Math.cos(a), Math.sin(a)];
        add(lock("#9d6b48", "#c08c60", 0.17, 0.05, [c * 0.54, 1.86, -0.42 + d * 0.56], [c * (0.72 + v * 0.05), 1.6 - v * 0.14, -0.42 + d * (0.76 + v * 0.05)]));
      }
      for (const s of [-1, 1]) {
        add(limb("#7a4d33", 0.17, [s * 0.5, 1.6, -0.15], [s * 0.36, 1.36, 0.12]));
        add(ball("#f4e6cf", 0.16, 0.08, 0.1, s * 0.36, 1.32, 0.24, false));
        // Back legs on the footrests.
        add(limb("#7a4d33", 0.18, [s * 0.4, 1.2, -0.3], [s * 0.4, 0.98, 0.0]));
      }
      add(limb("#7a4d33", 0.05, [0, 1.45, -1.05], [0, 1.25, -1.2]));
      add(ball("#9d6b48", 0.18, 0.22, 0.18, 0, 1.2, -1.24));
      head.position.set(0, 2.1, 0.1);
      head.add(ball("#7a4d33", 1.1, 1.0, 0.92));
      head.add(limb("#7a4d33", 0.13, [0, -0.15, 0.38], [0, -0.45, 0.52]));
      head.add(limb("#7a4d33", 0.11, [0, -0.45, 0.52], [0, -0.58, 0.74]));
      for (const s of [-1, 1]) {
        head.add(limb(WHITE, 0.06, [s * 0.3, -0.3, 0.28], [s * 0.36, -0.43, 0.68]));
        head.add(limb(WHITE, 0.05, [s * 0.36, -0.43, 0.68], [s * 0.3, -0.28, 0.9]));
      }
      eyes(head, 0.23, 0.08, 0.42, 0.12);
      blush(head, 0.35, -0.13, 0.38);
      // Team hard hat: dome, brim and a ridge.
      head.add(ball(team, 0.98, 0.5, 0.88, 0, 0.36, -0.04));
      head.add(ball(team, 1.16, 0.07, 1.06, 0, 0.24, 0.04));
      head.add(rbox(WHITE, 0.12, 0.1, 0.8, 0, 0.6, -0.04, 0.04));
      // Ears baked into the head (the draws go to the blade's wings instead).
      for (const s of [-1, 1]) {
        head.add(ball("#6b4430", 0.15, 0.74, 0.62, s * 0.59, 0.02, -0.05));
        head.add(ball("#e8a0a0", 0.06, 0.48, 0.4, s * 0.54, 0, 0.01, false));
      }
      // The blade, on push arms hinged at the hull's sides (see BLADE_* in main.ts).
      blade = new THREE.Group();
      blade.position.set(0, 0.62, 0.3);
      for (const s of [-1, 1]) {
        blade.add(limb(YEL, 0.08, [s * 0.68, 0, 0], [s * 0.66, -0.22, 0.86]));
        blade.add(limb(METAL, 0.05, [s * 0.34, 0.36, 0.3], [s * 0.34, 0.12, 0.88]));
        blade.add(rbox(YEL, 0.12, 0.7, 0.1, s * 0.66, -0.12, 0.88, 0.03));
      }
      blade.add(rbox(YEL, 2.06, 0.9, 0.14, 0, -0.12, 0.98, 0.05));
      blade.add(rbox(METAL, 2.12, 0.1, 0.2, 0, -0.56, 1.02, 0.03));
      for (const s of [-1, 1]) blade.add(rbox(METAL, 0.12, 0.5, 0.2, s * 1.03, -0.36, 1.02, 0.03));
      blade.add(rbox(team, 1.7, 0.14, 0.03, 0, 0.04, 1.06, 0.01));
      // The wall it raises: a center panel that slides up out of the blade's top edge, and a wing on each side that
      // telescopes out sideways and up, together a wall 7 m across and 2.7 m high (tune.bladeWide/Tall, and WALL in
      // bladeface.ts, which draws the hits on it).
      // Each grows from its hinge (scale 0 to 1, see main.ts), so it's hidden away inside the blade when down.
      bladeTop = new THREE.Group();
      bladeTop.position.set(0, 0.3, 0.92);
      bladeTop.add(rbox(YEL, 2.0, 1.76, 0.1, 0, 0.88, 0, 0.04));
      bladeTop.add(rbox(team, 1.7, 0.18, 0.03, 0, 1.1, 0.06, 0.01));
      bladeTop.add(rbox(DARK, 0.9, 0.08, 0.03, 0, 0.66, 0.06, 0.02));
      for (const s of [-1, 1]) bladeTop.add(rbox(METAL, 0.08, 1.7, 0.14, s * 0.98, 0.87, 0, 0.02));
      bladeTop.scale.set(1, 0.01, 1);
      blade.add(bladeTop);
      for (const s of [-1, 1]) {
        const w = new THREE.Group();
        w.position.set(s * 1.0, -0.6, 0.92);
        w.add(rbox(YEL, 2.5, 2.64, 0.1, s * 1.25, 1.32, 0, 0.04));
        w.add(rbox(team, 2.15, 0.18, 0.03, s * 1.25, 2.0, 0.06, 0.01));
        w.add(rbox(team, 2.15, 0.18, 0.03, s * 1.25, 0.45, 0.06, 0.01));
        w.add(rbox(METAL, 0.1, 2.62, 0.16, s * 2.45, 1.32, 0, 0.02));
        w.add(rbox(METAL, 2.44, 0.08, 0.14, s * 1.25, 2.62, 0, 0.02));
        // A rib up the middle, so so wide a panel reads as steel plate.
        w.add(rbox(METAL, 0.08, 2.5, 0.13, s * 1.2, 1.3, 0, 0.02));
        w.scale.set(0.01, 0.01, 1);
        w.visible = false;
        blade.add(w);
        bladeWings.push(w);
      }
      body.add(blade);
      flagMount.position.set(0, 2.2, -0.95);
      break;
    }
    case "wolf": {
      // Buggy with a launcher on the hood and a roll cage.
      const GREEN = "#0f9f80";
      const tub: Slice[] = [
        { z: 1.36, belly: 0.26, wide: 0.38, deck: 0.25, low: 0.5, line: 0.58, top: 0.635, crown: 0.01, ridge: 0.17, rise: 0.02 },
        { z: 1.24, belly: 0.36, wide: 0.48, deck: 0.31, low: 0.47, line: 0.63, top: 0.73, crown: 0.01, ridge: 0.18, rise: 0.035 },
        { z: 0.7, belly: 0.48, wide: 0.57, deck: 0.38, low: 0.46, line: 0.72, top: 0.91, crown: 0.01, ridge: 0.2, rise: 0.045 },
        { z: 0.24, belly: 0.54, wide: 0.62, deck: 0.43, low: 0.46, line: 0.78, top: 1.01, crown: 0.01, ridge: 0.22, rise: 0.045 },
        { z: 0.14, belly: 0.54, wide: 0.62, deck: 0.47, low: 0.46, line: 0.78, top: 0.95, crown: 0, ridge: 0.22, rise: 0 },
        { z: -0.75, belly: 0.54, wide: 0.62, deck: 0.47, low: 0.46, line: 0.8, top: 0.94, crown: 0, ridge: 0.22, rise: 0 },
        { z: -1.0, belly: 0.46, wide: 0.58, deck: 0.42, low: 0.54, line: 0.84, top: 1.0, ridge: 0.2, rise: 0 },
        { z: -1.2, belly: 0.36, wide: 0.5, deck: 0.36, low: 0.66, line: 0.86, top: 0.97, ridge: 0.18, rise: 0 },
      ];
      add(finish(part(hull(tub), GREEN), PAINT));
      add(finish(part(band(tub, 0.15, 0.012), team, false), PAINT));
      // The hood is a panel of its own, raised down its middle: a seam along each side of it and across it at both ends.
      const onHood = (x: number, z: number, lift: number): Spot => {
        const high = (a: number, b: number) => deckAt(sliceAt(tub, b), a);
        const n = new THREE.Vector3((high(x - 0.004, z) - high(x + 0.004, z)) / 0.008, 1, (high(x, z - 0.01) - high(x, z + 0.01)) / 0.02).normalize();
        return { p: new THREE.Vector3(x, high(x, z), z).addScaledVector(n, lift), n };
      };
      const cutHood = (path: Spot[], color: string) => add(fine(finish(part(seam(path), color, false), PAINT)));
      for (const z of [1.17, 0.36]) {
        const { deck, ridge = 0, rise = 0 } = sliceAt(tub, z);
        cutHood(span(-0.15, 0.15, 2).map((x) => onHood(x, z, 0.02)), team);
        for (const s of [-1, 1]) cutHood([0.15, ridge, ridge + rise, deck - 0.05].map((x) => onHood(s * x, z, 0.008)), GREEN);
      }
      for (const s of [-1, 1]) {
        cutHood(span(1.17, 0.36, 4).map((z) => onHood(s * (sliceAt(tub, z).deck - 0.05), z, 0.008)), GREEN);
        // Headlights in steel housings, tail lights, side slots and a rock slider between the wheels.
        add(...lamp("#fff1c4", 0.105, s * 0.43, 0.7, 1.41), ...lamp("#ff3b3b", 0.07, s * 0.36, 0.86, -1.2, true));
        // A bracket holds each headlight out on the bull bar.
        add(finish(block(DARK_STEEL, 0.14, 0.1, 0.05, s * 0.33, 0.7, 1.355), STEEL));
        // An air intake raked back into its side, ringed in steel, with three blades across it.
        const side: Place = (a, b) => ({ p: new THREE.Vector3(s * (0.617 - (b < 0 ? b * b * 0.016 : 0)), 0.66 + b * 0.085, 0.02 + a * 0.2 - b * 0.07), n: new THREE.Vector3(s, 0, 0) });
        const ring = edge(side, 3.2, 20);
        add(fine(finish(part(pad(side, 3.2, 20, 2, 0.06, 0.6), "#14171d", false), RUBBER)));
        add(fine(finish(part(cord(ring, 0.017, 5, true), DARK_STEEL, false), STEEL)));
        for (let k = 0; k < 3; k++) {
          const blade = finish(block("#3a3f4d", 0.03, 0.19, 0.03, s * 0.622, 0.66, 0.13 - k * 0.11), STEEL);
          blade.rotation.x = -0.68;
          add(blade);
        }
        // The seams of its door, cut into the paint round the side.
        for (const z of [0.3, -0.36]) add(fine(finish(part(seam(outline(flank(sliceAt(tub, z)).map(([x, y]) => [s * x, y, z] as const), [0, 0, s]).map(({ p, n }) => ({ p: p.addScaledVector(n, 0.009), n }))), GREEN, false), PAINT)));
        add(finish(part(cord(bent([[s * 0.6, 0.42, 0.34], [s * 0.69, 0.4, 0.26], [s * 0.69, 0.4, -0.26], [s * 0.6, 0.42, -0.34]], [0, 1, 0], 0.03), 0.048, 7), DARK_STEEL, false), STEEL));
        for (const z of [0.2, -0.2]) add(fine(finish(rod(DARK_STEEL, 0.035, [s * 0.45, 0.44, z], [s * 0.68, 0.4, z]), STEEL)));
        // Weld plates where the cage meets the body.
        for (const z of [-0.95, 0.12]) add(fine(finish(cyl(DARK_STEEL, 0.1, 0.05, s * 0.5, 0.98, z, 0, 0, 0, false), STEEL)));
      }
      // A padded rim round the cockpit.
      const rim = edge((a, b) => ({ p: new THREE.Vector3(a * 0.46, 0.965, -0.36 + b * 0.46), n: new THREE.Vector3(0, 1, 0) }), 5, 24);
      add(fine(finish(part(cord(rim, 0.032, 6, true), TIRE, false), RUBBER)));
      // The grille: a dark mouth in the nose with steel slats, behind the bull bar.
      add(...grille(0.25, 0.055, 0.565, 1.366, 1, 7));
      // At the back, the engine's own over a bent bumper, and two exhausts.
      add(...grille(0.2, 0.055, 0.84, -1.208, -1, 3, true));
      add(finish(part(cord(bent([[-0.46, 0.56, -1.06], [-0.4, 0.56, -1.3], [0.4, 0.56, -1.3], [0.46, 0.56, -1.06]], [0, 1, 0], 0.06), 0.042, 8), DARK_STEEL), STEEL));
      for (const s of [-1, 1]) add(tailpipe(s * 0.2, 0.68, -1.14, 0.062, 0.26));
      // The bull bar: a bent hoop standing on a bumper whose ends turn back.
      add(finish(part(cord(bent([[-0.24, 0.44, 1.3], [-0.28, 0.84, 1.4], [0.28, 0.84, 1.4], [0.24, 0.44, 1.3]], [0, -0.23, 1]), 0.04, 8), DARK_STEEL), STEEL));
      add(finish(part(cord(bent([[-0.6, 0.5, 1.16], [-0.48, 0.5, 1.33], [0.48, 0.5, 1.33], [0.6, 0.5, 1.16]], [0, 1, 0], 0.05), 0.045, 8), DARK_STEEL), STEEL));
      add(plate(CHASSIS, 1.1, 0.26, 2.16, 0, 0.44, 0));
      for (const [x, z] of [[-1.02, 0.8], [1.02, 0.8], [-1.02, -0.8], [1.02, -0.8]] as const) {
        add(...fender(GREEN, x, 0.47, z, 0.52, 0.54, 0.72, undefined, undefined, z > 0));
        add(...suspension(x, 0.44, z, 0.38, 0.6, "#ffd166"));
        wheelAt(wheel(x, 0.44, z, 0.44, 0.38));
      }
      add(...launcher(team));
      // The roll cage: a hoop bent over the seat, a brace down to the hood on each side, and a bar of four lamps on top.
      add(finish(part(cord(bent([[-0.5, 0.95, -0.95], [-0.6, 2.2, -0.65], [0.6, 2.2, -0.65], [0.5, 0.95, -0.95]], [0, 0.3, 1.25], 0.13), 0.05, 8), DARK_STEEL), STEEL));
      for (const s of [-1, 1]) add(finish(part(cord(bent([[s * 0.585, 2.1, -0.66], [s * 0.5, 0.95, 0.12]], [1, 0, 0]), 0.045, 8), DARK_STEEL), STEEL));
      add(block("#2b2f3b", 0.78, 0.13, 0.1, 0, 2.29, -0.63));
      for (let k = 0; k < 4; k++) {
        const lens: Place = (a, b) => ({ p: new THREE.Vector3(-0.276 + k * 0.184 + a * 0.066, 2.292 + b * 0.046, -0.577), n: new THREE.Vector3(a * 0.35, b * 0.35, 1).normalize() });
        add(fine(finish(part(pad(lens, 2.6, 16, 1), "#fff1c4", false), LAMP)));
      }
      add(ring(TIRE, 0.22, 0, 1.25, 0.2, -0.5));
      add(ball("#a3aed2", 0.85, 0.8, 0.75, 0, 1.25, -0.35));
      // From behind: a dark saddle down its back between paler sides, and a bushy tail with a white tip, held to one side.
      add(ball("#3a4268", 0.56, 0.84, 0.44, 0, 1.31, -0.56));
      add(lock("#3a4268", "#3a4268", 0.11, 0.15, [0.08, 0.98, -0.66], [0.36, 1.12, -0.88]));
      add(lock("#3a4268", "#3a4268", 0.16, 0.14, [0.36, 1.12, -0.88], [0.47, 1.4, -0.92]));
      add(lock("#eef1f8", "#eef1f8", 0.15, 0.05, [0.48, 1.46, -0.92], [0.42, 1.72, -0.86]));
      add(ball("#d2d9ea", 0.5, 0.5, 0.3, 0, 1.25, -0.05));
      for (const s of [-1, 1]) add(limb("#737a99", 0.11, [s * 0.35, 1.38, -0.3], [s * 0.18, 1.3, 0.15]));
      // A pale bib of fur under the scarf.
      for (const k of [-1, 0, 1]) add(lock("#d2d9ea", "#e2e7f3", 0.13, 0.055, [k * 0.13, 1.4, -0.06], [k * 0.2, 1.17 - (k ? 0 : 0.05), 0.12]));
      head.position.set(0, 1.85, -0.25);
      head.add(ball("#737a99", 0.76, 0.7, 0.7));
      // A dark cap over the crown and down the nape, and pale cheeks round the muzzle.
      head.add(ball("#3a4268", 0.7, 0.56, 0.68, 0, 0.105, -0.05));
      for (const s of [-1, 1]) head.add(ball("#d2d9ea", 0.36, 0.3, 0.32, s * 0.185, -0.165, 0.13));
      head.add(ball("#d2d9ea", 0.42, 0.3, 0.46, 0, -0.13, 0.38));
      head.add(ball("#2b2340", 0.14, 0.1, 0.1, 0, -0.05, 0.62, false));
      // Soft pointed ears, dark at the tips, and a husky's ruff: thick tufts sweeping back off the cheeks.
      for (const s of [-1, 1]) {
        head.add(lock("#3a4268", "#2a3052", 0.17, 0.036, [s * 0.2, 0.17, -0.02], [s * 0.33, 0.56, -0.05]));
        head.add(lock("#e6cfd3", "#e6cfd3", 0.1, 0.03, [s * 0.215, 0.24, 0.065], [s * 0.3, 0.46, 0.012]));
        head.add(lock("#737a99", "#c4c6d4", 0.16, 0.065, [s * 0.24, -0.02, 0.0], [s * 0.5, -0.08, -0.12]));
        head.add(lock("#737a99", "#dcdde6", 0.17, 0.07, [s * 0.22, -0.14, 0.05], [s * 0.49, -0.29, -0.04]));
        head.add(lock("#d2d9ea", "#e2e7f3", 0.13, 0.06, [s * 0.14, -0.22, 0.14], [s * 0.32, -0.42, 0.08]));
      }
      setFace(head, { mouth: -0.14 });
      eyes(head, 0.155, 0.075, 0.33, 0.11);
      blush(head, 0.3, -0.02, 0.27);
      scarf(body, team, 1.58, -0.33, 0.78, 0.7);
      flagMount.position.set(0, 1.6, -0.95);
      break;
    }
    case "shark":
    case "sharkship": {
      // An aircraft carrier that's a shark: the hull rises into a snout with a toothy grin, a tail sways behind it, a
      // tall fin stands on its tower and a shark captain looks out of the top. "sharkship" is the ship as it sails,
      // ten meters of it (see hullHalf in carrier.ts); "shark" is the same ship as a toy, for the pick screen, the
      // podium and pictures, with the captain bigger on it so you can see who it is.
      const toy = id === "shark";
      const K = toy ? 0.27 : 1;
      const shipshape: THREE.Object3D[] = [];
      const put = (...m: THREE.Object3D[]) => {
        shipshape.push(...m);
        add(...m);
      };
      put(part(SHIP.back(), SHARK.back), part(SHIP.belly(), SHARK.belly));
      put(part(SHIP.stripe(), team, false), part(SHIP.trim(), "#ffffff", false));
      put(part(SHIP.mouth(), "#6d1a30", false), lit(finish(part(SHIP.teeth(), WHITE, false), GLOSSY * 0.5)));
      for (const s of [-1, 1]) {
        // A keen eye under a heavy brow, nostrils and gills.
        const white = ball(WHITE, 0.38, 0.6, 0.76, s * 1.47, 1.12, 2.98);
        white.rotation.set(0.1, s * 0.2, 0);
        const iris = ball("#ffb52e", 0.2, 0.42, 0.44, s * 1.56, 1.1, 3.08, false);
        iris.rotation.y = s * 0.2;
        const pupil = ball(PUPIL, 0.14, 0.34, 0.18, s * 1.63, 1.1, 3.13, false);
        const brow = rbox(SHARK.dark, 0.34, 0.15, 0.96, s * 1.5, 1.47, 2.94, 0.07);
        brow.rotation.set(0.24, s * 0.2, 0);
        put(finish(white, GLOSSY), finish(iris, GLOSSY), finish(pupil, GLOSSY), ball(WHITE, 0.07, 0.11, 0.11, s * 1.66, 1.22, 3.2, false), brow);
        put(ball(PUPIL, 0.12, 0.1, 0.16, s * 0.3, 1.66, 5.3, false));
        for (let k = 0; k < 4; k++) {
          const gill = rbox(SHARK.dark, 0.08, 0.58 - k * 0.06, 0.09, s * (1.68 + k * 0.02), 1.02, 2.1 - k * 0.25, 0.03);
          gill.rotation.x = -0.28;
          put(fine(gill));
        }
        // Life rafts and a rail of lamps along the sides, under the edge of the deck.
        for (let k = 0; k < 4; k++) put(lit(cyl("#ff8c42", 0.13, 0.42, s * 1.78, 1.24, 0.6 - k * 1.15, Math.PI / 2)));
      }
      // The flight deck, with its lines: a dashed middle, yellow edges, a launch track and stripes across the stern.
      const D = FLEET_DECK;
      const deck = part(SHIP.deck(), SHARK.deck);
      deck.position.y = D;
      put(deck);
      const line = (color: string, w: number, l: number, x: number, z: number, yaw = 0) => {
        const m = lit(finish(part(lineGeo, color, false), 0));
        m.scale.set(w, 0.02, l);
        m.position.set(x, D + 0.012, z);
        m.rotation.y = yaw;
        return m;
      };
      for (let k = 0; k < 7; k++) put(line("#ffffff", 0.1, 0.62, 0, -3.9 + k * 1.12));
      for (const s of [-1, 1]) put(line("#ffd166", 0.07, 6.6, s * 0.72, -0.4));
      for (const s of [-1, 1]) put(line("#cfd6e4", 0.05, 3.6, s * 0.16, 2.3));
      for (let k = 0; k < 6; k++) put(line(k % 2 ? "#ffffff" : "#e8455b", 0.24, 0.42, -0.6 + k * 0.24, -4.42));
      // A helicopter's spot, port side aft.
      const spot = finish(cyl(team, 0.62, 0.02, 1.16, D + 0.012, -3.4, 0, 0, 0, false), 0);
      put(spot, finish(cyl(SHARK.deck, 0.5, 0.02, 1.16, D + 0.018, -3.4, 0, 0, 0, false), 0));
      put(line("#ffffff", 0.09, 0.5, 1.0, -3.4), line("#ffffff", 0.09, 0.5, 1.32, -3.4), line("#ffffff", 0.3, 0.09, 1.16, -3.4));
      // The tower on the starboard side: decks stepped up to a glass bridge, lamps, aerials and a radar on its roof.
      const T = -1.38;
      put(rbox(SHARK.steel, 1.0, 0.95, 2.5, T, D + 0.46, -0.9, 0.12));
      put(rbox(SHARK.back, 0.92, 0.34, 2.1, T, D + 1.08, -0.8, 0.1));
      put(rbox(SHARK.steel, 0.98, 0.66, 1.5, T, D + 1.52, -0.62, 0.14));
      put(finish(rbox("#8fe6ff", 1.02, 0.26, 1.3, T, D + 1.6, -0.5, 0.06), GLOSSY));
      for (let k = 0; k < 4; k++) put(rbox(SHARK.steel, 1.05, 0.28, 0.07, T, D + 1.6, -1.0 + k * 0.33, 0.02));
      put(rbox(team, 1.04, 0.12, 1.54, T, D + 1.3, -0.62, 0.04));
      put(cyl(SHARK.dark, 0.5, 0.14, T, D + 1.9, -0.6));
      for (let k = 0; k < 3; k++) put(ball("#ffe08a", 0.1, 0.14, 0.16, T + 0.5, D + 0.62, -1.7 + k * 0.62, false));
      put(rbox(SHARK.dark, 0.06, 0.55, 0.34, T + 0.5, D + 0.32, -0.3, 0.02));
      put(limb(METAL, 0.035, [T - 0.3, D + 1.8, -1.15], [T - 0.3, D + 2.7, -1.25]), limb(METAL, 0.03, [T + 0.3, D + 1.8, -1.2], [T + 0.3, D + 2.45, -1.3]));
      // Its great fin, up from the back of the tower, with a band of team color.
      const fin = part(SHIP.fin(), SHARK.back);
      fin.position.set(T, D + 0.8, -2.05);
      const flash = part(SHIP.flash(), team, false);
      flash.position.set(T, D + 0.8, -2.05);
      put(fin, flash);
      // Side fins on the waterline, that paddle a little.
      for (const s of [-1, 1]) {
        const pec = part(SHIP.pectoral(), SHARK.back);
        pec.rotation.set(0, 0, -s * 1.75);
        const tip = part(SHIP.pectoralTip(), team, false);
        tip.rotation.set(0, 0, -s * 1.75);
        shipshape.push(flap(s * 1.34, 0.5, 0.9, pec, tip));
      }
      // What moves or comes and goes: the tail, the deck gun, the radar, and the aircraft it launches.
      const tail = new THREE.Group();
      tail.position.set(0, 0.55, -4.9);
      const upper = part(SHIP.tailUp(), SHARK.back);
      const lower = part(SHIP.tailDown(), SHARK.back);
      lower.rotation.z = Math.PI;
      const tailFlash = part(SHIP.tailFlash(), team, false);
      tail.add(limb(SHARK.back, 0.42, [0, 0.1, 0.3], [0, 0.1, -0.5]), upper, lower, tailFlash);
      for (const m of [upper, lower, tailFlash]) m.position.set(0, 0.1, -0.75);
      const G = new THREE.Vector3(-1.0, D, 2.9);
      put(cyl(SHARK.dark, 0.56, 0.16, G.x, G.y + 0.06, G.z), cyl(team, 0.6, 0.07, G.x, G.y + 0.05, G.z));
      closeGun = new THREE.Group();
      closeGun.rotation.order = "YXZ";
      closeGun.position.set(G.x, G.y + 0.42, G.z);
      // At rest it points up and out over the bow (main.ts lays it on what it's aimed at).
      closeGun.rotation.x = -0.75;
      for (const s of [-1, 1]) closeGun.add(rbox(SHARK.steel, 0.16, 0.6, 0.62, s * 0.36, -0.08, -0.04, 0.06));
      closeGun.add(ball(SHARK.dark, 0.66, 0.66, 0.66));
      closeGun.add(finish(cyl("#3a4052", 0.3, 0.95, 0, 0, 0.5, Math.PI / 2), STEEL), finish(cyl("#3a4052", 0.37, 0.3, 0, 0, 1.0, Math.PI / 2), STEEL));
      closeGun.add(cyl(team, 0.33, 0.12, 0, 0, 0.62, Math.PI / 2), cyl("#14121d", 0.27, 0.05, 0, 0, 1.14, Math.PI / 2, 0, 0, false));
      const radar = new THREE.Group();
      radar.position.set(T, D + 2.0, -1.12);
      radar.add(cyl(METAL, 0.05, 0.4, 0, 0.1, 0), rbox(SHARK.steel, 0.9, 0.26, 0.07, 0, 0.36, 0.04, 0.03), rbox(team, 0.92, 0.05, 0.09, 0, 0.36, 0.05, 0.01));
      const jets = new THREE.Group();
      const heliUp = new THREE.Group();
      const small = 0.6;
      const parked = (g: THREE.Group, x: number, z: number, yaw: number) => {
        // Far off, a dart in the paint of one does.
        const dart = [cone(SHARK.back, 0.2, 1.9, 0, 0, 0, Math.PI / 2), rbox(SHARK.back, 1.9, 0.05, 0.5, 0, 0, -0.2, 0.01), rbox(team, 0.05, 0.5, 0.4, 0, 0.28, -0.6, 0.01)];
        for (const m of [...place(sharkJet(team, false), x, D + 0.26, z, yaw, small).map(fine), ...place(dart, x, D + 0.26, z, yaw, small).map(farOnly)].map(lit)) {
          if (g === body) put(m);
          else g.add(m);
        }
      };
      // The flight that's up next, lined up on the launch track; and more jets waiting along the port side.
      for (const [x, z] of [[0, -3.35], [0, -1.95], [0, -0.55]] as const) parked(jets, x, z, 0);
      for (const [x, z] of [[1.42, -1.75], [1.46, -0.55], [1.34, 0.65]] as const) parked(body, x, z, -0.85);
      const heli = sharkHeli(team);
      for (const m of place([...heli.still, ...heli.rotor.map((r) => (r.position.add(heli.mast), r))], 1.16, D + 0.4, -3.4, 0.35, small)) heliUp.add(lit(fine(m)));
      for (const m of place([ball(SHARK.back, 0.8, 0.7, 1.7, 0, 0, 0, false), rbox(TIRE, 2.6, 0.05, 0.18, 0, 0.82, -0.15, 0.01), rbox(TIRE, 0.18, 0.05, 2.6, 0, 0.82, -0.15, 0.01)], 1.16, D + 0.4, -3.4, 0.35, small)) heliUp.add(lit(farOnly(m)));
      const bits = { tail, radar, jets, heli: heliUp };
      for (const [name, g] of Object.entries(bits)) {
        g.name = `ship_${name}`;
        body.add(g);
        shipshape.push(g);
      }
      body.add(closeGun);
      shipshape.push(closeGun);
      ship = bits;
      if (K !== 1) for (const o of shipshape) shrink(o, K);
      // The captain, up through the bridge roof: a shark in a skipper's cap.
      const H = toy ? 0.52 : 1.35;
      head.position.set(T * K, (D + 2.3) * K + (toy ? 0.1 : 0), -0.55 * K);
      const captain = [
        ball("#7a8ca6", 0.82, 0.72, 0.82),
        ball("#eef2f7", 0.58, 0.32, 0.55, 0, -0.2, 0.22),
        ball("#6d1a30", 0.42, 0.15, 0.12, 0, -0.2, 0.44, false),
        cone("#6a7c96", 0.16, 0.42, 0, 0.02, -0.42, -1.0),
        cyl(WHITE, 0.4, 0.13, 0, 0.42, -0.04),
        cyl(team, 0.35, 0.14, 0, 0.32, -0.04),
        ball("#2b2340", 0.6, 0.06, 0.36, 0, 0.26, 0.3),
        ball("#ffd166", 0.12, 0.12, 0.06, 0, 0.34, 0.31, false),
      ];
      for (let k = -2; k <= 2; k++) captain.push(cone(WHITE, 0.036, 0.08, k * 0.072, -0.185 + Math.abs(k) * 0.008, 0.5 - Math.abs(k) * 0.012, Math.PI, 0, 0, false));
      for (const m of captain) {
        shrink(m, H);
        head.add(m);
      }
      eyes(head, 0.2 * H, 0.08 * H, 0.33 * H, 0.12 * H);
      blush(head, 0.32 * H, -0.08 * H, 0.3 * H);
      flagMount.position.set(0, (D + 0.3) * K, -1.5 * K);
      style = "swim";
      break;
    }
    case "sharkjet": {
      // One of the carrier's little fighters: a shark with wings.
      for (const m of place(sharkJet(team, true), 0, 0.85, 0, 0, 1)) add(m);
      flagMount.position.set(0, 1.05, -0.75);
      style = "fly";
      break;
    }
    case "sharkheli": {
      const heli = sharkHeli(team);
      for (const m of place(heli.still, 0, 0.85, 0, 0, 1)) add(m);
      const mainRotor = new THREE.Group();
      mainRotor.position.copy(heli.mast).add(new THREE.Vector3(0, 0.85, 0));
      mainRotor.add(...heli.rotor);
      body.add(mainRotor);
      rotors.push(mainRotor);
      tailRotor = new THREE.Group();
      tailRotor.position.set(0.13, 1.2, -1.62);
      tailRotor.add(rbox(TIRE, 0.035, 0.6, 0.08, 0, 0, 0, 0.01), rbox(TIRE, 0.035, 0.08, 0.6, 0, 0, 0, 0.01), cyl(METAL, 0.06, 0.08, 0, 0, 0, 0, 0, Math.PI / 2));
      body.add(tailRotor);
      flagMount.position.set(0, 1.35, -0.8);
      style = "fly";
      break;
    }
    case "goldfish": {
      // A fishbowl on a little cart.
      add(finish(rbox("#6c7bd9", 0.96, 0.28, 1.4, 0, 0.47, 0, 0.1), PAINT));
      add(rbox(CHASSIS, 0.8, 0.2, 1.42, 0, 0.29, 0, 0.05));
      add(rbox(team, 0.98, 0.08, 0.3, 0, 0.52, 0, 0.03));
      for (const [x, z] of [[-0.72, 0.55], [0.72, 0.55], [-0.72, -0.55], [0.72, -0.55]] as const) {
        add(...fender("#6c7bd9", x, 0.32, z, 0.36, 0.44, 0.42));
        add(...suspension(x, 0.3, z, 0.22, 0.46, "#ffd166"));
        wheelAt(wheel(x, 0.3, z, 0.3, 0.22));
      }
      add(ball("#f2cf8a", 1.15, 0.32, 1.15, 0, 0.68, 0, false));
      add(ring(WHITE, 0.6, 0, 1.75, 0, Math.PI / 2, true));
      const glass = new THREE.Mesh(
        new THREE.SphereGeometry(0.78, 18, 12),
        new THREE.MeshToonMaterial({ color: "#9fe0ff", gradientMap: RAMP, transparent: true, opacity: 0.32, depthWrite: false }),
      );
      glass.position.set(0, 1.28, 0);
      glass.userData.keep = true;
      add(glass);
      add(ball("#3fa86a", 0.12, 0.4, 0.12, -0.35, 1.0, -0.3, false));
      add(ball("#3fa86a", 0.12, 0.3, 0.12, -0.25, 0.95, -0.38, false));
      // Side-on fish swimming forward: a plump body, a big glassy eye on each side, a round little mouth, a tall
      // back fin and a wide flowing tail that fans out behind.
      head.position.set(0, 1.08, 0.1);
      const fish0 = head.children.length;
      head.add(ball("#ff8a2a", 0.6, 0.62, 0.94, 0, 0, -0.08));
      head.add(ball("#ffb366", 0.46, 0.34, 0.66, 0, -0.16, 0.06));
      head.add(ball("#ff6a3d", 0.18, 0.13, 0.1, 0, -0.07, 0.36, false));
      head.add(ball("#7a2430", 0.09, 0.06, 0.07, 0, -0.07, 0.382, false));
      const fan = (c: string, sx: number, sy: number, sz: number, y: number, z: number, rx: number, ink = false) => {
        const m = ball(c, sx, sy, sz, 0, y, z, ink);
        m.rotation.x = rx;
        head.add(m);
      };
      fan("#ff7a45", 0.06, 0.34, 0.55, 0.36, -0.28, 0.25); // back fin
      fan("#ff5f3a", 0.05, 0.5, 0.42, 0.2, -0.5, 0.6); // tail, upper lobe
      fan("#ff5f3a", 0.05, 0.48, 0.4, -0.2, -0.5, -0.6); // tail, lower lobe
      fan("#ff8a5a", 0.04, 0.3, 0.3, 0.0, -0.46, 0); // tail root
      eyes(head, 0.215, 0.08, 0.22, 0.15, PUPIL, 1.05);
      blush(head, 0.26, -0.09, 0.2);
      for (const s of [-1, 1]) {
        const fin = new THREE.Group();
        fin.position.set(s * 0.26, -0.1, 0.0);
        const paddle = part(sphereFine, "#ff5f3a", false);
        paddle.scale.set(0.05, 0.26, 0.32);
        paddle.position.set(s * 0.03, -0.08, -0.04);
        fin.add(paddle);
        head.add(fin);
        wings.push(fin);
      }
      // Turn the whole fish a little, so the camera sees it more from the side.
      const turn = -0.8;
      const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      const fish = head.children.slice(fish0);
      for (const o of [...fish, ...fish.flatMap((c) => (c.userData.far as THREE.Mesh[] | undefined) ?? []), ...(head.userData.far as THREE.Mesh[])]) {
        o.position.applyQuaternion(turned);
        o.quaternion.premultiply(turned);
      }
      setFace(head, { turn });
      add(ball(team, 0.32, 0.32, 0.32, 0, 1.9, -0.45));
      add(limb(METAL, 0.03, [0, 1.6, -0.45], [0, 1.9, -0.45], false));
      flagMount.position.set(0, 1.55, -0.75);
      style = "swim";
      break;
    }
    case "panther": {
      moto = raceBike(team, body, head, wheelAt);
      flagMount.position.set(0, 1.75, -1.0);
      break;
    }
    case "flyfish": {
      add(ball("#5fb8ff", 0.72, 0.78, 1.5, 0, 1.1, 0));
      add(ball("#dff4ff", 0.5, 0.45, 1.1, 0, 0.92, 0.1));
      for (const s of [-1, 1]) add(ball("#3f8fe0", 0.08, 0.55, 0.5, 0, 1.1 + s * 0.22, -0.95));
      add(ball("#3f8fe0", 0.08, 0.35, 0.6, 0, 1.55, -0.15));
      for (const s of [-1, 1]) {
        flap(
          s * 0.32,
          1.18,
          0.2,
          ball("#a8e6ff", 1.5, 0.08, 0.72, s * 0.72, 0, -0.1),
          ball(team, 0.5, 0.09, 0.55, s * 1.38, 0, -0.18),
          limb("#3f8fe0", 0.025, [0, 0, 0], [s * 1.35, 0, -0.2], false),
        );
      }
      head.position.set(0, 1.18, 0.7);
      head.add(ball("#5fb8ff", 0.64, 0.6, 0.6));
      head.add(ball("#2b2340", 0.14, 0.06, 0.06, 0, -0.1, 0.3, false));
      eyes(head, 0.22, 0.06, 0.18, 0.13);
      blush(head, 0.24, -0.1, 0.24);
      head.add(ball(team, 0.66, 0.12, 0.64, 0, 0.15, -0.05));
      flagMount.position.set(0, 1.45, -0.55);
      style = "fly";
      break;
    }
    case "bat": {
      // A twin-engine night bomber in dark gunmetal, flown by the bat, who sits in its glazed nose: a tapered fuselage
      // with fangs painted on the chin, metal wings carrying the engines, and out past them wingtips of bat skin on
      // long fingers that flap (see bomber.ts). A ball turret hangs under it and a long gun comes out of its side.
      const STEEL = "#5a6171";
      const STEEL_DARK = "#393e4b";
      const STEEL_PALE = "#77808f";
      const GUNMETAL = "#20222b";
      const BLOOD = "#c21f33";
      const SKIN = "#54294a";
      const BONE = "#241a2e";
      const CLAW = "#efe6cf";
      const FUR = "#4d4166";
      const FUR_PALE = "#8a7aa8";

      // The fuselage: slim at the tail, deep in the middle, cut off where the glass nose starts.
      add(part(hullGeo([[-2.45, 0.05, 0.07, 1.16], [-2.3, 0.14, 0.16, 1.14], [-1.6, 0.24, 0.27, 1.08], [-0.7, 0.4, 0.42, 1.0], [0.1, 0.47, 0.47, 0.97], [0.75, 0.49, 0.45, 0.95], [1.15, 0.47, 0.38, 0.9], [1.5, 0.36, 0.27, 0.84], [1.7, 0.18, 0.14, 0.8]]), STEEL));
      // Darker underneath, with the bomb bay's doors and the seams of its panels.
      add(rbox(STEEL_DARK, 0.5, 0.1, 1.1, 0, 0.56, -0.35, 0.04));
      add(rbox(GUNMETAL, 0.03, 0.03, 1.12, 0, 0.505, -0.35, 0.01));
      for (const [z, w, h, y] of [[-1.55, 0.25, 0.28, 1.075], [-0.95, 0.36, 0.38, 1.025], [0.35, 0.485, 0.47, 0.96]] as const) {
        const seam = part(hullGeo([[z - 0.02, w + 0.012, h + 0.012, y], [z + 0.02, w + 0.012, h + 0.012, y]]), STEEL_DARK, false);
        add(seam);
      }
      // A spine down its back with an aerial, and a gunner's blister.
      add(rbox(STEEL_DARK, 0.14, 0.1, 1.7, 0, 1.38, -0.75, 0.04));
      add(limb(GUNMETAL, 0.02, [0, 1.42, -0.55], [0, 1.72, -0.68], false));
      add(ball(STEEL_PALE, 0.36, 0.3, 0.42, 0, 1.4, -0.12));

      // The painted grin: a red mouth wrapped round the chin, ringed with fangs.
      for (const s of [-1, 1]) {
        const mouth = ball(BLOOD, 0.07, 0.24, 0.86, s * 0.425, 0.84, 1.12, false);
        mouth.rotation.set(0.1, -s * 0.24, s * 0.14);
        add(mouth);
        for (let k = 0; k < 5; k++) {
          const u = k / 4;
          const z = 0.84 + u * 0.62;
          const x = s * (0.478 - u * u * 0.13);
          const big = k === 3 ? 1.5 : 1;
          add(cone(WHITE, 0.05, 0.13 * big, x, 0.92 - 0.02 * u - (big - 1) * 0.05, z, Math.PI, 0, 0, false));
          if (k < 4) add(cone(WHITE, 0.042, 0.1, x - s * 0.01, 0.755 + 0.01 * u, z + 0.08, 0, 0, 0, false));
        }
        // Angry eyes above it.
        const glare = ball("#ffd23d", 0.05, 0.1, 0.24, s * 0.462, 1.05, 1.05, false);
        glare.rotation.set(-0.42, -s * 0.12, 0);
        add(glare, ball(GUNMETAL, 0.06, 0.07, 0.07, s * 0.475, 1.035, 1.1, false));
      }

      // Metal wings out to where the bat's own begin, each with its engine and a broad team-colored band.
      for (const s of [-1, 1]) {
        const root: WingEnd = { x: s * 0.3, y: 1.02, z: 0.72, chord: 1.34, thick: 0.26 };
        const end: WingEnd = { x: s * 1.5, y: 1.1, z: 0.42, chord: 1.02, thick: 0.17 };
        const at = (u: number, wide = 0): WingEnd => ({
          x: root.x + (end.x - root.x) * u,
          y: root.y + (end.y - root.y) * u,
          z: root.z + (end.z - root.z) * u + wide,
          chord: root.chord + (end.chord - root.chord) * u + wide * 2,
          thick: root.thick + (end.thick - root.thick) * u + wide,
        });
        add(part(panelGeo(root, end), STEEL));
        add(part(panelGeo(at(0.74, 0.012), at(0.94, 0.012)), team, false));
        add(part(panelGeo(at(0.98, 0.02), at(1.02, 0.02)), STEEL_DARK, false));
        // The engine: a round cowl with a dark mouth, a red lip, and exhaust stacks along its side.
        const x = s * 0.93;
        add(part(hullGeo([[-0.78, 0.05, 0.05, 1.0], [-0.45, 0.17, 0.18, 0.99], [0.1, 0.25, 0.26, 0.98], [0.7, 0.28, 0.28, 0.98], [0.93, 0.25, 0.25, 0.98]].map((r) => r as unknown as Ring), 14).translate(x, 0, 0), STEEL_DARK));
        add(part(hullGeo([[0.86, 0.275, 0.275, 0.98], [0.96, 0.25, 0.25, 0.98]], 14).translate(x, 0, 0), team, false));
        add(cyl(GUNMETAL, 0.2, 0.04, x, 0.98, 0.96, Math.PI / 2, 0, 0, false));
        for (let k = 0; k < 3; k++) add(limb("#7a4a33", 0.03, [x + s * 0.25, 0.94, 0.42 - k * 0.14], [x + s * 0.3, 0.93, 0.32 - k * 0.14], false));
        const prop = new THREE.Group();
        prop.position.set(x, 0.98, 1.03);
        prop.add(cone(BLOOD, 0.1, 0.22, 0, 0, 0.09, Math.PI / 2));
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const blade = rbox(GUNMETAL, 0.1, 0.44, 0.03, -Math.sin(a) * 0.26, Math.cos(a) * 0.26, 0, 0.012);
          blade.rotation.z = a;
          const tip = rbox("#ffd23d", 0.102, 0.07, 0.032, -Math.sin(a) * 0.45, Math.cos(a) * 0.45, 0, 0.01);
          tip.rotation.z = a;
          prop.add(blade, tip);
        }
        body.add(prop);
        props.push(prop);
      }

      // The tail: a broad tailplane with twin fins, their tips in the team color.
      add(part(panelGeo({ x: -1.0, y: 1.2, z: -1.82, chord: 0.5, thick: 0.1 }, { x: 0, y: 1.2, z: -1.66, chord: 0.66, thick: 0.12 }), STEEL));
      add(part(panelGeo({ x: 0, y: 1.2, z: -1.66, chord: 0.66, thick: 0.12 }, { x: 1.0, y: 1.2, z: -1.82, chord: 0.5, thick: 0.1 }), STEEL));
      for (const s of [-1, 1]) {
        const x = s * 1.0;
        add(part(panelGeo({ x, y: 0.95, z: -1.78, chord: 0.6, thick: 0.1 }, { x, y: 1.52, z: -1.86, chord: 0.62, thick: 0.1 }, true), STEEL));
        add(part(panelGeo({ x, y: 1.52, z: -1.86, chord: 0.62, thick: 0.1 }, { x, y: 1.88, z: -2.16, chord: 0.36, thick: 0.07 }, true), team));
      }
      add(ball(STEEL_PALE, 0.24, 0.24, 0.3, 0, 1.15, -2.38));
      for (const s of [-1, 1]) add(limb(GUNMETAL, 0.025, [s * 0.05, 1.15, -2.45], [s * 0.05, 1.12, -2.78], false));

      // Bat skin past the metal: the bones, the skin between them scooped out along the back, and a claw at the wrist.
      for (const s of [-1, 1]) {
        const m = ([x, y, z]: readonly [number, number, number]) => [x * s, y, z] as const;
        const { front, wrist, tips } = WING_BONES;
        const parts: THREE.Object3D[] = [part(skinGeo(s), SKIN)];
        // The skin's outer edge in the team color, so a wingtip shows whose it is.
        parts.push(part(skinGeo(s, 0.86, 1, 0.012), team, false));
        parts.push(limb(BONE, 0.06, m(front), m(wrist)));
        tips.forEach((tip, k) => parts.push(limb(BONE, 0.036 - k * 0.004, m(wrist), m(tip), k === 0)));
        const claw = cone(CLAW, 0.055, 0.3, s * 0.64, 0.2, 0.54, 0.9, 0, -s * 0.2);
        parts.push(claw);
        flap(s * 1.5, 1.1, 0, ...parts);
      }

      // The ball turret under the nose, with its two guns; main.ts turns it onto whoever it's firing at (it hangs where
      // sim.ts bellyMount says).
      add(cyl(STEEL_DARK, 0.2, 0.1, 0, 0.5, 0.55));
      closeGun = new THREE.Group();
      closeGun.position.set(0, 0.36, 0.55);
      closeGun.rotation.order = "YXZ";
      closeGun.add(ball(STEEL_PALE, 0.42, 0.42, 0.42));
      closeGun.add(ball("#8fe6ff", 0.2, 0.2, 0.1, 0, 0.02, 0.18, false));
      for (const s of [-1, 1]) {
        closeGun.add(limb(GUNMETAL, 0.035, [s * 0.13, -0.03, 0.12], [s * 0.13, -0.03, 0.66]));
        closeGun.add(cyl(GUNMETAL, 0.05, 0.1, s * 0.13, -0.03, 0.68, Math.PI / 2));
      }
      body.add(closeGun);
      // The sniping gun: long, out of a port in its side behind the wing. It slides out of whichever side it's firing
      // from and points down at the ground (main.ts sideGun; sim.ts snipeMount is the same spot).
      for (const s of [-1, 1]) {
        const port = ball(GUNMETAL, 0.07, 0.3, 0.46, s * 0.315, 1.02, -1.2);
        port.rotation.y = -s * 0.17;
        add(port);
      }
      gun = new THREE.Group();
      gun.position.set(0.3, 1.0, -1.2);
      gun.rotation.order = "YXZ";
      gun.add(ball(STEEL_DARK, 0.24, 0.22, 0.26));
      gun.add(limb(GUNMETAL, 0.045, [0, 0, 0.1], [0, 0, 1.1]));
      gun.add(cyl(GUNMETAL, 0.07, 0.4, 0, 0, 0.34, Math.PI / 2));
      gun.add(rbox(GUNMETAL, 0.14, 0.1, 0.18, 0, 0, 1.13, 0.03));
      gun.add(cyl(BLOOD, 0.052, 0.06, 0, 0, 0.85, Math.PI / 2, 0, 0, false));
      body.add(gun);

      // The bat at the controls, under a glass dome with a metal frame.
      add(ball(FUR, 0.56, 0.5, 0.5, 0, 1.22, 0.72));
      add(ball(FUR_PALE, 0.38, 0.34, 0.24, 0, 1.24, 0.9));
      add(rbox(GUNMETAL, 0.5, 0.06, 0.1, 0, 1.24, 1.16, 0.02));
      for (const s of [-1, 1]) add(ball(FUR, 0.16, 0.14, 0.3, s * 0.24, 1.26, 1.0));
      scarf(body, team, 1.42, 0.72, 0.5, 0.46);
      head.position.set(0, 1.56, 0.8);
      head.add(ball(FUR, 0.66, 0.6, 0.6));
      head.add(ball(FUR_PALE, 0.34, 0.22, 0.2, 0, -0.12, 0.24));
      for (const s of [-1, 1]) {
        head.add(cone(FUR, 0.15, 0.42, s * 0.21, 0.35, -0.08, -0.3, 0, -s * 0.3));
        head.add(cone("#c9476a", 0.085, 0.28, s * 0.21, 0.335, 0.0, -0.3, 0, -s * 0.3, false));
        // Long fangs.
        head.add(cone(WHITE, 0.036, 0.14, s * 0.07, -0.23, 0.32, Math.PI, 0, 0, false));
      }
      head.add(ball("#2b2034", 0.12, 0.07, 0.07, 0, -0.05, 0.345, false));
      eyes(head, 0.145, 0.06, 0.25, 0.105, "#ff3b2a");
      // A scowl.
      for (const s of [-1, 1]) {
        const brow = rbox("#2b2034", 0.21, 0.055, 0.07, s * 0.15, 0.175, 0.3, 0.02);
        brow.rotation.z = s * 0.38;
        head.add(brow);
      }
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
        new THREE.MeshToonMaterial({ color: "#a9d4e6", gradientMap: RAMP, transparent: true, opacity: 0.2, depthWrite: false }),
      );
      dome.position.set(0, 1.3, 0.8);
      dome.scale.set(0.98, 1.66, 1.24);
      dome.userData.keep = true;
      dome.userData.glass = true;
      dome.name = "dome";
      // Over the bat's fur, which blends too.
      dome.renderOrder = 1;
      add(dome);
      for (const z of [-0.42, 0.0, 0.42]) {
        const across = Math.sqrt(1 - (z / 0.62) ** 2);
        const arch = Array.from({ length: 9 }, (_, k) => {
          const a = (k / 8) * Math.PI;
          return [Math.cos(a) * 0.49 * across, 1.3 + Math.sin(a) * 0.83 * across, 0.8 + z] as const;
        });
        add(part(barGeo(arch, 0.018), STEEL_DARK, false));
      }
      add(part(barGeo(Array.from({ length: 11 }, (_, k) => {
        const a = (k / 10) * Math.PI;
        return [0, 1.3 + Math.sin(a) * 0.83, 0.8 + Math.cos(a) * 0.62] as const;
      }), 0.018), STEEL_DARK, false));
      const sill = Array.from({ length: 16 }, (_, k) => {
        const a = (k / 16) * Math.PI * 2;
        return [Math.cos(a) * 0.49, 1.24, 0.8 + Math.sin(a) * 0.62] as const;
      });
      add(part(barGeo(sill, 0.032, true), STEEL_DARK, false));
      flagMount.position.set(0, 1.62, -0.75);
      // Model it big, fly it a little smaller, so it doesn't fill a phone's view from behind.
      for (const o of [...body.children, flagMount]) {
        o.position.multiplyScalar(0.9);
        o.scale.multiplyScalar(0.9);
      }
      style = "fly";
      break;
    }
    case "frog": {
      // A robot that changes its shape: standing, it's a fighter with a sword and a shield; folded down (see
      // mechpose.ts) the same plates make a hopping frog. Green armor over a dark frame, bare steel at the joints,
      // the team's color on its chest, shoulders, knees and shield, and a lime glow in its eyes, core and blade.
      const HULL = "#4bc463";
      const HULL_DARK = "#2a7d47";
      const STEEL = "#c3ccd9";
      const PALE = "#eef2f7";
      const FRAME = "#39404f";
      const GLOW = "#d6ff4f";
      const tilt = (o: THREE.Mesh, rx: number, ry = 0, rz = 0) => {
        o.rotation.set(rx, ry, rz);
        return o;
      };
      /** A bare light: no outline, and it stays bright. */
      const lamp = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
        const m = plate(GLOW, sx, sy, sz, x, y, z);
        m.userData.ink = false;
        return m;
      };
      const joint = (name: MechPart, on: THREE.Object3D, x: number, y: number, z: number, ...parts: THREE.Object3D[]) => {
        const g = new THREE.Group();
        g.name = `mech_${name}`;
        g.position.set(x, y, z);
        // Turned about its own upright first, then up and down.
        g.rotation.order = "YXZ";
        g.add(...parts);
        on.add(g);
        (mech ??= {} as Record<MechPart, THREE.Group>)[name] = g;
        return g;
      };
      const { hipY, hipX, thigh, shin, waist, shoulderX, shoulderY, arm, fore, neck } = MECH;
      // The hips: a block on a cross axle.
      add(plate(FRAME, 0.4, 0.22, 0.36, 0, hipY - 0.01, 0, 1.15), plate(HULL_DARK, 0.24, 0.26, 0.12, 0, hipY - 0.03, 0.2, 1.4));
      add(cyl(STEEL, 0.1, hipX * 2 + 0.12, 0, hipY, 0, 0, 0, Math.PI / 2));
      const torso = joint(
        "torso", body, 0, waist, 0,
        // The waist: a steel spine with a ram either side.
        cyl(FRAME, 0.17, 0.24, 0, 0.1, 0),
        ...[-1, 1].map((s) => limb(STEEL, 0.045, [s * 0.2, 0, 0.08], [s * 0.26, 0.28, 0.1])),
        // The chest, broad at the shoulders, with two hood plates in the team color over a vent and the core between.
        plate(HULL, 0.74, 0.56, 0.52, 0, 0.5, 0, 1.36, 1.12),
        plate(FRAME, 0.5, 0.2, 0.1, 0, 0.33, 0.27, 1.15),
        ...[-1, 0, 1].map((k) => plate(STEEL, 0.38, 0.025, 0.05, 0, 0.33 + k * 0.055, 0.32)),
        ...[-1, 1].map((s) => tilt(plate(team, 0.36, 0.32, 0.12, s * 0.24, 0.6, 0.3, 1.15), -0.16, s * 0.22)),
        ...[-1, 1].map((s) => lamp(0.16, 0.05, 0.05, s * 0.29, 0.69, 0.355)),
        tilt(plate(FRAME, 0.2, 0.2, 0.1, 0, 0.55, 0.34), 0, 0, Math.PI / 4),
        tilt(lamp(0.12, 0.12, 0.06, 0, 0.55, 0.39), 0, 0, Math.PI / 4),
        // The collar, and the shoulder axles.
        plate(FRAME, 0.5, 0.14, 0.38, 0, 0.82, 0.02, 0.8),
        cyl(FRAME, 0.12, shoulderX * 2, 0, shoulderY, 0, 0, 0, Math.PI / 2),
        // The pack on its back: an engine with two thrusters, and a pair of folded fins.
        plate(FRAME, 0.56, 0.46, 0.2, 0, 0.52, -0.34, 1.1),
        plate(HULL_DARK, 0.3, 0.36, 0.1, 0, 0.54, -0.46),
        ...[-1, 1].flatMap((s) => [
          tilt(cyl(STEEL, 0.1, 0.26, s * 0.22, 0.3, -0.44), 0.35),
          tilt(cyl(GLOW, 0.07, 0.04, s * 0.22, 0.17, -0.49, 0, 0, 0, false), 0.35),
          tilt(plate(HULL, 0.07, 0.5, 0.24, s * 0.4, 0.86, -0.4, 1, 0.4, -0.08), -0.25, 0, -s * 0.42),
          tilt(plate(team, 0.085, 0.14, 0.2, s * 0.44, 0.94, -0.44, 1, 0.8), -0.25, 0, -s * 0.42),
        ]),
      );
      for (const s of [-1, 1]) {
        // The leg: a steel thigh on a drum of a hip with an armored haunch outside it, then a big boot of a shin with
        // a knee guard, a vented calf and a wide split foot.
        const leg = joint(
          s > 0 ? "legL" : "legR", body, s * hipX, hipY, 0,
          cyl(FRAME, 0.14, 0.2, s * 0.02, 0, 0, 0, 0, Math.PI / 2),
          plate(STEEL, 0.17, thigh, 0.19, s * 0.02, -thigh / 2, 0),
          plate(HULL, 0.17, 0.42, 0.42, s * 0.16, -0.14, 0.01, 1, 0.75),
          plate(HULL_DARK, 0.06, 0.2, 0.22, s * 0.26, -0.14, 0.01),
          limb(FRAME, 0.035, [s * 0.02, -0.06, -0.13], [s * 0.02, -thigh + 0.02, -0.11]),
        );
        joint(
          s > 0 ? "shinL" : "shinR", leg, s * 0.02, -thigh, 0,
          cyl(FRAME, 0.115, 0.26, 0, 0, 0, 0, 0, Math.PI / 2),
          tilt(plate(team, 0.24, 0.2, 0.1, 0, 0.01, 0.16, 0.7), -0.2),
          plate(HULL, 0.32, 0.36, 0.34, 0, -0.27, 0, 0.74, 0.72),
          plate(FRAME, 0.18, 0.22, 0.08, 0, -0.26, -0.17),
          plate(STEEL, 0.2, 0.05, 0.05, 0, -0.32, 0.17),
          plate(STEEL, 0.2, 0.05, 0.05, 0, -0.24, 0.15),
          plate(PALE, 0.34, 0.13, 0.36, 0, -shin + 0.075, -0.02, 0.85, 0.85),
          ...[-1, 1].map((f) => tilt(plate(STEEL, 0.15, 0.1, 0.3, f * 0.1, -shin + 0.06, 0.28, 1, 0.55, -0.05), 0, f * 0.2)),
        );
      }
      for (const s of [-1, 1]) {
        // The arm: a big stepped shoulder with the team's stripe over a steel upper arm, then a boxy forearm and a fist.
        const upper = joint(
          s > 0 ? "armL" : "armR", torso, s * shoulderX, shoulderY, 0,
          plate(HULL, 0.36, 0.34, 0.42, s * 0.05, 0.05, 0, 0.8, 0.85),
          plate(team, 0.38, 0.09, 0.44, s * 0.05, 0.0, 0, 0.98, 0.98),
          tilt(plate(HULL_DARK, 0.1, 0.24, 0.26, s * 0.24, 0.12, -0.02, 1, 0.6), 0, 0, -s * 0.25),
          plate(STEEL, 0.15, arm - 0.02, 0.16, 0, -arm / 2 - 0.02, 0),
        );
        joint(
          s > 0 ? "foreL" : "foreR", upper, 0, -arm, 0,
          cyl(FRAME, 0.1, 0.22, 0, 0, 0, 0, 0, Math.PI / 2),
          plate(PALE, 0.26, 0.28, 0.27, 0, -0.17, 0, 0.8, 0.85),
          plate(HULL_DARK, 0.06, 0.2, 0.16, s * 0.14, -0.17, 0),
          plate(FRAME, 0.18, 0.17, 0.2, 0, -fore, 0),
          // Three steel fingers, which are its front toes as a frog.
          ...[-1, 0, 1].map((f) => plate(STEEL, 0.055, 0.1, 0.1, f * 0.065, -fore - 0.05, 0.09)),
        );
      }
      // The sword: a powered blade that slides up out of its guard: a dark spine with a lit edge down each side.
      joint(
        "blade", mech!.foreR, 0, -fore, 0,
        limb(FRAME, 0.05, [0, -0.17, 0], [0, 0.14, 0]),
        plate(STEEL, 0.12, 0.08, 0.12, 0, -0.2, 0),
        plate(HULL_DARK, 0.34, 0.12, 0.16, 0, 0.19, 0, 1.5),
        plate(team, 0.14, 0.14, 0.18, 0, 0.2, 0),
        plate(STEEL, 0.15, 0.94, 0.07, 0, 0.72, 0, 0.9),
        plate(FRAME, 0.05, 0.8, 0.09, 0, 0.7, 0),
        ...[-1, 1].map((e) => {
          const edge = plate(GLOW, 0.05, 0.96, 0.04, e * 0.095, 0.74, 0, 0.8);
          return edge;
        }),
        plate(STEEL, 0.19, 0.24, 0.07, 0, 1.3, 0, 0.08),
      );
      // The shield: a tall hinged plate with a wing folded back either side, armored in the team color round a lit core.
      joint(
        "shield", torso, 0.28, 0.2, 0.72,
        plate(FRAME, 0.5, 0.92, 0.08, 0, 0, 0, 0.9),
        plate(team, 0.4, 0.44, 0.08, 0, 0.2, 0.05, 0.86),
        plate(team, 0.3, 0.34, 0.08, 0, -0.24, 0.05, 1.3),
        ...[-1, 1].flatMap((e) => [
          tilt(plate(PALE, 0.24, 0.74, 0.08, e * 0.33, 0.02, -0.05, 1, 1), 0, e * 0.5),
          tilt(plate(STEEL, 0.07, 0.8, 0.1, e * 0.44, 0.02, -0.11), 0, e * 0.5),
          tilt(plate(FRAME, 0.05, 0.1, 0.1, e * 0.24, 0.26, 0.03), 0, e * 0.3),
          tilt(plate(FRAME, 0.05, 0.1, 0.1, e * 0.24, -0.22, 0.03), 0, e * 0.3),
        ]),
        plate(STEEL, 0.36, 0.07, 0.1, 0, 0.45, 0.02),
        tilt(plate(FRAME, 0.2, 0.2, 0.08, 0, 0.0, 0.08), 0, 0, Math.PI / 4),
        tilt(lamp(0.12, 0.12, 0.06, 0, 0.0, 0.12), 0, 0, Math.PI / 4),
      );
      // Its head: a frog's, in plates. A wide snout over a grille of a jaw, lamps for eyes up in their own housings
      // under slanted brows, a crest down the middle and an aerial at each ear.
      head.position.set(0, waist + neck, 0.04);
      head.add(cyl(FRAME, 0.14, 0.2, 0, -0.24, -0.02));
      head.add(plate(HULL, 0.66, 0.3, 0.58, 0, 0.05, 0.02, 0.88, 0.8, -0.04));
      head.add(plate(FRAME, 0.62, 0.07, 0.52, 0, -0.12, 0.05));
      head.add(plate(PALE, 0.5, 0.13, 0.46, 0, -0.2, 0.05, 1.2, 1.15));
      for (let k = -2; k <= 2; k++) head.add(plate(STEEL, 0.05, 0.07, 0.04, k * 0.1, -0.125, 0.31));
      for (const s of [-1, 1]) {
        // (A ball in each housing, for the eye to sit in and take its lid's color from.)
        head.add(ball(HULL, 0.32, 0.32, 0.3, s * 0.21, 0.25, 0.08));
        head.add(cyl(FRAME, 0.175, 0.16, s * 0.21, 0.25, 0.1, Math.PI / 2));
        head.add(cyl(STEEL, 0.13, 0.12, s * 0.35, 0.02, -0.04, 0, 0, Math.PI / 2));
        head.add(tilt(plate(STEEL, 0.045, 0.34, 0.12, s * 0.42, 0.18, -0.07, 1, 0.5, -0.04), -0.2, 0, -s * 0.12));
      }
      eyes(head, 0.21, 0.25, 0.165, 0.125, GLOW);
      for (const s of [-1, 1]) head.add(tilt(plate(team, 0.34, 0.08, 0.3, s * 0.215, 0.405, 0.13, 0.9), 0.12, 0, s * 0.3));
      head.add(plate(team, 0.09, 0.16, 0.5, 0, 0.27, -0.1, 0.6, 0.6, -0.06));
      for (const m of head.children) if (m.userData.color === HULL && m.userData.round) m.userData.soft = 0;
      // At rest: knees a little bent, the shield arm up across its front and the sword held ready.
      mech!.armL.rotation.set(-0.5, -0.45, 0);
      mech!.foreL.rotation.set(-1, 0, 0);
      mech!.armR.rotation.set(0.2, 0.25, 0);
      mech!.foreR.rotation.set(-1.3, 0, 0);
      mech!.blade.rotation.set(1.5, 0, 0);
      flagMount.position.set(0, 1.7, -0.6);
      break;
    }
    case "axolotl": {
      // A rescue helicopter (see helimodel.ts).
      const heli = buildRescueHeli(team, body);
      rotors.push(heli.rotor);
      tailRotor = heli.fan;
      // Pastel-pink Axolotl pilot perched in the cockpit with feathery external gills & medic cap
      add(ball("#ffb6cf", 0.66, 0.6, 0.62, 0, 1.15, 0.25));
      add(ball("#ffdce8", 0.44, 0.4, 0.24, 0, 1.12, 0.48, false));
      head.position.set(0, 1.46, 0.34);
      head.add(ball("#ffc4da", 0.78, 0.64, 0.7));
      // 3 feathery coral-pink gill stalks on each side of the Axolotl's head
      for (const s of [-1, 1]) {
        const angles = [0.42, 0.05, -0.32];
        for (let k = 0; k < 3; k++) {
          const a = angles[k];
          const gx = s * 0.34;
          const gy = 0.04 + (1 - k) * 0.16;
          const tipX = s * (0.76 - Math.abs(k - 1) * 0.06);
          const tipY = gy + Math.sin(a) * 0.22;
          head.add(limb("#ff5c93", 0.055, [gx, gy, -0.02], [tipX, tipY, -0.08]));
          head.add(ball("#ff82ad", 0.16, 0.14, 0.14, tipX, tipY, -0.08, false));
        }
      }
      // Big friendly eyes, rosy cheeks, wide happy smile
      eyes(head, 0.19, 0.06, 0.3, 0.12);
      blush(head, 0.3, -0.08, 0.28);
      head.add(ball("#a84068", 0.24, 0.055, 0.06, 0, -0.1, 0.34, false));
      // Tiny white medic cap with red cross
      head.add(rbox("#ffffff", 0.46, 0.16, 0.34, 0, 0.36, 0.02, 0.05));
      head.add(rbox("#e8455b", 0.16, 0.05, 0.06, 0, 0.38, 0.19, 0.01));
      head.add(rbox("#e8455b", 0.05, 0.13, 0.06, 0, 0.38, 0.19, 0.01));
      flagMount.position.set(0, 1.55, -0.95);
      style = "fly";
      break;
    }
    case "parrot": {
      // AH-64 Apache-inspired attack helicopter in matte olive drab with twin turbine nacelles, stub wings
      // holding dual side machine guns + outboard honeycomb rocket pods + inboard ground-attack missile racks,
      // chin TADS sensor turret, wheeled landing gear, 4-blade main rotor, X tail rotor, and a Scarlet Macaw
      // Parrot pilot visible inside the faceted armored glass canopy.
      const OLIVE = "#4b5342";
      const OLIVE_DARK = "#363c30";
      const GUNMETAL = "#252924";
      const LENS = "#6b47a8";
      const PARROT_RED = "#e63946";
      const PARROT_GOLD = "#ffd166";
      const PARROT_BLUE = "#1d84e8";
      const PARROT_BEAK = "#f4ead5";

      // Wheeled Apache landing gear (two main gear struts + tires + small tail wheel).
      for (const s of [-1, 1]) {
        add(limb(OLIVE_DARK, 0.055, [s * 0.42, 0.66, 0.48], [s * 0.56, 0.24, 0.54]));
        add(limb(GUNMETAL, 0.036, [s * 0.34, 0.68, 0.24], [s * 0.54, 0.28, 0.5]));
        add(cyl(TIRE, 0.22, 0.13, s * 0.58, 0.22, 0.54, 0, 0, Math.PI / 2));
        add(cyl(OLIVE_DARK, 0.11, 0.145, s * 0.58, 0.22, 0.54, 0, 0, Math.PI / 2));
      }
      add(limb(OLIVE_DARK, 0.035, [0, 0.94, -1.88], [0, 0.52, -1.96]));
      add(cyl(TIRE, 0.1, 0.07, 0, 0.48, -1.96, 0, 0, Math.PI / 2));

      // Armored olive-drab main fuselage, side avionics sponsons, and team stripe.
      add(rbox(OLIVE, 0.94, 0.56, 2.02, 0, 0.92, 0.08, 0.09));
      add(rbox(OLIVE_DARK, 0.78, 0.26, 1.72, 0, 0.64, 0.18, 0.06));
      for (const s of [-1, 1]) {
        // Bulky forward avionics cheeks flanking the lower cockpit (signature Apache nose silhouette).
        add(rbox(OLIVE, 0.36, 0.32, 1.32, s * 0.52, 0.76, 0.36, 0.06));
        add(rbox(team, 0.07, 0.12, 1.12, s * 0.69, 0.79, 0.24, 0.02));
      }
      // Upper spine / transmission housing behind cockpit.
      add(rbox(OLIVE, 0.74, 0.42, 1.12, 0, 1.36, -0.34, 0.08));
      add(rbox(OLIVE_DARK, 0.58, 0.22, 0.82, 0, 1.62, -0.22, 0.05));

      // Chin TADS/PNVS sensor turret with optical lens + under-chin chain gun detail.
      add(rbox(OLIVE_DARK, 0.54, 0.24, 0.34, 0, 0.8, 1.18, 0.05));
      add(cyl(OLIVE, 0.15, 0.26, 0.12, 0.78, 1.32, Math.PI / 2));
      add(cyl(LENS, 0.09, 0.06, 0.12, 0.78, 1.44, Math.PI / 2));
      add(rbox(OLIVE, 0.22, 0.22, 0.26, -0.14, 0.78, 1.3, 0.04));
      add(cyl(GUNMETAL, 0.11, 0.18, 0, 0.97, 1.24, Math.PI / 2));
      // Under-chin turret mount + short stabilizer detail.
      add(rbox(GUNMETAL, 0.26, 0.18, 0.28, 0, 0.48, 0.74, 0.03));
      add(limb(GUNMETAL, 0.04, [0, 0.44, 0.82], [0, 0.41, 1.24]));

      // Twin side turbofan engine nacelles flanking the upper cockpit with dark round intakes.
      for (const s of [-1, 1]) {
        add(rbox(OLIVE, 0.52, 0.46, 1.18, s * 0.66, 1.26, -0.16, 0.14));
        add(cyl(OLIVE_DARK, 0.2, 0.18, s * 0.66, 1.26, 0.42, Math.PI / 2));
        add(cyl(GUNMETAL, 0.14, 0.12, s * 0.66, 1.26, 0.48, Math.PI / 2));
        add(ball(OLIVE_DARK, 0.11, 0.11, 0.16, s * 0.66, 1.26, 0.51, false));
        // Rear exhaust duct & wire cutter / sensor boom.
        add(cyl(GUNMETAL, 0.13, 0.24, s * 0.66, 1.24, -0.8, Math.PI / 2));
        add(limb(GUNMETAL, 0.024, [s * 0.74, 1.48, 0.18], [s * 0.96, 1.54, 0.26]));
      }

      // Wide stub wings on both sides carrying dual side MGs, outboard rocket pods, and inboard missile racks.
      for (const s of [-1, 1]) {
        // Tapered stub wing + team wingtip pod.
        add(rbox(OLIVE, 1.22, 0.14, 0.62, s * 1.06, 0.98, 0.12, 0.04));
        add(rbox(OLIVE_DARK, 0.28, 0.18, 0.48, s * 1.66, 0.96, 0.12, 0.05));
        add(rbox(team, 0.26, 0.1, 0.22, s * 1.68, 1.03, 0.12, 0.02));

        // Dual side-mounted machine guns on BOTH stub wings (receiver + twin barrels + muzzle brakes).
        add(rbox(GUNMETAL, 0.2, 0.18, 0.64, s * 1.15, 0.84, 0.28, 0.03));
        add(limb(GUNMETAL, 0.036, [s * 1.11, 0.83, 0.54], [s * 1.11, 0.81, 1.24]));
        add(limb(GUNMETAL, 0.036, [s * 1.19, 0.83, 0.54], [s * 1.19, 0.81, 1.24]));
        add(cyl(METAL, 0.048, 0.09, s * 1.11, 0.81, 1.26, Math.PI / 2));
        add(cyl(METAL, 0.048, 0.09, s * 1.19, 0.81, 1.26, Math.PI / 2));

        // Outboard Hydra 70 cylindrical rocket pod with dark honeycomb front face.
        add(rbox(OLIVE_DARK, 0.1, 0.28, 0.28, s * 1.52, 0.82, 0.12, 0.02));
        add(cyl(OLIVE, 0.2, 0.72, s * 1.52, 0.66, 0.14, Math.PI / 2));
        add(cyl(GUNMETAL, 0.18, 0.08, s * 1.52, 0.66, 0.5, Math.PI / 2));
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          add(ball("#121412", 0.055, 0.055, 0.04, s * 1.52 + Math.cos(a) * 0.1, 0.66 + Math.sin(a) * 0.1, 0.54, false));
        }

        // Inboard pylon + twin ground-attack missiles with yellow warhead bands.
        add(rbox(OLIVE_DARK, 0.1, 0.26, 0.3, s * 0.84, 0.8, 0.14, 0.02));
        for (const row of [-0.08, 0.08]) {
          const mx = s * 0.84 + row;
          const my = 0.64 - Math.abs(row) * 0.5;
          add(cyl(GUNMETAL, 0.052, 0.68, mx, my, 0.22, Math.PI / 2));
          add(cone(OLIVE_DARK, 0.052, 0.14, mx, my, 0.61, Math.PI / 2));
          add(cyl("#e8c84a", 0.056, 0.06, mx, my, 0.44, Math.PI / 2));
        }
      }

      // Armored cockpit frame struts + faceted translucent Apache canopy (Parrot pilot visible inside!).
      for (const s of [-1, 1]) {
        add(limb(GUNMETAL, 0.032, [s * 0.34, 1.12, 1.02], [s * 0.28, 1.66, 0.32]));
        add(limb(GUNMETAL, 0.028, [s * 0.42, 1.12, 0.42], [s * 0.34, 1.64, -0.02]));
      }
      add(rbox(GUNMETAL, 0.6, 0.05, 0.06, 0, 1.66, 0.32, 0.01));
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.54, 0.96),
        new THREE.MeshToonMaterial({ color: "#9fd6dc", gradientMap: RAMP, transparent: true, opacity: 0.26, depthWrite: false }),
      );
      canopy.position.set(0, 1.38, 0.48);
      canopy.rotation.x = 0.22;
      canopy.userData.keep = true;
      add(canopy);

      // Tail boom, vertical swept tailfin (with team color stripe), horizontal stabilator, and X-4-blade tail rotor.
      add(limb(OLIVE, 0.2, [0, 1.12, -0.82], [0, 1.2, -2.08]));
      const tailFin = rbox(OLIVE, 0.12, 0.86, 0.48, 0, 1.48, -1.96, 0.04);
      tailFin.rotation.x = -0.22;
      add(tailFin);
      const tailTeam = rbox(team, 0.135, 0.24, 0.42, 0, 1.72, -2.04, 0.02);
      tailTeam.rotation.x = -0.22;
      add(tailTeam);
      add(rbox(OLIVE_DARK, 0.96, 0.07, 0.28, 0, 1.16, -1.84, 0.02));
      // X-angled 4-blade Apache tail rotor.
      tailRotor = new THREE.Group();
      tailRotor.position.set(0.18, 1.56, -2.02);
      tailRotor.add(cyl(GUNMETAL, 0.08, 0.12, 0, 0, 0, 0, 0, Math.PI / 2));
      const tb1 = rbox(GUNMETAL, 0.04, 0.72, 0.08, 0.04, 0, 0, 0.01);
      tb1.rotation.x = 0.45;
      tailRotor.add(tb1);
      const tb2 = rbox(GUNMETAL, 0.04, 0.72, 0.08, 0.07, 0, 0, 0.01);
      tb2.rotation.x = -0.75;
      tailRotor.add(tb2);
      body.add(tailRotor);

      // Heavy 4-blade main rotor mast, swashplate, mast cap, and 4 long blades with yellow/team tips.
      add(cyl(GUNMETAL, 0.1, 0.56, 0, 1.88, -0.18));
      add(cyl(OLIVE_DARK, 0.22, 0.08, 0, 1.84, -0.18));
      const mainRotor = new THREE.Group();
      mainRotor.position.set(0, 2.16, -0.18);
      mainRotor.add(cyl(GUNMETAL, 0.24, 0.14, 0, 0, 0));
      mainRotor.add(cyl(OLIVE_DARK, 0.16, 0.16, 0, 0.13, 0));
      mainRotor.add(rbox(GUNMETAL, 3.55, 0.05, 0.19, 0, 0.03, 0, 0.015));
      mainRotor.add(rbox(GUNMETAL, 0.19, 0.05, 3.55, 0, 0.03, 0, 0.015));
      for (const s of [-1, 1]) {
        mainRotor.add(rbox(PARROT_GOLD, 0.26, 0.055, 0.2, s * 1.62, 0.03, 0, 0.01));
        mainRotor.add(rbox(team, 0.2, 0.055, 0.26, 0, 0.03, s * 1.62, 0.01));
      }
      body.add(mainRotor);
      rotors.push(mainRotor);

      // Scarlet Macaw Parrot pilot inside the cockpit!
      add(ball(PARROT_RED, 0.48, 0.44, 0.46, 0, 1.16, 0.42));
      for (const s of [-1, 1]) {
        // Bright gold & cobalt-blue macaw wing feathers tucked on the cockpit shoulders.
        add(ball(PARROT_GOLD, 0.16, 0.24, 0.26, s * 0.24, 1.16, 0.36, false));
        add(ball(PARROT_BLUE, 0.12, 0.2, 0.24, s * 0.26, 1.08, 0.28, false));
      }
      head.position.set(0, 1.44, 0.48);
      head.add(ball(PARROT_RED, 0.56, 0.52, 0.54));
      // White macaw cheek patches.
      for (const s of [-1, 1]) head.add(ball("#fff9f0", 0.16, 0.2, 0.2, s * 0.2, 0.02, 0.14, false));
      // Expressive blink/smile eyes (required by critters.test.ts!).
      eyes(head, 0.15, 0.05, 0.24, 0.1);
      // Iconic curved hooked parrot beak (ivory upper hook + dark lower mandible).
      const upperBeak = cone(PARROT_BEAK, 0.11, 0.24, 0, -0.02, 0.34, Math.PI * 0.62);
      head.add(upperBeak);
      head.add(ball(GUNMETAL, 0.12, 0.09, 0.12, 0, -0.1, 0.28, false));
      // Bold tropical head crest feathers + tiny pilot headset earcups.
      head.add(ball(PARROT_RED, 0.14, 0.2, 0.22, 0, 0.3, -0.02, false));
      head.add(ball(PARROT_GOLD, 0.1, 0.16, 0.18, 0, 0.34, -0.1, false));
      for (const s of [-1, 1]) head.add(cyl(GUNMETAL, 0.09, 0.06, s * 0.28, 0.02, -0.02, 0, 0, Math.PI / 2));

      flagMount.position.set(0, 1.58, -1.15);
      style = "fly";
      break;
    }
    case "raven": {
      // A small stealth jet, all flat facets and sharp sweeps in matte slate, flown by a raven in an open cockpit.
      // No real plane's markings: team-colored wingtips and fin tips, and a warm-tinted windscreen.
      const JET = "#5a6274";
      const JET_DARK = "#3d4352";
      const HOLE = "#262a35";
      const parts: THREE.Mesh[] = [];
      const put = (...m: THREE.Mesh[]) => parts.push(...m);
      // Fuselage, flat-sided shoulders with the intakes, and a wide flat nose.
      put(rbox(JET, 0.64, 0.42, 2.7, 0, 0.9, -0.1, 0.16));
      for (const s of [-1, 1]) {
        const shoulder = rbox(JET, 0.44, 0.36, 1.5, s * 0.46, 0.86, -0.05, 0.1);
        shoulder.rotation.y = s * 0.06;
        put(shoulder);
        const intake = rbox(HOLE, 0.36, 0.26, 0.1, s * 0.5, 0.86, 0.72, 0.04);
        intake.rotation.y = s * 0.35;
        put(intake);
      }
      const nose = cone(JET, 0.33, 1.05, 0, 0.92, 1.75, Math.PI / 2);
      nose.scale.z = 0.36;
      put(nose);
      put(rbox(JET_DARK, 0.5, 0.06, 1.6, 0, 1.12, -0.6, 0.03));
      for (const s of [-1, 1]) {
        // Diamond wings: a broad root and a swept outer panel ending in a team-colored tip.
        put(rbox(JET, 1.0, 0.08, 1.55, s * 0.9, 0.84, -0.4, 0.03));
        const outer = rbox(JET, 1.15, 0.07, 0.8, s * 1.6, 0.84, -0.62, 0.03);
        outer.rotation.y = s * 0.5;
        put(outer);
        const tip = rbox(team, 0.34, 0.09, 0.42, s * 2.08, 0.84, -0.88, 0.03);
        tip.rotation.y = s * 0.5;
        put(tip);
        // Leading edge root extension, sweeping forward along the shoulders.
        const lerx = rbox(JET, 0.4, 0.06, 0.9, s * 0.62, 0.86, 0.5, 0.03);
        lerx.rotation.y = -s * 0.42;
        put(lerx);
        // Tailplanes.
        const tail = rbox(JET, 0.82, 0.06, 0.6, s * 0.78, 0.84, -1.5, 0.02);
        tail.rotation.y = s * 0.42;
        put(tail);
        // Twin fins, canted out and swept back, with team-colored tips.
        const fin = rbox(JET, 0.07, 0.78, 0.72, s * 0.48, 1.3, -1.25, 0.03);
        fin.rotation.set(-0.32, 0, -s * 0.42);
        put(fin);
        const finTip = rbox(team, 0.08, 0.18, 0.5, s * 0.63, 1.63, -1.4, 0.03);
        finTip.rotation.set(-0.32, 0, -s * 0.42);
        put(finTip);
        // Flat engine nozzles, glowing.
        put(rbox(HOLE, 0.36, 0.28, 0.32, s * 0.22, 0.86, -1.55, 0.06));
        put(ball("#ffb347", 0.26, 0.2, 0.32, s * 0.22, 0.86, -1.75, false));
        // Twin minigun barrels under the nose.
        put(limb(METAL, 0.05, [s * 0.2, 0.72, 0.8], [s * 0.2, 0.72, 1.55]));
        put(cyl(JET_DARK, 0.09, 0.3, s * 0.2, 0.72, 0.85, Math.PI / 2));
      }
      // Warm-tinted windscreen in front of the open cockpit, and its rim.
      const screen = ball("#ffd27a", 0.62, 0.34, 0.5, 0, 1.2, 0.95);
      screen.rotation.x = -0.35;
      put(screen);
      put(rbox(JET_DARK, 0.7, 0.12, 0.9, 0, 1.12, 0.45, 0.05));
      // The raven: glossy blue-black feathers, sitting tall in the cockpit.
      put(ball("#2f3447", 0.66, 0.62, 0.62, 0, 1.38, 0.42));
      put(ball("#4a5170", 0.42, 0.42, 0.2, 0, 1.36, 0.68, false));
      for (const s of [-1, 1]) put(ball("#2f3447", 0.18, 0.42, 0.36, s * 0.36, 1.36, 0.42));
      for (const m of parts) {
        // Model it big, fly it at toy size.
        m.position.multiplyScalar(0.82);
        m.scale.multiplyScalar(0.82);
        add(m);
      }
      head.position.set(0, 1.5, 0.36);
      head.add(ball("#33384d", 0.68, 0.64, 0.66));
      // Big curved beak, dark with a light tip.
      head.add(cone("#4a4f63", 0.13, 0.42, 0, -0.06, 0.46, Math.PI / 2 + 0.15));
      head.add(ball("#8a90a6", 0.08, 0.06, 0.08, 0, -0.12, 0.66, false));
      // Ruffled crest feathers.
      for (let k = 0; k < 3; k++) head.add(cone("#262a3b", 0.07, 0.26, (k - 1) * 0.1, 0.32, -0.12 - k * 0.04, -0.55 - k * 0.12, 0, (k - 1) * 0.3));
      eyes(head, 0.15, 0.08, 0.27, 0.11, "#8fd0ff");
      blush(head, 0.24, -0.08, 0.26);
      // Team-colored flight cap with goggles pushed up.
      head.add(ball(team, 0.7, 0.32, 0.68, 0, 0.2, -0.04));
      head.add(rbox("#2b3a55", 0.58, 0.07, 0.07, 0, 0.24, 0.27, 0.03));
      for (const s of [-1, 1]) head.add(ball("#ffd27a", 0.18, 0.13, 0.05, s * 0.14, 0.25, 0.31, false));
      scarf(body, team, 1.22, 0.38, 0.56, 0.52);
      flagMount.position.set(0, 1.25, -0.7);
      style = "fly";
      break;
    }
    case "turtle": {
      // A low tracked tank in moss green. Its turret is a turtle shell, scutes and all, with a long sniper barrel and
      // a scope; the turtle rides in the hatch on top. The anti-air pod folds away into the back of the shell, and a
      // little close-in gun stands on a post at the front of the hull, opposite it.
      const HULL = "#5d7f3e";
      const HULL_DARK = "#465f2e";
      const SHELL = "#7d9b46";
      const SCUTE = "#a4b85c";
      const GUN = "#3f4636";
      const SKIN = "#8fca6a";
      // Tracks: long rounded belts with tread blocks, and a sprocket wheel showing at the back of each.
      for (const s of [-1, 1]) {
        add(rbox(TIRE, 0.46, 0.56, 2.75, s * 0.8, 0.32, 0, 0.22));
        for (let k = 0; k < 7; k++) add(rbox("#2c2740", 0.5, 0.07, 0.16, s * 0.8, 0.61, -1.15 + k * 0.38, 0.02));
        add(rbox(HULL_DARK, 0.5, 0.08, 2.5, s * 0.8, 0.66, 0, 0.03));
        wheelAt(wheel(s * 1.04, 0.32, -0.95, 0.27, 0.12, "#c9a646"));
      }
      // Hull, with a sloped front plate and a team stripe.
      add(rbox(HULL, 1.25, 0.42, 2.4, 0, 0.66, -0.05, 0.12));
      const glacis = rbox(HULL, 1.2, 0.36, 0.6, 0, 0.68, 1.2, 0.1);
      glacis.rotation.x = 0.55;
      add(glacis);
      add(rbox(team, 1.27, 0.08, 0.5, 0, 0.8, -1.05, 0.03));
      for (const s of [-1, 1]) add(ball("#fff4c2", 0.16, 0.14, 0.08, s * 0.45, 0.72, 1.42, false));
      // The shell turret: a domed shell with raised scutes round a hatch, on a team-colored rim.
      add(ball(team, 1.5, 0.2, 1.72, 0, 0.92, -0.15));
      add(ball(SHELL, 1.4, 0.78, 1.62, 0, 1.0, -0.15));
      add(ball(SCUTE, 0.42, 0.14, 0.46, 0, 1.36, -0.62));
      for (const [x, z] of [[-0.42, 0.05], [0.42, 0.05], [-0.44, -0.55], [0.44, -0.55]] as const) {
        const scute = ball(SCUTE, 0.36, 0.12, 0.42, x, 1.26, z - 0.08);
        scute.rotation.z = -x * 0.7;
        add(scute);
      }
      add(cyl(HULL_DARK, 0.34, 0.1, 0, 1.38, -0.05));
      // The sniper barrel: long and thin, with a muzzle brake, tilting up and down from its mantlet as it aims (main.ts
      // turns it); and a scope along its left.
      add(cyl(HULL_DARK, 0.2, 0.36, 0, 1.08, 0.62, Math.PI / 2));
      gun = new THREE.Group();
      gun.position.set(0, 1.1, 0.62);
      gun.add(limb(GUN, 0.08, [0, 0, 0.08], [0, 0.02, 1.58]));
      gun.add(rbox(GUN, 0.26, 0.2, 0.32, 0, 0.02, 1.66, 0.04));
      body.add(gun);
      add(cyl(GUN, 0.07, 0.62, -0.36, 1.42, 0.3, Math.PI / 2));
      add(ball("#7fe8ff", 0.1, 0.1, 0.05, -0.36, 1.42, 0.62, false));
      for (const z of [0.1, 0.45]) add(limb(GUN, 0.03, [-0.36, 1.35, z], [-0.22, 1.27, z]));
      // The turtle's front flippers resting on the hatch rim.
      for (const s of [-1, 1]) {
        const flipper = ball(SKIN, 0.34, 0.1, 0.18, s * 0.34, 1.47, 0.18);
        flipper.rotation.y = s * 0.5;
        add(flipper);
      }
      head.position.set(0, 1.78, 0.02);
      head.add(ball(SKIN, 0.64, 0.58, 0.62));
      head.add(ball("#b9e08f", 0.44, 0.26, 0.24, 0, -0.14, 0.24));
      eyes(head, 0.15, 0.06, 0.26, 0.11);
      blush(head, 0.24, -0.1, 0.24);
      // Team-colored tank helmet with goggles.
      head.add(ball(team, 0.68, 0.34, 0.66, 0, 0.2, -0.03));
      head.add(rbox("#2b3a55", 0.58, 0.07, 0.07, 0, 0.24, 0.28, 0.03));
      for (const s of [-1, 1]) head.add(ball("#ffd27a", 0.17, 0.13, 0.05, s * 0.14, 0.25, 0.31, false));
      scarf(body, team, 1.5, 0.02, 0.6, 0.56);
      // The anti-air pod: a little launcher with three tubes and a radar dish, folded down into the back of the shell
      // until the turret is raised (main.ts lifts and turns it).
      turret = new THREE.Group();
      turret.position.set(0, 1.0, -0.7);
      turret.add(cyl(HULL_DARK, 0.14, 0.5, 0, 0.25, 0));
      turret.add(rbox(HULL, 0.62, 0.34, 0.6, 0, 0.62, 0, 0.08));
      for (const x of [-0.17, 0, 0.17]) {
        turret.add(cyl(GUN, 0.075, 0.62, x, 0.86, 0.08, Math.PI / 2 - 0.5));
        turret.add(ball("#e8455b", 0.12, 0.12, 0.06, x, 0.98, 0.34, false));
      }
      const dish = cyl("#c9ced8", 0.2, 0.04, 0.38, 0.82, -0.12, 0, 0, Math.PI / 2 - 0.3);
      turret.add(dish);
      turret.add(limb(GUN, 0.03, [0.28, 0.66, -0.12], [0.38, 0.82, -0.12]));
      body.add(turret);
      // The close-in gun: a stubby heavy barrel in a small housing with a team-colored ammo box, on a short post at
      // the front left corner of the hull, ahead of the shell (the anti-air pod's at the back), always out. It turns
      // about the top of its post (main.ts points it; sim.ts closeGunMount is the same spot).
      add(cyl(team, 0.13, 0.06, 0.5, 0.9, 0.85));
      add(cyl(HULL_DARK, 0.065, 0.26, 0.5, 1.02, 0.85));
      closeGun = new THREE.Group();
      closeGun.position.set(0.5, 1.14, 0.85);
      closeGun.rotation.order = "YXZ";
      closeGun.add(cyl(HULL_DARK, 0.15, 0.06, 0, 0.03, 0));
      closeGun.add(rbox(HULL, 0.3, 0.22, 0.38, 0, 0.15, 0.02, 0.06));
      closeGun.add(rbox(team, 0.12, 0.15, 0.2, 0.19, 0.13, -0.03, 0.03));
      closeGun.add(limb(GUN, 0.055, [0, 0.15, 0.18], [0, 0.15, 0.6]));
      closeGun.add(rbox(GUN, 0.13, 0.13, 0.12, 0, 0.15, 0.63, 0.03));
      body.add(closeGun);
      flagMount.position.set(0, 1.6, -1.05);
      break;
    }
    default:
      return yield* makeAnimal("lion", team);
  }
  if (!flagMount.parent) body.add(flagMount);
  body.name = "body";
  head.name = "head";
  flagMount.name = "flagMount";
  if (turret) turret.name = "turret";
  if (gun) gun.name = "gun";
  if (closeGun) closeGun.name = "closeGun";
  if (tailRotor) tailRotor.name = "tailRotor";
  if (blade) blade.name = "blade";
  if (bladeTop) bladeTop.name = "bladeTop";
  bladeWings.forEach((g, i) => (g.name = `bladeWing${i}`));
  treads.forEach((g, i) => (g.name = `tread${i}`));
  const smoky = exhaust.position.lengthSq() > 0;
  if (smoky) {
    exhaust.name = "exhaust";
    body.add(exhaust);
  }
  wings.forEach((w, i) => (w.name = `wing${i}`));
  wheels.forEach((w, i) => (w.name = `wheel${i}`));
  rotors.forEach((r, i) => (r.name = `rotor${i}`));
  props.forEach((r, i) => (r.name = `prop${i}`));
  doors.forEach((d, i) => (d.name = `door${i}`));
  talons.forEach((d, i) => (d.name = `talon${i}`));
  axles.forEach((g, i) => (g.name = `axle${i}`));
  // (Not up through a hard helmet, nor on top of a mane or a sleek panther.)
  if (FURRY.has(id) && !HARD_HATS.has(id) && id !== "lion" && id !== "panther") tuft(head, team);
  // How soft each part is and the shade the parts cast on each other, worked out over the whole animal at rest
  // before its groups are baked down (see plush.ts).
  const mine = plushFor(id, team, root, body, head, wings);
  const kept = teamShades.get(id);
  if (kept) mine.shades = kept;
  yield;
  // Bake: each group of still parts becomes one outlined mesh.
  const keepSet = new Set<THREE.Object3D>([
    head,
    flagMount,
    ...wings,
    ...wheels,
    ...rotors,
    ...(mech ? Object.values(mech) : []),
    ...(moto ? Object.values(moto) : []),
    ...(sled ? Object.values(sled) : []),
    ...props,
    ...doors,
    ...talons,
    ...(tailRotor ? [tailRotor] : []),
    ...(turret ? [turret] : []),
    ...(gun ? [gun] : []),
    ...(closeGun ? [closeGun] : []),
    ...(blade ? [blade] : []),
    ...treads,
    ...(ship ? Object.values(ship) : []),
    ...(semi ? Object.values(semi) : []),
    ...axles,
  ]);
  const bakes = function* (): Steps<void> {
    yield* bake(body, keepSet, FURRY.has(id) ? team : null);
    yield* bake(head, new Set<THREE.Object3D>([...wings, ...(sled ? [sled.jaw, sled.hat] : [])]), FURRY.has(id) ? team : null);
    for (const w of [...wings, ...wheels, ...rotors, ...props, ...doors, ...talons]) yield* bake(w as THREE.Group, new Set());
    if (mech) {
      const joints = new Set<THREE.Object3D>(Object.values(mech));
      for (const n of MECH_PARTS) yield* bake(mech[n], joints);
    }
    if (moto) {
      const joints = new Set<THREE.Object3D>(Object.values(moto));
      // (Only its tail has fur of its own to grow: the rest of it is in its racing leathers.)
      for (const n of MOTO_PARTS) yield* bake(moto[n], joints, n === "tail" ? team : null);
      // Put away, they aren't drawn, nor part of the crowd's shape.
      for (const n of ["gunL", "gunR", "bomb", "glow"] as const) {
        moto[n].visible = false;
        moto[n].traverse((o) => (o.userData.glass = true));
      }
    }
    if (sled) {
      const joints = new Set<THREE.Object3D>(Object.values(sled));
      for (const n of SLED_PARTS) yield* bake(sled[n], joints);
      // Its guns are put away: down in the hood, and their barrels not drawn.
      sled.guns.position.y = -SNOWMO.stow;
      sled.barrels.visible = false;
      sled.barrels.traverse((o) => (o.userData.glass = true));
    }
    if (turret) {
      yield* bake(turret, new Set());
      // Folded away, it's not drawn at all.
      turret.visible = false;
    }
    if (gun) yield* bake(gun, new Set());
    if (closeGun) yield* bake(closeGun, new Set());
    if (ship) for (const n of SHIP_BITS) yield* bake(ship[n], new Set());
    if (semi) for (const n of SEMI_BITS) yield* bake(semi[n], new Set());
    for (const g of axles) yield* bake(g, new Set());
    if (tailRotor) yield* bake(tailRotor, new Set());
    if (blade) yield* bake(blade, new Set([...(bladeTop ? [bladeTop] : []), ...bladeWings]));
    if (bladeTop) yield* bake(bladeTop, new Set());
    for (const g of bladeWings) yield* bake(g, new Set());
    for (const g of treads) yield* bake(g, new Set());
  };
  yield* asPlush(mine, bakes());
  if (kept) teamShades.delete(id);
  else teamShades.set(id, mine.shades);
  const far = bakeWhole(root, body);
  yield;
  // The outline-free copies were only for the crowd shape. Left in userData they'd be deep-copied as JSON every time
  // this rider is cloned (three's Object3D.copy), which was ~40 ms a rider: 10 s to lay out a Conquest match.
  root.traverse((o) => delete o.userData.plain);
  far.computeBoundingBox();
  const size = far.boundingBox!.getSize(new THREE.Vector3());
  return {
    face: root.getObjectByName("face") as THREE.Mesh | undefined,
    fur: linkFur(root),
    root,
    body,
    head,
    wings,
    wheels,
    rotors: rotors.length ? rotors : undefined,
    tailRotor,
    mech,
    moto,
    sled,
    props: props.length ? props : undefined,
    doors: doors.length ? doors : undefined,
    talons: talons.length ? talons : undefined,
    turret,
    gun,
    closeGun,
    blade,
    bladeTop,
    bladeWings: bladeWings.length ? bladeWings : undefined,
    treads: treads.length ? treads : undefined,
    exhaust: smoky ? exhaust : undefined,
    ship,
    semi,
    axles: axles.length ? axles : undefined,
    style,
    flagMount,
    far,
    size,
    tint: mainColor(far),
  };
}

/** A prop made of the toy box's parts, baked into one mesh that's lit like a ride. */
export function bakeProp(...parts: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...parts);
  plush = plushFor("", "", g, g, new THREE.Group(), []);
  drain(bake(g, new Set()));
  plush = null;
  g.traverse((o) => delete o.userData.plain);
  return g;
}

/** The color that covers the most of a shape. */
function mainColor(geo: THREE.BufferGeometry): THREE.Color {
  const col = geo.attributes.color as THREE.BufferAttribute;
  const counts = new Map<number, number>();
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    const key = c.fromBufferAttribute(col, i).getHex();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0xffffff;
  let most = 0;
  for (const [key, n] of counts) if (n > most) [best, most] = [key, n];
  return new THREE.Color(best);
}

/** Every baked part under `body`, in its resting pose and without outlines, merged into one shape. */
function bakeWhole(root: THREE.Object3D, body: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const toBody = body.matrixWorld.clone().invert();
  const m = new THREE.Matrix4();
  const parts: THREE.BufferGeometry[] = [];
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    // (Nor the bomber's glass dome: solid, it would hide the bat.)
    if (!mesh.isMesh || mesh.userData.fur || mesh.userData.glass) return;
    const at = m.multiplyMatrices(toBody, mesh.matrixWorld);
    if (mesh.userData.plain) {
      parts.push((mesh.userData.plain as THREE.BufferGeometry).clone().applyMatrix4(at));
      return;
    }
    // (Its softness and contact shade ride along, so the crowd is lit like the near animals.)
    // Parts kept out of the bake (glowing bits, spinning wheels) come with an
    // index and no colors; give them the same layout as the baked ones, in
    // their own material's color, or the merge fails and the far animal vanishes.
    let g = mesh.geometry.clone().applyMatrix4(at);
    if (!g.index) indexed(g);
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "color") g.deleteAttribute(name);
    if (!g.attributes.color) {
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshBasicMaterial;
      paint(g, mat.color ?? new THREE.Color("#ffffff"));
    }
    plushed(g, 0, null);
    parts.push(g);
  });
  return mergeGeometries(parts) ?? new THREE.BufferGeometry();
}

/**
 * The ink outline's width grows with distance so it stays about the same on
 * screen: INK_WIDTH.uGrow is the world width of one outline at one meter away
 * (set by setInkScale from the camera), and OUTLINE the least it ever is.
 */
const INK_WIDTH = { uGrow: { value: 0.003 } };

/** How wide, in the world, Normal's painted strands (see paintPile) should be one meter from the camera. */
const STRAND_WIDTH = { uStrandGrow: { value: 0.006 } };
/** This share of the view's height, so the coat reads the same on any screen... */
const STRAND_VIEW = 1 / 170;
/** ...but never thinner than this many CSS pixels, which would shimmer. */
const STRAND_PX = 2;

/** Keep outlines about `px` CSS pixels wide, and painted strands wide enough to see, for this camera and view height. */
export function setInkScale(fovDeg: number, viewHeightCss: number, px = 1.3): void {
  const tall = 2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const h = Math.max(1, viewHeightCss);
  INK_WIDTH.uGrow.value = (tall / h) * px;
  STRAND_WIDTH.uStrandGrow.value = tall * Math.max(STRAND_VIEW, STRAND_PX / h);
}

/** Whether the pile is painted on the animals' skin: at Normal, in place of High's shells of fur (see setCoat). */
let painted = false;

/**
 * The coat furry animals wear at a Graphics level: plain at Low, the pile
 * painted on their skin at Normal, and at High shells of fur (main.ts shows
 * `fur`), which cover the skin. Shaders built after this wear it.
 */
export function setCoat(level: Graphics): void {
  painted = level === "normal";
}

/**
 * The animals' shader: the toon material lit as soft plush (see plush.ts),
 * with outline shells (aInk = 1) that keep a pen line's width on screen far
 * off, so an animal reads against busy ground, and fade away close up, where
 * the soft light carries the form.
 */
export const animalMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP });
animalMat.onBeforeCompile = (shader) => {
  if (painted) paintPile(shader);
  paintFace(shader);
  shader.uniforms.uInkGrow = INK_WIDTH.uGrow;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute float aInk;\nattribute float aSoft;\nattribute float aOcc;\nvarying float vInk;\nvarying float vSoft;\nvarying float vOcc;\nuniform float uInkGrow;",
    )
    .replace(
      "#include <morphtarget_vertex>",
      `#include <morphtarget_vertex>
      vInk = aInk;
      vSoft = aSoft;
      vOcc = aOcc;
      #ifndef USE_INSTANCING
      if (aInk > 0.5) {
        float inkDepth = -(modelViewMatrix * vec4(transformed, 1.0)).z;
        float inkT = clamp((inkDepth - ${INK_NEAR.toFixed(1)}) / ${(INK_FAR - INK_NEAR).toFixed(1)}, 0.0, 1.0);
        float inkWide = max(inkDepth * uInkGrow, ${OUTLINE.toFixed(3)}) * inkT * inkT * (3.0 - 2.0 * inkT);
        // Baked ${OUTLINE.toFixed(3)} out; moved to inkWide out, or tucked just inside the part when there's to be
        // none. Shell normals point inward, so out is along -objectNormal.
        transformed -= normalize(objectNormal) * ((inkWide > 0.002 ? inkWide : -0.006) - ${OUTLINE.toFixed(3)});
      }
      #endif`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <lights_toon_pars_fragment>", `${PLUSH_LIGHTS}\n${RIDE_LIGHTS}`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${RIDE_GLOW}`);
};
animalMat.customProgramCacheKey = () => (painted ? "animal-plush-pile" : "animal-plush");

/** The animals' faces, drawn on by the shader (see face.ts). Far off, the crowd's have eyes and cheeks of their own. */
function paintFace(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n#ifndef CROWD${FACE_PARS_VERTEX}\n#endif`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n#ifndef CROWD${FACE_VERTEX}\n#endif`);
  shader.fragmentShader = shader.fragmentShader
    // After the light's own declarations, which it needs.
    .replace("void main() {", `#ifndef CROWD${FACE_PARS_FRAGMENT}\n#endif\nvoid main() {`)
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      plushSoft = vSoft;
      #ifndef CROWD
      float eyePx = length(vec2(dFdx(vFace.y), dFdy(vFace.y)));
      if (vFace.w > 0.5) {
        if (vSoft > 0.0) diffuseColor.rgb = faceSkin(diffuseColor.rgb);
        else if (vSoft < -0.95) {
          float lidded;
          vec4 eye = eyeball(diffuseColor.rgb, eyePx, lidded);
          diffuseColor.rgb = eye.rgb;
          eyeShine = eye.w;
          // A lid is felt, not glass.
          plushSoft = mix(vSoft, 0.6, lidded);
        }
      }
      #endif`,
    );
}

/** How many of the biggest of Normal's painted strands there are to a meter across the comb. */
const STRANDS = 12;

/**
 * Normal's coat: the same pile as High's fur (see furMat), painted on the
 * skin itself instead of grown in shells, so it costs two texture lookups a
 * pixel and nothing more to draw. The strands come in sizes, each half the
 * last: the two that read on this screen from here are blended, the finer
 * fraying the ends of the bigger, so the coat shows on a phone from the
 * game's own camera as well as close up, with next to no shimmer.
 *
 * A strand is laid out by how far along the comb it is, so the comb has to
 * run one way over each part: down and back, or along a tuft (one that fans
 * out from the middle of a mane would draw rings round it).
 */
function paintPile(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }): void {
  shader.uniforms.uPile = { value: pileTexture() };
  shader.uniforms.uStrandGrow = STRAND_WIDTH.uStrandGrow;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\n#ifndef CROWD\nuniform float uStrandGrow;\nattribute vec4 aCoat;\nvarying vec4 vCoat;\nvarying vec4 vStrand;\n#endif")
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      #ifndef CROWD
      // Where on the coat this is, and how strongly its pile shows: less seen edge-on, where the strands would crowd
      // into each other, and not at all on something with no coat.
      float coat = dot(aCoat.xyz, aCoat.xyz) > 0.25 ? aCoat.w : 0.0;
      vCoat = vec4(position, coat * smoothstep(0.1, 0.45, abs(dot(normalize(transformedNormal), normalize(mvPosition.xyz)))));
      // The comb, and which size of strand is wide enough to see from here, in halvings of the biggest.
      vStrand = vec4(aCoat.xyz, max(0.0, -log2(${STRANDS.toFixed(1)} * max(1e-5, -mvPosition.z * uStrandGrow))));
      #endif`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      #ifndef CROWD
      uniform sampler3D uPile;
      uniform mat3 normalMatrix;
      varying vec4 vCoat;
      varying vec4 vStrand;
      // How the strand here leans, in the coat's own space.
      vec3 pileLean = vec3(0.0);
      #endif`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      #ifndef CROWD
      if (vCoat.w > 0.01) {
        vec3 comb = normalize(vStrand.xyz);
        float size = floor(vStrand.w);
        float f = smoothstep(0.0, 1.0, vStrand.w - size);
        // Laid out several times as long along the comb as across it.
        vec3 laid = (vCoat.xyz - comb * dot(vCoat.xyz, comb) * 0.78) * exp2(size) * ${(STRANDS / PILE_CELLS).toFixed(3)};
        vec4 fine = textureLod(uPile, laid * 2.0, 0.0);
        vec4 big = textureLod(uPile, laid + comb * (fine.a - 0.4) * f * ${(0.5 / PILE_CELLS).toFixed(4)}, 0.0);
        // The way from the middle of each strand, and how far from its root (0) to its tip (1), which lies over
        // the next one's root.
        vec3 offFine = 1.0 - fine.rgb * 2.0;
        vec3 offBig = 1.0 - big.rgb * 2.0;
        float alongFine = dot(offFine, comb);
        float alongBig = dot(offBig, comb);
        vec2 tip = clamp(vec2(alongBig, alongFine) * 0.95 + 0.5, 0.0, 1.0);
        // Dark at the root and in the partings, light at the tip; on the whole as bright as the bare skin.
        vec2 lit = tip * mix(vec2(0.6), vec2(1.0), smoothstep(0.0, 0.4, vec2(big.a, fine.a)));
        diffuseColor.rgb *= 1.0 + 0.42 * vCoat.w * (mix(lit.x, lit.y, f) - 0.45) * vec3(0.9, 1.05, 1.15);
        // Each strand is its own little rounded shape in the light.
        vec3 across = mix(offBig - comb * alongBig, offFine - comb * alongFine, f);
        pileLean = (across * 0.5 + comb * (0.5 - mix(tip.x, tip.y, f)) * 0.22) * vCoat.w;
      }
      #endif`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      #ifndef CROWD
      normal = normalize(normal + normalMatrix * pileLean);
      #endif`,
    );
}

/** Copy the animal shader's additions onto a clone of animalMat (Material.clone drops them). */
export function keepAnimalLook(copy: THREE.Material, from: THREE.Material): void {
  if (from.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) return;
  copy.onBeforeCompile = from.onBeforeCompile;
  copy.customProgramCacheKey = from.customProgramCacheKey;
}

const OUTLINE = 0.035;

/**
 * Give a part the face's two expressions, FACE_BLINK and FACE_HAPPY. Nothing
 * moves: the shader reads how far each is on and draws the lids over the eyes
 * (see face.ts). Every part of a head needs them, or it won't merge.
 */
function faceMorphs(geo: THREE.BufferGeometry): void {
  const still = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
  geo.morphAttributes.position = [still, still.clone()];
  geo.morphTargetsRelative = true;
}

/** Mark a part's vertices as outline (1) or not (0) for the animal shader. */
function inked(geo: THREE.BufferGeometry, ink: 0 | 1): THREE.BufferGeometry {
  geo.setAttribute("aInk", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(ink), 1));
  return geo;
}

/**
 * Replace the plain parts of `group` (not those in `keep`) with one vertex
 * colored mesh. Parts marked ink also get an outline: a copy pushed out
 * along its normals with its faces turned inside out, so only its rim
 * shows around the part, like a pen line, in the same draw call. A group
 * with eyes in it becomes the face, with its expressions as morph targets.
 */
function* bake(group: THREE.Group, keep: Set<THREE.Object3D>, furFor: string | null = null): Steps<void> {
  const parts: THREE.BufferGeometry[] = [];
  /** The same parts without their outlines, for the crowd shape (see bakeWhole). */
  const plain: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  let own = group.children.filter((c) => {
    const mesh = c as THREE.Mesh;
    return mesh.isMesh && !keep.has(mesh) && !mesh.userData.keep && mesh.userData.color !== undefined;
  }) as THREE.Mesh[];
  const face = own.some((m) => m.userData.eye);
  /** Where its eyes and blush are, for the shader to paint round (see face.ts). */
  const spot = (group.userData.face as Face | undefined) ?? null;
  /** The parts that grow fur: outlined, not eyes, not the white/dark/pink trim. */
  const pelt: THREE.BufferGeometry[] = [];
  group.updateMatrixWorld(true);
  const toBody = plush ? new THREE.Matrix4().multiplyMatrices(plush.toBody, group.matrixWorld) : null;
  // The animal's own soft balls and capsules here, joined into one sculpted skin (see sculpt.ts): the rest of the
  // parts (eyes, noses, trim, garments, its ride, anything too thin to mesh) stay as they are.
  const joined = plush && toBody ? own.filter(sculptable) : [];
  if (plush && toBody && joined.length >= 2) {
    // A head keeps its clumps and features distinct (a tight fillet); a body melts its limbs in (a wide one).
    const geo = yield* skinOf(joined, toBody, face ? SCULPT_BLEND_HEAD : SCULPT_BLEND);
    yield;
    const furLen = geo.attributes.aFurLen;
    const flow = geo.attributes.aFlow as THREE.BufferAttribute;
    geo.deleteAttribute("aFurLen");
    geo.deleteAttribute("aFlow");
    plain.push(coarse(geo));
    const soft = geo.attributes.aSoft as THREE.BufferAttribute;
    let furry = 0;
    for (let i = 0; i < soft.count; i++) furry += soft.getX(i) >= 0.95 ? 1 : 0;
    const hair = furFor !== null && furry > soft.count / 2 ? withFurLength(geo, furLen as THREE.BufferAttribute, flow) : null;
    if (hair) pelt.push(faced(hair, spot));
    const near = faced(coated(inked(geo.clone(), 0), hair, flow), spot);
    if (face) faceMorphs(near);
    parts.push(near);
    const line = faced(coated(inked(shell(geo, null), 1), null), null);
    if (face) faceMorphs(line);
    parts.push(line);
    for (const m of joined) group.remove(m);
    own = own.filter((m) => !joined.includes(m));
    yield;
  }
  /** A part (or `mesh` standing in for `whose`) as one shape in the group's space, with how soft it is, its shade and its color. */
  function* dress(mesh: THREE.Mesh, shape: THREE.BufferGeometry, col: string, soft: number, whose = mesh): Steps<THREE.BufferGeometry> {
    mesh.updateMatrix();
    const g = shape.clone().applyMatrix4(mesh.matrix);
    // How open its own corners are to the light, for a shape that says (see wheelshape.ts).
    const open = g.attributes.open as THREE.BufferAttribute | undefined;
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    // The shade of the other parts, worked out on the shared corners before they're split per face.
    const self = new Set([whose, ...((whose.userData.of as THREE.Mesh[] | undefined) ?? [])].map((m) => plush?.blobs.get(m)));
    let shade = plush && toBody && !mesh.userData.lit ? yield* shadeOf(g, toBody, plush.all.filter((b) => !self.has(b))) : null;
    if (open) shade = Float32Array.from(open.array, (o, i) => o * (shade?.[i] ?? 1));
    plushed(g, soft, shade);
    return paint(g.index ? g : indexed(g), color.set(col));
  }
  for (const mesh of own) {
    const soft = plush?.soft.get(mesh) ?? 0;
    const col = mesh.userData.color as string;
    if (mesh.userData.farOnly) {
      plain.push(yield* dress(mesh, mesh.geometry, col, soft));
      group.remove(mesh);
      continue;
    }
    const eye = mesh.userData.eye as true | undefined;
    // What stays its own part on a face (a nose, a hat, a bobble) is rounder near than far.
    const rounder = face && !eye && (mesh.geometry === sphereLo || mesh.geometry === sphereHi);
    const geo = yield* dress(mesh, rounder ? sphereFine : mesh.geometry, eye ? (mesh.userData.iris as string) : col, soft);
    if (eye) for (const m of mesh.userData.far as THREE.Mesh[]) plain.push(yield* dress(m, m.geometry, m.userData.color as string, soft, mesh));
    else if (!mesh.userData.fine) plain.push(rounder ? yield* dress(mesh, mesh.geometry, col, soft) : geo);
    // Fur on the animal's own soft coat: not its eyes, team-colored hat or scarf, or its ride.
    const hair = furFor !== null && soft >= 0.95 ? withFurLength(geo, new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(FUR_LONG[col] ?? 1), 1)) : null;
    if (hair) pelt.push(faced(hair, spot));
    const near = faced(coated(inked(geo.clone(), 0), hair), soft === KNIT ? null : spot, eye && { ball: sphereEye.attributes.position as THREE.BufferAttribute, lid: new THREE.Color(mesh.userData.lid as string) });
    if (face) faceMorphs(near);
    parts.push(near);
    if (mesh.userData.ink) {
      const drawn = mesh.userData.outline ? yield* dress(mesh, mesh.userData.outline as THREE.BufferGeometry, col, soft) : geo;
      const line = faced(coated(inked(shell(drawn, new THREE.Color(col)), 1), null), null);
      if (face) faceMorphs(line);
      parts.push(line);
    }
    group.remove(mesh);
    yield;
  }
  // The blush is painted on near; far off, it's a part of its own.
  for (const m of (group.userData.far as THREE.Mesh[] | undefined) ?? []) plain.push(yield* dress(m, m.geometry, m.userData.color as string, plush?.coat ?? 0));
  delete group.userData.far;
  delete group.userData.face;
  if (!parts.length) return;
  const merged = mergeGeometries(parts);
  if (!merged) return;
  yield;
  // mergeGeometries keeps the morphs but not that they're deltas.
  merged.morphTargetsRelative = face;
  const baked = new THREE.Mesh(merged, animalMat);
  if (plain.length) baked.userData.plain = mergeGeometries(plain);
  if (face) baked.name = "face";
  group.add(baked);
  if (pelt.length) {
    const coat = furCoat(pelt);
    if (coat) group.add(coat);
  }
}

/**
 * contactShade, kept from the first team's rider for the other's: the two are the same shape part for part (only the
 * colors differ), and this is the slowest part of building one. Let go once the second has used it.
 */
function* shadeOf(geo: THREE.BufferGeometry, toBody: THREE.Matrix4, others: Blob[]): Steps<Float32Array> {
  const mine = plush!;
  const at = mine.shadesUsed++;
  const kept = mine.shades[at];
  if (kept && kept.length === geo.attributes.position.count) return kept;
  return (mine.shades[at] = yield* contactShadeSteps(geo, toBody, others));
}

/** Each kind's shades (see shadeOf), from when one team's rider is built until the other's is. */
const teamShades = new Map<string, Float32Array[]>();

/**
 * Mark a part with its coat for Normal's painted pile (aCoat, see paintPile), in four bytes a corner: which way the
 * strands lie (down and back, or along the lock it's on: `flow`, from the sculpt) and how strongly they show. `hair` is
 * its fur (see withFurLength), or null for a part that grows none.
 */
function coated(geo: THREE.BufferGeometry, hair: THREE.BufferGeometry | null, flow?: THREE.BufferAttribute): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const out = new Int8Array(n * 4);
  if (hair) {
    const { aFurLen, normal } = hair.attributes;
    const c = new THREE.Vector3();
    const up = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      alongLock(c.copy(COMB), flow, i);
      // A muzzle's or a paw's short nap is quieter than a coat, and so are strands seen end-on, combed into the skin
      // (a brow): only their ends show there, as grain.
      const nap = 0.4 + 0.6 * THREE.MathUtils.clamp((aFurLen.getX(i) - 0.55) / 0.45, 0, 1);
      const into = Math.abs(up.fromBufferAttribute(normal as THREE.BufferAttribute, i).dot(c));
      out[i * 4] = Math.round(c.x * 127);
      out[i * 4 + 1] = Math.round(c.y * 127);
      out[i * 4 + 2] = Math.round(c.z * 127);
      out[i * 4 + 3] = Math.round(nap * (1 - 0.9 * THREE.MathUtils.smoothstep(into, 0.6, 0.9)) * 127);
    }
  }
  geo.setAttribute("aCoat", new THREE.BufferAttribute(out, 4, true));
  return geo;
}

/** A copy of a part for its fur coat, with how long its fur grows at each vertex. */
function withFurLength(geo: THREE.BufferGeometry, len: THREE.BufferAttribute, flow?: THREE.BufferAttribute): THREE.BufferGeometry {
  const coat = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color", "aOcc"]) coat.setAttribute(name, geo.attributes[name]);
  coat.setAttribute("aFurLen", len);
  coat.setAttribute("aComb", combOf(geo, len, flow));
  coat.setIndex(geo.index);
  return coat;
}

/** The way the fur lies when nothing else says: down and back. */
const COMB = new THREE.Vector3(0, -0.8, -0.6).normalize();
/** How far a mane's locks sweep down and back from straight out. */
const SWEEP = new THREE.Vector3(0, -0.25, -0.45);

/**
 * Which way the fur is combed at each vertex: down and back, or along the
 * lock it's on (`flow`, from the sculpt). Other long fur combs out from the
 * middle of the part group it grows on (its head), swept back.
 */
function combOf(geo: THREE.BufferGeometry, len: THREE.BufferAttribute, flow?: THREE.BufferAttribute): THREE.BufferAttribute {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const long = THREE.MathUtils.clamp((len.getX(i) - 1) / 0.6, 0, 1);
    c.copy(COMB);
    if (long > 0) {
      // Out from the middle, along the surface, swept back.
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      p.addScaledVector(n, -p.dot(n)).normalize().add(SWEEP);
      if (p.lengthSq() > 1e-6) c.lerp(p.normalize(), long).normalize();
    }
    alongLock(c, flow, i).toArray(out, i * 3);
  }
  return new THREE.BufferAttribute(out, 3);
}

const _flow = new THREE.Vector3();
/** Turn the comb `c` along the lock corner `i` is on, as far as it's on one (`flow`: see Sculpted). */
function alongLock(c: THREE.Vector3, flow: THREE.BufferAttribute | undefined, i: number): THREE.Vector3 {
  const on = flow ? _flow.fromBufferAttribute(flow, i).length() : 0;
  return on > 0.05 ? c.lerp(_flow.divideScalar(on), Math.min(1, on)).normalize() : c;
}

/** Colors that never grow fur: eye whites, pupils, blush, outline ink. */
const BALD = new Set([WHITE, PUPIL, BLUSH, "#2a2238"]);

/**
 * How far up the fur each of its shells sits (1 is the tips). The first is
 * solid: below it the coat is closed, so shells down there would only be
 * drawn over.
 */
const FUR_SHELLS = [0.22, 0.38, 0.54, 0.69, 0.85, 1];
/** How long (m) the usual fur is (see FUR_LONG). */
const FUR_LENGTH = 0.021;
/** Locks to a meter across the comb (they're 1.7 times as long along it), and hairs across a lock. */
const LOCKS = 58;
const HAIRS = 3.5;

/**
 * Shell fur: the coat drawn again once per shell (FUR_SHELLS), each pushed
 * further out along its normals and swept along the comb, more toward the
 * tips, with only the pixels where the pile stands that tall. The pile (see
 * pile.ts) is small overlapping locks laid along the comb all over the
 * coat, so it shows from the front too: each rises from a dark root to a
 * light tip that lies over the next one's root, tilts a little in the light,
 * and is made of hairs that end unevenly, the odd one running past the rest.
 * Those long ones are the soft fringe on the outline. A short nap (a muzzle,
 * a paw, a chest) is shallower and quieter. From too far off to tell the
 * locks apart they blend into an even coat, so it doesn't shimmer.
 *
 * The shells are blended over each other from the skin out (the order
 * they're merged in), so soft edges melt into what's behind them. Two
 * texture lookups a pixel, no hashing.
 */
export const furMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP });
furMat.onBeforeCompile = (shader) => {
  shader.uniforms.uPile = { value: pileTexture() };
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>${FACE_PARS_VERTEX}\nattribute float aLayer;\nattribute float aOcc;\nattribute float aFurLen;\nattribute vec3 aComb;\nvarying float vLayer;\nvarying vec3 vFur;\nvarying vec3 vComb;\nvarying vec3 vCombV;\nvarying vec3 vSkinN;\nvarying float vLen;\nvarying float vSoft;\nvarying float vOcc;\nvarying float vInk;`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      ${FACE_VERTEX}
      vLayer = aLayer;
      vLen = aFurLen;
      vSoft = 0.62;
      vOcc = aOcc;
      vInk = 0.0;
      // Groomed down and back, or out along a mane's lobes.
      vec3 comb = aComb;
      vFur = position;
      vec3 furN = normalize(objectNormal);
      vComb = comb;
      vCombV = normalize((modelViewMatrix * vec4(comb, 0.0)).xyz);
      vSkinN = furN;
      // Long locks reach further and sweep further back; a short nap lies tight.
      float furLen = ${FUR_LENGTH.toFixed(3)} * aFurLen;
      transformed += furN * aLayer * furLen + (comb - furN * dot(comb, furN)) * aLayer * aLayer * furLen * (0.6 + 0.3 * aFurLen);`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      uniform sampler3D uPile;
      varying float vLayer;
      varying vec3 vFur;
      varying vec3 vComb;
      varying vec3 vCombV;
      varying vec3 vSkinN;
      varying float vLen;${FACE_PARS_FRAGMENT}
      // How the lock here leans: x across it, y up along the comb.
      vec2 pileLean = vec2(0.0);`,
    )
    .replace("#include <lights_toon_pars_fragment>", PLUSH_LIGHTS)
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      plushSoft = vSoft;
      {
        vec3 comb = normalize(vComb);
        vec3 side = normalize(cross(vSkinN, comb));
        // The lock here, 1.7 times as long along the comb as across it: which way to its middle, and how
        // near the parting with the next.
        vec3 q = (vFur - comb * dot(vFur, comb) * 0.42) * ${LOCKS.toFixed(1)};
        vec4 lock = texture(uPile, q * ${(1 / PILE_CELLS).toFixed(4)});
        vec3 off = 1.0 - lock.rgb * 2.0;
        float along = dot(off, comb);
        // Its hairs, drawn far out along it and set out from its own middle, so they follow a comb that turns.
        vec3 root = (q - off) * 0.37;
        vec3 strand = root + ((off - comb * along) * ${HAIRS.toFixed(1)} + comb * along * 0.8) * ${(1 / PILE_CELLS).toFixed(4)};
        float hair = smoothstep(0.04, 0.6, texture(uPile, strand).a);
        // Each lock is a little different.
        float own = fract(dot(root, vec3(7.13, 11.71, 5.37)));
        // From its root (0) to its tip (1), which lies over the next one's root, its hairs ending unevenly.
        float tip = clamp(along * 0.95 + 0.5, 0.0, 1.0);
        float shape = (0.55 + 0.45 * tip) * mix(0.55, 1.0, smoothstep(0.0, 0.4, lock.a)) * (1.0 - 0.45 * smoothstep(0.55 + 0.4 * hair, 1.0 + 0.3 * hair, tip));
        // Most hairs stop with their lock; the odd one runs past it, and those make the soft fringe on the outline.
        float up = shape * (0.34 + 0.6 * hair) * (0.9 + 0.2 * own) + 0.42 * smoothstep(0.62, 0.95, hair);
        // Seen from too far to tell the locks apart, they blend into an even coat. How far is how much of the
        // coat a pixel spans the way it isn't foreshortened: on the outline the other way always looks far.
        float far = smoothstep(0.2, 0.5, min(length(dFdx(q)), length(dFdy(q))));
        up = mix(up, 0.6, far);
        // A muzzle's or a paw's nap is shallower than a coat.
        float nap = 1.0 - clamp((vLen - 0.55) / 0.45, 0.0, 1.0);
        // Softer and thinner toward the tips, so the fringe fades out instead of ending in dots.
        float edge = min(fwidth(up) * 0.5, 0.12) + 0.05 + 0.1 * vLayer;
        float cov = vLayer < 0.25 ? 1.0 : smoothstep(vLayer - edge, vLayer + edge, up) * (1.0 - 0.6 * smoothstep(0.4, 1.0, vLayer));
        // Turning edge-on, where the shells would show as separate dashes, they melt into a soft fringe.
        cov *= vLayer < 0.25 ? 1.0 : mix(0.3, 1.0, smoothstep(0.05, 0.45, abs(dot(normalize(vNormal), normalize(vViewPosition)))));
        if (cov < 0.04) discard;
        diffuseColor.a = cov;
        // Dark down at the roots and in the partings, light on the tips.
        float lit = mix(mix(shape, up, 0.35), vLayer, 0.3);
        lit = mix(lit, 0.6, far);
        diffuseColor.rgb *= mix(1.0, (0.86 + 0.24 * smoothstep(0.1, 0.85, lit)) * (0.97 + 0.06 * own), mix(1.0, 0.5, nap));
        pileLean = vec2(dot(off, side) * 0.3, (0.5 - tip) * 0.18) * mix(1.0, 0.45, nap) * (1.0 - far);
        // The fur round the eyes and on the cheeks, like the skin under it.
        if (vFace.w > 0.5) diffuseColor.rgb = faceSkin(diffuseColor.rgb);
      }`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      // Each lock is its own little rounded shape in the light.
      normal = normalize(normal + normalize(cross(normal, vCombV)) * pileLean.x + vCombV * pileLean.y);`,
    );
};
furMat.customProgramCacheKey = () => "animal-fur-pile";
// Blended, shell over shell: a hair's soft edge fades smoothly into what's behind it, where a few coverage
// samples a pixel would step it.
furMat.transparent = true;

function furCoat(pelt: THREE.BufferGeometry[]): THREE.Mesh | null {
  const skin = mergeGeometries(pelt.map((g) => {
    const c = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "color", "aOcc", "aFurLen", "aComb", "aFace", "aBlush"]) c.setAttribute(name, g.attributes[name]);
    c.setIndex(g.index);
    return c;
  }));
  if (!skin) return null;
  const n = skin.attributes.position.count;
  const layers: THREE.BufferGeometry[] = [];
  for (const up of FUR_SHELLS) {
    const l = skin.clone();
    l.setAttribute("aLayer", new THREE.BufferAttribute(new Float32Array(n).fill(up), 1));
    layers.push(l);
  }
  const geo = mergeGeometries(layers);
  if (!geo) return null;
  const coat = new THREE.Mesh(geo, furMat);
  coat.name = "fur";
  coat.userData.fur = true;
  coat.castShadow = false;
  coat.visible = false;
  return coat;
}

/**
 * A lion's mane: a full round back under a few fat, soft clumps, each with a
 * blunt round tip and lying over the roots of the next. A front ring wraps
 * the face, its cheek and chin clumps curling forward; a bigger one fans out
 * behind it, swept back; and the back, the side players see all match, falls
 * from the crown in two layers.
 */
function mane(head: THREE.Group): void {
  /** From -0.5 to 0.5: no two clumps quite the same. */
  const vary = (k: number) => ((k * 0.618034) % 1) - 0.5;
  head.add(ball(MANE_BACK, 1.3, 1.16, 0.84, 0, 0.04, -0.12));
  const ring = (n: number, turn: number, from: number, to: number, z: number, back: number, r: number, color: string) => {
    for (let k = 0; k < n; k++) {
      const v = vary(k + n);
      const a = ((k + turn) / n) * Math.PI * 2 + Math.PI / 2 + v * 0.1;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // Shorter and smaller toward the chin, so the scarf and chest show, and curling forward there; the rest lie back.
      const low = Math.max(0, -s);
      const out = Math.max(from + 0.1, to * (1 + v * 0.1) * (1 - low * 0.32 - Math.max(0, s) * 0.12));
      const fat = r * (1 + v * 0.14) * (1 - low * 0.18);
      head.add(lock(color, MANE_TIP, fat, fat * 0.55, [c * from, s * from, z], [c * out, s * out - 0.06 * Math.abs(c), z - back * (1 - low * 1.6)]));
    }
  };
  // The front ring stands out wide all round, so the face sits deep in it from any side.
  ring(10, 0.5, 0.42, 0.68, 0.1, 0.06, 0.225, MANE_ROOT);
  ring(9, 0, 0.42, 0.74, -0.14, 0.12, 0.3, MANE_BACK);
  // From the crown, fanning out over the back: the lower layer first, then the one that lies over it. Few and big, so
  // each still reads on a phone, and ending above the scarf.
  for (const [n, spread, crown, from, to, r, z, color] of [[4, 1.2, 0.32, 0.26, 0.48, 0.26, -0.34, MANE_BACK], [3, 1.0, 0.42, 0.04, 0.4, 0.3, -0.36, MANE_BACK]] as const) {
    for (let k = 0; k < n; k++) {
      const v = vary(k * 3 + n);
      const a = (k / (n - 1) - 0.5) * 2 * spread + v * 0.12;
      const [c, s] = [Math.sin(a), -Math.cos(a)];
      const len = to * (1 + v * 0.16);
      head.add(lock(color, MANE_TIP, r * (1 + v * 0.1), r * 0.58, [c * from, crown + s * from, z], [c * len, crown - 0.04 + s * len, z - 0.06]));
    }
  }
}

/**
 * A little tuft on top of a furry head, in the color of the head's topmost
 * part: the cowlick a soft toy has. Sculpted into the head, so it costs
 * nothing to draw.
 */
function tuft(head: THREE.Group, team: string): void {
  // It grows from the crown: the highest furry part on the head's middle
  // line (so not an ear), and not a team-colored hat.
  const part = new THREE.Box3();
  let best: THREE.Box3 | null = null;
  let color = "#ffffff";
  for (const c of head.children) {
    const mesh = c as THREE.Mesh;
    const col = mesh.userData.color as string | undefined;
    if (!mesh.isMesh || col === undefined || mesh.userData.eye || !mesh.userData.ink || BALD.has(col) || col === team) continue;
    mesh.updateMatrix();
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrix);
    if (Math.abs((part.min.x + part.max.x) / 2) > 0.12) continue;
    if (!best || part.max.y > best.max.y) {
      best = part.clone();
      color = col;
    }
  }
  if (!best) return;
  const mid = best.getCenter(new THREE.Vector3());
  const tip = "#" + new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.18).getHexString();
  // One soft swirl leaning back, with a little one tucked in at each side; smaller on a smaller head.
  const top = best.max.y;
  const k = THREE.MathUtils.clamp((best.max.x - best.min.x) / 1.36, 0.6, 1);
  head.add(lock(color, tip, 0.12 * k, 0.05, [mid.x, top - 0.07, mid.z + 0.02], [mid.x + 0.03, top + 0.32 * k - 0.13, mid.z - 0.1]));
  for (const s of [-1, 1]) head.add(lock(color, tip, 0.1 * k, 0.045, [mid.x + s * 0.05 * k, top - 0.07, mid.z], [mid.x + s * 0.17 * k, top + 0.21 * k - 0.13, mid.z - 0.08]));
}

function paint(geo: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** The outline's color for a part of `color`: a deep shade of it, a little toward ink. */
function inkFor(color: THREE.Color): THREE.Color {
  return new THREE.Color().copy(color).multiplyScalar(0.3).lerp(INK, 0.35);
}

/** Whether a part joins its group's sculpted skin: a soft, outlined ball or capsule of the animal, thick enough to mesh. */
function sculptable(mesh: THREE.Mesh): boolean {
  const ud = mesh.userData;
  const soft = plush?.soft.get(mesh) ?? 0;
  // Not eyes, glossy bits, the ride, or garments (knits keep their own seams).
  if (!ud.ink || ud.eye || soft < 0.3 || soft === KNIT || typeof ud.soft === "number") return false;
  if (mesh.geometry === sphereHi || mesh.geometry === sphereLo) {
    // Big enough across to mesh, and not so thin it would break up (an ear can be a flat disc; a wing membrane can't).
    const r = [mesh.scale.x / 2, mesh.scale.y / 2, mesh.scale.z / 2].sort((a, b) => a - b);
    return r[2] >= SCULPT_MIN_RADIUS && r[0] >= SCULPT_MIN_RADIUS * 0.6;
  }
  if (mesh.geometry instanceof THREE.CapsuleGeometry) return mesh.geometry.parameters.radius >= SCULPT_MIN_RADIUS;
  // A lock's tip can be finer than a cell: it only rounds off a little.
  return mesh.geometry.userData.lock !== undefined;
}

/**
 * The sculpted skin of `joined` (in their group's space): one surface,
 * colored and softened per vertex, shaded in its own creases and by the
 * animal's other parts.
 */
function* skinOf(joined: THREE.Mesh[], toBody: THREE.Matrix4, blend: number): Steps<THREE.BufferGeometry> {
  // The same kind for the other team has the same skin (team colors are never part of it): sculpt it once.
  const key = `${blend}|${[...toBody.elements].map((e) => e.toFixed(4)).join(",")}|${joined
    .map((m) => `${m.userData.color}:${m.userData.tip}:${plush?.soft.get(m)}:${[...m.matrix.elements].map((e) => e.toFixed(4)).join(",")}:${m.geometry.uuid}`)
    .join(";")}`;
  const kept = skins.get(key);
  if (kept) return kept.clone();
  const geo = yield* sculptSkin(joined, toBody, blend);
  skins.set(key, geo);
  return geo.clone();
}

/** A sculpted skin without the finer triangles at its tufts' tips, for the crowd shape. */
function coarse(skin: THREE.BufferGeometry): THREE.BufferGeometry {
  const { index, corners } = skin.userData.coarse as Sculpted["coarse"];
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(skin.attributes)) out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(0, corners * a.itemSize), a.itemSize));
  return out.setIndex(new THREE.BufferAttribute(index, 1));
}

/** Sculpted skins already made, by their parts (see skinOf). */
const skins = new Map<string, THREE.BufferGeometry>();

function* sculptSkin(joined: THREE.Mesh[], toBody: THREE.Matrix4, blend: number): Steps<THREE.BufferGeometry> {
  const one = new THREE.Vector3(1, 1, 1);
  const spec: SculptPart[] = joined.map((m) => {
    const long = m.geometry.userData.lock as { r: number; rTip: number; len: number } | undefined;
    const capsule = m.geometry instanceof THREE.CapsuleGeometry || long !== undefined;
    const prm = long ? { radius: long.r, height: long.len } : capsule ? (m.geometry as THREE.CapsuleGeometry).parameters : null;
    return {
      matrix: new THREE.Matrix4().compose(m.position, m.quaternion, one),
      radii: prm ? new THREE.Vector3(prm.radius, prm.height, prm.radius) : m.scale.clone().multiplyScalar(0.5),
      capsule,
      tip: long && { radius: long.rTip, color: new THREE.Color(m.userData.tip as string) },
      color: new THREE.Color(m.userData.color as string),
      soft: plush?.soft.get(m) ?? 0,
      fur: FUR_LONG[m.userData.color as string] ?? 1,
    };
  });
  const out = yield* sculptSteps(spec, SCULPT_CELL, blend);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(out.position, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(out.normal, 3));
  geo.setIndex(new THREE.BufferAttribute(out.index, 1));
  geo.userData.coarse = out.coarse;
  // The ride, eyes and trim shade it, and so do its own parts from outside (an arm the side of the body, a
  // mane the rim of the face), as well as the sculpt's own creases (out.occ), worked out once per shared corner.
  const mine = new Set(joined.map((m) => plush?.blobs.get(m)));
  const own = (plush?.all ?? []).filter((b) => mine.has(b));
  const others = yield* contactShadeSteps(geo, toBody, (plush?.all ?? []).filter((b) => !mine.has(b)), own);
  for (let i = 0; i < others.length; i++) others[i] = Math.min(others[i], out.occ[i]);
  geo.setAttribute("aSoft", new THREE.BufferAttribute(out.soft, 1));
  // How long the fur grows here: only the coat (see coatOf) wears it; bake() takes it off the skin itself.
  geo.setAttribute("aFurLen", new THREE.BufferAttribute(out.fur, 1));
  // And which way: along the lock it's on, where it's on one.
  geo.setAttribute("aFlow", new THREE.BufferAttribute(out.flow, 3));
  geo.setAttribute("aOcc", new THREE.BufferAttribute(others, 1));
  geo.setAttribute("color", new THREE.BufferAttribute(out.color, 3));
  return geo;
}

/**
 * The inside out ink shell around a part of `color` (or of each vertex's own
 * color, when null): its corners pushed out along their normals, its normals
 * turned inward (so it stays dark from every side), and each triangle wound
 * the other way round.
 */
function shell(geo: THREE.BufferGeometry, color: THREE.Color | null): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const n = pos.count;
  const p = new Float32Array(n * 3);
  const q = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p[i * 3] = pos.getX(i) + nor.getX(i) * OUTLINE;
    p[i * 3 + 1] = pos.getY(i) + nor.getY(i) * OUTLINE;
    p[i * 3 + 2] = pos.getZ(i) + nor.getZ(i) * OUTLINE;
    q[i * 3] = -nor.getX(i);
    q[i * 3 + 1] = -nor.getY(i);
    q[i * 3 + 2] = -nor.getZ(i);
  }
  const index = geo.index;
  const tri = new Uint32Array(index ? index.count : n);
  for (let t = 0; t < tri.length; t += 3) {
    tri[t] = index ? index.getX(t) : t;
    tri[t + 1] = index ? index.getX(t + 2) : t + 2;
    tri[t + 2] = index ? index.getX(t + 1) : t + 1;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(p, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(q, 3));
  out.setIndex(new THREE.BufferAttribute(tri, 1));
  plushed(out, (geo.attributes.aSoft as THREE.BufferAttribute | undefined)?.getX(0) ?? 0, null);
  if (color) return paint(out, inkFor(color));
  // Each corner's own color, deepened.
  const src = geo.attributes.color as THREE.BufferAttribute;
  const ink = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) inkFor(c.fromBufferAttribute(src, i)).toArray(ink, i * 3);
  out.setAttribute("color", new THREE.BufferAttribute(ink, 3));
  return out;
}

/** Give an unindexed shape an index (each corner its own), so it merges with the indexed parts. */
function indexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const tri = new Uint32Array(n);
  for (let i = 0; i < n; i++) tri[i] = i;
  geo.setIndex(new THREE.BufferAttribute(tri, 1));
  return geo;
}

/** Give a part its softness (aSoft) and contact shade (aOcc, all open when null) for the plush light. */
function plushed(geo: THREE.BufferGeometry, soft: number, occ: Float32Array | null): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  geo.setAttribute("aSoft", new THREE.BufferAttribute(new Float32Array(n).fill(soft), 1));
  geo.setAttribute("aOcc", new THREE.BufferAttribute(occ ?? new Float32Array(n).fill(1), 1));
  return geo;
}

/** While an animal is being baked: how soft each part is, and the parts as occluders (see plush.ts). */
interface Plush {
  soft: Map<THREE.Object3D, number>;
  /** How soft the animal's own coat is. */
  coat: number;
  blobs: Map<THREE.Object3D, Blob>;
  all: Blob[];
  /** World to the animal's body space. */
  toBody: THREE.Matrix4;
  /** The shades worked out for this kind's parts, in the order they're baked, and how many this rider has used. */
  shades: Float32Array[];
  shadesUsed: number;
}
let plush: Plush | null = null;

/**
 * The plush setup for an animal at rest: each part's softness, and every part
 * big enough to cast shade as an occluder in body space.
 */
function plushFor(id: string, team: string, root: THREE.Object3D, body: THREE.Object3D, head: THREE.Object3D, wings: THREE.Object3D[]): Plush {
  root.updateMatrixWorld(true);
  const toBody = body.matrixWorld.clone().invert();
  // The coat's colors: what the head and wings are made of, less eyes, trim, team colors and gear.
  const pelt = new Set<string>(COAT_EXTRA[id] ?? []);
  const trim = new Set([WHITE, PUPIL, BLUSH, TIRE, METAL, team]);
  for (const g of [head, ...wings]) {
    for (const c of g.children) {
      const ud = c.userData;
      if ((c as THREE.Mesh).isMesh && ud.round && ud.ink && !ud.eye && !trim.has(ud.color as string)) pelt.add(ud.color as string);
    }
  }
  const coat = coatOf(id);
  const out: Plush = { soft: new Map(), coat, blobs: new Map(), all: [], toBody, shades: [], shadesUsed: 0 };
  const at = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.color === undefined) return;
    out.soft.set(mesh, softness(mesh, pelt, team, coat, HARD_HATS.has(id), mesh.parent === head));
    // A wheel casts shade as one drum, never on its own tire and rim; other fine detail casts none.
    const wheel = mesh.parent?.userData.radius === undefined ? null : mesh.parent;
    if (mesh.userData.fine) {
      const drum = wheel?.children.find((c) => c.userData.farOnly) as THREE.Mesh | undefined;
      if (!drum) return;
      if (!out.blobs.has(drum)) {
        const b = blobOf(drum.geometry, at.multiplyMatrices(toBody, drum.matrixWorld));
        for (const c of wheel!.children) out.blobs.set(c, b);
        out.all.push(b);
      }
      return;
    }
    if (out.blobs.has(mesh) || mesh.userData.lit) return;
    const blob = blobOf(mesh.geometry, at.multiplyMatrices(toBody, mesh.matrixWorld));
    if (blob.radius < 0.06) return;
    out.blobs.set(mesh, blob);
    out.all.push(blob);
  });
  return out;
}

/** How soft a part is: its coat's softness, KNIT for a team-colored knit, 0 for hard plastic, GLOSSY for eyes and noses. */
function softness(mesh: THREE.Mesh, pelt: Set<string>, team: string, coat: number, hardHat: boolean, inHead: boolean): number {
  const ud = mesh.userData;
  if (ud.eye) return GLOSSY;
  if (typeof ud.soft === "number") return ud.soft;
  if (!ud.round) return 0;
  const col = ud.color as string;
  if (pelt.has(col) || col === BLUSH) return coat;
  if (col === team) return hardHat ? 0 : KNIT;
  // A small bare bit on a face: a nose, a lens, a tooth.
  if (inHead && !ud.ink && Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z) < 0.25) return GLOSSY * 0.7;
  return 0;
}

/**
 * The animal's coats of shell fur (head and body) under one switch: main.ts
 * shows `fur` on High, and setting the first coat's `visible` sets them all.
 */
function linkFur(root: THREE.Object3D): THREE.Mesh | undefined {
  const coats: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o.name === "fur") coats.push(o as THREE.Mesh);
  });
  if (coats.length < 2) return coats[0];
  const [first, ...rest] = coats;
  let on = first.visible;
  for (const c of rest) c.visible = on;
  Object.defineProperty(first, "visible", {
    configurable: true,
    enumerable: true,
    get: () => on,
    set: (v: boolean) => {
      on = v;
      for (const c of rest) c.visible = v;
    },
  });
  return first;
}

/** The toy box, for riders built in files of their own (see sledmodel.ts). */
export { DARK_STEEL, GLOSSY, KNIT, METAL, RUBBER, TIRE, WHITE, ball, block, blush, cone, cyl, eyes, farOnly, fine, finish, flat, lamp, limb, lit, lock, part, pieces, rbox, rod, scarfRoll };
