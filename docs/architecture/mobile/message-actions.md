---
title: The message focus view
sidebar_position: 28
---

# The message focus view

Holding a message opens `FocusOverlay` (`src/room/FocusOverlay.tsx`): the room blurs (`expo-blur`), the message lifts where it was, with the person's quick reactions above it and a menu of what they may do with it below. It moves only as far as needed for the menu to fit, and a message too tall for the screen scrolls inside. On a short screen, such as a phone on its side, the menu scrolls too. On Android the modal draws behind the status and navigation bars, so the message lifts where it was. On a wide screen it stays over the room's pane, as it is placed over the row it came from.

## The gestures on a message

`MessageGestures` (`src/room/MessageGestures.tsx`) holds a message's gestures, racing so only one happens, with the rules from [The room list, lists and gestures](room-list.md):

| Gesture                              | Does                                                                  |
| ------------------------------------ | --------------------------------------------------------------------- |
| Hold                                 | The focus view, after 400 ms, failing once the finger moves 10 points |
| Right-click                          | The focus view, at once, with a mouse or trackpad                     |
| Swipe right                          | Quotes it in the composer                                             |
| Swipe left, where the menu offers it | Message info                                                          |
| Double-tap                           | Reacts with the person's first quick reaction                         |

A right-click comes from `SecondaryClickView` (see [The room list, lists and gestures](room-list.md#right-click)). Swipes start after 15 points sideways, fail on movement up or down, give one haptic tap at 60 points where letting go acts, and ignore touches in the left 24 points so the iPhone's back swipe still works.

Screen readers hear each bubble as one element: who wrote it, the text without formatting, its files or poll, the time and, on the person's own, the ticks. Its actions are More, which opens the focus view in the middle of the screen, going to the message it quotes, opening its first link, and searching for each tag in it. Reactions and the reply count sit outside the bubble, so screen readers reach them on their own.

## The menu

`messageActionsOf` (`@jalwa/client/messageActionsOf`, tested in `packages/client/tests/messageActionsOf.test.ts`) gives only what the person may do with the message, and the phone puts an icon to each (`ICON_BY_ACTION` in `FocusOverlay.tsx`). The server checks each again.

| Action           | Shown when                                                                                                     | Does                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Reply            | They may post here (`message.post`, or in a broadcast room `message.post_in_broadcast`)                        | Quotes it in the composer                                                                                    |
| Copy             | It has text                                                                                                    | Copies it with names for mentions and no formatting                                                          |
| Edit             | Their own, with text, not a poll, task or forwarded copy, while they may still post here                       | Puts it in the composer to change (`editMessage`)                                                            |
| Save, Unsave     | It has no reminder                                                                                             | `saveMessage`, `unsaveMessage`                                                                               |
| Remind me        | Always, as Change reminder when it has one                                                                     | `DateTimeSheet`, then `saveMessage` with the time                                                            |
| Mark as unread   | Someone else's, outside a thread                                                                               | `updateRoomPreference` with `unreadFromSeq`, then back to the list                                           |
| Make a task      | The person may send tasks here (`todo.create`), and it is not a poll, a task or in a thread                    | `TaskSheet` with `quoting`, which posts a task replying to it                                                |
| Forward          | The room allows forwarding, and it isn't a poll or task                                                        | `ForwardSheet`: up to five rooms, `POST /messages/forward`                                                   |
| Select           | As Forward, outside a thread                                                                                   | Starts picking messages, with this one picked                                                                |
| Pin, Unpin       | `message.pin`                                                                                                  | `setPinned`                                                                                                  |
| Message info     | Any, but in a broadcast room they can't post in, only their own                                                | `MessageInfoSheet`: who reacted, who has read it, who hasn't, who never signed in; only the author can nudge |
| Report to admins | Someone else's                                                                                                 | `ReportSheet`, with an optional note, `POST /messages/:id/report`                                            |
| Hide this person | Someone else's, who doesn't run the room or workspace                                                          | Asks first, then `setHidden`                                                                                 |
| Delete           | Their own while the organisation isn't read-only (`message.delete_own`), or anyone's with `message.delete_any` | Asks first, then `deleteMessage`                                                                             |

Reply in thread and Remind me join with the steps that build threads and the date and time sheet.

## Selecting several

Select swaps the room's header for `SelectionBar`: how many are picked, a close button and Forward. Each row gets a circle, and tapping a row picks it or lets it go; its gestures and what's inside the bubble wait until picking ends. Only messages that could be forwarded on their own, and have reached the server, get a circle. Forward opens `ForwardSheet` with them oldest first, whatever order they were picked in, and picking ends once they're sent. Android's back button, or the close button, ends it without forwarding.

Editing sets aside what the person was writing and puts it back after, however editing ends: Save, ✕, or choosing Reply or Edit on another message. A refused edit, such as one made after the message changed elsewhere, shows under the room's messages as "Your change wasn't saved" with the reason, Copy and Delete (`editsNotSavedOf`). Try again would be refused the same way. The edit goes with the version it changes (`editBaseAt`), so one made elsewhere since is refused rather than lost. Mentions keep pointing at the same people, even where two share a name.

## Reactions

The quick reactions are the person's own (`usePreferences().quickReactions`), or the app's. The + opens `EmojiPicker` (`src/components/EmojiPicker.tsx`) in place of the menu: every emoji by group from `unicode-emoji-json`, with a search by name. `emojiRowsOf` leaves out emoji newer than Emoji 15.0, which iOS 16.4 can't draw. A person has one reaction per message: a new one replaces theirs, and choosing theirs again takes it away.

## Testing it

`.maestro/focus.yaml` holds Adam's message in Whole school as Tom: a quick reaction, an emoji from the picker in its place, save and unsave, report and forward. Then it writes a message of Tom's own, edits it, opens Message info, selects it with Adam's to forward both, and deletes it. Last, it marks Adam's message unread and checks the room opens at it.
