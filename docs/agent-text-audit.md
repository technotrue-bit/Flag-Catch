# Agent-text audit

Unstructured text that coding agents read in this repo. There is no `AGENTS.md`, `CLAUDE.md`, `.cursor/rules`, or skills directory. The only root instruction file is `README.md` (29 800 bytes). Source files also start with short module banners; those are listed separately.

**Before:** 29 800 bytes of root markdown (`README.md`) + ~16 900 bytes of file-header JSDoc in `src/` (approx.).
**After:** 240 bytes of root `README.md` (−29 560, −99.2%). Audit trail under `docs/` is 9 835 bytes (`agent-text-audit.md` + prune rule + scorecard) and is not an instruction pack. File-header JSDoc in `src/` was left in place.

## Inventory

| File | Bytes | Role |
| --- | ---: | --- |
| `README.md` | 29 800 | Player/agent design dump: modes, animals, worlds, juice, layout |
| `src/animals.ts` header | 312 | Class/job story |
| `src/lineup.ts` header | 772 | World fit story (duplicates tests) |
| `src/daily.ts` header | 656 | Daily Flag story (duplicates tests) |
| `src/sim.ts` header | ~220 | Sim is 60 Hz, no Three.js |
| `src/worlds.ts` header | 584 | World list (code has `WORLDS`) |
| `src/progress.ts` header | 276 | Unlocks story |
| `src/globe.ts` header | 923 | Horizon LOD story |
| `src/plans.ts` header | 693 | CPU jobs |
| `src/merge.ts` header | 647 | Save merge |
| `src/leave.ts` header | 521 | Portal leave |
| `src/look.ts` header | 574 | Graphics levels |
| Other `src/**/*.ts` banners | ~10 000 | One-paragraph module notes |
| `.github/workflows/check.yml` | n/a | CI; not agent prose |
| `package.json` scripts | n/a | `npm run check` already gates typecheck + tests |

No architecture spec, no Cursor rules, no Claude pack.

## Claims in `README.md`

Tagged as **restates-code** (delete), **enforceable** (encode then delete), or **judgment** (keep only if short).

| Claim | Tag | Where it already lives / what to add |
| --- | --- | --- |
| Game name Flag Pop | enforceable | `GAME_NAME` + `brand.test.ts` |
| Phone first, landscape | judgment | Keep one line if anything |
| Two teams, three lands, steal flags, firecrackers | restates-code | `src/sim.ts`, `src/terrain.ts` |
| Capture / Hoard / Playful / Deathmatch rules | enforceable | `MODES`, `HOARD_TARGET`, `DEATHMATCH_TIME`; tests in `sim.test.ts`, `worlds.test.ts`, `deathmatch.test.ts` |
| README lists four modes; code has six (`horde`, `conquest`) | restates-code (stale) | Delete; catalog test pins `MODES` |
| Hoard first to 1000 | enforceable | `HOARD_TARGET` |
| Deathmatch 10 minutes | enforceable | `DEATHMATCH_TIME` |
| Flags wear team color; carried on back | restates-code | render + sim flag state |
| Land / water / air rule different ground | enforceable | `animals.ts` speeds; `sim.test.ts` class speeds |
| Raider / hunter / guardian / bomber / all-rounder jobs | enforceable | `Style`, `STYLE_NAMES`, `lineup.test.ts` mix |
| Lineup fit per world (lagoon, lava, dunes, frost, storm) | enforceable | `allowedOn`, `lineup.test.ts` |
| Goldfish and frog on lava (README) vs sit out lava (code) | restates-code (stale) | `lineup.test.ts` already asserts they sit out |
| Team plan every second; behind late pushes | restates-code | `src/plans.ts`, `src/sim.ts` |
| Capture/Playful overtime | restates-code | `tune.overtime`, sim |
| Eight worlds (code has eleven, including Conquest maps) | restates-code (stale) | `WORLD_IDS` catalog test |
| World blurbs (Rust Dunes, Frost Floe, …) | restates-code | `WORLDS[].blurb` |
| Deep Lagoon swimmers+flyers; dunes/lava land+flyers | enforceable | `whoPlays`, `lineup.test.ts` |
| Win +100, draw +40; start lion/wolf/Home Isle | enforceable (stale on starters) | `WIN_BONUS`, `DRAW_BONUS`, `UNLOCKS`; `worlds.test.ts` progress |
| `?unlock=all` | restates-code | `src/main.ts` / progress |
| Cloud merge per device | restates-code | `src/cloud.ts`, `src/merge.ts`, tests |
| Daily: 3/4 Capture, never Hoard, 8 or 16, Easy/Medium, bonus 150 | enforceable | `daily.ts`, `daily.test.ts` |
| Daily seed from date; streak in save | restates-code | `daily.test.ts` |
| Toy look, juice, music, chimes, graphics Low/Normal/High | judgment | Visual; do not encode as gameplay tests |
| Globe horizon, crowd LOD | restates-code | `globe.ts`, `crowd.ts`, `globe.test.ts` |
| DS mode layout | restates-code | `ds.ts`, `ds.test.ts` |
| Menus, settings list | restates-code | `settings.ts`, `hud.ts` |
| Blue vs red, gold halo for you | judgment | Visual |
| 8/16/32/64 maps, flag counts, outposts | enforceable | `MAPS` in `terrain.ts`, `sim.test.ts`, `bigmaps.test.ts` |
| 3 hits, heal 6s, out 2s, medic 30s / 2 flags | enforceable | `tune.*`, `sim.test.ts` health describe |
| README “one in eight CPUs is a medic”; code is Axolotl-only | restates-code (stale) | `isMedicAnimal`, `responsiveness-abilities.test.ts` |
| Streak names, +3 bonus, shutdown 10 | enforceable | `streaks.ts`, `streaks.test.ts` |
| Ticker queue | restates-code | `ticker.ts`, `ticker.test.ts` |
| Flyer bomb 6m / 2.5m / 30s; gun 7/s, 5 stings, 7s heat, 3s cool | enforceable | `tune.bomb*`, `tune.confetti*`, `tune.gun*` |
| Glide Fish missiles (README bomb-slot; code mini-fish escort) | restates-code (stale) | `streaks.test.ts` kit |
| Easy/Medium/Hard CPU | restates-code | `SKILLS`, `rivalSkill` |
| Power-ups and 8s station refresh | enforceable | `tune.itemTime`, `tune.stationCooldown` |
| Online rooms, WebRTC, `?net=local` | restates-code | `src/net/*` tests |
| Status / phase 7 / animal roster | restates-code (stale) | `ANIMALS` |
| How to run, URL flags, controls | judgment | Keep a short run section |
| File layout map | restates-code | Filenames |

## File-header JSDoc

Almost every `src/*.ts` file opens with a paragraph that **restates-code**. Left in place when it is under ~15 lines and sits next to the types it describes. Not copied into agent root files.

## Action

1. Pin catalog numbers, modes, worlds, medic rule, and tune knobs in `src/catalog.test.ts`.
2. Point deathmatch clock assertions at `DEATHMATCH_TIME`.
3. Cap root agent markdown with `src/agent-text-budget.test.ts` after ablation.
4. Replace `README.md` with whatever the prune rule keeps (see `docs/agent-text-ablation.md`).
