---
title: Notifications and the icon badge
sidebar_position: 39
---

# Notifications and the icon badge

The backend sends pushes straight to Apple and Google ([Push notifications](../push.md)). The app registers each account on the phone to get them, asks the person once, shows them, opens the right account on a tap, and keeps the number on the app's icon.

## Registering

`registerDevices` (`src/notifications/deviceRegistration.ts`) sends `PUT /devices/:deviceId` for every account on the phone, each with its own session token and device id and the install's push token, so each account gets its pushes even while another is open. It sends when the app opens, when an account is added, when it comes back to the foreground and something changed (the permission, the time zone, the version or the token), once a day as the heartbeat member health reads, and at once when the push token changes. Registrations run one at a time. Whether to send (`shouldSend`) and forgetting accounts no longer on the phone (`keepAccounts`) are plain functions in `installEdits.ts`.

The install id, each account's device id and what each last sent live in `push-install.json` in the app's documents, which uninstalling wipes, unlike the iOS Keychain: a reinstall is a new install, so the backend moves the token off the last one. The token is the phone's own APNs or FCM token (`getDevicePushTokenAsync`), as there is no Expo relay. Each registration also sends the account's database size.

## Asking

`useAskForNotificationsOnce` runs when a room opens, so the question comes once the person knows what Jalwa is for, not on first launch. It explains first, then asks the phone, which only asks once. Whether the app has asked is kept in the app's documents too, so a reinstall asks again.

`useNotificationPermission` re-reads the permission whenever the app comes back. Once someone has said no, or chosen Not now, the room list shows a banner while notifications are off, as admins see them as `notifications_off` in member health; and Settings shows **Notifications on this phone**. Both turn them on: the phone's own question if it can still ask, or its settings. Once they are on, the Settings row opens the phone's settings, where they can be turned off. A module-level flag keeps rooms opening at once from asking twice.

## Showing and opening

In the foreground a push shows as a banner, except for the room on screen (`setRoomOnScreen`), which shows the message itself. The handler never sets the badge: the app does that from the push state below.

A push carries the id of the person it is for, the room and the message (`pushDataOf` finds them wherever each platform puts them). Tapping it switches to its account, which asks for its lock first if it has one, then `PushOpener`, inside the tabs once the account is open and unlocked, opens the room at the message. `PushOpener` waits while the app is locked, so the room opens only after Face ID or the passcode. A tap is handled once, by its notification's id, as both the last response and the listener can report it. On a wide screen the room opens over the split, with Back. A push for an account no longer on the phone opens nothing.

## The icon badge

The number on the icon is every account's rooms with something unread, added up, so nothing waiting for a child's account goes unseen. It counts rooms as the room list does: muted and hidden rooms don't count.

No account's database can be read while it is closed, or by the extension, so `src/notifications/pushState.ts` keeps what pushes need in two files:

- `push-state.json`: each account's unread room ids, as last seen while it was open. The extension writes this one too.
- `locked-accounts.json`: which accounts are locked. Only the app writes it, so the extension can never undo a lock.

On iPhone both are in the App Group `group.chat.jalwa.app`, shared with the extension; on Android, in the app's documents. If the App Group's container is missing, as with a wrongly signed build, the app logs one error and keeps nothing, so the badge stays off rather than the app failing. `WorkspaceProvider` saves the open account's rooms once its unread count has loaded and whenever it changes, `AppLockProvider` the locked accounts once every lock is read, signing out forgets the account, and each save of the unread rooms sets the icon's number. A save that changes nothing writes nothing. The edits themselves are plain functions in `pushStateEdits.ts`, tested in `tests/pushStateEdits.test.ts`.

A push's room is added only for an account the app has opened on this phone, as one signed out elsewhere may still get pushes until its session ends.

## The notification service extension

`targets/notification-service` is an iOS notification service extension, added to the Xcode project by `@bacons/apple-targets` at prebuild. Every push asks for it with `mutable-content`. In Swift, it reads `push-state.json`, adds the push's room to its account's unread rooms if it isn't there, writes back only the unread rooms, sets the badge to the total, and, reading `locked-accounts.json`, for a locked account replaces the title and text with "Jalwa" and "New message". The app re-reads the file when it comes back.

## Android

Android's pushes are data messages at high priority, which wake the app. `src/notifications/androidPushTask.ts` defines a background task (`expo-task-manager`) that `showDataPush`es each one: it counts the room the same way, then shows the notification itself on the Messages channel, with a locked account's text hidden. The task must be defined before the app starts, so `index.ts`, the app's entry in `package.json`, imports it before `expo-router/entry`. `NotificationsProvider` creates the channel and registers the task. While the app is open, the received listener shows the push the same way unless its room is on screen; a push both see is shown once.

## Not yet

- Delivery receipts from the extension and the Android task, which need the backend to take a received message by its id, as the push carries no sequence number.
- Reply and Mark read on the notification.
- Grouping by room on Android.
- Android's path is untested until the build has Firebase's `google-services.json`; iPhone's needs the team's APNs key on the backend for real pushes. On the Simulator, `xcrun simctl push` delivers a push and shows it, but doesn't run the extension, so the badge and a locked account's hidden text need a real phone.

## Testing it

`.maestro/notifications.yaml` opens a room, answers the question, and checks the banner and the settings row. Other flows don't meet the question: in end-to-end runs it is asked only when the app is launched with `e2eAskNotifications`, which `signInWithEmail` passes when given `ASK_NOTIFICATIONS`. Pushes themselves are sent to the Simulator with `xcrun simctl push` and a payload like the backend's:

```json
{
  "aps": { "alert": { "title": "7B Science", "body": "Tara: Hello" }, "thread-id": "<roomId>", "mutable-content": 1 },
  "userId": "<userId>",
  "roomId": "<roomId>",
  "messageId": "<messageId>"
}
```
