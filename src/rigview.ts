/**
 * How the Big Rig Duck's war semi moves, beyond what every animal does: its axles turn, the bash grill punches out, the
 * guns kick back, the trailer swings round behind it, and the rocket sits in its tube till it's fired and slides back
 * up once the next one is loaded. What the truck throws (its rocket and the bomblets it comes apart into) looks as it
 * does from here too, and so does anybody the grill has knocked over (see bigrig.ts).
 */
import * as THREE from "three";
import type { AnimalRig } from "./critters";
import { RIG } from "./bigrig";
import { RAMP } from "./models";
import { type Spring, springTo } from "./feel";

const toon = (color: string) => new THREE.MeshToonMaterial({ color, gradientMap: RAMP });
/** What its shots are painted with, made up front so the shader warm-up covers them. */
export const rigMats = { white: toon("#fdf6ec"), red: toon("#e8455b"), dark: toon("#3b3f4c"), band: toon("#ffc23a"), flame: new THREE.MeshBasicMaterial({ color: "#ffb347" }) };

const geos = {
  tube: new THREE.CylinderGeometry(0.2, 0.2, 0.86, 14),
  band: new THREE.CylinderGeometry(0.212, 0.212, 0.1, 14, 1, true),
  nose: new THREE.ConeGeometry(0.2, 0.4, 14),
  fin: new THREE.BoxGeometry(0.05, 0.3, 0.2),
  flame: new THREE.ConeGeometry(0.17, 0.9, 10).rotateX(Math.PI),
  let: new THREE.SphereGeometry(0.2, 12, 8).scale(1, 1.35, 1),
  letBand: new THREE.CylinderGeometry(0.205, 0.205, 0.08, 12, 1, true),
  letFin: new THREE.BoxGeometry(0.04, 0.2, 0.34),
};

/** The rocket in the air: the one off the trailer, half as big again so it can be followed all the way up, on its flame. */
export function buildRigRocket(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  add(geos.tube, rigMats.white);
  add(geos.band, rigMats.red, 0, 0.2);
  add(geos.band, rigMats.band, 0, -0.2);
  add(geos.nose, rigMats.red, 0, 0.62);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    add(geos.fin, rigMats.red, Math.sin(a) * 0.26, -0.32, Math.cos(a) * 0.26).rotation.y = a;
  }
  add(geos.flame, rigMats.flame, 0, -0.86).name = "flame";
  g.scale.setScalar(1.5);
  return g;
}

/** One of the bomblets it comes apart into: a little finned bomb, nose down. */
export function buildBomblet(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geos.let, rigMats.dark), new THREE.Mesh(geos.letBand, rigMats.band));
  for (const turn of [0, Math.PI / 2]) {
    const fin = new THREE.Mesh(geos.letFin, rigMats.red);
    fin.position.y = 0.28;
    fin.rotation.y = turn;
    g.add(fin);
  }
  g.scale.setScalar(1.25);
  return g;
}

/** What a truck's look keeps from frame to frame. */
export interface TruckLook {
  /** Seconds since the bash began. */
  bashAt: number;
  /** The guns' kick from the last pair of rounds, 1 to 0. */
  kick: number;
  /** Seconds till the next rocket is loaded, by its launch: another phone isn't told. */
  wait: number;
  /** How far round the trailer has swung behind it (radians). */
  hitch: number;
}
export const truckLook = (): TruckLook => ({ bashAt: 99, kick: 0, wait: 0, hitch: 0 });

/** How far the trailer swings at the most: any further and its corner is in the cab. */
export const HITCH_MOST = 0.6;
/** From the hitch back to the trailer's wheels, near enough: how lazily it follows. */
const TOW = 1.7;
/** How far (m) the grill punches out. */
const PUNCH = 0.6;
/** Seconds it takes the new rocket to come up its tube. */
const LOAD = 1.1;

/**
 * How far out the grill is, `s` seconds into a bash: drawn back a touch, slammed out, held there while it shoves, and
 * let back in.
 */
export function punch(s: number): number {
  if (s < 0.05) return -0.12 * (s / 0.05);
  if (s < 0.13) return -0.12 + (PUNCH + 0.12) * ((s - 0.05) / 0.08);
  const hold = RIG.bashTime + 0.06;
  if (s < hold) return PUNCH;
  const back = (s - hold) / 0.3;
  return back < 1 ? PUNCH * (1 - back) * (1 - back) : 0;
}

/** Each frame: `turned` radians round since the last one, at `speed`, `wait` seconds from the next rocket. */
export function poseTruck(rig: AnimalRig, look: TruckLook, speed: number, turned: number, wait: number, dt: number): void {
  look.bashAt += dt;
  look.kick = Math.max(0, look.kick - dt * 9);
  look.wait = Math.max(0, look.wait - dt);
  // The trailer stays where it was pointing as the truck turns, and rolling (forward or back) pulls it straight.
  look.hitch -= turned;
  look.hitch -= Math.sin(look.hitch) * Math.min(1, ((Math.abs(speed) + 1.2) / TOW) * dt);
  look.hitch = Math.max(-HITCH_MOST, Math.min(HITCH_MOST, look.hitch));
  for (const a of rig.axles ?? []) a.rotation.x += speed * dt * 2.4;
  const semi = rig.semi;
  if (!semi) return;
  const at = (o: THREE.Object3D) => (o.userData.home ??= o.position.clone()) as THREE.Vector3;
  semi.trailer.rotation.y = look.hitch;
  semi.grill.position.z = at(semi.grill).z + punch(look.bashAt);
  semi.guns.position.z = at(semi.guns).z - 0.13 * look.kick;
  semi.rocket.visible = wait < LOAD;
  semi.rocket.position.y = at(semi.rocket).y - 0.95 * Math.min(1, Math.max(0, wait) / LOAD);
}

// ---- Knocked over ----------------------------------------------------------------------------------------------------

/** Somebody the grill has knocked over: how far over they are (0 to 1, sprung) and onto which side (1 or -1, their +x or -x). */
export interface TipLook {
  k: number;
  v: number;
  side: 1 | -1;
}

/** Seconds before they can move again that they're rocking back up onto their feet. */
export const TIP_UP = 0.4;
const TIP_OVER = 1.52;
const spr: Spring = { x: 0, v: 0 };

/** Which side they go over onto: away from what hit them, or if that was straight on, whichever `id` says. */
export function tipSide(heading: number, px: number, pz: number, id: number): 1 | -1 {
  const across = px * Math.cos(heading) - pz * Math.sin(heading);
  const along = px * Math.sin(heading) + pz * Math.cos(heading);
  if (Math.abs(across) < 0.25 * Math.abs(along)) return id % 2 ? 1 : -1;
  return across > 0 ? 1 : -1;
}

/**
 * Over onto its side, or getting up again, on top of the pose it's in. Rolled about where its feet are, so it's lifted
 * as it goes and lies flat on the ground beside where it stood. Returns whether it's still over at all.
 */
export function poseTipped(rig: AnimalRig, look: TipLook, left: number, dt: number): boolean {
  spr.x = look.k;
  spr.v = look.v;
  springTo(spr, left > TIP_UP ? 1 : 0, dt, left > TIP_UP ? 150 : 70, 0.5);
  look.k = spr.x;
  look.v = spr.v;
  if (left <= 0 && Math.abs(look.k) < 0.02 && Math.abs(look.v) < 0.2) {
    look.k = look.v = 0;
    rig.body.position.x = 0;
    return false;
  }
  const a = look.k * TIP_OVER;
  const down = Math.abs(Math.sin(a));
  rig.body.rotation.z -= look.side * a;
  rig.body.position.y += down * Math.min(1.1, rig.size.x / 2) * 0.9;
  rig.body.position.x = -look.side * Math.sin(a) * Math.min(2.4, rig.size.y) * 0.4;
  return true;
}
