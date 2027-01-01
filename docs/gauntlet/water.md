# Water lane: Gauntlet log

Bar: Sea of Thieves (Steam 1172620). Reference frames are its official Steam screenshots and frames from its trailers
(launch, Season 21, A Pirate's Life). For the shoreline the reference is the Season 21 beach frame cropped to the
water and sand: clear water over pale sand with light rippling on it, a soft drop into turquoise, fine waves with
glints.

Our frames are shot headless at High, 1280x720, HUD hidden, midday, holiday decor off, from pinned cameras:

- reef shoreline: Ring Reef, camera (34, 11, 126) looking at (47, 0, 113), 55° view
- lagoon shoreline: Deep Lagoon, camera (10, 10, 124) looking at (26, 0, 112), 55° view

Frames are kept out of git; each round says what they showed.

## Round 1: shoreline

- **Shots:** reef shoreline, lagoon shoreline.
- **Before:** the shallows at High were a milky white-cyan glare that swallowed the sand and the foam line; the sea
  was one large wavy texture repeating every 16 m, with big soft blobs of highlight.
- **Change:** High's water draws its own surface. Small sharp-crested waves in two sizes drift across each other (a
  new tiling wave image, no visible repeat). The water is glass-clear over the sand, turquoise over the drop, the deep
  colour past it and darker again far out. It mirrors the sky by Fresnel (more at a glance than looking down), and
  the sun glints sharply off the crests. The sun's light ripples over the sand under the shallows (caustics). The depth
  image now keeps the dry ground just above the waterline and is read off the ground's own grid, so the foam line
  sits exactly where the drawn sand meets the water. Normal keeps its toon water with the same depth colours and a
  crisper waterline.
- **Ship gate (new vs old, 1 fresh judge):** won both shots. The judge's gap in the old reef frame: "shallows blown
  out into an overexposed white-cyan bloom that wipes out the transparency… the foam line reads as a smeared glare
  streak". In the old lagoon frame: "opaque, milky blue right up to the foam line… big soft, out-of-focus blob
  highlights".
- **Bar gate (new vs Sea of Thieves beach crop, 1 judge):** lost. Gap: "the open water from mid-frame up to the
  horizon is one flat, oversaturated cyan-to-azure sheet… no visible Fresnel, so it never picks up the pale sky at
  grazing angles… reads as blue plastic, with no swell or shape."

## Round 2: open water shape and sky

- **Shots:** reef shoreline, lagoon shoreline.
- **Gap taken from round 1's bar gate:** flat oversaturated cyan sheet, no sky at a glance, no large wave shape.
- **Change:**
  - The game draws the island on a small globe: far water dips away from the camera, but its shading normal pointed
    straight up, so the sea was never seen at a glance and the Fresnel sky never showed. The water's normal now
    follows the globe's curve, so the far sea picks up the pale horizon sky as a real sea does.
  - The sky it mirrors is a gradient from the horizon colour to the zenith's blue along the reflected ray (High also
    keeps a little of the baked sky for the glow round the sun). Normal's toon water gets the same Fresnel sky.
  - Deep water absorbs toward a darker, less saturated teal.
  - A third, long wave (about 30 m) lies under the ripples, so open water has crests and troughs all the way out.
- **Ship gate (new vs round 1, 1 fresh judge):** won both shots. The judge's gap in the round-1 frames: "a flat cyan
  sheet of even saturation dusted with identical tiny white flecks… no mid-scale swell shapes and no darker troughs or
  brighter crests"; "a flat, airbrushed cobalt plane with evenly spaced pinprick glints".
- **Bar gate:** not run this round.

## Round 3: the surf

- **Shots:** reef shoreline, lagoon shoreline.
- **Gap (round 2's frames, as the round-3 judges saw them):** the waterline was a fat, soft white glow bleeding onto the
  sand like bloom, with no lace and no wet sand.
- **Change:**
  - The depth image also keeps how far each bit of water lies from the shore, in meters. So the foam keeps its width
    in meters however gently the beach slopes: before, foam measured in depth spread over meters of a gentle beach.
  - The surf is a band of foam 0.5 to 1 m wide that surges in and out. It is solid at the waterline and breaks into
    cells toward its sharp outer edge, with a little lace behind it and thin lines rolling in parallel to the shore.
  - Foam stays just under the glow's threshold, so it no longer halos.
  - On the sand, the swash runs up and back in time with the surf: a thin glossy sheet of water with foam along its
    leading edge.
  - The sea floor under the water takes on the water's colour and darkens with depth.
  - At High the wave tops glow a lighter, greener teal over darker troughs, and the fine ripples fade sooner with
    distance.
  - Mid-round, a first try (a thin foam line only) won the reef shot but lost the lagoon shot. The judge saw "a faint
    2–3 px pale line… the clear shallows just stop at the sand like a clipping plane", so the surf band went in.
- **Ship gate (new vs round 2, 1 fresh judge):** won both shots. The judge's gaps in the round-2 frames: "a fat white glow
  with soft edges… bleeds onto the sand like bloom"; "a thick, evenly bright, blurry white halo".
- **Remaining gaps the judge named in the round-3 frames:** the shallows between the foam and the deep blue are pale
  cream with no turquoise band, and the caustics clip toward white. The open water is still an evenly saturated blue
  with same-size glints, without big swell shapes, translucent crests or dark troughs.
- **Bar gate (round 3's reef shore vs the Sea of Thieves beach crop, 1 judge):** lost. Gap: "no wave shapes. The
  whole deep-water area… is a flat, oversaturated cyan sheet covered in evenly spread, pixel-sized white specular
  sparkle from one tiny tiling normal map that never scales up or fades with distance, so the far water… turns into
  dense white static instead of reading as waves."

## Round 4: wave shapes, aqua shallows, the cliff foot

- **Shots:** reef shoreline, and a new one from the terrain lane's judge: Timberlands shore cliffs, seen from the sea
  (camera (96, 12, 34) looking at (74, 1, 22), 55°). Their judge named the sea there as the gap: "speckled water and
  no foam line where it meets the cliff base".
- **Change:**
  - Rows of wind-driven swell in three sizes (about 18, 11 and 7 m): sharp crests over wide troughs, moving at deep
    water's own speeds, calm right by the beach. Crests are shaded lighter and greener, troughs darker toward navy.
  - The fine ripples flatten out by 60 m instead of shimmering to the horizon.
  - The sky is mirrored in the long waves only, with a little of the ripples. Sharp glints stay on the sun's path on
    the water and dim under rain and storm clouds. This removes the even white static.
  - Back-lit by the sun, the wave tops glow turquoise.
  - The shallows are absorbed exponentially, so the water is clear right at the edge and a saturated aqua within a
    meter. The caustics take the sand's colour instead of adding white.
  - The surf keeps breaking white against a cliff's foot, where the water is deep right at the rock.
  - Weather sets how rough the sea is. Under a clear sky the swell is low and the ripples stay crisp. In rain and
    storms the swell rows rise, troughs go dark, the surf band widens, whitecaps break on the crests and the wind draws
    streaks of foam along them.
  - The water's own colour stays under the glow's threshold, so only glints bloom.
- **Tries along the way (ship gate, 1 judge each, vs round 3):**
  - 4a: the cliff won ("glitter pasted onto a storm" was the old frame). The reef lost: the shallows went "flat,
    oversaturated neon cyan… like coloured gel" and bloomed.
  - 4b, with moderate aqua and the glow cap: the cliff won again. The reef lost: the swell rows and dark troughs made
    calm water read as "dark navy blotches and long stretched white streaks… instead of crisp sunlit ripples under a
    clear sky". So 4c ties them to the weather.
  - 4c, with rows and troughs tied to the weather: the reef won (main's shallows were "a blown-out cream-yellow haze
    with no turquoise tint"). The cliff lost: rain water read as "big, soft, smeared whitish blotches… no crisp
    ripples", the long texture wave mirroring the grey sky. So 4d keeps the ripples crisp in rain, lets the swell rows
    carry the long shapes there, and darkens and greys the water under rain clouds.
- **Ship gate (round 4 final vs main, 1 judge per shot):** won both. Reef (4c): main's shallows were "a blown-out
  cream-yellow haze with no turquoise tint". Cliff (4d): main's rain water was "lit for a sunny day under a storm
  sky… warm-gold sun-glint sparkles that bloom". Remaining gaps the judges named: on clear days the open water is still
  an even cyan with thin white glint dashes everywhere; in storms the sea needs real swell displacement and heavier,
  rolling shapes.

## Round 5: the lava sea

- **Shots:** Lava Loop shore (camera (32, 10, 126) looking at (50, 0, 112), 55°) and wide (camera (20, 22, 140)
  looking at (70, 0, 95), 60°).
- **Before:** a flat bright-orange plane with one wavy yellow vein pattern repeating every 26 m.
- **Change:** the lava gets its own shader (`lavaMaterial`), at Normal and High:
  - Dark plates of cooled crust drift on it, split by cracks that glow: big plates, and finer cracks inside them,
    warped so no cell is a straight-sided polygon.
  - Molten pools well up where the crust has broken. The crust melts away where the lava laps the rock, with a
    white-hot line at the shore (from the same baked shore distance as the sea).
  - The glow breathes with the existing pulse and passes the glow's threshold at High, so cracks bloom.
  - The old vein texture is gone.
- **Ship gate (new vs main, 1 judge, both shots):** won both. The judge on main's lava: "one flat, fully saturated
  orange covered edge to edge in identical, evenly spaced sine-wave yellow squiggles… It reads as an orange ocean or a
  wallpaper tile, not molten rock."
- **Remaining gaps the judge named in the new lava:** close up, the plates are only a little darker than the seams,
  and the hot blobs and shoreline glow flood the foreground. From height the crust is one size of near-identical cells,
  "a static honeycomb or giraffe print" with no big shapes, flow or quiet areas, turning to busy noise in the distance.

## Round 6: the lava, second pass

- **Gap (from round 5's judge):** the plates were only a little darker than the seams, the glow flooded the foreground,
  and from height the crust was one size of identical cells, "a static honeycomb".
- **Change:**
  - Near-black basalt plates, warmer only at their edges where the glow lights them from below.
  - Cool and hot zones drift with the flow. Cool zones have big dark rafts with hairline seams. Hot zones have wider
    seams and molten pools.
  - The cells are drawn out along the flow, and the fine cracks fade out with distance.
  - The shoreline melt is narrower. Seam cores burn orange to yellow.
- **Ship gate (vs round 5's lava, 1 judge, both shots):** won both. The judge on round 5: "one blown-out value… a
  glowing Voronoi tile floor rather than lava"; "a uniform honeycomb… a procedural turtle-shell texture".
- **Remaining gaps named:** away from the shore the crust reads cold, with hairline cracks breaking into dotted chains.
  It wants continuous, antialiased crack widths, a heat ramp from each seam into its plate, varied heat per plate, and
  about a quarter of the surface opened into wide molten channels between floes of varied size.

## Round 7: clear-day swell (not shipped)

- **Gap (bar gate on round 4's reef shore, lost):** "the open water is a flat plane covered in a uniform,
  high-frequency streaky normal map… tiny white specular flecks spread evenly everywhere… no readable swell".
- **Tries (ship gate vs main, 1 judge each, reef and lagoon):**
  - 7a: short-crested swell rows in wave groups, faces toward the camera lit turquoise, the ripples calming by 70 m.
    Lost both: "a flat tinted plastic sheet, not moving water"; "the foreground water… soft, smeared and nearly
    featureless".
  - 7b: main's crisp ripples kept, gathered onto the swell's crests and the faces toward the sun. Lost the reef ("mushy
    ripples and few, weak glints… next to the crisper, sparkling chop"). The lagoon "win" came down to a stray leaf in
    the old frame, so it doesn't count.
- **What it shows:** judged head to head, any calming or gathering of the even, crisp sparkle loses. The bar judges ask
  for swell tall enough to break the horizon, which the play area's water can't have: it stays level so swimmers ride
  the match's surface. The patch is kept out of git. Next: swell geometry out past the play area, where the sea
  already rolls.


## Round 8: a swimmer's wake

- **Gap (open water with a swimmer at speed):** a shark at full speed left nothing on the water but the splash cubes,
  so it looked parked on a scrolling ripple texture.
- **Change:**
  - A rider moving through the water now leaves a boat's wake. It is wider and stronger the faster the rider goes, and
    there is none at a crawl.
  - The wake has a trail of churned water straight behind: white foam clumps over bright, bubbly aqua water. The foam
    opens into lace as it spreads and fades.
  - Two bow waves fan out from the rider's nose in a V, their crests broken into uneven foam.
  - It uses the flyers' wake pool: one draw, no texture. It is drawn dipped with the globe, so far-off wakes lie on
    the sea, and capped under the bloom threshold, so it never glows.
- **Ship gate (vs main, 1 judge, chase camera and raised rear view):** won both. The judge on main: "the sea does not
  react to the rider at all… a rider who should be moving fast looks parked on a scrolling ripple texture".
- **Remaining gaps named:** the wake is a flat decal with no displacement. The centre trail reads as a "washed-out
  cream-green smear… more like a sandbar than foam". The arms are thin and straight, with no bow wave or spray where
  the rider cuts the water. From above, the trail stays opaque too far before it spreads and fades.

## Round 9: swell at the horizon, and far water in the haze

- **Gap (last bar critic, and the sky lane's):** on a clear day there was no swell tall enough to break the horizon.
  The far sea stayed a vivid "neon cyan" right up to a hard edge against the hazy sky and land.
- **A different approach from round 7:** no calming of the near ripples (that lost twice). The near water is left
  exactly as it was, and the change is all at the far edge:
  - A far swell rises toward the horizon wherever the camera is. The globe puts the horizon only sqrt(eye height /
    BEND) out, about 60 m, so the play area often reaches past it, and a swell only outside the play area wouldn't
    show. The swell starts at half the way to the horizon and is full by 90%, over deep water only.
  - The water within reach stays level. An animal swimming far off rides the swell (render only, through
    `World.swellAt` and a CPU copy of the waves), and wakes fade out before the swell starts.
  - Trochoidal (Gerstner) waves: crests peak between wide troughs.
  - The far sea melts into the fog's colour by how near the horizon it lies.
- **Ship gate (vs main, 1 judge, reef sea view and lagoon swimmer chase camera):** won both. The judge on main: "an
  evenly chopped dome whose horizon is one smooth, unbroken arc, and its ripples keep full contrast right up to the
  beach… a rippled lake on a tiny planet rather than an ocean".
- **Remaining gaps named:** the swell is "a soft, symmetric hump… with the same fine chop stretched over it and no
  sharpened crest, foam, light glowing through the wave or shadow in the trough", so it half-reads as the surface
  bulging over the far beaches. The middle distance keeps the same even chop.

## Round 10: waves rolling in to the shore

- **Tried first, dropped unjudged:** shading the round-9 horizon swell (dark troughs, turquoise crests, a foam lip)
  with shorter, sharper waves on a finer grid. Seen from the shots' cameras, the swell zone is only a thin band at the
  top of the sea, so the shading hardly showed, and the taller crests hid more of the far islands. The swell can't come
  nearer: flags, pickups and spray all sit at the flat sea level.
- **Gap (the brief's first shot, the shoreline; earlier bar critics: "no wave shapes"):** the shore had only a still
  foam rim. No wave rolled in or broke.
- **Change (High):**
  - Ridges of water roll in toward the beach about 12 m apart, in time with the swash, so a crest reaches the sand just
    before the surf surges up it. They reach the shore at a slant and come in sets.
  - Each ridge is drawn from the baked distance to the waterline: it tips the water's normal, so the sky and the light
    move across it, and its band carries more water over the sand, so it reads a deeper turquoise.
  - The crest breaks into a ragged lip of white foam a few meters out.
  - Shading only, so the water stays level for swimmers.
- **Ship gate (vs round 9, 1 judge, lagoon and reef shores):** won both. The judge on round 9's lagoon: "a glassy,
  still lagoon with an even painted foam rim and no wave line rolling in or breaking anywhere".
- **Remaining gaps named:** the whitewater is "a flat, patchy foam decal sitting out in the deeper blue with no crest,
  steepened face or lip under it, and it never reaches the beach". On the reef the only motion is "a faint mint swell
  band… no crest highlight, foam front or run-up". The shoreline foam is "still a fixed painted rim".

## Round 11: white only where it's earned, swells you can read, whitewater at the shore

- **Bar gate first (live main vs Sea of Thieves, 1 judge):** lost both.
  - Shore: theirs has "real rolling swells coming in toward the beach, with pale crests, darker teal faces and a last
    wave that turns translucent green as it thins over the sand". Ours was "a flat sheet right up to the shore, covered
    mid-frame in even white dashes", its foam with "no wave under it".
  - Open sea: theirs is "built from long swells with lit and shadowed faces, and its bright white is grouped into one
    sun-glitter path". Ours "spreads the same white dashes evenly from foreground to horizon… they look like noise
    rather than light".
- **What the dashes were:** the ripples mirrored the thin pale band just above the horizon sharply, so every tilted
  facet flashed cream-white. Round 7 fought them by calming the ripples and lost; the fault was the colour they
  mirrored, not their crispness.
- **Change (High unless said):**
  - The sea mirrors the lower sky blurred together, a mid blue, as a rippled sea does (High and Normal). The ripples
    stay crisp; white is left for the sun and foam. The baked sky's share drops from 30% to 12%, and seen at a glance
    the mirror is never as strong as glass.
  - The swells show in fair weather: their slope is most of rough weather's, their faces toward you lie darker and
    their backs lighter, and the mirror follows them more than the ripples far off.
  - A few crests break on calm days, in sparse groups.
  - At the shore a broken crest trails a band of whitewater toward the sand, opening into lace, with a steep darker
    face of water just ahead of it.
- **Ship gate (vs main, 1 judge, swimmer chase camera and lagoon shore):** won both. The judge on main: "equally
  bright white streaks cover the surface edge to edge… static scratched over a smooth mound, burying the swell";
  "no wave ever arrives at the beach".
- **Caught before shipping:** the first cut left two of the new values undeclared on Normal, so its sea didn't draw at
  all. `sky-water.test.ts` now expands both versions of the sea's shader and fails if any value of the sea's own is
  used without being declared.
- **Remaining gaps named:** the open swell is "too low and softly lit, with no crests, lit faces or translucency", with
  "dull grey-beige reflection patches". The breaker's leading edge is "a razor-sharp, jagged cut-out with no face
  height or tumbling white water".

## Round 12: tall swells, white wakes, a breaker with a face

- **Gaps (round 11's ship judge):** the open swell was "too low and softly lit, with no crests, lit faces or
  translucency", with "dull grey-beige reflection patches"; the breaker's edge was "a razor-sharp, jagged cut-out with
  no face height or tumbling white water".
- **What the beige patches were:** not reflections but the swimmer's wake. Its foam was one flat tone tinted by the gold
  sun, about (191, 205, 186) on screen, the "cream-green smear" round 8's judge named.
- **Change:**
  - Two long swells, 31 and 23 m from crest to crest, cross at an angle, with narrow crests and steep faces over long,
    flat troughs. They carry most of the sea's slope, so it shades as tall, rolling water: dark faces toward you, light
    backs, and crest tops lit a bright turquoise as the sun comes through them. The surface itself stays level, so
    swimmers and floating things don't move. (High)
  - A first cut with rounded long waves shaded as broad smudges and didn't read as waves; the narrow crests, which
    put the dark face and the lit top side by side, were what made it work.
  - The swimmer's wake foam is white in any light (it takes the light's brightness and a quarter of its tint), with
    bubbles and small holes in it.
  - The breaker's front edge is ragged and soft, tumbling forward over a face that is dark at its foot and lit through
    turquoise at its lip. (High)
- **Ship gate (vs main, 1 judge, swimmer chase camera and lagoon shore):** won both. The judge on main: the wake "reads
  as a muddy decal rather than churned, aerated white water"; the wave front "reads as a torn paper layer".
- **Remaining gaps named:** the wake has "no bow wave, displaced trough or raised shoulders", and its arms break into
  disconnected dashes. At the sand, "a stiff, sawtooth white ribbon with no wet sand, run-up or backwash, so the sea
  stops at the beach instead of washing onto it".

## Round 13: the sea washes onto the beach, and phones get the real sea

- **Shots checked:** headless Chromium has a software GPU, which forces Low graphics. The shooter has reported a real
  GPU since before the first judged round (added 7 hours before it), so no round was judged on Low. From now on every
  gate shot's level is read back from `__FC__.look.level`, and one frame per gate is Normal at phone size.
- **Bar gate (live main vs Sea of Thieves, 1 judge):** lost both.
  - Beach: ours is "a nearly flat sheet with blurry flecks", its foam line "lies on top with no wave under it", while
    theirs is "built from overlapping raised swells with light faces, dark troughs and fine ripples that follow them,
    ending in a see-through green wave front at the sand".
  - Open sea: "hardly any wave has a clear lit side and dark side", against "dark troughs, paler backs and a path of
    sharp sun sparkles breaking along the crests"; detail should also "shrink and soften… with distance".
- **Change:**
  - One swash beat, shared by the sea's shader and the sand's (`SWASH`): a wave's crest reaches the sand, the water runs
    up in a rush, then drains back slowly, higher with the bigger sets.
  - On the sand (High and Normal): a thin sheet of water with a line of foam on its front and froth left webbed behind
    it, in uneven tongues along the beach. The sand it reached stays wet, darker and cooler, shining with the sky.
  - At the waterline (both levels): soft lobes of froth instead of the old rim, whose edge came from a cell pattern and
    showed as sawtooth spikes.
  - Normal, which phones start on, had a plain gradient with a painted stripe. It now draws the two tall swells and
    the shore's breaking wave (face, lip, whitewater) as well, for three small noise reads and no ridge tilt in the
    sky's mirror; the shore's wave is skipped everywhere but near the shore. Its foam is white rather than cream.
- **Found on the way:** the first cut's sand shader had an unfilled template placeholder and failed to compile; the
  shader tests now cover the sand too and reject placeholders. A breaking wave's distance from the shore was measured
  from the wrong crest, which drew a thin foam line ahead of the next, unbroken wave; fixed. On Normal the foam on far
  crests showed the noise image as a lattice in storms; it uses smooth patches there instead.
- **Ship gate (vs main, 1 judge, lagoon shore on High and on Normal at phone size):** won both. The judge on main:
  "flat, hard-edged triangular shards butted straight against dry sand"; on the phone "nothing actually breaks or
  washes in… a sea that is little more than a colour gradient".
- **Remaining gaps named:** the breaking wave is "a hazy, half-transparent foam smear lying flat on the surface with no
  raised crest or curl"; on the phone it "reads as a flat beige cut-out… no volume". The wash on the sand ends "in a
  thin, broken dashed line".

## Round 14: the breaking wave stands up

- **Gaps (round 13's ship judge):** the breaking wave was "a hazy, half-transparent foam smear lying flat on the surface
  with no raised crest or curl"; on the phone it "reads as a flat beige cut-out… no volume".
- **Change (`src/breakers.ts`, High and Normal):** the waves on the beaches are real shapes.
  - A ribbon follows every beach, a row of cross-sections of one wave side by side. As it rolls in it turns from a smooth
    swell to a lip thrown forward over a dark hollow, then to a tumbling heap of whitewater that runs up to the sand.
    It keeps round 13's swash beat, so the shape, the foam drawn on the sea under it and the water washing up the sand
    are one wave.
  - Each wave has its own peaks, which stand taller and break sooner than the shoulders between them, so it peels along
    the beach instead of falling all at once. It is a little over a meter tall at its peaks, a fifth more in storms.
  - It has the sea's own colour for its depth, its ripples, mirrored sky and glints (High), and thins to a turquoise the
    sun comes through at the lip. Its foam is a new image of heaped-up bubbles, and spray blows off the crest.
  - Shores that drop away steeply, ponds, pools and narrow channels stay calm. Far waves sink into the sea before the
    horizon.
  - The sea itself stays level. Animals in the water are drawn riding up and over the wave (drawing only: the match
    knows nothing of it), so nobody disappears inside one.
  - The sea's painted foam now starts where the wave falls, and spreads as lace over the shallows ahead of it.
- **Found on the way:** foam tinted with the sun's light came out sand-coloured by day; it takes the hour's colour from sun
  and sky together, which is white at noon, blue at night and rosy at sunset. Froth scrolling at two speeds on the
  wave's front and back smeared into lines between them; they are now two readings, faded into each other. Holes cut in
  the lip to roughen its edge showed the sea behind as blue notches; its edge now breaks up in the foam alone. A test
  showed gently shelving beaches got waves a third too small.
- **Ship gate (vs main, 1 judge, both frames Normal at phone size: lagoon shore from above, and from the beach):** won
  both. The judge: "an actual breaking wave, a lit turquoise body with a bright white crest that gives the shore depth
  and a focal point", against "a wide milky foam pattern lying flat on the water"; "stands up with real height and light
  glowing through its cyan face", against "a flat lagoon with smeared, greyish foam and no wave at all".
- **Fixed after the gate, checked by eye and not judged again:** the flaws the judge named in the winning frames. The
  foam was cut off cleanly along the lip, a straight edge ran over the fallen crest, and the far shore's wave drew a
  dashed line on the horizon. The face was one even cyan with "only a crease where a dark hollow should be", and no foam
  spread into the shallows ahead.
- **Checked by eye:** Lagoon, Reef, Home, Harbor, Frost and Timberlands, Storm in rain, one sunset and one night, a
  swimmer as two waves pass, and Dunes, which has no sea to break.
- **Cost:** one more draw. On Normal at phone size a frame takes 4% longer to draw in the software renderer from the usual
  shoreline camera, and 10% longer with the wave filling the view (measured before the fixes above, which add no image
  reads). Only the ratio means anything, and it isn't timed on a real phone. Building an island's waves takes about
  40 ms on this machine, once.
- **Remaining gaps named:** foam on the fallen wave is "flat white cut-outs", and next to Sea of Thieves the wave still
  "looks laid on top of the water".

## Round 15: whitewater with body, and phones get a sea that sparkles

- **Gaps:** round 14's ship judge called the fallen wave's foam "flat white cut-outs" on "two stacked tubes". Round 13's
  bar judge asked for "a path of sharp sun sparkles breaking along the crests" and detail that softens with distance.
  Normal's open sea was still a smooth gradient.
- **Change:**
  - Normal's sea has ripples: they tip the sky it mirrors, sharply close by and hardly at all far off. They cost no new
    image reads, since the noise its foam already reads carries their slope. In them, along the sun's path, sit a soft
    shine and small sharp sparkles, most on the crests. Rain dims them and storm clouds put them out.
  - The ripples and sparkles run on over the breaking waves, which looked like plastic beside a rippled sea.
  - Whitewater has something to thin out into: milky, air-filled water under and round the froth. The froth is heaped
    in bigger billows with lit tops and blue undersides, and its edges are soft.
  - The lip pours down the wave's face instead of breaking out in puffs all over it, strands of water fall from it over
    the hollow, and the water churns white where it lands.
  - Each wave has high peaks and low shoulders, so it no longer runs along the beach as an even roll. A wave with the sun
    behind it glows instead of standing up as a dark band.
  - High's glints on the water are smaller and no longer bloom into white blobs.
  - On the beach, the foam laps up the sand in lobes instead of ending in a clean arc, and the last of the wash drains
    away as wet sand, without scraps of white. It follows the water's slow bob.
- **Ship gate (vs main, 1 judge, both frames Normal at phone size: open sea toward the sun on Home, and Lagoon's beach):**
  won both. The judge: "alive with ripples and a real sun-glitter path over a crest lit through in turquoise", against
  "bare airbrushed gradients that read as smooth plastic"; "reads as real moving water", against "white patches stuck on a
  cyan tube".
- **Bar gate (vs Sea of Thieves, 1 judge, High):** won the beach, the first win against the bar; lost the open sea.
  - Beach (Lagoon, cropped to water and sand like the reference): "The sea actually arrives at the beach: a translucent
    teal breaker foams along its crest, caustics play over the sandy bottom, and a lacy wash draws the waterline." The
    judge still found the reference's ripples "finer, more natural". The reference is the calm Season 21 beach used since
    round 1, which has no breaking wave in it, so this is a win over that frame, not over every beach in that game.
  - Open sea toward the sun (Home): ours "bleaches to flat pale blue between the horizon and the green band… so it reads
    as a snowfield with almost no chop or foam to give it scale"; the incoming wave is "an even stripe from edge to edge,
    like a plastic tube"; "the sun sparkle stops short of the horizon". Theirs has "layered swells and chop in a deep
    green sea that break the sun's reflection into one long glitter path".
- **Fixed after the gates, checked by eye and not judged again:** the pouring lip, falling strands and churned foot; the
  peaks and shoulders; far ripples that showed as thin dark scratches on Normal; the foam's clean arc on the sand; and an
  incoming swell that mirrored less sky than the sea round it. All were named by the two judges.
- **Cost:** no new draws. On Normal at phone size a frame takes 2 to 5% longer to draw in the software renderer than
  live main, over two runs in two views. It isn't timed on a real phone.
- **Remaining gaps named:** the far open sea, as above: bleached, without chop, foam or layered swells to give it scale,
  and a glitter path that should reach the horizon.

## The tide: Harbor City's lanes change hands

Asked for by the owner: "low tide exposes sandbars for wheeled rides, while high tide floods them so Shark Carrier and water
riders own the lanes." The design is in `docs/superpowers/specs/2026-12-25-tide-design.md`, the plan beside it.

- **What it is:** two sea channels run in from Harbor City's coasts, past the flank zones, to a basin short of the middle.
  Three sandbars lie across each. The sea stands low for a minute, comes in over 15 seconds, stands 2 m higher for a
  minute and goes out again. A horn and one line on the message line warn everyone 15 seconds ahead. Every zone and the
  main road stay dry at every level.
- **One clock:** the level is worked out from the match's clock and nothing else (`tide.ts`), so every phone, a phone that
  joins late and a match opened from a save have the same sea. A match asks its own field (`m.field`); what's drawn asks
  `SEA_Y`, which `main.ts` sets once a frame.
- **Nothing baked twice:** the depth image is baked once at high water, with both tides' shores in it, and a uniform says how
  far down the sea stands. On maps without a tide the shaders' text is the same as before, letter for letter, and matches
  play out the same, step for step (11 checked, one a map or mode).
- **Ships:** two charts, one a tide. From the horn on, the ebb carries a ship out as fast as it has to, at anchor or not, so
  none is ever left on a sandbar.
- **Today's rides:** the motorcycle and the snowmobile ride over water, so the tide never keeps them off a flank. Ice floats
  up as the sea comes in, snowflakes ride on it, and a laser's flames go out under it.

**Why one minute at each level.** It was to be two. But a Conquest match here lasts about 135 seconds on main, so most would have
ended as the first high tide came in. The owner agreed to one minute.

**Both teams alike.** On main CPU players read the zones in the south's order and split up by their own number, and the north's
start half way through the count. It evens out there, but with a channel on the far side of each team's home it didn't: the
north sent 12 guards to its near flank in the opening where the south sent 6, and held it 74% of the time against 53%. On a
map with a tide each team now reads the zones from its own end, starts as the other's mirror image and chooses by place in
the team. The other Conquest maps are as they were.

**60 matches on each build** (128 a side, CPU on both, seeds 101 to 160, the first 20 seconds left out). Main has no tide; its
columns are the same minutes of the match. Errors are one standard error.

| Share of fights won | main, 1st minute | main, 2nd | low tide | high tide |
|---|---|---|---|---|
| Wheels that water stops | 64% | 69% | 63% | 64% |
| Motorcycle and snowmobile | 46% | 45% | 45% | 43% |
| Swimmers | 25% | 30% | 27% | **40%** |
| Shark Carrier | 64% | 60% | 55% | 53% |
| Flyers | 49% | 48% | 51% | 50% |

(Errors 0.5 to 1.1 points; 1.5 to 2.7 for the Shark Carrier.)

| | main | with the tide |
|---|---|---|
| South won | 25 of 60 (42 ± 6%) | 30 of 60 (50 ± 6%) |
| Match length | 136 s | 151 s |
| Flanks contested, 1st and 2nd minute | 73%, 46% | 80%, 80% |
| Flanks taken by more swimmers than wheels | 27%, 11% | 26% at low tide, **90% at high** |
| Ships inland at high tide | never | 54% of the time, in 58 of 60 matches |
| Ships' hits on riders in zones, a minute | 0.5, 0.4 | 0.2 at low tide, **1.1 at high** |
| Ships sunk, a minute afloat | 0.4 | 0.6 at low tide, 0.7 at high |

- **Swimmers get their turn; ships get theirs at a price.** A ship inland hits riders in the zones five times as often as at low
  tide, and it's in the thick of it: rivals swim up inside the shortest range of its gun. So it wins about as many fights
  at high tide as at low, not more.
- **Tried for the ships, over 12 matches each, and dropped:** keeping clear of crowds, and two swimmers as an escort. Neither
  beat the noise. Kept: a ship with rivals alongside launches its planes.
- Wheels still win the most fights at either tide, and swimmers the fewest, as on main: that's how the rides are balanced,
  and the tide doesn't touch it.
- **Horde**, waves reached of 15, main and then with the tide: teams of 8, 2.7 and 3.5 (10 matches each); of 16, 4.8 and 5.5
  (12 each); of 32, 13.4 and 12.2 (12 each). All within chance.
- **Cost:** a step of a 128 a side match takes 7.5 ms against 7.2, and setting one up 272 ms against 145. In the software renderer
  at phone size a frame takes from 19% less to 9% more on Normal over four views, and from 23% less to 6% more on High; draw
  calls are within 20 of main. Not timed on a real phone.
- **Remaining:** Ring Reef and Deep Lagoon have no tide yet. Not checked: a real phone, the horn by ear, two phones in one room.

## The bite: the Shark Carrier owns the channels at high tide

The owner asked for a high tide on which the "Shark Carrier and water riders own the lanes". The swimmers got their turn in the
round above, and the ship didn't. The design is in `docs/superpowers/specs/2027-01-01-shark-bite-design.md`.

**The cause, counted before anything was built** (60 matches of main, 183 minutes of ships up a channel at high tide):

- **Ships are sunk from close by.** 64% of the hearts they lose there and 71% of the sinkings come from within 15 m. Swimmers
  do the most (37% and 43%), then motorcycles and snowmobiles shooting from the banks (19% and 22%) and flyers (17% and 18%).
- **Nothing aboard answers them.** The gun can't drop a shell nearer than 9 m. From 9 to 15 m it can, but the shell is over a
  second in the air and a swimmer has moved on: 13 shells a knockout.
- **Flying off is no answer.** The jets do no better than the gun, and the ship left at anchor loses hearts faster, 9.0 a
  minute against 7.4.

**What a captain does now: a tap of FIRE bites.** With a rival within 15 m, ahead or to either side, the jaws open, the bow
rears and swings round to them, the ship surges and the jaws snap shut. A swimmer goes down in one bite; a ship loses 1.5
hearts. Then the jaws rest for 4 seconds. Holding FIRE aims the deck gun as before, and so does a tap with nobody in reach.

- **No new button and no new words.** FIRE changes its face while somebody's in reach, the way GRAB does, and a gold ring on
  the water shows who it would be.
- **A rival can beat it.** The mouth gapes for 0.45 seconds before the ship moves, with a growl and a red ring that closes in
  on the one it's after, and from then on the surge goes straight. Going aside, diving or getting behind it beats it.
- **Seen from the side.** Behind the ship its own deck hides the jaws, so for your own bite the picture goes round to its side,
  clear of the thumb buttons, and back again. You steer as always. With Reduce motion on, the picture stays where it is,
  nothing shakes, and there's less water and confetti.
- **Computer captains bite** by the same rules, a moment slower to react, and better on Hard than on Easy. A guest's phone
  works out its own ship's bite without waiting for the host. Online version 19.
- **The ebb leaves a ship alone while its jaws are open.** It used to carry a biting ship out to sea backwards.

**Tried, and dropped: small deck guns that fire by themselves.** Over 12 matches each, the ship won 68% of its fights at high
tide with the guns and 65% with the bite, the same within the error. But the guns left swimmers under the 38% they have to
keep, and the player does nothing. So it's the bite.

**60 matches on each build** (128 a side, CPU on both, all on Medium, seeds 101 to 160, the first 20 seconds left out), main as
it was before the Patrol Python came in. Errors are one standard error.

| Share of fights won | low tide, main | with the bite | high tide, main | with the bite |
|---|---|---|---|---|
| Wheels that water stops | 62.6% | 62.3% | 64.0% | 64.2% |
| Motorcycle and snowmobile | 45.3% | 46.3% | 42.7% | 42.9% |
| Swimmers | 28.3% | 28.3% | 40.4% | 39.3% |
| Shark Carrier | 58.2% | 57.9% | 50.0% | **68.0%** |
| Flyers | 50.5% | 50.0% | 49.4% | 48.6% |

(Errors 0.4 to 1.0 points; 1.5 to 1.9 for the Shark Carrier. Its gain at high tide is 18.0 ± 3.0.)

| | main | with the bite |
|---|---|---|
| South won | 27 of 60 (45 ± 6%) | 24 of 60 (40 ± 6%) |
| Match length | 151 s | 154 s |
| Flanks contested, low and high tide | 82%, 77% | 80%, 81% |
| Flanks taken by more swimmers than wheels | 27%, 100% | 32%, 100% |

- **On main with the Patrol Python in it, 30 matches on each build** (seeds 101 to 130): the Shark Carrier goes from 54.0% to
  68.3% at high tide (+14.3 ± 5.1) and stays at 56.3% at low tide. Swimmers stand at 38.3% and 38.1% at high tide, so they're
  only just over the 38% they have to keep. The rest is within chance. South won 15 and then 18 of 30, in 147 and 145 s.
- **Teams of 8**, a ship on each side, 20 matches on each build: the south won 11 both times. Ships stay out at sea there, so
  a bite comes up less than once a match. Without a ship nothing changes at all: 30 matches of 1 against 1 came out the same,
  point for point.
- **The five other maps with ships in them**, 16 matches on each build (flags at 32 a side on Deep Lagoon, Ring Reef and Storm
  Spire, Conquest at 128 on Autumn Timberlands and Snow Peak Village): the ship wins 73% of its fights both times (219 to 80,
  then 273 to 102). Deep Lagoon moves the most, from 61% to 69%, and that's within chance.
- **Horde**, waves reached of 15, main and then with the bite: teams of 8, 2.8 and 3.3; of 16, 6.8 and 6.4 (12 matches each).
  All within chance.

**Judged blind, twice, by fresh judges.**

- **Against main, the same moment in both:** the bite won. "The ship rears up, opens its jaws, bites and throws the rider into
  the air, so I can follow who did what to whom", where main's "barely moves; it lobs a shell that ends in a generic
  fireball".
- **Against the burning Megalodon of Sea of Thieves** (its official 2026 trailer, six frames a fifth of a second apart): the
  bite won again, because "it reads at a glance: a ring marks the victim, the jaws gape, they clamp, the victim flies out",
  and in theirs "you never see teeth or an open jaw". But theirs "looks better and hits harder": it rears as high as the
  sails, sweeps past the camera and leaves the ship burning. That's the gap that's left.
- **What they named in ours was changed afterwards, and not judged again.** The snap was hidden by its own spray: now the jaws
  are seen shut for 0.15 seconds before the water goes up. The view stood far off at that moment: now it punches in. The ship
  went stiff after it: now it rocks, and chews once. A gray disc under the bow and a name that stayed behind are gone.

- **Cost:** none measured in a match step: 43.9 ms and 44.4 with six matches on four cores, the two builds side by side (7 matches
  each). A ship with its jaws shut is the same one mesh as before. The jaws are cut out of its hull as the ship is built, in
  small steps, so opening the game stays smooth.
- **Remaining:** from the side the lower jaw is a plain white box, and the far fin's tip shows under the raised hull. Not checked:
  a real phone, two phones in one online match, the sounds by ear, Horde in teams of 32.
