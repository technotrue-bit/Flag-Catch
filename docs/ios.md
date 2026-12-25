# Flag Pop for iPhone and iPad

The iOS app is the offline game (the same copy as `build:portal`) in a Capacitor shell. It tracks Flag Pop **1.2.0**
(`CFBundleShortVersionString` / Xcode `MARKETING_VERSION`). There is no sign-in and no online play: the player plays
CPU animals and the save stays on the device, with a native backup.

## What is different in the app

The app build is `npm run build:app` (`VITE_APP=1`, plus `VITE_PORTAL=1`). Compared with the TrueAIGaming.com build:

- **No online, account or Leave game.** Multiplayer, Leave game and Full screen are hidden, as in the portal copy
  (`src/portal.ts` `APP` turns on `PORTAL`). The account save (`cloud.ts`) and the site mirror (`mirror.ts`) never
  start. DS mode is called "Upright mode" in the app. Local Daily Challenges stay on the title (PLAY, CHALLENGES,
  COLLECTION, SETTINGS).
- **Save backup.** Every `flagcatch.*` key is copied to native storage (Capacitor Preferences = iOS UserDefaults,
  covered by iCloud and device backups). If iOS clears the web view's storage, the backup is put back at the next
  launch. Progress from both sides is merged. The kept mid-match save (`flagcatch.match`) is not backed up, so the
  crash-loop guards still work. Code: `src/nativesave.ts`, `src/appshell.ts`.
- **Audio.** Sound comes back after a phone call, Siri, an alarm or another app (this fix is in every build). In
  the app, the silent switch doesn't mute the game unless the player was already playing music when the app opened.
  Then the game plays over their music and the switch mutes it. `src/audio.ts`.
- **Haptics.** Hits, shots and taps use the Taptic Engine through Capacitor Haptics. Settings > Controls shows
  Vibration in the app. `src/audio.ts`, `src/haptics-app.ts`.
- **Photo mode.** SNAP writes a PNG and opens the iOS share sheet, so the shot can go to Photos or Messages.
  `src/photo.ts`.
- **Low Power Mode.** If iOS Low Power Mode is on at launch, this visit runs at 30 fps. The saved Battery saver
  toggle is left alone. Phones already start on Normal graphics.
- **Screen.** The status bar is hidden and the home bar fades. A swipe from an edge needs a second swipe, so thumbs on
  the controls never open Control Center. The phone stays sideways (either way round), except in Upright (DS) mode,
  which also allows portrait. The app opens the way the player last played. Notch and Dynamic Island margins come
  from the page's `env(safe-area-inset-*)`. iPad runs full screen (no Split View).
- **Fonts** ship with the game in `public/fonts/` (all builds), so nothing calls Google Fonts.
- **Launch.** The launch screen is the game's sky blue (#7cc4f2), then the loading screen, then the game, with no
  white flash in between.
- **Privacy manifest.** `ios/App/App/PrivacyInfo.xcprivacy` declares UserDefaults and file timestamps, with no
  tracking and no collected data.
- **App bundle.** The unused `public/assets/aistudio/` images are left out of the app build.

Native code is in `ios/App/App/CapacitorView.swift` (`GameViewController`, and the small `GameShell` plugin for
orientation and Low Power Mode) and `ios/App/App/App.swift` (status bar, home bar, edge swipes).

## Building on a Mac

You need macOS with **Xcode 26 or later** (App Store uploads have required the iOS 26 SDK since 28 April 2026), **Node 24 or
later** (Capacitor 9's command line refuses older versions), and an Apple Developer account ($99/year).

```sh
git clone https://github.com/technotrue-bit/Flag-Catch && cd Flag-Catch
npm ci
npm run ios:sync     # builds dist-app and copies it into ios/App/App/public
npm run ios:open     # opens ios/App/App.xcodeproj in Xcode
```

In Xcode:

1. Select the **App** target, then **Signing & Capabilities**. Choose your team and keep "Automatically manage
   signing" on.
2. Check the bundle id: `com.trueaigaming.flagpop` (in `capacitor.config.ts` and the project). Change both before the
   first upload if you want a different one. It can't change after that.
3. Pick your iPhone (plugged in, with Developer Mode on) and press Run. Swift packages resolve on the first build.
4. To ship: **Product > Archive**, then **Distribute App > App Store Connect** for TestFlight.

Run `npm run ios:sync` again after every change to the game. Xcode only shows what was last synced.

## GitHub Actions: macOS build and TestFlight

`.github/workflows/ios.yml` is **iOS Build & TestFlight**. It does not replace `.github/workflows/check.yml` (web typecheck and tests).

### Unsigned `build-ios` check

On a GitHub `macos-latest` runner (macOS 26 as of late 2026) the job selects the newest `/Applications/Xcode_*.app`, logs `xcodebuild -version`, installs Node 24, runs `npm ci` and `npm run ios:sync`, resolves Swift packages, and compiles `ios/App/App.xcodeproj` scheme **App** unsigned (`CODE_SIGNING_ALLOWED=NO`, `generic/platform=iOS Simulator`). No Apple secrets.

It runs on:

- **pull_request** when the change touches `ios/**`, `capacitor.config.ts`, `package.json`, `package-lock.json`, `src/appshell.ts`, `src/nativesave.ts`, `src/portal.ts`, `src/audio.ts`, `src/hud.ts`, `src/photo.ts`, `src/photo-save.ts`, `src/haptics-app.ts`, or `.github/workflows/ios.yml`
- **Actions > iOS Build & TestFlight > Run workflow** (`workflow_dispatch`), with or without a TestFlight upload

That is the compile proof that the Swift + Capacitor 9 project builds on macOS.

### One-click TestFlight (`testflight`)

The signed **Archive + TestFlight** job runs only from **Run workflow** when **upload_testflight** is **true** (default is false). Optional **build_number** becomes `CURRENT_PROJECT_VERSION` / `CFBundleVersion`; leave it blank to use the GitHub run number. The job fails immediately if any of the seven secrets below are missing, then creates a temporary keychain, imports the Apple Distribution certificate, installs the provisioning profile for `com.trueaigaming.flagpop`, archives, exports an `.ipa` (`app-store-connect`, manual signing), and uploads with `xcrun altool --upload-app` using the App Store Connect API key. Cleanup of the keychain, profile, and `.p8` always runs. Secret values are never printed.

Set these repository secrets (**Settings > Secrets and variables > Actions**). Do not commit certificates, profiles, or keys.

| Secret | What it is | Where to get it |
| --- | --- | --- |
| `APPLE_CERTIFICATE_P12_BASE64` | Apple Distribution certificate as a `.p12`, standard base64 | [Apple Developer > Certificates](https://developer.apple.com/account/resources/certificates/list): create **Apple Distribution**, export from Keychain Access as `.p12`. Encode with `base64 -i dist.p12 \| pbcopy` (macOS). |
| `APPLE_CERTIFICATE_PASSWORD` | Password you set on that `.p12` | The password from the export dialog. |
| `APPLE_PROVISIONING_PROFILE_BASE64` | App Store provisioning profile for `com.trueaigaming.flagpop`, standard base64 | [Apple Developer > Profiles](https://developer.apple.com/account/resources/profiles/list): **App Store** profile, App ID Flag Pop / `com.trueaigaming.flagpop`, the Distribution cert above. Download `.mobileprovision`. Encode with `base64 -i profile.mobileprovision \| pbcopy`. |
| `APPLE_TEAM_ID` | 10-character Team ID | Apple Developer membership, or Xcode signing team. |
| `ASC_KEY_ID` | App Store Connect API key id | [App Store Connect > Users and Access > Integrations > App Store Connect API](https://appstoreconnect.apple.com/access/integrations/api): create a key with **App Manager** (or Admin). The key id is shown on that page. |
| `ASC_ISSUER_ID` | Issuer ID for that API key | Same App Store Connect API page (Issuer ID at the top). |
| `ASC_PRIVATE_KEY_P8` | Contents of the `.p8` private key file | Download the `.p8` once when you create the key. Paste the file body (including `BEGIN PRIVATE KEY` / `END PRIVATE KEY`). |

Then: **Actions > iOS Build & TestFlight > Run workflow** > set **upload_testflight** to **true** > **Run workflow**. App Store uploads still need Xcode 26+ (the job selects the newest Xcode on the runner and refuses older than 26). Internal TestFlight testers do not need a beta review; external testers do.

## Simulator check

The Capacitor shell has been built and launched on an iPhone simulator: title, a Capture match, pause, Settings, and
reopen after Home all worked. The checks below still need a real iPhone:

- [ ] Call the phone (or use Siri) during a match, hang up, tap the screen: sound comes back.
- [ ] Silent switch on, no music playing: game sound plays. Start Music first, then open the app: Music keeps playing
      and the game plays over it.
- [ ] Hits and FIRE buzz, and Settings > Controls > Vibration turns that off.
- [ ] Photo mode SNAP opens the share sheet.
- [ ] Turn the phone upright in a normal match: the screen stays sideways. Turn Upright mode on in Settings, turn the
      phone upright: the two-screen layout appears. Quit and reopen while upright: it opens upright.
- [ ] Landscape on a Dynamic Island phone: the timer and buttons clear the island and the home bar.
- [ ] A long Conquest match on the oldest iPhone you'll support (iOS 16 is the minimum). If iOS kills the web view,
      Capacitor reloads it and the kept match should come back.
- [ ] Turn on Airplane Mode and launch the app: everything works.
- [ ] Low Power Mode on: the visit runs at 30 fps.

## App Store paperwork (Devin)

Things only you can do, in App Store Connect unless noted:

1. **App record**: name "Flag Pop" (check it's free), subtitle, category Games > Action (secondary: Casual), primary
   language, bundle id from above, SKU.
2. **Privacy policy URL** (required even with no data collected). A short page on trueaigaming.com: "Flag Pop for iOS
   collects no personal data. Progress and settings are saved on your device and in your device backups. No
   accounts, ads, analytics or tracking."
3. **App Privacy** questionnaire: "Data Not Collected". The offline app sends nothing anywhere.
4. **Age rating** questionnaire: cartoon or fantasy violence, infrequent or mild. Expect 9+. Answer "No" to
   user-generated content, chat, gambling and web access.
5. **Export compliance**: already answered in Info.plist (`ITSAppUsesNonExemptEncryption = NO`).
6. **App icon**: `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` is the 1024 × 1024 App Store
   icon (opaque RGB PNG, square corners; iOS rounds them). Optional: dark and tinted versions for iOS 18+.
7. **Screenshots**: iPhone 6.9" (1320 × 2868 or 2868 × 1320; landscape is fine for this game) is the one required
   set; 3 to 10 images. If you keep iPad support, also 13" iPad (2064 × 2752 or 2752 × 2064). Optional: an app preview
   video.
8. **Description, keywords, support URL** (a support page or contact email page is required), copyright line.
9. **Review notes**: "Offline game, no account needed. Online play is not in this version."
10. **Pricing**: free or paid, and which countries.
11. **TestFlight** first: internal testers need no review. External testers need a short beta review.

## Left for later (not in this version)

- Controller rumble (WebKit has none; it needs a small native plugin).
- iPadOS 26 resizable windows: `UIRequiresFullScreen` is deprecated there, so iPad windows may be resized anyway.
  Test the layout on an iPad, or drop iPad from the target (`TARGETED_DEVICE_FAMILY = 1`) for v1.
- Online play, which needs sign-in, Sign in with Apple, account deletion and report/block (see the audit).
