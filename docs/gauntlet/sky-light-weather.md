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

## Round 3: Home Isle at midday (behind-the-lion play view)

- Gap (my read against both bars): the clouds were faceted icosahedrons in flat toon white, the most clip-art thing
  in the sky. Sky's and Sea of Thieves' clouds are soft cumulus with lit tops and shade that takes the sky's color.
- Change: clouds move from `world.ts` into `sky.ts` and are drawn as cumulus. Each has a tall central tower with
  smaller puffs falling away to its sides, all on one flat base. A small shader lights them softly: light wraps far
  round them, the shade takes the sky's color (blue-grey by day, lavender at sunset, dim blue at night, grey in
  storms), undersides sit in shadow, and thin edges glow with the sun behind them. Far clouds melt into the horizon
  haze. Still one draw: smooth puffs on High (detail 2), simpler ones below it (detail 1, as before).
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "flat, clipped-white blobs with no shading from lit top
  to shadowed underside and no sky color in their shadows, so they look like unlit placeholder meshes".
- Bar gate: not run yet.

## Bar gate 1: Home Isle at midday (wide view) vs Sky: Children of the Light (trailer frame: island, sea, big cloud)

- **Lost** (1 judge). Named gap: "no shared atmosphere or light temperature: fog only touches the backdrop mountains,
  which read as flat grey cutouts behind fully saturated far hills and a saturated cyan sea, and a neutral white sun
  casts plain darker-green shadows". The judge asked for continuous distance and height fog that desaturates and blues
  everything toward the horizon, a key light warmed toward gold, and shadows and ambient light tinted with the sky's blue.

## Round 4: Home Isle at midday (same wide view)

- Change: midday keeps the world's own colors, but its light leans gold (the sun 45% of the way to `#ffd9a0`) and its
  sky fill takes the sky's own blue (35% of the way to the world's `skyTop`), so shade reads cool and sunlit sides warm.
  The sun and fill are a touch stronger, which holds the brightness. Midday gets the distance haze sunset already had
  (`haze` 0.36): past a few meters, the land and sea melt toward the air's pale blue. The low mist over the water is a
  little thicker and taller.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "water is a flat, oversaturated neon-cyan slab, the
  loudest color in the frame, which breaks from the hazy palette of the sky and mountains".

## Round 5: Home Isle in the morning (same wide view)

- Gap (my read): morning looked like midday, with the same cyan sea and crisp, saturated distance. Only a faint pink
  on the horizon set it apart.
- Change: a dawn grade of its own. A soft peach-gold sun stands over a pale blue sky, so lit sides warm and shade stays
  cool and fresh. The horizon goes peach, the fog pale peach, and the water paler and softer. Morning gets the
  thickest haze of the day (0.4) and a little more low mist, and its horizon glow toward the sun is stronger.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "a flat grey-white wash with no warm dawn light, so the
  frame reads as an overcast midday and the milky fog flattens the mountains into colourless cutouts".

## Round 6: Home Isle at night (wide view): not shipped

- Try 1: a stronger silver-blue moon key over a darker fill and a deeper indigo sky, with less blue tint on the ground.
  Ship gate (1 judge): **lost**. Judge's gap for the new frame: "lit and graded like daytime, with saturated
  yellow-green grass, saturated royal-blue water and bright sand that get none of the cool moonlit shift".
- Try 2: the old brightness with the ground, sand and water shifted harder toward a dim, desaturated blue. It came out
  nearly identical to the old night, so it was not judged, and night stays as it was.

## Bar gate 2: Home Isle at midday (behind-the-lion play view), main with #109, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "a flat, neutral-white sun with dark untinted shadows and almost no cast-shadow shapes
  on the ground, so the oversaturated lime hillside reads as one even value from the kart to the tree line". The judge
  asked for a pale-gold sun, ambient and shadow fill tinted toward the sky blue, and a readable light-and-shadow pattern.

## Round 7: Home Isle at midday (wide view)

- Change: midday's sun is a stronger pale gold (65% of the way to `#ffd391`, up from 45% to `#ffd9a0`). Its sky fill
  takes more of the world's own sky blue (55%, up from 35%), and both are a touch stronger to hold brightness. The
  drifting cloud shadows are patterned about half as large (`CLOUD_SCALE` 0.032, up from 0.018), so several cross a
  field at once. At midday they are deeper (0.34) and tinted cool: they take away the warm sun first and leave the
  sky's blue. High's final grade gets an hourly split tone (`GRADE` in `atmos.ts`): the sun's gold in the light parts
  and the sky's blue in the shade (day 0.07 / 0.08, morning 0.04 / 0.05, sunset 0.06 / 0.04, night 0 / 0.03, softer
  in rain). Its saturation eases from 1.1 to 1.06, to calm the lime.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "lighting is flat and has no clear sun direction: the
  tree canopies, pines and grass are single flat tones of saturated green with no warm sunlit tops or cool shadow sides".

## Bar gate 3: Home Isle at midday (play view), with round 7, vs Sky: Children of the Light (village)

- **Lost** (1 judge), but the gap moved from the light to the sky. Named gap: "a flat blue-to-white gradient with one
  lone clip-art cloud, which leaves the upper third of the frame empty and flat". The judge asked for layered clouds: a
  large soft cumulus bank low behind the mountains, tinted with the same blue distance haze, and a smaller mid layer
  scaled for perspective. It also asked for a warm sun glow off to one side and a deeper blue at the top of the sky.

## Round 8: Home Isle at midday (play view)

- Change: the sky dome moves from `world.ts` into `sky.ts` (`buildSkyDome`, same call) and gains:
  - a deeper blue toward the top;
  - a broad warm glow over the sun's side of the sky;
  - a painted mid layer of soft cumulus on a sky plane. They shrink toward the horizon with perspective, are lit from
    the sun's side, and melt into the haze far off;
  - a soft cumulus bank low along the horizon, rising over the far mountains: a ragged top, billows inside, lit on top
    and toward the sun, a little blued by the distance.
  New `SkyLook.bank` sets how much cloud each hour shows; there's more in rain and little over lava. The 3D cumulus
  also become a fuller, wider layer: 15 clusters instead of 10, spread out past the island. The water's sky reflection
  still bakes a plain dome.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "a flat, empty cyan gradient with no cloud layers and no
  warm haze at the horizon, so the whole top third looks like a placeholder skybox".
