# Characters lane: Gauntlet log

Bar: Party Animals (Steam 1260320), its soft, tactile, toy-like animals. Shots that matter: close third-person on a lion, penguin, eagle, mammoth and frog, in daylight and at sunset; a crowd of 8+ mid-match; a KO.

How each round is judged: frames are shot headless at High graphics with the HUD, minimap and find-me rings hidden, at 1280x720. A fresh judge (a new agent each time, told nothing about which frame is ours or what changed) picks A or B blind and names the single biggest gap in the loser. Before/after frames stay out of git.

## Round 0: baseline vs the bar

- **Shot:** lion close-up on its quad bike, front three-quarter, Home island, day (vs the Party Animals tiger screenshot, cropped off its logo) and sunset (vs the corgi-in-snow screenshot).
- **Bar gate:** lost both (2 of 2 judges picked Party Animals).
- **Gaps named:** "fur reads as flat sandpaper speckle on almost unlit yellow inside a heavy ink outline, so it has no plush volume"; "a cel-shaded sticker, not a plush you could squeeze". Both asked for soft wrap lighting with a visible edge between light and shade, contact shade where the mane meets the face and the arms meet the torso, combed fur with darker roots, and a fuzzy silhouette in place of the hard outline.

## Round 1: plush light, contact shade, soft silhouette

- **Changed:** new `src/plush.ts`, used by `src/critters.ts`.
  - The animals' toon ramp (four hard steps) is replaced by a plush light: the sun wraps round each form with a smooth but visible edge, warms just past that edge (light through felt), and fuzz catches the light toward the silhouette (velvet sheen). The ride is toy plastic with a soft highlight; eyes and noses get a small wet one.
  - Contact shade baked once per kind: every vertex looks over its half sky and counts how much the animal's other parts hide, so manes darken where they meet faces and arms where they press on bodies. One number a vertex, no extra draws.
  - The ink outline fades out closer than 4 m and is full width past 12 m (about 90% at the play camera), in a deep shade of each part's own color instead of near-black.
  - Shell fur (High) now covers the body's coat as well as the head (one switch for both), with finer strands combed down and back, lighter tips and plush light.
- **Ship gate (new vs old, lion day):** won (fresh judge picked the new frame).
- **Bar gate (vs the tiger):** lost. Gap named: "the fur looks like sparse, aliased, hard-tipped spikes of noise, with a static halo around the silhouette and glitter sparkle on the paws, and it buries the form; rebuild it as short, dense, combed plush with soft faded tips and no glints, so clean shading with a clear terminator and AO under the mane and arms shows the volume."

## Round 2: a short, dense nap instead of spikes

- **Changed:** the fur's strands are 2.5 times finer and half as long (3.2 cm), a strand's root is only a shade darker than its tip and its tip no brighter than the coat, and fur takes less of the fuzz sheen than bare skin, so it reads as a soft nap over the form instead of noise. The plush light's terminator is a little tighter and its shadow side a little deeper, and the contact shade reaches further (55 cm) and darker.
- **Ship gate (round 2 vs round 1, lion day):** won. The judge on the old frame: "fur strands too long and too high-contrast: the paws burst into spiky sea-urchin starbursts and the mane gets a grainy, static-charged fringe."
- **Bar gate (vs the tiger):** lost. Gap named: "coarse, high-contrast grainy static, with bright speckled strand tips fizzing off the arms, paws and mane edges and no shadowing at the roots, instead of short, dense, velvety plush: shorten the shells and add more of them, remove the per-strand brightness noise, fade the tips and darken the inner shells, so smooth core shading and a soft fuzzy rim carry the form."

## Round 3: velvet nap with soft tips

- **Changed:** eight shorter shells (2.6 cm) in place of six. A strand's edge is soft and the outer shells fade, as partial coverage of High's multisampled pixels (alpha to coverage) instead of hard cut-outs, so the fringe is a soft fuzz, not single bright pixels. The inner shells are a shade darker (the fur's own shade), no strand is brighter than the next, and fur takes even less of the fuzz sheen.
- **Shots:** from this round on, the shot harness pins the head's idle glance to straight ahead, so both builds are shot in the same pose. The first round-3 ship judge picked the old frame because the head had glanced about 40° aside in the new one ("the face sits on the outline").
- **Ship gate (round 3 vs round 2, same pose):** won. The judge on the old frame: "the fur is overexposed and blooming: the sky-facing side of the head smears into a hazy white halo and the body washes out to a pale lemon yellow, which flattens the head and arms."
- **Bar gate (vs the tiger):** lost, but the gap moved off the rendering and onto the build: "it looks put together from basic shapes: the mane is a ring of separate brown balloon spheres stuck behind a ball head, and the arms are noodle tubes of even width with no wrists or paws; resculpt it as one continuous plush mass, with the mane as a single clumped, overlapping silhouette that wraps into the cheeks, and short, chubby arms that taper into padded paws visibly gripping the handlebar."

## Round 4: the lion as one plush mass

- **Changed (the lion's build):** the mane is a full back plus eleven fat, overlapping clumps in two shades, the lower ones curling forward round the cheeks, and two cheek ruffs, so it frames the face as one shaggy mass. The body and belly are rounder. Each arm is a shoulder, a thick upper arm and a forearm that narrows to the wrist, ending in a padded paw wrapped round the grip with three plump fingers over the bar. The legs end in feet. The quad bike is untouched.
- **Shots:** from this round on, the field of view is pinned too (50°), since the play camera widens it with speed.
- **Ship gate (round 4 vs round 3, same pose and framing):** won. The judge on the old frame: "the mane is only a crescent of brown balls stuck to the back of the skull, so the far cheek and the chin show bare against the sky and the head reads as a bear cub wearing a bun."
- **Bar gate (vs the tiger):** lost. Gap named: "fuzzy primitives glued together: the mane is about ten separate brown balls that cut into each other, and the capsule arms and sphere thighs are pushed into the torso with no smooth transitions or contact shadows; resculpt it as one continuous plush mesh with a single clumped, tufted mane and soft ambient occlusion in every crease and joint."

## Round 5: one sculpted skin instead of glued balls

- **Changed:** new `src/sculpt.ts`. In each part of a rig that moves as one (body, head, wings), an animal's own soft balls and capsules are joined into one continuous skin: each is a shape with a signed distance (an ellipsoid or a capsule), joined by a smooth minimum, so where two meet the surface swells into a soft fillet instead of a hard crease. The skin is meshed once per kind with surface nets on a 6 cm grid, with smooth normals from the distance's gradient, colors blended across seams, and shade in its own creases. A head uses a tight fillet (4.5 cm) so mane clumps and features stay distinct; a body a wide one (9 cm) so limbs melt in. Eyes, noses, blush, garments, the ride and anything too thin to mesh stay as they were. The lion's ears now stand in front of its mane.
- **Cost:** every baked part now keeps its shared vertices (indexed), which more than pays for the skin: the lion is about 34k vertices (57k before) and its High fur about 46k (117k before). Sculpting takes 30 to 450 ms per kind at load, once per kind (both teams share a skin).
- **Ship gate (round 5 vs round 4, same pose and framing):** the first try (a 9 cm fillet on the head too) lost: "the mane is one soft-focus, low-contrast brown blob that hides the ears: a face stuck on a fuzzy pompom." With the tight head fillet, darker creases and the ears out front, it won. The judge on the old frame: "the mane is a cluster of separate fuzzy spheres with dark shadowed gaps between every puff, a pile of brown pom-poms stuck behind the head."
- **Bar gate (vs the tiger):** lost. Gap named: "the fur is the same fine, uniform grain on every surface (face, muzzle, paws, belly), with no groom direction, clumping or change in length, so it reads as TV static on a blob instead of plush; groom short fur that flows in one direction over smoothly shaded base forms, and keep the visible fuzz to the silhouette with a warm rim light and sheen."

## Round 6 (not shipped): groomed fur, fuzz kept to the silhouette

- **Tried:** strands drawn out along a comb (down and back) so the nap flows one way; where the coat faces the camera the nap lies flat and quiet (30% coverage, almost no contrast), standing up as fuzz only toward the silhouette, with a warmer sheen there.
- **Ship gate (vs round 5, same pose and framing):** lost two of three. "The fur goes hazy and low-contrast, so the mane lobes, cheeks, raised arms and chest run together into one fuzzy mass; group the strands into clumped tufts and add deeper occlusion in the mane crevices, under the chin and where the arms meet the torso." Another: "the lion sits too low and hunched: its head sinks into its shoulders, the bottom of the mane covers where the arms join the body and the cream chest is hidden." Reverted.

## Round 7: the lion sits up, with crease shade and lighter lobe crowns

- **Changed:** the lion's head sits 14 cm higher, clear of its shoulders, and the mane's lowest clumps are smaller and tucked up, so the cream chest, the shoulders and the team scarf read under the face. Contact shade now darkens direct light more in creases (85%, was 70%). The sculpted skins also bake their crease shade into their color, like a cavity map: each lobe's crown a touch lighter, its creases deeper.
- **Ship gate (round 7 vs round 5, same pose and framing):** won. The judge on the old frame: "the head is sunk into the torso, which buries the blue collar and leaves the cream jaw sitting directly on the cream chest with no value break, so the lion reads hunched."
- **Bar gate (vs the tiger):** lost. Gap named: "the lion's fur is the same fine noise on every surface, with no clumping, no grooming direction and no change in strand length, so it reads as grainy TV static rather than plush; rebuild it as groomed, clumped fur that follows the volumes over a smooth plush base, with a clear edge between lit and shadow sides and soft contact shadows under the mane, in the armpits and on the lap, and keep the fuzz to a soft fringe on the outline."

## Round 8: groomed, clumped fur over a darker under-coat

- **Changed (the fur, High):** strands are groomed down and back (drawn out along the comb) and gather into tufts: each strand's tip leans in toward the middle of its clump, strands toward a clump's rim are shorter so tufts part at their tips, and each tuft is its own shade. An opaque under-coat a shade darker now covers the skin under the strands (one more shell), so the gaps between tufts read as the fur's own shade instead of bright skin. Roots are darker, tips lighter.
- **Ship gate (round 8 vs round 7, same pose and framing):** won. The judge on the old frame: "the fur is lit flat and too bright with no self-shadowing at the roots, so the rust mane and yellow face are nearly the same value and blur into one grainy, washed-out fuzz ball."
- **Bar gate (vs the tiger):** lost. Gap named: "the fur is the same grainy shell noise all over with no direction or clumping, and the mane is a ring of identical fuzzy pom-pom spheres, so it reads as felt covered in static instead of groomed plush; groom it with directional flow, soft clumped tufts darker at the roots than the tips, and varied length: short and tight on the face and paws, long tapered locks swept back on the mane."

## Round 9: fur of different lengths, a mane of locks

- **Changed:** fur grows to a length per part of the coat: a lion's mane (and its tail tuft) in long locks 2.6 times the usual that reach further and sweep further down and back, a mammoth's shaggy hair 1.8 times, and pale muzzles, paws and bellies short and tight (0.55). Sculpted skins blend the length across their seams like their colors. The lion's mane clumps vary in size, reach and depth, so they read as locks instead of a ring of identical balls. The length rides only on the fur coat, not the skin or the crowd shape.
- **Ship gate (round 9 vs round 8, same pose and framing):** won. The judge on the old frame: "the fur stops dead at the mesh outline, so the mane reads as a cluster of smooth, hard-edged brown pom-pom balls."
- **Bar gate (vs the tiger):** lost. Gap named: "a uniform, high-frequency grainy shell that reads like TV static, not plush, so the mane turns into fuzzy brown balls and the face and body go flat; rebuild it as short, dense, clumped plush with a groomed flow direction, darker roots than tips, and real self-shadowing and AO where the mane meets the face, under the chin and where the arms meet the body."

## Round 10: chunky tufts on a smooth plush base

- **Changed (the fur, High):** the coat grows in chunky tufts instead of a grain of single strands. Each tuft is a soft cone, wide at the root and narrowing to its tip, groomed down and back along the comb, whole in the middle and frayed into fine strands only at its rim, so the outline breaks into tufts rather than single hairs. Where the coat faces the camera it lies quiet, a smooth plush base; the darker roots and paler tips show toward the outline, where you look along the tufts. Short naps (muzzles, paws, the chest) are quieter still.
- **Tried, not shipped:** real sun shadows on the animal (the mane put the whole face in shadow whenever the sun was behind the head, and the fur shells caught the shadow map as a dot lattice), and a baked shade from the sun on every side (it dimmed the forehead under the mane). Self-shadowing under the chin and the arms is still open; the shells will need to take their shadow from the skin under them.
- **Ship gate (round 10 vs main with the new 33-degree golden-hour sun, same pose and framing, day and sunset):** won both. The judge on the old frame: "fine pixel grain with no direction to it across the chest, shoulders and cheeks, where the mane meets the body, and in the hazy, dithered mane outline, so the lion reads as sandy static instead of combed plush."
- **Bar gate (vs the tiger):** lost. Gap named: "the lion's fur looks like smeared, streaky smudge strokes with blotchy dark noise, and against the sky it ends in a hard, stair-stepped pixel fringe, worst on the mane, which turns into a muddy brown blob, so it reads as matted and low-res instead of plush; rebuild it as a short, dense, fine-grained pile (more shells, finer noise, shorter length, tapered tips with soft alpha falloff and root occlusion), so a smooth lighting gradient shows the form underneath and the silhouette gets a soft, velvety halo."

## Round 11 (not shipped): a fine velvet pile

- **Tried:** strands finer than a pixel blended into a velvet, twelve shorter shells blended with real alpha instead of coverage samples, darker roots and tapered tips, so the outline was a soft halo.
- **Ship gate (vs round 10, day and sunset):** lost both. "Uses blur to look soft: the mane is smooth, out-of-focus puffs with a wide glow edge (about 8–10 px at 720p) and no strand breakup, right next to a sharp face, and in the sunset frame the whole lion goes hazy; get the softness from fine, combed strand detail and a thin edge of fiber tips around the outline, as sharp as the eyes and nose." Reverted.

## Round 12: a soft outline of tapered fibers, no stepped fringe

- **Changed (the fur, High):** round 10's tufts, drawn as twelve shells instead of eight and blended over each other from the skin out instead of with coverage samples. On High's two-sample frame the coverage samples could only show a tuft's edge as none, half or all, and the mane's 7 cm of fur over eight shells put a strand on the outline as a dotted line of 1–2 px dashes; together they made the stair-stepped fringe against the sky. Now the tips fade smoothly and a strand on the outline reads as one tapered fiber.
- **Ship gate (vs main, day and sunset):** won both. The judge on main's frame: "a squashed value range: in daylight the whole lion sits about 10% darker, so the face goes dull against the mane; at sunset, lifted fill plus blown highlights on the lit body, arms and cheeks flatten the fur into flat orange with no soft roll-off."
- **Bar gate (vs the tiger):** lost. Gap named: "the lion's fur reads as long, frizzy hair rather than toy plush: every silhouette edge has a noisy halo of stray strands, and the mane is a streaky, wig-like mass with no clumping, so the forms go mushy and flat instead of reading as short, dense, velvety pile; shorten and thicken the fur so the edge fuzz becomes a thin soft rim, groom the mane into a few big soft clumps, and add soft ambient occlusion and core shadow under the head, in the armpits and where the mane meets the face."
- **Checks:** two tests outside this lane (a bot head-to-head in `botnet.test.ts`, a medic's heal in `combat.test.ts`) failed on main at 8978ed2 with the same numbers, with or without this change; #114 made them sturdier and the full check passes.

## Round 13: shorter, thicker fur and deeper creases

- **Changed:** the fur is shorter and thicker: 1.9 cm instead of 2.6, a lion's mane 1.6 times that (3 cm, was 6.8) and a mammoth's 1.5 times, with each tuft wider at the root, so the outline is a thin soft rim and the mane's lobes read as big round clumps again instead of being buried in long hair. Contact shade deepens toward the creases (it now goes as the 1.5 power), so a chin, an armpit and the edge of a mane sit in soft shade. At these lengths eight shells sit under a pixel apart, so the coat is back to eight (judged at twelve; side by side the frames match, outline included).
- **Ship gate (vs round 12, day and sunset):** won both. The judge on round 12's frame: "the mane and body edges render as long, stringy, high-contrast strands, worst along the ragged top edge of the mane and in the dark straggly fringe beside the cheek, so the lion reads as a messy wig instead of a plush toy."
- **Bar gate, re-run on main once #112 merged (round 13's fur, under #113's new midday sky):** lost. Gap named: "the fur is a uniform, high-frequency salt-and-pepper grain on flat shading with no occlusion, so it looks gritty like carpet instead of plush; add soft contact occlusion where the arms meet the torso and under the mane and chin, so the shapes read like a stuffed toy."

## Round 14 (not shipped): real sun shadows on the animals

- **Tried:** the animals receive the sun's shadow on High. The fur shells took their shadow from the skin under them (no more dot lattice), the outline shells were left out of the shadow map, and the soft shadow's samples were turned the same way at every pixel (three.js turns them by a random angle per pixel, a speckle on a close-up face). Then lighter, softer shadows (a third of the sun's darkness) and a bright warm core on each soft form's lit side.
- **Ship gate (vs main, day and sunset):** lost both. "The cream fur (belly, muzzle, paws) renders as a dim khaki/tan mid-tone that barely separates from the orange body, so the plush volumes read flat and muddy." With the head this big and the sun 33 degrees up, the head's shadow covers the whole belly, where a soft toy shows only a band under the chin. Reverted.

## Round 15: soft shade under the head and in the creases

- **Changed:** the baked contact shade adds the light from overhead: a narrow cone of rays straight up, blocked by whatever part hangs over a point within 35 cm, deepest right under it. A chest just under the chin, the lap under the arms and the ride under the animal sit in soft shade; open fur stays bright. A sculpted skin's own parts now shade it from outside too (an arm the side of the body, a mane the rim of the face), never the skin over themselves. Each soft form's lit side has a slightly brighter, warmer core that falls off toward its edges. Baked once per kind like before; nothing new to draw, on every quality level.
- **Ship gate (vs main, day and sunset):** won both. The judge on main's frame: "no soft shadow where the big mane meets the body: the collar, upper chest and shoulder tops stay as bright as open fur right up to the mane, so the head looks pasted on rather than like a heavy plush ball sitting on the torso."
- **Harness:** the shot tool now holds the face at rest (no blink caught mid-shot) and follows the animal instead of freezing the camera, so a ride that drifts during the wait stays framed the same.
- **Bar gate (vs the tiger):** lost. Gap named: "the lion's fur is a smeary, low-frequency shell noise with no visible strand scale or groom direction, so the mane reads as blurry airbrushed cotton-wool blobs with muddy brown crevices instead of dense, short plush pile; raise strand density and frequency, comb the fibers so they follow each mane lobe's form with slight clumping, and lift the crevice occlusion so every lobe reads as a clean, soft-edged toy shape."
- **Checks:** with main merged in (#117 fixed the 9 tests that failed on main at 79ff76e), `npm run check` passes: 89 files, 805 tests, typecheck clean.

## Round 16: a mane combed along its lobes, lighter creases

- **Changed:** long locks comb out from the middle of the head along the lobe they grow on, swept back (a comb direction per vertex on the fur coat), where every strand used to lie down and back whatever it grew on. Creases inside one sculpted skin are lighter: its own parts shade it half as much (round 15 let a mane's lobes shade each other in full, part of what turned the creases muddy brown), and the crease tint baked into its color is softer (0.94 in the deepest crease to 1.02 on a crown, was 0.91 to 1.06).
- **Ship gate (vs main with round 15, day and sunset):** won both. The judge on main's frame: "a smooth, airbrushed outline with too few individual hair tips breaking it, so the lobes read as sculpted foam or clay instead of plush."
- **Bar gate (vs the tiger):** lost. Gap named: "the mane reads as a cluster of smooth, airbrushed balloon lobes with fuzz only at the silhouette, so the surface looks like soft clay rather than plush; carry visible, directional short-pile clumps across the whole interior of the mane, body and muzzle, with darker roots, lighter tips and real occlusion where the lobes meet."
- **Checks:** `npm run check` passes with main (1884e7f) merged in: 89 files, 809 tests.

## Round 17: combed pile over the whole coat

- **Changed (the fur, High), a new approach rather than more tuning:** since round 10 the coat had gone quiet wherever it faced the camera, so its detail showed only on the outline. Now the whole coat is covered in small overlapping locks laid along the comb, each rising from a dark root to a light tip that lies over the next one's root, tilting a little in the light, and made of hairs that end unevenly. The odd long hair makes the fringe on the outline. A muzzle's or a paw's nap is shallower.
- **How:** where the locks sit is worked out once into a 40-voxel 3D texture that tiles (`src/pile.ts`: the way to the middle of the nearest lock, and how far off the parting is). The shader looks its place in space up in it, so there are no UVs, no seams and no hashing, and turns each lock along the comb there.
- **Found on the way:** hairs drawn out along the comb in the whole coat's space warp wherever the comb turns, so each lock draws its own from its middle. And telling "too far off to see the locks" by how fast the pattern changes per pixel calls every outline far off, as the coat is edge-on there, which flattened the fringe; it now goes by the direction that isn't foreshortened.
- **Cost:** six shells instead of nine, as the inner ones were only drawn over. Drawing the lion close up on High in software (three runs each, medians of 24 frames), the fur takes 151 ms against round 16's 148, the same within the noise, with a third fewer triangles. The texture takes about 55 ms to build here, once, the first time High draws an animal. Not timed on a real phone.
- **Ship gate (vs round 16, day and sunset):** won both. The judge on round 16's frame: "almost no strand detail inside the silhouette ... the lion reads as waxy clay or vinyl with a fringe of fuzz only at the outline."
- **Bar gate (vs the tiger):** lost, but the note is now about the mane's shape, not the coat. Gap named: "the mane is a cluster of smooth, inflated balloon lobes with a thin, even fuzz and almost no colour variation, so it looks like moulded rubber; break it into overlapping, directional tufts with darker roots, lighter tips and soft occlusion in the creases, and let those tufts break up the silhouette."
- **From the chase camera (about 10 m back, how players see it most):** the pile still shows, where main's mane is smooth from behind. After the gates I made the locks blend away a little sooner with distance, to calm a fine speckle on the body; the judged close-ups are nearer than that starts. Creeping the camera by fractions of a pixel, the lion's pixels now move by about 3 levels of 255 on the body (main 2) and 2.5 on the mane (main 0.3 to 1.6).
- **For next time:** from behind, the lion's mane is a smooth disc with a row of balls round it. That's the shape the bar judge calls balloon lobes, and it's the side players look at all match, so shoot the chase view as well as the close-up.

## Round 18: a coat for phones

- **Why:** the fur of rounds 2 to 17 is drawn on High only, and a phone starts on Normal, where a lion was bare, smooth skin. So most players had never seen the coat.
- **Changed (furry animals at Normal):** the same pile, painted on the skin itself. Soft strands lie down and back over the lion, wolf, mammoth, panther and bat, dark at the root, light at the tip, each leaning a little in the light. Quieter on a muzzle or a paw, and where the comb points into the skin (the crown), as only the strands' ends would show there. Low stays plain, High keeps its shells.
- **How:** `paintPile` in `src/critters.ts`, a part of the animals' own shader that is only built at Normal (`setCoat`). Copying High's locks across didn't work: they are 3 cm wide, which is under 2 pixels on a phone from the game's camera, so they faded out. Instead the strands come in sizes, each half the last, and the two sizes nearest 1/170 of the view's height are blended, so they look about as wide from any distance on any screen.
- **Found on the way:** a strand is laid out by how far along the comb it is, so the comb has to run one way over the whole animal. Combed out from the middle as High's mane is, the back of the head got rings like a fingerprint.
- **Cost:** two lookups in the small pile texture a pixel of coat, one number a corner, no extra draws or triangles. On an iPhone's screen size in software, drawing the lion alone takes 22.6 ms against 18.9 at the title screen's distance and 18.0 against 16.6 from the game's camera (three runs each). Over a whole frame (about 120 and 200 ms) that's lost in the noise. Not timed on a real phone.
- **Shimmer:** creeping the camera by fractions of a pixel, the lion's pixels move by 3.9 levels of 255 on the body and 3.0 on the mane from the game's camera, against 2.7 and 1.9 on main.
- **Ship gate (vs main, on an iPhone's screen at Normal, close up and the whole screen from the game's own camera):** won both. The judge on main's: "smooth airbrushed gradients with no fur strands, so the lion reads as moulded vinyl or clay", and from behind "a cluster of slick, evenly shaded balls ... a plastic figurine with no softness". After the gate I deepened the light and dark a little and calmed the crown.
- **Bar gate (the wolf this time, to test the coat on short hair):** lost both, for two new reasons.
  - High, against the corgi: the coat isn't the complaint any more, the face is. "The wolf's eyes, pupils, blush discs and collar are visibly faceted, hard-edged primitives sitting on top of the fur, with no contact shadow or fur overlap ... low-poly parts glued to a fuzzy ball."
  - Normal, against the tiger: "the silhouette is perfectly smooth and hard, and the surface is only a faint blotchy texture ... Add shell or fin fur with directional, clumped strands that break up the outline."
- **About the frames so far:** the game forces Low on a software GPU when it starts, and the harness switched to High only after that. So every round until now was judged with the animals on High but over an island built at Low (no grass, plain sky), the same on both sides of each ship gate. The harness now reports a real GPU, so it starts on the level asked for.
- **For next time:** the lion's mane as layered locks (built, being fitted to the new light), then the eyes and blush, then a thin fringe on Normal's outline.

## Round 19: faces

- **First, what didn't ship:** the lion's mane rebuilt as layered, tapered locks (kept on a branch). It lost its ship gate to the round mane on both shots. From behind on a phone: "cut into many small, drip-like spikes with dark, carved creases ... Merge the spikes into a handful of fat, rounded clumps and lift the crease shadows to a warm mid-orange". Up close: it "sweeps straight back behind the ears like hedgehog quills, leaving the cheeks and chin bare ... Wrap full, rounded clumps around the cheeks and under the chin, and hold them in a darker rust". That's the brief for the next try.
- **Changed (every animal's face, all graphics levels):**
  - Eyes are one smooth glassy ball each, with a big dark pupil, a glow at the bottom, a catchlight and a small second glint, and a thin felt lid in the coat's own color across the top. They were four low-poly balls each, the catchlight stuck on.
  - The skin and fur darken where an eye sits in, and the cheek swells up under it.
  - Blush is breathed onto the coat instead of two pink discs.
  - Blinks and happy squints are lids closing over the eye, to a curved line or an arch. Before, the eye was squashed flat.
  - Scarves are a soft padded roll, and noses, hats and bobbles are rounder.
- **How:** `src/face.ts`. Everything on an eye is drawn by the shader pixel by pixel, so it's round and sharp from any distance. Every corner of a head carries where it is from the nearer eye and from the blush, which are straight-line sums of its position, so they're exact between corners even on a coarse head. The game still sets the same two numbers for a blink and a squint. The far-off crowd keeps its simple eyes.
- **Tried and dropped:** sculpting a lid of fur over each eye. It read as a stern brow, or as bumps on top of the eyes. The bird, whose helmet hides it, had the friendliest face, which settled it.
- **Also fixed:** hats floated up to half a meter above every animal's head, and had since before this lane started. They were set on the top of the head's bounding box, which takes in the ears, both expressions and the hidden fur. They sit on the crown now (`seatHat` in `src/cosmetics.ts`).
- **Cost:** no extra draws, and 10% more triangles on the lion (33,186 against 30,050). Drawing the lion alone at an iPhone's size in software: on Normal 28.0 ms against 26.4 up close and 22.4 against 21.7 from the game's camera (three runs each); on High no difference beyond the noise (two runs each). Not timed on a real phone.
- **Ship gate (vs main: the lion on a phone at Normal, the wolf up close on High):** won both. On main's lion: "The eyes are lidless, almost unshaded white ovals with faceted outlines, jagged black pupils ... the lion's stare looks blank and broken." On main's wolf: "they look like placeholders next to the good fur."
- **Bar gate (the wolf against the corgi, the lion against the tiger, both on High):** lost both, but neither note mentions the face.
  - The wolf: "fine, high-contrast speckle spread evenly over smooth balls and hard cone ears, with a gritty, pixelated edge, so it reads as static on plastic instead of soft plush. Group the strands into larger, softer tufts of varied length (especially on the ears, cheeks and outline) and cut the strand-to-strand contrast so smooth light-to-shadow gradients carry the form."
  - The lion: "the mane is a cluster of smooth, inflated lobes with thin streaky grooves and a speckled, pixelated edge."
- **For next time:** High's fur itself: softer, bigger tufts and a soft edge, less strand contrast. Then Normal's outline, then the mane in fat, rounded clumps. The goldfish still has its old eyes: it builds its own, on the sides of its head.

## Round 20: soft tufts

- **Why:** round 19's bar judge wanted High's strands grouped "into larger, softer tufts of varied length (especially on the ears, cheeks and outline)" with less contrast between them, and Normal's outline was still a smooth line.
- **Changed (the shapes, all graphics levels):**
  - The wolf has soft pointed ears, pale inside and dark at the tips, a husky's ruff on its cheeks and a pale bib. The panther has soft ears, short cheek tufts and a tufted chest.
  - The mammoth wears a woolly saddle with a ragged fringe hanging over its seat, where it had a row of lumps. That's the side players look at all match.
  - The lion's tail ends in one full tuft, and the spiky crest on furry heads is a small soft cowlick.
  - The goldfish has a plump sculpted body, a round mouth, and the same glassy eyes as everyone else, on the sides of its head. It blinks now.
- **Changed (the fur, High):** about half the light and dark between strands, quieter muzzles, and the shells melt together where they turn edge-on instead of ending in dashes. Pale fur keeps its shading in full sun.
- **How:** a tuft is a cone with round ends, joined into the sculpted skin like any other part (`lock` in `src/critters.ts`, `tip` in `src/sculpt.ts`), so it needs no extra draws and shows on Normal and Low too. It carries its direction, and the fur is combed along it. A tip can be finer than the sculpting grid, which left flat-topped stumps, so the triangles there are split once more.
- **The bat:** its tufts were dropped. The bat became a bomber pilot on main while this was being built, and keeps that design as it is.
- **Cost:** no extra draws. Drawing one animal alone at an iPhone's size in software (two runs each): the mammoth on Normal takes the same within the noise (44.2 ms against 43.4 up close, 34.2 against 34.1 from the game's camera, 4% more triangles). The wolf on High takes about 13% longer up close (80.4 ms against 70.9) and 8% from the game's camera (67.3 against 62.5), as there's more fur to grow. Not timed on a real phone.
- **Ship gate (vs main: the mammoth on a phone at Normal from the game's own camera, the wolf up close on High):** won both. On main's mammoth: "a smooth, coconut-like ball with wood-grain fur streaks ... a cluster of hard, bun-like lumps, so at phone size it reads as a bear or monkey in a cap." On main's wolf: "a plain egg-shaped dome topped with three stiff spikes and two small, dark, scaly-textured ears ... thorns and horns instead of a soft wolf." Main got new lighting between this gate and the push. I reshot both pairs on it and the difference still holds, but they weren't judged again.
- **Bar gate (the wolf against the corgi, the mammoth against the bison, both on High):** lost both.
  - The wolf: "Hot yellow key and bloom clip the muzzle and flatten the cheeks and ears into the same beige, while oversized glossy eyeballs sit on the surface like stuck-on plastic. Pull exposure and bloom down, restore clear grey/white fur markings with soft shadow gradients, and use smaller, dark eyes seated into the fur."
  - The mammoth: "coarse, clumped, scaly noise with harsh light/dark streaks, not short soft plush pile ... Replace it with fine, short, even fuzz with low-contrast albedo and smooth, wrapped shading over simpler rounded volumes, and rebuild the tusks, which are blown-out, disjointed straight capsules, as single smooth curves."
- **For next time:** the lion's mane in fat, rounded clumps, as planned. Then a finer, quieter pile on the wide smooth parts of a coat (the mammoth still looks scaly), pale fur that doesn't clip in the sun, and the mammoth's tusks as one curve each.
- **Checks:** `npm run check` passes with main (fd10d58) merged in: 113 files, 1,032 tests.

## Round 21: the lion's mane

- **Changed:**
  - The mane is rebuilt from a few big, soft clumps with round tips, dark rust at the roots that rim the face and warm orange at the tips. A front ring wraps the whole face, a bigger one fans out behind it, and the back falls from the crown in two layers that end above the scarf. The nub on top is gone and the ears stand clear in front.
  - Pale fur keeps its shape in full sun: the coat's light eases off sooner before it burns out (`src/plush.ts`). It shows on the wolf's muzzle and the lion's paws and belly.
  - The wolf's eyes are smaller and its fur is a cooler grey. The panther loses its crest, which looked like spikes from behind.
- **Ship gates (vs main, each with a new judge):**
  1. The lion on a phone at Normal from the game's own camera, and up close on High: won from behind, lost up close. "Swept back off the head like a windblown hairdo ... Wrap full, rounded mane volume all the way around the face." The front ring got wider, fatter and further forward.
  2. The same two shots: won both.
  3. After easing the pale fur and moving to the latest main, the lion on a phone and the wolf up close: the wolf won ("the muzzle and lower face are blown out to a near-white cream" on main's), the lion lost. "A dull brown cap of small, hard, clay-like knobs ... hides the blue collar ... Merge the knobs into a few big, soft, rounded tufts with a brighter, saturated orange." So the clumps got fewer, bigger and brighter, and their lower edge went up.
  4. The lion's two shots again: won both. On main's from behind: "one smooth, flat-bottomed dome with a small stray nub on top ... a mushroom cap or an afro wig". Up close: "a ring of smooth, inflated balloon lobes with only faint, noisy fur grain".
- **Found on the way:**
  - A tuft shorter than it narrows has no solution, and it turned the whole lion black. The tuft builder now stops that for every tuft, and a test checks that every corner of every animal is a real number.
  - The finer triangles at tuft tips made the lion 38% heavier. Only tips about as fine as the sculpting grid need them, so fat ones now go without.
- **Bar gate (the wolf against the corgi, the lion against the tiger, both on High):** lost both, on the first mane and again on the final version. The final notes:
  - The wolf: "muzzle, cheeks, ear interiors and chest share nearly the same warm value ... Re-block it into clean, high-contrast colour masses (dark grey cap, crisp white muzzle and chest) on simple rounded volumes with short, even plush pile, and swap the hard, bulging ringed eyeballs for smaller, dark, inset button eyes."
  - The lion: "oversized, glossy white eyeballs with hard plastic lids ... Shrink and inset the eyes into the fur with soft contact occlusion and add a sculpted mouth line; also break up the mane, which reads as smooth, over-saturated orange balloon lobes."
- **Cost:** the lion has 0.8% more triangles than main's. Drawing it alone at an iPhone's size in software on Normal takes the same within the noise (37.6 ms against 38.9 up close, 29.4 against 28.9 from the game's camera, two runs each). Not timed on a real phone, nor on High for the final version.
- **Checks:** `npm run check` passes on latest main (9c647a2): 119 files, 1,081 tests.
- **For next time:** both notes now ask for smaller, dark eyes set into the fur, so try that on the whole cast, with a mouth. Then a dark cap and a pale face for the wolf, and a short, even pile on High.

## Round 22: button eyes and little mouths

- **Changed:**
  - Every animal with the standard eyes has smaller, darker ones, set further back into its fur. The dark pupil (or colored iris) fills all but a thin rim of white. The far-off crowd's simple eyes match. The goldfish keeps bigger ones.
  - The lion, wolf and panther have a small stitched mouth under the nose.
  - The wolf has a dark cap and ears over a pale muzzle and cheeks.
- **Ship gate (vs round 21, the lion on a phone at Normal and the wolf up close on High):** won both. On the old lion: "no mouth at all ... the lion looks vacant and worried instead of charming." On the old wolf: "small pupils in wide cream eyeballs add a nervous, bug-eyed sideways stare, so the close-up has no personality."
- **Bar gate (the wolf against the corgi, the lion against the tiger, both on High):** lost both.
  - The wolf: "Blown-out warm light and noisy, streaky fur flatten the head, cheek tufts, arm and torso into one beige mass ... simple, rounded plush volumes with short, dense, even pile, crisp dark/cream colour blocking, and a soft key-to-shadow gradient with occlusion under the chin and arm."
  - The lion: "stuck-on parts: oversized glossy black eyes with painted highlights and smudgy dark halos, a hard plastic nose, and a thin wire mouth floating on the muzzle ... sculpt the mouth into the muzzle as a soft crease."
- **Cost:** 0.7% more triangles on the lion, no extra draws. Drawing it alone at an iPhone's size in software on Normal is the same within the noise (36.3 ms both up close, 27.1 against 27.9 from the game's camera, two runs each). Not timed on a real phone.
- **Checks:** `npm run check` passes on latest main (a2dc945): 119 files, 1,081 tests. The rest of the cast's faces were looked at up close too, and none broke.
- **For next time:** High's fur as a short, dense, even pile with softer light-to-shadow, as three rounds of notes have asked. Then the mouth pressed into the muzzle as a crease, a softer nose, and mouths for more of the cast.

## Round 23: markings you can see while driving

- **Why:** players see their animal from behind, about 10 m back, nearly all match. Lined up from that camera, the wolf was a plain ball with no tail, the panther and penguin were dark blobs, and the croc was one flat green.
- **Changed:**
  - The wolf has a dark saddle down its back between paler sides, and a big bushy tail with a white tip, held to one side.
  - The panther is midnight blue with pale spots over its back and pale backs to its ears.
  - The penguin is navy with gold patches on the sides of its head.
  - The croc has a row of yellow spikes from its nape down its tail, on a darker stripe. The old ones were half buried.
- **Found on the way:** dark blue fur came out brown whatever its color. The soft sheen on every coat was mixed 40% toward white and then lit by the yellow sun, and on a dark coat that thin layer outshone the coat itself. It takes the coat's own hue now (`src/plush.ts`), on every soft animal.
- **Ship gate (vs round 22, the wolf and the croc on a phone at Normal from the game's own camera):** won both. On the old wolf: "a tailless, uniformly brown egg with ears, so nothing says wolf". On the old croc: "a bare, smooth green back ... a shiny plastic frog". The panther and penguin weren't judged.
- **Team colors:** the hats, scarves, bands and stripes didn't change. The four new animals were looked at from the driving camera in blue and in red, and both are as easy to spot as before.
- **Bar gate (the wolf against the corgi, the penguin against the duck, both on High):** lost both.
  - The wolf: "The shells break into noisy, dithered speckle at the ears, cheeks and collar, and blown-out warm light merges the head, arms and torso into a muddy beige mass."
  - The penguin: "a smooth, plastic-looking egg with a ball head and faceted paddle flippers stuck on ... one continuous squashy body with flippers blended in at the shoulder, add a short felt/fuzz surface with soft rim falloff, and give the white belly and face a clean, deliberate edge."
- **Cost:** no extra draws. Triangles against round 22: wolf +5.9% (its tail), panther +0.1%, croc +1.7%. Drawing each alone at an iPhone's size in software on Normal is the same within the noise, from the game's camera: wolf 24.6 ms against 25.7 and croc 21.0 against 20.5 (one run each), panther 22.0 against 21.3 (three runs each). Not timed on a real phone.
- **Checks:** `npm run check` passes on latest main (70a9c56): 119 files, 1,081 tests.
- **For next time:** High's fur as a short, dense, even pile (now asked for four rounds running). Then feathers: a felt surface for the penguin and the birds, rounder flippers and beaks, and a clean edge to its white belly.

## Round 24: a short, dense pile and stitched mouths

- **Changed:**
  - High's fur is a fifth shorter and made of finer, rounder locks (58 to a meter, was 34), with about a third less light and dark between them and less tilt in the light. It reads as velvet over smooth, round forms, where it was streaks and scales. Phones' painted pile is calmer too, by about a quarter.
  - The lion's, wolf's and panther's mouths are a dark stitch in a soft crease, joined to the nose, where they were dark tubes stuck on the muzzle.
- **How:** the mouth is drawn into the skin and the fur by the face shader (`mouthLine` in `src/face.ts`). The mark that says "this is a face" now also says how high the mouth is, so it needs no new data and two fewer parts a head.
- **Ship gate (vs round 23, the wolf's face on a phone at Normal and the lion up close on High):** won both, mostly on the mouth. On the old lion: "a heavy, near-black, hard-edged w sitting on the muzzle ... like a stuck-on moustache ... also clean up the grainy, speckled fur edge around the mane and arms."
- **Bar gate (the wolf against the corgi, the lion against the tiger, both on High):** lost both. The mouth isn't mentioned any more.
  - The wolf: "The cream muzzle, cheeks, chest and arm merge into one hazy, lumpy mass with no clean colour blocking or contact shadow ... Pull back the key light and bloom, separate head, collar, arm and belly with crisp marking boundaries and soft occlusion."
  - The lion: "a cluster of smooth, inflated orange lobes with a blurry, stretched fur texture and a thin halo at the edge ... layered, directional fur tufts that break the silhouette, add root-to-tip value variation and deeper occlusion between clumps, and cut the over-saturated yellow-orange glow."
- **Cost:** draw calls the same as main (lion and wolf 7, mammoth 6, panther 5). Triangles on Normal: lion 41,470 (main 41,758), wolf 35,868 (36,156), panther 22,838 (23,126), mammoth 56,430 (the same). Drawing each alone at an iPhone's size in software, the times are within the noise on Normal and on High (one run each). Not timed on a real phone.
- **Shimmer:** creeping the camera by fractions of a pixel on Normal, from the game's camera, the lion's pixels move by 2.6 levels of 255 on the body and 3.8 on the mane, against 3.2 and 3.4 on main. On High it's the same from there, and less close up.
- **Checks:** `npm run check` passes on latest main (24e5755): 119 files, 1,082 tests.
- **For next time:** the light on the animals, not the fur. Three judges running have said the warm key light and glow wash the forms together, so: less glow on pale fur, deeper contact shade under chins and arms, and crisper edges between markings. The sun and the glow belong to other lanes, so only the coat's own response to them.

## Round 25: coats that keep their own color in the sun

- **Why:** three bar judges running said the warm light washes the animals' shapes into one mass.
- **Changed (every soft animal, every graphics level, in `src/plush.ts`):**
  - A coat takes a third of the sun's yellow tint off, so grey fur is grey again.
  - The shade under chins and arms and between tufts is a little deeper, and cool against the warm light.
  - Pale fur eases off sooner in full sun, but a strong color keeps its full glow. The first try eased both and turned the lion ochre.
  - The warm bright spot in the middle of each round form is half as strong.
  - Markings meet at a crisper edge, and the lion's mane runs from a deeper rust to a lighter orange tip.
- **Ship gate (vs round 24, the lion on a phone at Normal and the wolf up close on High):** won both. On the old lion: "one flat, oversaturated orange mass. The lobes merge into each other ... like moulded vinyl." On the old wolf: "washed into a muddy warm beige-brown, so the grey crown, cream cheeks, body and dark ear tips run together."
- **The rest of the cast** (penguin, croc, bird, eagle, panther, mammoth, axolotl, raven) was looked at on Normal by day, and the lion at sunset. None looked wrong.
- **Bar gate (the wolf against the corgi, the lion against the tiger, both on High):** lost both.
  - The wolf: "The cheek ruffs, scarf, arms and torso melt into one lumpy grey-cream mass ... Rebuild it as one big, simple head shape over a bean body, with crisp fur-colour boundaries, clear occlusion under the chin and arms, and smaller eyes seated in the fur."
  - The lion: "a cluster of smooth, inflated orange balloons with a thin blurry fuzz on the edge ... Replace the lobes with layered, directional tufts that have visible clumping, a broken silhouette and root-to-tip value change."
- **Cost:** the same triangles and draw calls as main on Normal (lion 41,470 and 7, wolf 35,868 and 7); High wears the same shapes. Drawing each alone at an iPhone's size in software from the game's camera: on Normal, lion 25.7 ms against 25.3 (one run each) and wolf 26.4 against 25.5 (three each); on High, lion 80.5 against 81.3 and wolf 67.7 against 66.1. The wolf's runs overlap, so that's within the noise. Not timed on a real phone.
- **Checks:** `npm run check` passes on latest main (1487030): 119 files, 1,082 tests.
- **For next time:** shape, not surface. The wolf's head is busy with parts: fewer, bigger tufts on one simple head over a bean-shaped body. Then smaller tufts at the ends of the lion's big clumps, to break their round outlines.
