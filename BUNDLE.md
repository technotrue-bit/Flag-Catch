# App bundle

Every build also packs the game into one zip that a TrueAIGaming app can download, keep on the phone and play
offline, the way a ROM app keeps its games. Apple's App Review guideline 4.7 and Google Play both allow an app to
offer HTML5 games this way. The live site is unchanged: the zip is a copy of the same built files.

## What a deploy serves

| Address | What it is |
| --- | --- |
| `/bundle/manifest.json` | The bundle's manifest, plus `file` (the zip's name), `zipSize` and `sha256` so the app can check its download. |
| `/bundle/<id>-<version>-<build>.zip` | The whole game. The same `manifest.json` sits at the zip's root, then every file of `dist/`. |

The manifest:

| Field | Meaning |
| --- | --- |
| `format` | Manifest layout version (1). |
| `id` | The game's id, the same as on TrueAIGaming.com (`games.json`). |
| `title` | Name to show. |
| `version`, `build` | `package.json` version and the short commit. An app treats a new `build` as an update. |
| `channel` | `production`, `preview` or `local`. An app should only offer `production` bundles to players. |
| `builtAt` | When it was built. |
| `entry` | The page to open, relative to the zip's root (`index.html`). |
| `orientation` | `landscape`, `portrait` or `any`. |
| `ageRating` | Age rating for the app's catalog (set in `bundle.config.json`). |
| `size`, `files` | Bytes on the phone once unpacked, and how many files. |
| `online` | Features that need the internet. Everything else plays offline. |
| `hosts` | Other sites the game's code talks to (for those online features or links). Not loaded at start. |
| `hostMessages` | Messages the game sends to, or expects from, the page that frames it (see below). |

## Making one

`npm run build` runs `scripts/make-bundle.mjs` last. It needs Node only, no packages. To pack an existing `dist/`
again: `node scripts/make-bundle.mjs`.

Before packing it checks the build. Anything `index.html` or a stylesheet loads from another site, or from the
server's root (`/x` in place of `./x`), would break once the game runs from a folder on the phone. If it finds one, it
names it and writes no bundle, and the website deploy still goes ahead. Add `--strict` to make that an error.

Web-only extras in `index.html` can be wrapped in `<!-- app-bundle:remove -->` and `<!-- /app-bundle:remove -->`.
They stay on the website and are left out of the zip.

## What the app has to do

- **Serve the unpacked folder** from one local address (a custom scheme or a local server) and open `entry`. All
  paths inside are relative, so any folder name works. Each game keeps its saves in its own `localStorage` keys, with
  a prefix of its own, so several games can share one address without clashing.
- **Saves stay on the phone.** An app's web view keeps `localStorage`, unlike a framed page in iPhone Safari.
- **Talking to the game.** On the website, the play page and the game trade `tag:` messages (`postMessage`). The game
  only accepts them from TrueAIGaming.com, so inside an app they are simply not answered and the game plays on its
  own. For account saves, online play or a Leave button that returns to the app's catalog, the app's own page will
  have to answer them, and the game will need to accept the app's address. `hostMessages` in the manifest lists them.
- **Purchases** inside a game have to use Apple's and Google's in-app purchase in the app.

## Flag Pop

- **Plays offline:** solo matches against CPU animals, every mode, unlocks and points (kept on the phone).
- **Needs the internet:** online matches with friends and account saves. Both come through TrueAIGaming.com today: the
  site hands the game a sign-in ticket and Realtime address (`tag:online`) and keeps the account save (`tag:load`,
  `tag:save`). An app would answer those itself.
- **Fonts** are served from the game (`public/fonts`), not Google Fonts, so text looks the same offline. This is the
  same font change as the iPhone app work (pull request #76), file for file, so the two merge cleanly.
- **Which copy:** the bundle is the website copy, so it still shows Multiplayer and Leave game. Inside an app that
  doesn't answer the site's messages, those can't sign in or go back to the site. The offline copy made for portals
  and the iPhone app hides them; an app catalog could ship that copy instead.
- **Portal build** (`npm run build:portal`) is separate and makes no bundle.
- **Age rating** `9+` in `bundle.config.json` is a placeholder until it is chosen for the app.
