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

`useAskForNotificationsOnce` runs in the tabs' layout, so the question comes straight after signing in, once the person is past the first steps, such as their name, rather than on first launch. It explains first, then asks the phone, which only asks once. It asks while the phone still can, and notifications aren't allowed: Android reports denied, not undetermined, before it has ever asked. Whether the app has asked is kept in the app's documents too, so a reinstall asks again.

`useNotificationPermission` re-reads the permission whenever the app comes back. Once someone has said no, or chosen Not now, or the phone won't ask again, the room list shows a banner while notifications are off, as admins see them as `notifications_off` in member health; and Settings shows **Notifications on this phone**. Both turn them on: the phone's own question if it can still ask, or its settings. Once they are on, the Settings row opens the phone's settings, where they can be turned off. A module-level flag keeps two screens asking at once from asking twice.

## Showing and opening

In the foreground a push shows as a banner, except for the room on screen (`setRoomOnScreen`), which shows the message itself. The handler never sets the badge: the app does that from the push state below.

A push carries the id of the person it is for, the room and the message (`pushDataOf` finds them wherever each platform puts them). Tapping it switches to its account, which asks for its lock first if it has one, then `PushOpener`, inside the tabs once the account is open and unlocked, opens the room at the message. `PushOpener` waits while the app is locked, so the room opens only after Face ID or the passcode. A tap is handled once, by its notification's id and date (on Android a room's notifications share an id), as the last response is still there when the accounts change or the app draws again. On a wide screen the room opens over the split, with Back. A push for an account no longer on the phone opens nothing.

## The icon badge

The number on the icon is every account's rooms with something unread, added up, so nothing waiting for a child's account goes unseen. It counts rooms as the room list does: muted and hidden rooms don't count.

No account's database can be read while it is closed, or by the extension, so `src/notifications/pushState.ts` keeps what pushes need in two files:

- `push-state.json`: each account's unread room ids, as last seen while it was open. The extension writes this one too.
- `locked-accounts.json`: which accounts are locked. Only the app writes it, so the extension can never undo a lock.

On iPhone both are in the App Group `group.com.jalwachat.ios`, shared with the extension; on Android, in the app's documents. If the App Group's container is missing, as with a wrongly signed build, the app logs one error and keeps nothing, so the badge stays off rather than the app failing. `WorkspaceProvider` saves the open account's rooms once its unread count has loaded and whenever it changes, `AppLockProvider` the locked accounts once every lock is read, signing out forgets the account, and each save of the unread rooms sets the icon's number. A save that changes nothing writes nothing. The edits themselves are plain functions in `pushStateEdits.ts`, tested in `tests/pushStateEdits.test.ts`.

A push's room is added only for an account the app has opened on this phone, as one signed out elsewhere may still get pushes until its session ends.

## The notification service extension

`targets/notification-service` is an iOS notification service extension, added to the Xcode project by `@bacons/apple-targets` at prebuild. Every push asks for it with `mutable-content`. In Swift, it reads `push-state.json`, adds the push's room to its account's unread rooms if it isn't there, writes back only the unread rooms, sets the badge to the total, and posts the push's receipt to the backend, which answers the text, as [pushes carry none](../push.md#the-text-receipts-and-mark-read). The address and the install's id, which the receipt needs, are in `api.json` in the App Group, where `registerDevices` writes them (`rememberForExtension`). It then shows the notification with the text, and with the `message` category, for Reply and Mark read, or `reminder` for a reminder the person set, for Snooze and Mark as done. An account in `locked-accounts.json` posts its receipt too, but shows neither, so it says only "New message". The request gives up after 8 seconds, and if iOS's 30 seconds run out first, `serviceExtensionTimeWillExpire` shows what there is; both leave the push's own "New message". The app re-reads the file when it comes back.

## Android

Android's pushes are data messages at high priority, which wake the app. `src/notifications/androidPushTask.ts` defines a background task (`expo-task-manager`) that `showDataPush`es each one: it counts the room the same way, fetches the text with `fetchPushText`, then shows the notification itself on the Messages channel, or the Nudges channel for a [nudge](../push.md#nudges) with its own vibration, with a locked account's text hidden. JavaScript's timers don't run while the app is in the background, so a request that hangs can't be timed out there: before fetching, the task schedules a notification without the text for 8 seconds later, which Android shows by itself unless the text comes first and replaces it. The task must be defined before the app starts, so `index.ts`, the app's entry in `package.json`, imports it before `expo-router/entry`. Each account's room has one notification, its identifier `room-<userId>-<roomId>`, so a room's latest message replaces the one before, even when the earlier one's text arrives last. `NotificationsProvider` creates the channels and registers the task. The notification's small icon is `assets/images/notification-icon.png`, the mark in white on a 96 pixel square, coloured with the brand's purple, both set on the `expo-notifications` plugin in `app.json`; without them Android shows a plain circle. Changing either needs a new native build. While the app is open, the received listener shows the push the same way unless its room is on screen; a push both see within a minute is shown once.

## Reply, Mark read, Snooze and Mark as done

`src/notifications/pushActions.ts` registers two categories, neither of whose buttons opens the app. `message` has Reply (a text field) and Mark read. `reminder`, which `categoryOf` gives a push of kind `reminder` only, has Snooze and Mark as done. Snooze moves the reminder 5 minutes on and Mark as done marks it done, both with `PUT /messages/:messageId/saved` and the push's account's token, sending only the field they change. Neither marks the room read. One that fails, or whose account is locked or signed out since, says so in a notification, as a failed reply does. A locked account's notifications have no category, so they can't be answered from outside its lock, and an account locked after its notification came is refused when answered: a reply says to open Jalwa and unlock it, and one from an account signed out since says to sign in. `answerPushAction` handles all four, once for each account, message and button within a minute, as a snoozed reminder comes back as the same message. Mark as done on a message unsaved since saves nothing. It dismisses the notification first, as Android keeps a reply spinning until the app changes it. Reply then posts the message to `POST /rooms/:roomId/messages` with the push's account's token, read from the phone's stored accounts, and both post the receipt with `read: true` (`markPushRead`). From Android 15, a notification answered with Reply stays, showing the reply, until the person clears it. A reply that fails to send shows a notification saying it wasn't sent, with its text; a failed receipt after a sent reply only logs, so the person doesn't send it twice. `NotificationsProvider` hears the actions while the app is open or in the background, and on Android the background task hears them while the app is closed too. That task gets the notification's data as JSON, in `content.dataString`, which `pushDataOfRequest` reads, and starts without the app's screens, so `index.ts` also imports `react-native-get-random-values` first, for the reply's id.

## Not yet

- On iPhone, a button pressed while the app is closed, not just in the background, reaches no JavaScript, so nothing happens. A reminder snoozed or marked done that way stays overdue in the Reminders tab. Answering in a notification content extension would fix it.
- iPhone's path needs the team's APNs key on the backend for real pushes. On the Simulator, `xcrun simctl push` delivers a push and shows it, but doesn't run the extension, so the text and the badge need a real phone.

## Testing it

On Android, a local backend sends real pushes to the emulator when `FCM_SERVICE_ACCOUNT` is set to a Firebase service account's JSON, as in production. The emulator needs a Google Play system image. Stopping the app with `adb shell am kill com.jalwachat.android` while it is in the background leaves it as Android does once it is swiped away, so the background task starts it. A debug build fetches its code from Metro each time, so the task can take 20 seconds there.

`.maestro/notifications.yaml` signs in, answers the question, and checks the banner and the settings row. Other flows don't meet the question: in end-to-end runs it is asked only when the app is launched with `e2eAskNotifications`, which `signInWithEmail` passes when given `ASK_NOTIFICATIONS`. Pushes themselves are sent to the Simulator with `xcrun simctl push` and a payload like the backend's:

```json
{
  "aps": {
    "alert": { "title": "Jalwa", "body": "New message" },
    "thread-id": "<roomId>",
    "mutable-content": 1,
    "category": "message"
  },
  "userId": "<userId>",
  "roomId": "<roomId>",
  "messageId": "<messageId>",
  "kind": "message",
  "receipt": "<HMAC-SHA256 of push-receipt:<userId>:<messageId>, keyed by SECRET_KEY>"
}
```
