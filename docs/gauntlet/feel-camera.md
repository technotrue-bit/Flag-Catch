# Game feel and camera lane

The camera and the feel of motion (follow, lag, framing, FOV kick, hit-stop, shake, speed lines, squash, how weighty driving and flying look), against Rocket League (driving and its chase camera) and Overwatch (hit feedback).

Judged on motion, not stills. Each shot is 12 frames 100 ms apart, tiled into one contact sheet per side. They're played headless at High, on a steady 60 fps clock (frames, timers and the match clock all step together), with the same seed, the same held keys and a fixed time of day, so old and new replay the same moment. Frames come straight off the 3D canvas, so there's no HUD. Rocket League's side is 12 consecutive frames from its Steam gameplay trailer (55.7 s on: boosting behind the car on its chase camera), cropped clear of the broadcast HUD. Both sides get the same crop. Each sheet pair is judged blind as A and B by fresh judges. The frames themselves are kept out of git.

Shots:

- **Accelerate and turn hard:** Rally Lion on Home Isle (seed 3, one a side), full throttle from its base, hard right at 0.5 s for a second; frames from 0.4 s.
- Still to come: a jump and landing, a boost, a hit taken, a helicopter takeoff.

## Round 0: where we start

Bar gate, against Rocket League: lost 2 of 2. Both judges named the same gap: the camera doesn't handle obstacles.

- "As it trails wide on the outside of the right turn (frames 5–11), it drives straight through the Christmas tree ... tree geometry clipped by the lens blocks up to a third of the frame."
- "Foliage covers the left edge for seven frames in a row, and in frame 11 tree geometry cuts through the camera's near plane across a third of the screen ... dither-fade any mesh that comes within about 1.5 m of the lens."

Measured: in the turn, the camera passes 1.0 m from the trunk of the Christmas tree by the base, and it fades only while it stands on the line from the camera to you.

## Round 1: props right up against the lens fade out

Gap: the camera passing through trees (named by both judges).

What changed:

- Every tree, and every hero Christmas tree, is taken as an upright capsule round its trunk. As the lens comes within 3 m of its outside it dithers out, and it's wholly gone 0.8 m out, before the near plane can cut it (src/feel.ts `lensGap`, `lensFade`). Big trees start further out (the base's Christmas tree from about 5 m).
- The trees use the see-through ghosts they already had: the shader works out the gap per tree from where the camera is, so it costs a few sums a vertex and nothing on the CPU. The Christmas trees use their existing dither fade (src/world.ts, a few lines).

Ship gate (new against old, three fresh judges): won 3 of 3. The old lost for "keeps the tree fully opaque until the lens is almost inside it ... a half-transparent green slab across the left ~40% of the screen in frames 10-11" and "the tree only half-fades ... a translucent green slab of foliage covers the left third of the screen for about 300 ms" and "a dark, half-opaque slab and then a huge see-through green sheet cover the left third of the screen beside the kart".

Bar gate, against Rocket League: lost 3 of 3, all on the same gap: no sense of speed. "The chase camera sits too far back, too high ... the kart is a small figure ... with half the frame below it filled by slowly drifting grass." "Lower the camera and aim it a few metres ahead of the kart so the kart sits in the bottom third of the frame, then add an FOV widen ... plus motion blur or speed lines and dust."

## Round 2: a low, close driving camera

Gap: no sense of speed (named by all three judges). From here on, one judge per gate per shot, to keep the loop lean. New shot, **flat out on the straight**: the same start, with a half-second right turn at 0.3 s; frames from 1.2 s.

What changed:

- Driving, the camera eases in from 9.5 m back and 4.2 m up to 6.9 and 3.3, and looks 6 m further up the road, so you're bigger and sit lower in the view. Standing still or high in the air it hangs back as before (src/feel.ts `chaseRun`).
- In a hard turn it rises and hangs back again by about 2 m, so the curve you've carved stays in view (`chaseTurn`).
- The view widens by 12 degrees flat out instead of about 4 (not with Reduce motion).
- Faint streaks of air near top speed, full on Turbo (`groundRush`), drawn by the dive streaks flyers already had.
- The camera's turning speed is as it was, because steering follows it.
- Reduce motion holds the camera at its standing distance, with no widening.
- Trees standing between the camera and you go down to a hint (6% of their pixels) instead of a quarter, so they no longer lie over you like a milky film (src/world.ts `SEE_FADE`). Won its own ship gate on the straight.

Ship gate, first try (6.4 m back, 3.1 m up, no rise in turns): lost the turn. "So low and close that the ground behind the kart is cropped, so the drift arc and skid marks barely read." Not shipped.

Ship gate, second try: won the turn and the straight. The old lost for "a small toy in a wide field and never gains presence" and "a small, static, dead-centre figure with little weight or sense of speed".

Bar gate, against Rocket League (the straight): lost. "Near-identical upright rear pose for all 12 frames ... no body roll, squat ... just flat untextured white cubes for dust while tree canopies dither across the driver."

## Round 3: weight and dust

Gap: "no body roll, squat ... just flat untextured white cubes for dust."

What changed:

- A ride rocks back further on its wheels as it pulls away and dips further braking (up to about 14 degrees, from 9), a touch springier, and rolls a quarter harder into turns.
- The back wheels raise soft puffs of dust (powder on snow): a haze at speed, thick pulling away or in a hard turn (src/feel.ts `wheelDust`). They're the puffs helicopters already blow up. The cubes thrown with it are cut by 88% there. Mud, water and lava spray as before.

Ship gate: won the turn, the straight and a phone-size frame of the turn at Normal graphics. The old lost for "a sparse scatter of flat, hard-edged white squares that read as untextured placeholder particles" and "large, opaque, hard-edged white polygons ... looking like litter instead of dust".

Bar gate, against Rocket League (the turn): lost. "The kart stays locked mid-frame at a constant size through the whole turn ... Add ... a lateral camera lag that lets the kart swing off-centre in turns ... and bright, long-lived drift and boost trails."

Checked this round: headless Chromium's software GPU can force Low graphics, but these captures report a real GPU name, and the game confirms it drew High and Normal as asked. No round so far was judged on Low.

## Round 4: swing wide, and bright trails

Gap: "the kart stays locked mid-frame ... add a lateral camera lag that lets the kart swing off-centre in turns ... and bright, long-lived drift and boost trails." New shot, **Turbo down the straight** (Turbo switched on at 1 s; frames from 1.1 s).

What changed:

- In a hard turn the camera slides up to 2.2 m toward the inside, so you swing out wide in the view and ease back as you straighten up (src/feel.ts `CHASE_SWING`). It slides without turning, so steering is exactly as it was. Off with Reduce motion.
- Back wheels leave bright ribbons in the team's color on Turbo and in the hardest turns at speed, on every ride (src/drivetrail.ts). One mesh, one draw, 32 wheels at once at most, gone in under a second, half as strong with Calm effects.
- Turbo's streaks of air are less than half as strong: round 2's were thick white slabs up close.

Ship gate: won the turn, Turbo and a phone-size frame of the turn at Normal graphics. The old lost for "thin, faint grey marks and weak dust that sink into the grass, so the kart seems to rotate in place" and "thick, hard-edged white slabs, one of which sits over the kart's rear".

Bar gate, against Rocket League (the turn): lost. "Only flat, matte blue ribbon trails and faint tan dust ... add emissive exhaust and drift sparks ... and streaking ground detail near the lens."

## Round 5: flames, sparks and rushing ground

First, round 4's ribbons in a crowd: 10 a side, 20 rides bunched up on Turbo, phone size, Normal graphics. One extra draw; with its pool full the ribbons take about 0.1 ms of CPU a frame on the test machine (not a phone). Flags, rivals and the HUD all stay clear. Ribbons lie flat on the ground and missile smoke hangs in the air, so they don't read alike; no missile was in the shot, so that is from the design, not a frame.

Gap: "add emissive exhaust and drift sparks ... and streaking ground detail near the lens."

What changed (src/driveglow.ts, all one mesh and one draw):

- Turbo blows two flames out of the back of anything on wheels: white hot, gold, ember, then the team's color. The red cubes those rides dropped on Turbo are gone.
- In the hardest turns golden sparks fly back and out from the back wheels.
- Near top speed, faint streaks of ground rush past to either side of you, never across you. Off with Reduce motion, half as strong with Calm effects.

Ship gate: won the turn, Turbo and a phone-size frame of the turn at Normal graphics. The old lost for "faint, soft tan haze and clean blue ribbons, so the turn reads as gliding" and "no visible thrust source ... red cubes dribble out behind it".

Bar gate, against Rocket League (Turbo down the straight): lost. "Pinned to the same screen spot at the same size and dead-on rear angle for about ten straight frames ... Add spring-damped camera lag with a boost FOV kick and pull-back ... and replace the flat, opaque blue ribbon trails with tapering, emissive ones that break up with speed."

## Round 6: Turbo's kick, and ribbons with body

Gap: no camera kick as Turbo starts, and "flat, opaque blue ribbon trails".

Ship gate, first try: lost all three. The camera fell 3 m back as Turbo started and the ribbons had soft, see-through edges. "Lets the kart shrink to a tiny figure in the mid-distance, so the exhaust flare loses its impact" and "the blue ribbons sink into brown dust and shadow". Not shipped.

What changed, second try:

- As Turbo starts the view bursts about 17 degrees wider while the camera comes in, so the world rushes away at the edges and you stay as big; then it settles a little wider until Turbo ends (src/feel.ts `surgeStep`). None with Reduce motion, and half as wide with Calm effects. The camera never turns for it, so steering is as it was.
- Turbo's flames burst out at nearly twice their size for the first half second.
- Ribbons are rounded, with a raised, brighter middle that is white hot at the wheel. They narrow, lift and break up as they fade, and draw over the dust instead of under it.

Ship gate: won the turn, Turbo and a phone-size frame of Turbo at Normal graphics. The old lost for "only one rear wheel lays a solid blue ribbon while the other is a washed-out dust smear" and "no ignition hit ... it reads as cruising rather than a launch".

Bar gate, against Rocket League (Turbo): lost. "Rigidly upright and locked to screen centre ... no body pitch, squat, roll or camera lag ... keep tree canopies out of the camera path instead of screen-door dithering them across the driver."

## Round 7: bodies on springs, and trees that duck

Gap: "rigidly upright ... no body pitch, squat, roll" and "tree canopies ... screen-door dithering them across the driver."

What changed:

- Everything that drives on the ground has a body on springs over its wheels (src/suspension.ts). The nose dips braking, lifts pulling away and is thrown up as Turbo kicks in; the body rolls to the outside of a turn; a landing or a bump drops it, and it comes back up past level and settles. Before, the whole ride tipped into the turn and sank its near wheels in the grass.
- Wheels, axles and tracks stay on the ground under it, and the front wheels turn into the corner. The driver goes along, head a beat behind.
- Karts are quick and lively; the tank, the bulldozer and the Big Rig lean about half as far and slower (the trailer stays level behind the cab, the blade level over the ground); the patrol truck is in between. The motorcycle and the snowmobile still lean their own way.
- It's worked out from how a rider is seen to move, so rivals, friends online and replays have it with nothing sent. Reduce motion: half the lean and no swing.
- A tree that comes between the camera and you shrinks to the ground before it's over you, and is back up once you're past (src/feel.ts `sightFade`). No dots, and no second, see-through copy of every tree.

Cost, both builds taking turns on the same match (on the test machine, not a phone): outside the GPU the same as before (1.3 ms a frame in a duel, 3.3 with 20 rides bunched up, 5 with 64 a side); the whole frame, on its software GPU, 0 to 5% less; 9 to 12 draws fewer except in the duel, where they're level. The springs take half a microsecond a rider and allocate nothing. Past 55 m they don't run.

Ship gate: won the turn at Normal and at High, Turbo with a hard stop, and a landing, at phone size (one judge, six frames of each). The old lost for "the kart tips about 25 degrees into the corner like a motorbike, hiding its wheels and dropping a rear fender to the grass" and "a large dotted ghost of another tree hangs just left of the kart". Of the new: "B's roll to the outside is so slight that the cornering force is hard to read."

Bar gate, against Rocket League (a landing and driving off on a boost): lost. "Build one landing spring driven by the fall speed at touchdown: it pushes the kart's body down onto its wheels by about a third of a wheel's height within 0.1 s, lets it rise a little past rest, settles it by 0.4 s (starting values to tune), and dips the chase camera at the same moment. Let that camera trail the fall instead of staying locked to the kart, so the kart visibly drops through the frame before it hits." The spring is there (0.17 m at most), but it hardly shows from behind: next it's the camera's turn. A board in Rocket League's arena has its name on it, so this pair wasn't truly blind.

## Round 8: the camera lands after you

Gap: "Let that camera trail the fall instead of staying locked to the kart, so the kart visibly drops through the frame before it hits", and "dips the chase camera at the same moment."

What changed (src/feel.ts `Landing`):

- From the top of a jump the camera hangs back as you fall, up to 1.08 m over its place, so you sink through the picture: 46 pixels of 430 in an ordinary hop, where it was 15. At the lowest point of a 5 m fall the whole kart still shows, its wheels 47 pixels over the bottom edge.
- As you land it comes down after you, dips under its place at 0.12 s (0.29 m after a hop, never more than 0.32), and has settled by 0.4 s.
- It slides without turning, and only for a landing harder than 4 m/s, so a bump doesn't bob the view.
- While you're shooting, and for half a second after, it holds still. Start shooting on the way down or in the dip, and it eases to its place instead of jumping there.
- None of it with Reduce motion, and less with the screen shake turned down. What flies, the ship and the frog form's bounds keep their own views.

Cost: one spring and one look-up of the ground's height a frame, nothing drawn and nothing allocated.

Ship gate, against round 7 (one judge, 8 frames of each): won an ordinary hop (85% sure) and a 5 m fall (65%). The old one "seems to hover and the ground comes to meet it". Of the new: "by +0.03 the kart has already been carried nearly a tenth of the frame back up, so the hit reads partly as a bounce", and in the big fall "the bottom edge cuts off the ring until touchdown." No bar gate this round.

Next gap: "At contact, freeze the camera's height for about 0.08 s (a little longer for harder falls) so the squashed kart stays at its lowest point on screen, then lower the camera to rest over about 0.2 s with one small overshoot."
