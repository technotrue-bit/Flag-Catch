/**
 * Scenery props: stations, flags, trees, bases, border posts and medic
 * gear. Every part is a toon material on the shared ramp. The animals
 * themselves live in critters.ts.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
export function toon(color: string): THREE.MeshToonMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: RAMP });
    matCache.set(color, m);
  }
  return m;
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);

function box(color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo, toon(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

/**
 * A power up station: a short post holding a spinning gift box. The box
 * hides while the station recharges.
 */
export function buildStation(): { root: THREE.Group; box: THREE.Group } {
  const root = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.3, 20), toon("#f4f1e8"));
  pad.position.y = 0.1;
  root.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.14, 6, 28), toon("#ffd166"));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.28;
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
  /** The cloth's resting shape, for the flutter. */
  rest: Float32Array;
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
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx + 10, cy - 6, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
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
  const tex = new THREE.CanvasTexture(c);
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
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const flagLooks = new Map<string, { cloth: THREE.MeshToonMaterial; glow: THREE.MeshBasicMaterial; marker: THREE.SpriteMaterial; knob: THREE.MeshToonMaterial }>();
function flagLook(color: string, light: string, shape: string) {
  let look = flagLooks.get(color);
  if (!look) {
    look = {
      cloth: new THREE.MeshToonMaterial({ color: "#ffffff", map: clothTexture(color, shape), gradientMap: RAMP, side: THREE.DoubleSide }),
      glow: new THREE.MeshBasicMaterial({ color: light, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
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
  return g === boxGeo || g === cylGeo || g === glowGeo || g === knobGeo;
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
  const geo = new THREE.PlaneGeometry(CLOTH_W, CLOTH_H, 8, 2);
  geo.translate(CLOTH_W / 2, -CLOTH_H / 2, 0);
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
  const rest = Float32Array.from(geo.attributes.position.array as Float32Array);
  return { root, cloth, glow, marker, rest };
}

/** Ripple the cloth: waves run out from the pole and grow toward the free edge. */
export function waveFlag(rig: FlagRig, t: number, strength: number): void {
  const pos = rig.cloth.geometry.attributes.position as THREE.BufferAttribute;
  const a = pos.array as Float32Array;
  for (let i = 0; i < a.length; i += 3) {
    const x = rig.rest[i];
    const k = x / CLOTH_W;
    a[i + 2] = Math.sin(x * 3.2 - t * 9) * 0.22 * k * strength;
    a[i + 1] = rig.rest[i + 1] - k * k * 0.12 * (1 - strength * 0.6);
  }
  pos.needsUpdate = true;
  rig.cloth.geometry.computeVertexNormals();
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

/**
 * Tree parts for instanced forests in each world's style: each part is one
 * shape (several fused together) drawn as one batch for the whole island.
 */
export function treeParts(style: string, trunk: string, leaf: string, leafLight: string): TreePart[] {
  const ball = new THREE.SphereGeometry(1, 10, 7);
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cone = new THREE.ConeGeometry(1, 1, 9);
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
      return [
        { geo: trunkGeo, mat: toon(trunk), offset: ID },
        { geo: fronds, mat: toon(leaf), offset: ID },
        { geo: nuts, mat: toon("#7a5a3b"), offset: ID },
      ];
    }
    case "pine": {
      const tiers = fuse([0, 1, 2].map((k) => [cone, M(0, 1.6 + k * 1.05, 0, 1.6 - k * 0.42, 1.6, 1.6 - k * 0.42)]));
      const caps = fuse([0, 1, 2].map((k) => [cone, M(0, 2.05 + k * 1.05, 0, 0.75 - k * 0.2, 0.7, 0.75 - k * 0.2)]));
      return [
        { geo: tube, mat: toon(trunk), offset: M(0, 0.6, 0, 0.45, 1.2, 0.45) },
        { geo: tiers, mat: toon(leaf), offset: ID },
        { geo: caps, mat: toon(leafLight), offset: ID },
      ];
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
      return [
        { geo: body, mat: toon(leaf), offset: ID },
        { geo: ball, mat: toon("#ff6b9a"), offset: M(0, 2.6, 0, 0.22, 0.16, 0.22) },
      ];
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
      return [
        { geo: branches, mat: toon(trunk), offset: ID },
        { geo: tips, mat: new THREE.MeshBasicMaterial({ color: "#ffb347" }), offset: ID },
      ];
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
      return [
        { geo: tallTrunk, mat: toon(trunk), offset: ID },
        { geo: foliage, mat: toon(leaf), offset: ID },
        { geo: crownGold, mat: toon(leafLight), offset: ID },
      ];
    }
    default: {
      // Round, soft trees: a trunk and a cluster of leaf balls.
      const crown = fuse([
        [ball, M(0, 2.9, 0, 1.5, 1.35, 1.5)],
        [ball, M(0.85, 2.6, 0.3, 0.95, 0.9, 0.95)],
        [ball, M(-0.7, 2.7, -0.4, 1.0, 0.9, 1.0)],
      ]);
      const top = fuse([[ball, M(0.35, 3.75, 0.25, 0.85, 0.75, 0.85)]]);
      return [
        { geo: tube, mat: toon(trunk), offset: M(0, 1.1, 0, 0.5, 2.2, 0.5) },
        { geo: crown, mat: toon(leaf), offset: ID },
        { geo: top, mat: toon(leafLight), offset: ID },
      ];
    }
  }
}

export function buildBase(teamColor: string, teamLight: string, shape: string, radius = 4.2): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.4, 0.5, 32), toon(teamLight));
  pad.position.y = 0.2;
  g.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.22, 8, 40), toon(teamColor));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.48;
  g.add(ring);
  // Two posts and a banner with the team shape, readable without color.
  g.add(box(teamColor, 0.4, 4.2, 0.4, -2.6, 2.3, -2.6));
  g.add(box(teamColor, 0.4, 4.2, 0.4, 2.6, 2.3, -2.6));
  g.add(box(teamLight, 5.6, 1.1, 0.25, 0, 4.0, -2.6));
  const emblemGeo = shape === "sun" ? new THREE.CylinderGeometry(0.55, 0.55, 0.3, 8) : new THREE.TorusGeometry(0.42, 0.18, 6, 16, Math.PI * 1.3);
  const emblem = new THREE.Mesh(emblemGeo, toon(teamColor));
  if (shape === "sun") emblem.rotation.x = Math.PI / 2;
  emblem.position.set(0, 4.0, -2.4);
  g.add(emblem);
  return g;
}

/** A short post with a team pennant, set where a bridge lands in a homeland. */
export function buildBorderPost(teamColor: string, teamLight: string): THREE.Group {
  const g = new THREE.Group();
  g.add(box("#f4f1e8", 0.3, 3, 0.3, 0, 1.5, 0));
  g.add(box(teamColor, 0.08, 0.7, 1.1, 0, 2.55, 0.55));
  g.add(box(teamLight, 0.5, 0.3, 0.5, 0, 3.1, 0));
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
  pad.position.y = 0.08;
  g.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.1, 6, 24), toon(teamColor));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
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
  ring: THREE.Mesh;
  fill: THREE.Mesh;
  beacon: THREE.Mesh;
  orb: THREE.Mesh;
  setOwner(owner: -1 | 0 | 1, progress: number, teamColors: [string, string], contested?: boolean, time?: number): void;
}

/** Conquest Control capture sector: stone plinth, tall hoisting flagpole, sky beacon, 16m perimeter ring, and dynamic fill zone. */
export function buildConquestFlag(radius = 16): ConquestFlagRig {
  const root = new THREE.Group();

  // Stepped stone plinth with accent collar
  const plinthBase = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 0.36, 20), toon("#cfc8bc"));
  plinthBase.position.y = 0.16;
  root.add(plinthBase);
  const plinthTop = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 0.32, 20), toon("#ece6d9"));
  plinthTop.position.y = 0.48;
  root.add(plinthTop);
  const collarMat = new THREE.MeshToonMaterial({ color: "#cbd5e1", gradientMap: RAMP });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.14, 8, 24), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.64;
  root.add(collar);

  // Tall flagpole + waving pennant
  const pole = new THREE.Mesh(cylGeo, toon("#f8f5ee"));
  pole.scale.set(0.24, 11.4, 0.24);
  pole.position.y = 5.9;
  root.add(pole);

  const clothMat = new THREE.MeshToonMaterial({ color: "#cbd5e1", gradientMap: RAMP, side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.2), clothMat);
  cloth.position.set(2.05, 9.4, 0);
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

  // Wide outer capture perimeter ring (polygonOffset prevents Z-fighting on sloped terrain)
  const ringMat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(2, radius - 0.85), radius, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;
  root.add(ring);

  // Dynamic inner capture progress fill disc (scales 0.18..1.0 with |progress|)
  const fillMat = new THREE.MeshBasicMaterial({
    color: "#e2e8f0",
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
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
export function buildBuilding(theme: "cabin" | "lodge" | "warehouse", w: number, d: number, h: number): DestructibleBuildingRig {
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
export function buildFairgrounds(): { root: THREE.Group; wheel: THREE.Group } {
  const root = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.position.set(0, 32, 0);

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
  const rim = new THREE.Mesh(new THREE.TorusGeometry(24, 0.85, 8, 36), toon("#ffcf56"));
  wheel.add(rim);
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(15, 0.55, 6, 28), toon("#ff6b6b"));
  wheel.add(innerRim);
  const spokeGeo = new THREE.CylinderGeometry(0.32, 0.32, 48, 6);
  const gondolaColors = ["#ff5964", "#38bdf8", "#ffd166", "#5ef27b", "#c084fc", "#ff9f43"];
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
  const hub = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10), new THREE.MeshBasicMaterial({ color: "#fff3b0", fog: false }));
  wheel.add(hub);
  root.add(wheel);

  // Striped circus tents flanking the wheel
  const tentSpecs = [
    { x: -38, z: 6, r: 12, h: 14, col: "#e63946" },
    { x: 36, z: 8, r: 10, h: 12, col: "#f4a261" },
    { x: -20, z: 18, r: 7, h: 9, col: "#2a9d8f" },
  ];
  for (const t of tentSpecs) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.92, t.r, t.h * 0.45, 14), toon("#fff8eb"));
    base.position.set(t.x, t.h * 0.22, t.z);
    root.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(t.r * 1.05, t.h * 0.72, 14), toon(t.col));
    roof.position.set(t.x, t.h * 0.78, t.z);
    root.add(roof);
  }

  // Horizon warm string light bulbs (emissive basic so they glow softly across the storm mist)
  const bulbGeo = new THREE.SphereGeometry(0.95, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffe28a", fog: false });
  for (let i = -4; i <= 4; i++) {
    const b = new THREE.Mesh(bulbGeo, bulbMat);
    b.position.set(i * 11, 13 + Math.abs(i % 2) * 3, 20);
    root.add(b);
  }

  return { root, wheel };
}

export interface CraterRig {
  root: THREE.Group;
  crystal: THREE.Mesh;
}

/** Scorched lightning crater decal + optional glowing item crystal revealed inside. */
export function buildCrater(r: number): CraterRig {
  const root = new THREE.Group();
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(r, 18),
    new THREE.MeshBasicMaterial({ color: "#262129", transparent: true, opacity: 0.78, depthWrite: false }),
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
  return { root, crystal };
}

/** Subtle tasteful holiday ground decorations (Christmas gift stacks/snowmen, Halloween pumpkins). */
export function buildHolidayProp(theme: "christmas" | "halloween", variant: number): THREE.Group {
  const g = new THREE.Group();
  if (theme === "christmas") {
    if (variant % 2 === 0) {
      // Gift box stack
      const c1 = variant % 4 === 0 ? "#d93848" : "#2d936c";
      g.add(box(c1, 0.9, 0.8, 0.9, 0, 0.4, 0));
      g.add(box("#ffd166", 0.94, 0.16, 0.2, 0, 0.42, 0));
      g.add(box("#ffd166", 0.2, 0.84, 0.94, 0, 0.42, 0));
      g.add(box("#f7f4ec", 0.55, 0.48, 0.55, 0.12, 1.04, 0.05));
      g.add(box("#e63946", 0.58, 0.12, 0.14, 0.12, 1.05, 0.05));
    } else {
      // Friendly mini snowman with scarf
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), toon("#f4fbff"));
      s1.position.y = 0.48;
      g.add(s1);
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), toon("#f4fbff"));
      s2.position.y = 1.15;
      g.add(s2);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), toon("#ff7f2a"));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.16, 0.4);
      g.add(nose);
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 6, 12), toon("#e63946"));
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 0.88;
      g.add(scarf);
    }
  } else {
    // Tasteful autumn pumpkin + warm glowing stem
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), toon("#f27d24"));
    body.scale.set(1.15, 0.82, 1.15);
    body.position.y = 0.42;
    g.add(body);
    g.add(box("#3d6b35", 0.14, 0.26, 0.14, 0, 0.88, 0));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: "#ffe066" }));
    glow.position.set(0, 0.45, 0.46);
    g.add(glow);
  }
  return g;
}

