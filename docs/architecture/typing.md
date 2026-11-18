---
title: Typing indicators
sidebar_position: 8.8
---

# Typing indicators

Typing indicators go around PowerSync and never touch the database. The app keeps one WebSocket open to `/typing`, since React Native has no EventSource.

## The protocol

Every message is JSON.

| From    | Message                                                  | When                                                                        |
| ------- | -------------------------------------------------------- | --------------------------------------------------------------------------- |
| App     | `{ "type": "auth", "token": "..." }`                     | First, with the session token. It is not in the URL, so it is never logged. |
| Backend | `{ "type": "ready" }`                                    | Signed in                                                                   |
| App     | `{ "type": "typing", "roomId": "..." }`                  | Every few seconds while the person types                                    |
| Backend | `{ "type": "typing", "roomId": "...", "userId": "..." }` | Someone else is typing. The app shows it for a few seconds after the last.  |

- A connection that has not signed in within 10 seconds, or signs in with a token that is not a live session, is closed with code `4001`.
- A typing event goes out only from someone who may post in the room, and only to people who can read it, not to the sender's other devices, and not to anyone who hid the sender.
- More than one typing event a second from a connection is dropped. A frame over 4 KB closes the connection.
- Each connection's access is read again every two minutes, so someone removed from a room stops seeing its typing within that time.
- Typing in a private reply to a task is not shown.

## One instance

`createTypingHub` passes events between connections in memory, filed by the rooms each can read and the workspaces each can read every room of. That works while there is one backend instance. A small bus between instances is added when there are several.
