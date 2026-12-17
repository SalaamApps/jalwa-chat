---
title: Forwarding
sidebar_position: 11
---

# Forwarding

A forward is a copy of a message in another room, with a row beside it, `sync.message_forward`, naming the original message, its room, its author and when it was written. A forward that only pointed at the original would never reach a reader who cannot read the original's room, which is why a forward is a copy.

## What is copied

- The text, which the backend takes from the original. A copy uploaded with different text is refused with `forward_mismatch`, so nobody can forge "Forwarded from" someone.
- The attachments, as new rows pointing at the same stored files.
- The original author's name, as it was when forwarded.

Nothing else is copied: no reactions, replies, thread, receipts or pin. The source room's name is never copied, only its id. A device with that room on its own list shows the name and a link back. Any other has no name to show.

A forward of a forward keeps the first original's author, time and message.

## What cannot be forwarded

Each of these is refused with `forward_not_allowed`:

- A poll.
- An event.
- A message from a support conversation.
- A message from a room with `allow_forwarding` turned off. It is on by default. An admin can turn it off with `PATCH /rooms/:id`.
- A linked account's message.
- A forward into another organisation.

The person forwarding must be able to read the source room and post in the target room, so only admins forward into a broadcast room.

## Deleting

Deleting the original deletes every copy in the same transaction, in order of id. Each copy shows "The original message was deleted", and admins can still read them in the archive. Editing the original leaves the copies as they were. A copy cannot be edited, since it shows who wrote the original.

## Route

`POST /messages/forward` with `{ "messageIds": [...], "roomIds": [...] }` forwards up to 30 messages (`FORWARD_MESSAGES_MAX`) to up to five rooms at once, all or none (`forwardMessages`). Each room gets them in the order given, which the apps send oldest first, and rooms are taken in order of id, so two forwards never wait on each other in a circle. The apps forward one message this way too. `POST /messages/:id/forward` with `{ "roomIds": [...] }` does the same for one message, for app versions from before. A device writes the copy, the forward row and the attachment rows in one local transaction instead.
