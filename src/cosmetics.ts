/**
 * Drawing the cosmetics you've earned (see mastery.ts): a hat on your
 * animal's head, a trail of little sparks behind it, and the dance it does
 * when it banks a flag.
 *
 * They're for your own animal only, so they cost a draw or two for one animal,
 * never for the crowd.
 */
import * as THREE from "three";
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
    default:
      return null;
  }
  g.name = `hat:${id}`;
  return g;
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
};

/** The bank-a-flag dance's offsets at `joy` (0 to 1 through it): lift, and turns about x, y and z. */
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
    default:
      // The happy spin every animal starts with.
      return { y: hop * 1.1, rx: 0, ry: joy * Math.PI * 2, rz: 0 };
  }
}
