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
