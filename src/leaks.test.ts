/**
 * GPU memory: three.js only frees a shape, picture or shadow map on the graphics chip when it's disposed, and a
 * phone that runs out closes the page. These pin the paths that used to leave one behind each time they ran.
 * main.ts and world.ts can't run here (they need a page and a renderer), so those are checked in their source,
 * as startup-order.test.ts does.
 */
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { buildCrater, toon } from "./models";
import mainSource from "./main.ts?raw";
import worldSource from "./world.ts?raw";

/** The body of the first `{ ... }` block that starts at or after `from` in `text`. */
function blockAfter(text: string, from: string): string {
  const at = text.indexOf(from);
  expect(at, `"${from}" not found`).toBeGreaterThanOrEqual(0);
  const open = text.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error(`unclosed block after "${from}"`);
}

describe("GPU memory", () => {
  it("frees a crater's own shapes and materials, but not the shared rim color", () => {
    const crater = buildCrater(3);
    const disposed = new Set<unknown>();
    const own: Array<THREE.BufferGeometry | THREE.Material> = [];
    crater.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      own.push(m.geometry);
      if (m.material !== toon("#493d3f")) own.push(m.material as THREE.Material);
    });
    for (const r of [...own, toon("#493d3f")]) r.addEventListener("dispose", () => disposed.add(r));
    crater.dispose();
    expect(own.length).toBe(5);
    for (const r of own) expect(disposed.has(r), r.type).toBe(true);
    expect(disposed.has(toon("#493d3f"))).toBe(false);
  });

  it("frees the things that come and go mid match when they go", () => {
    // Each of these builds shapes of its own (Glide Fish escorts are copies sharing their kind's shapes, so not them).
    for (const views of ["respawnViews", "towerViews", "craterViews", "healFlagViews", "healPickupViews"]) {
      const loop = blockAfter(mainSource, `of ${views}) {\n    if (`);
      expect(loop, views).toMatch(/freeUnused\(|\.dispose\(\)/);
    }
  });

  it("frees your last animal when you pick another, and the lineup's animals when it comes down", () => {
    expect(blockAfter(mainSource, "function swapAnimal(")).toMatch(/swapPlayerView\(/);
    expect(blockAfter(mainSource, "function endPodium(")).toMatch(/freeUnused\(/);
  });

  it("frees the sun's shadow map and the reflection bake's sky with the island", () => {
    expect(blockAfter(worldSource, "    dispose() {\n      scene.remove(group);")).toMatch(/\bsun\.dispose\(\)/);
    expect(blockAfter(worldSource, "function richLiquid(")).toMatch(/dome\.geometry\.dispose\(\)/);
  });
});
