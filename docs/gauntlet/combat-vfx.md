# Gauntlet log: combat effects

Bar: Overwatch (Steam 2357570). Judges are fresh, blind, and pick one of two frames.

## Round 1: grenade BOOM! up close

- Shot: a Mammoth's three grenades going off by the camera on the dunes, High graphics, HUD hidden, same seed and same moment for old and new.
- Before: 45 flat colored cubes per grenade and a pale disc on the ground.
- Changed: a real explosion (`Blasts` in `src/fx.ts`): flash, toon fireball, lit smoke, dust ring, sparks, shock ring, scorch mark.
- Ship gate (1 judge): won. Named gap in the old frame: a wall of flat, unlit shards with no fireball or smoke, reads as a rendering bug.
- Bar gate (1 judge, against Steam screenshot 4, Route 66): lost. Named gap in ours: the blasts are flat lemon-yellow fills with a thin rim, no ramp from hot core to soot and no volume, smoke lumps read as boulders, and no light falls on the sand or the cart.
- Next: value ramp and volume in the fire, softer smoke, light cast on the ground.
