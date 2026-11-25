---
title: Writing in a room
sidebar_position: 27
---

# Writing in a room

`Composer` (`src/room/Composer.tsx`) is the bar at the bottom of a room. This step has the message field, Send, @ mentions, quoting, drafts and typing. The emoji picker, attachments, the camera, voice notes and scheduling come in later steps, each adding its own button.

## Sending

Send writes the message on the phone with `postMessage` from `@jalwa/client`, so it shows straight away, with a clock until the server has it. `toMessageContent` turns each `@Name` of a room member into a `<@id>` token, and `@all` and `@important` into theirs. A quoted message goes as `replyToMessageId`.

In a broadcast room, someone who may not post (`message.post_in_broadcast`) sees "Only admins can post here." in place of the field. Elsewhere it needs `message.post`. The server checks both again.

## @ mentions

`mentionQueryOf` (`src/room/mentionQuery.ts`) finds the name being typed after an @ before the cursor; an @ inside a word, as in an email address, starts none. The composer lists the room's people whose names have a word starting with it, and admins (`message.mention_all`) also get @all and @important. Picking one replaces what was typed with `@Name ` (`insertMention`). The field keeps its own cursor, and the composer moves it only after inserting a name, as setting it on every keystroke makes it jump on iPhone.

## Quoting

Swiping a message right quotes it (`SwipeToQuote`, `src/room/SwipeToQuote.tsx`), with the gesture rules from [The room list, lists and gestures](room-list.md): it starts after 15 points to the right, fails on movement left or up and down, ignores touches in the left 24 points so the iPhone's back swipe still works, and gives one haptic tap at 60 points, where letting go quotes. The quoted message shows above the field with ✕ to stop quoting.

## Drafts

What the person writes is kept in the `draft` table, a PowerSync local-only table in `@jalwa/client`'s schema that never uploads. The composer saves it with `saveDraft` 400 ms after typing stops, reads it back with `useDraft` when the room opens, and deletes it once the message is sent. The room list shows "Draft:" in red with the text, from `selectRoomList`.

## Typing

`TypingProvider` (`src/typing/TypingContext.tsx`) keeps one WebSocket to the backend's `/typing` hub for the signed-in account, signing in with the session token in the first message, as [Typing indicators](../typing.md) describes. It reconnects 3 seconds after the socket closes, unless the server refused the token. The composer says the person is typing at most every 3 seconds. Someone typing shows for 5 seconds after their last event: in the room's header, in the accent colour, and in place of the last message on the room list.

## Refused messages

When the server refuses a message, PowerSync rolls the row back, and a `write_rejection` row arrives holding what was sent. `notSentOf` (`src/room/notSentOf.ts`) picks out refused new messages. The room shows each at the bottom in a red-edged bubble with the reason, and Copy, Try again (which writes it again as a new message) and Delete (which dismisses the rejection). The room list says "Not sent" in red before the room's preview.

## The keyboard

The room is a `KeyboardAvoidingView` with padding on iPhone. Android shrinks the window for the keyboard by itself.

## Testing it

`.maestro/compose.yaml` mentions Sam by typing @Sa, sends, quotes the message by swiping it, and checks a draft shows on the room list and comes back in the field. `tests/mentionQuery.test.ts` and `tests/notSentOf.test.ts` test the logic, and `packages/client/tests/writes.test.ts` the drafts.
