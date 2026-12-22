---
title: Mobile conventions
sidebar_position: 3
---

# Mobile conventions

The rules every screen in `apps/mobile` follows, on top of the repository's [conventions](conventions.md).

## Building a feature

One feature at a time, and a feature is done only when it has all of these:

1. **The screens**, built from the components the app already has, with the shared queries, hooks and writes. Keep the gestures, sheets and timings that took work to get right.
2. **Vitest tests** for its logic: formatting, grouping, dates, anything with a branch. Put logic that the web app could use in `@jalwa/client` and test it there.
3. **A Maestro flow** that signs in as a seeded person and walks the feature, run on the iPhone simulator and the Android emulator.
4. **A look on real screens:** both platforms, light and dark, a phone and the unfolded Pixel Fold.
5. **Developer docs** in `docs/` and **a help article** in `help/`, with the questions people are likely to ask added to `help/faq.md`. See [Writing help articles](help-articles.md).

## Native packages

Add them with `npx expo install <package>` in `apps/mobile`, which picks the version that matches the SDK. Then build again with `npx expo run:ios` and `run:android`: a package with native code does nothing until the app is rebuilt.

## Writing a Maestro flow

Flows live in `apps/mobile/.maestro/`, one file per feature, named after it, such as `sign-in.yaml`.

- **Find controls by `testID`**, in kebab case and named after what the control does, such as `sign-in-email` or `room-row-7b-parents`. Text changes; ids don't. Give every control a flow touches a `testID`, and an accessibility label where it has no visible text.
- **Sign in as a seeded person.** The E2E seeder makes the same people every run; [Testing](testing.md#seeding-for-the-apps-end-to-end-tests) lists them. Seed before a run, since the seeder dates messages relative to now.
- **Run it on both platforms** before calling the feature done.
- **Take screenshots for the help article** with `takeScreenshot` at the moments the article describes, as `takeScreenshot: help/images/<article-slug>-<step>`. Maestro saves them in its own output folder; `npm run e2e -w @jalwa/mobile` copies them into `help/images/`, except from an Android emulator, as the articles show the iPhone.
- **Submit forms with the keyboard** (`pressKey: Enter`) when the keyboard covers the button, and dismiss system prompts such as iOS's Save Password with an `optional: true` tap.
- **Open a room with `subflows/openRoom.yaml`** (`env: ROOM: <name>`) rather than tapping its row. Rows still move as the last of the first sync lands, so a tap can open nothing or the room beside it; the subflow checks the title and taps again.
- **Close the keyboard before tapping the next box in a sheet.** A sheet rises with the keyboard, so a tap aimed at a box can land in the one above. Press Enter, then `waitForAnimationToEnd` after `hideKeyboard`.
- **Tap an alert's button with `index: 0`** when the page has a row of the same name, such as Make admin. Maestro counts matches from the top, and scrolling to the row leaves it below the alert. `below:`, `rightOf:` and `childOf:` all picked the page's row on iPhone.
- **Scroll before checking something at the end of a sheet's list.** Maestro counts a row clipped by the list as visible, so `scrollUntilVisible` stops at once; `scroll` first.

## Releasing

A change to JavaScript or images can go out as an over-the-air update. A change to native code, app.json, `app.config.js` or a native package changes the runtime version and needs a store build first. How the app takes updates is in [Updates](../architecture/mobile/updates.md), and version tags in [Releases](releases.md).

### Store builds

Store builds are made with EAS Build, from `apps/mobile`. `eas.json` has two profiles, `production` for the stores, with EAS counting the build numbers, and `preview` for an APK and an iPhone build to install directly for testing. Neither sets `channel`, which would replace the channel the app asks the backend for. `production` builds Android for the two ARM processor types only, `armeabi-v7a` and `arm64-v8a`, through `GRADLE_OPTS`, as phones need no others. Building all four, Skia, Reanimated and the audio library compile their C++ for each at once and run EAS's 16 GB machine out of memory, where Gradle is killed with no error but "daemon disappeared"; building them one at a time instead passes 45 minutes, the free plan's limit. It keeps EAS's other Gradle settings, which `GRADLE_OPTS` replaces whole. Intel Chromebooks can't install the app from Play from such a build. `production-local` builds all four on your own machine, one at a time, as 16 GB is too little for them at once there too: `npx eas-cli build --platform android --profile production-local --local`, then `npx eas-cli submit --platform android --path <the .aab it made>`. It signs with the same keys, kept on EAS.

Once, before the first build:

1. The app is linked to the EAS project `@salaam-apps/jalwa-chat` by `owner`, `slug` and `extra.eas.projectId` in `app.json`. A server of its own changes them with `npx eas-cli init` under its own Expo account, keeping only those three in `app.json`, as `init` also copies in settings the plugins make. Add the Apple team's id as `ios.appleTeamId` too, which the notification extension needs.
2. In the project's `production` environment on expo.dev, add `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_LINK_URL` and `EXPO_PUBLIC_PRIVACY_URL`, the same as the `updates` environment's secrets below.
3. Put the Firebase project's `google-services.json` in `apps/mobile` and commit it. Its contents are part of Android's runtime version, so store builds and updates must both see it. Its API key isn't secret, as every Android build carries it.

Then for each release:

1. `npx eas-cli build --platform all --profile production`.
2. Check each build's runtime version, on its page on expo.dev, matches `npx expo-updates runtimeversion:resolve --platform <platform>` run with the same three settings. If they differ, updates never reach that build.
3. `npx eas-cli submit --platform ios --latest` sends the iPhone build to App Store Connect, to the app whose Apple ID is `submit.production.ios.ascAppId` in `eas.json` (App Store Connect, App Information). Someone running their own server puts their own app's Apple ID there. Google's API refuses an app's very first upload, so upload the first Android build by hand in Play Console; `npx eas-cli submit --platform android --latest` works after that, with a Play service account's key.
4. If the native code changed, publish the next update with **New store build**.
5. Tag the commit, as in [Releases](releases.md).

### Publishing an update

Run **Publish update** in GitHub Actions, from the branch to ship. It needs the `updates` environment's approval and these secrets:

| Secret                                            | What it is                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL`                             | The backend the store builds were made for. The update must be built with the same settings.                              |
| `EXPO_PUBLIC_LINK_URL`, `EXPO_PUBLIC_PRIVACY_URL` | As the store builds have them. The update's code is built with them, and the link address is part of the runtime version. |
| `UPDATES_PUBLISH_KEY`                             | The backend's `UPDATES_PUBLISH_KEY`.                                                                                      |
| `UPDATES_PRIVATE_KEY`                             | The private key that matches `apps/mobile/certs/certificate.pem`, as PEM.                                                 |

Its options are the platforms, the channel, **Urgent**, which asks people to restart now, and **Roll back**, which sends phones on an update back to the code their build came with.

To publish from your own machine instead, from `apps/mobile`, with the same settings the store build had:

```sh
EXPO_PUBLIC_API_URL=https://api.example.com UPDATES_PUBLISH_KEY=... UPDATES_PRIVATE_KEY="$(cat private-key.pem)" \
  npm run publish-update -- --platform ios --platform android --channel production
```

Add `--urgent` to ask people to restart now and `--rollback` to roll back. The first update for each new store build needs `--allow-new-runtime` (**New store build** in the workflow), which tells the backend a build with this runtime version is out. Without it, the backend refuses an update for a runtime version it hasn't been told about, as nobody would get it; that usually means the native code changed and a store build is due.

The script builds the update with `expo export`, uploads files the backend doesn't have yet, signs each platform's manifest and publishes it. It checks the key against the certificate first. Running it again after a failure is safe; if one platform had already published, its phones see the second run as one more update.

### The signing key

The key is made once, with `npx expo-updates codesigning:generate`, which writes `certs/certificate.pem` (in the repository, built into the app) and a private key. Keep the private key out of the repository, in a password manager and the `UPDATES_PRIVATE_KEY` secret. Builds trust only updates signed with it, so losing it means no more updates until a store build with a new certificate is out, and leaking it lets someone who also has the publish key ship code to phones.

The certificate is valid for 30 years. A server of its own makes its own key and replaces `certs/certificate.pem` before building its app.

### Test versions

To let a few people try a change before everyone has it, publish it from its branch to a channel of its own, such as `feature-x`, with lowercase letters, digits and dashes. The `updates` environment must let that branch deploy. The run's summary gives a link, such as `https://go.jalwachat.com/test-update/feature-x`, and its log a QR code of it.

Opened on a phone with the app, the link offers to switch to the test version, and the app restarts onto it. The phone stays on that channel, and gets its later updates, until **Back to the normal version** in Settings, which restarts onto the newest normal update or the code the app was installed with. While testing, the version at the bottom of Settings names the channel.

A test version must have the store build's runtime version, as it reaches the same builds; the backend takes it once that runtime version is out on any channel. It is signed like any update, so a link can only switch a phone between updates you published, and the app asks before switching.

### Testing an update

1. Start the backend with `docker compose up`, which sets a local `UPDATES_PUBLISH_KEY`.
2. Build a release app with updates on: `EXPO_PUBLIC_API_URL=http://localhost:3000 npx expo run:ios --configuration Release`. Debug builds load from Metro and never update.
3. Open it once, to see it ask: nothing is published yet.
4. Change something, and publish with `EXPO_PUBLIC_API_URL=http://localhost:3000 UPDATES_PUBLISH_KEY=local-updates-publish-key-not-for-production` and the key whose certificate the build has, adding `--allow-new-runtime` the first time.

## Learned the hard way

From the prototype. Keep this list current when something new bites.

- A scroll view inside an `@expo/ui` bottom sheet must not set `nestedScrollEnabled` on Android: a quick flick hands its leftover speed to the Material sheet, which closes.
- On Android, `FieldGroup` styles only a direct `ListItem` child as a full row. Settings switches and pickers are therefore `ListItem`s there: a switch in the trailing slot with the row `toggleable`, and a picker's current choice as supporting text with its menu opening under it.
- iOS cannot present a sheet while another sheet or a menu is still going away. The next one waits about 400 ms.
- Date wheels tell their parent the picked row only once they are still. Reporting rows mid-fling makes the parent's answer arrive late and pull the wheel back.
- Count days in calendar days, not 24-hour steps, or "Today" and "Tomorrow" go wrong on the two clock-change days.
- Use Legend List for every long list, never FlashList, with one shared swipe row whose gestures never clash with scrolling.
- A tap Maestro reports done that changes nothing is often a development warning's toast over the bottom of the screen. Fix the warning, and run flows with `EXPO_PUBLIC_E2E=1` (see [Running the app](../getting-started/mobile.md)).
- After a long-press, `waitForAnimationToEnd` before tapping what it opened, as iOS ignores taps while a modal is still coming in.
- Scroll to something in a room with `scrollUntilVisible` and `centerElement: true`. An element at the top edge can sit under the pinned bar, where a tap lands on the bar instead.
- A flow can rely on the seeded data as it is, since `npm run e2e` reseeds before each flow.
- Release builds embed their JavaScript, so a change needs a new build, not a Metro reload. A release APK for every processor is about 90 MB; one for arm64 alone is about 30 MB.
- Hermes, the app's JavaScript engine, lacks some newer array methods: `toSorted`, `toReversed`, `toSpliced`, `with`, `findLast` and `findLastIndex`. ESLint refuses them in `apps/mobile` and `packages/`, which the app runs. Copy the array and sort the copy instead. Hermes also has no `Symbol.asyncIterator`, so read PowerSync's iterators with `next()` rather than `for await`.
- Use one copy of React across the repository. React Native refuses to run when `react` and its own renderer differ even by a patch version, so the root `package.json` pins `react` and `react-dom` to the version the Expo SDK ships, with `overrides`. Move them with the SDK.
- OP-SQLite's settings (`sqlcipher`, `fts5`) must be in both the root `package.json`, which the iOS build reads, and `apps/mobile/package.json`, which the Android build reads. Missing from the second, Android builds without encryption or search, and nothing fails until search is tried.

From the Android pass, for Maestro flows that run on both platforms:

- `hideKeyboard` presses Back on Android when the keyboard is already closed, which leaves the screen. Hide it only where it's open, or only on iOS.
- A Compose switch row takes a tap anywhere on Android, but a SwiftUI switch flips only from the switch itself on iPhone. Use `subflows/tapSwitch.yaml`, which taps the row's words on Android, and on iOS the element right of the words whose value is `0` or `1`, which is the switch, wherever the row sits. Android keeps the switch's state off its words, so check `checked:` on iOS only.
- Android's view tree still holds what's under an overlay, such as the room under room details, and Maestro finds it first, even when the app hides it from screen readers. Tap by place there, or by something only the overlay has.
- A Compose list reports its rows out of view as visible on Android, so `scrollUntilVisible` doesn't scroll to them; swipe to them first.
- On iPhone a message is one accessibility element, so a button inside it, such as a voice note's Play, can't be found; tap the message there, and the button on Android.
- Android's view tree never settles while something animates without end, such as the voice player's progress bar, so Maestro can't read the screen then.
- A tap on Android waits up to about 10 seconds for the screen to settle, so it takes that long while anything changes, such as the Undo bar's countdown. On Android, E2E builds keep Undo for 30 seconds instead of 5, so a flow can still reach it.
- A text pattern such as `'Tara Thompson.*'` also matches the screen under an overlay on Android, such as a room's `Tara Thompson joined`; match the whole words there.
- A new Android emulator has no photos; add them with `addMedia`.
- Set up the emulator like a phone before a run, as `hideKeyboard` presses Back whenever no keyboard shows: `adb shell settings put secure show_ime_with_hard_keyboard 1`, as with the Mac's keyboard attached it hides the on-screen one; `adb shell ime set com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME`, as driving the emulator with agent-device leaves its own keyboard, which draws nothing, as the default; and `adb shell settings put secure autofill_service null`, as Google's autofill otherwise covers the app with its sign-in screen when a box is tapped. Remove any other build of the app that opens `jalwa://` links, or links ask which one to open.
- Only one tool can drive the emulator's UI at a time: close a device session before running Maestro.
