# HUD and menus lane: Gauntlet log

The bar: Overwatch (Steam 2357570) for the HUD, Fall Guys (1097150) for the title and menus. Shots that matter, in
order: title, rider pick, mid-match HUD (phone sideways, phone upright, desktop), results and podium.

How each round is judged: frames are shot headless (SwiftShader) with the light pinned to midday and `Math.random`
seeded, so old and new show the same island. Our name is hidden, and Fall Guys' is smudged off its flags. A fresh judge
(a new agent each time, told nothing about whose frame is whose) picks A or B and names the loser's biggest gap. Frames
stay out of git.

About the references: every official Steam screenshot and trailer of Overwatch hides the HUD. The HUD frames used here
come from Blizzard's own article on the ping system (news.blizzard.com, 23785337). For Fall Guys menus, the one official
shot with interface in it is the level editor (Steam screenshot 2), so that is the title's reference: a menu screen, but
not Fall Guys' title.

## Round 1: title screen

- **Before:** six full-width pills in a column. On a phone held sideways they covered the island from top to bottom and
  LEAVE GAME ran into the screen's edge.
- **Changed:** a big yellow PLAY, a row of four icon tiles under it (Challenges with its count as a badge, Collection,
  Multiplayer, Settings), Leave in the top corner, and the menu low down so the island shows. DS mode gets two by two
  tiles on its lower screen. Checked at 1280x720, 814x380, 667x375 and 568x300, and in DS mode at 430x740 and 375x600.
- **Ship gate (phone sideways, new vs old):** won 3-0. The gap named for the old frame, by all three: "six near-identical,
  full-width text pills" that bury the scene. (The random order put our frame second for all three; later rounds
  balance the order.)
- **Bar gate (desktop, vs Fall Guys):** lost 0-3. All three named the same gap: "no hero". "Put a posed player character
  with a flag in the midground, push in the camera", plus a logo (ours is hidden for judging) and rendered icons in
  place of flat ones.

## Round 2: title screen, a cast up close

- **Changed:** your animal stands up close on your base's pad with the rivals' flag on its back, two friends behind it,
  and the live match still running in the distance (new `src/titlecast.ts`). They drop in one by one, look round and
  cheer. The menu moves to a column on the right, two by two tiles under PLAY; in DS mode the cast has the top screen,
  with the name on the pad under it. Scenery keeps off the pad, so no tree can stand in the way.
- **Found on the way:** the moon on the red team's flag had a black blot in it (a hole cut through the cloth). It is a
  clean crescent now, in matches too.
- **Ship gate (phone sideways, vs round 1):** won 3-0, order balanced. Gap named for the old frame by all three: "no
  characters or focal point, just a blurred, empty landscape".
- **Bar gate (desktop, vs Fall Guys):** lost 0-3. All three named the same gap: "four identical cream cards with tiny flat
  glyphs". They want each tile in its own color, big rendered props that break the card's edge, sizes by priority, and
  no animal half hidden behind the menu.

## Round 3: title screen, tiles with pictures

- **Changed:** each tile has its own color and a drawn, inked picture that breaks out of its edge (two riders, a trophy, a
  sticker book, a gear). Multiplayer and Challenges are bigger than Collection and Settings. The name gets a thick ink
  edge and a drop. Animals passing half behind the menu are hidden, and the shade behind it is lighter.
- **Ship gate (phone sideways, vs round 2):** won 3-0, order balanced. Gap named for the old frame by all three: "four
  identical cream cards with tiny generic glyphs read as a web dashboard".
- **Bar gate (desktop, vs Fall Guys):** lost 0-3. Two judges: four striped colors compete, icons and labels switch sides
  between rows, and the block covers the arch and tree; use one or two colors, one icon and label grid, bigger letters,
  and clear the world behind the menu. The third: the crisp menu floats over a muddier scene (smeared clouds, a blank
  gray banner, flat ground).
