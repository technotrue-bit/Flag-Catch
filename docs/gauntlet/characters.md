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
