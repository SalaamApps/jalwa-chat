---
title: Over-the-air updates
sidebar_position: 16
---

# Over-the-air updates

The backend serves updates of the app's JavaScript and images, so a fix reaches phones without a new build in the stores. It speaks [Expo's update protocol, version 1](https://docs.expo.dev/technical-specs/expo-updates-1/), which `expo-updates` in the app uses. How the app asks and what people see is in [the mobile app's updates](mobile/updates.md), and how to publish one is in [Releasing the app](../contributing/mobile.md#releasing).

## Signing

Each update is signed with a private key that never reaches the server. The publish script signs the manifest where it runs, and the backend keeps the manifest and its signature exactly as sent, in `app.app_update`. The app has the matching certificate built in and refuses an update whose signature does not match. Someone who takes over the server, or the bucket, can stop updates but cannot ship code to phones.

## What a phone asks

`GET /updates/manifest` with the protocol's headers:

| Header                    | What the backend does with it                                                    |
| ------------------------- | -------------------------------------------------------------------------------- |
| `expo-protocol-version`   | Must be `1`.                                                                     |
| `expo-platform`           | `ios` or `android`.                                                              |
| `expo-runtime-version`    | The build's fingerprint of its native code. An update only goes to the same one. |
| `expo-channel-name`       | `production` for store builds, set when the app is built.                        |
| `expo-current-update-id`  | The update the phone runs, or its build's own code.                              |
| `expo-embedded-update-id` | Its build's own code, to tell whether it runs that.                              |

The newest row for the channel, platform and runtime version decides the answer:

- None, or the update the phone already runs: `204`, which the app takes as nothing new.
- An update: a `multipart/mixed` answer with one `manifest` part and its `expo-signature`.
- A rollback, to a phone running an update: one `directive` part, `rollBackToEmbedded`, which sends it back to its build's own code. A phone already on that gets `204`.

iOS sends ids in capitals, so they are compared in lower case.

The manifest names each file at `<backend>/updates/assets/<sha256 in hex>`. That route answers with a short-lived link to the file in the bucket, where it's kept at `updates/<sha256 in hex>`. A file the phone downloads is checked against the hash in the signed manifest.

## Publishing

The publish routes exist only when `UPDATES_PUBLISH_KEY` is set, and accept `Authorization: Bearer <UPDATES_PUBLISH_KEY>` and nothing else.

| Route                 | What it does                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /updates/files` | Takes `{ files: [{ sha256, contentType, sizeBytes }] }` and answers an upload link for each file the bucket does not have yet.                    |
| `POST /updates`       | Takes `{ channel, platform, runtimeVersion, kind, body, signature, allowNewRuntime? }`. `kind` is `update` or `rollback`, `body` the signed JSON. |

An update is refused with `update_files_missing` until every file it names is in the bucket, and with `422` if it names a file at another address or another runtime version. Publishing the same signed manifest again answers `200` with its id and changes nothing.

`app.app_update_runtime` holds the runtime versions a publisher has said a build is out with, by publishing with `allowNewRuntime`. An update for any other is refused with `unknown_runtime`, as it would reach no phone. A runtime version out on one channel counts for all of them, as a test channel's phones are the same store builds. That usually means the native code changed and a store build is due. Only publishing writes this table: phones ask without signing in, so what they send is never stored.

## Settings

| Setting               | Unset                                                                  | Set                                                                        |
| --------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `UPDATES_PUBLISH_KEY` | Phones can ask, and are told there is nothing new. Nobody can publish. | A long random string. The publish routes accept this key and nothing else. |
