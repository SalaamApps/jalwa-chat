---
title: Updates
sidebar_position: 38
---

# Updates

The app updates its JavaScript and images over the air with `expo-updates`, from the backend it's built for. Changes to native code still need a store build. The server side is in [Over-the-air updates](../updates.md), and publishing in [Releasing the app](../../contributing/mobile.md#releasing).

## When updates are on

`app.config.js` turns them on when the build has `EXPO_PUBLIC_API_URL` and `certs/certificate.pem` exists. It then sets:

- `updates.url` to `<EXPO_PUBLIC_API_URL>/updates/manifest`, so a build for your own server asks your own server.
- the channel, from `UPDATES_CHANNEL`, `production` unless set, sent as `expo-channel-name`.
- the certificate, which every update's signature is checked against.
- `runtimeVersion` to Expo's fingerprint of the native code, so an update only reaches builds whose native code it was made for. A change to native code, app.json or a native package makes a new runtime version, which needs a store build. `fingerprint.config.js` keeps Expo's default skips, so the app's version number doesn't count, and adds `package.json`'s scripts, which build nothing native.
- `checkAutomatically` to `ON_ERROR_RECOVERY`, as the app asks for updates itself.

Development builds, and builds without the certificate, have updates off. `Updates.isEnabled` is false there and nothing below shows.

## Asking for an update

- **First launch** (`useStartupUpdate`): while nobody is signed in and the app runs the code it was installed with, the splash screen stays up while it asks for an update and downloads one, for up to 10 seconds. If it gets one, the app restarts onto it before showing anything. So someone who installs from the store after several updates signs in on the newest code. One that takes longer is used from the next launch.
- **While signed in** (`AppUpdateProvider`): on opening and on coming back to the app, at most hourly, it asks and downloads what it finds, on any connection. An update downloaded is used from the next launch anyway; the app offers to restart onto it now.

## What people see

`updateStatusOf` reads `useUpdates()`: `ready` once an update has downloaded, `urgent` when its manifest's `metadata.urgent` is `"true"` (set by `--urgent`) or it's a rollback.

| Where                    | When              | What                                                                                                                                      |
| ------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Bottom of every tab      | `ready`           | "A new version of Jalwa is ready" with Restart, and a cross that hides it until the next update.                                          |
| Avatar in the tab header | `ready`, `urgent` | A dot, and a hint for screen readers.                                                                                                     |
| Settings, About          | updates on        | Restart to update, or Check for updates with what the last check found.                                                                   |
| A sheet over the tabs    | `urgent`          | Restart now or Later. Later hides it until the next update. Says the app will ask to unlock again when the account has App lock.          |
| Settings, under Account  | always            | The version, with the end of the running update's id, such as "Jalwa 1.0.0 (3f9a2c)". Only the version on the code it was installed with. |
| Settings, About          | on a test channel | Back to the normal version, with the channel. The version under Account names the channel too, such as "Jalwa 1.0.0 (3f9a2c, feature-x)". |

## Test channels

A test update link, `test-update/<channel>` on the app's link address (see [Links](links.md)), opens `TestUpdateScreen` through `+native-intent.tsx`, signed in or not. Nothing in the app links there. Switching (`switchToTestChannel` in `updateChannel.ts`) sets `Updates.setUpdateRequestHeadersOverride` to the build's headers with that `expo-channel-name`, asks for an update and restarts onto it. A channel with nothing for this build puts the previous headers back and says so.

expo-updates keeps the override across launches, and records the headers each update was fetched with, and launches only updates fetched with the headers it now sends, or the code it was installed with. So `leaveTestChannel` only clears the override, asks for the build's own channel's newest, and restarts, and the app is back on the normal version even offline. `testChannelOf` compares `Updates.channel` with the channel in the build's config. Settings' Back to the normal version opens the same screen, which then offers the way back.

The override is saved before the app asks the channel for an update, and put back if that finds nothing or fails. Killed in between, the app opens on the code it was installed with, still on the test channel, and its next check downloads the test version. Neither switch starts while a voice note is being recorded.

## Restarting

`restartToUpdate` calls `Updates.reloadAsync` with a reload screen in the splash screen's colour and icon, so a restart reads as the app opening. Drafts are already saved, and files waiting to upload carry on after. A voice note being recorded would be lost, so while one is (`isRecordingVoiceNote`) the app asks to finish it first. A restart is a cold start for App lock, which asks again.
