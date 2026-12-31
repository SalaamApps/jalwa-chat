---
title: Messages
sidebar_position: 7
---

# Messages

A message is only what a person wrote. Lines such as "Jane joined", files, polls, tasks and pins have tables of their own, so every write to a message means one thing: posting it, editing it or deleting it.

## Ids and order

The device makes a message's id, so the row it writes is the row that syncs back, and a reply can point at a message before it has synced.

Order comes from `seq`, a number per room that the backend assigns. Posting a message locks the room's row and takes `app.room.last_seq + 1`, so two messages never share a number and there are no gaps. Room events share the same counter, so the room screen merges messages and events in one order, and a read cursor compares one number.

The backend also sets:

| Column              | Value                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `created_at`        | When the backend received the message.                                                                                         |
| `client_created_at` | When the device says it was written, counted as no later than `created_at`, since a device clock can be wrong.                 |
| `week`              | The Monday of the week the backend received it. A later stream can limit a device to recent weeks with no rewrite of old rows. |

## Posting

`postMessage` checks, in order:

1. If a message with this id exists and is the author's own in this room, it returns that row. Posting the same message twice posts it once, even when both arrive at the same moment. If someone else's message has the id, it refuses with `id_conflict`.
2. The person may post in the room. In a broadcast room, where `post_permission` is `admins`, only the room's admins and the workspace's admins may.
3. A reply or thread reply names a message in the same room. A thread reply names a root message, not another reply. Otherwise it refuses with `parent_missing`.

The permission check runs again after the room's lock is taken, on what is true then. A post that waited for the lock while its author was taken out of the room is refused.

A workspace admin who posts in a room they have not joined is added to it with the source `posted`, so a member row carries their name like anyone's. That writes no "joined" line.

## Editing

Only the author may edit, while they may still post in the room. The edit carries `editBaseAt`, the `edited_at` of the version it changed, or `null` for the original.

- If the message has moved on since that version, the edit is refused with `edited_elsewhere` and the newer text stays. An edit made offline never undoes a newer one.
- `edited_at` is the device's own time for the edit, stored as sent. It names the version the edit made, and nothing is ordered by it. A replay of the same edit finds its own `edited_at` and counts as applied, even if the device clock was ahead or the word list changed in between. A replay that arrives after a newer edit is refused with `edited_elsewhere`.
- The text before the edit goes to `app.message_revision`, the archive admins can read.

## Deleting

Deleting keeps the row and blanks its text, so what it said leaves every device, and its replies still point at a row. The archive keeps what it said.

- The author may delete their own message, even after leaving the room.
- The room's admins and the workspace's admins may delete anyone's.
- The audit log records each delete, as `message.delete` by the author and `message.delete_any` by an admin.
- `deleted_by_user_id` syncs who deleted it, and its line names them when they weren't its author (`deletedLineOf`), so an admin's deletion is never mistaken for the author's. Messages deleted before the column took it from the archive.
- Deleting twice changes nothing.

A message in a room with auto-delete is removed outright once its time passes, after it is archived. See [Auto-delete](./rooms-and-membership.md#auto-delete-and-rooms-that-delete-themselves).

## Mentions

A message's text names people with tokens the app shows as names:

| Token          | Means                                                | Who may use it                                                  |
| -------------- | ---------------------------------------------------- | --------------------------------------------------------------- |
| `<@userId>`    | That person                                          | Anyone                                                          |
| `<!all>`       | Everyone who can read the message                    | `message.mention_all`: room admins, workspace admins and owners |
| `<!important>` | Everyone, with reminders for whoever has not read it | `message.mention_all`                                           |

`findMentions` and `neutraliseGroupMentions` in `@jalwa/shared/mentions` read them, on the device and the backend alike.

- From someone who may not use them, `<!all>` and `<!important>` are rewritten to the text `@all` and `@important` before the row is written, as the word filter rewrites a blocked word.
- Posting and editing record who a message mentions in `app.mention`, for pushes and reminders. It never syncs: the device counts mentions from the text of the messages it holds. Everyone is one row with no person. A person is recorded only while they are in the room, and never for mentioning themselves.
- An edit records the mentions again, so one taken out stops counting. Deleting or removing a message deletes its mentions.
- A forwarded or reported copy mentions nobody: its group tokens become text and nothing is recorded.

### Acknowledging an important message

Anyone but its author can acknowledge an `<!important>` message outside a thread. It writes a row of `sync.message_acknowledgement`, keyed by the message and the person, from the device (`acknowledgeMessage` in `@jalwa/client/writes`), and the backend's `acknowledgeMessage` checks the message is important by its `app.mention` row. It is added once and never changed or removed, except with its message. It syncs in the same buckets as pins. The bubble shows an Acknowledge button, then "You acknowledged this"; the author's shows "3 of 12 acknowledged" out of the room's other members, which opens Message info with an Acknowledged section above "Read, not acknowledged" (`readListOf` in `@jalwa/client`). Reminders still go to whoever hasn't read it.

## Formatting

Formatting is written into the text, WhatsApp style, so it stays with the message and every device shows it the same way:

| Written                                       | Shows as        |
| --------------------------------------------- | --------------- |
| `*bold*`                                      | **bold**        |
| `_italic_`                                    | _italic_        |
| `~strike~`                                    | ~~strike~~      |
| `` `code` ``                                  | `code`          |
| Three backticks on the lines before and after | a block of code |
| `> ` at a line's start                        | a quote         |
| `- ` at a line's start                        | a bulleted item |
| `1. ` at a line's start                       | a numbered item |

- A marker counts only around text that starts and ends with something other than a space, with no letter or digit just outside it. So `snake_case` and `2*3*4` stay as written.
- Bare links are shown as links.
- A phone number is one starting with `+` or `0`, running through digits, spaces, hyphens and brackets to a digit, with 9 to 15 digits, so dates, times and amounts don't count. `formattedPiecesOf` gives its digits to dial, with its `+`. Tapping one on the phone offers Call, a text message, WhatsApp (only with a `+`, as WhatsApp needs the country code) and Copy (`PhoneSheet`); on the web, a menu has Call, WhatsApp and Copy (`PhoneLink`).
- A tag is `#` then letters, digits, `_`, or `-` between them, with at least one letter, matched ignoring case. It doesn't count straight after a letter, digit, `&` or `/`. So `#year-7` is a tag, and `#1`, `C#` and the `#` in a link are not. Tapping a tag searches the room for messages with it, on the device, so the backend stores nothing for tags. See [Search](mobile/search.md#hashtags).
- A list item's dash shows as a bullet, `•`, after any indent, but not inside code. `formattedPiecesOf` swaps it, and the text keeps the dash. A number stays as written. Writing one in the composer starts the next on a new line.
- Places that show plain text, such as a push, take the markers out with `stripFormatting` from `@jalwa/shared/formatting`. It leaves links, the inside of code and list dashes as written.

## The archive

`app.message_revision` keeps what edited, deleted and removed messages said, and which files they had, for the people who run the workspace. It never syncs.

| Route                                           | Who                                         | What it returns                                                                                                           |
| ----------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /workspaces/:id/archive?roomId=&beforeId=` | `archive.read`: workspace admins and owners | 100 entries, newest first, deleted rooms included. Each has the reason: `edited`, `deleted`, `expired` or `room_deleted`. |
| `GET /workspaces/:id/archive/files/:fileId`     | `archive.read`                              | A short-lived download URL for a file an archive entry of the workspace points at.                                        |
| `PATCH /organisations/:id`                      | `organisation.edit`: owners                 | Sets `archiveRetentionDays`, from 30 to 3650. 365 by default.                                                             |

Every hour, the `expire_archive` job removes entries older than their organisation's retention, and the files only they pointed at. See [Files](./files.md#deleting).

## Room events

`sync.room_event` holds lines such as "Jane joined" and "Jane left". The reconcile writes them when membership changes, in the same transaction and with the next seq. An admin added only because they posted gets no "joined" line. An app that meets an event type it does not know shows nothing for it.

## Routes

| Route                      | What it does                                                             |
| -------------------------- | ------------------------------------------------------------------------ |
| `POST /rooms/:id/messages` | Posts `{ id?, content, replyToMessageId?, threadId?, clientCreatedAt? }` |
| `GET /rooms/:id/messages`  | Reads a page, newest first. `?limit=50&beforeSeq=120`                    |
| `PATCH /messages/:id`      | Edits `{ content, editBaseAt, editedAt? }`                               |
| `DELETE /messages/:id`     | Deletes                                                                  |

The app reads messages from its own database and writes them through PowerSync uploads. These routes call the same actions, for clients without a local database.

## Reactions

A person has one reaction per message, and it can be any single emoji, including flags and skin tones.

- Its id is made from the message and the person with `makeKeyedId('message_reaction', messageId, userId)` from `@jalwa/shared/ids/makeKeyedId`, a UUIDv5. Two devices that react offline write the same row. The backend makes the id again and refuses a row whose id does not match, with `invalid_id`.
- The later reaction wins, by the device's time capped at when the backend received it. A phone that was offline cannot undo a newer reaction from a tablet.
- Reacting to a message that is gone is refused with `parent_missing`, and to a deleted one with `message_deleted`.
- Deleting a message removes its reactions. A reaction and a delete that arrive together never leave a reaction on the deleted message.
- Removing a reaction leaves nothing behind. A reaction set offline before the removal, and uploaded after it, comes back.

| Route                           | What it does                      |
| ------------------------------- | --------------------------------- |
| `PUT /messages/:id/reaction`    | Sets `{ emoji, reactedAt? }`      |
| `DELETE /messages/:id/reaction` | Removes the caller's own reaction |

## Ids made from a key

Some rows are one per person per thing: a reaction, a vote, a preference, a read cursor. Their ids come from `makeKeyedId(table, ...key)`, so two offline devices agree on the id and the second write is an update. The namespace in `makeKeyedId.ts` must never change, and a test fixes one id so a change fails the build.

## Polls

A poll belongs to a message, and a message has at most one. Its author adds it, in the same local transaction as the message.

- A poll has a question and 2 to 10 options, each with an id the device chooses and unique text. The question and options are censored like a message.
- `closes_at` is when the poll closes by itself. `closed_at` is when someone closed it. They are two columns, since each means one thing.
- A person has one vote per poll, which may pick several options if `allows_multiple` is set. Its id is `makeKeyedId('poll_vote', pollId, userId)`. The later vote wins.
- A vote cast before `closes_at` counts even if it arrives after, since it may have been cast offline. Once someone closes the poll, no vote counts, and a late one gets `poll_closed`.
- The poll's author, the room's admins and the workspace's admins may close it.

| Route                     | What it does                                                            |
| ------------------------- | ----------------------------------------------------------------------- |
| `POST /messages/:id/poll` | Adds `{ question, options: [{ id, text }], allowsMultiple, closesAt? }` |
| `PUT /polls/:id/vote`     | Votes `{ optionIds, votedAt? }`                                         |
| `DELETE /polls/:id/vote`  | Takes back the caller's vote while the poll is open                     |
| `POST /polls/:id/close`   | Closes it                                                               |

## Scheduled messages

A scheduled message is a row in `sync.scheduled_message`, synced to its author only, and a `send_scheduled_message` job due at its `send_at`, added together.

- The device writes it with `PUT`, changes its text or time with `PATCH`, and cancels it with `DELETE`.
- Its text is censored when it is scheduled, so the original is never stored.
- One that uploads after its time has passed goes out at once.
- When it falls due, the job posts it with the scheduled message's own id, as its author, and removes the row. Running twice posts it once. A message moved to a later time waits again.
- It goes out even if the organisation has become read-only, since its author wrote it while they could.
- If its author can no longer post in the room, nothing of the attempt is kept, and it becomes a rejected write with its text and the client id `scheduled`.

## Pins

A pin is a row of its own, so pinning never writes to the message. The room's admins and the workspace's admins may pin. A pin's id is `makeKeyedId('message_pin', messageId)`, so a message is pinned once however many devices pin it.

| Route                      | What it does |
| -------------------------- | ------------ |
| `PUT /messages/:id/pin`    | Pins         |
| `DELETE /messages/:id/pin` | Unpins       |

Deleting a message removes its poll, the poll's votes and its pin, and its task with everything about it. See [Tasks](./tasks.md).

## The audit log

The audit log records what changes or takes back something in a room, since the row no longer shows it afterwards. A message sent, a first reaction or a first vote is its own record, and is not logged again. Saved messages, reminders, preferences and read cursors are the person's own, and are never logged.

| Action                         | When                                                        |
| ------------------------------ | ----------------------------------------------------------- |
| `message.pin`, `message.unpin` | A message pinned or unpinned, once however often it is sent |
| `reaction.change`              | A reaction changed to another emoji, `from` and `to`        |
| `reaction.remove`              | A reaction taken off, with its `emoji`                      |
| `poll.change_vote`             | A vote changed, the option ids `from` and `to`              |
| `poll.retract_vote`            | A vote taken back, with its `optionIds`                     |
| `poll.close`                   | A poll closed by hand                                       |
| `scheduled_message.reschedule` | A scheduled message given a new time, `from` and `to`       |
| `scheduled_message.cancel`     | A scheduled message cancelled                               |
| `scheduled_message.reject`     | One the app could not send, with its `reasonCode`; no actor |

Tasks add their own; see [Tasks](./tasks.md#done-and-reviewed).

## Reading

`sync.read_cursor` records how far a person has read and received a room, one thread in it, or one person's private thread on a task, which the task's sender reads apart from everyone else's (`thread_user_id`). It is one table for all three, by seq.

- A cursor's id is `makeReadCursorId(userId, roomId, threadId, threadUserId)` from `@jalwa/shared/ids`: `makeKeyedId('read_cursor', userId, roomId, threadId ?? 'room')`, with `threadUserId` added for a private task thread, so the ids of other cursors never change.
- A cursor only moves forward. An update from a device that was offline cannot move it back.
- Received is never behind read, since reading a message means it was received.
- A position beyond the room's last message is held to it.
- A new member's cursor starts at the room's current seq, so a room read in full does not arrive with its whole history unread.

`PUT /rooms/:id/read-cursor` sets `{ readSeq, receivedSeq?, threadId? }`.

`sync.room_receipt` holds one row per active member of a room, with how far they have read and received it, for the ticks beside a message. `projectRoomReceipts` recomputes a room's receipts from the cursors and writes only rows that changed. A background job runs it for a room at most every few seconds, never once per cursor update, since everyone in the room downloads each change. Members of a broadcast room who cannot post there do not receive receipts, unless their role holds `message.view_info_any`.

Message info lists who reacted to a message, and who has read it and who hasn't, from the same receipts. Its author opens it on their own messages, and anyone whose role holds `message.view_info_any` (admins, managers and room admins to start with) on anyone's; only the author can nudge, as the backend's `nudgeAboutMessage` takes a nudge only about one's own message. The receipts reach nearly every reader anyway, so the permission decides what the apps offer, and adds receipts in broadcast rooms. People who have never signed in are listed apart and greyed out, from `sync.room_member.has_signed_in`. `createSession` sets `app.user.first_signed_in_at` on the first sign-in and marks the person's member rows, in each room's current period. `reconcileRoomMembers` copies it onto a new member's row.
