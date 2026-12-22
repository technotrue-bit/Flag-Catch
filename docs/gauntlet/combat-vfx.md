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

- Shot: the same, against main with round 2 live. Looks checked on High and Low (dunes) and Normal (Home Isle).
- Changed: flames and smoke feather out at the edge and shred into wisps as they burn; the flash is smaller, shorter and warmer; sparks are needles that taper to nothing; debris is smaller and shaded on each side; bigger scorch.
- Ship gate (1 judge): won. Named gap in round 2: hard-edged blobs like yellow plastic balloons, no flame breakup or smoke transition, untapered stick sparks.
- Bar gate (1 judge): lost. Named gap in ours: three near-identical yellow blobs with white centers and no clear core, flame, smoke structure, so they melt into the equally orange sand; no convincing light, scorch or smoke on the ground or the kart.
- Next: a dark smoke body behind the fire so it stands off the sand, and judge on a cooler island too.
