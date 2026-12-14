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
- **Bar gate:** not run yet.
