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

## Why each person is in a room

Membership is worked out, never written by hand. `app.room_member_source` records each reason a person is in a room:

| Source      | The person is in the room because                   |
| ----------- | --------------------------------------------------- |
| `direct`    | Someone added them, or they made the room.          |
| `label`     | A person label they have was added to the room.     |
| `workspace` | The room is for the whole workspace.                |
| `linked`    | An account linked to theirs is in the room.         |
| `posted`    | They are an admin who posted without having joined. |

A person can have several sources at once. `reconcileRoomMembers` reads them and writes `sync.room_member`:

- A person is a member while they have at least one source and may be in the workspace. A suspended member, someone who left the workspace, or a guest past their end date stays out. Their sources stay, so their access comes back as it was.
- Their room role is `admin` if any source makes them one.
- Someone who stops being a member keeps their row, with `left_at` set, so their old messages still show a name.

Two functions change sources, and nothing else does:

- `grantRoomAccess` adds a source and reconciles.
- `revokeRoomAccess` removes a source and reconciles.

Both lock the room's row first, so changes to one room happen one at a time.

Before the room's lock, `grantRoomAccess` holds the organisation and workspace memberships of the people it adds with `FOR SHARE`. Removing someone, suspending them or changing their role updates those rows first. So a grant and a removal of the same person run one after the other, and the second sees what the first did. A transaction that locks several rooms locks them in order of id, so two transactions never wait on each other in a circle.

## People who came with a group

Nobody who is in a room through a label, a linked account or the whole workspace can be taken out of it alone. Removing them, or leaving, answers `409` with the code `room_membership_locked`. Change the label or the room's audience instead.

## Projected tables

Each reconcile also brings these tables in step for the people it touched:

| Table              | One row per                                                   | Used for                                                                    |
| ------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `sync.room_member` | Person in a room, including people who left                   | The member list, names beside messages.                                     |
| `sync.room_reader` | Member of a room who does not run its workspace               | What a member's device downloads for a room, and whether they see receipts. |
| `sync.user_room`   | Room on a person's list, with its name and settings copied on | The room list.                                                              |

A person who runs the workspace has no `room_reader` rows. Their device gets every room of the workspace through one bucket for the workspace, so a reader row would send each room twice. Their room list has every room in the workspace, with `joined` set where they are a member. Support conversations they are not in stay off it.

When someone's workspace role changes, `refreshWorkspaceAccess` swaps their reader rows and room list to match.

Every projection works out what the rows should be and writes only the difference. Running one twice changes nothing, and running `reconcileRoomMembers` with no list of people repairs the whole room.

## Routes

| Route                               | Action               | Who may call it                        |
| ----------------------------------- | -------------------- | -------------------------------------- |
| `POST /workspaces/:id/rooms`        | `room.create`        | Workspace admins                       |
| `PATCH /rooms/:id`                  | `room.edit`          | Workspace admins and the room's admins |
| `POST /rooms/:id/members`           | `room.add_member`    | Workspace admins and the room's admins |
| `DELETE /rooms/:id/members/:userId` | `room.remove_member` | Workspace admins and the room's admins |
| `PUT /rooms/:id/admins/:userId`     | `room.set_admin`     | Workspace admins and the room's admins |
| `DELETE /rooms/:id/admins/:userId`  | `room.set_admin`     | Workspace admins and the room's admins |
| `POST /rooms/:id/leave`             | `room.leave`         | Members                                |

Whoever makes a room is its admin. A room admin who does not run the workspace can only add people they already share a room with. Otherwise anyone could add a person they found by guessing an id. Workspace admins can add anyone in the workspace.
