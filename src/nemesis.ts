/**
 * Rival Nemesis & Revenge Pop (v1.2).
 * Pure simulation tracker, tunable constants, and overhead layout math (no Three.js here).
 */

/** Number of unavenged knockouts by the same rival before they become your private Nemesis. */
export const NEMESIS_KO_THRESHOLD = 2;

/** Duration (seconds) of the Revenge Pop speed burst. */
export const REVENGE_BURST_TIME = 2.5;

/** Speed multiplier (+28%) during the Revenge Pop speed burst. */
export const REVENGE_BURST_MULT = 1.28;

/** Maximum simultaneous world-space Nemesis badges pre-allocated in the zero-GC sprite pool. */
export const NEMESIS_POOL_MAX = 16;

/** High-contrast toy-arcade crimson & gold palette for the Nemesis badge and Revenge Pop feedback. */
export const NEMESIS_COLORS = {
  crimson: "#ff2e4c",
  crimsonLight: "#ff6b7d",
  gold: "#ffd166",
  highlight: "#fff4b8",
  ink: "#140c1c",
} as const;

/**
 * Private per-player Nemesis tracker for a single match.
 * `byVictim.get(victimId).get(rivalId)` stores how many times `rivalId` has knocked out `victimId`
 * since `victimId` last popped `rivalId` back (or since match start).
 *
 * A different rival knocking `victimId` out does NOT reset `victimId`'s count against `rivalId`,
 * and multiple rivals can be active Nemeses for `victimId` at the same time.
 */
export interface NemesisState {
  readonly byVictim: Map<number, Map<number, number>>;
}

export interface NemesisKoResult {
  /** True when `killerId` just popped one of their own active Nemeses (`victimId`). */
  revenge: boolean;
  /** True when this KO just promoted `killerId` into an active Nemesis for `victimId`. */
  markedNemesis: boolean;
  /** `victimId`'s updated unavenged KO count against `killerId`. */
  count: number;
}

export interface NemesisKoOptions {
  /** Track `victimId`'s unavenged KO count against `killerId` (default true). */
  trackVictim?: boolean;
  /** Check and clear `killerId`'s Nemesis / KO count against `victimId` (default true). */
  trackKiller?: boolean;
}

export function createNemesisState(): NemesisState {
  return { byVictim: new Map() };
}

export function resetNemesisState(state: NemesisState): void {
  state.byVictim.clear();
}

export function nemesisKoCount(state: NemesisState, victimId: number, rivalId: number): number {
  return state.byVictim.get(victimId)?.get(rivalId) ?? 0;
}

export function isNemesis(state: NemesisState, victimId: number, rivalId: number): boolean {
  return nemesisKoCount(state, victimId, rivalId) >= NEMESIS_KO_THRESHOLD;
}

export function activeNemesisCount(state: NemesisState, victimId: number): number {
  const map = state.byVictim.get(victimId);
  if (!map) return 0;
  let n = 0;
  for (const count of map.values()) {
    if (count >= NEMESIS_KO_THRESHOLD) n++;
  }
  return n;
}

/**
 * Fills `out` with all active Nemesis player IDs for `victimId` without allocating a new array.
 * Returns the number of IDs written.
 */
export function fillActiveNemeses(state: NemesisState, victimId: number, out: number[]): number {
  out.length = 0;
  const map = state.byVictim.get(victimId);
  if (!map) return 0;
  for (const [rivalId, count] of map) {
    if (count >= NEMESIS_KO_THRESHOLD) out.push(rivalId);
  }
  return out.length;
}

/**
 * Records an enemy knockout where `killerId` popped `victimId`.
 * - If `victimId` was an active Nemesis of `killerId`, triggers Revenge Pop and clears ONLY `victimId` from `killerId`'s map.
 * - Even if `victimId` only had 1 KO on `killerId`, popping them back resets `killerId`'s count against `victimId` to 0.
 * - Increments `victimId`'s unavenged KO count against `killerId` without touching `victimId`'s counts against other rivals.
 */
export function recordNemesisKo(
  state: NemesisState,
  victimId: number,
  killerId: number,
  opts?: NemesisKoOptions,
): NemesisKoResult {
  if (victimId < 0 || killerId < 0 || victimId === killerId) {
    return { revenge: false, markedNemesis: false, count: 0 };
  }
  const trackVictim = opts?.trackVictim ?? true;
  const trackKiller = opts?.trackKiller ?? true;

  let revenge = false;
  if (trackKiller) {
    const killerMap = state.byVictim.get(killerId);
    if (killerMap) {
      const prev = killerMap.get(victimId) ?? 0;
      if (prev >= NEMESIS_KO_THRESHOLD) revenge = true;
      if (prev > 0) killerMap.delete(victimId);
    }
  }

  let markedNemesis = false;
  let count = 0;
  if (trackVictim) {
    let victimMap = state.byVictim.get(victimId);
    if (!victimMap) {
      victimMap = new Map();
      state.byVictim.set(victimId, victimMap);
    }
    count = (victimMap.get(killerId) ?? 0) + 1;
    victimMap.set(killerId, count);
    markedNemesis = count === NEMESIS_KO_THRESHOLD;
  }

  return { revenge, markedNemesis, count };
}

/**
 * Computes world-space Y offset above `headY` and badge scale so the Nemesis icon stacks cleanly
 * above nametags, carried flags, medic badges, and the kill-leader crown with zero overlap.
 */
export function nemesisBadgeLayout(
  dist: number,
  hasNametag: boolean,
  time: number,
  playerId: number,
): { extraY: number; size: number } {
  // Overhead nametag world height matches main.ts: 0.42 + min(dist, 26) * 0.015.
  const nametagH = hasNametag ? 0.42 + Math.min(dist, 26) * 0.015 + 0.24 : 0.16;
  const bob = Math.sin(time * 4.2 + playerId * 1.7) * 0.07;
  const pulse = 1 + Math.sin(time * 5.6 + playerId) * 0.045;
  const size = (0.76 + Math.min(dist, 34) * 0.024) * pulse;
  return { extraY: nametagH + bob, size };
}
