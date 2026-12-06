/**
 * Readability PR 1 configuration and pure helpers.
 *
 * NOTE: Copy, timings, colors, sound choices, and feature toggles below are
 * PLACEHOLDERS until Joey picks final values. Keep all of them here rather
 * than scattering magic strings or numbers through hud.ts / main.ts.
 */
import type { Mode } from "./sim";

/** PLACEHOLDER: seconds the one-line mode goal card stays on screen at spawn. */
export const GOAL_CARD_DURATION = 4.0;

/** PLACEHOLDER: one-line spawn goal copy for each mode. */
export const MODE_GOAL_COPY: Readonly<Record<Mode, string>> = {
  capture: "CAPTURE: steal an enemy flag and bring it home.",
  hoard: "HOARD: steal flags and stack them at home to reach 1,000 points.",
  playful: "PLAYFUL: grab the rival flag and race it back to base.",
  deathmatch: "DEATHMATCH: knock out rivals — highest team KO score wins.",
  horde: "HORDE: defend your flag and survive every incoming wave.",
  conquest: "CONQUEST: capture and hold the 5 island points to reach 1,000.",
};

/** PLACEHOLDER: per-mode HUD accent and subtle frame colors. */
export const MODE_HUD_THEME: Readonly<Record<Mode, { color: string; frame: string }>> = {
  capture: { color: "#46b4e8", frame: "rgba(70,180,232,.42)" },
  hoard: { color: "#3cbf7a", frame: "rgba(60,191,122,.42)" },
  playful: { color: "#ff6b9a", frame: "rgba(255,107,154,.42)" },
  deathmatch: { color: "#9b7be8", frame: "rgba(155,123,232,.45)" },
  horde: { color: "#ff9f1c", frame: "rgba(255,159,28,.45)" },
  conquest: { color: "#e8455b", frame: "rgba(232,69,91,.45)" },
};

/** PLACEHOLDER: whether screen-edge carrier arrows also point to enemy carriers. */
export const SHOW_ENEMY_CARRIER_ARROWS = true;

/**
 * View-layer input mapping toggle: when true (default, matching existing behavior),
 * stick/WASD movement is rotated by camYaw. When false, stick maps directly to world axes.
 * Input.dirX/dirZ remain world space either way so sim stepping is unchanged.
 */
export const CAMERA_RELATIVE_STICK = true;

/** PLACEHOLDER: sound hooks for grab, drop, Conquest flip, and score. */
export const READABILITY_SOUNDS = {
  grab: { sfx: "grab" as const, cue: "grab" as const },
  drop: { sfx: "drop" as const, cue: null },
  flip: {
    sfx: "conquestFlip" as const,
    gain: 0.5,
    cueTeam: "teamScore" as const,
    cueEnemy: "theyScore" as const,
  },
  score: {
    sfx: "bank" as const,
    cueSelf: "score" as const,
    cueTeam: "teamScore" as const,
    cueEnemy: "theyScore" as const,
  },
} as const;

/** PLACEHOLDER: screen-flash colors and strengths for flag grab and drop. */
export const READABILITY_FLASHES = {
  grabSelf: { color: "rgba(126,227,107,.7)", strength: 0.7 },
  dropSelf: { color: "rgba(255,159,28,.65)", strength: 0.65 },
  dropTeam: { color: "rgba(255,159,28,.35)", strength: 0.35 },
} as const;

/**
 * Convert screen-space stick/key steer (steerX right, steerY forward) into
 * world-space (dirX, dirZ). Defaults to camera-relative mapping.
 * When `cameraRelative` is false, maps directly to world axes (+steerY -> -z,
 * north-up regardless of team).
 */
export function mapStickToWorld(
  steerX: number,
  steerY: number,
  camYaw: number,
  cameraRelative = CAMERA_RELATIVE_STICK,
): [number, number] {
  if (!cameraRelative) return [steerX, -steerY];
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  return [fx * steerY - fz * steerX, fz * steerY + fx * steerX];
}

/**
 * Format a score/bank callout that names who scored.
 */
export function formatScoreCallout(
  scorerName: string,
  isMe: boolean,
  isMyTeam: boolean,
  mode: Mode,
): string {
  const who = (isMe ? "YOU" : scorerName || "PLAYER").toUpperCase();
  if (mode === "hoard") {
    if (isMe) return "YOU BANKED A FLAG!";
    return isMyTeam ? `${who} BANKED A FLAG!` : `${who} BANKED ONE`;
  }
  if (isMe) return "YOU SCORED!";
  return isMyTeam ? `${who} SCORED!` : `${who} SCORED`;
}

/**
 * Returns false in Deathmatch so capture / flag / "run home" prompts never appear there.
 */
export function isCapturePromptAllowed(mode: Mode): boolean {
  return mode !== "deathmatch";
}

export interface IslandPointLayout {
  id: number;
  /** Horizontal percentage (0..100), left-to-right as the player sees the island. */
  leftPct: number;
  /** Vertical percentage (0..100), top (enemy/north) to bottom (home/south). */
  topPct: number;
}

/**
 * Project Conquest control-flag world positions into true 2D island coordinates
 * (percentage within a strip/picker container) with West Flank on the left for
 * team 0 and rotated 180° when `flip` is true (canonical team 1).
 */
export function conquestIslandPositions(
  spots: ReadonlyArray<{ x: number; z: number }>,
  flip: boolean,
): IslandPointLayout[] {
  if (!spots.length) return [];
  let maxX = 1;
  let maxZ = 1;
  for (const s of spots) {
    maxX = Math.max(maxX, Math.abs(s.x));
    maxZ = Math.max(maxZ, Math.abs(s.z));
  }
  const sign = flip ? -1 : 1;
  return spots.map((s, id) => {
    const nx = (s.x * sign) / maxX; // -1 (left/west) .. +1 (right/east)
    const nz = (s.z * sign) / maxZ; // -1 (top/north) .. +1 (bottom/south)
    return {
      id,
      leftPct: 50 + nx * 34,
      topPct: 50 + nz * 24,
    };
  });
}

/** PLACEHOLDER: carrier-chip hidecone, distance, and overlap-nudge thresholds. */
export const CARRIER_CHIP_CONFIG = {
  /** Hide chip when carrier is within this angle (rad) of camera forward... */
  hideAngleRad: (35 * Math.PI) / 180,
  /** ...and closer than this distance (meters). */
  hideDist: 60,
  /** Minimum pixel separation before nudging the enemy chip along its edge. */
  minSepPx: 70,
  /** Horizontal nudge step when both chips sit on the top/bottom edge. */
  nudgeX: 76,
  /** Vertical nudge step when both chips sit on the left/right edge. */
  nudgeY: 34,
} as const;

export interface SafeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CarrierChipPos {
  x: number;
  y: number;
  /** Rotation in radians for the chip's directional triangle. */
  rot: number;
  /** True when clamped to the top/bottom edge, false for left/right edge. */
  horizontalEdge: boolean;
}

/**
 * Project a relative bearing (`rel`, rad, matching `.fc-arrow`) onto the border
 * of `rect`. Returns null if the carrier is already right in front of the
 * camera within `CARRIER_CHIP_CONFIG.hideAngleRad` and `hideDist`.
 * If `avoid` is given and within `minSepPx`, nudges along the clamped edge.
 */
export function clampCarrierChip(
  rel: number,
  dist: number,
  rect: SafeRect,
  avoid?: CarrierChipPos | null,
): CarrierChipPos | null {
  const wrapped = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(wrapped) < CARRIER_CHIP_CONFIG.hideAngleRad && dist < CARRIER_CHIP_CONFIG.hideDist) {
    return null;
  }
  const cx = (rect.left + rect.right) * 0.5;
  const cy = (rect.top + rect.bottom) * 0.5;
  const rx = Math.max(20, (rect.right - rect.left) * 0.5);
  const ry = Math.max(20, (rect.bottom - rect.top) * 0.5);
  // Screen coords: +sin(rel) is left, -cos(rel) is up (matching .fc-arrow).
  const sx = -Math.sin(wrapped);
  const sy = -Math.cos(wrapped);
  const tx = Math.abs(sx) / rx;
  const ty = Math.abs(sy) / ry;
  const scale = 1 / Math.max(tx, ty, 1e-4);
  let x = cx + sx * scale;
  let y = cy + sy * scale;
  const horizontalEdge = ty >= tx;
  if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < CARRIER_CHIP_CONFIG.minSepPx) {
    if (horizontalEdge) {
      const dir = x >= avoid.x ? 1 : -1;
      x = Math.max(rect.left, Math.min(rect.right, avoid.x + dir * CARRIER_CHIP_CONFIG.nudgeX));
    } else {
      const dir = y >= avoid.y ? 1 : -1;
      y = Math.max(rect.top, Math.min(rect.bottom, avoid.y + dir * CARRIER_CHIP_CONFIG.nudgeY));
    }
  }
  return { x, y, rot: -wrapped, horizontalEdge };
}
