# Gauntlet log: combat effects

Bar: Overwatch (Steam 2357570). Judges are fresh, blind, and pick one of two frames.

## Round 1: grenade BOOM! up close

- Shot: a Mammoth's three grenades going off by the camera on the dunes, High graphics, HUD hidden, same seed and same moment for old and new.
- Before: 45 flat colored cubes per grenade and a pale disc on the ground.
- Changed: a real explosion (`Blasts` in `src/fx.ts`): flash, toon fireball, lit smoke, dust ring, sparks, shock ring, scorch mark.
- Ship gate (1 judge): won. Named gap in the old frame: a wall of flat, unlit shards with no fireball or smoke, reads as a rendering bug.
- Bar gate (1 judge, against Steam screenshot 4, Route 66): lost. Named gap in ours: the blasts are flat lemon-yellow fills with a thin rim, no ramp from hot core to soot and no volume, smoke lumps read as boulders, and no light falls on the sand or the cart.
- Next: value ramp and volume in the fire, softer smoke, light cast on the ground.

## Round 2: volume in the fire

- Shot: the same, on merged main, both versions in the same scene at the same moment.
- Changed: fireballs shaded as lumpy balls, white hot at the heart through yellow and orange to soot in the creases; rounder, softer smoke; no puff cut straight by its quad; the fire lights the ground around it.
- Ship gate (1 judge): won. Named gap in round 1: flat yellow-white blobs with almost no fire-to-smoke ramp, and one cut off along a straight vertical edge.
- Bar gate (1 judge): lost. Named gap in ours: lumpy, hard-edged blobs like melted plastic balloons, two of them blown out to white starbursts, untextured hexagon debris, stick-like sparks, no wispy dissolving edges, no scorching or direction where they meet the sand.
- Also fixed: at Normal and Low (phones) the flash and halo drew as a solid white slab, from round 1 on. Found on Home Isle after judging; the judged High frame is unchanged to the pixel.
- Next: wispy, dissolving edges; a shorter, smaller flash; tapered sparks and shaded debris.

## Round 3: flame, not plastic

- Shots: the close-up on the dunes (High), and the same volley at normal play distance on Home Isle (Normal, phone-sized canvas), both against main with round 2 live. Low checked by eye.
- First try: feathered, wispy flame edges, a smaller and shorter flash, needle sparks, smaller shaded debris, bigger scorch. Won the close-up, lost at play distance (1 judge each): washed-out, see-through smoke over the fire hid its hot centers and smeared three blasts into one muddy band.
- Final: dark smoke is drawn behind and above the fire, edges tighten and wisps calm down with distance, and far blasts are drawn up to 45% bigger.
- Ship gate (1 judge per shot): won both. Named gaps in round 2: hard-edged balloon lumps with stick sparks up close; small popcorn puffs with no hot core and no dark smoke framing the fire at play distance.
- Bar gate (1 judge, close-up): lost. Named gap in ours: near-identical yellow-white popcorn balls with little falloff from hot core to smoke, flat dart sparks, faint smoke, and no convincing light or scorch on the ground or the kart.
- Next: less yellow-white up close, one dominant blast shape instead of equal balls, and real light on the ground and nearby riders.

## Round 4: missile trail

- Shot: the Jet Raven fires a missile straight ahead over Home Isle (High), against round 3. Normal (dunes) and Low checked by eye. One missile, not yet a volley.
- Before: loose flat squares behind the missile, and far off its glow hung in the air above it.
- Changed: an even trail of soft smoke in the team's color, lit warm at the engine; the glow dips with the globe, so it stays on the missile.
- Ship gate (1 judge): won. Named gap in the old frame: a broken string of square chips with no smoke body, like confetti rather than a missile under thrust.
- Bar gate (1 judge, against Steam screenshot 9, orbs with streaks): lost. Named gap in ours: the missile is a small blurry dot with no hard core or shape, and the trail is muddy grey-pink puffs rather than a bright, tapered, team-colored streak.
- Next: a white-hot core and a crisp tapered streak ahead of the smoke; then a real volley.

## Round 5: light that lands, and a blast with a leader

- Shots: a volley at play distance on Home Isle (Normal, phone-sized canvas), and the same volley nearer, rolling toward it (High), against round 4. Low checked by eye on the third version.
- Final: a blast's warm light falls on the ground, trees, karts and animals within 11 m for 0.65 s; blasts going off together take turns at big, small and between, each leaning its own way; on High the fire no longer glares past its own shape.
- Four versions went to judges, so a lucky pass is likelier than usual. In order: one huge ball per blast (won far, lost near: overexposed); the same, darkened (lost both: flat orange slabs with no hot core); round 3's fire with the new light (won near, lost far: three same-sized balls in a row); this one (won both).
- Named gaps in round 4, from the judges who passed it: a fused caterpillar of same-height balls with no dominant blast; a blown-out white-yellow smear up close.
- Bar gate (1 judge, nearer shot): lost. Named gap in ours: smooth, marbled blobs with hard cut-out edges, no shaped flame licks, few sparks, and one white starburst that hazes over the rider.
- Cost, three blasts overlapping, Normal: 172 and 180 ms a frame before, 211 and 171 ms after, on a software renderer whose quiet frames alone swing from 147 to 211 ms. No difference could be measured (the first version of this round); a real phone has not been tried.
- Next: hits, muzzle flashes and pickups, which are seen far more often.

## Round 6: the missile after you

- Why: round 4 gave a missile chasing you the red team's own trail color. Head-on it shows no trail at all, only one more red dot.
- Changed: a gold ring that never blinks off and gold smoke for the one after you; a white-hot core and closer-laid smoke for every missile.
- Shots at phone size: one chasing you beside three that aren't (Normal on Home Isle and the dunes, Low on Home Isle), and four of your own fired together. Its smoke covers small patches; the rival placed there was behind a tree, so hiding a rival was not really tested.
- Ship gate (1 judge): won. No bar gate asked for.

## Round 7: gunshots and hits

- Shots: a rider side-on fires a shotgun, and another takes a heavy hit, on Home Isle (Normal, phone-sized canvas). The shot and hit were placed by the test, so both versions show the same moment. Dunes on High and Home Isle on Low checked by eye.
- Before: a few flat cubes for a shot; for a hit, a grey-white star pasted over the rider and more cubes.
- Changed: a muzzle flash with a star, a tongue of flame, streaks down the barrel and a puff of smoke, for the shotgun, SMG, minigun, sniper and close-in gun; a hit bursts in sparks of the victim's team color, thrown on along the shot.
- Ship gate (1 judge per shot): won both, first try.
- Bar gate (1 judge, against the gunner in Steam screenshot 4): lost. Named gap in ours: a soft yellow-white glow floating in the air with no gun behind it, no hard-edged flame shapes or orange-to-dark steps, no readable sparks or smoke. (A first try was thrown out: the frame was cut before the gun fired.)
- Next: hard-edged flame shapes for the flash, licks of flame for the explosions.

### Round 7, second half: pickups, a crowded fight, the gold trail from the side

- Shots (Normal, phone-sized canvas, Home Isle): two riders each picking something up (an item, a flag); a staged 10-a-side pile-up; a volley at play distance. High and Low checked by eye.
- Changed: a pickup or a flag grab floats up in solid four-point stars, colored gold and pink (or the flag's team), instead of a few cubes; the Apache Parrot's twin guns flash like the other guns; blast smoke stays dark while the fire burns, then pales, turns see-through and clears sooner.
- Ship gate, first try (1 judge): pickups won (about 90% sure); the fight lost (about 60%), for smoke merging riders and fire into one clump. That smoke was the same code in both versions, but the complaint was fair to both, so it was fixed.
- Ship gate, second try (1 fresh judge): the fight won (about 85%), the volley won (about 60%). Pickups were not judged again; they did not change.
- Named flaws left: a flag grab's stars crowd the rider's face; a flag and an item look alike; the middle of a pile-up still overlaps; a volley's fireballs merge into one band.
- Cost in the 10-a-side fight: 281 ms a frame before, 272 ms after (first version), and 568 ms each with four captures running (final), on a software renderer. No difference could be measured; no real phone has been tried.
- The gold trail of a missile after you, seen side-on: clearly gold beside a rival's red one. By eye only.
- Next: licks of flame, hard-edged, for muzzle flashes and explosions.

## Round 8: a flag grab like nothing else, and flame with edges

- Shots: a rider picking up an item beside one grabbing a flag, and the side-on shotgun blast (Normal, phone-sized canvas, Home Isle). High (dunes) and Low checked for the parts they show.
- Changed: a flag grab throws up a tall beam in the flag's color behind the rider, with stars climbing wide of their face; a muzzle flash is made of hard-edged licks of flame, white-yellow to orange to red, instead of a soft glow.
- Ship gate (1 judge): won both, the flag about 90% sure and the shotgun about 70%.
- Tried and dropped: the same licks leaping out of explosions. Two versions looked like loose petals by eye; the third went to a judge and lost both shots (about 65% at play distance, 75% closer): horns and foliage stuck onto the fireballs. Explosions are as they were.
- Bar gate (1 judge, muzzle flash against the gunner in Steam screenshot 4): lost, about 85% sure. Named gap in ours: near-equal, evenly fanned petals, each with its own outline, so it reads as a flower. Wanted: one or two forward spikes twice as long, uneven widths and angles, one shared ramp from a white-hot core to deep orange tips, and a few loose shards.
- Flaws named in the winners: the beam is a flat, see-through panel that washes out the name tag; the flash floats a little ahead of the rider, with no gun to be seen.
- Next: the uneven, one-core muzzle flash; explosions with more outward force from their own shape, not from added spikes.

## Round 9: a shot that comes out of the shooter

- Shot: the side-on shotgun blast at two moments, two frames apart (Normal, phone-sized canvas, Home Isle), with the shooter moved so nothing covers the flash. High (dunes) and Low checked by eye.
- Changed, on the live flash: it starts at the shooter instead of floating ahead, its tips thin out, its core is a little bigger, and the shotgun's confetti flies out ahead instead of covering the root.
- Three versions went to judges, so a lucky pass is likelier than usual. In order: one long tongue with a shared color ramp (lost both: a flamethrower, then debris); a spiky burst with a big white core (lost both: a jet exhaust, then debris); this one (won both, about 75% and 70%).
- Also tried and dropped: jets of fire flung out of explosions. The first version lost at play distance and won closer (about 65% and 60%); the second, with the jets shrinking away at distance, lost both (about 65% and 60%). Explosions are as they were.
- Bar gate (1 judge, against the gunner in Steam screenshot 4): lost, about 85% sure. Named gap in ours: even, leaf-like spikes, each with its own outline and inner streaks. Wanted: one near-white core over the inner third, and 3 to 5 jagged shards of very different sizes.
- Worth knowing: the two versions that followed the bar judge's advice both lost to the live one. What won was where the flash sits, not its shape.
- Next: KO pop, helicopter over sand and the smoke screen, none of which has had a round yet.

## Round 10: the fireball bursts outward

- Shots: the volley at play distance (Normal, phone-sized canvas, Home Isle) and nearer (High, dunes), against what is live. A staged 10-a-side fight, and Low, checked by eye.
- Changed, with no pieces added but two more puffs of fire in a blast: fire is drawn out along its throw while it flies, bursts faster and slows harder, a few smaller puffs shoot well out of the ball, and the ground no longer slices the underside off flat.
- Ship gate (1 judge): won both, about 65% at play distance and 70% nearer. An earlier version was dropped by eye: up close it was a round ball floating off the ground.
- Bar gate, twice, because the first was not a fair match:
  - against the gunner in Steam screenshot 4: won, about 70% sure. A large explosion against a small muzzle flash, so this does not count as beating the bar.
  - against the water burst in Steam screenshot 5, a full-size showpiece: lost, about 85% sure. Named gap in ours: roundish clumps with evenly scattered yellow, orange and dark blotches, like marbled lava. Wanted: 5 to 7 large tapered tongues of uneven length from one origin at ground level, one clear hot core, orange kept together, dark only at the tips, and more warm light on the ground.
- Flaws named in the winner: at distance the lobes look like glossy petals and merge sideways, with little smoke; up close the dark blotches look marbled.
- Cost in the 10-a-side fight: 350 ms a frame before, 337 ms after, on a software renderer. No difference could be measured; no real phone has been tried.
- The Steam screenshots hold no explosion in play, so the water burst is the reference for explosions from here on.
- Next: fewer, calmer color patches with one hot core, then the KO pop.

## Round 11: a knockout that pops

- Shot: a rival knocked out at play distance, at two moments (Normal, phone-sized canvas, Home Isle). High (dunes), Low and a staged 10-a-side fight checked by eye. The rider was pinned in place by the test, so these frames don't show the tumble a real knockout has.
- Before: a pile of small cubes at the rider's feet.
- Changed: a jagged starburst snaps open behind the rider, white to gold to their team's color, then hollows out and is gone in under half a second, with solid stars thrown out all round and a ring on the ground.
- Ship gate (1 judge): won both moments, about 88% and 85%.
- Tried and dropped: one hot heart to an explosion, cooler the farther out. Two versions, one judge each: both won at play distance (about 65% and 60%) and lost nearer (about 60% each): muddy with soot, then broken into chunks. Explosions are as they were.
- Bar gate (1 judge, the knockout against the water burst in Steam screenshot 5): lost, about 93% sure. Named gap in ours: a flat, near-even fan on one plane, like a sticker, cut off hard at the ground. Wanted: 2 or 3 layers of curved, uneven tongues, some in front of the rider and along the ground, one side clearly longer, tips breaking into shards, and light spilled on the ground.
- Flaws named in the winner: busy behind the rider, and the name loses contrast over it.
- Cost in the 10-a-side fight, with the dropped fire still in: 356 ms a frame before, 325 ms after, on a software renderer. No difference could be measured; no real phone has been tried.
- Next: depth in the knockout burst, then the helicopter over sand and the smoke screen.
