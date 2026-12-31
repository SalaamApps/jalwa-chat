---
title: Reading a room
sidebar_position: 26
---

# Reading a room

`RoomScreen` (`src/room/RoomScreen.tsx`) shows a room's messages for reading. On a phone it is the `room/[roomId]` route, pushed over the tabs; on a wide screen it fills the pane beside the list (see [Structure and navigation](navigation.md)). Writing, the message focus view, threads, polls and tasks, photos and files, and voice notes each have their own page: [Composer](composer.md), [Message actions](message-actions.md), [Threads](threads.md), [Polls and tasks](polls-and-tasks.md), [Photos and files](files.md) and [Voice notes](voice-notes.md). Tapping the room's name in the header opens its [details](room-details.md). The name takes up to two lines, so a long one, such as a class and its year, isn't cut short; the web header keeps one line and shows the whole name on hover.

## Where the data comes from

| What                                           | From                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| The room and its members                       | `useRoomAndMembers`                                                    |
| Messages and events, a page at a time          | `useRoomMessages`, with `loadOlder` when the list reaches the top      |
| Files, reactions, polls, tasks, pins, forwards | `useRoomExtras`, read once for the room and looked up by message       |
| Where the person had read to                   | `useReadCursor`, kept from when the room opened                        |
| Moving the read cursor while reading           | `useMarkRead`, up to the newest message once the room opens            |
| Who has read the person's messages             | `useReadReceipts`, which subscribes to `room_receipts` while it's open |
| Names and people labels                        | `usePeopleNames`, `useLabels`                                          |

An admin whose devices don't hold every room asks the server for this one when they open it (`POST /rooms/:id/open`), as the web app does.

## The timeline

`timelineOf` (`@jalwa/client/timelineOf`, tested in `packages/client/tests/timelineOf.test.ts`) turns messages and events into the list's rows, in seq order:

- A line for each new day: Today, Yesterday, the weekday within a week, then the date.
- A **New messages** line before the first message from someone else after the read cursor the room opened with. The room opens there, or at the newest message when nothing is new. The cursor is kept from the opening, so the line stays put while reading moves the cursor on.
- Each message marked as the first or last of a run: the same author, a minute or less apart, with nothing between. The first shows the author's name and up to two people labels; the last shows their avatar. Tapping either, or the bubble's "About" screen reader action, opens `PersonSheet`: their title, labels, role and when they joined (`joined_at`). Those with `member.list` also get when a phone of theirs last opened Jalwa (`seenCheckOf`, from the same devices request as their status page) and **See their status**; members don't see each other's, for privacy.
- Messages still on their way have no seq and come last.

Opening a room marks it read up to its newest message, as WhatsApp does, so the room list's count goes and the senders' ticks move on. It only does so, and only holds back the room's pushes and takes Android's back button (`useBackButton`), while its screen is the one showing. A room under another screen stays mounted, and what arrives there isn't read yet. The New messages line still shows where the person had got to.

The list is Legend List with `alignItemsAtEnd` and `maintainScrollAtEnd`, so new messages keep the newest in view, and `maintainVisibleContentPosition`, so older pages load above without moving what is on screen. Legend List caches each row by its item, so the screen passes what else rows draw from (reactions, receipts, names, the highlight) as `extraData`, or a reaction would not show until a message arrived. Once the person scrolls more than 600 points above the newest message (`SHOW_NEWEST_PX`, as on the web), a round arrow at the bottom right of the list (`room-jump-newest`) scrolls back to the end.

## A message

`MessageBubble` (`src/room/MessageBubble.tsx`) draws, as chosen in the plan's decided design:

- The text, through `MessageText`: WhatsApp-style formatting from `formattedPiecesOf` in `@jalwa/shared/formatting`, the same rules `stripFormatting` follows, and mentions as names. Links open in the browser. A phone number opens `PhoneSheet`, which the room hosts, and the bubble's screen reader actions include one for each number. The text can't be selected, as a long-press there would start selecting it under the message's menu; Copy takes the whole text. The admins' archive lets its text be selected (`isSelectable`), as it has no menu.
- An `@important` message has an Important label and an outline, so readers know a reminder follows.
- Forwarded from, a quoted reply that jumps to the original, edited, and deleted messages.
- A message from someone the person hid, folded as "Hidden person · Show".
- Reactions under the bubble. Tapping one adds the person's own, replacing any other, or takes it away; holding one shows who reacted (`ReactionsSheet`).
- How many replies its thread has.
- Ticks on the person's own messages (`tickOf`): a clock, with the bubble grey and dashed on both apps while on its way (`isAccent`: what's inside takes the colours of anyone else's message, so its text keeps its contrast, where fading it fell short of WCAG AA), one tick once the server has it, two faint ones once it has reached everyone else's device, two once someone has read it, and two filled once everyone else has. Reached means each member's received position, from the room's receipts (`receiptSeqsOf`), is at the message, with reading counting as received. Message info (`readListOf`) splits who hasn't read it into Delivered, not read yet, and Not delivered yet. See [Delivered](../push.md#the-text-receipts-and-mark-read) for how a received position moves. Someone who joined after the message never reads up to it, so it stays at two ticks.

## Around the messages

- **The header** has back (on a phone), the room's avatar and name, how many members it has, and a button that [searches](search.md) the room. A broadcast room says only admins post.
- **The pinned bar** under the header shows one pinned message. Tapping it jumps there and moves on to the next.
- **Notes** at the top say when messages delete themselves after a time, or the room is deleted on a day.
- **The mentions chip** above the bottom says how many unread messages mention the person, and steps through them.

A jumped-to message is outlined for a moment. One older than the pages shown brings in pages until it is among them, then the list goes to it.

## Testing it

`.maestro/room.yaml` opens 7B Science as Mo, checks the room opens at the new messages, uses the mentions chip and the pinned bar, adds a reaction and takes it back, and checks the room is read afterwards.

`.maestro/person.yaml` signs in as Adam, opens Tara's details from her avatar in Staff room, and follows **See their status** to her page.
