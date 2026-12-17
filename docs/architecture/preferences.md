---
title: Personal settings
sidebar_position: 10
---

# Personal settings

Each person keeps settings of their own on top of what admins arrange. Every table here is keyed by the person, so a device holds only its owner's rows, and together they cost PowerSync one bucket however many rows there are.

Each row's id comes from `makeKeyedId(table, userId, ...)`, so two devices writing the same setting offline write the same row. The later write wins, by the device's time capped at when the backend received it. A phone that was offline cannot undo a newer change from a tablet. Fields a change leaves out keep their value.

## Room preferences

`sync.room_preference` has one row per person per room.

| Column               | Meaning                                                          |
| -------------------- | ---------------------------------------------------------------- |
| `pinned`             | Shown above the rest of the room list.                           |
| `notification_level` | `all`, `mentions` or `none`. Empty follows the person's default. |
| `muted_until`        | No notifications until then.                                     |
| `hidden`             | Left off the room list.                                          |
| `marked_unread`      | Shown as unread until the person opens it.                       |
| `unread_from_seq`    | Marked unread from this message, so the room opens at it.        |

`PUT /rooms/:id/preference` changes them. The person must be able to read the room.

Marking one message unread sets `marked_unread` and `unread_from_seq`, and leaves the read cursor alone, so the sender's ticks still say it was read. `useReadSeqAtOpen` places the room's "New messages" line before that message, if it is earlier than the cursor, and opening the room clears both. Mark as read and Mark as unread on the whole room clear `unread_from_seq`.

## Account preferences

`sync.user_preference` has one row per person.

| Column                                 | Meaning                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `default_notification_level`           | What rooms with no level of their own use. Defaults to `all`.            |
| `digest`                               | `off` or `daily`, for the email of unread messages. Defaults to `daily`. |
| `quiet_hours_start`, `quiet_hours_end` | Local times as `HH:MM`, such as `22:00` and `07:00`.                     |
| `language`                             | A language tag such as `en-GB`.                                          |
| `quick_reactions`                      | Up to six emoji in the person's order. Empty uses the default row.       |
| `room_sort`                            | `recent` (default) or `name`, for the room list.                         |
| `saved_sort`                           | `newest` (default) or `oldest`, for the Saved tab.                       |
| `task_sort`                            | `due` (default) or `newest`, for the Tasks tab.                          |

`PUT /me/preference` changes them.

### List order

Each app orders its lists on the device, from the synced choice, so the order follows the person to their other devices. Settings offers the choices from `packages/client/src/listSortChoices.ts` on both apps. A value the app doesn't know falls back to the default, so a newer app can add orders. Each write sends the whole row, so a device that changes another setting before it has the new order sends back its older one, and the later write wins, as for every column here.

- **Rooms:** `roomListItemsOf` keeps the query's order (pinned, then the latest message) for `recent`. For `name` it sorts by name, case-blind with numbers in number order, and pinned rooms still first. Sections and filters keep that order.
- **Saved:** `selectSavedMessages` orders by when it was saved, either way. The Reminders tab always goes by reminder time.
- **Tasks:** `selectTasksAsked` and `selectTasksSent` keep open tasks first, then go by due date or by `created_at`, newest first.

## Saved messages

`sync.saved_message` holds messages a person saved, with an optional time to remind them. `PUT /messages/:id/saved` with `{ remindAt?, completedAt? }` saves one, and saving again changes what it sends; a field left out stays as it is, which a notification's Snooze and Mark as done rely on. `DELETE` unsaves it. A device marks a reminder done by setting `completed_at` in an upload, which keeps the message saved and stops the reminder. Setting the reminder again clears it.

## Hidden people

Anyone can hide another person. That person's name and messages show as "Hidden person" with a Show button, and nothing they post notifies or counts as unread for the person who hid them. They are not told, and admins cannot see it.

- `PUT /people/:userId/hidden` hides someone, and `DELETE` shows them again.
- Nobody can hide an admin of a workspace or a room they are in, so tasks and announcements still reach everyone. That answers `403` with the code `cannot_hide_admin`. Someone who becomes an admin shows again to people there who had hidden them.
- The rows are in `sync.hidden_person`. The backend reads the same rows to skip notifications.
