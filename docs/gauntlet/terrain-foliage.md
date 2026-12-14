# Terrain and foliage lane

The ground and everything growing on it, against Tiny Glade (lush stylized ground, grass and foliage) and A Short Hike (readable low-poly islands).

Frames are shot headless at High with the HUD hidden, from fixed camera spots, and judged blind as A and B by a fresh judge each time. The frames themselves are kept out of git.

Shots:

- **Home vista:** high over our homeland on Home Isle, looking across the base to the far shore (also Autumn Timberlands and Frost Floe).
- **By the base:** eye level in the grass on Home Isle, looking south across the base gate with trees either side.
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
