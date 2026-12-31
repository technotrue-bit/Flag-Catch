# The tide: Harbor City's lanes change hands mid-match

Approved by the owner on 2026-12-25.

## Why

In their words: "On sea maps like Coastal Harbor City, the tide shifts mid-match: low tide exposes sandbars for wheeled rides, while high tide floods them so Shark Carrier and water riders own the lanes."

Our reading: a match should swing. Wheeled rides get their turn, then ships and swimmers get theirs, and picking the Shark Carrier on Harbor City should pay off.

## What's there today (measured on main 1487030, the Conquest map, 616 x 638 m)

- Harbor City is one block of dry land ringed by sea. There are no lanes of water through it.
- 24.8% of it is water. Moving the sea 1 m down makes that 21.8%; 1 m up, 28.9%. Nearly all of the change is along the beach.
- All five zones are high and dry. The lowest ground inside each 26 m zone: home flags 3.6 m, center 5.9 m, flanks 1.9 m above the sea.
- The sea floor is never deeper than 3.4 m.
- So a tide alone would change next to nothing here. The map needs channels.

## What to build

Agreed with the owner:

- **Channels.** Two wide sea channels cut into Harbor City, running in from the west and east coasts, past the flank zones, toward the middle. Point-symmetric, so neither team gains.
- **Low tide.** Sandbars rise across the channels: shortcuts to the flanks for wheeled rides. Carriers have to stay in deep water.
- **High tide.** The sandbars flood. Carriers and swimmers can push inland. Wheeled rides can still cross, much more slowly.
- **Timing.** One minute at each level, 15 seconds for the water to move. (It was two minutes and 20 seconds until we measured how long a Conquest match lasts here: about two and a half minutes, so most would have ended as the first high tide came in. The owner agreed to this instead.) A horn and one short line warn everyone 15 seconds ahead, out of the player's view.
- **Always fair.** Every zone and one main road between the two homes stay dry at every level. The tide never hurts anyone. Carriers drift back to deep water as it falls and never get stranded.
- **Online and CPU players.** Everyone sees the same tide at the same moment. CPU players plan around it.
- **Order.** Harbor City first, in its own pull request. Ring Reef and Deep Lagoon later, once it plays well.

Our calls, which the owner can change:

- The match starts at low tide, so the first change is the sea coming in.
- The tide runs wherever Harbor City is played, so in Horde too. If Horde plays badly with it, report that instead of bending the design.
- Beaches, buildings, caves, spawns and outposts stay usable at both levels. Move or trim one only where a channel runs through it, mirrored on both sides, and list each.

## Rides that came after the design (2026-12-31)

Main gained rides that change who the water stops, so this is how they fit:

- The Dash Panther's motorcycle and the Sled Penguin's snowmobile ride over water on purpose. The tide neither slows them much nor keeps them off a zone, and computer players on them don't count as stranded.
- What lies on the ground goes with the sea: ice floats up, snowflakes ride on it, flames go out under it.
- A Stealth Eagle can set a teammate down over a flooded channel: they land in the water, unhurt.
- The Dozer's COVER slide treats a flooded channel like any other water.

## Not part of this

- No new rides, weapons or modes, and no changes to any ride's speed, health or damage.
- No waves or currents that push players around.
- No changes to maps other than Harbor City in this pull request.

## What would make it a failure

- One team gets more from a tide than the other.
- Players are surprised by water, or lose a zone to it.
- Two phones in the same match see different water.
- Words or a meter cover the view. The owner cares a lot about this: follow src/clearview.ts.
- Phones slow down.

## Approaches considered

1. Cut channels and move the sea (chosen by the owner). Gives the fight as described, and changes the shape of a known map.
2. Leave Harbor City alone and use the island maps. Less work, since they already have water between the land, but Conquest's big battles would never get a tide.

## Things in the code to mind

- TerrainField (src/field.ts) is baked once, cached by world and map, and shared between matches, menus and tests. The tide belongs to a match, so it can't change the cached field.
- Many places ask the global isWater / groundHeight with the fixed WATER_Y in src/terrain.ts, and others ask m.field. Every rule that decides wet or dry in a match has to get the match's own level, or players and CPU will disagree about where the water is.
- seaRoom (src/searoom.ts) charts open sea once per field. Carriers need the right chart as the level moves, with HULL_ROOM on each side, room to turn at a channel's end, and a way out before it closes.
- Derive the level only from the match's clock. It's already shared online and kept in saved matches. The map's shape changes, so a newer and an older version can't share a room: SETUP_VERSION in src/net/match.ts is there for that. Check saved matches from before the change too.
- Don't bake per frame. Depth shading, foam, the mist line and wildlife read WATER_Y as well.

## How we'll know it works

- Tests: the level against the clock; the same level for host, guest and a resumed match; both sides of the map mirror each other; zones, spawns and the main road dry at every level; no carrier ever aground through a whole tide; maps without a tide identical to main.
- Simulated Conquest matches, main against the new version, CPU on both sides, enough of them that the numbers hold: how often each kind of ride (wheeled, water, carrier, air) wins its fights and scores zone time at low tide and at high tide; win rate by side; match length. Wheeled rides should do clearly better at low tide, water rides and carriers at high tide, and neither kind should be useless in its off turn. Sides within noise of 50/50.
- Speed: frame time, draw calls and triangles against main on Normal and High.
- Pictures: the same spots at low and high tide, from the driving camera and from above, on a small phone and a big one, with the warning showing.

The owner sees the pictures and the win rates before it goes live. Open the pull request and report it; don't merge it.
