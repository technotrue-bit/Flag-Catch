# High graphics heat on iPhone 13 Pro Max (2026-12-31)

The phone is a 428×926 CSS landscape view at **device pixel ratio 3**, ProMotion 120 Hz. Measurements below used that viewport in headless Chrome (`deviceScaleFactor: 3`, 926×428). Playwright WebKit could not launch here (missing OS libraries); buffer sizes and `renderer.info` still come from the same WebGL path the iOS app uses.

**Bottom line:** High is hot because each 60 Hz frame does much more GPU work than Normal, not because the game is drawing 120 full-resolution frames. Play is already paced to **60 fps** (30 with Battery saver / Low Power Mode). The iOS shell does **not** opt into 120 Hz (`CADisableMinimumFrameDurationOnPhone` is absent from `Info.plist`). High and Normal already share the same **1.5×** sharpness cap on phones; High then adds shadows, HDR bloom, a color grade, denser scenery, fur, grass, and richer water.

Pixels-shaded-per-second proxy: `width × height × (drawn DPR)² × fps`.

| Preset (phone, 926×428) | Drawn DPR | Buffer | Pixels / frame | At 60 fps | At 120 fps (if uncapped) |
| --- | ---: | --- | ---: | ---: | ---: |
| Low | 1.0 | 926×428 | 0.40 M | **24 M/s** | 48 M/s |
| Normal | 1.5 | 1389×642 | 0.89 M | **54 M/s** | 107 M/s |
| High | 1.5 | 1389×642 | 0.89 M | **54 M/s** color | 107 M/s |
| High if it used native 3× | 3.0 | 2778×1284 | 3.57 M | 214 M/s | **428 M/s** |

High’s color buffer matches Normal. The extra heat is the passes and geometry on top of that 54 M/s, every frame of play, plus menus that keep drawing.

World-only 8v8 Home Isle, `renderer.info` after one look:

| Preset | Draw calls | Triangles | Lights |
| --- | ---: | ---: | --- |
| Low | 73 | 135 k | 3 (no shadows) |
| Normal | 80 | 233 k | 3 (no shadows) |
| High | 169 | 356 k | 3 (sun casts a 1024² shadow) |

A live match with animals is heavier still (`src/warm.ts` quotes ~380 draws and ~1 M triangles as a normal in-match frame).

---

## Ranked causes (GPU / CPU / heat)

### 1. High’s extra GPU passes on the same 1.5× buffer (largest)

**Evidence:** `src/look.ts:61–79, 246–348`. High builds an `EffectComposer` into a **half-float, 2× MSAA** target, then Unreal Bloom (worked at **half** resolution) plus a full-screen grade/vignette. Normal/Low call `renderer.render` once. Phone High turns **off** the canvas’s own MSAA (`wantsCanvasAA`) because the composer target already samples.

On 1389×642:

- Scene pass ≈ 0.89 M pixels × 2 MSAA samples.
- Bloom high-pass + 5 mip blur pairs at ~695×321 and down.
- Grade composites bloom over the full 0.89 M.
- Phone High redraws the sun’s **1024×1024** shadow map about **30 times a second** (`SHADOW_GAP_MS` in `src/look.ts:188–193, 333–340`; `src/world.ts:159–174`). Amortized extra depth pixels ≈ 1024² × 30 ≈ **31 M/s**, plus re-drawing every shadow caster.

**Why it’s hotter than Normal:** same pixel count, roughly **2× draw calls / 1.5× triangles** in the island-only capture, plus HDR resolve, bloom bandwidth, PCF shadow sampling in every lit pixel, and expensive water/grass/fur shaders.

**Owner options (change how it looks or the frame rate — not in this PR):**

- Cap High bloom off, or drop MSAA on the composer (softer edges).
- Smaller shadow map (e.g. 512) or update shadows less often than 30 Hz.
- Lower High’s phone DPR cap from 1.5 → 1.25 or 1.0 (savings ≈ **31%** or **56%** color pixels vs 1.5×; 1.0× is the same buffer as Low).
- Dynamic resolution already exists (`Sharpness` in `src/quality.ts`) but High’s floor starts at **1.5** (`src/main.ts` `newSharpness`), so it will not step below 1.5 until glow and extra shadow work have been given up.

Visual impact of those options: softer glow/shadows, or a slightly softer picture. Frame rate cap is already 60.

### 2. High-only scenery: grass, water, fur, wildlife, extra trees

**Evidence:** `sceneryFor` in `src/look.ts:43–57` (shadows, rich water, grass, mottle, density 1.15). `src/world.ts` grass (`buildGrass`, High only, 60 m range), reflective water, wildlife (`src/wildlife.ts`, two flocks + leaping fish), motes 520 vs 260 (`src/sky.ts:530–531`). `setCoat` + `fur.visible` at High (`src/critters.ts:3171–3180`, `src/main.ts`). Rain splashes 110 / 75 / 40 by High / Normal / Low.

These are extra draws and vertex cost **every play frame**, including the title demo.

**Owner options:** thin grass range, hide fur on phones, skip wildlife, or a “High (cool)” toggle. Visual: less living island, flatter coats.

### 3. The loop still does 3D work when you are not playing (CPU + GPU)

**Before this PR:**

- `requestAnimationFrame` always reschedules (`src/main.ts` frame loop). On a 120 Hz callback, `Pacer` (`src/perf.ts:147–207`) draws about **every other** refresh → 60 fps. Until refresh is measured (~15 samples), it draws **every** callback.
- Title and pick screens: `pacer.idle` → **30 fps** (`IDLE_FPS`, `src/perf.ts:210`, `src/main.ts:7491`) but the title **still simulates a live 8v8 match** (`src/main.ts` title branch).
- Pause: sim stopped, but `world.update`, effects, cameras, and most CPU still ran; 3D was redrawn every 30 held frames. Overlay is HTML.
- Results / podium: **not** idle — full 60 fps High.
- Background: `visibilitychange` pauses the match (`src/main.ts:9878+`) but rAF kept running. iOS may throttle; Capacitor does not stop the loop.
- Hidden-tab long gaps are ignored by Sharpness/Pacer; they are not a 120 Hz draw, but work can continue until the OS sleeps the WebView.

**This PR:** skip the whole loop while `document.hidden` in offline play; freeze 3D and skip most redraws on a still pause/countdown. Online, the host’s steps are the match (snapshots every third step), so a hidden host or guest still **simulates and sends/receives** and only skips drawing. Title demo, pick screen, and podium still animate (they are meant to move).

**Owner options:** drop title-demo sim (static island), idle the podium, or 15 fps menus. Visual: less motion on menus, not during play.

### 4. Frame-rate cap is 60, not 120 — so 120 Hz is *not* the High bug today

**Evidence:**

- `pacer.target = 60` unless Battery saver / iOS Low Power Mode → 30 (`src/main.ts:278–284`, `src/appshell.ts:17–37`, `ios/App/App/CapacitorView.swift` `power`).
- `Pacer` on a 120 Hz beat draws ~60 (`src/perf.ts:161–206`; tests in `src/perf.test.ts`).
- `ios/App/App/Info.plist` has **no** `CADisableMinimumFrameDurationOnPhone`. Without that key, iOS typically keeps `CADisplayLink` / the WebView at **60 Hz minimum frame duration** even on ProMotion.

If rAF *does* fire at 120, Pacer still only **draws** 60. Extra callbacks are cheap compared with a High frame.

**Owner options (standing 120 fps goal):**

1. Add `CADisableMinimumFrameDurationOnPhone` = true in `Info.plist`.
2. Stop skipping every other refresh in `Pacer` (or set `target = 120`).
3. Keep High’s look.

Estimated cost vs today: **up to 2×** GPU/CPU if the phone actually holds 120 (54 M/s color → 107 M/s, plus 2× bloom/shadow). That would make High hotter, not cooler. A 60 cap on High would match what the game already does.

### 5. Thermal / battery awareness is coarse

**Evidence:** Low Power Mode and Battery saver lock **30 fps** (`sessionBatterySaver`, `pacer.target = 30`). `HeatWatch` (`src/perf.ts`) notices CPU frames getting ~1.4× slower and then **holds** 30 / current sharpness — it does not lower DPR or shadows on its own. `Sharpness` steps DPR down only after missed 60 Hz frames; High’s first floor is 1.5. `powerPreference: "high-performance"` (`src/main.ts` renderer) asks for the fast GPU.

There is no iOS thermal-state hook.

**Owner options:** listen for thermal state and drop High extras; start High phones at 1.25×; expose “High 60 / High 120”. Visual/feel: automatic quality dips when the phone is hot.

### 6. Lights are not the High-vs-Normal difference

All presets use **three** lights: hemisphere + sun + fill (`src/world.ts:152–177`). Only High sets `sun.castShadow` with a **single** 1024² map (no cascades), box 60 m on a side (`SHADOW_REACH = 30` in `src/shade.ts:27`).

Particles: Low thins FX to 0.6 (`src/main.ts` `fx.amount`); High and Normal share amount 1 (Calm is 0.4). High adds more motes/splashes/grass motion, not a second particle engine.

---

## What this PR changes (zero look change in play)

- Backgrounded tab/app: no sim, no 3D, no HUD work; rAF still waits to come back.
- Local pause / paused countdown: 3D and effects freeze; HTML pause menu still works; canvas redraws if it was resized or on a rare keep-alive.
- Match stepping, 60 fps play, DPR, shadows, bloom, and title/podium motion are unchanged.

## Left for the owner

| Idea | Est. savings on this phone | Visual / feel |
| --- | --- | --- |
| Keep 60 fps (already default) | vs 120: ~50% GPU | Same look, 60 Hz motion |
| High phone DPR 1.5 → 1.25 | ~31% color pixels | Slightly softer |
| High phone DPR 1.5 → 1.0 | ~56% color pixels | Soft as Low’s buffer |
| Shadow map 1024 → 512 | ~75% shadow texels | Softer, blockier contact |
| Shadows every 3rd frame | ~33% shadow passes | Shadows lag a bit more |
| Disable High bloom on phones | whole bloom+grade chain | No glow on sun/lava/arrows |
| Static title (no demo sim) | 30 fps High + 8v8 CPU while in menus | Still menu island |
| Thermal/dynamic resolution below 1.5 | when hot, toward Low’s 24 M/s | Picture softens under heat |
| `CADisableMinimumFrameDurationOnPhone` + uncapped rAF | **negative** (up to 2×) | Smoother if the phone holds 120 |

Default stays: **try for 120-class motion only if you opt in**; High on a 13 Pro Max should stay at even 60 unless you say otherwise.
