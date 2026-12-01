---
title: Threads
sidebar_position: 30
---

# Threads

A thread is the replies under one message, kept out of the room's own timeline. `ThreadView` (`src/room/ThreadView.tsx`) shows one: the message it hangs off, a line with how many replies it has, then the replies in runs with day lines, and its own composer.

## Opening one

- Tapping "3 replies" under a message.
- Reply in thread, in a message's focus view. Not on a poll or task: a task's thread is private to each person it asks, and comes with the tasks step.

A thread opens over the room in `RoomScreen`, on a phone and beside the list alike, rather than as a route of its own, so both layouts work the same. Back, or Android's back button (`BackHandler`), returns to the room, at the message the thread is on: the room's list draws again when the thread closes, so it jumps there rather than opening at its newest messages. Opening a thread leaves any quote or edit in the room's composer behind. Messages in a thread use the room's `renderMessage`, so they have the same gestures and focus view, without Reply (quoting is the room's) or Reply in thread.

## Reading and writing

- `useThreadMessages` gives the root and its replies, `threadUserId` naming whose private task thread it is, or null for one everyone reads.
- `useMarkRead` with the thread's id moves its own read cursor, so the room's unread count never includes thread replies.
- The thread's composer is the room's `Composer` with `thread` set: posts go with `threadId` (and `threadUserId` in a task thread), its draft is kept under its own key so the room list never shows it, and a task's private thread sends no typing and can't schedule.
- Ticks in a thread show only that a reply went: receipts say how far people have read the room, not each thread.

## On the room list

`selectRoomList` counts `new_thread_replies`: replies from others, after the person's read cursor for that thread, in threads they started or replied in, leaving out deleted messages and hidden people. It finds the threads the person wrote in once for each room. Replies in private task threads are left out until the tasks step opens them. The room's row says "2 new replies" under its preview.

## Testing it

`.maestro/thread.yaml` opens Sam's question in 7B Science as Tara from its reply count, replies, and starts a thread from another message's menu. `packages/client/tests/queries.test.ts` tests the count.
