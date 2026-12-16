---
title: Writing in a room
sidebar_position: 27
---

# Writing in a room

`Composer` (`src/room/Composer.tsx`) is the bar at the bottom of a room. It has the message field, Send, @ mentions, # tags, quoting, drafts and typing. A smiley at the end of the field opens `EmojiPicker` in a sheet, the one reactions use, whose emoji goes in at the cursor; `emojiRowsOf` in `@jalwa/client` groups and searches the emoji for both apps. After the field come the paperclip, which opens the attachment sheet, and the camera, which gives way to Send once there's text; see [Photos and files](files.md). While the field is empty, the microphone takes Send's place; see [Voice notes](voice-notes.md).

## Sending

Send writes the message on the phone with `postMessage` from `@jalwa/client`, so it shows straight away, with a clock until the server has it. `toMessageContent` turns each `@Name` of a room member into a `<@id>` token, and `@all` and `@important` into theirs. An @ counts only at the start or after a space, so an email address such as `bob@all.com` mentions nobody. A quoted message goes as `replyToMessageId`.

In a broadcast room, someone who may not post (`message.post_in_broadcast`) sees "Only admins can post here." in place of the field. Elsewhere it needs `message.post`. The server checks both again.

## @ mentions

`mentionQueryOf` (`@jalwa/client/mentionQuery`) finds the name being typed after an @ before the cursor; an @ inside a word, as in an email address, starts none. The composer lists the room's people whose names have a word starting with it, and admins (`message.mention_all`) also get @all and @important. Picking one replaces what was typed with `@Name ` (`insertMention`). Where two members share a name, only the one picked counts (`mentionablePeopleOf`), and the name typed by hand mentions nobody rather than the wrong person. The field keeps its own cursor, and the composer moves it only after inserting a name, as setting it on every keystroke makes it jump on iPhone.

## # tags

`hashtagQueryOf` (`@jalwa/client/hashtagQuery`) finds the tag being typed after a # before the cursor, from a # at the start or after a space, so `C#` starts none. `useTagSuggestions` (`@jalwa/hooks`) offers the tags used anywhere in the workspace that start with it, ignoring case, the most recently used first, as last written. They come from the workspace's newest 200 messages with a `#` (`selectTaggedMessages`), read once while a tag is typed rather than on every letter, and `tagsSuggestedFrom` (both in `@jalwa/client`) picks out the ones that fit. Messages of hidden people are left out. They show in the same list as names. Picking one replaces the tag around the cursor with the whole one and a space, or no space before punctuation (`insertHashtag`). A tag used only in older messages comes back once someone uses it again.

## Lists

A new line after a list item, `- ` or a number then `. `, starts the next one, with the same indent and the next number. A new line after an empty item ends the list, taking its marker away. `continueListOf` (`@jalwa/client/continueListOf`) works this out from the text before and after, and the cursor, as a new line just before or after another gives the same text. The composer reads the cursor before the field moves it, as the selection changes after the text. Messages show a list item's dash as a bullet (`formattedPiecesOf`).

## Quoting

Swiping a message right quotes it (`SwipeToQuote`, `src/room/SwipeToQuote.tsx`), with the gesture rules from [The room list, lists and gestures](room-list.md): it starts after 15 points to the right, fails on movement left or up and down, ignores touches in the left 24 points so the iPhone's back swipe still works, and gives one haptic tap at 60 points, where letting go quotes. The quoted message shows above the field with ✕ to stop quoting. Screen readers will quote from the message's long-press menu, which comes with the next step.

## Drafts

What the person starts is kept in the `draft` table, a PowerSync local-only table in `@jalwa/client`'s schema that never uploads, one row for each room and thread (`draftKeyOf`). Besides the text, it keeps the app's JSON for three things, each null for none (`src/room/composerDraft.ts` reads them back, taking none from JSON it can't read):

- **The quoted message** (`quote`), which `RoomScreen` keeps as it changes and puts back when the room opens. Threads quote nothing.
- **Picked photos and files** (`files`), with the send screen's caption and HD, which `RoomScreen` keeps 400 ms after a change until they're sent or the screen is closed. They stay where they were picked from, such as the photo library or the cache, and any no longer there are left out when they come back. Back in the room they show above the field as "2 photos and files waiting to send", which opens the send screen.
- **A voice note** (`voice`), from the moment it starts recording; see [Voice notes](voice-notes.md#drafts).

`saveDraft` changes only what it's given, so the text saving never loses a voice note, and deletes the row once nothing is left. The composer saves the text 400 ms after typing stops, reads it back with `useDraft` when the room opens, and clears it once the message is sent. Leaving the room, or another room opening in its place on a wide screen, saves what was typed since the last save. It writes only when the text changed, so opening a room writes nothing. The room list shows "Draft:" in red with the text, or else "Voice note" or the photos and files (`draftPreviewOf`), from `selectRoomList`.

## Typing

`TypingProvider` (`src/typing/TypingContext.tsx`) keeps one WebSocket to the backend's `/typing` hub for the signed-in account, signing in with the session token in the first message, as [Typing indicators](../typing.md) describes. It reconnects 3 seconds after the socket closes, waiting twice as long after each failure up to 30 seconds, unless the server refused the token. Coming back to the front starts a fresh socket, as one can die quietly in the background. Two contexts keep sending apart from who is typing (`useSendTyping`, `useTypingUserIds`), so the composer doesn't redraw on everyone else's typing. A task's private thread must not send typing, as nobody sees it; the thread composer comes in a later step. The composer says the person is typing at most every 3 seconds. Someone typing shows for 5 seconds after their last event: in the room's header, in the accent colour, and in place of the last message on the room list.

## Refused messages

When the server refuses a message, PowerSync rolls the row back, and a `write_rejection` row arrives holding what was sent. `notSentOf` (`@jalwa/client/notSentOf`) picks out refused new messages. The room shows each at the bottom in a red-edged bubble with the reason, with names in place of mention tokens, and Copy, Try again (which dismisses the rejection, then writes the message again as a new one, still quoting what it quoted) and Delete (which dismisses it). A refused reply in a thread is left out, as it belongs to its thread, which may be a private task thread. The room list says "Not sent" in red before the room's preview.

## The keyboard

The room is a `KeyboardAvoidingView` with padding. Expo's Android apps draw edge to edge, where the window no longer shrinks for the keyboard, so Android pads too; the Android pass checks it. The space kept for the home indicator goes while the keyboard is up (`useKeyboardShown`).

## Testing it

`.maestro/compose.yaml` mentions Sam by typing @Sa, sends, quotes the message by swiping it, and checks a draft shows on the room list and comes back in the field. It also continues a list and adds 👍 from the picker. `.maestro/hashtags.yaml` picks #volcano from the suggestions after typing #vol. `packages/client/tests/mentionQuery.test.ts`, `hashtagQuery.test.ts`, `continueListOf.test.ts` and `notSentOf.test.ts` test the logic, `apps/mobile/tests/composerDraft.test.ts` reading drafts back, and `packages/client/tests/writes.test.ts` saving them.
