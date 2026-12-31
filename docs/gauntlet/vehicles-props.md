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
