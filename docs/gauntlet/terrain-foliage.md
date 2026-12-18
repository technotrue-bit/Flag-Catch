# Terrain and foliage lane

The ground and everything growing on it, against Tiny Glade (lush stylized ground, grass and foliage) and A Short Hike (readable low-poly islands).

Frames are shot headless at High with the HUD hidden, from fixed camera spots, and judged blind as A and B by a fresh judge each time. The frames themselves are kept out of git.

Shots:

- **Home vista:** high over our homeland on Home Isle, looking across the base to the far shore (also Autumn Timberlands and Frost Floe).
- **By the base:** eye level on Home Isle, looking across the base gate with trees either side (from round 2: standing on the trail and looking up it to the gate, so no tree ever grows where the camera stands).
- **Cliff at the shore:** out over the water off Autumn Timberlands' west cliff.

## Round 0: where we start

Bar gate, against Tiny Glade (by the base) and A Short Hike (vista, cliff): lost all three.

- By the base: "a flat, unshaded mint-green ground plane with sparse, identical grass cards ... break up the ground with changes in colour and brightness (darker clover patches, a worn dirt path to the base, denser grass clumps)."
- Home vista: "a flat lime-green carpet in a single value ... worn dirt paths leading from the beach to a clearing around the flag, darker and lighter grass patches ... groves of trees in different sizes."
- Cliff at the shore: "the shoreline is a wide, blurry pink-brown smear ... no clear edge."

## Round 1: painted ground and worn trails

Gap: the flat single-color ground (named by all three judges).

What changed:

- The ground's shader paints it: big soft patches of darker, cooler clover and lighter, warmer dry grass at two sizes, turned against each other, and a fine grain close up that fades with distance (src/groundpaint.ts). Every level; one small noise texture, three lookups a pixel.
- Worn dirt trails run from each base to its bridges and across the middle island (src/trails.ts), on the islands with no roads of their own. The ground grid carries a smooth trail weight; the shader cuts a crisp, wandering edge from it, with paler packed earth down the middle and a darker trodden rim. Trees, flowers and grass tufts keep off them. Only drawn: nothing in the match knows about them.

Ship gate (new against old, one fresh judge each): won both. By the base, the old frame lost for "one flat mint-green plane ... no path and no change in shade or hue to lead the eye to the gate". Home vista, the old frame lost for "a flat, even lime green ... no dirt path".

Bar gate: not run this round (the gap to the bar is still wide: the trees and grass are next).

## Round 2: trees in clumps, real flowers, flowery verges

Gap: "evenly spaced, identical lollipop trees" (round 0 bar gate), and, from this round's first ship gate, flowers that "read as placeholder coins".

What changed:

- Trees grow in small clumps, mostly toward the shores, framing open meadow in the middle of each island, with some standing alone. Low bushes round the edge of a clump (a tree with its trunk sunk out of sight). Each tree is a little taller or squatter than the next, in its own shade of the world's leaves. A fifth more trees overall.
- Flowers rebuilt (src/flowers.ts): a stem, two leaves and five petals round a gold eye, 39 points against the old ball's 60. Bigger clumps, and clumps of color along the trails and round each base.
- Tiny painted flowers dotted along the trails' verges in the middle distance, where a real flower would be a pixel (src/groundpaint.ts).
- Flowers, rocks, props, grass tufts, clouds and sunbeams each draw from their own random stream, so moving a tree never moves them.
- The shooter now freezes the clock and hides the clouds for ship gates: clouds drifted between runs and decided one gate on their own.

Ship gate (new against old, one fresh judge each, clock frozen, clouds hidden):

- First try, big groves and small flowers: lost both. "The tiny thin-stemmed salmon daisies are too small to see", and "all the tree mass sits in one heavy clump".
- Second try, painted flower meadows and bigger flowers: won by the base, lost the vista to "pale, washed-out speckled patches that look like smudged textures" and "trees packed into a few small dark clumps".
- Third try, clumps toward the shores, fewer bushes, painted flowers only on the verges: won both. The old vista lost for "evenly spaced, same-size single trees ... a procedural polka-dot scatter"; the old frame by the base for a tree hiding the player.

Bar gate: not run (the trees themselves, faceted balls on sticks, are the next gap).

## Round 3: grass you can see from eye level

Bar gate after round 2 (one judge each, to find the next gap): lost both. By the base, "a flat, evenly lit mid-green plane ... only a few lone grass blades" (wanting "dense grass clumps ... dark at the roots and sunlit at the tips"). The vista lost mostly to the shot itself, "the top ~45% of the frame is empty, washed-out pale-blue haze", plus falling leaves that read as "stray green confetti squares that look like render debris".

What changed:

- Grass tufts (High) are nine slim blades rising from a clump, of different heights, dark at the root, with tips from a sunny yellow-green to a deeper green, about a third denser. They take the island's baked shade, so tufts under a tree or a hill darken with the ground instead of glowing on shaded soil.
- Falling leaves are leaf shaped (pointed both ends, folded down the middle), and fall from the treetops round the camera rather than from the open sky above a high one.
- The vista shot is now framed like the reference: a steep three-quarter view, the island filling the frame, no sky.

Ship gate (one fresh judge, by the base, clock frozen, clouds hidden): won. The old frame lost for "sparse single grass blades that look like toothpicks stuck in a flat green floor".

## Round 4: evergreens among the round trees

Bar gate after round 3 (one judge each, vista now framed like the reference): lost both. The vista: "identical round-canopy trees spread evenly ... group the trees into a few dense groves of mixed species". The cliff at the shore lost on the water ("a flat teal plane full of fine white speckle ... no real shoreline", the water lane's) and on the shore itself, which renders as a soft smear rather than a cliff (next for this lane).

What changed:

- At High, dark evergreens grow among the world's own trees on the leafy worlds (Home Isle, Bumpy Bluffs, Storm Spire, and Autumn Timberlands, where they stay green among the reds). Whole clumps are one species or the other, and some evergreens stand alone. They're a little taller and slimmer than the round trees round them, and a deeper, bluer green.
- Which tree is which species comes from a random stream of its own, so the island's layout doesn't move: the same trees stand in the same places, some of them now evergreens.
- Normal keeps one species: the second costs about 26 more draws at the spawn view (131 to 157), which a mid phone on Normal shouldn't pay. Triangles go down, as pines are lighter than round trees.

Ship gate (one fresh judge each, clock frozen, clouds hidden): won both. The old vista lost for "every tree on the island is the same round lollipop canopy ... mix in a taller, darker second species such as conifers"; the old frame by the base for "a row of near-identical lollipop blobs".

A first try that let the species choice move the layout lost the frame by the base on composition, the big trees beside the gate having moved away.

## Round 5: cliffs that read as cliffs

Gap: the cliff at the shore rendered as a soft smear, the ground grid's 1 m colors blending grass, sand and rock down the drop (bar gate, round 3).

What changed:

- Wherever the ground stands steep, the ground shader paints it as bare rock in the world's rock color, cut crisply from the grass along a wandering edge, in layered bands that follow the height like a sea cliff's strata, with a dark line just under the grass lip where the turf overhangs. No flowers on rock. Gentle hills, like most of Home Isle, are untouched.
- It shows on Autumn Timberlands' shore cliffs and Storm Spire's tower too.

Ship gate (one fresh judge, the cliff at the shore): won. The old frame lost for "a blurry, washed-out smear ... It should be a crisp, opaque bank with a hard grass lip on top, a clearly brown earth or rock face with strata".

## Round 6: trees sit in their own shade

Bar gate against Tiny Glade (one judge each): lost both. The vista: "flat, shadowless lighting ... the matching trees have only tiny blob shadows under them ... add contact AO where the trunks meet the ground". By the base: the base gate itself, "two untextured blue box posts", the props lane's.

The sun stands about 58° up, so the trees' shadows land mostly under their own crowns; a lower, warmer sun is the sky lane's to give. In this lane:

- The baked shade adds a soft pool of canopy shade a few meters round anything tall (tree crowns, walls). Low rocks keep their tight contact shade.
- Ground in a baked shadow also loses part of the sky's fill, as the thing casting it hides that too, so shadows read deep and crisp.
- The ground takes the toon light through a blended ramp, so gentle hills shade softly rather than sitting in one flat step.

Ship gate (one fresh judge each): won both. The vista was close (the judge's named gap was the base flag, the same in both); by the base, the old frame lost on a falling leaf drawn huge near the lens, which is next.

## Round 7: round trees with fuller crowns, and no leaves in the lens

Gap: round trees read as "lollipop blobs on long, straight brown cylinder trunks" (round 4), and a falling leaf right by the lens drew as "a large flat lime-green shard" (round 6).

What changed:

- The round tree (Home Isle, Bumpy Bluffs, Storm Spire) has a crown of six leaf masses round a big middle one, set out at different heights so its outline breaks up like a real canopy, with a lighter top of two masses where the sun lands. The trunk tapers up from a flared foot, with two limbs reaching into the crown. The extra masses use a lighter sphere, to keep the count of points down.
- Falling leaves shrink away within about 3 m of the camera, so none ever fills the view as a big flat shard.

Ship gate (one fresh judge, the vista): won. The old frame lost for broadleaf trees as "single faceted blobs on thin stick trunks ... Rebuild each canopy as 3–5 overlapping rounded clumps".
