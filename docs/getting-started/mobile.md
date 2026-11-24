---
title: Mobile app
sidebar_position: 3
---

# Mobile app

`apps/mobile` is the Expo app for iPhone and Android. It runs as a development build, never in Expo Go: Expo Go carries its own copies of native packages such as `@expo/ui`, which are older than the SDK the app uses.

## Requirements

- Everything in [Local development](local-development.md), with the backend running.
- For iPhone: a Mac with Xcode and an iOS simulator.
- For Android: Android Studio with an emulator, and Java 17. The Maestro flows are run on a Pixel phone and the Pixel Fold.
- [Maestro](https://maestro.dev) for the end-to-end flows: `curl -fsSL "https://get.maestro.mobile.dev" | bash`.

## Run it

```sh
npm install                          # at the repository root, once
cd apps/mobile
npx expo run:ios                     # builds, installs and opens the app on a simulator
npx expo run:android                 # the same on a running emulator
```

`expo run` makes the native projects in `ios/` and `android/` from `app.json` first. Both folders are generated and ignored by git: change `app.json` or a config plugin, never the folders. After changing either, or adding a native package, build again.

Once built, `npx expo start` serves the JavaScript and the app reloads as you edit. A release build (`npx expo run:ios --configuration Release`) embeds its JavaScript, so a change needs a new build, not a reload.

Pick a device with `--device`, such as `npx expo run:ios --device "iPhone 17"`.

## Tests

| What                  | Where                   | Run with                            |
| --------------------- | ----------------------- | ----------------------------------- |
| Logic, with Vitest    | `apps/mobile/tests/`    | `npm test -w @jalwa/mobile`         |
| Screens, with Maestro | `apps/mobile/.maestro/` | `maestro test apps/mobile/.maestro` |

Maestro drives whichever simulator or emulator is running, with the app installed and Metro serving it. With both running, pick one with `maestro --device <id> test …`; `xcrun simctl list devices booted` and `adb devices` give the ids. Every flow runs on both platforms before a feature is done. [Mobile conventions](../contributing/mobile.md) says how to write one.

The flows sign in as the people the E2E seeder makes, so seed before a run:

```sh
cp .env.example apps/backend/.env   # once
npm run seed -w @jalwa/backend
```

[Testing](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) lists who they are and what each can see.

## Where to go next

- [Mobile architecture](../architecture/mobile/overview.md): how the app is put together.
- [Mobile conventions](../contributing/mobile.md): the rules every screen follows.
