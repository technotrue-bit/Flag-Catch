/**
 * Perceived latency reduction ("Responsiveness") profiles and pure timing helpers.
 * Keeps all latency-hiding math decoupled from rendering and networking so every
 * buffer window, coyote grace check, speculative deduplication token, and adaptive
 * jitter bound is deterministic and directly unit-testable.
 *
 * Fairness guarantee: presets never alter movement speed, jump height, cooldowns,
 * damage, or hitboxes — only input buffering, ledge grace, deadzone, camera damping,
 * immediate online packet flushing, local speculative feedback, and adaptive smoothing.
 */

export type Responsiveness = "off" | "snappy" | "max";
export const RESPONSIVENESS_OPTIONS: readonly Responsiveness[] = ["off", "snappy", "max"];

export interface LatencyProfile {
  preset: Responsiveness;
  /** Virtual thumbstick deadzone fraction (0..1). */
  stickDeadzone: number;
  /** Pre-landing jump input buffer window in seconds. */
  jumpBuffer: number;
  /** Pre-cooldown / post-stun action input buffer window in seconds. */
  actionBuffer: number;
  /** Grounded ledge grace window after leaving a slope/shore in seconds. */
  coyoteTime: number;
  /** Exponential camera position/look follow rate (per second). */
  camFollowRate: number;
  /** Multiplier on camera yaw catch-up speed. */
  camTurnScale: number;
  /** Online guest visual reconciliation decay rate (per second). */
  fixDecay: number;
  /** Flush online input packets immediately on edge-triggered action presses. */
  instantFlush: boolean;
  /** Minimum gap in seconds between immediate online flushes (burst guard). */
  flushMinGap: number;
  /** Play instant local speculative audio/VFX on online guest actions. */
  speculativeFx: boolean;
  /** Adapt snapshot interpolation delay to measured network arrival jitter. */
  adaptiveInterp: boolean;
  /** Minimum safe interpolation delay in seconds for current link type. */
  interpFloor: number;
  /** Maximum interpolation delay in seconds for current link type. */
  interpCeil: number;
  /** Multiplier applied to EWMA arrival jitter when computing target delay. */
  jitterScale: number;
  /** Plain-English helper text shown in Settings. */
  note: string;
}

export function latencyProfile(preset: Responsiveness, relayed = false): LatencyProfile {
  if (preset === "off") {
    return {
      preset,
      stickDeadzone: 0.12,
      jumpBuffer: 0,
      actionBuffer: 0,
      coyoteTime: 0,
      camFollowRate: 7,
      camTurnScale: 1,
      fixDecay: 9,
      instantFlush: false,
      flushMinGap: 0.033,
      speculativeFx: false,
      adaptiveInterp: false,
      interpFloor: relayed ? 0.3 : 0.1,
      interpCeil: relayed ? 0.3 : 0.1,
      jitterScale: 0,
      note: "Classic timing: no input buffering, static online smoothing, original camera follow.",
    };
  }
  if (preset === "max") {
    return {
      preset,
      stickDeadzone: 0.03,
      jumpBuffer: 0.14,
      actionBuffer: 0.14,
      coyoteTime: 0.11,
      camFollowRate: 16,
      camTurnScale: 1.45,
      fixDecay: 20,
      instantFlush: true,
      flushMinGap: 0.014,
      speculativeFx: true,
      adaptiveInterp: true,
      interpFloor: relayed ? 0.14 : 0.045,
      interpCeil: relayed ? 0.3 : 0.12,
      jitterScale: 1.6,
      note: "Competitive feel: sharpest stick, fullest buffering, fastest camera & lowest online delay.",
    };
  }
  return {
    preset: "snappy",
    stickDeadzone: 0.06,
    jumpBuffer: 0.11,
    actionBuffer: 0.1,
    coyoteTime: 0.08,
    camFollowRate: 11,
    camTurnScale: 1.2,
    fixDecay: 14,
    instantFlush: true,
    flushMinGap: 0.016,
    speculativeFx: true,
    adaptiveInterp: true,
    interpFloor: relayed ? 0.18 : 0.065,
    interpCeil: relayed ? 0.34 : 0.14,
    jitterScale: 2.2,
    note: "Balances input buffering, ledge grace, instant online feedback, and smooth remote players.",
  };
}

/** Rescaled stick vector outside the preset deadzone, length 0..1. */
export function applyStickDeadzone(dx: number, dy: number, range: number, deadzone: number): [number, number] {
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6 || range <= 0) return [0, 0];
  const m = Math.min(1, len / range);
  const dz = Math.max(0, Math.min(0.4, deadzone));
  if (m < dz) return [0, 0];
  const scaled = dz >= 1 ? 0 : (m - dz) / (1 - dz);
  return [(dx / len) * scaled || 0, (-dy / len) * scaled || 0];
}

export type BufferedAction = "jump" | "throwPressed" | "useItem" | "plant" | "special" | "tower" | "bomb" | "horn";

/**
 * Rolling per-action input buffer: retains an edge press for a short window so a
 * tap milliseconds before landing or cooldown unlock fires on the first legal frame
 * without ever double-firing.
 */
export class ActionBuffer {
  private timers: Record<BufferedAction, number> = {
    jump: 0,
    throwPressed: 0,
    useItem: 0,
    plant: 0,
    special: 0,
    tower: 0,
    bomb: 0,
    horn: 0,
  };

  record(action: BufferedAction, windowSec: number): void {
    if (windowSec <= 0) return;
    this.timers[action] = Math.max(this.timers[action], windowSec);
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    for (const k of Object.keys(this.timers) as BufferedAction[]) {
      if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
    }
  }

  has(action: BufferedAction): boolean {
    return this.timers[action] > 0;
  }

  consume(action: BufferedAction): boolean {
    if (this.timers[action] <= 0) return false;
    this.timers[action] = 0;
    return true;
  }

  clear(): void {
    for (const k of Object.keys(this.timers) as BufferedAction[]) this.timers[k] = 0;
  }
}

/**
 * Deduplicates echoed host events when an online guest already played instant
 * local speculative feedback for its own action.
 */
export class SpeculativeDedup {
  private entries: Array<{ kind: string; until: number }> = [];

  record(kind: string, now: number, ttl = 0.42): void {
    this.prune(now);
    this.entries.push({ kind, until: now + ttl });
    if (this.entries.length > 32) this.entries.splice(0, this.entries.length - 32);
  }

  /** Returns true if a matching speculative cue was recently played (and consumes it). */
  consume(kind: string, now: number): boolean {
    this.prune(now);
    const idx = this.entries.findIndex((e) => e.kind === kind);
    if (idx < 0) return false;
    this.entries.splice(idx, 1);
    return true;
  }

  private prune(now: number): void {
    let i = 0;
    while (i < this.entries.length && this.entries[i].until < now) i++;
    if (i > 0) this.entries.splice(0, i);
  }

  clear(): void {
    this.entries.length = 0;
  }
}

/**
 * Milliseconds from the last drawn frame to this one, never below 0. A frame's timestamp is when the browser began it,
 * which on a slow start can be before the clock was read as the game loaded. A step back in time threw the camera far
 * off and held the match still for as long.
 */
export function frameGap(last: number, now: number): number {
  return Math.max(0, now - last);
}
