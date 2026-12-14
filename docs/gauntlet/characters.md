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
- **Bar gate:** not yet re-run.
