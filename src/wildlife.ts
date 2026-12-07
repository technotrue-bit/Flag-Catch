/**
 * Ambient life, on High: the island is lived in.
 * - Birds: two loose flocks wheel slowly over the island by day, wings beating.
 * - Fish: now and then one leaps out of the sea near you and splashes back.
 * - Fireflies: at sunset and night, soft glowing specks drift over the grass
 *   round you.
 *
 * Each kind is one draw, moved on the CPU (a few dozen points a frame), and
 * purely for looks: nothing here touches the match.
 */
import * as THREE from "three";
import type { Daytime } from "./daytime";
import { mulberry32 } from "./rng";

export interface Wildlife {
  group: THREE.Group;
  update(t: number, dt: number, cam: THREE.Vector3): void;
  dispose(): void;
}

const FLOCKS = 2;
const PER_FLOCK = 7;
const FISH = 5;
const FIREFLIES = 90;
/** Fireflies fill a box this wide round the camera. */
const FIREFLY_BOX = 60;
const wrap = (d: number) => ((((d + FIREFLY_BOX / 2) % FIREFLY_BOX) + FIREFLY_BOX) % FIREFLY_BOX) - FIREFLY_BOX / 2;

/** A bird: two swept wings in a shallow V, pointing along +z. */
function birdGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const p = [
    // left wing
    0, 0, 0.25, -1, 0.15, -0.2, 0, 0, -0.35,
    // right wing
    0, 0, 0.25, 0, 0, -0.35, 1, 0.15, -0.2,
  ];
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** A soft round glow, so a firefly is a speck of light and not a little square. */
function glowDot(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,.65)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fishGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 8, 6);
  g.scale(0.32, 0.38, 1);
  return g;
}

export function buildWildlife(
  world: string,
  time: Daytime,
  ground: (x: number, z: number) => number,
  water: number,
  halfX: number,
  halfZ: number,
  hasSea: boolean,
): Wildlife {
  const group = new THREE.Group();
  const owned: Array<{ dispose(): void }> = [];
  const rng = mulberry32(world.length * 7919 + 17);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  // Birds, by day: none at night.
  const night = time === "night";
  const birdGeo = birdGeometry();
  const birdMat = new THREE.MeshBasicMaterial({ color: time === "sunset" ? "#4a3550" : "#3a3f58", side: THREE.DoubleSide, fog: true });
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, FLOCKS * PER_FLOCK);
  birds.frustumCulled = false;
  birds.visible = !night;
  owned.push(birdGeo, birdMat, birds);
  group.add(birds);
  const flocks = Array.from({ length: FLOCKS }, (_, f) => ({
    cx: (rng() * 2 - 1) * halfX * 0.5,
    cz: (rng() * 2 - 1) * halfZ * 0.5,
    r: 26 + rng() * 22,
    y: 26 + rng() * 10,
    speed: (0.07 + rng() * 0.05) * (f % 2 ? -1 : 1),
    phase: rng() * Math.PI * 2,
    birds: Array.from({ length: PER_FLOCK }, () => ({ dx: (rng() - 0.5) * 7, dy: (rng() - 0.5) * 3, dz: (rng() - 0.5) * 7, beat: 6 + rng() * 3, at: rng() * 10 })),
  }));

  // Fish: each waits, then leaps from a spot of sea near the camera.
  const fishGeo = fishGeometry();
  const fishMat = new THREE.MeshToonMaterial({ color: "#ff9f43" });
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
  fish.frustumCulled = false;
  fish.visible = hasSea;
  owned.push(fishGeo, fishMat, fish);
  group.add(fish);
  const leaps = Array.from({ length: FISH }, () => ({ x: 0, z: 0, yaw: 0, start: -1, wait: 2 + rng() * 8, len: 0.9 + rng() * 0.4 }));

  // Fireflies: a cloud that follows the camera, each speck wandering on its own.
  const fireflyGeo = new THREE.BufferGeometry();
  const fp = new Float32Array(FIREFLIES * 3);
  fireflyGeo.setAttribute("position", new THREE.BufferAttribute(fp, 3));
  const fireflyMat = new THREE.PointsMaterial({ color: "#e9ff8a", size: 0.35, map: glowDot(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.frustumCulled = false;
  fireflies.visible = time === "night" || time === "sunset";
  owned.push(fireflyGeo, fireflyMat, fireflyMat.map!);
  group.add(fireflies);
  const flies = Array.from({ length: FIREFLIES }, () => ({ ox: (rng() * 2 - 1) * 30, oz: (rng() * 2 - 1) * 30, ph: rng() * 10, sp: 0.4 + rng() * 0.6 }));

  return {
    group,
    update(t, dt, cam) {
      if (birds.visible) {
        let i = 0;
        for (const f of flocks) {
          const a = f.phase + t * f.speed;
          const hx = f.cx + Math.cos(a) * f.r;
          const hz = f.cz + Math.sin(a) * f.r;
          // Heading along the circle.
          const yaw = Math.atan2(-Math.sin(a) * Math.sign(f.speed), Math.cos(a) * Math.sign(f.speed));
          for (const b of f.birds) {
            const flap = Math.sin((t + b.at) * b.beat);
            e.set(0, yaw, flap * 0.25 * Math.sign(f.speed));
            q.setFromEuler(e);
            pos.set(hx + b.dx, f.y + b.dy + Math.sin(t * 0.7 + b.at) * 0.8, hz + b.dz);
            scl.set(0.9, 0.9 + flap * 0.6, 0.9);
            birds.setMatrixAt(i++, m.compose(pos, q, scl));
          }
        }
        birds.instanceMatrix.needsUpdate = true;
      }
      if (fish.visible) {
        leaps.forEach((l, i) => {
          if (l.start < 0) {
            l.wait -= dt;
            if (l.wait <= 0) {
              // Find some open sea 12-40 m from the camera.
              for (let k = 0; k < 8; k++) {
                const a = rng() * Math.PI * 2;
                const d = 12 + rng() * 28;
                const x = cam.x + Math.cos(a) * d;
                const z = cam.z + Math.sin(a) * d;
                if (ground(x, z) < water - 1) {
                  l.x = x;
                  l.z = z;
                  l.yaw = rng() * Math.PI * 2;
                  l.start = t;
                  break;
                }
              }
              if (l.start < 0) l.wait = 1;
            }
          }
          let k = l.start < 0 ? -1 : (t - l.start) / l.len;
          if (k > 1) {
            l.start = -1;
            l.wait = 3 + rng() * 9;
            k = -1;
          }
          if (k < 0) {
            scl.set(0, 0, 0);
            fish.setMatrixAt(i, m.compose(pos.set(0, -50, 0), q.identity(), scl));
            return;
          }
          const hop = 2.2 * Math.sin(k * Math.PI);
          const run = (k - 0.5) * 3;
          e.set(-Math.cos(k * Math.PI) * 0.9, l.yaw, 0);
          q.setFromEuler(e);
          pos.set(l.x + Math.sin(l.yaw) * run, water + hop - 0.2, l.z + Math.cos(l.yaw) * run);
          fish.setMatrixAt(i, m.compose(pos, q, scl.set(1, 1, 1)));
        });
        fish.instanceMatrix.needsUpdate = true;
      }
      if (fireflies.visible) {
        flies.forEach((f, i) => {
          // Each speck has its own place in the world, wrapped into a box round
          // the camera: they stay put as you move, and new ones come into view.
          const x = cam.x + wrap(f.ox + Math.sin(t * f.sp + f.ph) * 2.5 - cam.x);
          const z = cam.z + wrap(f.oz + Math.cos(t * f.sp * 0.8 + f.ph) * 2.5 - cam.z);
          const h = ground(x, z);
          fp[i * 3] = x;
          fp[i * 3 + 1] = h < water ? -50 : h + 0.7 + Math.sin(t * 1.3 + f.ph) * 0.5;
          fp[i * 3 + 2] = z;
        });
        fireflyGeo.attributes.position.needsUpdate = true;
        fireflyMat.opacity = 0.55 + 0.35 * Math.sin(t * 2.3);
      }
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}
