/**
 * The title screen's cast: your animal up close with the rivals' flag on its
 * back and two friends behind it, standing on the island while the live match
 * plays on beyond them. Who's in it, where they stand and where the camera
 * goes live here; main.ts lends it the animals (see TitleHost).
 */
import * as THREE from "three";
import { ANIMALS, type AnimalDef, flies } from "./animals";
import { SUN_DIR } from "./atmos";
import type { AnimalRig } from "./critters";
import type { FlagRig } from "./models";
import { podiumGround } from "./podium";
import type { Match, Player } from "./sim";
import { isWater } from "./terrain";

/** Friends to stand behind yours: the first two that aren't you. */
const FRIENDS = ["penguin", "frog", "panther"];

/** Where each stands: across the screen (0 to 1) on a wide screen, and in DS mode's own screen, and how far back in meters. */
const SLOTS: ReadonlyArray<{ wide: number; ds: number; back: number }> = [
  { wide: 0.27, ds: 0.5, back: 0 },
  { wide: 0.09, ds: 0.19, back: 1.9 },
  { wide: 0.45, ds: 0.81, back: 1.5 },
];

/** How far the camera stands from the front one, and how high. */
const DIST = 5.1;
const EYE = 1.5;

/** Who stands on the title with you, you first. */
export function titleCast(mine: string): string[] {
  return [mine, ...FRIENDS.filter((id) => id !== mine).slice(0, 2)];
}

export interface TitleStage {
  x: number;
  z: number;
  /** The way they face, toward the camera: a unit vector. */
  dx: number;
  dz: number;
}

/** How far round from the sun they face, best first: light falls across them, and your base's gate stands behind the menu, not in the way. */
const TURNS = [1.15, 0.95, 1.35, 0.5, 0];

/**
 * On your base's pad, which scenery keeps off, so nothing stands in the way.
 * They face the sun, a little off to one side for shape, whichever way keeps
 * the camera's feet dry.
 */
export function titleStage(m: Match): TitleStage {
  const { x, z } = m.bases.find((b) => b.team === 0 && b.main) ?? m.bases[0];
  const sun = Math.atan2(SUN_DIR.x, SUN_DIR.z);
  const facing = (turn: number): TitleStage => ({ x, z, dx: Math.sin(sun + turn), dz: Math.cos(sun + turn) });
  const dry = (s: TitleStage) => !isWater(x + s.dx * DIST, z + s.dz * DIST);
  return TURNS.map(facing).find(dry) ?? facing(TURNS[0]);
}

/** The part of a player's view (main.ts) the title needs. */
interface CastView {
  rig: AnimalRig;
  badge?: THREE.Group;
  cheer: number;
}

/** What main.ts lends the title. */
export interface TitleHost<V extends CastView> {
  scene: THREE.Scene;
  view(animal: string): V;
  flag(): FlagRig;
  /** Fly its cloth (waveFlag in models.ts). */
  wave(flag: FlagRig, dt: number, strength: number): void;
  /** Pose one for this frame: its sway, blinks and shade, and the shadow under it. */
  animate(v: V, pose: Player, ground: number, t: number, dt: number): void;
  drop(views: V[], flag: FlagRig): void;
}

export class TitleCast<V extends CastView> {
  readonly stage: TitleStage;
  private readonly cast: Array<{ v: V; pose: Player }>;
  private readonly flag: FlagRig;
  private readonly mount = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private age = 0;
  /** Half the view's width at one meter off, and whether it's DS mode's own screen, as last drawn. */
  private half = 1;
  private ds = false;

  constructor(
    private readonly host: TitleHost<V>,
    match: Match,
    mine: string,
  ) {
    this.stage = titleStage(match);
    this.cast = titleCast(mine).map((id) => {
      const def: AnimalDef = ANIMALS[id];
      const v = host.view(id);
      if (v.badge) v.badge.visible = false;
      return { v, pose: { ...match.players[0], def, medic: false, out: 0, stun: 0, speed: 0, sx: 0, sz: 0, carrying: -1, medium: "land" as const } };
    });
    this.flag = host.flag();
    this.flag.marker.visible = false;
    this.flag.glow.visible = false;
    host.scene.add(this.flag.root);
  }

  /** Whether a passing animal here would run through the picture: right by them, or close by but half behind the menu. */
  crowds(x: number, z: number): boolean {
    const { stage } = this;
    const ahead = (x - stage.x) * stage.dx + (z - stage.z) * stage.dz;
    const side = (x - stage.x) * stage.dz - (z - stage.z) * stage.dx;
    if (ahead > -6 && ahead < DIST + 5 && Math.abs(side) < 9) return true;
    return !this.ds && ahead > -26 && ahead < DIST && side / (this.half * (DIST - ahead)) > -0.12;
  }

  /** What must stay in plain sight: sets `out` to their middle and returns how wide they stand, so trees in between make way. */
  focus(out: THREE.Vector3): number {
    const { stage } = this;
    const back = SLOTS[2].back / 2;
    const [x, z] = [stage.x - stage.dx * back, stage.z - stage.dz * back];
    out.set(x, podiumGround(x, z) + 1, z);
    return Math.max(...this.cast.map((c) => Math.hypot(c.pose.x - x, c.pose.z - z))) + 1.5;
  }

  update(t: number, dt: number, fovDeg: number, aspect: number, ds: boolean, still: boolean): void {
    this.age += dt;
    const { stage } = this;
    const half = (this.half = Math.tan((fovDeg * Math.PI) / 360) * aspect);
    this.ds = ds;
    this.cast.forEach(({ v, pose }, i) => {
      const slot = SLOTS[i];
      const side = ((ds ? slot.ds : slot.wide) - 0.5) * 2 * half * (DIST + slot.back);
      const x = stage.x + stage.dz * side - stage.dx * slot.back;
      const z = stage.z - stage.dx * side - stage.dz * slot.back;
      const ground = podiumGround(x, z);
      const air = flies(pose.def);
      // They drop in one after another, yours first.
      const k = still ? 1 : Math.min(1, Math.max(0, this.age - 0.15 - i * 0.22) / 0.4);
      pose.x = x;
      pose.z = z;
      pose.y = ground + (air ? 0.7 : 0) + (1 - k) ** 2 * 7;
      pose.vy = k < 1 ? -14 : 0;
      pose.onSurface = k >= 1 && !air;
      // Three quarters on, turned a little toward the menu.
      pose.heading = Math.atan2(stage.dx, stage.dz) + (i === 2 ? -0.35 : 0.42);
      const beat = (this.age + i * 1.4) % 5.2;
      pose.celebrateT = !still && i === 0 && this.age > 1 && beat < 0.85 ? 0.85 - beat : 0;
      if (!still && i > 0 && this.age > 1.5 && beat < dt && v.cheer <= 0) v.cheer = 1.1;
      v.rig.root.visible = k > 0;
      v.rig.root.position.set(x, pose.y, z);
      v.rig.root.rotation.y = pose.heading;
      this.host.animate(v, pose, ground, t, dt);
    });
    const lead = this.cast[0];
    lead.v.rig.root.updateMatrixWorld(true);
    lead.v.rig.flagMount.getWorldPosition(this.mount);
    this.flag.root.visible = lead.v.rig.root.visible;
    this.flag.root.scale.setScalar(0.72);
    this.flag.root.position.set(this.mount.x, this.mount.y - 0.36, this.mount.z);
    this.flag.root.rotation.y = Math.atan2(stage.dx, stage.dz) + 0.15;
    this.host.wave(this.flag, dt, still ? 0.2 : 0.75);
  }

  /** The camera, low and close, swaying a touch round them. */
  place(camera: THREE.PerspectiveCamera, t: number, still: boolean): void {
    const { stage } = this;
    const sway = still ? 0 : Math.sin(t * 0.25) * 0.05;
    const dx = stage.dx * Math.cos(sway) + stage.dz * Math.sin(sway);
    const dz = stage.dz * Math.cos(sway) - stage.dx * Math.sin(sway);
    const x = stage.x + dx * DIST;
    const z = stage.z + dz * DIST;
    const g = podiumGround(stage.x, stage.z);
    camera.position.set(x, Math.max(g + EYE, podiumGround(x, z) + 0.9), z);
    camera.lookAt(this.look.set(stage.x, g + 1.62, stage.z));
  }

  end(): void {
    this.host.scene.remove(this.flag.root);
    this.host.drop(this.cast.map((c) => c.v), this.flag);
  }
}
