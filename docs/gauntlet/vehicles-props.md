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
