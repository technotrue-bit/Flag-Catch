import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { MISSILE_COLORS, MISSILE_LOOK, bendSprite, buildMissileRig, missileBlink, missileGrow, missileSide, streakLength, updateMissile } from "./missilelook";
import { TEAMS } from "./palette";

describe("missiles: whose they look like", () => {
  it("paints yours in your team's color and theirs in the other team's", () => {
    expect(missileSide(0, 5, 0, 3)).toBe("ours");
    expect(missileSide(1, 5, 0, 3)).toBe("theirs");
    expect(MISSILE_COLORS.ours.body).toBe(TEAMS[0].color);
    expect(MISSILE_COLORS.theirs.body).toBe(TEAMS[1].color);
    // The one after you leaves smoke of its own color, not the enemy team's.
    expect(new Set([MISSILE_COLORS.ours.trail, MISSILE_COLORS.theirs.trail, MISSILE_COLORS.me.trail]).size).toBe(3);
  });

  it("marks an enemy missile chasing you apart from the rest", () => {
    expect(missileSide(1, 3, 0, 3)).toBe("me");
    // Your own team's missile never reads as one after you, nor one fired straight.
    expect(missileSide(0, 3, 0, 3)).toBe("ours");
    expect(missileSide(1, -2, 0, 3)).toBe("theirs");
  });

  it("blinks a missile after you between two colors", () => {
    const seen = new Set<boolean>();
    for (let t = 0; t < 1; t += 0.01) seen.add(missileBlink(t));
    expect(seen.size).toBe(2);
  });
});

describe("missiles: never too small to see", () => {
  const phone = { fov: 60, px: 390 };

  it("draws a near missile at its own size", () => {
    expect(missileGrow(10, phone.fov, phone.px, 1.1)).toBe(1);
  });

  it("grows a far one so it stays at least the minimum on screen", () => {
    const d = 90;
    const grow = missileGrow(d, phone.fov, phone.px, 1.1);
    expect(grow).toBeGreaterThan(1);
    const perMeter = phone.px / (2 * d * Math.tan(Math.PI / 6));
    expect(1.1 * grow * perMeter).toBeCloseTo(MISSILE_LOOK.minPx, 5);
  });

  it("caps how much it grows, and grows a smaller view's missiles more", () => {
    expect(missileGrow(5000, phone.fov, phone.px, 1.1)).toBe(MISSILE_LOOK.maxGrow);
    expect(missileGrow(80, 60, 390, 1.1)).toBeGreaterThan(missileGrow(80, 60, 900, 1.1));
  });

  it("is safe with nothing to go on", () => {
    expect(missileGrow(0, 60, 390, 1.1)).toBe(1);
    expect(missileGrow(30, 60, 0, 1.1)).toBe(1);
    expect(missileGrow(NaN, 60, 390, 1.1)).toBe(1);
  });

  it("streaks longer the faster it flies, within bounds", () => {
    expect(streakLength(0)).toBe(MISSILE_LOOK.streakMin);
    expect(streakLength(34)).toBeGreaterThan(streakLength(24));
    expect(streakLength(1000)).toBe(MISSILE_LOOK.streakMax);
  });
});

describe("missiles: the rig", () => {
  const geo = new THREE.ConeGeometry(0.3, 1.1, 4);
  geo.rotateX(Math.PI / 2);

  it("shares paint between missiles of a side and keeps the sides apart", () => {
    const a = buildMissileRig(geo, 1.1, "theirs", 1, false);
    const b = buildMissileRig(geo, 1.1, "theirs", 1, true);
    const c = buildMissileRig(geo, 1.1, "ours", 1, false);
    expect(a.body.material).toBe(b.body.material);
    expect(a.body.material).not.toBe(c.body.material);
    expect(a.glow.material).not.toBe(c.glow.material);
  });

  it("flies nose first, streak trailing behind, grown as asked", () => {
    const rig = buildMissileRig(geo, 1.1, "me", 0.5, false);
    updateMissile(rig, 10, 5, 0, 30, 0, 0, 2, 0, 1 / 60);
    rig.root.updateMatrixWorld(true);
    expect(rig.root.scale.x).toBeCloseTo(1);
    const nose = new THREE.Vector3(0, 0, 1).applyMatrix4(rig.root.matrixWorld);
    expect(nose.x).toBeGreaterThan(10);
    const streakEnd = new THREE.Vector3(0, 0, -1).applyMatrix4(rig.streak.matrixWorld);
    expect(streakEnd.x).toBeLessThan(10);
    expect(rig.len).toBeCloseTo(0.55);
  });
});

describe("missile glow on the globe", () => {
  it("dips with the world: three.js's sprite shader still has the step we patch", () => {
    const out = bendSprite(THREE.ShaderLib.sprite.vertexShader);
    expect(out).toContain("globeD");
    expect(() => bendSprite("void main() {}")).toThrow();
  });
});
