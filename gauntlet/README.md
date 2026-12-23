# Gauntlet loop

How Flag Pop is being pushed toward shipped-game quality, one piece at a time. This follows Matt Shumer's Gauntlet Loop, the method behind Claude of Duty.

Each lane is one part of the game, with a named shipped game as its bar. A builder improves the lane. A fresh judge, a separate agent with no context, picks between two frames shown blind as A and B.

- **Ship gate:** our new frame beats our old frame blind. The change ships as a commit on the lane's PR, and Vercel builds a preview of it.
- **Bar gate:** our frame beats the reference frame from the real game blind. Until it does, the judge's named gap goes back to the builder.

| Lane | Bar |
| --- | --- |
| [characters](lanes/characters.md) | Party Animals |
| [vehicles-props](lanes/vehicles-props.md) | Rocket League, Party Animals |
| [terrain-foliage](lanes/terrain-foliage.md) | Tiny Glade, A Short Hike |
| [water](lanes/water.md) | Sea of Thieves |
| [sky-light-weather](lanes/sky-light-weather.md) | Sky: Children of the Light, Sea of Thieves |
| [combat-vfx](lanes/combat-vfx.md) | Overwatch |
| [hud-menus](lanes/hud-menus.md) | Overwatch, Fall Guys |
| [feel-camera](lanes/feel-camera.md) | Rocket League, Overwatch |
| [dogfights](lanes/dogfights.md) | Ace Combat 7: Skies Unknown |

Tools, all run outside the game build:

- `tools/shoot.mjs` plays the game headless in Chromium and saves frames. `--nohud` hides the overlay; `--mobile` emulates a phone. The game falls back to Low graphics on the software GPU a headless browser has, so the tool reports a real GPU's name; `--graphics low|normal|high` picks a level, and the level really used is printed with each run. Frames shot before this was added (22 December 2026) were at Low.
- `tools/ref.sh APPID DIR` saves a game's official Steam screenshots and frames from its trailer.
- `tools/blind.py OURS THEIRS DIR` writes a blind A/B pair and keeps the answer key out of the judge's folder.

Each lane keeps its round-by-round log in `docs/gauntlet/<lane>.md`.
