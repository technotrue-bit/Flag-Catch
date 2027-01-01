# Vehicles and props lane

The bar: Rocket League for vehicle craft, Party Animals for props. Frames are 1920 x 1080 on High, HUD hidden, the camera set to the same angle and distance from the ride each time.

## Round 1: wheels

- **Shot:** the Buggy Wolf at full speed from the front corner, against Rocket League's official shot of a car on the grass from the same corner.
- **Gap named (main's frame lost to Rocket League):** "crude, unfinished primitives: faceted, roughly 12-sided dark prisms with visibly flat edges, no tread or sidewall, and a blank cream disc with a single stick across it for a hub, all butted against the body with no arches, axles or suspension."
- **Changed:**
  - Every wheel is a round tire with a bulging sidewall, a rolled shoulder and two staggered rows of tread blocks, round a sunk rim with five spokes, a hub and nuts. The rim is mid-grey metal, so it no longer glows on High.
  - The wolf's buggy, the lion's quad and the goldfish's cart stand on their wheels: a narrower body on a dark frame, the wheels held out on wishbones, axles and yellow coil springs, under curved fenders.
- **How:** `wheel`, `suspension` and `fender` in `src/critters.ts`. Tread, spokes and suspension are marked `fine`: they're baked into the ride up close and left out of the crowd shape far off, which gets a plain drum per wheel (`farOnly`). A wheel casts its contact shade as one drum, or its own tire would have blacked out its rim.
- **Cost:** no extra draws. Triangles, near / far crowd shape: lion 33,184 to 43,928 / 15,792 to 16,460; wolf 18,872 to 32,016 / 8,676 to 10,544; goldfish 7,684 to 18,652 / 5,092 to 6,960. At most 8 rides are drawn near at once. Not timed on a real phone.
- **Ship gate (vs main):** won 3 of 3.
- **Bar gate (vs Rocket League):** lost, but the note isn't about the wheels any more. Gap named: "The buggy's body is blockout geometry with a single uniform plastic material ... Taper the nose into a wedge, run a hard character line from hood to rear, and flare the fenders out of the hull ... a recessed grille, a bumper or bull bar, and two emissive headlights ... clearcoat green paint with crisp environment reflections and tight bevel highlights, satin dark-metal chassis."

## Round 2: bodywork, and what it's made of

- **Shot:** the same.
- **Changed (the wolf's buggy, and the lion's quad the same way):**
  - The body is one tapered shell with a sloping, crowned hood and a hard line along its side. It was two stacked boxes.
  - It has a face: two lit headlights in steel housings, a slatted grille and a tubular bull bar. Tail lights and exhausts at the back, a rock slider between the wheels, plates where the roll cage meets the body, and the team stripe running over the hood.
  - Fenders flare out of the body, draw in at their ends and roll down to a dark rubber edge.
  - Paint, bare steel and lamps are their own materials. Paint has a tight glint and mirrors the sky and ground, with the horizon as a line across it; steel mirrors them in its own color.
- **How:** `src/ride.ts`. `loft`, `hull` and `flare` make the shapes. The materials are written into the softness each part already carries for the plush light, so they take no extra memory or draws, and the mirrored sky is the scene's own fill light, so it follows the time of day.
  - Tires are a neutral near-black with a pale stripe round the sidewall, and the rims are darker steel over a black dish.
- **Cost:** no extra draws, and fewer triangles than round 1, near / far: wolf 32,016 to 29,770 / 10,544 to 9,988; lion 43,928 to 40,468 / 16,460 to 15,108; goldfish 18,652 to 14,788 / 6,960 to 5,152. The first version cost the wolf 46,338: most of that was rounded, outlined boxes used for slats and vents a few pixels wide, which are plain twelve-triangle blocks now (`block`), and the tires' outlines, drawn from a plainer shape. Not timed on a real phone.
- **Ship gate (vs round 1):** the first version won 3 of 3, and this lighter one won with one judge. "The nose is a blank rounded green box with a second box stacked on it as a hood ... reads as a graybox blockout."
- **Bar gate (vs Rocket League):** lost, on fine detail now, not shape. Gap named: "The tyres are flat, matte brown-black faceted drums with chunky slabs stuck on at random ... no shoulder transition and no repeating tread pattern. The rim is a flat pale-grey disc ... Tyres: near-black rubber with a rounded, bulging sidewall, a moulded bead ring ... an evenly repeating, bevelled directional tread block with dark AO in the grooves ... a dark brake disc and caliper visible behind."
- **For next time:** the tread. Its blocks overlap and tilt, which reads as random; lay them out evenly with dark grooves between, and shade the grooves in the baked colors.

## Round 3: tread and rims

- **Shot:** the same. The owner asked for this one first.
- **Changed (every ride with wheels: the lion, wolf, goldfish, the duck's semi, the panther's motorcycle and the tank's drive wheels):**
  - The tread is two rows of blocks swept back into arrows, all alike, evenly spaced, with dark grooves between, and it wraps over a rolled shoulder. It was boxes tipped by turns, which overlapped.
  - FLAG POP is raised twice round the outer sidewall, in place of the pale stripe.
  - The rim goes deep into the wheel: bevelled spokes dished in to a hub with six-sided nuts, a brake disc behind them, and on the karts a red caliper that stays put while the wheel turns.
  - Rubber is a material of its own: matte. Plastic's highlight is brighter than black rubber is, so the edges of the blocks caught the sun as bronze.
- **How:** `src/wheelshape.ts`. Each shape says how open its corners are to the light, and that goes in with the shade the rides already carry, so the grooves and the back of the rim are dark without a texture or a triangle spent on it.
- **Found on the way:**
  - Black rubber looked brown on your own ride only. The game warms your animal with a faint gold glow so you find yourself, and on something black that was most of the light there was. Hard parts now take it only as far as their own color is bright (`RIDE_GLOW`); a frozen ride's frost still shows.
  - The shade of the fender and body was baked into each wheel, so a dark patch went round with it. A wheel's shade is its own now.
  - Dirt picked whole triangles at random, which on big blocks came out as brown slabs. It packs into the grooves first, then comes up over the rest (`TireCoat` in `src/spray.ts`).
  - The goldfish cart's front suspension arms stuck out past its frame.
- **Cost:** no extra draws, and fewer triangles. A big wheel goes from 1,788 to 1,716, a small one from 1,372 to 1,328, the motorcycle's from 2,156 to 1,878. With lighter suspension arms the whole wolf is down 672 up close. The far crowd is the same. Not timed on a real phone.
- **Ship gate (vs main):** won, one judge. On main's: "The tire tread reads as broken geometry, not rubber. The lugs are flat slabs at irregular angles that overlap like torn shingles."
- **Bar gate (vs Rocket League):** lost, and the wheels aren't in it any more. Gap named: "The hood, fenders and side tub are one flat mid-green with a single broad, soft sheen. There are no shut lines, no creases and no real trim ... the largest surface on the car carries the least detail, less than the tyres beneath it ... Cut one hard character crease along the crown of each fender ... narrow, dark recessed shut lines ... It should show a crisp sky and horizon reflection across the hood and fender tops, and fall to a clearly darker green on the lower, down-facing panels."
- **For next time:** that bodywork. A crease along each fender, shut lines, and paint with a crisp horizon in it.

## Round 4: the rescue helicopter

- **Shot:** the Heli Axolotl flying low over the home island from its front corner, against Party Animals' official shot of its silver aircraft and their pilots.
- **Gap named (main's frame, by the ship judge):** "The fuselage is a faceted, untextured cream lump jammed onto a flat blue box, with a plain stick for a mast and a frameless milky bubble that fogs the pilot's eyes and mouth, so it reads as stacked primitives instead of a designed aircraft." On High it also burned out into a white glow in the sun.
- **Changed:**
  - One smooth body that runs from a round nose back into a slim tail, white over a belly in the team's color, with real door lines, big dark nose windows, a red cross on each door and RESCUE up the tail.
  - The pilot sits down in a cockpit with a padded edge, behind a low windscreen, so nothing fogs its face.
  - An engine cowl with air scoops and exhausts, a mast with the plate and links that tilt the blades, and four shaped blades. The tail rotor is a fan in a duct.
  - The medic's badge is a red enamel pin with a raised white cross. It was a sixteen-sided disc whose cross glowed.
  - White parts on every ride keep their shape in full sun. The game's sun is strong and yellow; fur already eased off before it burned out, and now paint, steel and plastic do too. Steel looks like metal: nearly all of it is what it mirrors, and paint mirrors hills along the horizon and a few clouds.
- **How:** `src/helimodel.ts`, on a new tool for smooth bodywork, `src/skinshape.ts`: one curved surface through a row of cross-sections, cut into panels that meet without a step, with windows, letters and shut lines laid on it. The light is in `src/ride.ts`, and so is clear glass (`glass`), which mirrors the sky at its edges and doesn't fog what's behind it.
- **Cost:** 5 draws as before. Triangles, near / far crowd shape: 24,264 to 24,140 / 10,964 to 7,951. The badge is 1 draw instead of 3, and all of them share one shape. Not timed on a real phone.
- **Ship gate (vs main):** won, one judge. The frame used was the one where a cloud's shade kept main's from burning out.
- **Bar gate (vs Party Animals):** lost, on the paint and the seams, not the shape. Gap named: "The helicopter's hull barely reacts to light: the fuselage is one chalky cream tone with a faint soft gradient, and its panel seams are constant-width black strokes that look drawn on ... Give the shell a satin clear-coated paint with a cool sky reflection on top, a warm grass bounce below and one long highlight running nose to tail, and replace the ink lines with thin recessed grooves that have a lit edge and soft occlusion. Then fillet the side engine pod into the hull."
- **For next time:** that, on the helicopter and the karts together. The kart's last note asked for the same two things: shut lines, and a crisp sky and horizon in the paint.

## Round 5: bodywork

- **Shot:** the kart shot of rounds 1 to 3 again, the wolf's buggy at full speed from the front corner, against the same Rocket League shot. Both last bar notes, the kart's and the helicopter's, asked for the same things: paint that answers to the light, and seams that are cut in instead of drawn on.
- **Changed (the wolf's buggy, the lion's quad, the goldfish's cart and the duck's semi):**
  - Fenders are swept back over the wheels, with a hard crease along the crown, a thick rolled edge of bare metal all round and bolts holding it on.
  - Seams are cut into the paint: each panel's edge rolls over into a dark gap, so one side of it catches the light. The buggy's doors have them, and so do the helicopter's doors and cowl.
  - The buggy's launcher is a slotted steel jacket on a barrel you can look down, with a drum of ammo in the team's color. It was a plain tube with a flat black disc on the end. It also gets an air intake in each side, a roll cage and bull bar bent from single tubes, and a bar of four lamps.
  - The quad has a real handlebar: a swept bar with grips, brake levers and a dial.
- **Paint:** deep in the shade and brightest where it throws the sun back at you, and it only mirrors strongly at a slant, as lacquer does. It was one even, milky tone. Your own ride's paint takes little of the gold "this is you" glow, which had dulled its color.
- **How:** `src/fendershape.ts` for the fenders, `seam` and `bent` in `src/skinshape.ts`, and the paint in `src/ride.ts`.
- **Cost:** no extra draws. Triangles, near / far crowd shape: wolf 35,194 to 35,120 / 11,600 to 9,760; lion 40,796 to 40,308 / 15,516 to 14,734; goldfish 20,636 to 19,916 / 6,860 to 5,996; the duck's semi 64,200 to 63,480 / 22,212 to 21,348. The helicopter's seams add 114 up close. Not timed on a real phone.
- **Ship gate (vs round 4):** won, one judge. On the old one: "B's fenders and hood read as unfinished blockout: flat-topped, paper-thin green slabs with a milky, washed-out sheen and bare edges, with no seams, fasteners or rolled lip to give them thickness or scale."
- **Bar gate (vs Rocket League):** lost. Gap named: "The green bodywork has no real surfacing: each fender is a smooth, featureless petal shaded as two flat greens with a hard edge between them, and the hull between the fenders is a vague lump that sinks into shadow under the cannon ... Cut a clear nose wedge, a shoulder line and bevelled creases into the hull and fender crowns, then give the paint a clear-coat layer with a soft sky-to-ground reflection gradient and tight edge highlights."
- **For next time:** the hull. A nose wedge and a shoulder line, creases that are bevelled so they catch a bright line of light, and paint that rolls from light to dark across each panel.

## Round 6: a hull with edges, and light that rolls

- **Shot:** the same kart shot, against the same Rocket League shot.
- **Gap named (round 5's frame, by the bar judge):** smooth, featureless fenders, a vague lump of a hull, and paint with no gradient in it.
- **Changed (the wolf's buggy most, and the lion's quad, the goldfish's cart and the duck's semi):**
  - Fenders have three faces: up from the body to a crease, away to a hard shoulder, and down into a side wall. They were domes. Both edges are bevelled, so each catches a thin line of light.
  - The buggy's nose is a clear wedge, with a shoulder line down its side and a hood raised along its middle.
  - Seams are a narrow black gap between two rolled edges. They used to fade into the gap, so they read as pen strokes.
  - Headlights are four LEDs behind dark glass in a steel housing. They were white discs that bloomed. The buggy and the quad get a back end too: a grille, a bent bumper and exhausts.
- **Paint:** one broad, soft highlight that rolls over a panel, in the paint's own color, as the flakes in metallic paint throw it. Only the sun's glint and the slanted edges mirror white. It gets darker toward the undersides.
- **First try, thrown away:** a hard-edged bank of cloud in the sky the paint mirrors. It won the ship gate, but the bar judge saw the same pale streak in the same spot on the front and back fenders and called it a decal. They were right.
- **Found on the way:** the medic's badge turned with its ride, so from beside a teammate it was a thin white edge. It faces whoever's looking now (`faceCamera` in `src/helimodel.ts`).
- **How:** `src/fendershape.ts` for the fenders, `seam` in `src/skinshape.ts`, and the paint and the raised hood (`ridge`, `rise`) in `src/ride.ts`.
- **Cost:** no extra draws. Triangles, near / far crowd shape: wolf 35,120 to 35,070 / 9,760 to 9,888; lion 40,308 to 40,716 / 14,734 to 14,778; goldfish 19,916 to 20,140 / 5,996 to 6,044; the duck's semi 63,480 to 63,680 / 21,348 to 21,300. Not timed on a real phone.
- **Ship gate (vs round 5):** won, one judge. On the old one: "A's bodywork reads as an unfinished blockout: the fenders and hood are smooth, near-matte green shells whose shading breaks into hard-edged two-tone wedges, with no crease, bevel or panel cut on the nose to catch light."
- **Bar gate (vs Rocket League):** lost. Gap named: "The hood and fenders are soft green shells with a faint, wide sheen, the navy stripe is a flat fill, and the panel seams read as thin, broken black lines ... Give the paint a clearcoat with a sharp sky-to-ground reflection, so it runs from near-black green on the undersides to a near-white highlight on the fender crowns."
- **For next time:** more contrast in the paint, bright on the crowns and dark underneath, and seams wide enough to read from across the field. First, though, the Tank Turtle, which still looks like round 0.

## Round 7: the Tank Turtle

- **Shot:** the Tank Turtle close up at full speed from its front corner, against Rocket League's official shot of its armored purple and pink car.
- **Gap named (main's frame, by the ship judge):** "Each track is one smooth, glossy navy capsule with no links, road wheels or sprocket, so the tank looks like it sits on inflatable pontoons, with a stray treaded tyre stuck on at the rear."
- **Changed:**
  - Real tracks: 36 steel links a side with rubber pads, round four road wheels, an idler and a toothed wheel that drives them. They roll, each side at its own speed, so they turn opposite ways when the tank spins on the spot.
  - Armor plates with worn edges, bolted over a dark frame, so the gaps between them are real. A wedge of a nose with spare links held across it, guards over the tracks with grip strips, a line in the team's color from nose to tail, the tank's own badge, and hexagon camouflage at its back.
  - The turret is a turtle's shell, scute by scute, with a flared rim. The sniper barrel has a jacket, a muzzle brake and a bore you can look down. It carries a scope, a bedroll, a tow rope, a stowage box and an aerial.
- **Every ride on wheels or tracks now lies on the slope it's on.** They always stayed level, so on any hill one end sank in and the other hung in the air. The ring round each player floated 10 cm up and hid the foot of every wheel. Close by, it sits just clear of the ground now, which is 2 to 3 cm almost everywhere (`src/footing.ts`).
- **Paint, on every ride:** the sky it mirrors is bright overhead, deep blue below that, brightest along the horizon and glowing round the sun, so a curved panel rolls from light to dark.
- **How the tracks roll:** every wheel has a whole number of teeth, one to a link, so one link on, a track looks just as it did. That step is kept as two more poses of the same shape, which the graphics chip blends (`src/trackshape.ts`). The tank is in `src/tankmodel.ts`.
- **Cost:** 7 draws as before. Triangles, near / far crowd shape: 31,096 to 28,342 / 13,476 to 5,822. The poses take about 0.5 MB of graphics memory for each team's tank, and the blend is one more version of the animals' shader, built when the first tank appears. Lying on the ground costs about 3.5 millionths of a second a ride here. Not timed on a real phone.
- **Ship gate (vs main):** won twice, one judge each: before the armor was in plates, and after.
- **Bar gate (vs Rocket League):** lost twice. First: "B's hull reads as an untextured blockout: the glacis, fender tops and side skirts are big slabs of one flat matte green with knife-sharp edges." That's what the plates and the new sky in the paint are for. Then, on those: "B's tank reads as one molded plastic toy: the green armor, gun barrel, wheel hubs and shell all carry the same soft, broad highlight, and the biggest surfaces facing camera (the front fenders and chin plate) are blank ... Split the materials by roughness first."
- **For next time:** sharper reflections in paint, rougher steel, matte wheels, darker tow rings, and something on the front plates. Then the Dozer Mammoth, on the same kind of tracks.

## Round 8: the Dozer Mammoth

- **Shot:** the Dozer Mammoth close up at full speed from its front corner, against Rocket League's official shot of two cars under the stadium lights.
- **Gap named (round 7's frame, by the ship judge):** "A's undercarriage is placeholder geometry: a smooth black capsule with a few loose slats perched on its top run and flat off-white discs stuck to the side, so it never reads as a working track."
- **Changed:**
  - The tank's kind of track, made for a bulldozer: each side runs up over a drive wheel held high at the back, with a tall steel bar across every link and four rollers along the ground. They roll.
  - The blade is a curved plate in three panels, with a steel edge bolted along its foot, a steel bit at each end, warning stripes and the team's band. It rides on box arms and hydraulic rams. It was one flat board.
  - The wall it raises is a dark steel frame with armor plates bolted on both faces, and a slit to look out of.
  - An engine behind a slatted guard, a hood with louvered doors, a muffler in a slotted heat shield with a flap at its tip, a launcher with a bore, work lights, a stitched seat, and a ripper's tooth behind. The team's color is on the back of the seat, where its rivals see it from.
- **On every ride:** bright paint keeps its color in the shade, where yellow used to go brown (`vivid` in `src/ride.ts`), and steel's highlight is broad and dull, as rough metal's is.
- **On the tank, from round 7's notes:** matte dark road wheels, darker tow rings, a bar across its chin, and the number 07 and the hexagons on its front guards.
- **Found on the way:** the exhaust's smoke started thick right at the pipe and hid the driver's face. It thickens as it rises now (`src/exhaust.ts`).
- **How:** `src/dozermodel.ts` for the bulldozer, and `src/crawler.ts`, which builds the tracks for it and the tank.
- **Cost:** 8 draws as before, and far fewer triangles. Near / far crowd shape: 66,628 to 46,409 / 31,956 to 14,368. The tank gains 212 up close. The rolling tracks' extra poses take about 0.4 MB of graphics memory for each team's Dozer. Not timed on a real phone.
- **Ship gate (vs round 7):** won, one judge.
- **Bar gate (vs Rocket League):** lost, and the shape isn't in it any more. Gap named: "The bulldozer has almost no material definition: yellow paint, grey steel, track shoes and navy grille housing all shade like the same smooth, untextured plastic ... Author a separate surface for each: glossy painted steel with a soft sky reflection and chipped, brighter edges; bare scraped steel with directional scratches ... matte cast iron for the grille housing and chassis. Then bake ambient occlusion and packed dirt into the bolts, the panel seams and the gaps."
- **For next time:** surfaces. The tank's last note said the same. Chipped edges, scratched steel, rough iron and dirt in the corners, for every ride at once.

## Round 9: surfaces

- **Shot:** the Dozer Mammoth again, against the same Rocket League shot. Both last bar judges, the tank's and the Dozer's, asked for the same thing: everything on them shone the same way.
- **Changed, on every ride:**
  - Painted edges are paler, and chipped through to the metal here and there. The Dozer and the tank have seen the most work, so they chip the most.
  - Bare steel is a little cloudy. What's driven into things is scraped bright, along the way it goes.
  - There's a new material, cast iron, for frames and housings: matte and pitted.
  - Dirt sits in the seams and round the bolts.
- **On the Dozer:**
  - Its blade leans back into a deeper curve, so the horizon shows in it. Its paint thins away to scraped steel toward its foot, and the warning stripes with it.
  - The cutting edge is in three lengths, and the bits at its corners flare out at the foot. A plate closes off each end, and a rounded lip runs along the top.
  - MAMMOTH is written across the middle. The bars on its tracks have bright tops, with mud packed between them, and its hood is crowned.
- **The Patrol Python's truck** came in while this was going on, and already uses the same materials. Its push bar and back bumper are chipped, and its frame is cast iron.
- **Yellow in the shade** is a good deal brighter, and mirrors the sky in its own color. Round 8 only took the worst of the brown out.
- **How:** `src/wear.ts` makes one little tile of noise, 32 voxels a side. `RIDE_SURFACE` in `src/ride.ts` looks it up by where on the ride each pixel is, so nothing needs a texture map, has a seam or takes another draw. An edge is found where the surface turns quickly across the screen. A part says how much of its paint is gone (`worn`, `scuffed`), corner by corner if it likes. What's on a rolling track is left unmarked, or the marks would jump from link to link.
- **Low leaves the marks out** and costs what it did. On Normal and High it's at most two lookups a pixel, and none on plain paint.
- **Found on the way:** the first version made a frame filled by a kart take nearly half as long again to draw in this machine's software renderer. Now the marks are only looked up where there are any, and it's about a tenth.
- **Thrown away:** dirt wherever a part stood in another's shade, which put brown blotches across the blade. Scrapes on all steel, which made a bumper's tubes look threaded. And a stronger mirror in all paint, which turned the tank and the kart milky.
- **Cost:** no extra draws. The Dozer gains 1,933 triangles up close and 564 far off (46,409 to 48,342 / 14,368 to 14,932); no other ride's shape changed. In the software renderer, a frame filled by the Dozer takes about a quarter longer, and one filled by a kart about a tenth. In play a ride covers a small part of the screen. The tile takes 75 KB of graphics memory. Not timed on a real phone.
- **Ship gate (vs round 8):** won three times, one judge each: the first version, the one with the curved blade, and the one that shipped. On the old one: "the cutting edge and the two square end posts are one flat matte grey with no metal response, no edge highlights and no wear, and the lower yellow panels die into muddy brown."
- **Bar gate (vs Rocket League):** lost three times, and each note was answered before the next.
  - First: "the blade, its biggest surface, reads as a flat mustard plate with no highlight or reflection, and the rust chips sit on it like flat brown stickers." So the blade leans back, and its plates are pressed.
  - Then: "brown blob chips floating mid-panel, and grey scrape patches with torn-paper edges ... with little visible difference in sheen between paint and bare steel." So chips keep to the edges, scraped paint thins out, bare steel shines most and the yellow is brighter.
  - Last, and no longer about the paint or the blade: "A's running gear lets it down: the track pads are plain slabs with one pale edge each, in almost the same blue-black as the sprocket, belt and hydraulic strut, so they clump into one dark mass behind the yellow arms." The sprocket, the strut and the links are lighter now, and what's between them is mud. No judge has seen that yet.
- **For next time:** the tracks' own detail: link plates and bolts on each bar. Then the base, its flag, the power-up station and the border posts, which are the plainest things left in this lane; and the jet, the attack helicopter and the frog's robot, which are still built of plain boxes.
