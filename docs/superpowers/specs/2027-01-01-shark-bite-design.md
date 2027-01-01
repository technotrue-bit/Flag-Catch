# The bite: the Shark Carrier owns the channels at high tide

A round of the gauntlet, handed out by the main session on 2027-01-01. It changes who wins fights, so it waits for the owner.

## Why

The owner asked for channels where the "Shark Carrier and water riders own the lanes" at high tide. The swimmers got their turn. The ship sails up the channels and hits riders in the zones, and wins no more than half its fights there.

## The cause (60 matches on main 0c48020)

Harbor City Conquest, 128 computer players a side, Medium, seeds 101 to 160, the first 20 seconds left out: the same way as the table at the end of docs/gauntlet/water.md. Ships up a channel at high tide, 183 ship-minutes in all:

- **They're sunk once a minute, and it's done up close.** 64% of the hearts they lose and 71% of the sinkings come from rivals within 15 m, 35% and 45% from within 9 m. Somebody is that near for two fifths of the time they're up there.
- **Swimmers do most of it, and not all.** Swimmers take 37% of the hearts and make 43% of the sinkings, nearly all with firecrackers. Motorcycles and snowmobiles shoot from the banks: 19% and 22%. Flyers 17% and 18%, other ships 20% and 11%, wheels 6% and 6%.
- **Nothing aboard answers them there.** The gun can't drop a shell nearer than 9 m. From 9 to 15 m it can, but the shell is over a second in the air and the next takes five to load, and a swimmer has moved on. It takes 13 shells to knock somebody out: 0.46 knockouts for a minute at the gun.
- **Flying off isn't the answer either.** The jets do no better than the gun (0.43 a minute). The helicopter does (1.75). But while either is away, 37% of the time, the ship lies at anchor and loses hearts faster than with its captain aboard: 9.0 a minute against 7.4.
- At sea at low tide it's another game: ships against ships, at 25 m and more, which the gun is made for.

So the ship has no close weapon. It needs one that works from alongside out to 15 m, and that keeps its captain aboard. Flyers aren't the main trouble. Half the ones that come within 16 m come in under 3 m, so a weapon that reaches 4 or 5 m up meets them too.

How much it takes: at high tide the ships won 211 fights and lost 211. About one more knockout a match, and a sinking less every other match, makes 60%. Swimmers can spare that (40%, and the bar is 38%), but not much more.

## What the player does

**A tap of FIRE with a rival in reach bites.** The jaws open and the bow swings onto them, the ship surges, and the jaws snap shut. Holding FIRE aims the deck gun as before, and so does a tap with nobody in reach.

- FIRE wears the bite's face while somebody is in reach, as GRAB lights up, and a ring on the water shows who it would be. No new button, no new words over the view.
- In reach: out to 15 m, ahead or to either side, not astern, no higher than the jaws go. So the captain turns the ship to keep rivals off its tail.
- It's a whole swimmer in one bite. Ships take less from it: they're as big as it is.
- Then the jaws rest for a few seconds.

**A rival sees it coming.** The jaws gape and the bow rears up for about half a second before anything moves, with a growl, and a ring closes on the one it's after. Once the surge starts it can't turn. Moving aside, diving, or getting behind it beats it. Swimming on in a straight line doesn't.

Nobody is hurt but in the game's own way: a snap, a spout of water, and the rider pops out in confetti.

## Approaches

1. **The bite** (chosen: see below). The player does it, it suits a ship with a shark's face, and the rival can beat it. It costs the most work: a new move, its look, and the online version.
2. **Small deck guns that fire by themselves.** Less work and no new controls. Nothing for the player to do or for a rival to read. Built as a throwaway and measured against the bite in the same matches.
3. **A gun that shoots nearer and loads faster.** One number. But it stays a lob with a second in the air, so it would be fast enough for swimmers only if it were far too strong at sea.

If the numbers of 1 and 2 are as good, 1 wins: the player does it themselves.

**What 12 matches of each said** (the same seeds, against main): at high tide the ship won 68% of its fights with the guns and 65% with the bite, which is the same within the error (5 points either way). The guns took more from the swimmers, 2.9 points against 0.5, and left them under the 38% they have to keep. So it's the bite.

## Rules of the move

- FIRE down with a rival in reach and the jaws rested: nothing is decided yet, and the ship keeps its way. Let go within a quarter of a second and it bites; hold on and it's the gun, as if FIRE had gone down then. What the button showed as it went down is what happens, even if the rival has dived by the time it comes up.
- The bite is a movement of the ship like any other: the shore and other ships stop it as they always do. It never runs aground.
- While the jaws are open the ebb leaves the ship alone. It used to carry ships out to sea from the horn on at up to 20 m/s, so a bite then slid backwards open-mouthed and caught a quarter fewer. Even a captain who bites all the way down is out at sea before the channels shut.
- Whatever else a close blow lands on, this does too: little escort fish, heal flags, towers, the boss.
- A guest's phone works out its own ship's bite without waiting for the host, as it does its steering. Who was bitten is the host's word. This takes online version 19 (the Patrol Python took 18): two phones have to agree how the ship moves and what a tap means.
- A computer captain bites by the same rules, through the same button, after a moment to react, and better on Hard than on Easy. Its rivals dodge by their own skill.

## How it looks

- **The jaws are the ship's own bow.** They're cut out of the finished hull as the model is built, along the line of its painted grin, and lined with gums, teeth, a tongue and a dark throat. Shut, the ship is drawn exactly as it was. Open, it costs one more piece or two, for one ship.
- **Your own bite is seen from the side.** As the jaws open, your view goes round to the ship's side, on the side that turns it least, and holds still while the ship lunges across the picture. It keeps the shark's face clear of the thumb buttons, stays to see somebody fly out, and goes back sooner after a miss. Your stick steers as it always does. With Reduce motion on, the view stays where it was, nothing shakes or slows down, and there's less water.
- **The snap has its own water and confetti.** In a big battle the shared effects are used up, just when this has to be seen. A wave off the bow; then the jaws shut on the rider and hold for a seventh of a second, bow still up, with nothing in front of them, so you see the bite; and only then the bow slams down, a crown of water stands up round it, and the rider goes up with it in confetti, tumbling, and comes down where they were. (A judge found the first build, with all of it at once, a muddle.)
- **The one it's after** has a red ring close in on them, hears the growl, and sees the whole mouth coming.

## How we'll know it works

- Tests for every rule above, written first.
- 60 matches on each build: ships at high tide 60% or more, at low tide no better than before the tide (64%, then 60%); swimmers 38% or more at high tide and 85% or more of the flanks taken then; the sides even, match length and Horde about the same, and no cost to a step that can be measured.
- A blind judge prefers it to main, and another compares it with the Megalodon's bite in Sea of Thieves.

## What would make it a failure

- Words, a button or a meter over the view.
- A bite nobody saw coming, or one a person can't get away from.
- The deck gun gets in the way of the bite, or the bite of the gun.
- Swimmers lose the turn they were given.
