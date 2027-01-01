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

## How frames are shot, corrected before round 4's last tries

Rounds 1 to 3 were judged on the wrong picture. The game drops to Low graphics when it finds a software GPU, which is
what headless Chromium has, and no real device shows that by default. Frames are now shot with the GPU's name reported
as a real one: High on desktop and Normal on phones, the game's own defaults. From here on there is one judge a gate,
to share the usage limit with the other lanes.

## Round 4: title screen, one grid for the tiles and a stage that frames the cast

- **Shipped:** all four tiles share one grid (name bottom left, picture big and breaking the top right edge, no stripes,
  no picture under a name). The camera swings so the base's gate frames the animals and open sky stands behind the menu.
  All three face the lens and their glances stay small. Yours still hops now and then, without the spin that turned its
  back on you. Animals driving close behind are hidden.
- **Ship gate (phone sideways, vs round 3):** won on the sixth try. The tries that lost, and what each judge named:
  1. Blue and cream tiles in pairs, icon left: "murky and badly staged" and "a distinct color per button" (on Low).
  2. Blue, coral and cream, same layout: "icons jammed left, labels floating off-centre".
  3. Round 3's layout with bigger pictures: labels ran into the pictures, and the frog was caught facing away.
  4. Labels cleared: the animals looked aside, the frog hung in mid hop, the gate sat behind PLAY.
  5. Facing the lens: the lion was caught glancing sideways, and the menu cut the gate.

  The gap named for the old frame in the end: "the menu sits on top of its busiest scenery".
- **Bar gate (desktop at High, vs Fall Guys' level editor):** tries 1 and 2 lost, then won three in a row, one judge
  each, on tries 3, 4 and 5. Gap named for the bar each time: "no focal point". The frame that shipped differs from try 5
  only in the camera's angle and the animals' gaze, and has no bar judge of its own. This beats a Fall Guys menu screen,
  not its title: no official shot of that turned up.

### The title as it stands on main, judged once more

- The frame on main after #132 (75de8bf, desktop at High), 3 fresh judges, order balanced: **won the bar gate 3-0**. Gap
  named for the bar by all three: "no focal hierarchy".
- The reference is still Fall Guys' level editor. Its official shots on Steam, PlayStation, Nintendo and fallguys.com are
  the same six plus key art, and none shows the main menu. So this beats a Fall Guys menu screen, not its title.

## Round 5: picking a mode

- **Before:** six cream cards full of small text over a busy island. On a phone the bottom row was cut off.
- **Changed:** six cards filled with their mode's color, each with a drawn picture breaking out of the top (a rival flag, a
  crown, a monster, a glove, a full chest, a pinwheel), a big name and one short line. All six fit without scrolling,
  down to 568x300, and two by three in DS mode. The island steps back into deep blue. Locked modes are gray with a red
  price. Conquest Control is shortened to CONQUEST on its card.
- **Ship gate (phone sideways at Normal, 1 judge):** won. Gap named for the old frame: "text-heavy beige forms with no
  mode art, and the bottom row cut off mid-sentence".
- **Bar gate (desktop at High, vs Fall Guys' level editor, which is a card picker too, 1 judge):** won. Gap named for the
  bar: "no focal hierarchy: nine near-identical blue tiles pushed to the bottom edge".
- **Next:** picking a rider. It shows every rider's name and stats but no picture of any of them.

## Round 6: the match HUD

- **Before:** flat, see-through thumb buttons with only a word on them, a white dot for the sun team, tiny hearts, and a
  steering hint you could barely read. A tip, the land's name and the flag marker stacked up over your animal.
- **Changed:** every thumb button has its own inked picture (`src/hudart.ts`, inline SVG) with its word on the rim, and a
  big number while it reloads. The score is one joined bar with the sun and moon from the flags. Hearts, map, chips,
  marker and stick share the ink outline. On screens over 760 wide, a tip takes the land name's spot under the score and
  the hearts move up beside PING.
- **Bug found on the way:** on a helicopter DOWN covered the rider's special (Flares, Heal Flag). The special now has its
  own spot to the left.
- **Ship gate (phone sideways at Normal, 1 judge a try):** won twice, before and after clearing the middle. Gap named for
  the old frame: "flat, icon-less, semi-transparent text discs that must be read rather than recognised".
- **Bar gate (vs Overwatch's ping wheel, from Blizzard's own ping article, 1 judge a try):** lost twice. First: the tip,
  land name, pin and marker "stack down the centre". After clearing that: "no restraint in its hierarchy: a dozen heavy,
  thick-outlined elements all shout at the same volume".
- **After the last judge:** PING got a picture, SHOTGUN's word shrank to fit its button, and the helicopter fix went in.
  No judge has seen those.
- **Reference:** no official shot of a full Overwatch match HUD turned up, so this is a crop with its ping wheel open.
- **Next for the HUD:** make the small things quieter (zoom, PING, the empty ITEM), so fire and the score read first.

## Round 7: picking a rider

- **Before:** a wall of text cards with bars, cut-off names and LOCKED slabs, and a clipped second row. No picture of any
  rider, and yours was hidden behind the cards.
- **Changed:** your rider stands on the left on your base's pad, face to you, with its name, class, bars and abilities.
  On the right, every rider has a portrait on its class's color, all 17 on screen at once. `src/portraitshot.ts`
  photographs each one with the game's own renderer while you're on a menu, so nothing downloads. Locked riders keep
  their colors, with a padlock and the points to go. PLAY is yellow, as on the title.
- **Small screens:** 568x300 keeps the portraits and one row of settings, and drops the bars, abilities and the map
  button (BACK still changes the map). In DS mode the portraits slide sideways.
- **Ship gate (phone sideways at Normal, 1 judge a try):** won twice. Gap named for the old screen: "a wall of washed-out,
  text-and-stat-bar cards ... it reads like a spreadsheet".
- **Bar gate (desktop at High, vs Fall Guys' level editor, 1 judge a try):** lost, then won. The loss: "mostly dimmed,
  muddy locked thumbnails sunk into a flat navy void", so locked riders got their color back and the grid a bright tray.
  Gap named for the bar after that: "no hero preview, stats or clear call to action". The reference is a level editor,
  not a character pick, so it isn't a like for like win.
- **Not measured:** what taking the 17 portraits costs on a real phone. They are taken one at a time while idle on a menu.
- **Next:** the match HUD again, for restraint.

## Round 8: a calmer match HUD

- **Aim:** the gap named in round 6, restraint. The attack button, the flag marker and the score lead; the rest steps back.
- **Changed:** pause, PING, zoom, tips and the steering hint are flat ink instead of outlined cream. The other thumb
  buttons keep their colors with a finer outline and a lower lip. An empty ITEM is faint. The flag marker stands clear of
  your animal's head, and the pin it stands on is hidden while it shows. An unfinished tip leaves after 5.5 seconds, not 9.
  Every button is the same size as before.
- **Ship gate (phone sideways at Normal, 1 judge a try):** lost, then won.
  1. Lost with every button but the attack as dark glass with a colored rim: "the secondary actions look disabled".
  2. Won with their colors back. Gap named for the old HUD: its marker "stabs into the player's own head, while the equally
     loud cream pause, ping and zoom buttons compete with the score and timer instead of receding".
- **Bar gate (vs Overwatch's ping wheel, 1 judge a try):** lost twice, on earlier versions of this round: "no single visual
  system or clear hierarchy", then "several UI kits competing". The version that shipped has no bar judge of its own.
- **Also, on the rider pick:** the ability lines are reworded to fit one line each on a phone sideways (measured for all 17
  riders at 852x393 and 740x360), and wrap instead of ending in "...". The smallest phones show them too.
- **Key caps on touch:** a touch-only player never sees them. They need a real key press, a gamepad or a mouse device.
- **Next:** results and podium, then the map step, which is still text cards.

## Round 9: podium and results

- **Before:** near-black stat cards under a pale pink DEFEAT, then a small flat card over the live HUD, with a blue and an
  orange button equally loud and no character on it.
- **Changed:** the podium's cards are in their team's color with an ink outline, big points, and medals on the top edge;
  1st wears a crown and a gold ring. VICTORY is gold and DEFEAT the rivals' red. The results card has your rider's
  portrait beside your numbers, the score as one joined bar like the match HUD's, a yellow PLAY AGAIN and a white
  CHANGE SETUP, on solid blue.
- **Fixed on the way:** held upright (DS mode), the five podium cards overlapped. They now stand three and two.
- **Ship gate (phone sideways at Normal, both screens in one picture, 1 judge):** won. Gap named for the old screens: "buries
  the celebration in near-black, web-dashboard-style stat cards under a washed-out pink DEFEAT".
- **After the judge:** the upright layout, and wider ASSISTS columns so the word fits on small phones.
- **Bar gate: not run.** No official picture of Overwatch's or Fall Guys' end-of-match screens turned up, and a level editor
  isn't a fair bar for a podium.
- **Not seen:** a win. The test match, with nobody at the controls, always ended in a defeat.
- **Next:** the map step, which is still text cards, and the loading screen.

## Round 10: picking a map

- **Before:** see-through cards full of small text, with a near-identical color strip for art. On a phone the bottom row was
  cut off.
- **Changed:** every card shows its own island from above, in its own colors, with the bases pinned on it, a big inked name
  and one short line. All eight fit on a phone without scrolling. Locked maps keep their colors, with a padlock and
  their price. The step gets the mode picker's deep blue. The pictures are drawn by the game (`drawMapPreview`), one at a
  time once the cards are up, so nothing downloads and the step opens at once.
- **Moved:** the list of best riders is off the card; the rider pick stars them. Who can play shows only where it isn't
  everyone, and only on tall screens; the rider pick marks the rest NOT HERE.
- **Ship gate (phone sideways at Normal, 1 judge a try):** won twice. Gap named for the old screen: "A never shows the maps:
  it's a wall of small text on washed-out, see-through cards".
- **Bar gate (desktop at High, vs Fall Guys' level editor, 1 judge a try):** lost twice. First: "a tiny, near-identical
  top-down map thumbnail with a dead gradient gap beneath it", so the cards got shorter and wider and lost two lines of
  text. Then: "near-identical flat, top-down three blobs and bridges thumbnails", against "chunky, saturated 3D item
  renders".
- **Not measured:** how long the eight pictures take on a real phone. Under software rendering here they took 2 to 7 s.
- **Next:** what the last judge named: a 3D picture of each island, shot by the game like the rider portraits.

## Round 11: small phones

- **Asked for:** on an iPhone SE (568x320) with a flyer, the opening tip covered LOOP and ROLL, the flag marker sat on BOOST,
  and the map covered the end of the score. After a win with new unlocks, PLAY AGAIN was off the screen on every phone.
- **Measured, not eyeballed:** a script lists every pair of HUD pieces that cover each other. A Conquest match on an SE with
  the Parrot had 16 such pairs on main and has none now. Also run at 740x360 and 852x393, with the Eagle, Raven, Axolotl and
  Lion.
- **Changed, up to 620 wide:** a smaller map, with the zoom button under it. A medic who flies has a button more, so there
  the zoom button is hidden and Settings has it. The point strip and the land's name move left of TOWER.
- **Changed, up to 760 wide:** Conquest's point strip shows badges without words, as in DS mode, and the zone's bar stands
  left of the thumb buttons.
- **Changed, every size:** tips and the marker look again the moment the thumb buttons change; before, a tip that came up
  first could sit on them. Warnings (MISSILE LOCK, ON YOUR TAIL) come right under the score, over any tip, and the marker
  keeps clear of them. A flyer's small scoreboard shows only their own team where LOOP would cover it.
- **Results card:** PLAY AGAIN and CHANGE SETUP stay on screen at every size, and the rewards scroll above them.
- **Also:** the Night Bat's bomb shows its seconds while it reloads; they were hidden.
- **Ship gate (568x320, a match and the results card in one picture, 1 judge):** won. Gap named for the old one: "core controls
  can't be read or safely tapped, and its results card shows no visible Play Again button". No bar gate: this is a fix, not
  a new look.
- **Left-handed play and Big Buttons:** checked at 568x320 and 740x360 too. The tip and the marker now go by which hand you
  play with; they went by the middle of the screen, and on an SE some buttons reach past it. On short screens the big LOOP
  sits lower, and at 340 tall and under it is 62 wide instead of 72, so it no longer covers the score.
- **Still overlapping:** a medic who flies, on an SE, with Big Buttons (BOMB on the map, the tip on the zone's bar) or
  left-handed (BOMB on the hearts). That is ten controls on the smallest screen.

## Round 12: islands you can picture

- **Aim:** round 10's bar gap: "near-identical flat, top-down" pictures against "chunky, saturated 3D item renders".
- **Changed:** each map card shows a tilted little model of its island: real hills, cliffs, bridges and roads, with its own
  trees (palms on the reef, snowy pines, autumn trees, cacti, burnt stumps on the lava). `src/diorama.ts` paints it on a 2D
  canvas from the height map; no 3D world is built and nothing downloads. The step's backdrop is a clear blue, so the island behind no
  longer shows through as mud.
- **Changed on tall screens, like desktop:** the map you point at stands large on the left, with its line, its best riders,
  who can play it, and your best score or the points to go. The rest are slim cards with a name.
- **Ship gate (phone sideways at Normal, against round 10's cards, 1 judge a try):** won twice. Gap named for the old cards:
  "read like placeholder minimaps instead of distinct, desirable places worth unlocking".
- **Bar gate (desktop at High, vs Fall Guys' level editor, 1 judge a try):** lost twice. First: "no map becomes a hero", which
  the big panel answers. Then: "most share the same three-island silhouette, shrunk into dim strips with visible background
  seams". The seams are fixed since, with no judge after that. The rest is the maps themselves: most are three islands in a row.
- **Cost:** each picture is painted over many frames, about 5 ms at a time (worst slice 11 ms on a processor slowed four
  times; 80 to 230 ms a map in all), and kept for the rest of the visit. On desktop, pointing at a map paints its picture at once if it
  isn't ready. Not measured on a real phone.
- **Fixed after the judging:** on small phones the BEST FIT and price badges covered the left base pin, so the pictures there sit
  lower. The CONQUEST badge is gone in DS mode, where it covered a pin. Locked maps show in full color, with no seam round the picture.
- **Next:** the loading screen and the "turn your phone sideways" screen.

## Round 13: loading screens worth looking at

- **Aim:** the old screens were a small logo and a spinner on flat blue, and the "turn your phone" screen was a white outline on
  the same blue.
- **Changed:** the game opens on a drawn scene: sky, sun rays, two islands with a flag each, a big outlined name and a striped bar.
  On the way to a match the screen shows the island you're going to, its name, the mode, what to do there and a tip
  (`src/loadcard.ts`). The "turn your phone" screen has the same scene, a real little phone and a proper button.
- **The big island picture** is painted while you choose a rider, about 6 ms a frame (a quarter of a long one), with grass, flowers, ripples and smooth edges.
  If it isn't ready, the map card's picture stands in; if there's none (Today's Flag, quick play), the opening scene does.
- **Ship gate (phone sideways, against the old screen, 1 judge):** won. Gap named for the old one: "an empty flat-blue
  placeholder with a small logo, a generic web spinner".
- **Bar gate (desktop, vs Fall Guys' level editor, 1 judge a try):** lost twice. First: "looks like a low-res prototype render",
  which the finer painting answers. Then: "one tree is copy-pasted everywhere, the cliff edges are jagged and smeared, and the white
  shoreline halos don't line up". The shore and cliffs are fixed since, with no judge after that. There is no loading screen of
  either bar game to compare with.
- **Speed:** the first paint is level with the old screen on a processor slowed four times (92 to 160 ms before, 108 to 156 ms now):
  the name and bar are painted first and the scenery a frame later. Building the match card takes under 2 ms. The big picture takes 1.5 to 2.6 s of work in all at that slowdown,
  spread over 190 to 290 frames; its worst single frame was 28 ms. A map card now takes 190 to 365 ms in all (80 to 300 before),
  still about 5 ms a frame. Not measured on a real phone.
- **Next:** more kinds of tree on one island; the match HUD, which still loses to Overwatch for want of "a single visual system".

## Round 14: one kit for the match HUD

- **Aim:** the bar gap of rounds 6 and 8: "no single visual system", "several UI kits competing".
- **Changed:** every piece over the match is built one way: an ink outline, a solid lip, a light along the top. What only helps
  (pause, PING, zoom, tips, the steering hint, the land's name, the board, Conquest's zones and zone panel, the shield's tip) sits on one
  quiet indigo (`QUIET` in `src/hud.ts`), so color is left to the teams, the time and the buttons. It's drawn with shadows, so nothing
  changes size on a phone.
- **With keys or a pad:** the key's name is a small cap under its button, not a white tag over its corner (Esc covered the pause
  sign), and the helper buttons are one size.
- **Nothing on TOWER:** in Conquest the 3-2-1 count stands under the zones and beside TOWER, and the zone panel waits for it on
  the smallest phones. The board shows only your team there if TOWER would cover it. At 667 px wide the zones no longer touch the zoom button. In
  DS mode the zones no longer cut into the score.
- **Ship gate (phone sideways, 1 judge):** won. Gap named for the old one: "flat, translucent, outline-less dark boxes that read as
  placeholder web UI next to the chunky outlined, bevelled scoreboard and action buttons".
- **Bar gate (desktop at High, vs Overwatch's ping wheel, both frames whole, 1 judge a try):** lost twice. First: key tags "stuck over button
  corners", buttons that "differ in size", which the caps and the one size answer. Then: "a scatter of separate, heavy
  navy-outlined stickers with no clear hierarchy. The bottom-right buttons are the worst of it".
- **Next:** the button cluster on desktop, where no thumb decides the layout: a tidy row with even gaps.

## Round 15: your own spot stays clear

- **Aim:** in DS mode as a flyer in Conquest, LOOP covered your name on the map and TOWER stood in the fight beside it.
- **Changed in DS mode, on all but the tallest phones (860 px and under):** ROLL and LOOP stand in a second column by the right thumb. A flyer's TOWER
  goes under the board on the other side. Taller phones keep the old cluster, which was already clear of you there.
- **Also in DS mode:** near the bottom of the map your name goes over your mark, not under a button. A medic's BOMB no longer covers
  your own row on the board. Left-handed, the zoom chip no longer sits on FIRE.
- **Sideways on the smallest phones:** in Conquest the flag marker sat on the first tip for as long as the tip was up (14 of 14 seconds
  measured), on both hands. Now it touches no button or tip at 568, 667 and 852 px, measured every frame in Conquest and Capture.
- **Ship gate (DS mode, night bat in Conquest at 430x740, 1 judge a try):** won. The first try doesn't count: by mistake the old frame
  was from a taller phone, and it lost to that one. That is why tall phones keep their layout. Gap named for the old one in the fair pair: "the LOOP button sits
  on top of the player's own You label".
- **Bar gate: not run.** Neither bar game has a two-screen layout.
- **Next:** the row of buttons for keyboard and gamepad.

## Round 17: the game view belongs to the game

The owner circled the whole upper screen on a small upright phone in Conquest: the words blocked the game. Where every
piece stands now comes from `src/clearview.ts`, with a test that holds the layout to it. One message at a time, one line.

Share of the game view under words and panels, before → after, first with a tip up, then without. Thumb buttons are not counted.

| Mode | 320x568 tip | no tip | 430x932 tip | no tip | 568x320 tip | no tip | 932x430 tip | no tip |
|---|---|---|---|---|---|---|---|---|
| Capture | 32.4 → 7.7 | 9.3 → 7.5 | 14.3 → 3.7 | 6.4 → 3.7 | 21 → 8.6 | 16.5 → 8.5 | 10.7 → 6.6 | 8.7 → 6.6 |
| Conquest | 59.3 → 11.7 | 32.6 → 11.7 | 31.6 → 5.7 | 16.3 → 5.7 | 29.8 → 9.9 | 26.4 → 9.9 | 19.6 → 7.3 | 14.7 → 9.5 |
| Horde | 37.8 → 7.5 | 14.7 → 7.5 | 22.7 → 3.7 | 7.6 → 3.7 | 25.5 → 8.1 | 17.9 → 8 | 13.1 → 6.2 | 10 → 6.2 |
| Deathmatch | 32.8 → 7.7 | 9.3 → 7.5 | 22 → 3.8 | 6.7 → 3.7 | 27 → 8.5 | 16.3 → 8.5 | 11.9 → 6.5 | 8.7 → 6.5 |
| Hoard | 34 → 7.8 | 10.9 → 7.6 | 16.8 → 3.8 | 7.2 → 3.7 | 21.9 → 8.8 | 16.5 → 8.8 | 11.1 → 6.7 | 8.6 → 6.7 |
| Playful | 32.4 → 7.5 | 9.3 → 7.5 | 14.3 → 3.7 | 6.4 → 3.7 | 21 → 8.6 | 16.5 → 8.6 | 10.7 → 6.6 | 8.7 → 6.6 |

Nothing stands in the middle of the view in any of them. Small words tied to a spot in the world ("hit", REVENGE!, a grenade's
countdown) still show where they happen, one word at a time over a rival on a phone.

Also held to it:

- **Knocked out in Conquest**, 568x320: 14.2% → 8.9%. The places to come back stand in for the zone row.
- **The replay** (Play of the Pop): the small phone sideways 33.8% → 5.8%, 932x430 24.6% → 2.6%, upright 17.1% and 11.6% → 0. Upright its
  words fill the lower screen, which was empty.
- **The podium** on 320x568: small cards, so TAUNT and CONTINUE no longer cover 4th and 5th.
- **Thumb buttons on the smallest phones**, all 17 animals: sideways, BOOST, TOWER and the rest stand right of your animal instead
  of on it; upright, BOOST no longer covers ITEM, nor the dive button JUMP. Checked with Big Buttons, left handed, and with a flag.

Ship gate (1 judge, small phone upright and sideways, "which lets you see and play the game"): new, 1/1. "B keeps the kart, rivals,
turret and road visible in both orientations." Bar gate against Overwatch (1 judge, 932x430): lost, 0/1. "Cut and rank its
information": the zone row, the steer hint, the board and the distance tag still compete with the score, health and buttons.

Left: fewer pieces at rest; the see-through buttons over the map on the lower screen look muddy.

## Round 18: the sky is for rivals

On phones held sideways the thumb buttons ran along the sky where rivals fly. Share of the thumb side's sky (from the middle to
the edge, 12 to 45% of the way down) behind buttons, measured on the real page in Capture. "All up" is an item held, a teammate in
reach and a flag in tow, whichever is worst.

| Flyer | 568x320 at rest | all up | 932x430 at rest | all up |
|---|---|---|---|---|
| Stealth Eagle | 34 → 0% | 34 → 6% | 3 → 0% | 4 → 2% |
| Heli Axolotl | 34 → 0% | 38 → 13% | 3 → 0% | 4 → 3% |
| Glide Fish | 27 → 0% | 31 → 6% | 1 → 0% | 4 → 2% |
| Night Bat | 27 → 0% | 31 → 6% | 1 → 0% | 4 → 2% |
| Apache Parrot | 27 → 0% | 31 → 6% | 1 → 0% | 4 → 2% |
| Jet Raven | 19 → 0% | 23 → 0% | 1 → 0% | 4 → 0% |

- **One place decides.** `src/thumbs.ts` says which buttons each animal has and where each stands on a phone held sideways. A row
  over FIRE and JUMP holds what's always up. What comes and goes has its own places round it. `clearview.test.ts` runs every animal and
  the Shark Carrier's aircraft through it: five phone sizes, both hands, Big Buttons on and off.
- **Steps aside, comes back in the same place:** ITEM with none held, GRAB with nobody in reach, the Glide Fish's DIVE over land, and
  all of them while you're knocked out (back a beat before you are).
- **A finger's width:** every thumb button is at least 44 px across, both ways up. Pause, PING, the score and the respawn choices look
  the same but answer to 44 px.
- **Bug fixed on the way:** with a flag on a big phone, the Axolotl's BURST covered its BOMB.
- **Ship gate** (1 judge, Eagle on a small and a big phone): new, 1/1. "The sky stays open... the rival on the left and the flight
  path ahead read clearly on both phones." Its gap: on the small phone the row now sits on the horizon.
- **Bar gate against Overwatch** (1 judge, 932x430): lost, 0/1. "Six saturated, thick-outlined action buttons all shout at once: cut them to
  one restrained style with a single accent for the ready action, and take the cramped text off the icons."
- **Next:** the desktop button row, then one quiet style for every button but the attack.

## Round 16: a row of buttons for keyboard and gamepad

- **Aim:** round 14's bar gap: the bottom-right buttons were "the worst of it", a thumb cluster on a screen no thumb touches.
- **Changed, with keys or a gamepad on a screen of 1000x500 or more:** the buttons stand in one row, all one size but the attack, which is
  last and largest. ITEM, GRAB, COVER and a flag's TOSS and BURST are at the far end, so nothing else moves when they come and go. Left-handed, the row mirrors. Touch
  keeps its clusters.
- **Fixed:** TOWER, HOP, SMOKE, DIVE and the rest of that button's names never showed their key: writing the label each frame wiped it.
  With a flag, BURST covered ITEM for every animal, and for the Axolotl its BOMB too. On smaller screens ROLL's and LOOP's key
  caps hang on their left side, clear of the button below.
- **Checked on the real page, all 17 animals with an item and a flag:** nothing touches at 1024x600, 1280x720 and 1920x1080.
- **Ship gate (Conquest at 1920x1080, 1 judge):** won. "One left-to-right scan, every keycap on the same baseline and a key shown for every
  action." (An earlier cut won in December too.)
- **Bar gate against Overwatch (1 judge):** lost: "cut the bottom-right row of eight competing buttons to a few dominant actions with large, clean
  icons and no micro-text inside them".
- **Next:** one quiet style for every button but the attack, with fewer words in them.

## Round 19: the goal marker keeps off everything, and stays in sight

- **Before:** the goal marker ("W 180 m") could stand on the small scoreboard. A first fix moved it off, but with a message up it then vanished in
  29 of 40 directions.
- **Now** it has one row, level with the message. A message on that row it stands beside, on the side its goal lies on. It keeps off the map, the
  board, the hearts, the corner and thumb buttons and your animal. Where gliding would take it across one of them, it jumps, and it doesn't
  hop from side to side while you run straight at the goal. The rules are `standClear` and `glides` in `src/wayfind.ts`.
- **Measured on the real page,** turning on the spot in 40 steps, in Conquest and Capture, both hands, with a message up and without, at 568x320,
  667x375, 814x380, 932x430, 1280x720 and 320x568 (upright): it shows in 40 of 40 every time and touches nothing, in any frame on the way
  round. Main, right-handed: on the map, the board or both in most of these, 7 to 13 directions of 40 each, and with a message up in Conquest it was
  hidden in 24 of 40 at 568x320 and in 20 of 40 at 814x380.
- **Worth knowing:** at 667x375 in Capture there's no room beside the message on the board's side, so there it hangs just under the message.
- No judge: a fix, not a look.

## Round 20: one loud button, the rest quiet

- **Before:** every thumb button had a bright color of its own, up to eight at once, many with how-to words in small print over the picture ("HOLD:
  LOCK", "BRING THE").
- **Now** the attack is the one in color. The rest are a white picture on a dark see-through disc, until one wants you: an item in hand, a teammate in
  reach, a way out with a rival on your tail, something locked on, or your own thumb on it. Then it's in color. While one reloads, its disc fills up
  behind a big number, and its ring flashes once when it's ready (not with Reduce motion on). The how-to words are there for a match's first 12 seconds
  and while you hold the button. After that it's just its name. The Patrol Python has all of it too.
- **Found on the way:** the medic button's countdown was 10 px on main. It's as big as the others now.
- **Looked at:** every animal; at rest, with a flag and an item, and reloading; by day, sunset and night; on sand and snow; upright, on a desktop and at
  568x320. No button moved or changed size (1,179 compared with main's styles), and a frame costs the same (0.71 ms on both, Stealth Eagle).
- **Ship gate (the same four moments at 932x430, 1 judge):** won, 3 of 4 pictures. "A saves colour for the main button (plus the missile), so that button
  wins the glance, and its white icons and short labels stay readable on grass, snow and night."
- **Bar gate against Overwatch (1 judge):** lost: "The five see-through discs (BOOST, ROLL, LOOP, LASER, RAIN) let trees, cloud and grass show through,
  so they look switched off; give them the gun button's opaque fill, dark rim and bottom lip, with a different fill colour per action. In the same pass,
  redraw ROLL and LOOP, which are the same circular arrow mirrored, as two different silhouettes (a sideways barrel roll and a vertical loop), and
  shrink the BOOST and LASER labels so they stop touching their rings."
- **Next:** both judges said a button that's ready looks switched off, and that ROLL and LOOP are mirrored twins. And on main too: with a flag, the
  Patrol Python's BURST stands on its PURSUIT.

## Round 21: ready looks ready, and the Python's PURSUIT

- **Before:** a button that was ready was white on a grey disc, and so was one reloading. ROLL and LOOP were one drawing turned over. And on a phone
  held sideways the Patrol Python's PURSUIT stood by its truck, under BURST with a flag in hand.
- **Now** a ready button's ring and picture are in its own color, on a more solid disc. White and grey are only for one that's reloading or can't be used
  (SMOKE's own color was a grey, so it's sky blue there). ROLL is a plane tipping over, and LOOP a loop-the-loop.
- **PURSUIT** is in the row with the Python's other buttons. The rule that seats them (`src/thumbs.ts`) didn't know it has one there. With Big Buttons on
  a tablet it stands 20 px lower, clear of TOWER. Measured at six sizes, for both hands and both button sizes: off the truck, and touching nothing.
- **Ship gate (against the build with round 20, the same four moments at 932x430, 1 judge):** won, 4 of 4, with the Stealth Eagle, which lost last time.
  "In A the abilities differ in both colour and shape, so a thumb can tell ROLL from LOOP without reading, and a grey cooldown is clearly the odd one out."
- **Next, in the judge's words:** "The always-on KO board under the minimap shows nothing but zeros, with teammates' names in dim grey on purple that is
  barely readable at phone size, yet it takes several times the space of the hearts that decide the fight."
- **Also open, from before this round:** with Big Buttons on a tablet, every rider on the ground has TOSS 7 px over its move, BURST 18 px over its item,
  and TOWER 13 px over its fourth button (only the Python's is fixed).
