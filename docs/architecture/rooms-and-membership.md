---
title: Rooms and membership
sidebar_position: 5
---

# Rooms and membership

A room belongs to one workspace. Nobody joins a room by themselves. There are no open rooms, join links or join codes. Every way in goes through an admin or an invite.

## Kinds of room

| Setting           | Values                  | Meaning                                                            |
| ----------------- | ----------------------- | ------------------------------------------------------------------ |
| `post_permission` | `everyone`, `admins`    | Who may post. A room where only admins post is a broadcast room.   |
| `audience`        | `selected`, `workspace` | A workspace room holds everyone in its workspace.                  |
| `kind`            | `room`, `support`       | A support conversation is a person's private room with the admins. |

A new room (`createRoom`) can start with people (`memberUserIds`), labels for people that bring in everyone who has them (`personLabelIds`, through `addRoomPersonLabel`) and room labels (`labelIds`, through `setRoomLabels`), all in one transaction. Only workspace admins make rooms, and they may do all three, so the actor needs no reload once the room exists.

A room where only admins post can hide its members from each other (`membersHidden` on `PATCH /rooms/:id`, refused for any other room). Their member rows then reach only the room's admins and each person their own, and so do the rows that would name them: join and leave lines, reactions, poll votes, acknowledgements and task recipients (see [Sync](./sync.md#the-streams)). A poll there shows a member their own choice and says only the room's admins see the results. Nobody's joining or leaving writes a line in the room while it is on. Letting everyone post turns it off, as people who post see each other's names anyway.

## Why each person is in a room

Membership is worked out, never written by hand. `app.room_member_source` records each reason a person is in a room:

| Source      | The person is in the room because                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `direct`    | Someone added them, or they made the room.                                                                                        |
| `label`     | A label for people they have was added to the room. The source names the label. See [Labels](./labels.md#labels-that-fill-rooms). |
| `workspace` | The room is for the whole workspace.                                                                                              |
| `linked`    | An account linked to theirs is in the room.                                                                                       |
| `posted`    | They are an admin who posted without having joined.                                                                               |

A person can have several sources at once. `reconcileRoomMembers` reads them and writes `sync.room_member`:

- A person is a member while they have at least one source and may be in the workspace. A suspended member, someone who left the workspace, or a guest past their end date stays out. Their sources stay, so their access comes back as it was.
- Their room role is `admin` if any source makes them one.
- Someone who stops being a member keeps their row, with `left_at` set, so their old messages still show a name.

Two functions change sources, and nothing else does:

- `grantRoomAccess` adds a source and reconciles.
- `revokeRoomAccess` removes a source and reconciles.

Both lock the room's row first, so changes to one room happen one at a time.

Before the room's lock, `grantRoomAccess`, and `setRoomAdmin`, which writes the admin role onto a direct source, hold the organisation and workspace memberships of the people they add with `FOR SHARE`. Removing someone, suspending them or changing their role updates those rows first. So a grant and a removal of the same person run one after the other, and the second sees what the first did. A transaction that locks several rooms locks them in order of id, so two transactions never wait on each other in a circle.

## People who came with a group

Nobody who is in a room through a label, a linked account or the whole workspace can be taken out of it alone. Removing them, or leaving, answers `409` with the code `room_membership_locked`. Change the label or the room's audience instead.

## History from when someone joins

When someone is added to a room, they get either its whole history or only what is posted from then on. People who run the workspace always get everything.

A room has no history periods until someone is first added from when they join. Then:

1. `grantRoomAccess` starts a period in `app.room_period`, unless the current one holds no message yet. Room events don't count. So adding 30 people at once starts one period.
2. The source records the period it gives the room from, in `from_period_id`. A source that gives the room in full leaves it empty.
3. Everyone who already reads the room by period is given the new period too, in the same transaction.
4. The newcomer's member row and their "joined" line go in the new period. A job, `move_members_to_period`, moves everyone else's member rows into it after the transaction, in batches of 500.

Sources combine generously. A person reads the room in full if any of their sources gives it in full. Otherwise they read from the earliest period any source gives. So:

- Adding someone already in the room with its whole history gives them the earlier messages. Their device then downloads the room once.
- Making someone a room admin gives them the room in full.
- A main account reads a room from where its linked account does, never further back.
- Removing the only source that gives the room in full narrows what the person reads. The app says so first.

Each row a room's streams send carries `room_period_id`: messages, room events, attachments, reactions, polls, votes, pins, forwards and member rows.

- A message lands in the period current when it was written, by the device's time, capped at when the backend received it. A message written offline before someone was added stays out of their view.
- A message is never placed before its author's own first period, so an author who reads from when they joined always sees what they wrote.
- A thread reply lands in its root's period. Reactions, votes, pins, files and forwards take their message's period.
- Someone who reads by period cannot react to, reply to, vote in or download a file from anything outside their periods. The backend answers as if the message were not there.

## Auto-delete and rooms that delete themselves

A room can keep each message for a set time, `autoDeleteHours`, from 1 hour to a year. A message posted while the setting is on gets an `expires_at`, so changing the setting applies to messages posted from then on. Every minute, the `remove_expired_messages` job archives each message past its time and removes its row outright, with its reactions, files, poll, pin, task and people's saves. Replies, threads and forwarded copies stay, and must allow for the message being gone. Turning auto-delete on also turns forwarding out of the room off, unless the same change turns it on.

A room can also delete itself on a chosen day, `deleteAt`. Choosing the day is deleting the room, so it takes `room.delete`, which only people who run the workspace have, not the room's admins. Every minute, the `delete_due_rooms` job deletes each room whose day has come. Deleting a room takes it off every room list and device in one transaction: its sources, member rows, reader rows and room list entries all go. Then the `remove_room_content` job archives and removes its messages in batches of 500, and the rest of what is kept by room. Admins can still read what it said in the archive, marked `room_deleted`.

A support conversation can have neither, since reports are copied into it. Both settings are copied onto each person's room list entry, so the app can say when messages and the room go.

## Projected tables

Each reconcile also brings these tables in step for the people it touched:

| Table                | One row per                                                                                  | Used for                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `sync.room_member`   | Person in a room, including people who left                                                  | The member list, names beside messages.                                     |
| `sync.room_reader`   | Member who reads a room in full and does not run its workspace                               | What a member's device downloads for a room, and whether they see receipts. |
| `sync.member_period` | History period a member added from when they joined can read                                 | The same, for someone who reads the room by period.                         |
| `sync.user_room`     | Room on a person's list, with its name, settings, and when and by whom it was made copied on | The room list.                                                              |

A person who runs the workspace has no `room_reader` rows. Their device gets every room of the workspace through one bucket for the workspace, so a reader row would send each room twice. Their room list has every room in the workspace, with `joined` set where they are a member. Support conversations they are not in stay off it.

When someone's workspace role changes, `refreshWorkspaceAccess` swaps their reader rows and room list to match.

Every projection works out what the rows should be and writes only the difference. Running one twice changes nothing, and running `reconcileRoomMembers` with no list of people repairs the whole room.

## Routes

| Route                               | Action                                           | Who may call it                        |
| ----------------------------------- | ------------------------------------------------ | -------------------------------------- |
| `POST /workspaces/:id/rooms`        | `room.create`                                    | Workspace admins                       |
| `PATCH /rooms/:id`                  | `room.edit`, and `room.delete` to set `deleteAt` | Workspace admins and the room's admins |
| `POST /rooms/:id/members`           | `room.add_member`                                | Workspace admins and the room's admins |
| `DELETE /rooms/:id/members/:userId` | `room.remove_member`                             | Workspace admins and the room's admins |
| `PUT /rooms/:id/admins/:userId`     | `room.set_admin`                                 | Workspace admins and the room's admins |
| `DELETE /rooms/:id/admins/:userId`  | `room.set_admin`                                 | Workspace admins and the room's admins |
| `POST /rooms/:id/leave`             | `room.leave`                                     | Members                                |
| `GET /rooms/:id/invites`            | `member.invite`                                  | Workspace admins                       |

`POST /rooms/:id/members` takes the people to add and what they can read:

```json
{ "userIds": ["0193..."], "history": "from_joining" }
```

`history` is `full` by default.

`DELETE /rooms/:id/members/:userId?quiet=true` removes someone without trace, as the apps call it: no "left" line in the room (`isQuiet`, passed through `revokeRoomAccess` to `reconcileRoomMembers`), and `removeRoomMember` deletes their earlier `member_joined` and `member_left` room events, which devices then drop. Their messages and member row stay, so what they wrote still shows their name. Removal of any kind takes away their `room_reader`, `member_period` and `user_room` rows, so the room and its messages go from their devices, unless they run the workspace and read every room through `admin_content`. The audit event records that it was quiet.

`GET /rooms/:id/invites` lists the workspace's pending invites that will bring someone into the room when accepted: those naming it, those giving a label for people the room brings in, and for a workspace room all of them. It is for the people who send invites, as it shows email addresses.

Whoever makes a room is its admin. A room admin who does not run the workspace can only add people they already share a room with. Otherwise anyone could add a person they found by guessing an id. Workspace admins can add anyone in the workspace.
