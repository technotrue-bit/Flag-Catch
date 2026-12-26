# Flag Pop for Android

The Android app is the offline game (the same copy as `build:portal`) in a Capacitor shell. It tracks Flag Pop **1.2.0**
(`versionName`). There is no sign-in and no online play: the player plays CPU animals and the save stays on the device,
with a native backup.

## What is different in the app

The app build is `npm run build:app` (`VITE_APP=1`, plus `VITE_PORTAL=1`). Compared with the TrueAIGaming.com build:

- **No online, account or Leave game.** Same as the iPhone app (`docs/ios.md`).
- **Save backup.** Every `flagcatch.*` key is copied to native storage (Capacitor Preferences = Android
  SharedPreferences). If the system clears the web view's storage, the backup is put back at the next launch.
- **Battery saver.** If Android battery saver is on at launch (`PowerManager.isPowerSaveMode`), this visit runs at
  30 fps. The saved Battery saver toggle is left alone.
- **Screen.** The phone stays landscape (either way round), except in Upright (DS) mode, which also allows portrait.
  Notch and gesture-bar margins come from the page's `env(safe-area-inset-*)` with `viewport-fit=cover`.
- **Back.** The hardware back button and the system back gesture pause a live match (like Escape), close a card if
  one is open, and only leave the app from a root menu with nothing to go back from.
- **Fonts, launch colour, photo share, haptics** match the iPhone app where the Android APIs exist.

Native code is in `android/app/src/main/java/com/trueaigaming/flagpop/` (`MainActivity`, and `GameShellPlugin` for
orientation and battery saver).

## Building locally

You need **JDK 21**, the **Android SDK** (`compileSdk` 37 so Capacitor 9's AndroidX libraries link, `targetSdk` **36** /
Android 16 which Play requires for new apps), **Node 24 or later** (Capacitor 9's command line refuses older versions),
and a Google Play Console account.

```sh
git clone https://github.com/technotrue-bit/Flag-Catch && cd Flag-Catch
npm ci
npm run android:sync     # builds dist-app and copies it into android/app/src/main/assets/public
npm run android:open     # opens the Gradle project in Android Studio
```

In Android Studio: pick a phone or emulator and press Run. `minSdk` is **26** (Capacitor 9's floor). `applicationId` is
`com.trueaigaming.flagpop` (same as `capacitor.config.ts`). Change both before the first Play upload if you want a
different one; it can't change after that.

Unsigned command-line builds (no keystore):

```sh
npm run android:sync
cd android
./gradlew bundleRelease assembleDebug
# android/app/build/outputs/bundle/release/*.aab
# android/app/build/outputs/apk/debug/*.apk   (sideload this for a device check)
```

Run `npm run android:sync` again after every change to the game. Android Studio only shows what was last synced.

## Upload keystore and GitHub Secrets (Play App Signing)

Play App Signing is required. You keep an **upload key**; Google holds the **app signing key** that stamps what users
install.

Create an upload keystore once (do not commit it):

```sh
keytool -genkeypair -v \
  -keystore flagpop-upload.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias flagpop \
  -storetype JKS
```

Keep a backup of `flagpop-upload.jks` and its passwords somewhere that is not this repo.

Set these repository secrets (**Settings > Secrets and variables > Actions**). Do not commit the keystore or passwords.

| Secret | What it is |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The `.jks` as standard base64 (`base64 -i flagpop-upload.jks \| pbcopy` on macOS, or `base64 -w0 flagpop-upload.jks` on Linux) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias (`flagpop` in the example above) |
| `ANDROID_KEY_PASSWORD` | Key password (often the same as the keystore password) |

When those four secrets are present, `.github/workflows/android.yml` signs the release `.aab`. When they are missing,
the same job still builds an **unsigned** `.aab` (compile proof) and a debug `.apk` for sideload. Never invent or
commit a keystore.

Local signed bundle, using the same env vars Gradle already reads:

```sh
export ANDROID_KEYSTORE_FILE=/absolute/path/to/flagpop-upload.jks
export ANDROID_KEYSTORE_PASSWORD=...
export ANDROID_KEY_ALIAS=flagpop
export ANDROID_KEY_PASSWORD=...
cd android && ./gradlew bundleRelease
```

## GitHub Actions

`.github/workflows/android.yml` is **Android Build**. It does not replace `.github/workflows/check.yml` (web typecheck
and tests) or `.github/workflows/ios.yml`.

On `ubuntu-latest` it installs Node 24 and JDK 21, runs `npm ci` and `npm run android:sync`, then
`./gradlew bundleRelease assembleDebug`. The `.aab` is uploaded as the `FlagPop-aab` artifact; the debug `.apk` is
`FlagPop-debug-apk`.

It runs on:

- **pull_request** when the change touches `android/**`, `capacitor.config.ts`, `package.json`, `package-lock.json`,
  `src/appshell.ts`, `src/appback.ts`, `src/nativesave.ts`, `src/portal.ts`, `src/audio.ts`, `src/hud.ts`,
  `src/photo.ts`, `src/photo-save.ts`, `src/haptics-app.ts`, or `.github/workflows/android.yml`
- **Actions > Android Build > Run workflow** (`workflow_dispatch`). Set **signed_bundle** if you want the job to
  fail when signing secrets are missing instead of producing an unsigned `.aab`.

## Google Play Console (personal account)

Joey's Play Console is a **personal** account, so production is gated: you must run **closed testing** with at least
**12 testers who opted in**, for **14 days**, before Play will accept a production release.

1. **Create the app** in [Play Console](https://play.google.com/console): name "Flag Pop", default language, app or
   game (Games > Action), free or paid.
2. **App signing.** First upload of a signed AAB enrolls Play App Signing. Keep the upload keystore from above.
3. **Package name** `com.trueaigaming.flagpop`. It cannot change after the first upload.
4. **Closed testing.** Create a closed track, add at least 12 testers (they must install and opt in), wait 14 days
   with that testing active, then apply for production.
5. **Data safety.** The offline app collects no personal data. Answer **No** to collecting / sharing user data. No
   advertising SDK, no analytics, no account. Progress stays on device (and in Android backups if the player has
   those on).
6. **Content rating.** IARC questionnaire: cartoon / fantasy violence, infrequent or mild. Answer no to user-generated
   content, chat, gambling, and unrestricted web.
7. **Store listing.**
   - **High-res icon:** `android/play/icon-512.png` (512 × 512, 32-bit PNG), generated from the iOS App Store icon
     `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`.
   - **Feature graphic:** 1024 × 500 PNG (required). Not generated in this repo; export a landscape still of the game.
   - **Phone screenshots:** 2 to 8. Landscape is fine. JPEG or 24-bit PNG, between 320px and 3840px on each side.
8. **Privacy policy and support URLs** (required). Update the Android wording on
   [trueaigaming.com/flag-pop/privacy/](https://trueaigaming.com/flag-pop/privacy/) and
   [trueaigaming.com/flag-pop/support/](https://trueaigaming.com/flag-pop/support/) so they name Android as well as
   iOS: no personal data collected, saves stay on the device, no ads or tracking.
9. **Target API.** This project ships `targetSdk` **36** (Android 16, Play's current requirement for new apps) and
   `compileSdk` **37** (required by Capacitor 9's AndroidX libraries).

## Device check (not done in this change)

The Gradle project is meant to be proven on GitHub Actions (`ubuntu-latest`) and on a physical Android phone:

- [ ] Sideload the debug APK: title, a Capture match, pause, Settings, and reopen after Home all work.
- [ ] Hardware back / gesture back pauses a match; Back from the title leaves the app.
- [ ] Landscape on a punched-hole or gesture-nav phone: HUD clears the cutout and the home gesture bar.
- [ ] Turn Upright mode on in Settings, turn the phone upright: the two-screen layout appears.
- [ ] Battery saver on: the visit runs at 30 fps.
- [ ] Airplane Mode: everything works (offline).

## Left for later (not in this version)

- Online play, which needs sign-in, account deletion and report/block (see the audit).
- A 1024 × 500 feature graphic and the in-store screenshots (export from a device or emulator).
