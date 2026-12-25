import * as THREE from "three";
import { NEMESIS_COLORS, NEMESIS_POOL_MAX } from "./nemesis";

let cachedBadgeTex: THREE.CanvasTexture | null = null;

/**
 * Builds and caches ONE 128x128 CanvasTexture for the glowing crosshair-crown Nemesis badge.
 * High-contrast crimson reticle + golden arcade crown with thick dark ink outline for instant
 * mid-range readability on both desktop (1280x800) and upright mobile (375x812).
 */
export function getNemesisBadgeTexture(): THREE.CanvasTexture | null {
  if (cachedBadgeTex) return cachedBadgeTex;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = 64;
  const cy = 64;

  // 1. Soft crimson-gold outer glow halo so the silhouette pops against sky, snow, sand, and water.
  const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 62);
  glow.addColorStop(0, "rgba(255, 209, 102, 0.55)");
  glow.addColorStop(0.55, "rgba(255, 46, 76, 0.50)");
  glow.addColorStop(1, "rgba(255, 46, 76, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fill();

  // 2. Dark circular backing medallion for crisp contrast.
  ctx.fillStyle = "rgba(20, 12, 28, 0.88)";
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();

  // 3. Crosshair reticle ring (dark ink outline + fiery crimson ring).
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = NEMESIS_COLORS.ink;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 41, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = NEMESIS_COLORS.crimson;
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 41, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = NEMESIS_COLORS.crimsonLight;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 38.5, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.stroke();

  // 4. Four bold cardinal crosshair ticks protruding from the ring.
  const tickDirs: readonly [number, number][] = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  for (const [dx, dy] of tickDirs) {
    const x0 = cx + dx * 33;
    const y0 = cy + dy * 33;
    const x1 = cx + dx * 55;
    const y1 = cy + dy * 55;
    ctx.strokeStyle = NEMESIS_COLORS.ink;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = NEMESIS_COLORS.crimson;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // 5. Centered 3-point toy-arcade golden crown silhouette with dark ink outline.
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy + 17);
  ctx.lineTo(cx - 28, cy - 11);
  ctx.lineTo(cx - 11, cy + 1);
  ctx.lineTo(cx, cy - 22);
  ctx.lineTo(cx + 11, cy + 1);
  ctx.lineTo(cx + 28, cy - 11);
  ctx.lineTo(cx + 24, cy + 17);
  ctx.closePath();

  ctx.strokeStyle = NEMESIS_COLORS.ink;
  ctx.lineWidth = 8.5;
  ctx.stroke();

  const crownGrad = ctx.createLinearGradient(cx, cy - 22, cx, cy + 18);
  crownGrad.addColorStop(0, NEMESIS_COLORS.highlight);
  crownGrad.addColorStop(0.45, NEMESIS_COLORS.gold);
  crownGrad.addColorStop(1, "#f29c1f");
  ctx.fillStyle = crownGrad;
  ctx.fill();

  // Crown base band
  ctx.fillStyle = "#e08416";
  ctx.fillRect(cx - 22, cy + 10, 44, 6);
  ctx.strokeStyle = NEMESIS_COLORS.ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(cx - 22, cy + 10, 44, 6);

  // Center crimson ruby diamond gem
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx + 6.5, cy + 3);
  ctx.lineTo(cx, cy + 10);
  ctx.lineTo(cx - 6.5, cy + 3);
  ctx.closePath();
  ctx.fillStyle = NEMESIS_COLORS.crimson;
  ctx.fill();
  ctx.strokeStyle = NEMESIS_COLORS.ink;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Bright pearls on the three crown points
  const tips: readonly [number, number][] = [
    [cx - 28, cy - 12],
    [cx, cy - 23],
    [cx + 28, cy - 12],
  ];
  for (const [tx, ty] of tips) {
    ctx.beginPath();
    ctx.arc(tx, ty, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = NEMESIS_COLORS.highlight;
    ctx.fill();
    ctx.strokeStyle = NEMESIS_COLORS.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedBadgeTex = tex;
  return tex;
}

/**
 * Pre-allocated world-space sprite pool for active Nemesis badges.
 * Shares ONE cached CanvasTexture and ONE SpriteMaterial across all pooled sprites:
 * zero per-frame allocations, O(active Nemeses) updates even in 128v128 Conquest.
 */
export class NemesisBadgePool {
  private readonly sprites: THREE.Sprite[] = [];
  private material: THREE.SpriteMaterial | null = null;
  private used = 0;
  private attached = false;

  constructor(private readonly maxSprites = NEMESIS_POOL_MAX) {}

  ensure(scene: THREE.Scene): void {
    if (this.attached) return;
    const tex = getNemesisBadgeTexture();
    if (!tex) return;
    this.material = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      sizeAttenuation: true,
    });
    for (let i = 0; i < this.maxSprites; i++) {
      const sp = new THREE.Sprite(this.material);
      sp.center.set(0.5, 0);
      sp.renderOrder = 12;
      sp.visible = false;
      scene.add(sp);
      this.sprites.push(sp);
    }
    this.attached = true;
  }

  beginFrame(): void {
    this.used = 0;
  }

  place(x: number, y: number, z: number, size: number): void {
    if (this.used >= this.sprites.length) return;
    const sp = this.sprites[this.used++];
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    sp.visible = true;
  }

  endFrame(): void {
    for (let i = this.used; i < this.sprites.length; i++) {
      this.sprites[i].visible = false;
    }
  }

  hideAll(): void {
    this.used = 0;
    for (let i = 0; i < this.sprites.length; i++) {
      this.sprites[i].visible = false;
    }
  }
}
