/**
 * The cover behind a teammate's raised Mammoth blade, marked on the ground so it's plain where to get to: a soft
 * team-blue patch with a bright rim and chevrons pointing in at the wall, laid over the ground behind the blade. It
 * pops up with a little overshoot when the blade goes up, shrinks away when it comes down, and glows brighter while
 * you're in it. Only your own team's cover shows (it's a teammate's cue, not a giveaway to rivals).
 *
 * Each patch is a small grid that drapes over the ground (its corners follow the slopes), drawn as a decal so it
 * never flickers into the ground under it. Unlit, so it takes the scene's light (`light`) to dim at night.
 */
import * as THREE from "three";
import { decal, DECAL_LIFT } from "./decal";
import { worldTexture } from "./texfilter";

/** Grid points across and deep in each patch. */
const NX = 9;
const NZ = 6;
/** Most patches that show at once. */
const MAX_PADS = 4;

/** A raised blade's cover to mark: where the dozer stands, which way it faces, and how its cover lies (see sim). */
export interface CoverSpot {
  id: number;
  x: number;
  z: number;
  heading: number;
  /** Wall line ahead of the dozer, half the cover's width, and its depth behind the wall (m). */
  ahead: number;
  half: number;
  deep: number;
  /** You're in this one. */
  mine: boolean;
}

/** The patch's look: a faint fill, a soft bright rim, and three chevrons pointing at the wall (v = 1 at the wall). */
function padTexture(): THREE.DataTexture {
  const w = 128;
  const h = 96;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      // Distance in from the nearest edge, in texture units, with rounded corners.
      const ex = Math.min(u, 1 - u) * (w / h);
      const ey = Math.min(v, 1 - v);
      const r = 0.12;
      const cx = Math.max(0, r - ex);
      const cy = Math.max(0, r - ey);
      const edge = cx > 0 && cy > 0 ? r - Math.hypot(cx, cy) : Math.min(ex, ey);
      let a = 0;
      if (edge > 0) {
        // Rim: a bright band just inside the edge, soft both sides.
        const rim = Math.exp(-(((edge - 0.035) / 0.022) ** 2));
        // Fill: faint, a touch stronger toward the wall end.
        const fill = 0.16 + 0.12 * v;
        // Chevrons: point toward v = 1 (the wall), three of them down the middle.
        const sx = Math.abs(u - 0.5) * (w / h);
        let chev = 0;
        for (const c of [0.3, 0.52, 0.74]) {
          const d = v - (c - sx * 0.55);
          chev = Math.max(chev, sx < 0.32 ? Math.exp(-((d / 0.03) ** 2)) * (1 - sx / 0.32) : 0);
        }
        a = Math.min(1, Math.max(fill, rim * 0.95, chev * 0.7));
        // Soften right at the edge.
        a *= Math.min(1, edge / 0.012);
      }
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.needsUpdate = true;
  return worldTexture(tex);
}

interface Pad {
  id: number;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  /** How far it's popped up (0 to a touch over 1), its spring speed, and whether its blade is still up. */
  k: number;
  kv: number;
  up: boolean;
  glow: number;
  /** Last place it was laid (kept as it shrinks away after the blade drops). */
  spot: CoverSpot;
}

export class CoverPads {
  /** The scene's light on pale matte things (World.light), so the patches dim at night. */
  readonly light = new THREE.Color(1, 1, 1);
  private readonly tex = padTexture();
  private readonly color = new THREE.Color("#3d8bff");
  private readonly pads: Pad[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  /** The materials, for shader warm-up. */
  get materials(): THREE.Material[] {
    if (!this.pads.length) this.make(-1);
    return this.pads.map((p) => p.mat);
  }

  private make(id: number): Pad {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(NX * NZ * 3);
    const uv = new Float32Array(NX * NZ * 2);
    const idx: number[] = [];
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        uv[(j * NX + i) * 2] = i / (NX - 1);
        uv[(j * NX + i) * 2 + 1] = j / (NZ - 1);
        if (i < NX - 1 && j < NZ - 1) {
          const a = j * NX + i;
          idx.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1);
        }
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = decal(new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: this.color.clone() }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    // Over the ground and its other marks, under the animals' see-through bits.
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    const pad: Pad = { id, mesh, geo, mat, k: 0, kv: 0, up: false, glow: 0, spot: { id, x: 0, z: 0, heading: 0, ahead: 0, half: 0, deep: 0, mine: false } };
    this.pads.push(pad);
    return pad;
  }

  /** Lay this frame's patches for `spots` over ground of height `ground(x, z)`, `dt` seconds on. */
  update(spots: readonly CoverSpot[], ground: (x: number, z: number) => number, dt: number): void {
    for (const p of this.pads) p.up = false;
    for (const s of spots.slice(0, MAX_PADS)) {
      let pad = this.pads.find((p) => p.id === s.id);
      if (!pad) pad = this.pads.find((p) => !p.mesh.visible && p.k <= 0.01) ?? (this.pads.length < MAX_PADS ? this.make(s.id) : undefined);
      if (!pad) continue;
      if (pad.id !== s.id) {
        pad.id = s.id;
        pad.k = pad.kv = 0;
      }
      pad.up = true;
      pad.spot = s;
    }
    const step = Math.min(dt, 1 / 20);
    for (const pad of this.pads) {
      // Pops up stiff with an overshoot; folds away softer.
      const want = pad.up ? 1 : 0;
      const stiff = pad.up ? 220 : 120;
      const damp = pad.up ? 13 : 22;
      pad.kv += (stiff * (want - pad.k) - damp * pad.kv) * step;
      pad.k = Math.max(0, Math.min(1.15, pad.k + pad.kv * step));
      pad.glow += ((pad.up && pad.spot.mine ? 1 : 0) - pad.glow) * Math.min(1, dt * 8);
      if (!pad.up && pad.k < 0.02) {
        pad.mesh.visible = false;
        pad.k = pad.kv = 0;
        continue;
      }
      pad.mesh.visible = true;
      this.lay(pad, ground);
      const bright = 0.75 + 0.5 * pad.glow;
      pad.mat.color.copy(this.color).multiply(this.light).multiplyScalar(bright);
      pad.mat.opacity = Math.min(1, Math.max(0, pad.k)) * (0.8 + 0.2 * pad.glow);
    }
  }

  /** Drape `pad`'s grid over the ground behind its wall, grown out by its pop. */
  private lay(pad: Pad, ground: (x: number, z: number) => number): void {
    const s = pad.spot;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    // It grows out from the wall backward and sideways from the middle.
    const k = Math.max(0.05, pad.k);
    const half = s.half * (0.55 + 0.45 * k);
    const deep = s.deep * k;
    const pos = pad.geo.getAttribute("position") as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let j = 0; j < NZ; j++) {
      // v = 1 at the wall, 0 at the back.
      const a = s.ahead - deep * (1 - j / (NZ - 1));
      for (let i = 0; i < NX; i++) {
        const side = -half + (2 * half * i) / (NX - 1);
        const x = s.x + fx * a + fz * side;
        const z = s.z + fz * a - fx * side;
        const o = (j * NX + i) * 3;
        arr[o] = x;
        arr[o + 1] = Math.max(0, ground(x, z)) + DECAL_LIFT * 4;
        arr[o + 2] = z;
      }
    }
    pos.needsUpdate = true;
  }
}
