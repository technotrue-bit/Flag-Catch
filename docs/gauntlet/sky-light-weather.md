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

## Round 9: Home Isle at midday (wide view): not shipped

- Gap, from bar gate 4 (play view vs Sky's village, after round 8's layered sky): the sky was no longer named.
  Instead: "a flat, neutral white sun whose shadows are only darker local green with no cool sky fill… so sunlit and
  shadowed grass separate by hue (warm vs cool) and not only by brightness".
- Try 1: a stronger gold sun and a bluer fill, plus High's split-tone bands moved into the middle tones. Ship gate
  (1 judge): **lost**. Judge's gap for the new frame: "a dark, sooty smear of speckled dirt… a grimy rendering
  blemish". A split keyed on brightness can't tell sunlit middle tones from shade, so brown dirt in the sun went
  grey-blue.
- Try 2: the old split-tone bands, and the hue split moved into the lighting itself (`shade.ts`). Wherever the sun
  doesn't reach, the sky fill cools (`SHADE_COOL`). That covers shadows, baked shade at every level, and sides turned
  away from the sun. Ship gate (1 judge): **lost**, on noise. The judge's gap was "no drifting leaves or other
  particles in the air… a frozen diorama", and leaf particles are random from run to run.

## Round 10: Home Isle at midday (play view)

- Gap: round 9's judge, and the bar: Sky's air is full of floating light, and ours had nothing between the camera
  and the horizon.
- Change: specks of pollen and dust drift in the air round the camera (`buildMotes` in `sky.ts`). They drift with
  the wind and bob, fade in a few meters out and away before the edge of their box, and glow when you look toward
  the sun through them. They're gold at sunset and fireflies that blink at night, with none in rain or on snow or
  lava worlds. One additive points draw moved on the GPU: 260 specks below High, 520 on High. Round 9's
  lighting change (try 2) rides along.
- Ship gate: best of 3, because judge 1 decided on noise (the old frame's flag happened to be crumpled). **Won 3-0.**
  Judge 2's gap for the old frame: "it has no air: it is missing the drifting sunlit motes… nothing catches light
  between the camera and the horizon, and the sky and midground look like a flat, clean render". Judge 3: "its air is
  dead: it lacks the drifting luminous motes… the space between the camera and the horizon reads as an empty, flat
  blue backdrop instead of a lit volume".

## Bar gate 5: Home Isle at midday (play view), with round 10, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "the light has no authority: the ambient and sky fill are so strong that the sun's
  shadows look weak and washed out, which flattens the meadow, the gate and the spawn pad into one bright, neutral
  yellow-green value band". The judge asked to cut the ambient fill by about half, raise the sun and shadow opacity,
  tint the shadows a blue-violet taken from the sky, and add a few large soft cloud shadows.

## Round 11: Home Isle at midday (wide view)

- Change: midday's fill drops from 1.14 to 0.75 and its sun rises from 1.2 to 1.5. The sun's gold eases from 80% to
  70%, so the brightness test still holds. Shade's fill tint (`SHADE_COOL`) moves toward blue-violet: (0.88, 0.88,
  1.18), was (0.84, 0.93, 1.14). Midday cloud shadows deepen from 0.34 to 0.42.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "the tree cluster on the left is a soft, smeared mass of
  flat lime green with no warm tops or cooler undersides to give it form… muddy and unfinished next to B's sharp,
  well-shaded canopies".

## Bar gate 6: Home Isle at midday (play view), with round 11, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "almost no aerial perspective: the mid-ground pines, round trees and tanks are as
  saturated and contrasty as the foreground grass, and haze only reaches the far mountain". The judge asked for a
  pale-cyan distance fog that starts 20-30 m out and steadily lifts values and drains saturation.

## Round 12: Home Isle at midday (wide view): not shipped

- Try: midday haze from 0.36 to 0.6 (about 0.15 at 30 m, 0.28 at 60 m, 0.4 at 100 m, toward the world's pale
  sky-blue fog).
- Ship gate, best of 3: **lost 0-3**. Judge 1 decided on random mote positions; judge 3 on a dirt patch. Judge 2's gap for the new frame: "the
  midground is lit flat: the tree canopies and grass have weak shadow-side occlusion and little value contrast, so
  they fade into the hazy background and the frame loses its sense of depth". Uniform haze strong enough to set the
  treeline apart also flattens it. Reverted. Next idea: a haze that drains saturation more than it lifts values, and
  builds later.

## Round 12b: Home Isle at midday (wide view)

- Change: aerial perspective that keeps the light and shade. A new shared fog setting (`ATMO3.x`, the hour's `drain`)
  pulls colors toward their own luminance with distance, starting about 15 m out: about 10% at 30 m, 24% at 60 m and
  35% at 100 m at midday (`drain` 0.5), lighter in the morning (0.3), none at sunset or night. The treeline and the
  hills beyond lose color in layers without going milky. The haze itself stays as it was. The motes now take their
  layout from a seeded stream, as the sunbeams do, so two frames of the same build show the same specks.
- Ship gate: best of 3, because judge 1 decided on poses (the old frame's flag and the lion facing away). **Won 2-1.**
  Judge 3 picked the old frame: the new midground has "a cool, milky wash: the tree tops are pale mint and don't separate
  into a warm sunlit top and a shaded underside". That's the drain's cost at mid range, and the next round to watch.
  Judge 2's gap for the old frame: "it pushes its trees to a flat, over-bright lime green with almost no
  self-shadowing, so the foliage loses its volume and blends into the sunlit grass, which flattens the depth between
  foreground and midground".

## Bar gate 7: Home Isle at midday (play view), with round 12b, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "no warm/cool split: a neutral sun over untinted ambient turns every shadow… into a
  darker, muddier copy of its saturated local color".
- A first answer (a bluer, slightly stronger fill in the shade) was built but never shipped. Its one finished judge
  picked it for the look of the water, which was the same code in both frames, so that verdict said nothing about the
  change.

## How frames are shot, from here on

That verdict was one too many decided by chance, so the shots changed before round 13:

- The page now runs on a virtual clock (60 frames a second, however slow the machine) with seeded dice. Two runs of the
  same build match pixel for pixel (0 of 2,073,600 pixels differ), so a pair differs only by the change being judged.
- The old real-time shots ran at a few frames a second. The game's frame rate net gives up High's glow, then half its
  shadow work, when frames run that slow, so earlier rounds may have been judged on a trimmed High. Glow on or off
  turned out to change the frame's brightness very little.
- Normal, the level phones start on, is shot too. Rounds 1 to 12 were only ever judged at High, and that hid a mistake:
  the clouds round 8 painted on the sky came out **dirty grey-brown on Normal**, because the dome skipped the color
  conversion that High's last pass does for it. Round 13 fixes it.

## Bar gate 8: Home Isle at midday (play view), main at 1884e7f, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "clouds are thin, smeared beige streaks on a pale blue wash that fades into a flat
  cream horizon band, with no mass, lit side or shadow side". The judge asked for two or three large sculpted cumulus
  banks stacked behind the mountain and tree line, with near-white sunlit tops and cool blue-grey undersides.
- Measured beside it: Sky's frame runs from near black to near white (brightness 0.05 to 0.99 from its darkest to its
  brightest hundredth, 16% of it dark). Ours sits in the bright half (0.37 to 0.95, none of it dark), at every graphics
  level. That's the next thing to work on.

## Round 13: Home Isle at midday (play view)

- Change: the painted cloud smears are gone. Great heaps of cumulus stand along the horizon behind the mountains instead
  (new `src/cloudbank.ts`). About 1,700 round puffs (3,000 in a storm), heaped into towers and covered in bumps, are
  drawn once as a relief when a world loads. A second pass puts the sun on it: lit sides, shade, the shadow one tower
  throws on the next and dark creases. A third softens it. The dome then only reads the picture, one lookup a pixel
  where it used to work out up to 16 layers of noise.
  - Tops are near white at midday and undersides take the sky's own blue-grey. The same strip takes the light of every
    hour and weather: gold on violet at sunset, dim blue at night, dull red over lava. In a storm the heaps stand taller
    and the sky above them fills in.
  - The tallest stand to each side of the view a match opens on, from either end of the island.
  - The blue behind them is fuller, and the pale band at the horizon narrower. High and Normal now show the same sky.
  - High's warm grade leaves the brightest whites alone, so cloud tops don't turn cream.
- Tidied along the way: the flat paper clouds in the far scenery are gone (they clashed). Sunbeams glow only when you
  look toward the sun; from the opening view one used to stand up over the horizon like a stray white pole. The specks in
  the air fade against the daytime sky, where they had started to read as snow.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "only smeared beige cirrus wisps over a washed-out
  teal-to-cream gradient, with no sunlit cloud volume to give scale, depth or light direction above the treeline".
- After the gate, one small touch: midday's white tops take a little of each world's horizon color, so they sit in the
  orange skies of Bluffs and Dunes.
- Cost: on the software renderer the dome takes about a third less time a frame than before (32 ms against 50, only the
  ratio means anything), plus a one-off 0.2 s when a world loads there. The strip is 2 MB on a phone and 8 MB on a big
  screen. Not yet timed on a real phone.
- Checked by eye, not judged: all eleven worlds and Christmas (Storm at High, the rest at Normal), and Home in the
  morning and at sunset at High and at night at Normal. The far scenery sits a little differently, since the paper
  clouds took part in its dice rolls.

## Bar gate 9: Home Isle at midday (play view), with round 13, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "clouds are isolated, lumpy blobs shaded in dirty neutral grey with smeary noise
  detail, so they read as floating boulders instead of luminous vapor". The judge asked for sunlit faces pushed to a
  warm near-white, shadow sides in sky blue or lavender, edges feathered into wisps, and one large glowing bank along the
  horizon that backlights the hills and trees.

## Round 14: Home Isle at midday (play view)

- Change: the clouds go from rock to vapor.
  - One bank now runs all the way round the horizon, rolling higher and lower, and the tall heaps rise out of it, so the
    hills and trees stand against cloud almost everywhere.
  - Their light comes mostly from their big shapes, with only a hint of the small bumps. Faces are a warm near-white,
    and shade is the sky's own blue leaning lavender, never grey (the clouds overhead take the same shade).
  - Outlines are pushed about by fine noise and thin out into wisps, and the bank's feet melt into a brighter haze.
  - Storm clouds keep round 13's weight: dark undersides and deep shadows.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "clouds are shaded in neutral, mottled grey instead of
  sky-tinted blue, so they read as dirty, heavy lumps of wadding with no sunlit glow or light scattering".
- Checked by eye, not judged: the wide view, morning, sunset, night and Storm at High; midday and Dunes at Normal.

## Bar gate 10: Home Isle at midday (play view), with round 14, vs Sky: Children of the Light (village)

- **Lost** (1 judge), but the clouds are no longer the gap. Named gap: "light never stages depth: the grass and tree
  canopies hold the same saturated, evenly lit yellow-green from the foreground to the hill crest and then jump straight
  to pale grey mountains". The judge asked for the mid and far tree lines to step cooler, paler and lower in contrast
  toward the horizon's blue.

## Round 15: Home Isle at midday (play view)

- Found first: nearly all the land in this view is within 40 m, because the little globe curves away. Rounds 12 and 12b
  were tuned for 30 to 100 m, so they barely showed here, and they faded toward pale grey, which judges called milky.
- Change: distance goes blue, not grey.
  - Things turn the air's own hue with distance, with their light and shade kept: green, then blue green, then blue. The
    hue comes from half the world's fog and half its sky (`airHue` in `atmos.ts`), so the hills go lavender in the
    morning, mauve at sunset and sand in the desert. It starts at 10 m.
  - The haze that shows in front of the land is that clear hue too, before the pale fog.
  - The mountains and far shores take it as well, so they stand blue against the bright cloud.
  - Animals and their rides hold back from it, so a rival across the meadow is easier to see than before.
  - It starts farther out the higher the camera is, so from the air the island under you keeps its color.
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "almost no aerial perspective: its midground pines, far
  treeline and hills keep nearly the same saturated yellow-green as the foreground grass and its mountains fade to a
  dull grey-green instead of cooling into the sky's blue".
- Checked by eye, not judged: the wide view, morning, sunset, night and Storm at High, and Dunes at Normal.

## Bar gate 11: Home Isle at midday (play view), with round 15, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "daylight is flat and front-on, so the tree canopies and the whole meadow sit in one
  narrow band of mid-green with shaded sides barely darker or cooler than lit ones; it needs a lower sun from the side
  or behind, giving warm lit tops against deep blue-teal shadow masses".
- Cause, found at last: every toon material samples one ramp whose darkest step is 0.58. A side turned completely away
  from the sun still gets 58% of its light, and one just past edge-on 74%, so no sun or fill setting could make a shadow
  side.

## Round 16: Home Isle at midday (play view)

- Change: things have a shadow side.
  - The toon ramps' steps now run from full sun down to 12% on a side facing dead away, where they stopped at 58%
    (`SHADE_SIDE`, in the shared shader patch in `shade.ts`, so the ramps themselves are untouched). Animals and their
    rides stop at 40%, so they stay easy to read, and thin double-sided things (grass blades, petals, flags) keep the
    soft ramp, since light comes through them.
  - Shade is deeper and bluer (`SHADE_COOL` 0.7, 0.84, 1.16), and the rim light from the far side no longer fills it.
  - The sun moves from behind one team to the side of the line between the bases, about 32 degrees up as before. Both
    teams see everything modeled by the same side light, neither attacks into the sun, and shadows rake across the field.
- Fixed on the way: the sunbeams. The world stops placing its still things before the beams are added (since #36), so all
  six stood on one spot in the middle of the island, bolt upright. That was the stray white pole round 13 dimmed and
  wrongly put down to one far-off beam. They now stand across the island, leaning toward the sun.
- Measured on High: canopies go from 1.3 times brighter in the sun than in the shade to 2.2, and grass in a cast shadow
  sits at 4.3. The darkest hundredth of the frame falls from 0.36 to 0.28 (Sky: 0.05).
- Ship gate (1 judge): **won**. Judge's gap for the old frame: "light is near-frontal and overfilled, so the tree
  canopies, pines and clouds collapse into pale, single-value shapes with no warm lit side against a cool shadow side".
- Checked by eye, not judged: the wide view, sunset in three directions and one morning view at High, midday at Normal.

## Bar gate 12: Home Isle at midday (play view), with round 16, vs Sky: Children of the Light (village)

- **Lost** (1 judge). The gap has narrowed to the ground: "sunlight never shapes the land: the whole hillside from
  foreground to ridge sits at nearly one saturated mid-green value and its shade is only a darker version of that same
  green, so it needs bright sunlit crests rolling off into broad, soft shaded flanks filled with cool blue-teal sky
  light".

## Round 17: Home Isle at midday, at desktop size on High and at phone size on Normal

- Change: the sun shapes the land. The ground took its light through the toon ramp, which is nearly flat over gentle
  slopes. It now takes the sun's true angle: just as bright as before where it lies level, brighter on crests turned to
  the sun, falling off down the flanks. Flanks cool as they turn, and all shade gets a little sky blue of its own
  (`SHADE_TINT`), since green grass reflects almost no blue and its shade stayed a darker green.
- Found by shooting at phone size: round 15's blue distance turned the golden dirt path grey and the trees minty on
  Normal. Warm colors now hold back from it, and it eases a little (`drain` 0.66, `haze` 0.45). Snow and cloud in the far
  scenery stay white too (Reef's volcano had grown a cyan cap).
- Graphics level: read back from the game (`__FC__.look.level`) on every shot from here on. The shooter used for rounds 1
  to 12 was checked as well: it ran at High, as those entries say.
- Ship gate for rounds 14 to 17 together against the live game, after merging main (1 judge, both frames): **won on
  both**. Judge's gap for the live build: "clouds are blurry, grey, clay-like lumps with no crisp sunlit edge or
  warm-to-cool shading, so the sky shows no sun direction and the horizon behind the flat, neon-green hill has no depth
  or atmosphere". Round 17 had no gate of its own: its judge was cut off by a usage limit before answering, and was
  given this one instead.
- Fixed after that gate, in a last look at every world: Lagoon's beach, which faces away from the new sun, had gone
  asphalt grey. Warm surfaces (sand, dirt, bark, brown rock) now keep most of their warmth in the shade, and warm ground
  keeps more of the sun on far slopes. It also keeps Home's path golden, so the judged frames changed a little.
- Cost: a phone-size frame on Normal takes 216 to 221 ms to draw on the software renderer, against 212 to 214 for the
  live build (1 to 4% more). Only the ratio means anything, and it isn't timed on a real phone.

## Bar gate 13: Home Isle at midday (play view), with rounds 14 to 17, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "clouds have shaded sides that fade to nearly the same pale grey-blue as the sky behind
  them, so they read as blurry, half-transparent smudges with no solid volume and no glow to light the scene". That came
  with round 16's side sun, which put half of each cloud in shade. The judge asked for a firm silhouette, a warm bright
  edge on the sun's side, a clearly darker cool underside, and one luminous bank behind the hill.

## Round 18: Home Isle at midday, at desktop size on High and at phone size on Normal (not shipped on its own)

- Change, for bar gate 13: the clouds' shaded sides went blue violet and clearly darker than the sky, their outlines
  firmed up, and the far ones massed into one bank that swells behind the hill a match opens on. The clouds drifting over
  the island were still faceted shapes. They are now soft cards cut from the same sculpted vapor as the far ones, lit for
  wherever the sun stands from there: one draw, moved on the GPU instead of placing 106 puffs every frame (more on bigger
  maps).
- Ship gate (1 judge, both frames, against rounds 14 to 17): **won on both**. Judge's gap for the old build: "the shaded
  side of every cumulus fades to near-transparent sky blue instead of holding an opaque cool lavender-grey core and
  underside, so the clouds read as thin white cutouts with no mass".
- Held back all the same. The orchestrator saw a tall cloud on a phone at night, in the live game, that read as a dark
  smudge. Its shaded side was darker than the night sky, and this round made that worse and gave the new island clouds
  the same fault.

## Bar gate 14: Home Isle at midday (play view), with round 18, vs Sky: Children of the Light (village)

- **Lost** (1 judge). Named gap: "ragged-edged lumps with mottled, muddy mauve-grey shadow cores that sit like cutouts on
  the blue, so the sky never reads as the scene's light source; merge them into a few broad, soft-edged masses, lift
  their shadows to a luminous pale blue-cream, and let that glow bleed as haze over the far treeline and hill crest".
- Gate 13 had asked for darker shade, so Sky's own frame was measured to settle it. Its cloud bank is the brightest thing
  on screen: half of it is above 250 of 255, and on the left bank even the darkest twentieth is about 235. Round 18's
  middle value was 213 and its darkest twentieth 155. In Sky the land carries the dark, not the clouds.

## Round 19: Home Isle at midday, at desktop size on High and at phone size on Normal

- Change: the sky is the light source.
  - A fair cloud's shaded side is the sky's own color made paler and a little violet, always lighter than the sky behind
    it. A test holds every fair world to that at every hour. The live game broke it in all of them by day, in the morning
    and at night (0.68 to 0.87 of the sky's brightness), which is what the smudge was.
  - The clouds are broader and smoother: fewer, larger towers, shallower bumps, calmer edges, and light that follows the
    big forms.
  - Their glow spills over the far treeline and hilltops as sunlit haze (`ATMO4` in `atmos.ts`), most toward the sun.
    The sea keeps its own color, animals and their rides take less of it, and there is none at night, in rain, in storms
    or over lava. Storm clouds stay as heavy as they were.
- Ship gate for rounds 18 and 19 together against the live game (1 judge, both frames): **won on both**. Judge's gap for
  the live build: "overhead cloud is a hard-edged, clay-like lump with a flat lavender-grey underside, cropped by the top
  of both frames and clashing with the painterly cumulus on the horizon".
- After the gate: morning shade came up a little, because the new test caught Home Isle and Frost just under the line,
  and the new haze now shares the old one's falloff to save time. That moves the judged frames by less than half a
  brightness level on average, and by 9 of 255 at most.
- Checked by eye, not judged: night in two directions, morning, sunset, Storm, Frost, Lagoon, Dunes, Lava and Bluffs at
  phone size on Normal, Home Isle on Low, and the wide view on High.
- Cost: a phone-size frame on Normal takes 219 to 223 ms to draw on the software renderer, against 215 to 217 for the
  live build (about 2% more). Only the ratio means anything, and it isn't timed on a real phone.

## Bar gate 15: Home Isle at midday (play view), with rounds 18 and 19, vs Sky: Children of the Light (village)

- **Lost** (1 judge), but the gap has left the sky for the ground: "the sunlight is flat, holding the whole hill at one
  even, saturated green from the kart to the treeline with only the hard cast shadows breaking it, so it needs large soft
  cloud shadows and a warm-lit to cool-teal shade gradient rolling over the slope to give the ground volume and depth".

## Round 20: Home Isle at midday, at desktop size on High and at phone size on Normal

- Change: the sunlight varies across the land.
  - Cloud shadows are finer and stronger. Their patches used to be about as wide as a whole view: only 22% of views from
    the ground held both open sun and clear shade, and 60% had hardly any shade. Now it's 57% and 13%. They come from one
    small map (16 KB) that every material shares, where six sines a pixel drew them before.
  - They take the sunlight itself instead of darkening the finished color, so they are the same blue green as any other
    shade, and the same on phones as on High. (Fog comes after three.js has turned the colors into the screen's own, on
    every level but High, so darkening there came out different. Round 19's haze had its color slightly off on Normal for
    the same reason; that's fixed too.)
  - The ground's gentle slopes, mostly a few degrees, lean up to four times further over for the light alone.
  - The midday sun is stronger and more golden. Below High, which warms its picture in a last pass, the sun is warmed a
    little more.
  - The painted clover patches on the ground differ in hue now and hardly in brightness. Being darker, they read as
    faint, shapeless shadows next to the real ones.
- Fair to both teams: the shadows follow the match's clock, so every match opens the same way and everyone in it sees the
  same ones. Both sides start with sun round them, about half shade over the hill ahead and mostly sun beyond. The first
  placement gave one team about twice the shade on its hill (0.55 against 0.28); a test now holds both ends to the same.
  (Corrected in round 24: the test only looked along one line, and the two sides weren't equal. They are since then.)
- Easy to spot, measured at phone size by how far things stand out in color from what they cover, with 15 animals lined up
  across sun and shade: rivals stand out 3 to 11% more than in the live game in all six readings, since the far haze now
  mostly holds back from animals, rides and flags. Gift boxes get the same treatment and stand out 9 to 85% more.
- The green ground now runs 4.0 times from its darkest to its brightest fifth on High (it was 2.7) and 3.6 times at phone
  size (it was 1.9). Sky's runs about 13.
- Ship gate against the live game (1 judge, both frames): **won on both**. Judge's gap for the live build: "big cumulus
  clouds cast nothing on the ground, so the whole meadow sits under one uniform midday fill at a single mid-green value".
  An earlier version, with the unfair placement and the old ground paint, had won its gate on both frames too.
- After the gate: the sun's direction is worked out once a pixel instead of for every light, which changes no pixel, and
  main was merged in, which brings the animals' new coats.
- Checked by eye, not judged: every world but Snowpeak at phone size, three other hours, and Home Isle on Low.
- Cost: a phone-size frame takes as long to draw as the live game's on the software renderer (303 to 326 ms against 315 to
  330, on a slow day). It isn't timed on a real phone.

## Bar gates 16 and 17: Home Isle at midday at phone size on Normal, with round 20, vs Sky: Children of the Light (village)

- Judged at phone size from here on, at the orchestrator's request. A phone has no grass tufts and no real shadows.
- Gate 16, on the earlier version: **lost** (1 judge). "The hillside sinks into blurry, murky teal-green blotches that
  don't read as tree or cloud shadows and have no warm lit side".
- Gate 17, on the shipped one: **lost** (1 judge), on the same note: "murky dark-teal blotches that match no cloud, tree or
  sun direction ... replace them with a clear warm sun key and a few soft, readable cloud-shadow shapes in lifted cool
  values, then fade the ridge and treeline into pale horizon haze".
- Next: shadows shaped like the clouds that cast them, with sun all round each, and lighter, less teal shade.

## Round 20b: Home Isle's opening view at midday, at phone size on Normal

- Why: the orchestrator held round 20 back. In a phone's opening view its shade turned the right half of the lawn a dark,
  muddy teal, gloomier than the live game, and both bar judges had said "murky" too. The same patch of grass, measured,
  agrees: the darkest cloud shade left it 35% as bright as in the sun, and nearly blue green (156° on the color wheel, against
  97° in the sun).
- Change: lighter, greener, softer shade.
  - A cloud takes 55% of the sunlight at most, where it took 85%, and no longer dims the sky's own light. Its shade
    hardly turns blue. Grass there is now 61% as bright as in the sun, against 17% in a cast shadow, and still green (109°,
    against 93°). (Corrected in round 21: this said 40%, measured by mistake on a tire track.)
  - The edges are wider: where they're steepest, the shade now changes a third more slowly.
  - The ground's slopes lean up to three times further over for the light, not four. In the opening view that darkened the
    lawn nearly as much as the lighter clouds do.
  - The midday sun is a little stronger (1.95, from 1.68), which makes up for the shade and lets the pools glow.
- Kept: the same shadows in the same places, so the opening is as fair as it was (the tests for that are unchanged and
  pass), with sun and clear shade together in 52% of views from the ground (it was 57%; 22% in the live game).
  (Corrected in round 24: those shares, and the fairness, were measured along one line in each view. Measured all over,
  it's 62%, and the opening wasn't fair.)
- Ship gate against the live game (1 judge, one phone-size frame of the opening view): **won**. "Sunlight is warm against
  cool shade, so the grass rolls from gold to deep green and the pad reads as sunlit white", while the live build's "ground
  is one flat candy green under neutral light".
- Easy to spot, measured the same way as in round 20: rivals stand out 3 to 9% more than in the live game in all six
  readings, and gift boxes 5 to 84% more.
- Checked by eye, not judged: every world at phone size, morning, sunset and night, and Home Isle on High and on Low.
- Cost: level with the live game. Timed against it frame by frame on the software renderer, the difference (2%) is smaller
  than the one between two runs of the live game itself (7%). It isn't timed on a real phone.
- Next: shadows shaped like the clouds that cast them. A first try read only as bands from the ground.

## Round 21: Home Isle at midday, at phone size on Normal (the opening view, and the lawn toward the sea)

- Why: put beside Sky's village, our lawn was smooth, minty and pale, and our trees were two flat greens with hard edges.
  Sky's lawn sits at 86 to 88° on the color wheel at 50 to 57% saturation; ours ran from 93 to 136° at 35 to 44%.
- Change: the land has a surface, richer greens and rounder trees.
  - Painted grass: a small texture of tufts and blades (64 KB) under everything green, its tips sunnier than its roots,
    thicker in some places than others so the tile never shows. Phones have no real grass, so this is theirs. None on
    snow, sand or lava.
  - Tree crowns take the sun's real angle, as the ground does, instead of the toon ramp's two or three steps: one soft roll
    from a sunlit top to a deep, cool underside. Little sun gets down into the creases, and light comes through the leaves
    at the sunlit edges.
  - The five green worlds' own grass and leaf colors are warmer and richer, so the lawn, the bushes, the tufts on High, the
    far islands and the minimap change together. Bluffs and Timberlands already sat at Sky's hue and keep theirs.
- Ship gate against the live game, with round 20b (1 judge, two phone-size frames): **won on both**. "The hill breaks into
  sunlit and shaded grass with real value range and the canopies roll from bright tops into deep green undersides", while
  the live build's "canopies are hard-edged pale-mint patches" and its near grass "one airbrushed gradient".
- Easy to spot, measured as before against the live game: rivals stand out as well on average (up to 2% more in four
  readings, 1 to 2% less in two), and gift boxes as well or up to 4% more. The first version of this round had rivals 1 to 2%
  behind in five of six. Animals and rides take the whole of a cloud's shade now, not half: most are dark, and stand out by
  being darker than what's behind them (a brighter rim of light on them made it worse). Gifts are bright, so they stay
  sunlit under a cloud.
- Checked by eye, not judged: every world at phone size, sunset and night, and Home Isle on High.
- Cost: level with the live game (2% less, where two runs of the live game differ by 3%), on the software renderer. It isn't
  timed on a real phone. Looking the grass up only where it shows, to save time, was slower: 11% more against 4%.
- After the gate: that change to the animals and gifts, crowns a little less deep underneath (a dark ride in front of one was
  harder to see), and main's new sea merged in. The two judged frames moved by less than one brightness level on average.

## Bar gate 19: Home Isle at midday at phone size on Normal (the opening view), with round 21, vs Sky: Children of the Light (village)

- **Lost** (1 judge), and for the first time in four gates not on "murky" shade. The gap is direction now: "sunlight has no
  clear direction or warm/cool split, so the big hillside sits in one narrow band of blotchy mid-green and the trees throw
  barely any readable shadow onto it; it needs a warm golden key on the sun-facing slope and canopy tops, deep cool teal
  shade on the far sides, and long clean tree shadows raking across the grass".
- Next: tree shadows that read on a phone, where they come from a baked map and end up as soft blots.

## Round 22: Home Isle at midday, at phone size on Normal (the opening view, and looking back at the base)

- Change: shadows you can read on a phone, and a calmer lawn for them to fall on.
  - Phones and the far ground on High get their shadows from a baked map with half-meter squares. It was blurred twice, so
    trees left soft blots and the gate's shadow died at the edge of its pad. Now it isn't blurred, and the ground cuts each
    edge closer about its middle (all shade at 20% sun, all sun at 90%), which gives a crown its shape and a post its long,
    thin shadow out of the same squares. It's no bigger and needs no more lookups.
  - The warm and cool patches painted into the grass are about half as strong, so the lawn is one green that the light
    shapes, not a blotchy one.
  - Clouds take half the sun at most, not 55%, and the midday sun is a little stronger (2.05, from 1.95).
  - The small clouds over the island have a new shape: one broad round head with a lower one each side. One of the four
    had two thin towers on a flat shelf, like chimneys. A test now holds them to a single head.
- Ship gate against the live game, with round 21 (1 judge, two phone-size frames): **won on both**. "Crisp tree and gate
  shadows pin everything to the hill and give the sun a direction", while the live build's "tree shadows [are] blurred into
  formless dark smears and the gate cast[s] nothing on the grass past the pad rim".
- Easy to spot, measured as before against round 20b: rivals stand out as well on average (within 2% either way in all six
  readings), and gift boxes too (from 0.3% less to 3% more).
- Checked by eye, not judged: every world at phone size, sunset and night, and Home Isle on High.
- Cost: level with the live game (1% less; two runs of the live game differ by 0.3%), on the software renderer. It isn't
  timed on a real phone.
- Seen, not mine to change: animals' own soft shadows (`capsule.ts`) are olive smudges next to the crisp blue green ones.

## Bar gate 20: Home Isle at midday at phone size on Normal (looking back at the base, toward the sun), with round 22, vs Sky: Children of the Light (village)

- **Lost** (1 judge). The shadows now tell the judge where the sun is, and the sky doesn't back them up: "shadows fall toward
  the camera, which puts the sun ahead of us just left of centre, yet the sky has no warm glow there and the clouds, tree
  canopies and hill crest catch no bright backlit rim, so the whole frame sits in flat, sourceless light".
- Next: a sun you can feel when you look toward it.

## Round 23: Home Isle at midday, at phone size on Normal (toward the sun, and looking back at the base)

- Change: a sun you can feel when you look toward it.
  - The sky falls from blue to a warm cream toward the sun, right down to the horizon, and the haze over the hills brightens
    with it. It's strongest at midday, softer in the morning and at sunset, and gone at night, in rain and over lava. It has
    to pass through bright white on its way to gold: gold laid straight over blue comes out lavender or grey.
  - Looking toward the sun, its light comes through leaves and through the grass along a hill's crest, so crowns burn at
    their edges. Snow, sand and rock are solid and don't.
  - A cloud with the sun behind it turns its shaded side to you, which leaves its edges room to burn.
  - Behind rain clouds the sun is a pale patch. Its own gold over dark grey was brown.
- Ship gate against the live game, with round 22 (1 judge, two phone-size frames): **won on both**. "The sky falls from blue
  to warm cream toward the sun, so the shadows running at camera have a visible source", while the live build's "sky stays
  almost the same even blue on the sun side".
- With it, the animals' own shadows (`capsule.ts`, lent while the characters lane is paused). They were soft olive smudges
  beside the crisp, cool ones of the trees and the gate.
  - They now take away light instead of laying a dark color on, and leave what a real shadow leaves. Measured in the gate's
    own shadow, that is about 4 to 15% of the red, 10 to 15% of the green and 27 to 49% of the blue. One tint serves grass, snow
    and sand.
  - Their edge is crisper, and they lie along the ground to their tip. On curved ground they used to sink in, and were cut
    off along a straight line.
  - A flag is a thin pole and a strip of cloth, so its shadow is lighter than a ride's (the judge found it too strong an
    indigo on the white pad; lightened after the gate).
- Ship gate for the shadows, against round 23 without them (1 judge, two phone-size frames): **won on both**. "The kart throws
  a dense, defined shadow toward camera that matches the gate and dirt-ramp shadows, so the backlight reads as real sun";
  without them "the kart floats".
- Easy to spot, against the live game at the same moments: rivals from 0.3% less to 1.6% more over six readings, gift boxes
  from 0.3 to 0.5% more. (Only compare readings taken on the same version of main: smoke from a hit drifts across the middle
  animals, and moved their reading by 10% between two versions with the same light.)
- Checked by eye, not judged: every world at phone size looking toward the sun, and Home Isle in the morning, at sunset, at
  night and on High.
- Cost: level with the live game (0.5% less; two runs of the live game differ by 2.3%), on the software renderer. It isn't
  timed on a real phone.

## Bar gate 21: Home Isle at midday at phone size on Normal (toward the sun), with round 23, vs Sky: Children of the Light (village)

- **Lost** (1 judge). The sky is no longer the gap; the land is: "the light never shapes the land: the sun is ahead of the
  camera, yet the grass stays one bright, even lime from foreground to tree line, so the hills need warm sunlit crests
  rolling off into deep, cool blue-green shaded slopes, where now there are only a few soft grey-olive shadow smudges".
- The smudges were the animals' shadows, fixed above. Next: hills that roll from sunlit crests into cool shade.

## Round 24: Home Isle at midday, at phone size on Normal (the opening view, and toward the sun)

- Change: hills that roll from sunlit crests into deep, cool shade.
  - An island is one smooth dome, and one smooth dome takes one even light. The land now has soft swells, 8 to 26 m from crest
    to crest, for the light alone: the ground itself and what drives on it are as smooth as ever. They're worked into the
    ground's normals once, when the island is built (20 ms here), so they cost nothing to draw. They fade out where the land
    is steep enough to be painted as rock.
  - A crest turned to the sun gets up to 60% more light than level ground (it was 40%). Snow gets 10%: it's nearly white
    already, and its drifts take their shape from their blue side.
  - Close by you look down between the blades of grass, into their own shade, and round 23's glow comes only from their tips.
    It had brightened all the grass toward the sun into one even lime. It stops 20 m from the camera, so rivals further off
    keep a bright lawn behind them.
  - High's real tufts take the light of the ground they grow from. Left bright on a shaded flank, they looked like specks.
- The green land now runs 3.6 to 4.9 times from its darkest to its brightest fifth in three phone views (it was 2.5 to 3.1).
  Sky's runs about 13.
- Ship gate against the live game, with round 23 (1 judge, two phone-size frames): **won on both**. "The warm
  sunlit foreground breaks against cool teal shade on the right-hand slope, so the hill has form and depth", and "the sun
  makes a bright yellow-green pool around the character that falls off to a cool dark foreground", while the live build's
  "meadow is a flat lime sheet that ignores the sun in front of it".
- A better test for rivals. The one used since round 20 lines them up in front of the base, and most of them turn out to
  stand against sky, trees and dust, not grass: when the lawn changed a lot, the ground behind them changed by less than 2
  levels of 255. The new one puts ground rides on open grass below the ridge, trees hidden, and looks three ways, from three
  spots (44 rivals). Run over every round since 20, it bears the old readings out: averaged by view, rivals stand out as well
  as before round 20, or better.
- Easy to spot, on that test: against the live game rivals stand out 4% more across the light, 5% more away from the sun and
  6% less into it, where they still stand out most; level on average. Gift boxes: within 1%.
- Fair to both teams, which wasn't true before.
  - The test that held both teams to the same cloud shade, added in round 20, checked points that all lay on one diagonal
    line. Checked all over, the red team's hill opened with 58% cloud shade and the blue team's with 25%, evening out after
    about 6 seconds.
  - The clouds now start where both teams see the same, within 6 points in each part of the opening over the first 8 seconds.
    The test checks the whole area, and fails on the old placement. Sun and clear shade share 59% of views from the ground.
  - The swells were placed with the same check: both teams set out on land as bright as before or brighter, and closer to each
    other than it was.
- Checked by eye, not judged: every world at phone size, Home Isle in the morning, at sunset and at night, and on High.
- After the gate: the new sums were written more cheaply and the swells faded out on steep land, which changes the judged
  frames by less than half a level of 255 on average.
- Cost: level with the live game (0.3% less; two runs of the live game differ by 3.8%), on the software renderer. It isn't
  timed on a real phone.

## Bar gate 22: Home Isle at midday at phone size on Normal (looking back at the base), with round 24, vs Sky: Children of the Light (village)

- **Lost** (1 judge). The land is no longer the gap; the sky by the sun is: "exactly where its long cast shadows place the sun,
  [the sky] is a bleached cream sheet with almost no gradient, sun glow or cloud forms, so the light has no visible source and the
  mountains read as hard-edged blue-grey cutouts pasted on top".
- Next: a warm-to-blue gradient, rim-lit cumulus round the sun, and warm haze at the mountains' feet.

## Round 25: Home Isle at midday, at phone size on Normal (toward the sun, from two sides)

- Change: a sky worth looking at by the sun.
  - Round 23's glow was a wide veil that bleached a third of the sky. Now it's a pool of warm gold low under the sun, falling off
    in every direction through cream into blue within about 40 degrees. It's no brighter than full in any color: the first version
    overshot in red, and the gold ended in a faint ring.
  - A tall heap of cumulus stands to each side of it, with the glow open between them. There was nothing there but the low bank.
    The rest of the sky's clouds are the ones it always had.
  - A big cloud with the sun behind it shades to a cool blue body with burning edges. The small thin ones higher up stay light:
    shaded as deeply, they looked dirty.
  - The far mountains there stand up out of warm haze, in the same color as the sky's, with their feet lost in it. They pass
    through cream first: gold straight over their blue is grey.
- Ship gate against the live game, with round 24 (1 judge, two phone-size frames): **won on both**. "A warm gold sun glow sits
  against real blue and is framed by cumulus", while the live build "bleaches the right half of the sky to blank grey-cream". (That
  was before the ring was taken out, which moves the glow's colors by a few levels of 255.)
- Not in this round: a correction to round 23. It said the animals' shadows lie whole along a slope. They do from the feet to the
  tip, but where the land rises to one side they're cut off along a straight line (seen in Reef, Bluffs and Timberlands). The fix
  is written and tested, and goes in on its own.
- Easy to spot: a new test, since the old one stood animals in front of trees and dust. It uses the game's own driving camera, with
  reds and blues in turn, on the grass and flying, looking into the sun, across it and away: 40 animals at each of four hours. How
  far each stands out from what's right behind it, against the live game with #210:

  | | Red on grass | Blue on grass | Red in the sky | Blue in the sky |
  |---|---|---|---|---|
  | 7:00 | level | -3% | -1% | -1% |
  | 12:00 | -1% | -3% | -1% | -2% |
  | 18:00 | level | -5% | +1% | +1% |
  | 22:00 | level | +4% | +1% | level |

  The dips for blue on grass are one croc that stands against the sky right by the sun. It has lost its pure white backdrop, but
  still stands out more than the average animal.
- Wingtip trails (#209) in front of the glow stand out 27% more than on the live game at 7:00, 25% more at noon and 10% more at
  sunset: they're white, and so was the sky.
- The Stealth Eagle's cloak (#205) in front of the glow: a rival's is still a faint shimmer, a little darker than the sky behind it
  as it always was, and it never glows. From 11 m off it shows as much as on the live game at noon, 8% more at 7:00 and 20% more at
  sunset. From 18 m it's 17% more at 7:00 and a third more at sunset, of very little: 5, where a flying rival reads about 40. A
  teammate's is the same dark blue glass as before, and 20% clearer at sunset.
- Tried and taken out: new light and shade on the animals and their rides. The characters lane did it first (#198).
- Checked by eye, not judged: every world at phone size toward the sun at midday, and Home Isle in the morning, at sunset, at night
  and on High, where the glow is paler. Rain, storms, lava and night have no such glow, as before.
- Cost: level with the live game (0.4% more; two runs of the live game differ by 0.6%), on the software renderer, with exactly as
  many draw calls. It isn't timed on a real phone.

## Bar gate 23: Home Isle at midday at phone size on Normal (toward the sun), with round 25, vs Sky: Children of the Light (village)

- **Lost** (1 judge). The sky by the sun is no longer the gap; the far mountains beside it are: "the mountains and sea on the left
  collapse into one flat, pale-blue fog wash where the peaks read as near-transparent cut-outs in almost the same value as the sky,
  so they need a clear warm sunlit side and cool shadow side, plus haze that steps lighter ridge by ridge above a defined sea
  horizon".
- Next: a sunlit side and a shadow side on the far mountains, haze that lightens ridge by ridge, and a sea horizon you can see.

## Round 26: the far mountains, at phone size (flying low over the sea: Home Isle at midday, sunset and night, Lagoon, and High)

- Change: every far mountain has a sunny side and a shaded one.
  - Why both sides came out alike: they differed only by a small step in brightness, which faded to nothing toward the sun and away
    from it. The sun's gold was never on them. Then the air painted nine tenths of both in its own blue, so the sunny side came out
    the very blue of the sky behind it. And each side was one strip from foot to peak, so the mist at its feet smeared to the top.
  - Now each side catches the sun by the way it faces, from the same sun that lights the island. In the sun it's cream or gold, and
    stays so through the air, however far off. Out of it, it's cool blue, or violet at sunset.
  - The near ranges are clearer and the far ones paler, and the mist stays at their feet.
  - The far edge of the sea is a deeper blue than the mist on it, so there's a line where it ends.
  - Under cloud the light is softer and grey, by night it's the moon's, and sunny snow is cream.
- Ship gate against the live game (1 judge, five phone-size pairs, one of them on High): **won all five**. Slightly at midday toward
  the sun, where the new mountains "read as solid rock" and the live ones "are flat blue cut-outs"; clearly at sunset, at night and
  in Lagoon; by far on High: "cream-lit peaks, blue shadows and green hills make a crisp, sunny horizon, while [the live build's]
  biggest peak almost dissolves into the sky".
- The judge also named what was worse in the winners: green hills "too bright for the light" (lime at sunset and on High, mint at
  night), a far sea "slightly duller", and peaks gone "muddy olive-grey" in Lagoon and "dull grey" by the sun. After the gate the
  hills and Lagoon's peaks were calmed and the sea's blue made fuller. The grey by the sun is mostly still there. No judge has seen
  the result.
- Easy to spot: round 25's test, written again because its script wasn't kept. It uses the game's own driving camera, with a red and
  a blue animal and both flags in front of the mountains, eight ways round. How far each stands out from what's right behind it,
  against the live game:

  | | Blue animal | Red animal | Blue flag | Red flag |
  |---|---|---|---|---|
  | Home Isle, 7:00 | +1% | -1% | -1% | -1% |
  | Home Isle, 12:00 | +2% | level | -1% | -2% |
  | Home Isle, 18:00 | -1% | level | -1% | +1% |
  | Home Isle, 22:00 | level | level | -1% | +1% |
  | The other ten worlds, 12:00 | level | -1% | level | level |

  It changed the round. Dark animals were 15% harder to see against the first version's dark night peaks, and 10% harder in rain. So
  under a dark sky the far peaks are pale, as they were. The lowest in any one world is Lagoon's blue animal, at -4%.
  Of 448 single views, six are more than 10% lower and four more than 10% higher; the lowest is a red flag at Reef, 74 to 63.
- Checked by eye, not judged: every world at midday, the other ten in the morning, at sunset and at night, and Low. The two sides
  are closest together in Timberlands' rain and on the peach skies of Bluffs and Dunes.
- Cost: level with the live game on Normal (0.4% more a frame; the live game against itself differs by 0.2%) and on High, on the
  software renderer. As many draw calls, and 1,900 more triangles on Home Isle (0.5 to 1% of the frame). Laying the far world out takes
  13 ms longer, once, as a match loads. It isn't timed on a real phone.

## Bar gate 24: Home Isle at midday at phone size on Normal (over the sea toward the mountains), with round 26, vs Sky: Children of the Light (flying to an island, from its gameplay trailer)

- **Lost**, clearly (1 judge). Sky's "island, sea and sky share one haze, so it has real scale, distance and a single finished look".
  The gap is now the sea's far edge, not the mountains: it "bulges into a hard blue dome (roughly a fifth of the frame height higher
  in the centre than at the sides) that cuts off the feet of the mountains; it should be a nearly level horizon, with small waves
  that shrink and pale with distance instead of broad cloth-like creases, and a last strip of water that fades into light haze along
  a thin, pale shoreline under the trees and peaks".
- Ours is ahead on the sky: "tall banks of warm white cumulus stacked behind the peaks giving more depth and drama".
- Next: the far sea. Smaller, paler waves with distance, and a last strip that melts into haze along a pale shoreline. The dome is
  the toy globe's own bend (`globe.ts`), which the whole game stands on: flattening it is the owner's call.
