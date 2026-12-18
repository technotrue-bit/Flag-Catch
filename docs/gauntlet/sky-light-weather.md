# Sky, light and weather lane: Gauntlet log

The bar: Sky: Children of the Light (light, clouds, atmosphere) and Sea of Thieves (skies, storms).
Frames are shot headless at High graphics (SwiftShader, the GPU name reported as a real one so the game
doesn't drop to Low), HUD hidden, from photo mode. Frames stay out of git; they're described here.

## Round 1: Home Isle at sunset (wide photo-mode view over the island, sea and far mountains)

- Baseline: sunset turned the whole island a muddy, dark olive. The sun and the sky fill were both orange, and the
  ground was tinted orange as well, so green light fell to about half of midday's.
- Try 1: a pale gold sun and a cool lavender sky fill (shade went blue-violet), with almost no ground tint.
  Ship gate (1 judge): **lost**. Judge's gap for the new frame: "flat, oversaturated lime green under neutral noon
  light with blue-violet shadows, so it shares no light or haze with the pink sunset sky".
- Try 2 (shipped): one warm light for sky and ground. A strong yellow-gold sun (gold, not orange, so the grass
  glows warm yellow-green instead of going olive), a rosy fill from the pink sky so shade goes rose rather than
  grey, a salmon fog that matches the horizon, and a new golden-hour haze (`atmos.ts`) that melts the distance
  into the air's color. Ship gate (1 judge): **won**. Judge's gap for the old frame: "the grass and foliage are a
  muddy, underexposed olive that looks filtered gray instead of lit by the warm sunset".
- Bar gate: not run yet. The sky still shows no low sun, and the light still falls from high overhead.

## Round 2: Home Isle at midday (same wide view), after merging main (meadows, clumped trees, plush animals)

- Gap, named by the terrain lane's judge and passed on by the orchestrator: "flat, shadowless lighting … only tiny
  blob shadows"; it wants "a low, warm sun that casts long, crisp tree shadows".
- Change: the sun (`SUN_DIR` in `atmos.ts`) drops from about 58 degrees up to about 33, keeping its compass bearing.
  A tree's shadow now runs about 1.6 times its height instead of 0.6. The baked ground shade, High's shadow box and
  the animals' drop shadows all read `SUN_DIR`, so they follow without changes to their own files.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "near-overhead sun shrinks every shadow to a small pool
  under its caster, so the island is an evenly lit lime-green carpet with no large light-and-shadow shapes".
- Bar gate: not run yet.
