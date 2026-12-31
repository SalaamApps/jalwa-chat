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

### Problems a phone reports

```http
POST /devices/:deviceId/problems
{ "problems": [{ "kind": "sync", "message": "Error: Unauthorized", "appVersion": "1.2.0", "occurredAt": "2026-12-18T09:00:00Z" }] }
```

The app keeps what went wrong, in `src/problems/problemReports.ts`, and sends it after registering, so an admin can see why someone may miss messages. There are three kinds (`DeviceProblemKind` in `@jalwa/shared/devices`):

- `crash`: the error the app went down with. The global error handler writes it to the keychain synchronously, as a file write can't finish before the app closes, and the next launch sends it to every account on the phone.
- `sync`: a PowerSync download or upload error, for one account, leaving out those whose words say the phone is offline (`reportSyncProblems`).
- `push_token`: the phone couldn't get its APNs or FCM token.

The message leaves out addresses, quoted text, ids and long numbers, which could be someone's data or a secret, as admins read it. Each problem carries the version it happened in, as a crash is sent after a restart that may follow an update. The same problem again within the hour is left out, as a failing sync reports on every retry. A problem stays on the phone until every account it is for has it, waiting for an account with no device row yet, and goes when its account leaves the phone. Only the session the device row belongs to may report (`404` otherwise), at most 20 at once and 30 times an hour, with messages cut to 300 characters and times never ahead of now. A problem sent again, with the same time and kind, is kept once. `app.device_problem` keeps the newest 20 for each device, and they go with the device row. `GET /workspaces/:id/members/:userId/devices` gives each device's newest five from the last 7 days, and the person's checklist turns orange with **No problems in the app** while there are any.

## What is pushed

Posting a message adds a `push_message` job in the same transaction. The job works out who to push to:

1. People who have joined the room and can read the message, and in a support conversation the workspace's admins, who answer it without joining, except those whose [support pushes are off](./support.md#support-conversations) and whom it doesn't mention by name. For a private reply in a task's thread, that is the person it is about, their main account, the task's sender and the room's reviewers. Otherwise it is whoever reads the room in full or reads the message's history period.
2. Not the author, anyone who has already read the message, or anyone who [hid](./safety.md) the author.
3. Each person's notification level for the room, or their default: `none` gets nothing, and `mentions` gets only messages that mention them, `@all` or `@important`.
4. A muted room, the person's quiet hours kept in each device's own time zone, and the workspace's quiet hours kept in the workspace's, hold a push back. `@important` comes through both, and on iPhone it is time-sensitive, so it breaks through focus modes.
5. Only devices of live sessions that allow notifications and have a token.

The push carries the room and message ids, the id of the person it is for, so a phone with several accounts opens the right one on a tap and counts each account's badge, its `kind` (`message`, `reminder` for one the person set, `important` for a nudge about an `@important` message, `due` or `overdue` for a task, `event` for an event's reminder, `vote` for a poll that asks the person to vote, `nudge` for [a nudge](#nudges)) and a [receipt](#the-text-receipts-and-mark-read). It carries no names and no text, so Apple and Google never hold them: Apple's developer agreement also asks for no confidential personal information in pushes. The phone fetches the text instead. Until it has, or if it can't, the notification says "Jalwa" and "New message", or "Reminder" (`fallbackPushTextOf` in `@jalwa/shared/pushes`).

Pushes go out in batches of 500. A request to Apple that hangs is closed after 10 seconds. A token Apple or Google says is no longer valid is cleared from its device.

## Quiet hours

Each person sets their own quiet hours in `user_preference`, as `HH:MM` in their device's time zone. A workspace's admins can also set the workspace's, in the workspace's time zone, with `PUT /workspaces/:id/quiet-hours` and `{ "start": "21:00", "end": "07:00" }`, or both `null` to turn them off. A new workspace starts with 22:00 until 07:00. Hours that cross midnight wrap. Both apply: a push goes out only when neither holds it back, unless the message is `@important`.

## Reminders

Reminders are jobs, never columns on a synced row. Each goes to the devices of the people it is for, by the rules above, and none breaks through quiet hours except a reminder someone set for themselves.

| Reminder                | When                                                                           | To whom                                  |
| ----------------------- | ------------------------------------------------------------------------------ | ---------------------------------------- |
| `remind_important`      | 2 hours, then a day, after an `@important` message                             | Whoever has not read it yet              |
| `remind_todo_due`       | A day before a task is due, then every 12 hours once it is overdue, for a week | The people it asks who have not answered |
| `remind_saved_message`  | The time someone chose when saving a message                                   | Them, quiet hours or not                 |
| `remind_calendar_event` | The times the sender chose before an [event](events.md) starts                 | The room, or those its messages notify   |
| `remind_poll_vote`      | A day and 2 hours before a [poll that asks](polls.md) closes, or a day after   | Those it asks who have not voted         |
| `nudge`                 | At once, when someone [nudges](#nudges) another person                         | The person nudged, outside quiet hours   |

A reminder whose time moved later adds itself again for the new time. One whose message, task or save is gone, closed or no longer `@important` does nothing. Someone in quiet hours when a round goes out misses that round.

## The email digest

Someone whose `digest` preference is `daily` gets an email each day, the first time the hourly job runs from 08:00 in their time zone, from their most recently used device or else their first workspace: how many messages they have not read in each room, up to 10 rooms, most first. It counts only messages they can read, and leaves out their own, deleted ones, thread replies, those of people they hid, and rooms whose notification level is `none`. It goes to their email, or for a managed account to the address it added for it ([An email for the digest](authentication.md#an-email-for-the-digest)). Nothing unread means no email. The hourly `send_digests` job sends it once per local day, so a run that starts late still sends that day's.

## On the phone

- **iPhone**: the push asks for the notification service extension with `mutable-content`. The extension adds the push's room to its account's unread rooms, kept in a file the app shares with it, sets the number on the app icon from them, and fetches the text, which it doesn't show for a locked account. Pushes from one room are grouped by `thread-id`.
- **Android**: the push is a data message at high priority, which wakes the app. The app counts the room the same way, fetches the text and shows the notification itself, with a locked account's text hidden, one notification for each account's room. Meanwhile it syncs the account until the message is on the phone, so opening the notification shows it at once, as [Data on the phone](./mobile/data.md#staying-connected) describes.

## The text, receipts and Mark read

Every push carries a `receipt`: an HMAC of the person and the message, keyed by `SECRET_KEY` (`src/domains/push/pushReceipt.ts`). The phone posts it as soon as the push arrives:

```http
POST /push/receipts
{ "userId": "...", "installId": "...", "messageId": "...", "kind": "message", "receipt": "..." }
```

`receivePush` answers with the `title` and `body` to show: the room's name, after "Reminder: ", "Due tomorrow: ", "Overdue: ", "Coming up: ", "Please vote: " or "Nudge: " for those kinds, and "Sender: text" as it is now, with mentions shown as names, cut short at 1,000 characters, so a long announcement shows in full when the notification is opened out. Android shows it with its big text style (expo-notifications sets it on every notification), and iPhone when the notification is pressed. It answers `204` for a message deleted since, or one the person can no longer read. Someone removed from the room is refused.

For a message in a room, rather than a thread, it also moves the person's received cursor to the message while the phone is still asleep. The sender's ticks show it as delivered once everyone has it (`tickOf`), and Message info lists the person under Delivered. Received means everything up to that message, so ones a mute or quiet hours held back count as received too, as they're on the phone once it next syncs.

While the app runs, on the phone or the web, `useMarkReceived` does the same from what has synced: `selectUnreceivedRooms` finds rooms whose newest message on the device is past the person's received position, and `markReceived` moves it there in one local transaction, which uploads as read cursor changes. It waits 3 to 6 seconds from the first new message, at random so a big room's devices don't all send at once, and takes everything that came meanwhile, so a busy room sends one position every few seconds rather than one per message. A room with no cursor on the device yet is left out. `setReadCursor` queues the room's receipts update only when a cursor moved, so a phone whose push and app both say a message arrived costs one. A muted room, a computer or a phone with notifications off gets no pushes, so this is how its messages count as delivered. A phone that got a push already has the position from the server, so it uploads nothing more.

With `read: true`, from Mark read or Reply on the notification, it moves the read cursor too and, as Mark read in the app does, clears the room's marked-unread flag, and answers `204`. This works on reminders as well.

The route takes no session, as the iPhone's extension can't read the app's session tokens. It needs two things instead. The receipt limits it to one message and one person: it answers that message's text while they can still read it, and moves only their cursor, up to that message. The `installId`, which the app made and registered with its [device](#devices), must be of an install the person is still signed in on. It never goes in a push, so Apple and Google, who carry the receipts, can't use them.

Every phone in a room posts at about the same time, and each cursor move waits for the room's one `project_room_receipts` job, so the text is read before that transaction rather than in it, and the transaction doesn't wait for the disk (`synchronous_commit = off`) unless the push is marked read. Waiting, on a server whose disk took 3 ms or more to save, 742 of 2,000 receipts posted at once failed; without it, all were answered within about 1.2 seconds. A crash can lose the last moment's delivered ticks, which reading the message or the room's next push makes good.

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

## Nudges

`POST /messages/:id/nudges` with `{ "userId": "..." }` asks someone for their attention on a message, like the nudge of old desktop messengers. `nudgeAboutMessage` allows it only about the actor's own message, in a room they may post in, to someone else who can read it, hasn't read it yet and hasn't hidden its author (`canBeNudged`), and refuses anything else with `404`, so a sender can't tell they were hidden. One nudge to the same person every 10 minutes and 30 an hour from anyone (`NUDGES_PER_PERSON` and `NUDGES_PER_SENDER`), answered with `429` past that. Each goes in the activity log as `message.nudge`, so it can't be used to pester anyone unseen. The limits are counted in the same transaction as the job, so a refused nudge counts for nothing. The `nudge` job pushes it with the `nudge` kind, outside the person's quiet hours, and checks `canBeNudged` again, so a message deleted or read since sends nothing.

The phone gives a nudge its own vibration, three short buzzes and a long one (`NUDGE_VIBRATION_MS`). Android sets a notification's vibration by its channel, so nudges show on their own Nudges channel. An iPhone push can't carry a vibration, so there it buzzes the standard way unless the app is open, when it plays the pattern itself, as Android does for a room on screen, which shows no notification. Message info offers Nudge beside everyone who hasn't read the message, on the phone and the web.
