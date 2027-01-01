# Dogfights lane

Flyers fighting flyers, in planes and helicopters: the chase, the lock, the escape, the reversal and the kill. The bar is Ace Combat 7: Skies Unknown (Steam 502500), for the drama and readability of a chase. We're cute and toy-like: the aim is its thrill, framing and clarity, not its look.

It starts from #143, which gave you a choice in a dogfight: leave it (roll, loop, boost, a helicopter's quick climb or drop, flares) or stay in it (hold FIRE to stay on a rival's tail).

Judged on motion, not stills. Each shot is 12 frames 100 ms apart, tiled into one contact sheet per side. Ours are played headless at phone size (932x430) on Normal graphics, on a steady 60 fps clock with the same seed and the same held controls, so two builds replay the same moment. Frames come straight off the 3D canvas, so there's no HUD. Ace Combat 7's side is 12 consecutive frames from its official trailers, and both sides get the same crop. One fresh judge a gate, at most two shots a gate. The frames themselves are kept out of git.

Shots, all on Home Isle in an Eagle against a CPU Bat (Medium), everyone else out of the way:

- **On your tail:** the Bat starts 10 m behind you and you weave gently.
- **Shaking them off:** the same, then a barrel roll (and one with a loop).
- **On their tail:** you start 12 m behind the Bat, steer after it and hold FIRE.
- **A missile after you:** a Jet Raven behind you with its missile ready.
- **Helicopters:** two Apache Parrots nose to nose.

The play gate is a simulator: 60 one-on-one fights a row at Easy, Medium and Hard, 20 seconds each, six pairings of planes (or of helicopters). The rival starts 10 m behind. The person sees the warning, takes 0.4 s to act on it, and flies the way a thumb does: a little late and never quite straight. Escapes are flown the way the warning suggests. "Reversed" is how often you end up behind the one who was chasing you.

## Round 0: where we start

Bar gate, "on their tail" against a chase in Ace Combat 7: lost.

- "The camera never holds the pursuit. The rival leads for about three frames, then drops below the player, nearer the lens and larger, and overlaps the player by frames 11-12. It reads as two characters hovering together, or the rival doing the chasing. Build a target-locked chase camera: low and close behind the player ... rival always ahead in the upper centre and visibly smaller. Keep a minimum trailing gap ..."

Measured: a chasing CPU flew at a spot 3 m in front of your nose, flat out, so it flew into you and stayed there. Staying in a fight on Medium, the two of you spent 7 of 20 seconds within 3 m of each other, and 8% of fights ended with you knocking it out.

## Round 1: a camera for the chase, and rivals who chase you like pilots

What changed:

- **The view on a rival's tail** comes in low and close behind you, with the rival above your head. As they break away it swings after them.
- **The view with a rival on yours** drops back past them, so you see who it is and how close they've got. They sit low in the middle, clear of the stick and the buttons, and it's mirrored for left-handed play.
- **The horizon tips over** as you turn and roll, and planes bank about twice as hard, so you can see which way a rival is breaking.
- **CPU planes after a person in a plane fly like pilots.** On your tail they sit about 8 m back and match your speed. Nose to nose they break past and come round for your tail. They turn at 40% (clumsiest) to 80% (sharpest) of what their ride can do, so turning tighter than them is how you get behind them.

Unchanged: the controls, the escapes, damage, your own flying, any fight with a helicopter in it (it gets the new view only), and CPUs fighting each other. Reduce motion keeps the view it always had.

Ship gate, blind against main, "on your tail" and "on their tail": **won both scenes.**

- "B wins both scenes. Its lower, closer camera makes the rival loom behind the player and the eagle dominate the hunt, with shots, hit flashes and a tilting horizon adding drama."
- On main: "A's camera is too high and far: birds span about a tenth of the frame's width and merge into one dark blob by mid-scene, both times."
- Still wrong with ours: "The chaser still partly hides its prey at the payoff ... Offset the camera sideways so both stay visible."

Bar gate, blind against Ace Combat 7, "on their tail" against its F-16 chase and "shaking them off" against its hard roll: **lost.** The chase went to us, "narrowly ... where you see the rival ahead taking hits". The roll went to them.

- "B's camera reacts too late to the roll. For the first five frames the horizon stays level and the background barely moves, while the player, about half its chase-scene size, tumbles on the spot. Bank and push in from the first frame, keeping the player at least a third of the frame high."

Play gate, planes, main then ours. Knocked out: how many of 60 people were, in 20 seconds. Kills: how many knocked the rival out.

| What the person does | Easy: knocked out | kills | Medium: knocked out | kills | Hard: knocked out | kills |
|---|---|---|---|---|---|---|
| Nothing | 100% → 100% | 0 | 100% → 100% | 0 | 100% → 100% | 0 |
| Boost away | 55% → 37% | 0 | 68% → 63% | 0 | 82% → 73% | 0 |
| Loop | 17% → 13% | 0 | 15% → 10% | 0 | 13% → 10% | 0 |
| Barrel roll | 10% → 10% | 0 | 23% → 17% | 0 | 18% → 13% | 0 |
| Every escape in turn | 15% → 10% | 0 | 25% → 15% | 0 | 15% → 13% | 0 |
| Stay in, holding FIRE | 17% → 5% | 12% → 70% | 7% → 5% | 8% → 35% | 7% → 12% | 17% → 23% |
| Stay in, and loop or roll when warned | 5% → 0% | 17% → 75% | 7% → 2% | 8% → 35% | 3% → 0% | 17% → 32% |

| Staying in, main then ours | Easy | Medium | Hard |
|---|---|---|---|
| Seconds to your kill | 13.9 → 12.1 | 16.2 → 12.8 | 15.7 → 13.3 |
| Seconds you spend on their tail | 1.1 → 7.4 | 1.5 → 6.2 | 2.4 → 4.5 |
| Seconds tangled within 3 m | 4.8 → 0.4 | 7.3 → 0.8 | 5.8 → 0.6 |
| Fights you reverse | 87% → 95% | 95% → 97% | 98% → 80% |

- Doing nothing still gets you knocked out in 3 to 3.5 seconds at every level.
- Helicopter fights come out the same as on main, to the last digit. A first try had CPU planes flying this way against helicopters too: the slower helicopter could no longer hit them (28% kills down to 2% on Medium), so it was dropped, and a test keeps it that way.
- All-CPU matches play out identically (8 of 8, 10 a side).
- 60 matches, 10 a side at Medium for 4 minutes, with a scripted person flying an Eagle: flags banked 4.4 → 4.6 (± 0.5), flags grabbed 18.9 → 18.6 (± 1.1), rival flyers the person knocks out 7.3 → 8.3 (± 0.9), and never more than three rivals after them at once on either.

Next: the roll. The camera has to tip and push in from its first frame.

## Round 2: a barrel roll throws the whole view over with you

The gap, from round 1's bar gate: the camera reacted too late to the roll, with a level horizon for its first five frames and you small in the middle of it.

What changed:

- **A barrel roll punches the view in** close behind you and throws the horizon hard over the way you roll, both from its first frames. You stay near the middle of the picture, more than twice the size you were.
- **It draws back out while you're still coming round**, in time to show the rival you shook, and it keeps clear of them if they come right by.
- **A rival further back on your tail is in the picture too:** up to 14 m, where it was 9.5 m.
- **Wingtip trails bend smoothly** round a roll. They used to turn in straight pieces.
- **A ROLL or LOOP pressed as you're hit isn't lost.** A hit makes you flinch for about a third of a second and used to swallow the press. Now it goes off the moment you can fly again.

Unchanged: how a roll or a loop flies, what it shakes off, how long it takes to come back, and every CPU. Reduce motion keeps the view it always had.

Ship gate, blind against round 1, a roll to the right on Home Isle and one to the left on the Reef: **lost the first try, won the second.**

- First try: "The player also gets cut off at the bottom edge mid-roll", and no pursuer to be seen in the first scene. It did hit harder: "A's close, violent roll hits much harder." So the view now looks right at you, and draws back sooner.
- Second try: "The roll hits instantly: within 100 ms the horizon whips roughly 40 degrees and debris flies past the lens. In the top scene the pursuer bursts in at the right edge, sweeps over the player and exits through the top." The second scene went to round 1, "which stages a cleaner overshoot".
- Round 1's gap: "No punch: it eases into a gentle bank."
- Still wrong with ours: "The pursuer largely covers the player for about 300 ms mid-roll. In the bottom scene both end up tiny and he never leaves, so the escape has no payoff."

Bar gate, blind against Ace Combat 7, the same two scenes as round 1: **lost both tries.** The first try took the chase, "narrowly", and the second lost both scenes.

- First try, on the roll: "In frames 4 to 6 the owl slides into the bottom and right edges, partly out of view. Its trail then kinks into straight-sided shapes." Both are fixed in the second try.
- Second try: "A's roll starts well (frames 2-5: hard horizon tilt, trees close), then falls apart." And the gap: "A's camera loses the fight. In the chase, the rival drops from ahead to between lens and player by frame 6, so pursuit reads as hovering. In the roll it crowds the lens again (frames 6-10), and the player ends up tiny."

Play gate. The only thing that plays differently is the press that isn't lost, so this is someone pressing the button once when they're warned, and again if the rival is still there. The same 60 fights a row, round 1 then ours:

| Knocked out in 20 seconds | Easy | Medium | Hard |
|---|---|---|---|
| Barrel roll, one press at a time | 12% → 10% | 17% → 17% | 20% → 13% |
| Loop, one press at a time | 15% → 13% | 18% → 10% | 13% → 10% |
| Presses that came mid-flinch, roll and loop | 1%, 1% | 1%, 6% | 6%, 1% |

- That's 57 knock-outs in 360 fights down to 44, all from the few presses that came mid-flinch.
- Fights reversed didn't move: 22%, 27% and 35% → 37% with a roll, 78%, 95% and 92% with a loop.
- Round 1's table above still holds as it is. It presses the button at every step, so it never lost one.

### With the Night Bat's bomber

The Bat got a bomber (#165) while this was waiting to go in: a wide plane that hunts from 2.4 m above its prey, with a belly gun that points down and level. Merging the two, by test and by eye (not judged again):

- **Hunting something below you, the view climbs** to see it over your own back, and looks down more; for the bomber it climbs a little more again. Before this your own wings hid the rival 5 to 10 m ahead completely.
- **A bomber below you isn't on your tail.** Its belly gun can't reach up at you, so climbing over one really does end the chase, and the warning now says so. Flying its sniping run, its gun points down out of its side, so then it isn't on your tail from anywhere.
- **Down the sniping sights, and looking back at your nuke,** the horizon stays level and the view doesn't swing after a rival.
- A roll, a loop and a press held through a flinch work the same on the bomber as on any plane.

With the bomber about, a hit is more likely to land just as you press, so holding the press counts for more. The same 60 fights a row as above, main then ours:

| Knocked out in 20 seconds | Easy | Medium | Hard |
|---|---|---|---|
| Barrel roll, one press at a time | 18% → 12% | 32% → 25% | 33% → 18% |
| Loop, one press at a time | 28% → 23% | 33% → 18% | 32% → 28% |

- That's 106 knock-outs in 360 fights down to 75. Before the bomber it was 57 down to 44.
- Fights reversed moved by 5 points at most: 23%, 28% and 27% → 32% with a roll, 82%, 93% → 95% and 90% → 92% with a loop.
- Seen on main, and not touched here: a person flying the bomber who stays in a fight nearly always wins it (100% against an Eagle at every level, 83% to 98% against a Raven). That's a sure win, so it needs a round of its own.

## Round 3: hunted, you can see them and you

Two gaps. From round 2's bar gate: "the rival drops from ahead to between lens and player by frame 6, so pursuit reads as hovering." And from playing it on a phone: ON YOUR TAIL shows from about 29 m, but nothing said who it was until they were close.

What changed:

- **The view circles to the side they aren't on,** just far enough to show a gap between the two of you, and stays as near to them. It only changes sides once they've clearly drifted over.
- **You're both bigger.** The view takes in a little less while it's back there, and opens wide again the moment you roll or loop.
- **Neither of you is cut off at the bottom.** It looks down more, and it goes down with one who's below you.
- **Shake them off and it turns to them** as they fly on past, because now you can go after them.
- **The warning says who it is:** their face, their name and how far back they are. Up to 14 m back they're in the picture. Further back than that they'd only be a speck, so the view waits where it always is.
- **The arrows round the screen** go by where the view looks. The one to a rival on your tail used to go by your heading.

One small change to the HUD, which is another lane's: with a face, a name and a distance in it the warning is longer, so on a narrow phone held sideways (760 px across or less) it stands beside LOOP and never under it, in either hand's layout. On the smallest phones, and held upright, the face alone says who. Measured at eight screen sizes, in a plane and in a helicopter: it covers no thumb button. In a helicopter it used to lie over one at 568 px across.

How clearly you see it, over 1,080 fights a build (Easy, Medium and Hard, 7 m up and 2.2 m up, six ways of flying), played through the game's own camera. Round 2, then ours:

| With one on your tail | Round 2 | Ours |
|---|---|---|
| The two of you clearly apart | 36% of the time | 80% |
| One shape, one of you over the other | 34% | 5% |
| How long each overlap lasts | 0.84 s | 0.43 s |
| Your share of the picture's height | 13% | 21% |
| Theirs | 23% | 37% |
| Weaving hard, clearly apart | 33% | 72% |

| Just after you shake them off | Round 2 | Ours |
|---|---|---|
| They're in the picture | 25% of the time | 37% |
| Your share of the picture's height | 14% | 22% |

The view changes sides about 14 times a minute with someone on your tail, and turns a little more: 40 degrees a second, where it was 32.

Ship gate, blind against round 2, the Bat on an Eagle's tail and an Eagle on a Raven's: **won both, first try.**

- "The camera is close enough to read the chase on a phone. In scene 1, frames 7-12, the rival looms larger, its tracers point straight at the player, and the two nearly touch by the hit flash in frame 12. In scene 2, frames 4-8, the player is lifted clear against the sky with the rival big in the foreground, so who is hunting whom is obvious."
- Round 2's gap: "You lose the player. They are mostly hidden behind the rival in scene 1, frames 9-12, and a speck among the trees throughout scene 2."
- Still wrong with ours: "Weak speed. In scene 1, frames 3-10, the trees and landing pad barely shift behind flyers holding almost fixed screen positions, so they seem to hover."

Bar gate, blind against Ace Combat 7, the same two scenes as rounds 1 and 2: **lost, "a narrow win on speed and force".** The barrel roll went to us for the first time, and the chase to them.

- "B keeps both flyers readable, and its overshoot (bottom, frames 5-7) is the best beat in either sheet. But tracer slabs cover the bird just before it (2-4) and the exit goes slack (8-12)."
- "B's chase doesn't travel. The same tree and landing pad stay under the pair through frame 10 and the gap barely changes, so it reads as hovering. Put the camera behind them, make ground objects sweep past in a few frames, and visibly close the gap."

Play gate: nothing plays differently. This round is the view and the warning's words, and leaves how anyone flies, shoots or gets away alone.

Next: CPU pilots who take on the Night Bat's bomber from above, where its belly gun can't reach. After that, a chase that travels: speed you can feel.

### Held for one fix: their shots filled the lens

Playing it before it went in turned this up: with a rival 14 to 29 m back, too far to frame, their shots went right by the camera as big slabs that could cover you and most of the picture. Round 3 had the view wait lower over you there, and as you fly down a slope their stream passes 2 to 3 m over you, just where the view was.

- **It waits higher,** at least 4.8 m over you, and goes up when they're above you, so it stands well off the line between their gun and you.
- **A shot going by within 7 m of the lens is drawn thinner,** the closer the thinner, in every view and for everyone's shots but your own. Only how it looks: where it goes and what it hits are the same.

The bomber held behind you, 1 m higher and firing for 15 seconds at each distance. The widest shot on screen, as a share of the picture's height, on average and at worst:

| How far back | Before round 3 | Round 3 as first sent in | Now |
|---|---|---|---|
| 10 m, in the picture | 3%, 7% | 4%, 6% | 4%, 5% |
| 14 m, in the picture since round 3 | 5%, 8% | 5%, 9% | 5%, 6% |
| 18 m | 5%, 13% | 7%, 51% | 3%, 5% |
| 20 m | 5%, 20% | 13%, all of it | 3%, 6% |
| 24 m | 5%, 14% | 13%, all of it | 3%, 6% |
| 28 m | 5%, 31% | 12%, all of it | 3%, 8% |

The Raven's and the Eagle's shots come out the same way, and so does weaving. The close view, with them in the picture, is as it was judged.

With the Night Bat's side gun (#166), which went in while this was being fixed: the view goes from the chase into the sights and back out in about a third of a second, and one that's on its sniping run isn't on your tail, as it can only fire down. The sights bring up their own words when you're hit, right where the warning is, so the warning steps aside while they're up.

## Round 4: rivals take on your bomber from above

The gap came out of round 2's play gate. Flying the Night Bat's bomber and staying in the fight was a sure win: a Hard Raven lost 92% of those fights, and an Eagle never won one at any level. The bomber's gun points down and level, and CPU pilots flew straight into it. The game's owner asked for pilots who come at it from above, where it can't point, with the bomber itself left alone; and later for the Eagle's confetti, which is slow, to do it more harm.

**How a CPU plane fights a bomber that a person flies, on Medium and Hard:**

- **It gets above you,** up where your belly gun can't point, and comes down at you guns going. If you're too high to climb past, it dives under you and comes up behind.
- **It flies in passes.** It breaks off a third of a second before you'd meet and goes by wide, then loops straight back over the top or comes round again. If it's about to end up behind you, it brakes and lets you fly by, so the next pass comes from in front.
- **It stays near you** between passes, and saves its boost for the dive under you.
- **It fights fair.** It holds its fire till you've had it in front of you, or been warned of it, for a fifth of a second, and while it's upside down in a loop.
- **It keeps the fight over the map,** and never hangs at the edge.
- Hard pilots do this all the time, Medium ones in spells. **Easy ones never do, however big the battle.** (That goes by the match's level. The bigger the teams, the closer an Easy pilot's skill gets to a Medium one's, so going by skill would have let them.)

**The Eagle's confetti:** a pass only has time for a few bits to land, and it takes five to cost a heart. So each bit of a CPU Eagle's that lands on a person's bomber costs half a heart: two and a half times as much. It doesn't make you flinch. Smaller boosts did next to nothing (an Eagle won 3% at most). By itself it would have taken five times; what made the rest was the Eagle easing off as it lines up, for longer to shoot. Only the Eagle, only flown by the computer, only against the bomber, only if a person flies it, only on Medium and Hard.

> Since then the Eagle has become the Stealth Eagle, with a mini gun, a lock-on laser and a bombing run in place of its confetti. The rule carries over: six rounds from a computer's Eagle cost a person's bomber a whole heart on Medium and Hard, where five cost anyone else half, and they never make you flinch. It flies the same way against your bomber, and points its gun up and down too. Over 240 fights a row, run the same way on both builds, before → now: Hard, quick hands 8 / 88 / 4 → 0 / 94 / 6, casual 39 / 33 / 28 → 23 / 40 / 37, dodging 3 / 96 / 2 → 3 / 94 / 3; Medium within 3 points in every row. With a Raven beside it (160 fights), dodging, and saving the dodge for the laser's last half second, you're knocked out 24 → 27% on Hard and 9 → 14% on Medium. Dodge the laser too early and that's about half on Hard.

**The bomber's guns, hearts, speed and nuke are as they were.** Tests hold all of this in place, the bomber's numbers included.

**You're warned from the side too.** ON YOUR TAIL now says ON YOUR LEFT or ON YOUR RIGHT for one bearing down on your bomber from there, and HEAD ON down the sniper's sights, which look out of the side. It's the one message line of #193, checked at six phone sizes, upright and sideways: clear of the thumb buttons, of your animal and of the ground ahead. On a phone the side warnings leave the distance off, so they fit.

**The view keeps the whole of your bomber in the picture.** Looking up at a rival above, it dropped you out of the bottom: just a wing at the edge. It never looks up that far now, and it drops back and comes down lower behind the bomber as a rival gets over it. From every other plane and helicopter the view is as it was.

### Play gate

240 one-on-one fights a row, up to 40 seconds each, from starts drawn at random. You're knocked out / you win / neither. "Quick hands" turns after the rival a fifth of a second late with FIRE held, "casual" two fifths and looser, and "dodges" gets away when it's warned.

| Rival | You | Before | New flying | And the Eagle's confetti |
|---|---|---|---|---|
| Hard Raven | stay, quick hands | 8 / 92 / 0% | 9 / 54 / 37% | the same |
| | stay, casual | 6 / 93 / 0% | 25 / 22 / 52% | the same |
| | dodge | 0 / 100 / 0% | 0 / 94 / 6% | the same |
| Medium Raven | stay, quick hands | 11 / 89 / 0% | 5 / 92 / 3% | the same |
| | stay, casual | 9 / 91 / 0% | 12 / 78 / 10% | the same |
| | dodge | 0 / 100 / 0% | 0 / 100 / 0% | the same |
| Hard Eagle | stay, quick hands | 0 / 100 / 0% | 0 / 92 / 8% | 5 / 88 / 6% |
| | stay, casual | 0 / 100 / 0% | 0 / 35 / 64% | 22 / 28 / 50% |
| | dodge | 0 / 100 / 0% | 0 / 100 / 0% | 2 / 98 / 0% |
| Medium Eagle | stay, quick hands | 0 / 100 / 0% | 0 / 99 / 1% | 2 / 97 / 1% |
| | stay, casual | 0 / 100 / 0% | 0 / 88 / 12% | 5 / 88 / 7% |
| | dodge | 0 / 100 / 0% | 0 / 100 / 0% | 1 / 99 / 0% |
| Easy, either | any | Raven 10 / 90, 7 / 93, 0 / 100; Eagle 0 / 100 | the same | the same |

Staying in with any other plane, a Hard Raven knocks you out 14% to 18% of the time.

- **Seen or warned of before it hits you:** 98% to 100% of attacks, by 0.3 seconds at least, through the game's own camera.
- **The ways out still work.** Knocked out in 20 seconds by a Hard Raven, before → now: doing nothing 100 → 94%, boost 75 → 73%, loop 37 → 33%, roll 28 → 29%, all of them in turn 0 → 0%, staying in 6 → 8%. Easy Ravens fly as they did, but as you're warned from the side too, a boost gets you away from one a little more often (knocked out 18 → 16%).
- **Two at once is a real risk now,** as it is in other planes. A Hard Raven and Eagle together knock out a bomber that stays in 88% to 90% of the time (29% to 34% before; 78% to 96% for the other planes), and one that dodges 13% (0% before; 0% to 9%). On Medium it's 61% to 70% staying in (30% to 33% before) and 3% dodging, where the other planes get 68% to 89% and 4% to 6%.
- **Everyone else's fights are as they were.** Of 108 pairings of planes, helicopters and levels, 102 come out exactly the same; the six that don't are this bomber against an Eagle, a Glide Fish and a Raven on Medium and Hard. So do all 24 matches with no person in a bomber, carriers included.
- **Pilots still play the flag.** 10 a side with a person in the bomber: captures a match 3.08 → 3.07 on Hard and 3.33 → 3.24 on Medium (96 matches each, give or take 0.14), and flags taken by flyers 5.77 → 5.42 and 5.67 → 5.68 (give or take 0.2). All 32 Easy matches come out the same.

### Ship gate, blind against main: won, on the fourth try

1. **Thrown out.** Ours won, but main's Raven had missed its attack in the clip, so it wasn't a fair pair.
2. **Lost.** "The eagle is off screen for five straight frames, leaving the bomber alone in a tangle of white trails."
3. **Lost.** "No fight on screen. The bomber is just a wing at the bottom edge; the jet is missing (1), clipped (2-3), then a dark speck on grey cloud (4)."
4. **Won.** "B keeps both fighters readable and shows real attacks. Its eagle breaks away, swings wide on the right, turns nose-in and charges back into the bomber, and the smoke trail draws the whole path. Its jet circles overhead, then drops onto the player from above without leaving the screen."

After the second, rivals fought closer in. After the third came the view: my own measure of a good picture had the bomber a third smaller than it's drawn, so it never saw it cut off. Counted at its true size, these are the attacks where you can both be seen clearly in at least 8 of 12 frames (80 fights a row, on Hard):

| | Main | New flying, old view | New flying, new view |
|---|---|---|---|
| Raven, quick hands | 44% | 51% | 89% |
| Raven, casual | 60% | 22% | 75% |
| Eagle, quick hands | 73% | 60% | 94% |
| Eagle, casual | 71% | 25% | 80% |

For the fourth the clips were picked by a rule set beforehand: three starts drawn by number, the same for both builds, the first attack in each (if somebody was knocked out before there was one, the next number), and each build's middle one of the three.

Still wrong with ours: "Top scene, frames 5-8: the jet hangs in one spot on screen, small, first veiled by smoke and then edge-on, so it looks parked instead of dangerous." And main's jet "swells to fill the right of the screen and fires a glowing red bolt past the bomber", the most forceful moment on either sheet.

### Bar gate, blind against Ace Combat 7: lost, both scenes

A rival attacking from above, and one coming round nose-on, against two attacks from the second official trailer; 8 frames each. Ours are the same starts the ship gate's rule picked.

- "B's rival grows with the threat. Top: a speck among the rocks (frame 1), it fills the upper frame by 7 as a missile slashes past both planes, then sweeps overhead as the camera rolls (8)."
- Ours "shows the attack more plainly (tracer in top 4, hit spark in bottom 6), but top 6-8 fuses two dark planes into one shape, bottom 3-4 crops the rival at the frame edge, and looping white trails clutter every frame."
- The gap: "The rival shrinks as it attacks: roughly 20% of frame width in frame 2, about 10% when it hits. Reverse that: start far, close fast, fire when it spans a third of the frame, clear of the player's silhouette."

Next: an attack that grows. The rival starts further off, comes in fast and is at its biggest as it goes by, and the chase travels. Also seen this round and left for later: a rival with the bomber close on its tail can fly straight on in front of the belly gun instead of breaking away, because it's waiting to get clear and never does.


## Round 5: a chase that goes somewhere

The gap came out of round 3's bar gate: "B's chase doesn't travel. The same tree and landing pad stay under the pair through frame 10 and the gap barely changes, so it reads as hovering. Put the camera behind them, make ground objects sweep past in a few frames, and visibly close the gap."

**With you on its tail in a plane, a CPU plane runs for it.** It goes low, just over the trees, weaving, the better the pilot the harder, and bends its line to stay over the island and off the map's edge. It eases off for you if you're far back, so you do close in. After about 2.6 seconds (the best pilots) to 4 (the clumsiest) it breaks. It breaks at once if you get within 5 m, and a good pilot does if you hit it. Good ones loop back over you, onto your tail. Then it fights you for 4 seconds before it would run again. It never runs while either of you has a flag, or from the Night Bat's bomber.

**Hold FIRE behind a rival plane and you fly in its wake,** up to 40% faster than your top speed, till you're 7 m behind it. If it boosts it breaks out of the wake. There's none for whoever has a flag, or is after one. You settle 2.8 m under it, where you were level with it before, so it's clear above you in the picture, and your guns reach up that far (4 m, from 2) at the plane you're on. This goes for people chasing people too, so online play has a new version number, 16: a phone with the old one can't join a room with the new.

**The Stealth Eagle's rider aims by hand,** as FIRE never flies that plane for you, so there's no wake for one and no settling under a rival. A CPU plane with one on its tail makes up for that: it doesn't boost away, it lets them in to about 8 m rather than 12, and it keeps a couple of meters above them, so they see its wings and not only its edge.

**The chase has a view of its own.** It's low behind you on a longer lens. The lens gets longer as you close in, from 16 m behind them to 6, and as you get down under them. Level with them the view stays about as high and as wide as it was, so your own wings don't hide them. As they loop back over you it opens up and stands back, so you see them go. In a fast chase the air streaks past, and trails fade twice as soon, so they don't knot up the picture. With Reduce motion there's none of this: the view stays where it always is.

**Words keep off the rival you're after.** In this round's first version the message along the top stood right across it for up to 24% of a chase, and the RIVAL marker for up to 35%, worst on a small phone held sideways: worse than before, as the rival is bigger and higher in the picture. My first check had only looked at the buttons and the warning, so it took a second look, by the thread that runs this loop, to see it. Now the view keeps the rival below the message, wings and all, by the reach of its own wings. The marker isn't drawn for the one you're after while it's within 26 m and in the picture, nor anywhere it would stand on it. A message that would still land on it waits till it doesn't; only a warning, and the one for when you're knocked out, show wherever they stand.

**A rival that cloaks is let go at once.** The view, the wake, FIRE's pull, the warning and the marker all drop it, whichever of you was after the other, and the picture is the same wherever it goes from there.

**The warning gives good advice about a laser.** Only a dodge in its last half second beats a Stealth Eagle's. So while one is locking on to you the buttons light up in that half second and not before, and "SHOOK THEM OFF!" waits till it can't hit you any more. It used to come up just before the hit: in 28% of fights if you boosted, and 23% if you dodged too early.

**A CPU Raven waits a second after a loop before it lets its missile go** at the one it's fighting, on Easy and Medium. Before this round it could let go while still coming out of the loop, and a chase gives it many more loops.

**A rival far below your bomber stays in the picture.** With one on your tail and 9 m under you, the view swung up at your own bomber, which went behind the score, and the rival was off the bottom. Now it goes up and back and looks down between you both.

**The warning's arrow points where the words say.** It's a proper arrowhead now, a triangle being hard to read. It follows the rival to the end, and when they cross to your other side the warning goes at once.

### Play gate

One-on-one in the planes without the bomber: 9 pairings of the Stealth Eagle, the Raven and the Glide Fish, 120 fights each, so 1,080 a row, up to 40 seconds each, from starts drawn at random, against the main of 31 December. "Quick hands" turns after the rival a fifth of a second late, never quite straight, with FIRE held. "Slow hands" is two fifths late, swings about, holds FIRE throughout and never dodges. In the Eagle both aim by hand, up and down too.

| Before → now | Easy | Medium | Hard |
|---|---|---|---|
| Staying in, quick hands: you're knocked out | 10 → 5% | 18 → 15% | 16 → 17% |
| ...you knock it out | 47 → 75% | 30 → 43% | 27 → 38% |
| ...which takes you | 14.3 → 14.0 s | 17.4 → 17.8 s | 19.2 → 19.3 s |
| Staying in, slow hands: you're knocked out | 22 → 10% | 31 → 24% | 31 → 33% |
| ...you knock it out | 18 → 40% | 4 → 12% | 1 → 7% |
| The hunter becomes the hunted, or back again, in: quick | 52 → 53% | 60 → 63% | 62 → 66% |
| ...slow | 71 → 75% | 77 → 84% | 72 → 81% |
| You're on its tail this much of the fight: quick | 59 → 67% | 36 → 48% | 32 → 43% |
| ...slow | 45 → 58% | 14 → 29% | 10 → 25% |
| Doing nothing: knocked out | 98 → 98% | 100 → 100% | 100 → 100% |
| Only ever rolling | 26 → 26% | 38 → 38% | 37 → 36% |
| Only ever looping | 40 → 39% | 50 → 49% | 50 → 50% |
| Only ever boosting | 68 → 69% | 92 → 92% | 95 → 94% |

Pairing by pairing, knocked out / you win, before → now:

| You, after | Easy, quick | Easy, slow | Medium, quick | Medium, slow | Hard, quick | Hard, slow |
|---|---|---|---|---|---|---|
| A Raven after an Eagle | 0/43 → 0/90 | 0/7 → 1/42 | 0/10 → 0/45 | 0/3 → 0/14 | 0/8 → 0/38 | 0/2 → 1/11 |
| A Raven after a Raven | 7/23 → 7/84 | 12/5 → 11/40 | 13/2 → 9/41 | 25/1 → 33/11 | 17/0 → 20/23 | 16/0 → 51/12 |
| A Raven after a Glide Fish | 23/5 → 10/70 | 67/0 → 37/20 | 47/0 → 45/4 | 78/0 → 75/1 | 43/0 → 48/1 | 62/0 → 66/1 |
| A Glide Fish after an Eagle | 0/100 → 0/100 | 0/79 → 0/94 | 0/100 → 0/98 | 0/20 → 0/36 | 0/96 → 0/100 | 0/3 → 0/21 |
| A Glide Fish after a Raven | 15/85 → 7/93 | 15/62 → 8/89 | 17/83 → 17/83 | 18/8 → 13/44 | 16/83 → 19/80 | 20/2 → 29/15 |
| A Glide Fish after a Glide Fish | 1/95 → 0/100 | 36/7 → 1/69 | 3/77 → 2/92 | 68/0 → 19/4 | 3/52 → 2/81 | 86/0 → 48/2 |
| An Eagle after an Eagle | 0/43 → 0/70 | 0/2 → 0/3 | 0/0 → 0/21 | 0/0 → 0/1 | 0/2 → 0/13 | 0/0 → 0/1 |
| An Eagle after a Raven | 26/24 → 18/44 | 21/0 → 13/1 | 37/0 → 26/5 | 38/0 → 38/0 | 28/0 → 32/2 | 43/0 → 62/0 |
| An Eagle after a Glide Fish | 18/8 → 5/23 | 45/0 → 21/0 | 42/0 → 36/0 | 50/0 → 40/0 | 37/0 → 36/0 | 48/0 → 43/0 |

- **Slow hands and a CPU Raven.** They never dodge, and it now gets round behind them more often. 180 fights each, knocked out / you win:

  | You fly | Medium, quick: before | without the wait | now | Medium, slow: before | without the wait | now | Hard, quick | Hard, slow |
  |---|---|---|---|---|---|---|---|---|
  | A Raven | 12/4 | 12/44 | 10/46 | 24/2 | 45/10 | 34/11 | 17/0 → 19/21 | 16/1 → 49/11 |
  | An Eagle | 36/0 | 38/5 | 25/6 | 36/0 | 54/0 | 38/0 | 28/0 → 31/2 | 41/0 → 63/0 |
  | A Glide Fish | 14/86 | 16/84 | 14/86 | 18/9 | 19/43 | 14/43 | 16/82 → 19/80 | 16/2 → 24/20 |

  The second it waits takes Medium back from 45% to 34% in a Raven. What's left over main there is its guns, which hit about a fifth more often; its missile hits as often as it did. Hard is left as it was built, and it's a good deal harder on somebody who never dodges.
- **One and two rivals at once,** 60 fights a row on Medium and Hard. Against one Raven, a player who dodges when warned is knocked out 0% to 5% of the time (never, before) and in a Raven wins far more often: 25 → 83% on Medium, 8 → 70% on Hard. A Raven and an Eagle together stay about as dangerous as they were: staying in gets quick hands knocked out 67% to 93% of the time (62% to 97% before) and slow ones 37% to 95% (70% to 87%), and dodging when warned 3% to 18% (5% to 18%).
- **People against people.** Someone chased by a person who holds FIRE, 5 pairings, 60 fights each, 20 seconds. An Eagle after anyone: exactly as before, as it has no wake. Flying on, weaving or only rolling: always caught, as before. Only looping: a Raven after an Eagle catches 78 → 40%, a Raven after a Raven 75 → 57%, a Glide Fish after a Raven all of them, as before. Only boosting: 100, 92 and 98% before, now always. All of them in turn: 38 → 2%, 20 → 8%, 62 → 37%. Turning on them: 0 → 2%, 12 → 0%, 100 → 100%.
- **Pilots still play the flag.** Ten a side for 4 minutes, with a person who stays in fights, 168 matches on each: captures 4.94 → 5.04 a match (give or take 0.16), by flyers 2.90 → 2.80 (0.13), flags taken by flyers 8.21 → 7.92 (0.23), and no more rivals after you at once (1.7 → 1.6). In an Eagle captures dipped, 5.48 → 5.07. I ran 36 more matches to check that, and those alone gave 5.39 → 5.25, so it's mostly chance; in a Glide Fish they rose, 4.45 → 4.97. In brackets, each change's give or take:

  | Before → now, a match | Medium, in a Raven (24 matches each) | Medium, in an Eagle (60 matches each) | Medium, in a Glide Fish (60 matches each) | Hard, in a Raven (24 matches each) |
  |---|---|---|---|---|
  | Captures | 4.92 → 4.96 (0.47) | 5.48 → 5.07 (0.23) | 4.45 → 4.97 (0.27) | 4.83 → 5.21 (0.43) |
  | ...by flyers | 3.08 → 3.08 (0.33) | 3.33 → 2.97 (0.22) | 2.40 → 2.48 (0.22) | 2.92 → 2.88 (0.41) |
  | Flags taken by flyers | 8.71 → 8.38 (0.62) | 8.68 → 8.07 (0.37) | 7.47 → 7.38 (0.41) | 8.42 → 8.46 (0.57) |
  | Your knock-outs | 7.58 → 7.25 (0.59) | 4.75 → 4.43 (0.35) | 8.60 → 9.08 (0.44) | 7.62 → 8.54 (0.64) |
  | Times you're knocked out | 3.92 → 4.17 (0.69) | 3.73 → 4.02 (0.49) | 5.00 → 4.48 (0.52) | 3.67 → 4.67 (0.65) |
  | Seconds with one on your tail | 59 → 57 (11) | 50 → 49 (5) | 47 → 38 (4) | 55 → 49 (9) |
  | Most rivals after you at once | 1.6 → 1.5 (0.2) | 1.8 → 1.7 (0.1) | 1.6 → 1.4 (0.1) | 1.8 → 1.7 (0.2) |

- **The bomber and the helicopters fight as they did,** one-on-one and two at once. The table approved for round 4 comes out the same in all 18 rows (240 fights each), and so do all 81 pairings with either in them, at every level, six rows of a Raven and an Eagle together against the bomber, and 42 whole matches with no person in them, or with one in the bomber or a helicopter. With the Stealth Eagle in place of the old one, that table's Eagle rows are now (the same with and without this round): Hard, quick hands 0 / 91 / 9, casual 41 / 28 / 31, dodging 2 / 98 / 0; Medium 0 / 100 / 0, 15 / 82 / 4, 0 / 100 / 0; Easy 0 / 100 / 0. With a Raven beside it, 60 fights a row: knocked out 78% to 87% staying in and 15% dodging on Hard, 60% and 8% on Medium.
- **Against a CPU Stealth Eagle,** Raven, Medium, 60 fights: doing nothing or only boosting, knocked out every time, as before. Dodging when the buttons light up, by a roll, a loop or in turn: 5% to 7%, as before. Dodging at once, whatever they say: 25 → 27%.

How the chase looks, through the game's own camera, sideways on a phone: 30 fights a pairing on Medium and on Hard, whenever you've been on its tail for half a second. First a Raven's or a Glide Fish's rider (after an Eagle or a Raven), then a Stealth Eagle's (after a Raven).

| On a rival's tail | Main | Now | Eagle: main | Eagle: now |
|---|---|---|---|---|
| How tall it is in the picture, at its biggest in 1.1 seconds | 12% to 13% of its height | 17% to 18% | 13% to 14% | 16% to 17% |
| How it grows in 1.1 seconds | from 9% smaller to 2% bigger | by 8% to 25% | 4% to 15% smaller | by 3% |
| The gap between you, 1.1 seconds later | from 0.4 m shorter to 1.6 m wider | 0.9 to 1.8 m shorter | 0.8 to 2.2 m wider | about the same |
| How tall you are | 24% | 29% to 30% | 24% | 29% |
| It's up against the sky, clear of the trees | 7% to 15% of the time | 77% to 88% | 18% to 22% | 14% to 15% |
| You cover it | 0% to 2% | 1% to 2% | 0% | 4% |
| How long you're on its tail, all told | 1 | 1.5 to 5.3 times as long | 1 | 1.8 to 3.1 times as long |
| How far the ground sweeps by in 0.1 seconds | 16% to 25% of the height | 12% to 14% | 23% to 24% | 16% |

The last line is a loss: the view looks up at the sky more, so there's less ground going by near you. And the runs go low, where main now draws no wingtip trails (they start 8 m up), so the rival trails them for less of the chase. It's big and clear enough without.

The message along the top is over the rival for 0% to 1% of a chase at six phone sizes, sideways and upright, over all nine pairings at each level, and the marker for less than half a percent; on main it's up to 2% and 4%. In the worst pairing, one Eagle after another, it's up to 5% and 4%; on main, 10% and 22%. On the real page, in three chases at each size: never. On the smallest phone, sideways, a button still hides over a third of the rival for 4% to 8% of a chase, when it swings to that side; on main that was 12% to 34%.

### Ship gate, blind against main: won, both scenes

A Stealth Eagle on a Raven's tail (Medium) and a Raven on a Stealth Eagle's (Hard), 12 frames each. The clips came from a rule set beforehand. For each build, take the first three starts from number 11 up that give a chase, with a rival that isn't cloaked, from the first moment you've been on its tail for half a second. Then show the middle one of the three, by how many frames have you both whole. On main you seldom get behind a Hard Eagle at all: that took 18 starts, and 5 with the new build.

- Ours "keeps the rival ahead and above the player, so the chase reads instantly, and something happens in both scenes."
- Main's "has the best rival flying (bottom 1–4, a big close roll), then loses the chase. [...] The jet ends up beside the eagle's wing (top 9–12); the rival eagle jams against the right edge, cropped in bottom 4, while the player's jet sinks into treetops." The bottom scene was close, as main's has more force.
- Still wrong with ours: "No force. The horizon stays flat and the player barely banks (frozen in top 2–4), so the rival's hard turns look like wobbles. Roll the camera 15–20° into turns and let it lag behind the rival."

The round was first judged on 26 December, with the old Sky Eagle, and won both scenes then as well.

### Bar gate, blind against Ace Combat 7: won, both scenes

The same two clips of ours, against the two scenes of theirs used since round 1: the F-16 chase, which beat ours in round 3, and the hard roll. The roll ends in a missile launch at somebody far off, so it's less of a chase than ours is, and that half of the win counts for less. The first bar gate we won was this one on 26 December, with the old Eagle; it holds with the new one.

- "A keeps hunter and quarry readable in all 24 frames. Top: the rival rolls and dips in frames 2–5 while the player's tracers pass wide right, then reverses across the player's nose by 12, its trail drawing the weave. Bottom: hits burst off the rival in 5–8, it breaks left in 9–12, and the player banks after it."
- Theirs "has more force: its bottom pull through vapour, with the launch flash in 8, is the best motion on either sheet. But ignore the symbols and nobody is being chased." Ours won the top scene "clearly" and the bottom one "narrowly".
- Still wrong with ours: "Weak force. The player's plane stays pinned mid-frame and the horizon barely tilts. Roll the camera 20–30° into each bank and let the plane slide off-centre."

That's the chase. A rival's attack on you is still theirs: round 4's bar gate, lost in both scenes.

Older tests changed, because what they pin changed on purpose: holding FIRE behind a rival now puts you just under it (it said "up at their height"), and the online version number is 16.

Next: an attack that grows, from round 4's bar gate. A rival that comes at you should start far off and be at its biggest as it goes by. And a view that leans into your turns, which both of round 5's gates asked for.

## Round 6: the view leans into your turns

Both of round 5's judges asked for it: "Roll the camera 20–30° into each bank". Round 4's bar gate had asked for the other half: "The rival shrinks as it attacks [...] Reverse that: start far, close fast". And the thread that runs this loop found two things on the smallest phone: your own bomber behind the thumb buttons, and "LASER LOCK ROLL NOW!", the one message that says when to dodge, cut off at both ends.

All of it is how a fight looks: the view, the words, the trails close to it, and how far over your own plane is drawn. No fight goes any differently.

**The view leans into your turns,** by up to 27° in a plane, whether you're on somebody's tail or they're on yours. It was 17° at the most. Where that would push one of you out of the picture it leans less, down to 11°. A helicopter's view leans as little as it did.

**Your own plane goes over with it,** so on the picture it's as far over as it is in the air, up to 41°. The first version left that out, and lost its ship gate for it (below).

**The picture keeps you both in the clear.** On a phone held sideways the thumb buttons now stand in a row from just right of the middle to the edge, which is where the view used to put you with somebody on your tail. So the picture slides over till you're both off the buttons, whichever hand they're under, and below the words along the top. Beside those words it's clear right to the edge, so you may go up there. With a rival so high over you that you don't both fit, the view stands back, by up to a third. And with a wide one behind you, an Eagle say, the gap it keeps between you goes by how far their wings really reach.

**A rival coming at you starts small and ends big.** As it comes in from 15 m to 4.5 m the lens closes in, as far as it can with you both whole, and it opens up again once they've gone by. One dropping past you used to go by behind your head. Now the view looks down in time, so you see it go.

**Every warning is whole, on every phone.** A laser's last call says only what to do, "ROLL NOW!", in big letters. A helicopter's way out says "CLIMB!" or "DROP!", where it said "HOLD UP OR DOWN!". And in left-handed play the dodge button keeps its words the right way round as it lights up: shaking, it had turned them to mirror writing.

**A trail fades as it goes by the lens,** where it was a white sheet across the picture.

With Reduce motion there's none of the view's part: it stays where it always is.

### How it looks, before and now

Through the game's own camera, against the main of 1 January, sideways on a phone. On Medium unless it says so, 10 to 24 fights a pairing. The rows about the buttons have a helicopter in them too, the Axolotl.

| | Main | Now |
|---|---|---|
| How far the view leans in a hard turn, for half of it or more: on a rival's tail | 11° to 14° | 23° to 27° |
| ...with one on yours | 8° to 11° | 19° to 24° |
| How far over your plane looks then, on a rival's tail: Stealth Eagle, Glide Fish, Raven | 33°, 33°, 38° to 40° | 41°, 38°, 41° |
| ...the Night Bat's bomber | 44° | 40° |
| Over a quarter of you is behind a thumb button, somebody on your tail: 568 by 320 | 11% to 34% of the time, up to 4.1 s at a stretch | 0% to 1%, up to 0.3 s |
| ...left-handed | 10% to 34%, up to 3.9 s | 0%, up to 0.2 s |
| ...with the big buttons, either hand | 12% to 41%, up to 7.4 s | 0% to 2%, up to 0.5 s |
| ...667 by 375, either hand | 3% to 33% | 0% |
| Over a quarter of the rival you're after is behind one: 568 by 320 | 2% to 27% | 1% to 6% |
| The message along the top is over the rival you're after: the worst pairing at any of six phone sizes | 5% | 1% |
| The view is nearly level (under 10°) as you turn hard from a rival attacking your bomber | 21% | 6% |
| Your plane is cut off at the picture's edge, in a hard turn after a rival | 0.3% to 4.4% of it | 0.6% to 3.0% |

How many attacks on the bomber have the rival growing as it opens fire: at least 15% taller 0.3 seconds after its first shot than 0.3 seconds before. 60 fights a row.

| Main → now | Easy | Medium | Hard |
|---|---|---|---|
| A Raven, quick hands | 9 → 19% | 11 → 40% | 11 → 66% |
| ...slow hands | 24 → 36% | 37 → 61% | 48 → 77% |
| A Stealth Eagle, quick hands | 0 → 35% | 0 → 40% | 17 → 59% |
| ...slow hands | 7 → 31% | 36 → 58% | 55 → 83% |

Half a second after that first shot it's 18% to 24% of the picture's height on Medium and Hard, from 16% to 20%. On Easy, where they keep further off, it's as big as it was.

What it costs: with more of the picture taken in, a rival you chase is a little smaller, 13.8% of its height and not 14.9%. And the view moves quicker at its sharpest (one frame in a hundred): it leans at 29° a second where it was 14°, turns at 26° to 36° where it was 23° to 31°, and goes up and down at 21° to 26° where it was 16° to 20°.

### Play gate

Nothing here touches the fight, so every one of these came out exactly as on main, to the last number: the table approved for the bomber (18 rows, 240 fights each), all 36 pairings on Medium (12 each), a Raven and an Eagle at once (6 rows, 60 each), and 36 whole matches of 3 minutes, ten a side. Nothing changes in what phones send each other, so the online version stays at 17.

### Ship gate, blind against main: lost, then won

The same two scenes for both builds, 12 frames each: a Stealth Eagle on a Raven's tail through a hard turn (Medium), and a Raven attacking your bomber (Hard). The rule was set beforehand. From start number 21 up, take the first three that give the scene: the first time you've been on its tail in a hard turn for half a second, or its first attack, with it opening fire in frame 7. Show the middle one of the three, by how many frames have you both whole on main.

**The first version lost both scenes.** "In B the eagle is thrown over hard, left wing down in the corner (1-3), still leaning in 4-5, so the turn has weight. In A it barely tilts in 1-3 and is flat by 4, so it looks pinned to the screen while the world tips." A was ours. The view had leaned into the turn and taken the bank off your own plane, so the biggest thing in the picture lay nearly flat. And "A cuts off the bomber's near wing in 8 and loses the loop off the top."

So your plane now goes over with the view, the lower wing is kept in, and the view stands back for the two of you. A new judge, who knew nothing of the first, saw the same two starts filmed again. That's the scene I fixed it on, so the table above, over many fights, is the better proof that it holds.

**It won both scenes,** the second narrowly.

- "B's camera banks with the eagle, so the horizon tips and the turn has force. A stays almost level and looks flat." B was ours. "B holds jet, loop and bomber in one shot. [...] B rolls harder and ends closer, so the pass feels more violent."
- Main's trails "hit the lens as a smear, then as giant flat shards at upper right, stealing the eye from the jet".
- Still wrong with ours: "the jet's tracers streak off to the right, well clear of the bomber, and nothing marks a hit or near miss, so the rival looks harmless."

### Bar gate, blind against Ace Combat 7: lost

The same two clips, against their hard roll, which we've used since round 1, and the attack from above that beat ours in round 4. Ours won the top scene, as "B's rival is never visible" (theirs is firing at somebody far off, so that win counts for less), and lost the bottom one "easily".

- Theirs: "The rival rises from among the spires (1-4), grows more than fourfold by frame 7 and passes over the player as a burning streak rips past the wing (6-7)."
- Ours "keeps both planes on screen, but its rival never feels dangerous."
- The gap: "The attack run has no menace. In the bottom scene the rival less than doubles in size, shoots wide (3-6), then merges with the player's silhouette (6-8). Bring it past the camera at a third of the frame width or more, with its shots crossing the player's wing."

None of main's tests changed. New ones pin the lean, your plane going over with it, the buttons (six phone sizes, both hands, both sizes of button), the words, the growing rival, and every warning's width.

Next: an attack with menace, as both judges asked. Shots that go by close should be seen and felt, and the rival should go past the camera big.

## Round 7: an attack run with menace

Round 6's last judge: "The attack run has no menace [...] Bring it past the camera at a third of the frame width or more, with its shots crossing the player's wing." All of this is the view, the trails, the look of the shots and the sound. No fight goes any differently.

**The view holds still as a rival tears by.** It used to swing round with them, so you were always between them and the lens, and nobody could ever pass it. Now, with one diving on you who'll go by close, it waits a little under their line, on the side they'll pass, and closes in as they come. From 13 m in it stops turning until they're past, for a second at the most. You stay whole in the picture. They go off its edge.

**Their shots are lines of fire,** white-hot with pink edges, where your bomber's own are orange blocks. Each lies along the way its round really flies, and hangs there for a third of a second after it lands, so you see where the hit came from. One that only just misses cracks past your ear.

**You feel it go by:** a roar, streaks in the air, and a kick to the view. Calm effects halves the kick. With Reduce motion there's none of it, and the view is right where main has it, in all 1,521 frames compared.

**Less is in the way.** In an attack, trails go quicker. A trail round a tight loop is a curl now, not a ring. Your own belly gun's tracers are thinner. And a missile's fireball right by the lens is no bigger in the picture than one 12 m off.

### How it looks, before and now

Your bomber against a Raven on Hard, sideways on a phone: 60 starts, with 15 attacks in them.

| How wide the rival gets, as a share of the picture (counting what's over its edge) | Main | Now |
|---|---|---|
| Half of the attacks are over | 17% | 31% |
| A quarter are over | 20% | 37% |
| The biggest | 27% | 69% |
| Over a third | 0 of 15 | 5 of 15 |
| From above only: half are over | 14% | 33% |
| The rival is whole in the picture | 100% of the time | 84% |
| You are | 100% | 100% |

So it's a third of the width in one attack out of three, not in every one.

**What it costs:** one draw call more while there are shots coming at you. In an attack a frame takes 2.3 ms where main takes 2.2, with both builds running at once on the same computer, not a phone. With more sky in the picture it draws less on average, 272 calls against 310, though its busiest frame had 619 against 550.

### Who wins

The same as on main. 12 fights, compared frame by frame, come out the same in all 5,052 frames, to the last digit: where both flyers are, which way they face, their health, and the game's own dice. No file of the sim changed, nor anything phones send each other.

### Ship gate, blind against main: won

The rule was set beforehand. From start number 21 up, take the first three attacks from above in which the rival fires and no missile goes off, and show the middle one by how big the rival gets on main. 12 frames, a tenth of a second apart. "A, a clear win." A was ours.

- "In A the rival grows from small (frame 5) to about a quarter of the screen's width (8–10) and tears past with speed streaks, so it feels like a near miss. The hit lands hard: a big burst of blocks (6–8). In B the camera stays back: the rival is about a tenth of the width (7–12), the burst is small (6–8) and the pass looks gentle."
- What was worse in ours: "A's shots are harder to see: one frame (5), two thin lines, orange like the bars by the player's own plane." So they got their pink, more width, and the third of a second in the air after that. Filmed again, the same attack has them in four frames. No judge has seen that version.
- Still so: "A also crops the rival at the left edge (9–12), pushes the player further off the bottom (10–11) and smears white trails across their plane (9–11)."

### Bar gate, blind against Ace Combat 7: lost

The same strip as the first judge saw, against a jet coming straight at the camera with missiles in the air, from the GamesCom trailer at 1:16. "A: a clear win." A was theirs.

- Theirs: "A's enemy comes straight at us, growing from 2% of frame width (frame 4) to 16% (9) in 500 ms, and is gone by 10. [...] The camera, trapped under our plane's belly, makes us feel exposed."
- Ours "is visible in all 12 frames and passes bigger, our plane visibly takes hits (6–8), and the horizon swings." But it "slides past on the left, never reaching mid-picture."
- The gap: "Keep the enemy's nose pointed at us through its approach, then send it across our plane and out of the picture within 100 ms of its biggest size. Now it turns left from 6 and idles at that edge, at 22–26% of frame width, for 400 ms (8–12)."

None of main's tests changed. New ones pin the view in an attack, the lines of fire, that a rival tearing by is told once, a burst by the lens, and the curl.

Not checked: a real phone, an online match, how the new sounds sound, and rides other than the bomber under attack, beyond their unit tests.

Next: the end of the pass. The view can let a rival go at their biggest, where it now goes along with them for 0.4 seconds. But a rival who breaks away before reaching you is flying, and that's the fights' own.
