/**
 * Drawing the cosmetics you've earned (see mastery.ts): a hat on your
 * animal's head, a trail of little sparks behind it, and the dance it does
 * for a big moment in place of its own celebration (see celebrate.ts).
 *
 * They're for your own animal only, so they cost a draw or two for one animal,
 * never for the crowd.
 */
import * as THREE from "three";
import type { Celebration } from "./celebrate";
import { COSMETICS, DEFAULT_LOOK } from "./mastery";
import { toon } from "./models";

const cone = new THREE.ConeGeometry(0.5, 1, 14);
const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const ball = new THREE.SphereGeometry(0.5, 12, 8);
const ring = new THREE.TorusGeometry(0.5, 0.12, 8, 18);

function mesh(geo: THREE.BufferGeometry, color: string, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

/** A hat to sit on a head, its brim at y = 0. Null for "none" or an unknown id. */
export function buildHat(id: string): THREE.Group | null {
  const g = new THREE.Group();
  switch (id) {
    case "party":
      g.add(mesh(cone, "#ff6b9a", 0.42, 0.6, 0.42, 0, 0.3, 0));
      g.add(mesh(ball, "#ffd166", 0.14, 0.14, 0.14, 0, 0.63, 0));
      {
        const band = mesh(ring, "#ffffff", 0.36, 0.36, 0.5, 0, 0.12, 0);
        band.rotation.x = Math.PI / 2;
        g.add(band);
      }
      break;
    case "flower":
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.add(mesh(ball, "#ff8fc7", 0.18, 0.08, 0.18, Math.cos(a) * 0.13, 0.05, Math.sin(a) * 0.13));
      }
      g.add(mesh(ball, "#ffd166", 0.14, 0.1, 0.14, 0, 0.08, 0));
      g.position.x = 0.18;
      break;
    case "tophat":
      g.add(mesh(cyl, "#2b2340", 0.62, 0.05, 0.62, 0, 0.03, 0));
      g.add(mesh(cyl, "#2b2340", 0.38, 0.42, 0.38, 0, 0.26, 0));
      g.add(mesh(cyl, "#e63946", 0.39, 0.08, 0.39, 0, 0.1, 0));
      break;
    case "propeller":
      g.add(mesh(ball, "#54d2ff", 0.5, 0.3, 0.5, 0, 0.05, 0));
      g.add(mesh(cyl, "#ffd166", 0.05, 0.16, 0.05, 0, 0.26, 0));
      {
        const blades = new THREE.Group();
        blades.name = "spin";
        blades.position.y = 0.34;
        blades.add(mesh(ball, "#ff4757", 0.5, 0.03, 0.1));
        blades.add(mesh(ball, "#2ed573", 0.1, 0.03, 0.5));
        g.add(blades);
      }
      break;
    case "wizard":
      g.add(mesh(cyl, "#5b3fa8", 0.66, 0.05, 0.66, 0, 0.03, 0));
      {
        const tip = mesh(cone, "#5b3fa8", 0.42, 0.75, 0.42, 0, 0.4, -0.04);
        tip.rotation.x = -0.25;
        g.add(tip);
      }
      g.add(mesh(ball, "#ffd166", 0.1, 0.1, 0.1, 0.12, 0.35, 0.18));
      break;
    case "acornhat":
      g.add(mesh(ball, "#d99a2b", 0.46, 0.26, 0.46, 0, 0.06, 0));
      g.add(mesh(cyl, "#8a5a1e", 0.06, 0.16, 0.06, 0, 0.24, 0));
      break;
    case "bow":
      g.add(mesh(ball, "#ff4fa3", 0.34, 0.24, 0.12, -0.17, 0.08, 0));
      g.add(mesh(ball, "#ff4fa3", 0.34, 0.24, 0.12, 0.17, 0.08, 0));
      g.add(mesh(ball, "#ffd1e6", 0.13, 0.13, 0.13, 0, 0.08, 0));
      break;
    case "pirate":
      g.add(mesh(ball, "#26222f", 0.78, 0.22, 0.42, 0, 0.1, 0));
      g.add(mesh(ball, "#ffffff", 0.12, 0.1, 0.04, 0, 0.13, 0.2));
      break;
    case "flagcrown": {
      // Golden Flag Crown: royal golden band with 5 points, crimson gems, and a tiny fluttering flag spire.
      g.add(mesh(cyl, "#f5b82e", 0.56, 0.2, 0.56, 0, 0.1, 0));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.add(mesh(cone, "#ffd166", 0.16, 0.24, 0.16, Math.cos(a) * 0.22, 0.26, Math.sin(a) * 0.22));
        g.add(mesh(ball, i % 2 === 0 ? "#ff4757" : "#46b4e8", 0.08, 0.08, 0.08, Math.cos(a) * 0.28, 0.11, Math.sin(a) * 0.28));
      }
      g.add(mesh(cyl, "#ffffff", 0.04, 0.44, 0.04, 0, 0.34, 0));
      const pennant = mesh(cone, "#ff4757", 0.14, 0.28, 0.06, 0.13, 0.46, 0);
      pennant.rotation.z = -Math.PI / 2;
      g.add(pennant);
      break;
    }
    case "beret": {
      // Conquest Commander Beret: tilted tactical navy beret with golden star crest.
      const cap = new THREE.Group();
      cap.rotation.z = -0.22;
      cap.rotation.x = 0.08;
      cap.add(mesh(cyl, "#1f2a44", 0.52, 0.08, 0.52, 0, 0.05, 0));
      cap.add(mesh(ball, "#2b426b", 0.68, 0.24, 0.64, 0.06, 0.15, 0));
      cap.add(mesh(cyl, "#2b426b", 0.04, 0.1, 0.04, 0.04, 0.27, 0));
      cap.add(mesh(ball, "#ffd166", 0.13, 0.13, 0.06, -0.1, 0.14, 0.26));
      g.add(cap);
      break;
    }
    case "sunhalo": {
      // Sunburst Halo: floating golden halo ring with orbiting radiant star motes.
      const halo = mesh(ring, "#ffd166", 0.62, 0.62, 0.55, 0, 0.32, 0);
      halo.rotation.x = Math.PI / 2;
      g.add(halo);
      const orbit = new THREE.Group();
      orbit.name = "spin";
      orbit.position.y = 0.34;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        orbit.add(mesh(ball, i % 2 === 0 ? "#fff6c2" : "#ff9f1c", 0.11, 0.11, 0.11, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38));
      }
      g.add(orbit);
      break;
    }
    default:
      return null;
  }
  g.name = `hat:${id}`;
  return g;
}

/** How far (m) from a hat's middle the head's height is taken: about its brim, clear of a cowlick or a bobble. */
const BRIM = 0.13;
/** How far (m) a hat settles down onto the head. */
const SETTLE = 0.05;

/**
 * Put a hat on an animal's head, down on its crown. The top of the head's
 * bounding box won't do: it takes in the ears, every expression the face can
 * make and its hidden coat of fur, and a hat up there floats in the air.
 */
export function seatHat(hat: THREE.Object3D, head: THREE.Object3D): void {
  head.updateWorldMatrix(true, true);
  const skin: THREE.Object3D[] = [];
  head.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.fur) skin.push(o);
  });
  const from = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0).transformDirection(head.matrixWorld);
  const ray = new THREE.Raycaster();
  const tops: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ray.set(head.localToWorld(from.set(hat.position.x + Math.cos(a) * BRIM, 3, hat.position.z + Math.sin(a) * BRIM)), down);
    const hit = ray.intersectObjects(skin, false)[0];
    if (hit) tops.push(head.worldToLocal(hit.point).y);
  }
  tops.sort((a, b) => a - b);
  hat.position.y += (tops[tops.length >> 1] ?? 0) - SETTLE;
  head.add(hat);
}

/** Turn a hat's moving parts (the propeller). */
export function spinHat(hat: THREE.Object3D, dt: number, speed: number): void {
  const blades = hat.getObjectByName("spin");
  if (blades) blades.rotation.y += dt * (6 + speed * 1.5);
}

/** The colors each trail sheds, and how often (sparks a second at full speed). */
export const TRAILS: Record<string, { colors: string[]; rate: number; size: number; rise: number }> = {
  sparkle: { colors: ["#ffffff", "#fff3a6"], rate: 14, size: 0.16, rise: 2 },
  hearts: { colors: ["#ff6b9a", "#ff9fc2"], rate: 10, size: 0.22, rise: 3 },
  bubbles: { colors: ["#bfe9ff", "#e8f8ff"], rate: 10, size: 0.24, rise: 3.5 },
  rainbow: { colors: ["#ff4757", "#ffa502", "#ffd166", "#2ed573", "#54d2ff", "#9b7be8"], rate: 22, size: 0.18, rise: 1 },
  goldtrail: { colors: ["#ffd166", "#f5b82e", "#fff3a6"], rate: 18, size: 0.16, rise: 1.5 },
  confetti: { colors: ["#ff6b9a", "#ffd166", "#54d2ff", "#7ee36b"], rate: 16, size: 0.2, rise: 2.5 },
  starlight: { colors: ["#fff6c2", "#ffd166", "#7fd8ff", "#ffffff"], rate: 20, size: 0.18, rise: 2.4 },
  aurora: { colors: ["#4bf2a7", "#54d2ff", "#a78bfa", "#e0f9ff"], rate: 19, size: 0.2, rise: 2.8 },
};

/** An earned dance's offsets at `joy` (0 to 1 through it): lift, and turns about x, y and z. */
export function danceAt(dance: string, joy: number): { y: number; rx: number; ry: number; rz: number } {
  const hop = Math.sin(joy * Math.PI);
  switch (dance) {
    case "flip":
      return { y: hop * 1.4, rx: -joy * Math.PI * 2, ry: 0, rz: 0 };
    case "wiggle":
      return { y: hop * 0.4, rx: 0, ry: Math.sin(joy * Math.PI * 4) * 0.5, rz: Math.sin(joy * Math.PI * 8) * 0.35 };
    case "bounce":
      return { y: Math.abs(Math.sin(joy * Math.PI * 3)) * 0.9, rx: 0, ry: 0, rz: 0 };
    case "twirl":
      return { y: hop * 0.6, rx: 0, ry: joy * Math.PI * 4, rz: 0 };
    case "starjump":
      return { y: Math.abs(Math.sin(joy * Math.PI * 2)) * 1.35, rx: Math.sin(joy * Math.PI * 2) * 0.3, ry: joy * Math.PI * 2, rz: Math.sin(joy * Math.PI * 4) * 0.28 };
    case "victoryroll":
      return { y: hop * 1.15, rx: Math.sin(joy * Math.PI) * 0.35, ry: joy * Math.PI * 2, rz: joy * Math.PI * 2 };
    default:
      // The happy spin every animal starts with.
      return { y: hop * 1.1, rx: 0, ry: joy * Math.PI * 2, rz: 0 };
  }
}

/** Seconds a worn dance takes. */
const DANCE_TIME = 1.3;
const worn = new Map<string, Celebration>();
/**
 * An earned dance as a celebration, to do in place of your animal's own (see celebrate.ts). Null for "spin", which every
 * save starts with: that's the animal's own. Turned about its middle, so it clears the ground.
 */
export function wornDance(id: string): Celebration | null {
  const c = COSMETICS.find((x) => x.id === id && x.kind === "dance");
  if (!c || c.id === DEFAULT_LOOK.dance) return null;
  let d = worn.get(id);
  if (!d) {
    d = {
      name: c.name,
      time: DANCE_TIME,
      cues: [[DANCE_TIME * 0.5, "confetti"]],
      pose(s, o) {
        const at = danceAt(id, Math.min(1, s / DANCE_TIME));
        o.py = 0.95;
        o.y = at.y;
        o.rx = at.rx;
        o.ry = at.ry;
        o.rz = at.rz;
      },
    };
    worn.set(id, d);
  }
  return d;
}
