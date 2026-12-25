/**
 * Photo mode, from the pause menu: the match holds still, the HUD steps aside,
 * and you drag to swing the camera round your animal, pinch or scroll to come
 * closer, pick a filter and snap. The shot is saved or shared through the
 * phone's share sheet, with a small game name in the corner.
 */
import * as THREE from "three";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { GAME_NAME } from "./brand";
import { navigable } from "./nav";
import { blobToBase64, photoSaveKind } from "./photo-save";
import { APP } from "./portal";

export const FILTERS = [
  { name: "NONE", css: "none" },
  { name: "WARM", css: "sepia(.28) saturate(1.3) brightness(1.03)" },
  { name: "DREAMY", css: "saturate(1.45) brightness(1.07) contrast(.9)" },
  { name: "MONO", css: "grayscale(1) contrast(1.12)" },
] as const;

const CSS = `
.fc-photo{position:absolute;inset:0;pointer-events:auto;touch-action:none}
.fc-photo .bar{position:absolute;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:8px}
.fc-photo .bar div{padding:10px 16px;border-radius:999px;background:rgba(255,250,240,.94);font-weight:900;font-size:13px;box-shadow:0 3px 0 rgba(43,35,64,.22);cursor:pointer;color:#2b2340}
.fc-photo .bar .snap{background:#ffd166}
.fc-photo .tip{position:absolute;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);padding:6px 12px;border-radius:999px;background:rgba(43,35,64,.5);color:#fff;font-weight:800;font-size:12px}
.fc-photo .flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .35s}
.fc-photo .flash.on{opacity:.85;transition:none}
`;
let styled = false;

export interface PhotoMode {
  /** The overlay element, to keep showing while the HUD hides (see Hud.hold). */
  readonly el: HTMLElement;
  /** Put the camera where photo mode has it, round `target`. */
  place(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void;
  /** After each render: takes the shot if one was asked for. */
  afterRender(canvas: HTMLCanvasElement): void;
  close(): void;
}

/** Start photo mode over `root`, the camera starting from where it is now. */
export function openPhoto(root: HTMLElement, canvas: HTMLCanvasElement, from: THREE.Camera, target: THREE.Vector3, onClose: () => void): PhotoMode {
  if (!styled) {
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    styled = true;
  }
  const off = from.position.clone().sub(target);
  let yaw = Math.atan2(off.x, off.z);
  let pitch = Math.asin(THREE.MathUtils.clamp(off.y / Math.max(0.001, off.length()), -1, 1));
  let dist = THREE.MathUtils.clamp(off.length(), 2.5, 30);
  let filter = 0;
  let want = false;

  const ui = document.createElement("div");
  ui.className = "fc-photo";
  root.appendChild(ui);
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.textContent = "Drag to turn · pinch or scroll to zoom";
  ui.appendChild(tip);
  const flash = document.createElement("div");
  flash.className = "flash";
  ui.appendChild(flash);
  const bar = document.createElement("div");
  bar.className = "bar";
  ui.appendChild(bar);
  const btn = (text: string, cls: string, fn: () => void) => {
    const b = navigable(document.createElement("div"), { back: text === "DONE" || text === "CLOSE" || text === "✕" });
    b.textContent = text;
    b.className = cls;
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      fn();
    });
    bar.appendChild(b);
    return b;
  };
  const filterBtn = btn(`FILTER: ${FILTERS[0].name}`, "", () => {
    filter = (filter + 1) % FILTERS.length;
    filterBtn.textContent = `FILTER: ${FILTERS[filter].name}`;
    canvas.style.filter = FILTERS[filter].css === "none" ? "" : FILTERS[filter].css;
  });
  btn("SNAP", "snap", () => (want = true));
  btn("DONE", "", () => api.close());

  // Drag to orbit, two fingers or the wheel to zoom.
  // Every finger that lands here is photo mode's alone: it must not reach the
  // steering stick under the HUD, which would take the finger over (pointer
  // capture), so that lifting it never got back here and photo mode thought it
  // was still down, after which dragging and pinching did nothing.
  const touches = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  ui.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    // A first finger starts afresh, whatever was missed before it.
    if (e.isPrimary) touches.clear();
    try {
      ui.setPointerCapture(e.pointerId);
    } catch {
      // Already let go of; it's still followed below.
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = 0;
    tip.style.display = "none";
  });
  ui.addEventListener("pointermove", (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    if (touches.size === 1) {
      yaw -= (e.clientX - t.x) * 0.008;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - t.y) * 0.006, -0.15, 1.35);
    }
    t.x = e.clientX;
    t.y = e.clientY;
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch && d > 0) dist = THREE.MathUtils.clamp(dist * (pinch / d), 2.5, 30);
      pinch = d;
    }
  });
  // Heard on the whole page, so a finger lifted anywhere is always let go of.
  const up = (e: PointerEvent) => {
    if (!touches.delete(e.pointerId)) return;
    pinch = 0;
  };
  const ends = ["pointerup", "pointercancel"] as const;
  for (const kind of ends) window.addEventListener(kind, up, true);
  ui.addEventListener("lostpointercapture", up);
  // Safari zooms the whole page on a pinch unless told not to.
  const noZoom = (e: Event) => e.preventDefault();
  for (const kind of ["gesturestart", "gesturechange"]) ui.addEventListener(kind, noZoom);
  ui.addEventListener("wheel", (e) => {
    e.preventDefault();
    dist = THREE.MathUtils.clamp(dist * Math.exp(e.deltaY * 0.001), 2.5, 30);
  });

  function save(blob: Blob): void {
    const name = `${GAME_NAME.replace(/\s+/g, "-").toLowerCase()}-photo.png`;
    const file = new File([blob], name, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    const kind = photoSaveKind(APP, !!nav.canShare?.({ files: [file] }));
    if (kind === "native") {
      void saveNative(blob, name);
      return;
    }
    if (kind === "web-share") {
      nav.share({ files: [file], title: GAME_NAME }).catch(() => undefined);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function saveNative(blob: Blob, name: string): Promise<void> {
    try {
      const written = await Filesystem.writeFile({
        path: name,
        data: await blobToBase64(blob),
        directory: Directory.Cache,
      });
      await Share.share({ title: GAME_NAME, files: [written.uri] });
    } catch {
      // The share sheet was closed, or native storage refused: the snap still flashed.
    }
  }

  const api: PhotoMode = {
    el: ui,
    place(camera, target) {
      const y = target.y + 0.6;
      camera.position.set(
        target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        y + Math.sin(pitch) * dist,
        target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
      );
      camera.lookAt(target.x, y, target.z);
    },
    afterRender(src) {
      if (!want) return;
      want = false;
      // Read the frame just drawn (it's only kept until the page shows it), with
      // the filter and a small name in the corner.
      const out = document.createElement("canvas");
      out.width = src.width;
      out.height = src.height;
      const ctx = out.getContext("2d");
      if (!ctx) return;
      ctx.filter = FILTERS[filter].css;
      ctx.drawImage(src, 0, 0);
      ctx.filter = "none";
      const px = Math.max(14, Math.round(out.height * 0.035));
      ctx.font = `900 ${px}px system-ui, sans-serif`;
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.shadowColor = "rgba(43,35,64,.5)";
      ctx.shadowBlur = px * 0.3;
      ctx.fillText(GAME_NAME.toUpperCase(), out.width - px, out.height - px);
      flash.classList.add("on");
      window.setTimeout(() => flash.classList.remove("on"), 60);
      out.toBlob((b) => b && save(b), "image/png");
    },
    close() {
      for (const kind of ends) window.removeEventListener(kind, up, true);
      canvas.style.filter = "";
      ui.remove();
      onClose();
    },
  };
  return api;
}
