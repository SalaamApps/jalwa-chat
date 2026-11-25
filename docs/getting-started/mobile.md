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

## Reaching the backend

The app calls the backend at `EXPO_PUBLIC_API_URL`, which defaults to `http://localhost:3000`. To change it, copy `apps/mobile/.env.example` to `apps/mobile/.env` and restart `npx expo start`.

- **iOS simulator:** `localhost` is the Mac, so nothing else is needed.
- **Android emulator:** `localhost` is the emulator itself. Forward the backend's, PowerSync's and Metro's ports to the Mac once each time the emulator starts:

  ```sh
  adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8080 tcp:8080 && adb reverse tcp:8081 tcp:8081
  ```

- **A real phone:** set `EXPO_PUBLIC_API_URL` to the Mac's address on the network, such as `http://192.168.1.20:3000`, and the backend's `POWERSYNC_URL` to match.

Sign in as anyone the [E2E seeder](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) makes. Codes for email accounts arrive in Mailpit, at http://localhost:8025.

## Tests

| What                  | Where                   | Run with                       |
| --------------------- | ----------------------- | ------------------------------ |
| Logic, with Vitest    | `apps/mobile/tests/`    | `npm test -w @jalwa/mobile`    |
| Screens, with Maestro | `apps/mobile/.maestro/` | `npm run e2e -w @jalwa/mobile` |

Maestro drives whichever simulator or emulator is running, with the app installed and Metro serving it. Start Metro with `EXPO_PUBLIC_E2E=1 npx expo start` for flows: development warnings then show only in Metro's output, not as toasts at the bottom of the screen, where they catch Maestro's taps. The script reseeds the backend before each flow and runs them one at a time, so every flow starts from the same people and messages whatever ran before it, and the server's limits on sign-in codes start afresh. `npm run e2e -w @jalwa/mobile` runs every flow, and `npm run e2e -w @jalwa/mobile -- .maestro/sign-in.yaml` runs one. With both a simulator and an emulator running, pick one with `MAESTRO_DEVICE=<id>`; `xcrun simctl list devices booted` and `adb devices` give the ids. The script also copies the screenshots the flows take into `help/images/`. Every flow runs on both platforms before a feature is done. [Mobile conventions](../contributing/mobile.md) says how to write one.

The flows sign in as the people the E2E seeder makes, so seed before a run, from the repository root:

```sh
cp .env.example apps/backend/.env   # once
npm run seed -w @jalwa/backend
```

[Testing](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) lists who they are and what each can see.

## Where to go next

- [Mobile architecture](../architecture/mobile/overview.md): how the app is put together.
- [Mobile conventions](../contributing/mobile.md): the rules every screen follows.
