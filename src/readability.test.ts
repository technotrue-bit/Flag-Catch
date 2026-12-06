import { describe, expect, it } from "vitest";
import {
  CAMERA_RELATIVE_STICK,
  CARRIER_CHIP_CONFIG,
  GOAL_CARD_DURATION,
  GOAL_CARD_MAX_WIDTH_PX,
  MODE_GOAL_COPY,
  MODE_HUD_THEME,
  READABILITY_FLASHES,
  READABILITY_SOUNDS,
  SHOW_ENEMY_CARRIER_ARROWS,
  buttonExclusionRects,
  chipBounds,
  clampCarrierChip,
  conquestIslandPositions,
  formatScoreCallout,
  isCapturePromptAllowed,
  mapStickToWorld,
  rectsOverlap,
} from "./readability";
import { sfx } from "./audio";
import { TUNES } from "./cues";
import { MODES } from "./sim";
import { CONQUEST_MAP, conquestFlagSpots, setMap } from "./terrain";

describe("readability config and helpers", () => {
  it("defines valid goal-card copy, HUD themes, and sound/flash hook shapes for every mode", () => {
    expect(GOAL_CARD_DURATION).toBeGreaterThan(0);
    expect(GOAL_CARD_MAX_WIDTH_PX).toBeGreaterThan(0);
    expect(typeof SHOW_ENEMY_CARRIER_ARROWS).toBe("boolean");
    expect(typeof CAMERA_RELATIVE_STICK).toBe("boolean");
    for (const mode of MODES) {
      expect(MODE_GOAL_COPY[mode].length).toBeGreaterThan(5);
      expect(MODE_HUD_THEME[mode].color).toMatch(/^#/);
      expect(MODE_HUD_THEME[mode].frame.length).toBeGreaterThan(0);
    }
    expect(READABILITY_SOUNDS.flip.sfx in sfx).toBe(true);
    expect(READABILITY_SOUNDS.flip.gain).toBeGreaterThan(0);
    expect(READABILITY_SOUNDS.flip.cueTeam in TUNES).toBe(true);
    expect(READABILITY_SOUNDS.flip.cueEnemy in TUNES).toBe(true);
    expect(READABILITY_FLASHES.dropSelf.strength).toBeGreaterThan(0);
  });

  it("maps stick input relative to camYaw by default and supports world-axis toggle", () => {
    // Facing north (camYaw = PI): forward stick (0, 1) -> world (0, -1), right stick (1, 0) -> world (1, 0).
    const [fwdX, fwdZ] = mapStickToWorld(0, 1, Math.PI);
    expect(fwdX).toBeCloseTo(0, 6);
    expect(fwdZ).toBeCloseTo(-1, 6);
    const [rightX, rightZ] = mapStickToWorld(1, 0, Math.PI);
    expect(rightX).toBeCloseTo(1, 6);
    expect(rightZ).toBeCloseTo(0, 6);

    // Camera-relative off: ignores camYaw and maps directly to world axes.
    const [wX, wZ] = mapStickToWorld(1, 0, Math.PI / 2, false);
    expect(wX).toBe(1);
    expect(wZ).toBeCloseTo(0, 6);
  });

  it("formats score callouts with the scorer's name", () => {
    expect(formatScoreCallout("YOU", true, true, "capture")).toBe("YOU SCORED!");
    expect(formatScoreCallout("Luna", false, true, "capture")).toBe("LUNA SCORED!");
    expect(formatScoreCallout("Rival", false, false, "capture")).toBe("RIVAL SCORED");
    expect(formatScoreCallout("YOU", true, true, "hoard")).toBe("YOU BANKED A FLAG!");
    expect(formatScoreCallout("Milo", false, true, "hoard")).toBe("MILO BANKED A FLAG!");
    expect(formatScoreCallout("Rex", false, false, "hoard")).toBe("REX BANKED ONE");
  });

  it("gates capture prompts out of Deathmatch", () => {
    expect(isCapturePromptAllowed("deathmatch")).toBe(false);
    expect(isCapturePromptAllowed("capture")).toBe(true);
    expect(isCapturePromptAllowed("hoard")).toBe(true);
    expect(isCapturePromptAllowed("playful")).toBe(true);
    expect(isCapturePromptAllowed("horde")).toBe(true);
    expect(isCapturePromptAllowed("conquest")).toBe(true);
  });

  it("lays out Conquest flags in true 2D island positions with west on the left, flipping 180 deg for team 1", () => {
    setMap(CONQUEST_MAP);
    const spots = conquestFlagSpots();
    const team0 = conquestIslandPositions(spots, false);
    // Team 0: West Flank (3) is on the left, East Flank (4) on the right, Center (1) in the middle.
    expect(team0[3].leftPct).toBeLessThan(team0[1].leftPct);
    expect(team0[4].leftPct).toBeGreaterThan(team0[1].leftPct);
    expect(team0[1].leftPct).toBeCloseTo(50, 5);
    expect(team0[1].topPct).toBeCloseTo(50, 5);
    // Flag One (0, team 0 home) is bottom-left; North Flag (2, team 1 home) is top-right.
    expect(team0[0].topPct).toBeGreaterThan(50);
    expect(team0[2].topPct).toBeLessThan(50);

    // Team 1 (flipped 180 deg): North Flag (2, your home) moves to bottom-left; Flag One (0) moves to top-right.
    const team1 = conquestIslandPositions(spots, true);
    expect(team1[2].topPct).toBeGreaterThan(50);
    expect(team1[2].leftPct).toBeLessThan(50);
    expect(team1[0].topPct).toBeLessThan(50);
    expect(team1[0].leftPct).toBeGreaterThan(50);
  });

  it("clamps carrier chips to the safe rect, hides close forward carriers, and nudges overlapping chips", () => {
    const rect = { left: 64, top: 130, right: 748, bottom: 279 };
    // Directly ahead and close -> hidden.
    expect(clampCarrierChip(0.1, 30, rect)).toBeNull();
    // Directly ahead but far (>= 60m) -> shown on top edge of safe rect.
    const farAhead = clampCarrierChip(0, 80, rect);
    expect(farAhead).not.toBeNull();
    expect(farAhead!.y).toBeCloseTo(rect.top, 4);
    expect(farAhead!.horizontalEdge).toBe(true);

    // Directly behind -> bottom edge of safe rect.
    const behind = clampCarrierChip(Math.PI, 20, rect);
    expect(behind).not.toBeNull();
    expect(behind!.y).toBeCloseTo(rect.bottom, 4);

    // Overlapping enemy chip on top edge gets nudged away from ally chip.
    const ally = clampCarrierChip(0.05, 90, rect)!;
    const enemy = clampCarrierChip(0.06, 95, rect, ally)!;
    expect(rectsOverlap(chipBounds(ally), chipBounds(enemy))).toBe(false);
    expect(rectsOverlap(chipBounds(ally, CARRIER_CHIP_CONFIG.chipGap), chipBounds(enemy))).toBe(false);
    expect(enemy.x).toBeGreaterThanOrEqual(rect.left);
    expect(enemy.x).toBeLessThanOrEqual(rect.right);
  });

  it("keeps ally and enemy carrier chips clear of each other and thumb buttons across 24 bearings and all layouts", () => {
    const viewports: Array<[number, number]> = [
      [812, 375],
      [1100, 620],
    ];
    const layouts = [
      { special: true, tower: false },
      { special: true, tower: true },
      { big: true, special: true, tower: true },
      { left: true, special: true, tower: true },
      { big: true, left: true, special: true, tower: true },
      { medic: true, dive: true, special: true, tower: false },
    ];
    for (const [w, h] of viewports) {
      const rect = { left: 64, top: 130, right: w - 64, bottom: h - 96 };
      for (const layout of layouts) {
        const buttons = buttonExclusionRects(w, h, layout);
        for (let k = 0; k < 24; k++) {
          const bearing = (k / 24) * Math.PI * 2;
          const ally = clampCarrierChip(bearing, 120, rect, null, buttons);
          const enemy = clampCarrierChip(bearing + 0.5, 120, rect, ally, buttons);
          expect(ally).not.toBeNull();
          expect(enemy).not.toBeNull();
          const allyBox = chipBounds(ally!);
          const enemyBox = chipBounds(enemy!);
          expect(rectsOverlap(allyBox, enemyBox)).toBe(false);
          for (const btn of buttons) {
            expect(rectsOverlap(allyBox, btn)).toBe(false);
            expect(rectsOverlap(enemyBox, btn)).toBe(false);
          }
        }
      }
    }
  });
});
