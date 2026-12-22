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
