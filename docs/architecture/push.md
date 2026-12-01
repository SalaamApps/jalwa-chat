---
title: Push notifications
sidebar_position: 8.7
---

# Push notifications

The backend sends pushes itself, to Apple's push service (APNs) and to Firebase Cloud Messaging (FCM). There is no relay: someone hosting Jalwa builds their own app and gives their backend its push credentials.

## Devices

Each account signed in on an install of the app is a row in `app.device`, with the id the app made for it. It never syncs. The app calls this route when it opens, when its push token or notification permission changes, and every day it is used:

```http
PUT /devices/:deviceId
{ "installId": "...", "platform": "ios", "appVersion": "1.2.0", "timeZone": "Europe/London", "notificationsAllowed": true, "pushToken": "..." }
```

- The row is tied to the session that registered it. A device of a signed-out session gets no pushes, and the hourly clean-up removes it, as it does a device unseen for 90 days.
- A session is one install, so a new device id for the same session replaces its row.
- A phone can hold several accounts, such as a parent's and their children's. Each registers its own row with the install's push token and `installId`, which the app makes once per install. Registering a token that rows of another install have moves it off them, as after reinstalling without signing out, so the last person's pushes never reach the next. For that, the app keeps the install id where uninstalling wipes it, not in the iOS Keychain.
- An id another person's device already has answers `409`.
- The row is also the heartbeat member health reads: the app version, the permission and when it was last seen. The app also sends `firstSyncMs`, how long its first sync took, and `databaseBytes`, its database's size, so owners can see when admins' devices hold too much and [limit them](./sync.md#limiting-what-an-admins-device-holds).

## What is pushed

Posting a message adds a `push_message` job in the same transaction. The job works out who to push to:

1. People who have joined the room and can read the message, and in a support conversation every admin of the workspace, who answer it without joining. For a private reply in a task's thread, that is the person it is about, their main account, the task's sender and the room's reviewers. Otherwise it is whoever reads the room in full or reads the message's history period.
2. Not the author, anyone who has already read the message, or anyone who [hid](./safety.md) the author.
3. Each person's notification level for the room, or their default: `none` gets nothing, and `mentions` gets only messages that mention them, `@all` or `@important`.
4. A muted room, the person's quiet hours kept in each device's own time zone, and the workspace's quiet hours kept in the workspace's, hold a push back. `@important` comes through both, and on iPhone it is time-sensitive, so it breaks through focus modes.
5. Only devices of live sessions that allow notifications and have a token.

The push shows the room's name as its title and "Sender: text" as its body, with mentions shown as names, cut short at 180 characters. It carries the room and message ids, and the id of the person it is for, so a phone with several accounts opens the right one on a tap and counts each account's badge.

Pushes go out in batches of 500. A request to Apple that hangs is closed after 10 seconds. A token Apple or Google says is no longer valid is cleared from its device.

## Quiet hours

Each person sets their own quiet hours in `user_preference`, as `HH:MM` in their device's time zone. A workspace's admins can also set the workspace's, in the workspace's time zone, with `PUT /workspaces/:id/quiet-hours` and `{ "start": "21:00", "end": "07:00" }`, or both `null` to turn them off. Hours that cross midnight wrap. Both apply: a push goes out only when neither holds it back, unless the message is `@important`.

## Reminders

Reminders are jobs, never columns on a synced row. Each goes to the devices of the people it is for, by the rules above, and none breaks through quiet hours except a reminder someone set for themselves.

| Reminder               | When                                                    | To whom                                  |
| ---------------------- | ------------------------------------------------------- | ---------------------------------------- |
| `remind_important`     | 2 hours, then a day, after an `@important` message      | Whoever has not read it yet              |
| `remind_todo_due`      | A day before a task is due, or now when that has passed | The people it asks who have not answered |
| `remind_saved_message` | The time someone chose when saving a message            | Them, quiet hours or not                 |

A reminder whose time moved later adds itself again for the new time. One whose message, task or save is gone, closed or no longer `@important` does nothing. Someone in quiet hours when a round goes out misses that round.

## The email digest

Someone whose `digest` preference is `daily` gets an email each day, the first time the hourly job runs from 08:00 in their time zone, from their most recently used device or else their first workspace: how many messages they have not read in each room, up to 10 rooms, most first. It counts only messages they can read, and leaves out their own, deleted ones, thread replies, those of people they hid, and rooms whose notification level is `none`. Nothing unread means no email. The hourly `send_digests` job sends it once per local day, so a run that starts late still sends that day's.

## On the phone

- **iPhone**: the push asks for the notification service extension with `mutable-content`. The extension adds the push's room to its account's unread rooms, kept in a file the app shares with it, sets the number on the app icon from them, and hides the text of a locked account's push. Pushes from one room are grouped by `thread-id`. It also posts the delivery receipt.
- **Android**: the push is a data message at high priority, which wakes the app. The app counts the room the same way and shows the notification itself, with a locked account's text hidden, one notification for each room, and posts the delivery receipt.

## Delivery receipts and Mark read

A push for a message in a room, rather than a thread, carries the message's `seq` and a `receipt`: an HMAC of the person, the room and the `seq`, keyed by `SECRET_KEY` (`src/domains/push/pushReceipt.ts`). The phone posts them back to `POST /push/receipts` as soon as the push arrives, which moves that person's received cursor to the message while the phone is still asleep. The app's ticks count only reads (`tickOf`), so the received cursor alone doesn't change them. With `read: true`, from Mark read or Reply on the notification, it moves the read cursor too and, as Mark read in the app does, clears the room's marked-unread flag. The route takes no session, as the iPhone's extension can't read the app's session tokens; the receipt can only move that person's cursor in that room, up to that message, and someone removed from the room since is refused. Anyone holding a receipt can therefore mark that one message read, which is why it is limited to that message and that person. Received means everything up to that message, so ones a mute or quiet hours held back count as received too, as they're on the phone once it next syncs. Reminders carry no receipt, as their message has arrived already.

See [Notifications and the icon badge](mobile/notifications.md) for the app's side.

## Settings

| Variable              | What it is                                                      |
| --------------------- | --------------------------------------------------------------- |
| `APNS_KEY`            | The contents of the `.p8` key from your Apple developer account |
| `APNS_KEY_ID`         | The key's id                                                    |
| `APNS_TEAM_ID`        | Your Apple team id                                              |
| `APNS_BUNDLE_ID`      | The app's bundle id                                             |
| `APNS_SANDBOX`        | `true` to send to development builds                            |
| `FCM_SERVICE_ACCOUNT` | A Firebase service account's JSON key                           |

Without Apple's settings, iPhones get no pushes. Without the service account, Android phones get none. The backend runs either way and says so in its log when it starts.
