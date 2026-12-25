---
title: Permissions
sidebar_position: 4
---

# Permissions

Every check names an action, such as `room.edit`, and asks `can(actor, action, target)`. Nothing outside the permissions code compares a role. A lint rule fails the build on `x.role === ...` or `switch (x.role)` anywhere else.

## Where it lives

| File                                                  | What it holds                                           |
| ----------------------------------------------------- | ------------------------------------------------------- |
| `packages/shared/src/permissions/actions.ts`          | Every action, and the type of target it applies to.     |
| `packages/shared/src/permissions/roleActions.ts`      | What each role may do, as data.                         |
| `packages/shared/src/permissions/can.ts`              | The check. A pure function, shared with the app.        |
| `packages/shared/src/permissions/getRolesAllowing.ts` | The roles whose table includes an action, for queries.  |
| `apps/backend/src/permissions/loadActor.ts`           | Loads the facts `can` needs about a person.             |
| `apps/backend/src/permissions/assertCan.ts`           | Throws `ForbiddenError` unless `can` allows the action. |

The app imports the same `can`, so what it shows and what the server allows cannot disagree. The server's check is the one that counts.

## How a check runs

1. **The account's state.** A suspended member, or a guest past their end date, is refused whatever their role.
2. **A read-only organisation** refuses every write. HTTP requests are refused at once. Uploads from devices are accepted for seven days after the organisation became read-only, since a phone may have queued them while offline.
3. **The scope of the role.** An organisation role covers the organisation. A workspace role covers the workspace and every room in it. A room role covers that room.

A room action also needs the person to be able to read the room, as a member of it or through a workspace role that includes `room.read_all`.

## Who may do what

These tables are `roleActions.ts` written out. A test in `apps/backend/tests/unit/docs/permissionsDoc.test.ts` fails when they disagree.

Every owner is also an admin of every workspace in the organisation, so owners hold everything a workspace admin does as well. A workspace role's room actions apply to every room in the workspace. A workspace member holds no room actions through their workspace role, only through their role in each room.

### The organisation

Checked against the person's role in the organisation.

| Action                       | What it allows                                                                                            | Owner | Organisation member |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | ----- | ------------------- |
| `organisation.edit`          | Change the organisation's name, handle and archive retention, and whether admins' devices hold every room | ✓     |                     |
| `organisation.manage_owners` | Make someone an owner, or stop them being one, and read reports about admins' messages                    | ✓     |                     |
| `workspace.create`           | Add a workspace                                                                                           | ✓     |                     |
| `workspace.manage`           | Change a workspace itself, such as its name                                                               | ✓     |                     |
| `member.suspend`             | Suspend someone in the organisation, or lift it                                                           | ✓     |                     |
| `label.manage_organisation`  | Make and change the organisation's labels and groups                                                      | ✓     |                     |
| `blocked_word.manage`        | Set the words starred out of every message                                                                | ✓     |                     |
| `message.delete_own`         | Delete your own messages                                                                                  | ✓     | ✓                   |
| `file.upload`                | Upload files                                                                                              | ✓     | ✓                   |

### A workspace

Checked against the person's role in the workspace.

| Action                   | What it allows                                                                                                  | Workspace admin | Workspace member |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- | --------------- | ---------------- |
| `workspace.edit`         | Set quiet hours and how everyone's room list is grouped by default                                              | ✓               |                  |
| `room.create`            | Make rooms                                                                                                      | ✓               |                  |
| `member.list`            | See and export the workspace's people, with their member health                                                 | ✓               |                  |
| `member.invite`          | Invite or import people, and see and revoke invites                                                             | ✓               |                  |
| `member.manage_accounts` | Make managed accounts, reset their passwords, rename them, give them an email and add them to another workspace | ✓               |                  |
| `member.link`            | Link a managed account to the person who looks after it, or unlink it                                           | ✓               |                  |
| `member.remove`          | Take someone out of the workspace                                                                               | ✓               |                  |
| `member.set_role`        | Make a member of the workspace an admin, or an admin a member                                                   | ✓               |                  |
| `label.manage`           | Make and change the workspace's labels, put them on people and fill rooms with them                             | ✓               |                  |
| `support.open`           | Message the workspace's admins                                                                                  | ✓               | ✓                |
| `archive.read`           | Read the archive of edited, deleted and expired messages                                                        | ✓               |                  |
| `room.list`              | See every room of the workspace with its members, labels and newest message                                     | ✓               |                  |
| `activity.read`          | Read who changed what in the workspace and to its people                                                        | ✓               |                  |

### A room

Allowed when either the person's workspace role or their role in the room allows it. A workspace admin reads every room, so they need no room role.

| Action                      | What it allows                                                 | Workspace admin | Room admin | Room member |
| --------------------------- | -------------------------------------------------------------- | --------------- | ---------- | ----------- |
| `room.read_all`             | Read every room in the workspace without being in it           | ✓               |            |             |
| `room.read`                 | Read the room                                                  | ✓               | ✓          | ✓           |
| `room.edit`                 | Change the room's name, description, who posts and auto-delete | ✓               | ✓          |             |
| `room.delete`               | Delete the room                                                | ✓               |            |             |
| `room.label`                | Put labels for everyone on the room                            | ✓               | ✓          |             |
| `room.add_member`           | Add people to the room                                         | ✓               | ✓          |             |
| `room.remove_member`        | Take people out of the room                                    | ✓               | ✓          |             |
| `room.set_admin`            | Make someone a room admin, or stop them being one              | ✓               | ✓          |             |
| `room.leave`                | Leave the room                                                 |                 | ✓          | ✓           |
| `message.post`              | Post in the room                                               | ✓               | ✓          | ✓           |
| `message.post_in_broadcast` | Post in a room where only admins post                          | ✓               | ✓          |             |
| `message.mention_all`       | Mention everyone in the room at once                           | ✓               | ✓          |             |
| `message.delete_any`        | Delete anyone's message                                        | ✓               | ✓          |             |
| `message.react`             | React to messages                                              | ✓               | ✓          | ✓           |
| `message.pin`               | Pin messages                                                   | ✓               | ✓          |             |
| `poll.close_any`            | Close anyone's poll                                            | ✓               | ✓          |             |
| `todo.create`               | Send a task                                                    | ✓               | ✓          |             |
| `todo.respond`              | Respond to a task sent to you                                  | ✓               | ✓          | ✓           |
| `todo.review_any`           | Review anyone's response to a task                             | ✓               | ✓          |             |

## Adding an action

1. Add it to `ACTION_TARGETS` in `actions.ts` with its target type.
2. Add it to the roles that may take it in `roleActions.ts`.
3. Add a row for it in `packages/shared/tests/permissions/can.test.ts`. The test fails until every action has a row.
4. Add it to the tables in [Who may do what](#who-may-do-what). A test fails until they match the role tables.
5. Call `assertCan(actor, 'your.action', target)` at the start of the action.

## Queries that depend on a role

A projected table sometimes has to know who holds a role, such as every admin of a workspace. Such a query filters by `getWorkspaceRolesAllowing('room.read_all')` rather than naming `admin`, so it follows the role table.
