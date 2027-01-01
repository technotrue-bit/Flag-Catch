/** Photographs one animal for the menus (see portraits.ts): head and shoulders, three quarters on, on a clear background. */
import * as THREE from "three";
import { buildAnimal } from "./critters";

const SIZE = 224;
/** Linear light (0 to 255) to the screen's sRGB. */
const TO_SRGB = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
});

export function shootPortrait(renderer: THREE.WebGLRenderer, id: string, team: string): string {
  const px = new Uint8Array(SIZE * SIZE * 4);
  pose(renderer, id, team, (target) => renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, px));
  return develop(px);
}

/** The same, read back when the graphics chip gets to it rather than stopping the page to wait: for taking them ahead of time. */
export async function shootPortraitLater(renderer: THREE.WebGLRenderer, id: string, team: string): Promise<string> {
  const px = new Uint8Array(SIZE * SIZE * 4);
  await pose(renderer, id, team, (target) => renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, px));
  return develop(px);
}

/** Draws the animal and has `read` read it back. */
function pose<T>(renderer: THREE.WebGLRenderer, id: string, team: string, read: (target: THREE.WebGLRenderTarget) => T): T {
  const rig = buildAnimal(id, team);
  if (rig.fur) rig.fur.visible = false;
  const scene = new THREE.Scene();
  scene.add(rig.root, new THREE.HemisphereLight("#dcecff", "#e8d6b8", 1.9));
  const key = new THREE.DirectionalLight("#fff0d2", 2.3);
  key.position.set(-2, 3, 4);
  const rim = new THREE.DirectionalLight("#bfe0ff", 1.1);
  rim.position.set(3, 2, -3);
  scene.add(key, rim);
  rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.head);
  const at = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // The head fills most of the picture, with a little of its shoulders and ride under it.
  const reach = Math.max(0.55, Math.min(1.25, Math.max(size.x, size.y) * 0.62));
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  const dist = reach / Math.tan((13 * Math.PI) / 180);
  cam.position.set(at.x + Math.sin(0.42) * dist, at.y + dist * 0.1, at.z + Math.cos(0.42) * dist);
  cam.lookAt(at.x, at.y - reach * 0.12, at.z);

  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const before = renderer.getRenderTarget();
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    return read(target);
  } finally {
    renderer.setRenderTarget(before);
    renderer.setClearColor(clear, alpha);
    target.dispose();
  }
}

/** The picture's rows, as the renderer gives them, to an image the menus can show. */
function develop(px: Uint8Array): string {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  // (Kept off the graphics chip, so making the picture of it needn't wait for one.)
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    // The renderer's rows run bottom up.
    let from = (SIZE - 1 - y) * SIZE * 4;
    let to = y * SIZE * 4;
    for (let x = 0; x < SIZE; x++, from += 4, to += 4) {
      const a = px[from + 3];
      if (!a) continue;
      // Soft edges come out mixed with the empty black behind: take that back out.
      const k = 255 / a;
      for (let i = 0; i < 3; i++) img.data[to + i] = TO_SRGB[Math.min(255, Math.round(px[from + i] * k))];
      img.data[to + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}
