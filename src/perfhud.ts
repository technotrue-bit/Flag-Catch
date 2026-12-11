/**
 * The performance overlay, opened with `?perf` on the game's link: frames a
 * second and a graph of frame times, the slowest frames, hitches, draw calls
 * and triangles, the sharpness the game is drawn at, and what's holding the
 * frame rate back, and how long each part of a frame takes (input, update,
 * physics, render) against the 16.67 ms a frame has at 60. Its Overdraw button shows how many layers are drawn over
 * each pixel (dark: once; bright: many), which is what costs phones most:
 * solid things count where they're in front (the GPU skips what's hidden
 * behind them cheaply), see-through things count everywhere they cover.
 *
 * For testing on a phone; players never see it.
 */
import * as THREE from "three";
import { FrameStats, HeatWatch, PHASES, PhaseClock, boundBy } from "./perf";

/** Times the GPU's share of each frame, where the browser allows it (most desktops; few phones). */
class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private gl: WebGL2RenderingContext | null;
  private waiting: WebGLQuery[] = [];
  private spare: WebGLQuery[] = [];
  private running: WebGLQuery | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext();
    this.gl = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext ? gl : null;
    this.ext = this.gl ? this.gl.getExtension("EXT_disjoint_timer_query_webgl2") : null;
  }

  get works(): boolean {
    return !!this.ext;
  }

  begin(): void {
    const gl = this.gl;
    if (!gl || !this.ext || this.running || this.waiting.length > 4) return;
    const q = this.spare.pop() ?? gl.createQuery();
    if (!q) return;
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.running = q;
  }

  end(): void {
    const gl = this.gl;
    if (!gl || !this.ext || !this.running) return;
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.waiting.push(this.running);
    this.running = null;
  }

  /** Results that have come back since last time, in ms. */
  poll(out: (ms: number) => void): void {
    const gl = this.gl;
    if (!gl || !this.ext) return;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.waiting.length) {
      const q = this.waiting[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      this.waiting.shift();
      this.spare.push(q);
      if (!disjoint) out(ns / 1e6);
    }
  }
}

export interface PerfFrame {
  /** Time since the last drawn frame, and the processor's share of this one, in ms. */
  gap: number;
  cpu: number;
  /** In a match (shaders built from now on are counted as built mid-match). */
  playing: boolean;
  /** The pixel ratio the game is drawn at, the screen's refresh (ms) and the frame rate aimed for. */
  sharpness: number;
  refresh: number;
  target: number;
}

export interface PerfHud {
  /** Times the parts of each frame: the game laps it as each part finishes (see PhaseClock). */
  readonly phases: PhaseClock;
  /** Show how many layers cover each pixel instead of the game. */
  readonly overdraw: boolean;
  beforeRender(): void;
  afterRender(f: PerfFrame): void;
  drawOverdraw(scene: THREE.Scene, camera: THREE.Camera): void;
}

export function createPerfHud(renderer: THREE.WebGLRenderer): PerfHud {
  const stats = new FrameStats();
  const heat = new HeatWatch();
  const gpu = new GpuTimer(renderer);
  const phases = new PhaseClock();
  renderer.info.autoReset = false;

  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;left:calc(env(safe-area-inset-left,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 84px);z-index:100000;" +
    "background:rgba(0,0,0,.62);color:#fff;font:11px/1.35 ui-monospace,Menlo,monospace;padding:4px 6px;border-radius:6px;" +
    "pointer-events:none;white-space:pre;text-shadow:0 1px 0 #000";
  const graph = document.createElement("canvas");
  const GW = 200;
  const GH = 40;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  graph.width = GW * dpr;
  graph.height = GH * dpr;
  graph.style.cssText = `display:block;width:${GW}px;height:${GH}px`;
  const g = graph.getContext("2d");
  const text = document.createElement("div");
  const button = document.createElement("button");
  button.textContent = "Overdraw";
  button.style.cssText = "pointer-events:auto;margin-top:3px;font:inherit;padding:2px 8px;border-radius:4px;border:0;background:#ffd166;color:#000";
  let overdraw = false;
  // On press, and kept from the game's touch controls underneath.
  button.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    overdraw = !overdraw;
    button.textContent = overdraw ? "Back to game" : "Overdraw";
  });
  for (const kind of ["pointerup", "touchstart", "touchend", "click"]) button.addEventListener(kind, (e) => e.stopPropagation());
  box.append(graph, text, button);
  document.body.appendChild(box);

  // Each layer drawn adds a little warm light: dark red is once, orange a few, white many.
  const layerColor = new THREE.Color(0.16, 0.08, 0.03);
  const common = { color: layerColor, blending: THREE.AdditiveBlending, fog: false } as const;
  // Solid things stay in the solid pass (drawn front to back, hiding what's behind);
  // see-through ones are drawn over everything in front of the solid.
  const solidMesh = new THREE.MeshBasicMaterial({ ...common, transparent: false, depthWrite: true });
  const clearMesh = new THREE.MeshBasicMaterial({ ...common, transparent: true, depthWrite: false });
  const lineMat = new THREE.LineBasicMaterial({ ...common, transparent: true, depthWrite: false });
  const layerOf = new WeakMap<THREE.Material, THREE.Material>();
  function layerFor(o: THREE.Object3D, m: THREE.Material): THREE.Material {
    let l = layerOf.get(m);
    if (l) return l;
    if ((o as THREE.Sprite).isSprite) {
      l = new THREE.SpriteMaterial({ ...common, map: (m as THREE.SpriteMaterial).map, transparent: true, depthWrite: false, depthTest: m.depthTest, sizeAttenuation: (m as THREE.SpriteMaterial).sizeAttenuation });
    } else if ((o as THREE.Points).isPoints) {
      const pm = m as THREE.PointsMaterial;
      l = new THREE.PointsMaterial({ ...common, map: pm.map ?? null, size: pm.size ?? 1, sizeAttenuation: pm.sizeAttenuation ?? true, transparent: true, depthWrite: false });
    } else if ((o as THREE.Line).isLine) l = lineMat;
    else {
      const solid = !m.transparent && m.blending === THREE.NormalBlending;
      l = solid ? solidMesh : clearMesh;
      // One-sided things stay one-sided, so the backs of solid shapes don't count.
      if (m.side !== THREE.FrontSide) {
        l = (solid ? solidMesh : clearMesh).clone();
        l.side = m.side;
      }
    }
    layerOf.set(m, l);
    return l;
  }
  const swapped: Array<[THREE.Object3D & { material: THREE.Material | THREE.Material[] }, THREE.Material | THREE.Material[]]> = [];
  const black = new THREE.Color(0, 0, 0);
  /** Shaders the overdraw view built for itself, not counted as built mid-match. */
  let own = 0;

  const MAX_MS = 50;
  let lastText = 0;
  let calls = 0;
  let tris = 0;
  let base = -1;
  let wasPlaying = false;

  function plot(ms: number): void {
    if (!g) return;
    const w = graph.width;
    const h = graph.height;
    // Scroll left a column and draw the newest frame at the right.
    g.drawImage(graph, -dpr, 0);
    g.clearRect(w - dpr, 0, dpr, h);
    const bar = Math.min(1, ms / MAX_MS) * h;
    g.fillStyle = ms < 20 ? "#7ee36b" : ms < 34 ? "#ffd166" : "#ff5a5a";
    g.fillRect(w - dpr, h - bar, dpr, bar);
    // Lines at 60 and 30 frames a second.
    g.fillStyle = "rgba(255,255,255,.35)";
    g.fillRect(w - dpr, h - (16.7 / MAX_MS) * h, dpr, 1);
    g.fillRect(w - dpr, h - (33.3 / MAX_MS) * h, dpr, 1);
  }

  return {
    phases,
    get overdraw() {
      return overdraw;
    },
    beforeRender() {
      renderer.info.reset();
      gpu.begin();
    },
    afterRender(f) {
      gpu.end();
      gpu.poll((ms) => stats.pushGpu(ms));
      calls = renderer.info.render.calls;
      tris = renderer.info.render.triangles;
      stats.push(f.gap, f.cpu);
      heat.push(performance.now() / 1000, f.cpu);
      plot(f.gap);
      const programs = (renderer.info.programs?.length ?? 0) - own;
      if (f.playing && !wasPlaying) base = programs;
      wasPlaying = f.playing;
      const now = performance.now();
      if (now - lastText < 250) return;
      lastText = now;
      const s = stats.summary();
      const budget = 1000 / f.target;
      const bound = boundBy(s, budget);
      const hz = f.refresh ? Math.round(1000 / f.refresh) : 0;
      const lines = [
        `${s.fps.toFixed(0)} fps  1% low ${s.low1.toFixed(0)}  (aim ${f.target}${hz ? ` on ${hz} Hz` : ""})`,
        `frame ${s.p50.toFixed(1)} ms  p99 ${s.p99.toFixed(1)} ms`,
        `hitches ${s.hitches} (${stats.totalHitches} total)  shaders ${programs}${base >= 0 && programs > base ? ` +${programs - base} mid-match` : ""}`,
        `CPU ${s.cpu.toFixed(1)} ms  GPU ${s.gpu >= 0 ? s.gpu.toFixed(1) + " ms" : "n/a"}  ${bound === "ok" ? "headroom" : bound === "gpu" ? "GPU-bound" : "CPU-bound"}`,
        `draws ${calls}  tris ${(tris / 1000).toFixed(0)}k  sharp ${f.sharpness.toFixed(2)}x`,
      ];
      const slow = heat.slowdown();
      if (slow >= 1.4) lines.push(`warming: work ${slow.toFixed(1)}x slower than at start`);
      // Each part of the frame against the 16.67 ms a frame has at 60 (a full bar is the whole budget).
      const ph = phases.summary();
      const BUDGET = 1000 / 60;
      let sum = 0;
      for (const p of PHASES) {
        const { avg, p95 } = ph[p];
        sum += avg;
        const bar = "█".repeat(Math.min(20, Math.round((avg / BUDGET) * 20))).padEnd(20, "·");
        lines.push(`${p.padEnd(7)} ${avg.toFixed(2).padStart(5)} ms ${bar} p95 ${p95.toFixed(1)}`);
      }
      lines.push(`total   ${sum.toFixed(2).padStart(5)} ms of 16.67 (${Math.round((sum / BUDGET) * 100)}%)`);
      if (overdraw) lines.push("dark: drawn once · bright: many layers");
      text.textContent = lines.join("\n");
    },
    drawOverdraw(scene, camera) {
      const before = renderer.info.programs?.length ?? 0;
      const bg = scene.background;
      const fog = scene.fog;
      scene.background = black;
      scene.fog = null;
      scene.traverse((o) => {
        const holder = o as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
        const m = holder.material;
        if (!m || !((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
        swapped.push([holder as THREE.Object3D & { material: THREE.Material | THREE.Material[] }, m]);
        holder.material = Array.isArray(m) ? m.map((x) => layerFor(o, x)) : layerFor(o, m);
      });
      renderer.render(scene, camera);
      for (const [o, m] of swapped) o.material = m;
      swapped.length = 0;
      scene.background = bg;
      scene.fog = fog;
      own += (renderer.info.programs?.length ?? 0) - before;
    },
  };
}
