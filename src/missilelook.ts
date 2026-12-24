/**
 * How a missile looks in flight: every homing missile (the paper MISSILE item, the Glide Fish's volley, Conquest
 * tower missiles, mini rocket escorts) and every lock-on missile (the Jet Raven's, the Tank Turtle turret's).
 *
 * They used to be small pale darts with a thin white puff behind them, so against clouds, snow, white sand or a
 * bright sky they all but vanished, and nothing told you whose they were. Now each one:
 *
 * - is painted in its team's color (yours blue, theirs red, as everywhere else), lit from inside so night and shade
 *   don't darken it;
 * - carries a soft glow of that color around it and a white-hot flame at its tail;
 * - draws a solid streak of that color behind it, longer the faster it flies, so its path reads at a glance;
 * - never shrinks below a few pixels however far off it is (see missileGrow), so on a phone it stays a mark, not a
 *   speck;
 * - when it's an enemy missile chasing YOU, glows hot red and blinks red and yellow, bigger, so you can pick out the
 *   one that matters among the rest.
 *
 * None of this changes where a missile is or what it hits: it's only the picture.
 */
import * as THREE from "three";
import { BEND } from "./globe";
import { RAMP } from "./models";
import { TEAMS } from "./palette";
import { flatTexture } from "./texfilter";

/** Whose a missile is, from where you stand. */
export type MissileSide = "ours" | "theirs" | "me";

export const MISSILE_LOOK = {
  /** A missile after you: its glow blinks between these. */
  me: "#ff2a1f",
  meFlash: "#ffe066",
  /** Blinks a second for a missile after you. */
  blinkHz: 6,
  /** A missile is never drawn shorter than this many screen (CSS) pixels... */
  minPx: 14,
  /** ...but never grown past this many times its size to get there. */
  maxGrow: 5,
  /** The glow around it, in meters across (at its own size). */
  glow: 2.4,
  /** The glow around a missile after you, times the usual. */
  meGlow: 1.5,
  /** Its streak: meters of streak per meter a second it flies, and the shortest and longest it gets. */
  streakPerSpeed: 0.11,
  streakMin: 1,
  streakMax: 4.5,
} as const;

/** Each side's colors: the body and streak, and its smoke trail. One after you trails gold: red is any enemy's. */
export const MISSILE_COLORS: Record<MissileSide, { body: string; streak: string; trail: string }> = {
  ours: { body: TEAMS[0].color, streak: TEAMS[0].color, trail: TEAMS[0].color },
  theirs: { body: TEAMS[1].color, streak: TEAMS[1].color, trail: TEAMS[1].color },
  me: { body: TEAMS[1].color, streak: MISSILE_LOOK.me, trail: "#ffc21f" },
};

/** Whose this missile is, seen by the player `myId` on team `myTeam`. */
export function missileSide(team: number, homing: number | undefined, myTeam: number, myId: number): MissileSide {
  if (team !== myTeam) return homing === myId ? "me" : "theirs";
  return "ours";
}

/**
 * How many times its own size to draw a missile `lenM` meters long, `dist` meters from a camera with a vertical field
 * of view of `fovDeg` degrees over a view `viewPx` pixels tall, so it shows at least `minPx` pixels long. 1 when it's
 * near enough to show that big anyway.
 */
export function missileGrow(
  dist: number,
  fovDeg: number,
  viewPx: number,
  lenM: number,
  minPx: number = MISSILE_LOOK.minPx,
  maxGrow: number = MISSILE_LOOK.maxGrow,
): number {
  if (!(dist > 0) || !(viewPx > 0) || !(lenM > 0) || !(fovDeg > 0)) return 1;
  const perMeter = viewPx / (2 * dist * Math.tan((fovDeg * Math.PI) / 360));
  return Math.min(maxGrow, Math.max(1, minPx / (lenM * perMeter)));
}

/** Whether a missile after you shows its flash color at time `t` (seconds). */
export function missileBlink(t: number, hz: number = MISSILE_LOOK.blinkHz): boolean {
  return Math.floor(t * hz * 2) % 2 === 0;
}

/** How long a missile's streak is, in meters at its own size, flying at `speed` meters a second. */
export function streakLength(speed: number): number {
  return Math.min(MISSILE_LOOK.streakMax, Math.max(MISSILE_LOOK.streakMin, speed * MISSILE_LOOK.streakPerSpeed));
}

/** One missile in flight. */
export interface MissileRig {
  /** Placed, aimed along its flight and grown each frame (see updateMissile). */
  root: THREE.Group;
  body: THREE.Mesh;
  glow: THREE.Sprite;
  streak: THREE.Mesh;
  flame: THREE.Mesh;
  side: MissileSide;
  /** Its size before growing for distance (a mini rocket is smaller). */
  base: number;
  /** Its length in meters at that size, for missileGrow. */
  len: number;
  /** Turns round its length as it flies (the homing paper missiles do; the lock-on darts don't). */
  spins: boolean;
  spin: number;
  /** Meters flown since its last puff of smoke (see Fx.trail). */
  owed: number;
}

interface Looks {
  body: Record<MissileSide, THREE.MeshToonMaterial>;
  glow: Record<MissileSide, THREE.SpriteMaterial>;
  streak: Record<MissileSide, THREE.MeshBasicMaterial>;
  flame: THREE.MeshBasicMaterial;
  streakGeo: THREE.BufferGeometry;
  flameGeo: THREE.BufferGeometry;
}
let looks: Looks | null = null;

/** A soft round glow, bright in the middle and fading out to its edge. */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  // (A stand-in canvas in the tests gives no gradient.)
  const r = g?.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (g && r) {
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.3, "rgba(255,255,255,0.85)");
    r.addColorStop(0.62, "rgba(255,255,255,0.32)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  const tex = flatTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * GLSL: a gold band round the glow of a missile after you, there even while the glow blinks red. Coming straight at
 * you it hides its own trail, and red alone is any enemy missile's.
 */
const ME_RING = `
	float ring = smoothstep( 0.08, 0.13, sampledDiffuseColor.a ) * ( 1.0 - smoothstep( 0.26, 0.32, sampledDiffuseColor.a ) );
	diffuseColor = mix( diffuseColor, vec4( 1.0, 0.62, 0.02, 1.0 ), ring );`;

/** three.js's sprite vertex shader, dipping with the globe. Throws if three.js changed the shader. */
export function bendSprite(src: string): string {
  const at = "vec4 mvPosition = modelViewMatrix[ 3 ];";
  if (!src.includes(at)) throw new Error("sprite shader: position step not found");
  return src.replace(
    at,
    `${at}
	{
		vec2 globeD = modelMatrix[ 3 ].xz - cameraPosition.xz;
		mvPosition.xyz -= ( viewMatrix * vec4( 0.0, ${BEND.toFixed(6)} * dot( globeD, globeD ), 0.0, 0.0 ) ).xyz;
		// Toward the eye, just in front of the missile's own body, so its white heart shows.
		mvPosition.xyz *= max( 0.5, 1.0 - 0.8 * length( modelMatrix[ 0 ].xyz ) / length( mvPosition.xyz ) );
	}`,
  );
}

/** A shell's glow: hot orange round a white heart. Made once, and shared by every shell. */
let shellGlowMat: THREE.SpriteMaterial | null = null;
export function shellGlow(): THREE.Sprite {
  shellGlowMat ??= hotGlow(glowTexture(), "#ff7a1c", 0.9, false);
  const glow = new THREE.Sprite(shellGlowMat);
  glow.renderOrder = 2;
  return glow;
}

function hotGlow(map: THREE.Texture, color: string, opacity: number, ring: boolean): THREE.SpriteMaterial {
  const mat = new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, fog: false });
  // three.js's sprites skip the step that bends the world (see globe.ts), so far off the glow hung in the air above
  // its missile: lower it the same way.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = bendSprite(shader.vertexShader);
    // White hot at its heart, whatever its color, so it's a hard bright point and not a smudge.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
	diffuseColor = mix( diffuseColor, vec4( 1.0 ), smoothstep( 0.86, 0.95, sampledDiffuseColor.a ) );${ring ? ME_RING : ""}`,
    );
  };
  // Its shader differs from the others', so three.js must not reuse one for the other.
  if (ring) mat.customProgramCacheKey = () => "missile-glow-me";
  return mat;
}

function make(): Looks {
  const sides: MissileSide[] = ["ours", "theirs", "me"];
  const tex = glowTexture();
  const body = {} as Record<MissileSide, THREE.MeshToonMaterial>;
  const glow = {} as Record<MissileSide, THREE.SpriteMaterial>;
  const streak = {} as Record<MissileSide, THREE.MeshBasicMaterial>;
  for (const s of sides) {
    const c = MISSILE_COLORS[s];
    body[s] = new THREE.MeshToonMaterial({ color: c.body, emissive: c.body, emissiveIntensity: 0.45, gradientMap: RAMP });
    glow[s] = hotGlow(tex, s === "me" ? MISSILE_LOOK.me : c.body, s === "me" ? 0.95 : 0.8, s === "me");
    streak[s] = new THREE.MeshBasicMaterial({ color: c.streak, transparent: true, opacity: 0.78, depthWrite: false, fog: false });
  }
  // The streak: a cone lying back along the missile's flight from its tail, fat at the missile, thin at the end.
  const streakGeo = new THREE.CylinderGeometry(0.15, 0.015, 1, 8, 1, true);
  streakGeo.translate(0, -0.5, 0);
  streakGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const flame = new THREE.MeshBasicMaterial({ color: "#fff6c8", fog: false });
  return { body, glow, streak, flame, streakGeo, flameGeo };
}

/**
 * A missile, shaped by `geo` (pointing along +z, its middle at the origin, `geoLen` meters long). `base` shrinks it
 * (a mini rocket); `dart` stretches it slim and long (the lock-on missiles).
 */
export function buildMissileRig(geo: THREE.BufferGeometry, geoLen: number, side: MissileSide, base: number, dart: boolean): MissileRig {
  const L = (looks ??= make());
  const root = new THREE.Group();
  const body = new THREE.Mesh(geo, L.body[side]);
  if (dart) body.scale.set(0.75, 0.75, 1.35);
  const tail = -(geoLen * (dart ? 1.35 : 1)) / 2;
  const streak = new THREE.Mesh(L.streakGeo, L.streak[side]);
  streak.position.z = tail;
  const flame = new THREE.Mesh(L.flameGeo, L.flame);
  flame.position.z = tail;
  const glow = new THREE.Sprite(L.glow[side]);
  glow.scale.setScalar(MISSILE_LOOK.glow * (side === "me" ? MISSILE_LOOK.meGlow : 1));
  glow.renderOrder = 2;
  root.add(streak, body, flame, glow);
  return { root, body, glow, streak, flame, side, base, len: geoLen * (dart ? 1.35 : 1) * base, spins: !dart, spin: 0, owed: 0 };
}

/** A missile changes whose it looks like: one that was after you and was shaken off goes back to plain red. */
export function setMissileSide(rig: MissileRig, side: MissileSide): void {
  if (rig.side === side || !looks) return;
  rig.side = side;
  rig.body.material = looks.body[side];
  rig.glow.material = looks.glow[side];
  rig.streak.material = looks.streak[side];
  rig.glow.scale.setScalar(MISSILE_LOOK.glow * (side === "me" ? MISSILE_LOOK.meGlow : 1));
}

/** Once a frame before the missiles are placed: a missile after you blinks. */
export function missileFrame(t: number): void {
  if (!looks) return;
  looks.glow.me.color.set(missileBlink(t) ? MISSILE_LOOK.meFlash : MISSILE_LOOK.me);
}

const aim = new THREE.Vector3();

/** Places a missile at (x, y, z) flying (vx, vy, vz), drawn `grow` times its size (see missileGrow). */
export function updateMissile(
  rig: MissileRig,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  grow: number,
  t: number,
  dt: number,
): void {
  rig.root.position.set(x, y, z);
  const speed = Math.hypot(vx, vy, vz);
  if (speed > 0.01) {
    aim.set(x + vx, y + vy, z + vz);
    rig.root.lookAt(aim);
  }
  if (rig.spins) {
    rig.spin += dt * 6;
    rig.body.rotation.z = rig.spin;
  }
  rig.root.scale.setScalar(rig.base * grow);
  rig.streak.scale.z = streakLength(speed);
  rig.flame.scale.setScalar(0.8 + Math.random() * 0.5);
  if (rig.side === "me") {
    const pulse = 1 + 0.15 * Math.sin(t * MISSILE_LOOK.blinkHz * Math.PI * 2);
    rig.glow.scale.setScalar(MISSILE_LOOK.glow * MISSILE_LOOK.meGlow * pulse);
  }
}

/** One missile of each side, for the shader warm-up before a match (so the first one mid match doesn't stall). */
export function missileWarmers(geo: THREE.BufferGeometry, geoLen: number): THREE.Object3D[] {
  return (["ours", "theirs", "me"] as const).map((s) => buildMissileRig(geo, geoLen, s, 1, false).root);
}
