/**
 * Scenery props: stations, flags, trees, bases, border posts and medic
 * gear. Every part is a toon material on the shared ramp. The animals
 * themselves live in critters.ts.
 */
import * as THREE from "three";
import { flatTexture, worldTexture } from "./texfilter";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { HolidayTheme } from "./holiday";
import { Cloth } from "./cloth";
import { crownShade, groundShade } from "./occlusion";
import { decal } from "./decal";

const rampCanvas = document.createElement("canvas");
rampCanvas.width = 4;
rampCanvas.height = 1;
{
  const ctx = rampCanvas.getContext("2d")!;
  // Dark to light: three.js samples the ramp at dot(N, L) * 0.5 + 0.5.
  // Four gentle steps rather than three hard ones, for softer shading.
  ["#9496b4", "#bdbed3", "#e3e3ee", "#ffffff"].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i, 0, 1, 1);
  });
}
export const RAMP = new THREE.CanvasTexture(rampCanvas);
RAMP.magFilter = THREE.NearestFilter;
RAMP.minFilter = THREE.NearestFilter;
RAMP.generateMipmaps = false;
RAMP.colorSpace = THREE.NoColorSpace;

const matCache = new Map<string, THREE.MeshToonMaterial>();
const paletteMats = new WeakSet<THREE.Material>();
export function toon(color: string): THREE.MeshToonMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: RAMP });
    matCache.set(color, m);
    paletteMats.add(m);
  }
  return m;
}

/** The plain palette color of a shared toon() material (they never change), or null for any other material. */
export function paletteColor(mat: THREE.Material): THREE.Color | null {
  return paletteMats.has(mat) ? (mat as THREE.MeshToonMaterial).color : null;
}
let baked: THREE.MeshToonMaterial | null = null;
/** toon() with its color carried by each vertex, so pieces of many palette colors draw as one. */
export function bakedToon(): THREE.MeshToonMaterial {
  return (baked ??= new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: RAMP, vertexColors: true }));
}

const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);

/** Every bevelled box made, one per size (see bevelBox). */
const bevelCache = new Map<string, THREE.BufferGeometry>();
const bevelShapes = new WeakSet<THREE.BufferGeometry>();

/**
 * A box of this size with its edges and corners cut at a small bevel, so
 * the toon light catches a bright line along each edge instead of meeting
 * at a hard seam. Each vertex carries `wear`: 0 on the flat faces, 1 along
 * the bevels, so a merge (see mergeStatic) can paint the edges a shade
 * lighter, like paint rubbed thin. Made once per size and shared.
 */
export function bevelBox(sx: number, sy: number, sz: number): THREE.BufferGeometry {
  const key = `${sx}|${sy}|${sz}`;
  let g = bevelCache.get(key);
  if (g) return g;
  const r = Math.min(0.07, Math.min(sx, sy, sz) * 0.16);
  g = new RoundedBoxGeometry(sx, sy, sz, 1, r);
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const wear = new Float32Array(nor.count);
  for (let i = 0; i < nor.count; i++) {
    const flat = Math.max(Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i)));
    wear[i] = THREE.MathUtils.smoothstep(1 - flat, 0.02, 0.2);
  }
  g.setAttribute("wear", new THREE.BufferAttribute(wear, 1));
  bevelCache.set(key, g);
  bevelShapes.add(g);
  return g;
}

function box(color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(bevelBox(sx, sy, sz), toon(color));
  m.position.set(x, y, z);
  return m;
}

/**
 * Height of the top of every floor-like pad (bases, stations, respawn flags, Conquest plinths) above the ground. Animals
 * ride on the ground itself, so pads are sunk into it and only just show; any higher and wheels and feet vanish into them.
 */
export const PAD_TOP = 0.06;

/**
 * A power up station: a short post holding a spinning gift box. The box
 * hides while the station recharges.
 */
export function buildStation(): { root: THREE.Group; box: THREE.Group } {
  const root = new THREE.Group();
  // Set into the ground with its top just above it (PAD_TOP), so animals, who ride on the ground, drive across it
  // instead of sinking into it.
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.3, 20), toon("#f4f1e8"));
  pad.position.y = PAD_TOP - 0.15;
  root.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.14, 6, 28), toon("#ffd166"));
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 0.45;
  ring.position.y = PAD_TOP;
  root.add(ring);
  const boxG = new THREE.Group();
  boxG.position.y = 1.8;
  boxG.add(box("#ff6b9a", 1.1, 1.1, 1.1));
  boxG.add(box("#ffd166", 1.16, 0.22, 1.16));
  boxG.add(box("#ffd166", 0.22, 1.16, 1.16));
  boxG.add(box("#ffffff", 0.5, 0.5, 0.5, 0, 0.75, 0));
  root.add(boxG);
  return { root, box: boxG };
}

export interface FlagRig {
  root: THREE.Group;
  cloth: THREE.Mesh;
  glow: THREE.Mesh;
  /** A pin that floats over the flag, drawn over everything, so you can always find it. */
  marker: THREE.Sprite;
  /** The cloth's own physics, for the flutter (see flyCloth). */
  sim: Cloth;
}

const CLOTH_W = 1.9;
const CLOTH_H = 1.25;
const POLE_H = 3.8;

/** The team's cloth: its color with its shape (sun or moon) in white, for color blind players. */
function clothTexture(color: string, shape: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 84;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 84);
  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.fillRect(0, 62, 128, 10);
  ctx.fillStyle = "#fffbea";
  const cx = 70;
  const cy = 38;
  if (shape === "moon") {
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fill();
    // The bite out of the moon is the cloth's own color: cut through, it showed as a black blot.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx + 10, cy - 6, 17, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#fffbea";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 17, cy + Math.sin(a) * 17);
      ctx.lineTo(cx + Math.cos(a) * 25, cy + Math.sin(a) * 25);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#2b2340";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 80);
  const tex = worldTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A round pin in the team's color with a little white flag on it. */
function markerTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 80;
  const ctx = c.getContext("2d")!;
  // The pin: a circle with a point at the bottom, on a dark edge.
  const pin = () => {
    ctx.beginPath();
    ctx.arc(32, 30, 24, Math.PI * 0.8, Math.PI * 2.2);
    ctx.lineTo(32, 76);
    ctx.closePath();
  };
  pin();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#2b2340";
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  // The flag on it.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(21, 14, 4, 30);
  ctx.beginPath();
  ctx.moveTo(25, 15);
  ctx.lineTo(45, 22);
  ctx.lineTo(25, 30);
  ctx.closePath();
  ctx.fill();
  // Drawn flat on the screen at about its own size (main.ts sets sizeAttenuation off).
  const tex = flatTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const flagLooks = new Map<string, { cloth: THREE.MeshToonMaterial; glow: THREE.MeshBasicMaterial; marker: THREE.SpriteMaterial; knob: THREE.MeshToonMaterial }>();
function flagLook(color: string, light: string, shape: string) {
  let look = flagLooks.get(color);
  if (!look) {
    look = {
      cloth: new THREE.MeshToonMaterial({ color: "#ffffff", map: clothTexture(color, shape), gradientMap: RAMP, side: THREE.DoubleSide }),
      // The glow ring on the ground under a flag is a decal (see decal.ts).
      glow: decal(new THREE.MeshBasicMaterial({ color: light, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })),
      marker: new THREE.SpriteMaterial({ map: markerTexture(color), depthTest: false, depthWrite: false, transparent: true }),
      knob: new THREE.MeshToonMaterial({ color, gradientMap: RAMP }),
    };
    flagLooks.set(color, look);
  }
  return look;
}

const glowGeo = new THREE.RingGeometry(1.0, 1.65, 32);
const knobGeo = new THREE.SphereGeometry(0.22, 12, 9);

/** Shapes every prop shares, which must outlive any one island. */
export function sharedShape(g: THREE.BufferGeometry): boolean {
  return g === cylGeo || g === glowGeo || g === knobGeo || bevelShapes.has(g);
}

/**
 * A team's flag: a tall pole and a big cloth in the team's color with its
 * shape, a glow ring on the ground and a pin floating above. The cloth
 * hangs from the pole's top with its near edge at x = 0 and flies out
 * along +x; waveFlag makes it flutter.
 */
export function buildFlag(color: string, light: string, shape: string): FlagRig {
  const look = flagLook(color, light, shape);
  const root = new THREE.Group();
  const pole = new THREE.Mesh(cylGeo, toon("#f4f1e8"));
  pole.scale.set(0.14, POLE_H, 0.14);
  pole.position.y = POLE_H / 2;
  root.add(pole);
  const knob = new THREE.Mesh(knobGeo, look.knob);
  knob.position.y = POLE_H + 0.12;
  root.add(knob);
  const geo = clothGeometry(CLOTH_W, CLOTH_H, 9, 5, -CLOTH_H / 2);
  const cloth = new THREE.Mesh(geo, look.cloth);
  cloth.position.set(0.07, POLE_H - 0.08, 0);
  root.add(cloth);
  const glow = new THREE.Mesh(glowGeo, look.glow.clone());
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.06;
  root.add(glow);
  const marker = new THREE.Sprite(look.marker);
  marker.center.set(0.5, 0);
  marker.renderOrder = 20;
  marker.position.y = POLE_H + 0.7;
  root.add(marker);
  return { root, cloth, glow, marker, sim: clothSim(geo) };
}

/**
 * A cloth hanging off a pole at x = 0 and flying out along +x, `cols` x `rows`
 * squares, raised by `lift` (its middle is at 0 before that). Its bounds are
 * made big enough for anywhere the cloth can swing, so it's never culled
 * while it shows.
 */
function clothGeometry(w: number, h: number, cols: number, rows: number, lift: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h, cols, rows);
  geo.translate(w / 2, lift, 0);
  geo.userData.grid = [cols + 1, rows + 1];
  const top = lift + h / 2;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, top - h / 2, 0), Math.hypot(w, h) * 1.05);
  return geo;
}

function clothSim(geo: THREE.BufferGeometry): Cloth {
  const [cols, rows] = geo.userData.grid as [number, number];
  return new Cloth(geo.attributes.position.array as Float32Array, cols, rows);
}

const clothAt = new THREE.Vector3();
const clothScale = new THREE.Vector3();
const clothTurn = new THREE.Quaternion();
/** The breeze every flag feels, m/s in the world, before its own motion. */
const BREEZE_X = 3.4;
const BREEZE_Z = 1.6;

/**
 * Fly a cloth for `dt` seconds: the breeze (scaled by `breeze`, 0..1), and
 * the air the flag moves and spins through, by where its mesh is in the world
 * (its matrices must be up to date, or it reads last frame's, a frame behind).
 */
export function flyCloth(mesh: THREE.Mesh, sim: Cloth, dt: number, breeze: number): void {
  mesh.updateWorldMatrix(true, false);
  mesh.matrixWorld.decompose(clothAt, clothTurn, clothScale);
  const e = mesh.matrixWorld.elements;
  // The local x axis in the world is (cos, 0, -sin) for a turn about y.
  const yaw = Math.atan2(-e[2], e[0]);
  const k = 0.55 + 0.45 * breeze;
  sim.step(dt, clothAt.x, clothAt.y, clothAt.z, yaw, clothScale.x, { windX: BREEZE_X * k, windZ: BREEZE_Z * k, gust: 0.25 + 0.6 * breeze });
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
  (pos.array as Float32Array).set(sim.pos);
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/** Fly a team flag's cloth (see flyCloth). */
export function waveFlag(rig: FlagRig, dt: number, strength: number): void {
  flyCloth(rig.cloth, rig.sim, dt, strength);
}

/** A flag that went out of sight comes back hanging still, not mid swing from where it was. */
export function restFlag(rig: FlagRig): void {
  rig.sim.reset();
}

type TreePart = { geo: THREE.BufferGeometry; mat: THREE.Material; offset: THREE.Matrix4 };

/** Bake a few shapes, each placed by its own matrix, into one geometry. */
function fuse(pieces: Array<[THREE.BufferGeometry, THREE.Matrix4]>): THREE.BufferGeometry {
  const geos = pieces.map(([g, m]) => {
    const c = g.clone().applyMatrix4(m);
    for (const name of Object.keys(c.attributes)) if (name !== "position" && name !== "normal") c.deleteAttribute(name);
    return c.index ? c.toNonIndexed() : c;
  });
  return mergeGeometries(geos)!;
}

const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const ID = new THREE.Matrix4();

/** Surface-hugging ornament coordinates in tree-local space so bulbs sway & fade in lock-step with foliage. */
function treeOrnamentSpots(style: string): Array<[number, number, number]> {
  switch (style) {
    case "palm":
      return [0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * Math.PI * 2;
        return [0.62 + Math.sin(a) * 1.25, 4.42, Math.cos(a) * 1.25];
      });
    case "pine": {
      const out: Array<[number, number, number]> = [];
      const rings = [
        { y: 1.16, r: 1.21, n: 4, off: 0.25 },
        { y: 2.25, r: 0.86, n: 3, off: 0.95 },
        { y: 3.34, r: 0.53, n: 2, off: 1.55 },
      ];
      for (const ring of rings) {
        for (let i = 0; i < ring.n; i++) {
          const a = (i / ring.n) * Math.PI * 2 + ring.off;
          out.push([Math.cos(a) * ring.r, ring.y, Math.sin(a) * ring.r]);
        }
      }
      return out;
    }
    case "cactus":
      return [
        [0.82, 2.48, 0],
        [-0.78, 2.12, 0],
        [0, 1.9, 0.39],
        [0, 1.35, -0.39],
        [0.37, 1.65, 0.14],
        [-0.37, 2.1, -0.14],
      ];
    case "dead":
      return [
        [0.52, 2.34, 0],
        [-0.46, 2.05, 0.1],
        [0.1, 2.76, -0.34],
        [0.18, 1.65, 0.12],
        [-0.18, 1.38, -0.1],
      ];
    case "autumn":
      return [
        [0, 4.2, 1.95],
        [1.64, 4.5, -1.04],
        [-1.64, 4.45, 1.04],
        [2.34, 3.9, 0.9],
        [-2.28, 4.0, -0.98],
        [0.4, 4.1, -2.22],
        [1.34, 5.45, 1.06],
        [-1.24, 5.2, 1.2],
      ];
    default:
      return [
        [0, 2.85, 1.45],
        [0.85, 2.95, -1.18],
        [-1.34, 2.85, 0.54],
        [1.7, 2.6, 0.6],
        [-1.56, 2.7, -0.8],
        [0.94, 3.85, 0.78],
      ];
  }
}

/**
 * Tree parts for instanced forests in each world's style: each part is one
 * shape (several fused together) drawn as one batch for the whole island.
 */
export function treeParts(
  style: string,
  trunk: string,
  leaf: string,
  leafLight: string,
  holiday: HolidayTheme = "none",
  lightPalette?: readonly string[],
): TreePart[] {
  const ball = new THREE.SphereGeometry(1, 10, 7);
  /** A smaller leaf mass, in fewer facets: the extra lumps that break a round crown's outline. */
  const lump = new THREE.SphereGeometry(1, 8, 6);
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cone = new THREE.ConeGeometry(1, 1, 9);
  let baseParts: TreePart[];
  switch (style) {
    case "palm": {
      // A leaning, ringed trunk under a crown of drooping fronds and coconuts.
      const trunkGeo = fuse([0, 1, 2, 3, 4].map((k) => [tube, M(k * 0.12, 0.45 + k * 0.9, 0, 0.42 - k * 0.04, 0.95, 0.42 - k * 0.04, 0, 0, -0.08 - k * 0.03)]));
      const fronds = fuse(
        [0, 1, 2, 3, 4, 5].map((k) => {
          const a = (k / 6) * Math.PI * 2;
          return [ball, M(0.62 + Math.sin(a) * 1.3, 4.5, Math.cos(a) * 1.3, 0.45, 0.12, 1.5, 0.35, a, 0)];
        }),
      );
      const nuts = fuse([0, 1, 2].map((k) => [ball, M(0.62 + Math.sin(k * 2.1) * 0.3, 4.25, Math.cos(k * 2.1) * 0.3, 0.2, 0.2, 0.2)]));
      baseParts = [
        { geo: trunkGeo, mat: toon(trunk), offset: ID },
        { geo: fronds, mat: toon(leaf), offset: ID },
        { geo: nuts, mat: toon("#7a5a3b"), offset: ID },
      ];
      break;
    }
    case "pine": {
      const tiers = fuse([0, 1, 2].map((k) => [cone, M(0, 1.6 + k * 1.05, 0, 1.6 - k * 0.42, 1.6, 1.6 - k * 0.42)]));
      const caps = fuse([0, 1, 2].map((k) => [cone, M(0, 2.05 + k * 1.05, 0, 0.75 - k * 0.2, 0.7, 0.75 - k * 0.2)]));
      baseParts = [
        { geo: tube, mat: toon(trunk), offset: M(0, 0.6, 0, 0.45, 1.2, 0.45) },
        { geo: tiers, mat: toon(leaf), offset: ID },
        { geo: caps, mat: toon(leafLight), offset: ID },
      ];
      break;
    }
    case "cactus": {
      const cap = new THREE.CapsuleGeometry(0.4, 1, 3, 8);
      const body = fuse([
        [cap, M(0, 1.3, 0, 1, 1.6, 1)],
        [cap, M(0.62, 1.55, 0, 0.6, 0.5, 0.6)],
        [cap, M(0.82, 2.05, 0, 0.6, 0.6, 0.6)],
        [cap, M(-0.6, 1.25, 0, 0.55, 0.45, 0.55)],
        [cap, M(-0.78, 1.7, 0, 0.55, 0.55, 0.55)],
      ]);
      baseParts = [
        { geo: body, mat: toon(leaf), offset: ID },
        { geo: ball, mat: toon("#ff6b9a"), offset: M(0, 2.6, 0, 0.22, 0.16, 0.22) },
      ];
      break;
    }
    case "dead": {
      // Bare black branches with glowing tips, for the lava world.
      const branches = fuse([
        [tube, M(0, 1.2, 0, 0.4, 2.4, 0.4)],
        [tube, M(0.45, 2.3, 0, 0.18, 1.2, 0.18, 0, 0, -0.8)],
        [tube, M(-0.4, 2.0, 0.1, 0.16, 1.0, 0.16, 0.2, 0, 0.9)],
        [tube, M(0.1, 2.7, -0.3, 0.14, 0.9, 0.14, -0.6, 0, 0)],
      ]);
      const tips = fuse([
        [ball, M(0.9, 2.65, 0, 0.13, 0.13, 0.13)],
        [ball, M(-0.78, 2.3, 0.1, 0.12, 0.12, 0.12)],
        [ball, M(0.1, 3.05, -0.55, 0.12, 0.12, 0.12)],
      ]);
      baseParts = [
        { geo: branches, mat: toon(trunk), offset: ID },
        { geo: tips, mat: new THREE.MeshBasicMaterial({ color: "#ffb347" }), offset: ID },
      ];
      break;
    }
    case "autumn": {
      // Tall rich fall maple/oak trees with thick layered foliage.
      const tallTrunk = fuse([
        [tube, M(0, 1.8, 0, 0.56, 3.6, 0.56)],
        [tube, M(0.45, 3.3, 0.2, 0.24, 1.4, 0.24, 0.2, 0, -0.55)],
        [tube, M(-0.42, 3.1, -0.22, 0.22, 1.3, 0.22, -0.25, 0, 0.52)],
      ]);
      const foliage = fuse([
        [ball, M(0, 4.4, 0, 2.0, 1.65, 2.0)],
        [ball, M(1.15, 3.9, 0.45, 1.35, 1.15, 1.35)],
        [ball, M(-1.05, 4.0, -0.5, 1.4, 1.2, 1.4)],
        [ball, M(0.2, 4.1, -1.05, 1.25, 1.1, 1.25)],
      ]);
      const crownGold = fuse([
        [ball, M(0.45, 5.45, 0.3, 1.25, 1.0, 1.25)],
        [ball, M(-0.55, 5.15, 0.55, 1.0, 0.85, 1.0)],
      ]);
      baseParts = [
        { geo: tallTrunk, mat: toon(trunk), offset: ID },
        { geo: foliage, mat: toon(leaf), offset: ID },
        { geo: crownGold, mat: toon(leafLight), offset: ID },
      ];
      break;
    }
    default: {
      // Round, soft trees: a trunk that tapers up from a flared foot, two limbs reaching into a lumpy crown of
      // leaf masses, and a lighter top where the sun lands.
      const taper = new THREE.CylinderGeometry(0.3, 0.5, 1, 8);
      const flare = new THREE.CylinderGeometry(0.5, 1, 1, 8);
      const bole = fuse([
        [taper, M(0, 1.05, 0, 0.5, 2.1, 0.5)],
        [flare, M(0, 0.15, 0, 0.5, 0.3, 0.5)],
        [taper, M(0.34, 2.05, 0.08, 0.2, 1.0, 0.2, 0.15, 0, -0.62)],
        [taper, M(-0.3, 2.1, -0.12, 0.18, 0.9, 0.18, -0.2, 0, 0.58)],
      ]);
      const crown = fuse([
        [ball, M(0, 3.0, 0, 1.3, 1.12, 1.3)],
        [ball, M(1.15, 2.7, 0.4, 0.92, 0.82, 0.92)],
        [ball, M(-1.05, 2.85, -0.5, 0.96, 0.84, 0.96)],
        [lump, M(0.3, 2.55, -1.15, 0.84, 0.74, 0.84)],
        [lump, M(-0.5, 2.5, 1.05, 0.8, 0.7, 0.8)],
        [lump, M(0.75, 3.35, -0.6, 0.7, 0.62, 0.7)],
      ]);
      const top = fuse([
        [ball, M(0.25, 3.85, 0.25, 0.82, 0.7, 0.82)],
        [lump, M(-0.6, 3.55, 0.3, 0.6, 0.52, 0.6)],
      ]);
      baseParts = [
        { geo: bole, mat: toon(trunk), offset: ID },
        { geo: crown, mat: toon(leaf), offset: ID },
        { geo: top, mat: toon(leafLight), offset: ID },
      ];
      break;
    }
  }

  // Their own shade (see occlusion.ts): a crown lights as one ball, darker
  // beneath and in its creases; a trunk is darker at its foot, and a little
  // all over under its crown.
  const leafy = style !== "cactus" && style !== "dead";
  if (leafy) crownShade(baseParts.slice(1).map((p) => p.geo), style === "palm" ? 0.35 : 0.6);
  baseParts.forEach((p, i) => {
    if (!leafy || i === 0) groundShade(p.geo, p.offset.equals(ID) ? null : p.offset, leafy ? 0.8 : 1);
  });

  if (holiday !== "none") {
    const spots = treeOrnamentSpots(style);
    const bulbSphere = new THREE.SphereGeometry(style === "cactus" || style === "dead" ? 0.13 : 0.165, 6, 5);
    const colors =
      holiday === "christmas"
        ? lightPalette && lightPalette.length >= 3
          ? [lightPalette[0], lightPalette[1], lightPalette[3] ?? lightPalette[2]]
          : ["#ff4757", "#ffd166", "#54d2ff"]
        : ["#ff8c24", "#b35cff", "#ffd166"];
    const buckets: Array<Array<[THREE.BufferGeometry, THREE.Matrix4]>> = colors.map(() => []);
    spots.forEach(([ox, oy, oz], idx) => {
      buckets[idx % buckets.length].push([bulbSphere, M(ox, oy, oz, 1, 1, 1)]);
    });
    buckets.forEach((pieces, idx) => {
      if (pieces.length === 0) return;
      baseParts.push({
        geo: fuse(pieces),
        mat: new THREE.MeshBasicMaterial({ color: colors[idx] }),
        offset: ID,
      });
    });
  }
  return baseParts;
}

const HOLIDAY_STAR_MAT = new THREE.MeshBasicMaterial({ color: "#ffe66d" });
const HORIZON_FESTIVE_MATS = ["#ff4757", "#ffd166", "#2ed573", "#54d2ff", "#fff8eb"].map(
  (color) => new THREE.MeshBasicMaterial({ color, fog: false }),
);

/** Create one shared glowing basic material per holiday palette color for zero-GC twinkling & clean disposal. */
export function createHolidayBulbMats(palette: readonly string[]): THREE.MeshBasicMaterial[] {
  return palette.map((color) => new THREE.MeshBasicMaterial({ color }));
}

/** Layered evergreen holly wreath with berries and crimson ribbon bow, centered at origin facing +Z. */
export function buildWreath(radius = 0.65): THREE.Group {
  const g = new THREE.Group();
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.25, 7, 16), toon("#1d6b42"));
  g.add(baseRing);
  const tuftRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.94, radius * 0.14, 6, 14), toon("#2e8f59"));
  tuftRing.position.z = radius * 0.08;
  g.add(tuftRing);

  const berryGeo = new THREE.SphereGeometry(radius * 0.11, 6, 5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const isGold = i % 3 === 1;
    const berry = new THREE.Mesh(berryGeo, toon(isGold ? "#ffd166" : "#e63946"));
    berry.position.set(Math.cos(a) * radius * 0.96, Math.sin(a) * radius * 0.96, radius * 0.23);
    g.add(berry);
  }

  // Crimson ribbon bow at the bottom of the wreath
  const by = -radius * 0.94;
  const bz = radius * 0.24;
  g.add(box("#d92638", radius * 0.3, radius * 0.26, radius * 0.22, 0, by, bz));
  const loopGeo = new THREE.TorusGeometry(radius * 0.22, radius * 0.08, 5, 10);
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, toon("#e63946"));
    loop.position.set(sx * radius * 0.26, by + radius * 0.04, bz);
    loop.rotation.z = sx * 0.35;
    loop.scale.set(1.2, 0.78, 0.7);
    g.add(loop);
    const tail = box("#d92638", radius * 0.16, radius * 0.56, radius * 0.08, sx * radius * 0.16, by - radius * 0.34, bz - 0.02);
    tail.rotation.z = sx * 0.28;
    g.add(tail);
  }
  return g;
}

/**
 * Smooth striped peppermint candy cane grounded at y = 0 with a deep tapered snow-drift skirt
 * extending to -sink so it never floats on sloped terrain. Built from continuous curved TubeGeometry
 * bands in crimson & ivory toon materials so it batches cleanly into 2 draw calls with zero kinks.
 */
export function buildCandyCane(height = 2.6, sink = 0.4): THREE.Group {
  const g = new THREE.Group();
  const radius = Math.max(0.08, height * 0.055);
  const hookR = height * 0.14;
  const straightTop = height - hookR;
  const pts: THREE.Vector3[] = [
    new THREE.Vector3(0, -sink, 0),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, straightTop * 0.55, 0),
    new THREE.Vector3(0, straightTop - hookR * 0.25, 0),
    new THREE.Vector3(0, straightTop, 0),
    new THREE.Vector3(hookR * 0.29, straightTop + hookR * 0.71, 0),
    new THREE.Vector3(hookR, height, 0),
    new THREE.Vector3(hookR * 1.71, straightTop + hookR * 0.71, 0),
    new THREE.Vector3(hookR * 2.0, straightTop, 0),
    new THREE.Vector3(hookR * 2.0, straightTop - hookR * 0.55, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const stripes = 16;
  const red = toon("#e63946");
  const white = toon("#fff9f0");

  for (let i = 0; i < stripes; i++) {
    const u0 = i / stripes;
    const u1 = Math.min(1, (i + 1) / stripes + 0.008);
    const subPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 4; s++) subPts.push(curve.getPoint(u0 + ((u1 - u0) * s) / 4));
    const subCurve = new THREE.CatmullRomCurve3(subPts);
    // The bands overlap a little so no crack shows between them; the red ones are a touch fatter, so
    // where they overlap one surface is always on top instead of the two flickering through each other
    // (fat enough that a white band twisted half a facet round still stays inside).
    const band = new THREE.Mesh(new THREE.TubeGeometry(subCurve, 5, i % 2 === 0 ? radius : radius * 1.12, 10, false), i % 2 === 0 ? white : red);
    g.add(band);
  }
  const tipCap = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 7), red);
  tipCap.position.copy(pts[pts.length - 1]);
  g.add(tipCap);

  // Tapered snow drift collar extending below y = 0 so slopes never expose an air gap
  const moundH = sink + radius * 1.25;
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.85, radius * 3.1, moundH, 10), toon("#f2f8ff"));
  mound.position.y = -sink + moundH * 0.5;
  g.add(mound);
  return g;
}

/** Draped catenary evergreen cord with evenly spaced glowing holiday light bulbs. */
export function buildStringLights(
  start: THREE.Vector3,
  end: THREE.Vector3,
  sag: number,
  bulbCount: number,
  bulbRadius: number,
  lightMats?: THREE.MeshBasicMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(start.clone(), mid, end.clone());
  const cord = new THREE.Mesh(
    new THREE.TubeGeometry(curve, Math.max(8, bulbCount * 2), Math.max(0.032, bulbRadius * 0.25), 5, false),
    toon("#1b4332"),
  );
  g.add(cord);

  const count = Math.max(2, bulbCount);
  const bulbGeo = new THREE.SphereGeometry(bulbRadius, 7, 5);
  const socketGeo = new THREE.CylinderGeometry(bulbRadius * 0.45, bulbRadius * 0.55, bulbRadius * 0.7, 6);
  const socketMat = toon("#244d38");
  const mats = lightMats && lightMats.length > 0 ? lightMats : [HOLIDAY_STAR_MAT];

  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const pt = curve.getPoint(u);
    const sock = new THREE.Mesh(socketGeo, socketMat);
    sock.position.set(pt.x, pt.y - bulbRadius * 0.32, pt.z);
    g.add(sock);

    const bulb = new THREE.Mesh(bulbGeo, mats[i % mats.length]);
    bulb.position.set(pt.x, pt.y - bulbRadius * 1.15, pt.z);
    bulb.scale.set(0.92, 1.24, 0.92);
    g.add(bulb);
  }
  return g;
}

/** Composite snow-frosted glowing Christmas tree landmark with exact cone-hugging bulbs, star topper, and grounded snow-mound base. */
export function buildChristmasTree(scale = 1, variant = 0, lightMats?: THREE.MeshBasicMaterial[]): THREE.Group {
  const g = new THREE.Group();

  // Low-profile deep-skirted snow drift (top +0.08, skirt down to -1.12) so trees melt smoothly into hillsides
  const snowBase = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.85, 1.2, 12), toon("#f2f8ff"));
  snowBase.position.y = -0.52;
  g.add(snowBase);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 2.05, 8), toon("#6f4528"));
  trunk.position.y = 0.37;
  g.add(trunk);

  // 4 lush pine tiers with slope-matched snow-frosted upper caps (zero overhanging lip)
  const tiers = [
    { y: 1.85, r: 1.95, h: 1.85, col: "#1b5e3c", bulbs: 7 },
    { y: 3.05, r: 1.56, h: 1.65, col: "#216e47", bulbs: 6 },
    { y: 4.15, r: 1.18, h: 1.45, col: "#1b5e3c", bulbs: 4 },
    { y: 5.15, r: 0.78, h: 1.25, col: "#24784d", bulbs: 3 },
  ];
  const mats = lightMats && lightMats.length > 0 ? lightMats : [HOLIDAY_STAR_MAT];
  const bulbGeo = new THREE.SphereGeometry(0.14, 7, 5);
  let bulbIdx = 0;
  for (let ti = 0; ti < tiers.length; ti++) {
    const t = tiers[ti];
    const bough = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 10), toon(t.col));
    bough.position.y = t.y;
    g.add(bough);
    // Exact matching slope (0.55x radius & 0.55x height) so snow mantle hugs the bough seamlessly
    const frost = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.55, t.h * 0.55, 10), toon("#f4f9ff"));
    frost.position.y = t.y + t.h * 0.225 + 0.025;
    g.add(frost);

    // Place glowing bulbs directly on this tier's exact cone surface
    const yBottom = t.y - t.h * 0.5;
    for (let bi = 0; bi < t.bulbs; bi++) {
      const frac = bi / t.bulbs;
      const v = 0.16 + ((bi % 2) * 0.18 + frac * 0.12); // stays cleanly on the green bough rim
      const by = yBottom + v * t.h;
      const br = t.r * (1 - v) + 0.03;
      const ang = frac * Math.PI * 2 + ti * 0.85 + variant * 1.1;
      const bulb = new THREE.Mesh(bulbGeo, mats[(bulbIdx + variant) % mats.length]);
      bulb.position.set(Math.cos(ang) * br, by, Math.sin(ang) * br);
      g.add(bulb);
      bulbIdx++;
    }
  }

  // Golden collar socket + glowing 3D star topper seamlessly joined to the treetop apex (y = 5.775)
  const starCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.26, 8), toon("#e9b949"));
  starCollar.position.y = 5.82;
  g.add(starCollar);
  const starY = 6.08;
  const starGeo = new THREE.OctahedronGeometry(0.42, 0);
  const starA = new THREE.Mesh(starGeo, HOLIDAY_STAR_MAT);
  starA.position.y = starY;
  starA.scale.set(1.0, 1.35, 0.45);
  g.add(starA);
  const starB = new THREE.Mesh(starGeo, HOLIDAY_STAR_MAT);
  starB.position.y = starY;
  starB.rotation.z = Math.PI / 4;
  starB.scale.set(1.2, 0.75, 0.45);
  g.add(starB);

  // Wrapped gift boxes firmly nestled into the top of the snow drift (radius <= 0.88 < 1.18)
  const giftSpecs = [
    { a: 0.4 + variant * 0.7, r: 0.82, w: 0.56, h: 0.5, d: 0.56, col: "#d93848", rib: "#ffd166" },
    { a: 2.5 + variant * 0.7, r: 0.86, w: 0.52, h: 0.44, d: 0.52, col: "#2d936c", rib: "#fff8eb" },
    { a: 4.6 + variant * 0.7, r: 0.8, w: 0.48, h: 0.56, d: 0.48, col: "#3898ff", rib: "#ffd166" },
  ];
  const giftCount = 2 + (variant % 2);
  for (let i = 0; i < giftCount; i++) {
    const gf = giftSpecs[i];
    const gx = Math.cos(gf.a) * gf.r;
    const gz = Math.sin(gf.a) * gf.r;
    const gift = new THREE.Group();
    gift.position.set(gx, 0.04 + gf.h * 0.5, gz);
    gift.rotation.y = gf.a * 0.8;
    gift.add(box(gf.col, gf.w, gf.h, gf.d));
    gift.add(box(gf.rib, gf.w + 0.04, gf.h + 0.03, 0.11));
    gift.add(box(gf.rib, 0.11, gf.h + 0.03, gf.d + 0.04));
    g.add(gift);
  }

  if (scale !== 1) g.scale.setScalar(scale);
  return g;
}

export function buildBase(
  teamColor: string,
  teamLight: string,
  shape: string,
  radius = 4.2,
  holiday: HolidayTheme = "none",
  lightMats?: THREE.MeshBasicMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  // The pad is set into the ground (which is leveled under it, see terrain.ts footings) with its top just above it:
  // animals ride on the ground, so a raised floor would swallow their wheels and feet.
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.4, 0.5, 32), toon(teamLight));
  pad.name = "pad";
  pad.position.y = PAD_TOP - 0.25;
  g.add(pad);
  // A low curb round the edge, flattened so a wheel rolling over it barely rises.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.22, 8, 40), toon(teamColor));
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 0.3;
  ring.position.y = PAD_TOP;
  g.add(ring);
  // Two posts and a banner with the team shape, readable without color.
  g.add(box(teamColor, 0.4, 4.5, 0.4, -2.6, 2.15, -2.6));
  g.add(box(teamColor, 0.4, 4.5, 0.4, 2.6, 2.15, -2.6));
  // Ends tucked into the posts: flush with their outer faces, the two would flicker through each other.
  g.add(box(teamLight, 5.5, 1.1, 0.25, 0, 4.0, -2.6));
  const emblemGeo = shape === "sun" ? new THREE.CylinderGeometry(0.55, 0.55, 0.3, 8) : new THREE.TorusGeometry(0.42, 0.18, 6, 16, Math.PI * 1.3);
  const emblem = new THREE.Mesh(emblemGeo, toon(teamColor));
  if (shape === "sun") emblem.rotation.x = Math.PI / 2;
  emblem.position.set(0, 4.0, -2.4);
  g.add(emblem);

  if (holiday === "christmas") {
    // Upper banner lights & wreaths anchored flush to posts & beam (hidden cleanly when banner fades behind camera)
    const festUpper = new THREE.Group();
    festUpper.name = "festUpper";
    festUpper.add(buildStringLights(new THREE.Vector3(-2.58, 3.46, -2.41), new THREE.Vector3(2.58, 3.46, -2.41), 0.38, 9, 0.13, lightMats));
    festUpper.add(buildStringLights(new THREE.Vector3(-2.58, 3.46, -2.79), new THREE.Vector3(2.58, 3.46, -2.79), 0.38, 9, 0.13, lightMats));
    festUpper.add(buildStringLights(new THREE.Vector3(-2.58, 4.54, -2.6), new THREE.Vector3(2.58, 4.54, -2.6), 0.04, 7, 0.115, lightMats));
    for (const sx of [-1, 1]) {
      const wreath = buildWreath(0.44);
      wreath.position.set(sx * 2.6, 2.55, -2.38);
      festUpper.add(wreath);
    }
    g.add(festUpper);

    // Grounded peppermint candy canes seated directly on top of the base pad (top at PAD_TOP)
    const festBase = new THREE.Group();
    for (const sx of [-1, 1]) {
      const cane = buildCandyCane(2.4, 0.42);
      cane.position.set(sx * 3.15, PAD_TOP - 0.01, -2.15);
      cane.rotation.y = sx > 0 ? Math.PI * 0.85 : Math.PI * 0.15;
      festBase.add(cane);
    }
    g.add(festBase);
  }
  return g;
}

/** A short post with a team pennant, set where a bridge lands in a homeland. */
export function buildBorderPost(
  teamColor: string,
  teamLight: string,
  holiday: HolidayTheme = "none",
  lightMats?: THREE.MeshBasicMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  g.add(box("#f4f1e8", 0.3, 3, 0.3, 0, 1.5, 0));
  g.add(box(teamColor, 0.08, 0.7, 1.1, 0, 2.55, 0.55));
  g.add(box(teamLight, 0.5, 0.3, 0.5, 0, 3.1, 0));
  if (holiday === "christmas") {
    const wreath = buildWreath(0.32);
    wreath.position.set(0, 1.72, -0.17);
    wreath.rotation.y = Math.PI;
    g.add(wreath);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.1, 8), toon("#2d4c3b"));
    collar.position.set(0, 3.27, 0);
    g.add(collar);
    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 8, 6),
      lightMats && lightMats.length > 1 ? lightMats[1] : HOLIDAY_STAR_MAT,
    );
    finial.position.set(0, 3.41, 0);
    g.add(finial);
  }
  return g;
}

/** A white cross on a red disc, worn over a medic's head. */
export function buildMedicBadge(): THREE.Group {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16), toon("#e8455b"));
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  g.add(box("#ffffff", 0.5, 0.15, 0.16, 0, 0, 0.02));
  g.add(box("#ffffff", 0.15, 0.5, 0.16, 0, 0, 0.02));
  return g;
}

/** A medic's respawn flag: a tall white pole, a team pennant and a cross. */
export function buildRespawnFlag(teamColor: string): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.2, 16), toon("#f4f1e8"));
  pad.position.y = PAD_TOP - 0.1;
  g.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.1, 6, 24), toon(teamColor));
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 0.6;
  ring.position.y = PAD_TOP;
  g.add(ring);
  const pole = new THREE.Mesh(cylGeo, toon("#f4f1e8"));
  pole.scale.set(0.12, 3.4, 0.12);
  pole.position.y = 1.7;
  g.add(pole);
  g.add(box(teamColor, 1.2, 0.8, 0.08, 0.62, 3.0, 0));
  g.add(box("#ffffff", 0.5, 0.14, 0.1, 0.62, 3.0, 0));
  g.add(box("#ffffff", 0.14, 0.5, 0.1, 0.62, 3.0, 0));
  return g;
}

/** Floating golden 3D crown worn by the current match's kill leader. */
export function buildCrown(): THREE.Group {
  const g = new THREE.Group();
  const gold = new THREE.MeshToonMaterial({ color: "#ffd147", emissive: "#b56d00", emissiveIntensity: 0.35, gradientMap: RAMP });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.4, 0.26, 14), gold);
  g.add(band);
  const spikeGeo = new THREE.ConeGeometry(0.14, 0.38, 6);
  const jewelGeo = new THREE.SphereGeometry(0.07, 8, 6);
  const gems = ["#ff4d6d", "#38bdf8", "#5ef27b"];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, gold);
    spike.position.set(Math.sin(a) * 0.36, 0.26, Math.cos(a) * 0.36);
    g.add(spike);
    const gem = new THREE.Mesh(jewelGeo, toon(gems[i % gems.length]));
    gem.position.set(Math.sin(a) * 0.36, 0.45, Math.cos(a) * 0.36);
    g.add(gem);
  }
  return g;
}

export interface RocketTowerRig {
  root: THREE.Group;
  turret: THREE.Group;
}

/** Conquest mini rocket tower: compact armored tripod + swiveling dual-tube launcher. */
export function buildRocketTower(teamColor: string, teamLight = teamColor): RocketTowerRig {
  const root = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 0.65, 12), toon("#4a4f63"));
  base.position.y = 0.32;
  root.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.12, 6, 20), toon(teamColor));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.64;
  root.add(ring);
  const stem = new THREE.Mesh(cylGeo, toon("#6b7280"));
  stem.scale.set(0.42, 1.2, 0.42);
  stem.position.y = 1.15;
  root.add(stem);

  const turret = new THREE.Group();
  turret.position.y = 1.85;
  turret.add(box(teamColor, 0.95, 0.65, 1.1, 0, 0, 0));
  turret.add(box(teamLight, 0.45, 0.22, 0.6, 0, 0.4, -0.1));
  const tubeGeo = new THREE.CylinderGeometry(0.18, 0.18, 1.3, 10);
  tubeGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.34, 0.34]) {
    const t = new THREE.Mesh(tubeGeo, toon("#2e3440"));
    t.position.set(sx, 0.08, 0.42);
    turret.add(t);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 8), toon("#ff6b4a"));
    tip.rotation.x = Math.PI / 2;
    tip.position.set(sx, 0.08, 1.12);
    turret.add(tip);
  }
  root.add(turret);
  return { root, turret };
}

export interface ConquestFlagRig {
  root: THREE.Group;
  cloth: THREE.Mesh;
  /** The pennant's own physics: fly it with flyCloth. */
  sim: Cloth;
  ring: THREE.Mesh;
  fill: THREE.Mesh;
  beacon: THREE.Mesh;
  orb: THREE.Mesh;
  setOwner(owner: -1 | 0 | 1, progress: number, teamColors: [string, string], contested?: boolean, time?: number): void;
}

/** Conquest Control capture sector: stone plinth, tall hoisting flagpole, sky beacon, 16m perimeter ring, and dynamic fill zone. */
export function buildConquestFlag(radius = 16): ConquestFlagRig {
  const root = new THREE.Group();

  // Stepped stone plinth with accent collar, set into the ground so animals drive over it rather than through it.
  const plinthBase = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 0.36, 20), toon("#cfc8bc"));
  plinthBase.position.y = PAD_TOP - 0.18;
  root.add(plinthBase);
  const plinthTop = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 0.32, 20), toon("#ece6d9"));
  plinthTop.position.y = PAD_TOP + 0.08 - 0.16;
  root.add(plinthTop);
  const collarMat = new THREE.MeshToonMaterial({ color: "#cbd5e1", gradientMap: RAMP });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.14, 8, 24), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.z = 0.4;
  collar.position.y = PAD_TOP + 0.08;
  root.add(collar);

  // Tall flagpole + waving pennant
  const pole = new THREE.Mesh(cylGeo, toon("#f8f5ee"));
  pole.scale.set(0.24, 11.7, 0.24);
  pole.position.y = 5.75;
  root.add(pole);

  const clothMat = new THREE.MeshToonMaterial({ color: "#cbd5e1", gradientMap: RAMP, side: THREE.DoubleSide });
  const clothGeo = clothGeometry(4.0, 2.2, 11, 6, 0);
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.12, 9.4, 0);
  root.add(cloth);

  const orbMat = new THREE.MeshToonMaterial({ color: "#e2e8f0", emissive: "#94a3b8", emissiveIntensity: 0.45, gradientMap: RAMP });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), orbMat);
  orb.position.y = 11.8;
  root.add(orb);

  // Tall translucent sky beacon visible across the valley
  const beaconMat = new THREE.MeshBasicMaterial({
    color: "#e2e8f0",
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.95, 34, 12, 1, true), beaconMat);
  beacon.position.y = 18.5;
  root.add(beacon);

  // Wide outer capture perimeter ring (a decal, see decal.ts)
  const ringMat = decal(new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(2, radius - 0.85), radius, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;
  root.add(ring);

  // Dynamic inner capture progress fill disc (scales 0.18..1.0 with |progress|)
  const fillMat = decal(new THREE.MeshBasicMaterial({
    color: "#e2e8f0",
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const fill = new THREE.Mesh(new THREE.CircleGeometry(Math.max(2, radius - 0.9), 48), fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.18;
  root.add(fill);

  const cNeutral = new THREE.Color("#dbe2ec");
  const cWarn = new THREE.Color("#ffd166");
  const cTeam0 = new THREE.Color();
  const cTeam1 = new THREE.Color();
  const cTmp = new THREE.Color();
  const cRing = new THREE.Color();

  return {
    root,
    cloth,
    sim: clothSim(clothGeo),
    ring,
    fill,
    beacon,
    orb,
    setOwner(owner, progress, teamColors, contested = false, time = 0) {
      cTeam0.set(teamColors[0]);
      cTeam1.set(teamColors[1]);
      const mag = Math.min(1, Math.abs(progress));
      if (owner === 0) cTmp.copy(cTeam0);
      else if (owner === 1) cTmp.copy(cTeam1);
      else if (progress > 0.03) cTmp.copy(cNeutral).lerp(cTeam0, mag);
      else if (progress < -0.03) cTmp.copy(cNeutral).lerp(cTeam1, mag);
      else cTmp.copy(cNeutral);

      const pulse = contested ? 0.5 + 0.5 * Math.sin(time * 8) : 0;
      cRing.copy(cTmp);
      if (contested) cRing.lerp(cWarn, 0.45 * pulse);

      clothMat.color.copy(cTmp);
      collarMat.color.copy(cTmp);
      orbMat.color.copy(cTmp);
      orbMat.emissive.copy(cRing);
      orbMat.emissiveIntensity = contested ? 0.55 + 0.45 * pulse : 0.42;
      ringMat.color.copy(cRing);
      ringMat.opacity = contested ? 0.6 + 0.32 * pulse : 0.58;
      fillMat.color.copy(cTmp);
      fillMat.opacity = contested ? 0.18 + 0.12 * pulse : 0.1 + 0.12 * mag;
      const fillScale = Math.max(0.18, mag);
      fill.scale.set(fillScale, fillScale, 1);

      beaconMat.color.copy(cRing);
      beaconMat.opacity = contested ? 0.16 + 0.12 * pulse : owner === -1 ? 0.1 : 0.16;

      // Hoist pennant smoothly up the pole based on capture magnitude
      cloth.position.y = 4.2 + mag * 5.2;
    },
  };
}

export interface DestructibleBuildingRig {
  root: THREE.Group;
  intact: THREE.Group;
  damaged: THREE.Group;
  rubble: THREE.Group;
  setState(state: "intact" | "damaged" | "destroyed"): void;
}

/** Destructible Conquest building with intact, damaged, and permanent rubble visual states. */
export function buildBuilding(
  theme: "cabin" | "lodge" | "warehouse",
  w: number,
  d: number,
  h: number,
  holiday: HolidayTheme = "none",
  lightMats?: THREE.MeshBasicMaterial[],
): DestructibleBuildingRig {
  const root = new THREE.Group();
  const intact = new THREE.Group();
  const damaged = new THREE.Group();
  const rubble = new THREE.Group();

  const wallCol = theme === "cabin" ? "#8c5737" : theme === "lodge" ? "#7b5a44" : "#b86b52";
  const trimCol = theme === "cabin" ? "#5a3520" : theme === "lodge" ? "#4b382c" : "#4a5c72";
  const roofCol = theme === "cabin" ? "#a83e2b" : theme === "lodge" ? "#eef6ff" : "#3a506b";
  const winCol = "#ffe89e";

  // Intact state
  intact.add(box(wallCol, w, h, d, 0, h * 0.5, 0));
  // Corner timber/steel posts
  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.5, 0.5]) {
      intact.add(box(trimCol, 0.45, h + 0.1, 0.45, sx * w, h * 0.5, sz * d));
    }
  }
  // Roof
  if (theme === "warehouse") {
    intact.add(box(roofCol, w + 0.5, 0.7, d + 0.5, 0, h + 0.35, 0));
    intact.add(box("#d4a34f", w * 0.4, 0.9, d * 0.3, 0, h + 1.0, 0));
  } else {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.65, 4), toon(roofCol));
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + h * 0.3;
    intact.add(roof);
  }
  // Warm lit windows + door
  intact.add(box(trimCol, w * 0.22, h * 0.48, 0.2, 0, h * 0.24, d * 0.5 + 0.04));
  intact.add(box(winCol, w * 0.18, h * 0.22, 0.18, -w * 0.28, h * 0.55, d * 0.5 + 0.05));
  intact.add(box(winCol, w * 0.18, h * 0.22, 0.18, w * 0.28, h * 0.55, d * 0.5 + 0.05));

  // Holiday decorations parented to `intact` so they disappear cleanly if the building is damaged or destroyed
  if (holiday === "christmas") {
    if (theme === "warehouse") {
      intact.add(box("#f4f9ff", w + 0.54, 0.24, d + 0.54, 0, h + 0.78, 0));
      intact.add(box("#f4f9ff", w * 0.42, 0.2, d * 0.32, 0, h + 1.5, 0));
    } else {
      // Exact matching slope (0.58x radius & 0.58x height of roof cone) so snow mantle hugs the 4 roof planes cleanly
      const roofR = Math.max(w, d) * 0.78;
      const roofH = h * 0.65;
      const capScale = 0.58;
      const capH = roofH * capScale;
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(roofR * capScale, capH, 4), toon("#f4f9ff"));
      snowCap.rotation.y = Math.PI / 4;
      snowCap.position.y = h + h * 0.3 + (roofH - capH) * 0.5 + 0.03;
      intact.add(snowCap);
    }

    // String lights anchored cleanly into all 4 corner timber/steel posts
    const eaveY = h - 0.02;
    const hw = w * 0.5 + 0.16;
    const hd = d * 0.5 + 0.16;
    const frontBulbs = Math.max(6, Math.round(w * 0.9));
    const sideBulbs = Math.max(5, Math.round(d * 0.85));
    intact.add(buildStringLights(new THREE.Vector3(-hw, eaveY, hd), new THREE.Vector3(hw, eaveY, hd), 0.38, frontBulbs, 0.14, lightMats));
    intact.add(buildStringLights(new THREE.Vector3(-hw, eaveY, -hd), new THREE.Vector3(hw, eaveY, -hd), 0.38, frontBulbs, 0.14, lightMats));
    intact.add(buildStringLights(new THREE.Vector3(-hw, eaveY, -hd), new THREE.Vector3(-hw, eaveY, hd), 0.35, sideBulbs, 0.14, lightMats));
    intact.add(buildStringLights(new THREE.Vector3(hw, eaveY, -hd), new THREE.Vector3(hw, eaveY, hd), 0.35, sideBulbs, 0.14, lightMats));

    // Holly wreath flush above the front doorway + deeply grounded flanking mini candy canes
    const wreath = buildWreath(Math.min(0.56, Math.max(0.36, w * 0.075)));
    wreath.position.set(0, h * 0.62, d * 0.5 + 0.11);
    intact.add(wreath);
    for (const sx of [-1, 1]) {
      const cane = buildCandyCane(Math.min(1.8, h * 0.35), 0.72);
      cane.position.set(sx * (w * 0.18), 0.0, d * 0.5 + 0.22);
      cane.rotation.y = sx > 0 ? Math.PI : 0;
      intact.add(cane);
    }
  }

  // Damaged state: charred, cracked walls & tilted roof
  damaged.add(box("#5c4438", w * 0.95, h * 0.72, d * 0.95, 0, h * 0.36, 0));
  const brokenRoof = box(roofCol, w * 0.8, 0.6, d * 0.8, 0.4, h * 0.76, -0.2);
  brokenRoof.rotation.set(0.18, 0.1, -0.22);
  damaged.add(brokenRoof);
  damaged.add(box("#2e292d", w * 0.35, h * 0.35, d * 0.35, -w * 0.25, h * 0.18, d * 0.4));
  damaged.visible = false;

  // Destroyed rubble state (stays until match ends)
  rubble.add(box("#4b4547", w * 1.05, 0.45, d * 1.05, 0, 0.22, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const r = Math.min(w, d) * (0.2 + (i % 3) * 0.12);
    const piece = box(i % 2 === 0 ? "#68564c" : "#3f3b3f", 1.1 + (i % 3) * 0.5, 0.55 + (i % 2) * 0.35, 1.0 + ((i + 1) % 3) * 0.4, Math.cos(a) * r, 0.5, Math.sin(a) * r);
    piece.rotation.set((i % 3) * 0.25, a, ((i + 1) % 3) * 0.2);
    rubble.add(piece);
  }
  rubble.visible = false;

  root.add(intact, damaged, rubble);
  return {
    root,
    intact,
    damaged,
    rubble,
    setState(state) {
      intact.visible = state === "intact";
      damaged.visible = state === "damaged";
      rubble.visible = state === "destroyed";
    },
  };
}

/** Enterable rock cave arch for Conquest landscapes. */
export function buildCaveArch(span: number, height: number, rockColor: string): THREE.Group {
  const g = new THREE.Group();
  const mat = toon(rockColor);
  const darkMat = toon("#3c3742");
  const boulder = new THREE.DodecahedronGeometry(1, 0);
  const steps = 9;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const ang = u * Math.PI;
    const x = Math.cos(ang) * (span * 0.52);
    const y = Math.sin(ang) * height;
    const sc = 2.0 + Math.sin(ang) * 0.85;
    for (const zOff of [-3.2, 0, 3.2]) {
      const m = new THREE.Mesh(boulder, zOff === 0 ? mat : darkMat);
      m.position.set(x, y, zOff);
      m.scale.set(sc * 1.05, sc * 0.9, sc * 1.15);
      m.rotation.set(i * 0.4, zOff * 0.3, i * 0.2);
      g.add(m);
    }
  }
  return g;
}

/** Distant horizon fairgrounds for Autumn Timberlands: rotating Ferris wheel, striped tents, and warm lights. */
export function buildFairgrounds(holiday: HolidayTheme = "none"): { root: THREE.Group; wheel: THREE.Group } {
  const root = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.position.set(0, 32, 0);
  const xmas = holiday === "christmas";

  // Ferris wheel A-frame legs
  const legGeo = new THREE.CylinderGeometry(0.9, 1.3, 35, 8);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, toon("#e6e0d4"));
    leg.position.set(sx * 9, 16, -2);
    leg.rotation.z = sx * 0.26;
    root.add(leg);
    const leg2 = new THREE.Mesh(legGeo, toon("#e6e0d4"));
    leg2.position.set(sx * 9, 16, 2);
    leg2.rotation.z = sx * 0.26;
    root.add(leg2);
  }

  // Rim & spokes
  const rim = new THREE.Mesh(new THREE.TorusGeometry(24, 0.85, 8, 36), toon(xmas ? "#e63946" : "#ffcf56"));
  wheel.add(rim);
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(15, 0.55, 6, 28), toon(xmas ? "#2ed573" : "#ff6b6b"));
  wheel.add(innerRim);
  const spokeGeo = new THREE.CylinderGeometry(0.32, 0.32, 48, 6);
  const gondolaColors = xmas
    ? ["#e63946", "#2ed573", "#ffd166", "#f4f9ff", "#e63946", "#54d2ff"]
    : ["#ff5964", "#38bdf8", "#ffd166", "#5ef27b", "#c084fc", "#ff9f43"];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    const spoke = new THREE.Mesh(spokeGeo, toon("#f8f5ec"));
    spoke.rotation.z = a;
    wheel.add(spoke);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pod = box(gondolaColors[i % gondolaColors.length], 2.6, 2.4, 2.2, Math.cos(a) * 24, Math.sin(a) * 24, 0);
    wheel.add(pod);
  }
  if (xmas) {
    const rimBulbGeo = new THREE.SphereGeometry(0.85, 7, 5);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const b = new THREE.Mesh(rimBulbGeo, HORIZON_FESTIVE_MATS[i % HORIZON_FESTIVE_MATS.length]);
      b.position.set(Math.cos(a) * 24.4, Math.sin(a) * 24.4, 1.0);
      wheel.add(b);
    }
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10), new THREE.MeshBasicMaterial({ color: xmas ? "#ffe66d" : "#fff3b0", fog: false }));
  wheel.add(hub);
  root.add(wheel);

  // Striped circus tents flanking the wheel
  const tentSpecs = [
    { x: -38, z: 6, r: 12, h: 14, col: xmas ? "#d92638" : "#e63946" },
    { x: 36, z: 8, r: 10, h: 12, col: xmas ? "#1f7a4c" : "#f4a261" },
    { x: -20, z: 18, r: 7, h: 9, col: xmas ? "#e63946" : "#2a9d8f" },
  ];
  for (const t of tentSpecs) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.92, t.r, t.h * 0.45, 14), toon("#fff8eb"));
    base.position.set(t.x, t.h * 0.22, t.z);
    root.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(t.r * 1.05, t.h * 0.72, 14), toon(t.col));
    roof.position.set(t.x, t.h * 0.78, t.z);
    root.add(roof);
    if (xmas) {
      const capScale = 0.54;
      const capH = t.h * 0.72 * capScale;
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 1.05 * capScale, capH, 14), toon("#f4f9ff"));
      snowCap.position.set(t.x, t.h * 0.78 + (t.h * 0.72 - capH) * 0.5 + 0.05, t.z);
      root.add(snowCap);
    }
  }

  // Horizon festoon string lights strung cleanly between grounded festival poles (no floating bulbs)
  const poleXs = [-44, -22, 0, 22, 44];
  const poleGeo = new THREE.CylinderGeometry(0.45, 0.6, 18, 6);
  const poleMat = toon("#5c4438");
  for (const px of poleXs) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(px, 8.5, 20);
    root.add(pole);
  }
  const bulbGeo = new THREE.SphereGeometry(0.95, 8, 6);
  const bulbMat = xmas ? null : new THREE.MeshBasicMaterial({ color: "#ffe28a", fog: false });
  const cordMat = toon("#26332c");
  let bulbCounter = 0;
  for (let pi = 0; pi < poleXs.length - 1; pi++) {
    const p0 = new THREE.Vector3(poleXs[pi], 16.5, 20);
    const p1 = new THREE.Vector3(poleXs[pi + 1], 16.5, 20);
    const mid = new THREE.Vector3((p0.x + p1.x) * 0.5, 13.0, 20);
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.22, 5, false), cordMat));
    for (let bi = 1; bi <= 2; bi++) {
      const pt = curve.getPoint(bi / 3);
      const mat = xmas ? HORIZON_FESTIVE_MATS[bulbCounter % HORIZON_FESTIVE_MATS.length] : bulbMat!;
      const b = new THREE.Mesh(bulbGeo, mat);
      b.position.set(pt.x, pt.y - 0.65, pt.z);
      root.add(b);
      bulbCounter++;
    }
  }

  return { root, wheel };
}

export interface CraterRig {
  root: THREE.Group;
  crystal: THREE.Mesh;
  /** Frees the shapes and materials this crater made for itself (not the shared rim color). */
  dispose(): void;
}

/** Scorched lightning crater decal + optional glowing item crystal revealed inside. */
export function buildCrater(r: number): CraterRig {
  const root = new THREE.Group();
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(r, 18),
    decal(new THREE.MeshBasicMaterial({ color: "#262129", transparent: true, opacity: 0.78, depthWrite: false })),
  );
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.08;
  root.add(scorch);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.85, 0.22, 6, 18), toon("#493d3f"));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.1;
  root.add(rim);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.62, 0),
    new THREE.MeshToonMaterial({ color: "#ffd166", emissive: "#ff9f1c", emissiveIntensity: 0.65, gradientMap: RAMP }),
  );
  crystal.position.y = 1.15;
  root.add(crystal);
  return {
    root,
    crystal,
    dispose() {
      for (const m of [scorch, rim, crystal]) m.geometry.dispose();
      (scorch.material as THREE.Material).dispose();
      (crystal.material as THREE.Material).dispose();
    },
  };
}

/** Festive holiday ground decorations with deep tapered snow-drift foundations so they never float on hills. */
export function buildHolidayProp(
  theme: "christmas" | "halloween",
  variant: number,
  lightMats?: THREE.MeshBasicMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  if (theme === "christmas") {
    const kind = ((variant % 4) + 4) % 4;
    if (kind === 0) {
      // Deluxe multi-gift stack nestled into a low-profile deep-skirted snow drift
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.62, 1.0, 12), toon("#f2f8ff"));
      mound.position.set(-0.22, -0.44, 0.08);
      g.add(mound);
      const c1 = variant % 8 < 4 ? "#d93848" : "#248256";
      const c2 = variant % 8 < 4 ? "#248256" : "#3a86ff";
      g.add(box(c1, 1.0, 0.86, 1.0, 0, 0.44, 0));
      g.add(box("#ffd166", 1.04, 0.16, 0.2, 0, 0.45, 0));
      g.add(box("#ffd166", 0.2, 0.9, 1.04, 0, 0.45, 0));
      g.add(box("#f7f4ec", 0.62, 0.54, 0.62, 0.1, 1.14, 0.04));
      g.add(box("#e63946", 0.65, 0.12, 0.15, 0.1, 1.15, 0.04));
      g.add(box("#e63946", 0.15, 0.57, 0.65, 0.1, 1.15, 0.04));
      g.add(box("#ffd166", 0.26, 0.16, 0.26, 0.1, 1.47, 0.04));
      g.add(box(c2, 0.56, 0.48, 0.56, -0.76, 0.26, 0.34));
      g.add(box("#fff8eb", 0.13, 0.51, 0.6, -0.76, 0.26, 0.34));
    } else if (kind === 1) {
      // Jolly snowman anchored in a low-profile deep-skirted snow drift with top hat, scarf, carrot nose & buttons
      const drift = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 1.24, 0.96, 12), toon("#f2f8ff"));
      drift.position.y = -0.42;
      g.add(drift);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), toon("#f4fbff"));
      s1.position.y = 0.48;
      g.add(s1);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), toon("#f4fbff"));
      s2.position.y = 1.24;
      g.add(s2);
      const s3 = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 8), toon("#f4fbff"));
      s3.position.y = 1.82;
      g.add(s3);
      // Scarf + hanging tail
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.085, 6, 12), toon("#e63946"));
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 1.56;
      g.add(scarf);
      const tail = box("#e63946", 0.14, 0.46, 0.08, 0.22, 1.32, 0.32);
      tail.rotation.z = -0.22;
      g.add(tail);
      // Carrot nose, coal eyes & snugly tucked buttons
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 6), toon("#ff7f2a"));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.83, 0.4);
      g.add(nose);
      const coalGeo = new THREE.SphereGeometry(0.055, 6, 5);
      const coalMat = toon("#262833");
      for (const sx of [-0.11, 0.11]) {
        const eye = new THREE.Mesh(coalGeo, coalMat);
        eye.position.set(sx, 1.92, 0.28);
        g.add(eye);
      }
      const btnZ = [0.39, 0.44, 0.39];
      for (let bi = 0; bi < 3; bi++) {
        const btn = new THREE.Mesh(coalGeo, coalMat);
        btn.position.set(0, 1.06 + bi * 0.18, btnZ[bi]);
        g.add(btn);
      }
      // Top hat + red ribbon band
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 12), toon("#262833"));
      brim.position.y = 2.09;
      g.add(brim);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 12), toon("#e63946"));
      band.position.y = 2.18;
      g.add(band);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.36, 12), toon("#262833"));
      crown.position.y = 2.4;
      g.add(crown);
      // Twig arms
      for (const sx of [-1, 1]) {
        const arm = box("#6f4528", 0.62, 0.07, 0.07, sx * 0.62, 1.32, 0);
        arm.rotation.z = sx * 0.38;
        g.add(arm);
      }
    } else if (kind === 2) {
      // Paired peppermint candy canes on a shared low-profile deep-skirted snow drift with a mini wrapped gift
      const drift = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.24, 0.96, 12), toon("#f2f8ff"));
      drift.position.set(0.02, -0.42, 0.1);
      g.add(drift);
      const tall = buildCandyCane(2.15, 0.72);
      tall.position.set(-0.28, 0.02, 0);
      tall.rotation.set(0.05, 0.3, 0.08);
      g.add(tall);
      const short = buildCandyCane(1.6, 0.72);
      short.position.set(0.32, 0.02, 0.12);
      short.rotation.set(-0.04, Math.PI - 0.35, -0.1);
      g.add(short);
      g.add(box("#d93848", 0.52, 0.46, 0.52, 0.04, 0.25, 0.26));
      g.add(box("#ffd166", 0.55, 0.1, 0.12, 0.04, 0.26, 0.26));
      g.add(box("#ffd166", 0.12, 0.49, 0.55, 0.04, 0.26, 0.26));
    } else {
      // Glowing North Pole candy-striped lantern post with low-profile deep snow drift & seamless hanging lantern bracket
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.92, 0.96, 12), toon("#f2f8ff"));
      base.position.y = -0.42;
      g.add(base);
      // Each stripe ends where the next begins: overlapping, their sides would flicker through each other.
      const segGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.37, 8);
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(segGeo, toon(i % 2 === 0 ? "#e63946" : "#fff9f0"));
        seg.position.y = 0.02 + i * 0.37;
        g.add(seg);
      }
      // Crossbar + angled bracket + hanging rod seamlessly connecting the lantern
      g.add(box("#262833", 0.88, 0.12, 0.12, 0.26, 2.74, 0));
      const brace = box("#262833", 0.42, 0.07, 0.07, 0.22, 2.52, 0);
      brace.rotation.z = 0.72;
      g.add(brace);
      g.add(box("#262833", 0.05, 0.22, 0.05, 0.58, 2.63, 0));
      const wreath = buildWreath(0.28);
      wreath.position.set(0, 1.82, 0.13);
      g.add(wreath);
      // Hanging warm glowing lantern with top hood & bottom finial cap
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 6), toon("#262833"));
      cap.position.set(0.58, 2.56, 0);
      g.add(cap);
      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 8, 6),
        lightMats && lightMats.length > 1 ? lightMats[1] : HOLIDAY_STAR_MAT,
      );
      globe.position.set(0.58, 2.34, 0);
      g.add(globe);
      const bottomCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.14, 6), toon("#262833"));
      bottomCap.rotation.x = Math.PI;
      bottomCap.position.set(0.58, 2.13, 0);
      g.add(bottomCap);
    }
  } else {
    // Tasteful autumn pumpkin + warm glowing stem
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), toon("#f27d24"));
    body.scale.set(1.15, 0.82, 1.15);
    body.position.y = 0.38;
    g.add(body);
    g.add(box("#3d6b35", 0.14, 0.26, 0.14, 0, 0.84, 0));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: "#ffe066" }));
    glow.position.set(0, 0.41, 0.46);
    g.add(glow);
  }
  return g;
}

export interface HealFlagRig {
  root: THREE.Group;
  update(t: number, invuln: number, hp: number, ttl: number): void;
  dispose(): void;
}

/**
 * Axolotl Special Healing Flag: grounded med-plinth, white flagpole, waving team+cross pennant,
 * 16-unit polygon-offset healing circle, and a 2-second invulnerability shield dome.
 */
export function buildHealFlag(teamColor: string, radius = 16): HealFlagRig {
  const root = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const padGeo = new THREE.CylinderGeometry(1.2, 1.5, 0.28, 18);
  ownedGeos.push(padGeo);
  const pad = new THREE.Mesh(padGeo, toon("#f7f5ee"));
  pad.position.y = 0.12;
  root.add(pad);

  const collarGeo = new THREE.TorusGeometry(1.25, 0.11, 6, 24);
  ownedGeos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, toon("#3ee09c"));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.26;
  root.add(collar);

  const pole = new THREE.Mesh(cylGeo, toon("#f8f6f0"));
  pole.scale.set(0.15, 4.6, 0.15);
  pole.position.y = 2.3;
  root.add(pole);

  const orbGeo = new THREE.SphereGeometry(0.32, 12, 9);
  const orbMat = new THREE.MeshToonMaterial({ color: "#5ef2b0", emissive: "#1fb878", emissiveIntensity: 0.55, gradientMap: RAMP });
  ownedGeos.push(orbGeo);
  ownedMats.push(orbMat);
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.position.y = 4.78;
  root.add(orb);

  // Pennant with bright healing cross
  const pennant = new THREE.Group();
  pennant.position.set(0.08, 3.85, 0);
  pennant.add(box(teamColor, 1.7, 1.05, 0.08, 0.85, 0, 0));
  pennant.add(box("#ffffff", 0.62, 0.2, 0.11, 0.85, 0, 0));
  pennant.add(box("#ffffff", 0.2, 0.62, 0.11, 0.85, 0, 0));
  root.add(pennant);

  // 16-unit healing radius ring + soft fill disc (decals, see decal.ts)
  const ringGeo = new THREE.RingGeometry(Math.max(1, radius - 0.65), radius, 64);
  const ringMat = decal(new THREE.MeshBasicMaterial({
    color: "#4bf2a7",
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  ownedGeos.push(ringGeo);
  ownedMats.push(ringMat);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.24;
  root.add(ring);

  const fillGeo = new THREE.CircleGeometry(Math.max(1, radius - 0.68), 48);
  const fillMat = decal(new THREE.MeshBasicMaterial({
    color: "#3ee09c",
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  ownedGeos.push(fillGeo);
  ownedMats.push(fillMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.18;
  root.add(fill);

  // 2-second invulnerability shield bubble around the flag
  const shieldGeo = new THREE.SphereGeometry(1.85, 18, 12);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: "#9ef6ff",
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  ownedGeos.push(shieldGeo);
  ownedMats.push(shieldMat);
  const shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.position.y = 2.0;
  root.add(shield);

  return {
    root,
    update(t, invuln, hp, ttl) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      pennant.rotation.y = Math.sin(t * 6.5) * 0.16;
      orb.position.y = 4.78 + Math.sin(t * 4) * 0.12;
      orbMat.emissiveIntensity = 0.45 + 0.35 * pulse;
      const expiring = ttl < 2.2 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 14)) : 1;
      ringMat.opacity = (0.55 + 0.22 * pulse) * expiring;
      fillMat.opacity = (0.1 + 0.08 * pulse) * expiring;
      shield.visible = invuln > 0;
      if (shield.visible) {
        shieldMat.opacity = Math.min(0.42, 0.18 + invuln * 0.12 + 0.08 * Math.sin(t * 16));
        shield.scale.setScalar(0.98 + 0.04 * Math.sin(t * 10));
      }
      // Subtle tilt when damaged (hp < 3)
      root.rotation.z = hp <= 1 ? 0.14 : hp === 2 ? 0.06 : 0;
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

/**
 * Axolotl Heal Cluster Bomb pickup: a bright mint gift box with white ribbon and a
 * metallic 3D wrench resting prominently on top, grounded at y = 0.
 */
export function buildHealPickup(): { root: THREE.Group; spin: THREE.Group; dispose(): void } {
  const root = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  // Subtle ground glow halo
  const haloGeo = new THREE.RingGeometry(0.65, 1.02, 24);
  const haloMat = decal(new THREE.MeshBasicMaterial({
    color: "#5ef2b0",
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  ownedGeos.push(haloGeo);
  ownedMats.push(haloMat);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;
  root.add(halo);

  const spin = new THREE.Group();
  spin.position.y = 0.45;
  root.add(spin);

  // Gift box body + crisp white ribbon wrap + lid trim
  spin.add(box("#2fd48c", 0.92, 0.78, 0.92, 0, 0, 0));
  spin.add(box("#23b876", 0.98, 0.18, 0.98, 0, 0.34, 0));
  spin.add(box("#fffdf6", 0.96, 0.84, 0.18, 0, 0.02, 0));
  spin.add(box("#fffdf6", 0.18, 0.84, 0.96, 0, 0.02, 0));
  // Cute bow loops flanking the base of the wrench
  const bowGeo = new THREE.TorusGeometry(0.14, 0.045, 6, 12);
  ownedGeos.push(bowGeo);
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(bowGeo, toon("#ffd166"));
    loop.position.set(sx * 0.16, 0.5, 0);
    loop.rotation.set(0.3, 0, sx * 0.45);
    spin.add(loop);
  }

  // Metallic 3D wrench seated cleanly on top of the gift box
  const wrench = new THREE.Group();
  wrench.position.set(0, 0.62, 0);
  wrench.rotation.set(0.24, 0.45, -0.18);
  const steel = toon("#dbe4f0");
  const darkTrim = toon("#4b5568");
  // Handle shaft
  wrench.add(box("#dbe4f0", 0.72, 0.1, 0.16, 0, 0, 0));
  wrench.add(box("#4b5568", 0.44, 0.11, 0.06, 0, 0, 0));
  // Open-end C-jaw on +X side
  wrench.add(box("#dbe4f0", 0.2, 0.11, 0.34, 0.34, 0, 0));
  wrench.add(box("#dbe4f0", 0.24, 0.11, 0.09, 0.48, 0, 0.125));
  wrench.add(box("#dbe4f0", 0.24, 0.11, 0.09, 0.48, 0, -0.125));
  // Ring-end head on -X side
  const ringEndGeo = new THREE.TorusGeometry(0.13, 0.055, 6, 14);
  ownedGeos.push(ringEndGeo);
  const ringEnd = new THREE.Mesh(ringEndGeo, steel);
  ringEnd.rotation.x = Math.PI / 2;
  ringEnd.position.set(-0.42, 0, 0);
  wrench.add(ringEnd);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), darkTrim);
  ownedGeos.push(collar.geometry);
  collar.position.set(0.26, 0, 0);
  wrench.add(collar);
  spin.add(wrench);

  return {
    root,
    spin,
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

export interface HealBeamRig {
  group: THREE.Group;
  /** `strength` (0-1) thins the beam as it snaps back into the helicopter. */
  update(from: THREE.Vector3, to: THREE.Vector3, t: number, optimal: boolean, strength?: number): void;
  dispose(): void;
}

/**
 * Mercy-style curved lock-on heal beam: smooth arching golden-mint energy tether
 * with traveling glowing heal beads (zero per-frame geometry allocation).
 */
export function buildHealBeam(): HealBeamRig {
  const group = new THREE.Group();
  const SEGMENTS = 12;
  const BEADS = 6;
  const segGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 8, 1, true);
  const coreGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 6, 1, true);
  const beadGeo = new THREE.SphereGeometry(0.18, 8, 6);

  const outerMat = new THREE.MeshBasicMaterial({
    color: "#5ef2b0",
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // The core and beads are all but solid: drawn opaque, they need no sorting
  // against the glow around them and cost no blending.
  const coreMat = new THREE.MeshBasicMaterial({ color: "#fff8c4" });
  const beadMat = new THREE.MeshBasicMaterial({ color: "#9fffe0" });

  // One draw for each kind of piece: the glow's segments, the core's and the beads are instances of their
  // shape, each with its own place, turn and size (they were thirty separate draws a beam). The glow's
  // segments are all one color and opacity, so the order they're drawn in makes no difference.
  const outerSegs = new THREE.InstancedMesh(segGeo, outerMat, SEGMENTS);
  const coreSegs = new THREE.InstancedMesh(coreGeo, coreMat, SEGMENTS);
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, BEADS);
  const pieces = [outerSegs, coreSegs, beads];
  for (const m of pieces) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
  }
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const place = new THREE.Matrix4();
  const still = new THREE.Quaternion();

  const mid = new THREE.Vector3();
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const diff = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();

  const evalQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, u: number, out: THREE.Vector3) => {
    const inv = 1 - u;
    out.set(
      inv * inv * a.x + 2 * inv * u * b.x + u * u * c.x,
      inv * inv * a.y + 2 * inv * u * b.y + u * u * c.y,
      inv * inv * a.z + 2 * inv * u * b.z + u * u * c.z,
    );
  };

  return {
    group,
    update(from, to, t, optimal, strength = 1) {
      const dist = from.distanceTo(to);
      mid.addVectors(from, to).multiplyScalar(0.5);
      mid.y += Math.min(2.2, 0.55 + dist * 0.14) + Math.sin(t * 5) * 0.12;
      outerMat.color.set(optimal ? "#4bf2a7" : "#7ce8ff");
      outerMat.opacity = (optimal ? 0.55 + 0.15 * Math.sin(t * 10) : 0.36) * (0.4 + 0.6 * strength);
      beadMat.color.set(optimal ? "#fff3a6" : "#a8f4ff");
      const widthScale = (optimal ? 1.2 : 0.85) * (0.35 + 0.65 * strength);

      for (let i = 0; i < SEGMENTS; i++) {
        evalQuad(from, mid, to, i / SEGMENTS, p0);
        evalQuad(from, mid, to, (i + 1) / SEGMENTS, p1);
        diff.subVectors(p1, p0);
        const len = Math.max(0.01, diff.length());
        diff.divideScalar(len);
        q.setFromUnitVectors(up, diff);
        const pulse = 1 + 0.18 * Math.sin(t * 14 - i * 0.7);

        at.addVectors(p0, p1).multiplyScalar(0.5);
        outerSegs.setMatrixAt(i, place.compose(at, q, size.set(widthScale * pulse, len * 1.04, widthScale * pulse)));
        coreSegs.setMatrixAt(i, place.compose(at, q, size.set(widthScale * 0.9, len * 1.04, widthScale * 0.9)));
      }

      for (let i = 0; i < BEADS; i++) {
        const u = (t * 1.45 + i / BEADS) % 1;
        evalQuad(from, mid, to, u, p0);
        const s = (0.7 + 0.45 * Math.sin(u * Math.PI)) * (optimal ? 1.15 : 0.85) * strength;
        beads.setMatrixAt(i, place.compose(p0, still, size.set(s, s, s)));
      }
      // Bounded anew each frame, so a beam off the screen still costs no draws.
      for (const m of pieces) {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
      }
    },
    dispose() {
      for (const m of pieces) m.dispose();
      segGeo.dispose();
      coreGeo.dispose();
      beadGeo.dispose();
      outerMat.dispose();
      coreMat.dispose();
      beadMat.dispose();
    },
  };
}


