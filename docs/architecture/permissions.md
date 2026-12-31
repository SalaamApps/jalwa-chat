---
title: Permissions
sidebar_position: 4
---

# Permissions

Every check names an action, such as `room.edit`, and asks `can(actor, action, target)`. Nothing outside the permissions code compares a role. A lint rule fails the build on `x.role === ...` or `switch (x.role)` anywhere else.

## Where it lives

| File                                                  | What it holds                                                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/permissions/actions.ts`          | Every action, and the type of target it applies to.                                                      |
| `packages/shared/src/permissions/roleActions.ts`      | What each role may do, as data. For workspace roles, what each organisation's built-in roles start with. |
| `packages/shared/src/permissions/can.ts`              | The check. A pure function, shared with the app.                                                         |
| `packages/shared/src/permissions/getRolesAllowing.ts` | The organisation and room roles whose table includes an action, for queries.                             |
| `packages/shared/src/permissions/mayGiveRole.ts`      | Whether someone may give a role or take it away, shared with the apps.                                   |
| `apps/backend/src/permissions/membershipAllows.ts`    | Whether a workspace membership's role allows an action, for queries.                                     |
| `apps/backend/src/permissions/loadActor.ts`           | Loads the facts `can` needs about a person.                                                              |
| `apps/backend/src/permissions/assertCan.ts`           | Throws `ForbiddenError` unless `can` allows the action.                                                  |

## Workspace roles are rows

Organisation and room roles are fixed, as the tables below say. Workspace roles are rows of `app.role`, which belong to an organisation and are given per workspace. Every organisation has the built-in roles, Admin, Manager and Standard user, made from `BUILT_IN_ROLE_ACTIONS` when the organisation is. Each row holds its name, the workspace and room actions it allows, and its reach.

A workspace membership names its role in `role_id`. `projectWorkspaceRoles` copies what the role allows onto the membership as `role_actions` and `role_reach`, so the backend's checks, its projections and the phones read one row. An owner's membership allows everything an admin starts with (`OWNER_WORKSPACE_ACTIONS`), whatever its role says. `refreshWorkspaceAccess` runs it first, so every change of role or ownership goes through it.

The membership also keeps the old `role` column, `admin` for a role that reads every room and `member` otherwise, for app versions from before roles were rows. Those compute permissions from it. The backend checks every action against the role's actions, so an older app can only show too little or too much, never allow it. `actionsOf` drops action names it doesn't know, so a newer role never gives an older app an action it misreads.

The app imports the same `can`, so what it shows and what the server allows cannot disagree. The server's check is the one that counts.

## Changing roles

Owners change roles with `role.manage`, on the web's Organisation page, through `POST`, `PUT` and `DELETE /organisations/:id/roles`. They can rename a built-in role and change what it allows, but not delete it. A role holds only actions in `OWNER_WORKSPACE_ACTIONS`, never the organisation's own, so owners can give any role. A role with `room.read_all` reaches the whole workspace, as reading every room shows everyone; the route refuses one that doesn't. Names are unique in an organisation ignoring case (`role_name_unique`), as an import reads roles by name.

A change to what a role allows, or whom it reaches, copies it onto every membership with the role in the same transaction (`projectWorkspaceRoles` by `roleId`), so the backend's checks follow at once, a narrowed role included. It also queues `refresh_role_holders`, which runs `refreshWorkspaceAccess` for everyone who has it, one batch of one workspace per transaction, so what they read and run, such as `admin_workspace`, follows a few moments behind. Someone whose role stops reading every room leaves the rooms they only wrote in as an admin (`leavePostedRooms`), as when they're given another role. A role a linked account has can't start reading every room, as a linked account can't run a workspace; the check holds the role's memberships, so no link is made meanwhile. A renamed role's name reaches waiting invites at once.

A role someone has, or a waiting invite gives, can't be deleted, checked in the one statement that deletes it, so an invite accepted meanwhile counts either way. Giving a role holds its row (`FOR SHARE` in `findGivableRole`), and deleting it waits on that, so a role is never given as it goes. Changing a role leaves the passwords of managed accounts with it as they are: only an owner changes a role, and owners can reset any of them.

## Giving roles

Nobody gives more than they hold. `mayGiveRole` allows giving a role, or taking it away, only when the giver's own role in the workspace holds every action the role allows, and reaches as far when the role has an action [reach](#reach) limits. Both a change of role and an invite check it against the old role and the new one, on the backend in `findGivableRole` and `setWorkspaceRole`, and the apps offer only what it allows. So a manager with `member.set_role` could make a standard user a manager, but not an admin, nor take an admin's role away.

## How a check runs

1. **The account's state.** A suspended member, or a guest past their end date, is refused whatever their role.
2. **A read-only organisation** refuses every write. HTTP requests are refused at once. Uploads from devices are accepted for seven days after the organisation became read-only, since a phone may have queued them while offline.
3. **The scope of the role.** An organisation role covers the organisation. A workspace role covers the workspace and every room in it. A room role covers that room.

A room action also needs the person to be able to read the room, as a member of it or through a workspace role that includes `room.read_all`.

## Reach

A role's reach says whom its actions on people reach. `workspace` reaches everyone in the workspace. `shared_rooms` reaches the people they share a room with, the organisation's owners, and themselves. A room for everyone in the workspace counts, so a manager in one reaches everyone in it. The manager starts with `shared_rooms`. Labels for admins only never reach a role with `shared_rooms`, in the people list or its export.

| With the reach `shared_rooms`                                                                         | What changes                                                                                    |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `member.list`                                                                                         | The people list, its export and a person's devices hold only the people they reach.             |
| `room.create`, `room.add_member`                                                                      | They add only the people they reach (`assertCanAddPeople`), and can't make a room for everyone. |
| `archive.read`, `room.list`                                                                           | Only the rooms they're in, with their whole history.                                            |
| `activity.read`                                                                                       | Only events about the people they reach, or in the rooms they're in.                            |
| `member.manage_accounts`, `member.link`, `member.remove`, `member.set_role`, `label.manage` on people | Only the people they reach (`assertReachesPerson`), as if anyone else weren't there.            |
| `member.invite`                                                                                       | Unchanged, as an invite names nobody they could see yet.                                        |

`reachedUserIds` and `reachedRoomIds` in `apps/backend/src/permissions` give the people and rooms to filter by, or null for everyone. `reachesWholeWorkspace` in `@jalwa/shared` tells the apps, so the New room form offers no room for everyone to a manager.

### Room powers from a workspace role

Four projections decide what someone may do in a room: who sees its read receipts, who sees members in a room that hides them, who reads every task reply, and who a task asks. Each asks `roomMemberAllows` in `apps/backend/src/permissions/roomMemberAllows.ts`, which allows an action by the person's room role or by their workspace role, so a manager is a room admin there too. Hiding someone still goes by room role and `room.read_all`, as the apps decide whom to offer it on from the synced room membership, which has no workspace role: anyone can hide a manager who is no room admin.

`addRoomPersonLabel` brings in everyone with a label, so it needs a role that reaches the whole workspace.

## Who may do what

These tables are `roleActions.ts` written out, with the workspace columns being what the built-in roles start with. A test in `apps/backend/tests/unit/docs/permissionsDoc.test.ts` fails when they disagree.

Every owner is also an admin of every workspace in the organisation, so owners hold everything an admin starts with. A workspace role's room actions apply to every room in the workspace when the role includes `room.read_all`, as an admin's does, and otherwise to the rooms the person is in, as a manager's do. A standard user holds no room actions through their workspace role, only through their role in each room.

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
| `role.manage`                | Make, change and delete the organisation's [workspace roles](#changing-roles)                             | ✓     |                     |
| `message.delete_own`         | Delete your own messages                                                                                  | ✓     | ✓                   |
| `file.upload`                | Upload files                                                                                              | ✓     | ✓                   |

### A workspace

Checked against the person's role in the workspace.

| Action                   | What it allows                                                                                                  | Admin | Manager | Standard user |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- | ----- | ------- | ------------- |
| `workspace.edit`         | Set quiet hours and how everyone's room list is grouped by default                                              | ✓     |         |               |
| `room.create`            | Make rooms                                                                                                      | ✓     | ✓       |               |
| `member.list`            | See and export the workspace's people, with their member health                                                 | ✓     | ✓       |               |
| `member.invite`          | Invite or import people, and see and revoke invites                                                             | ✓     |         |               |
| `member.manage_accounts` | Make managed accounts, reset their passwords, rename them, give them an email and add them to another workspace | ✓     |         |               |
| `member.link`            | Link a managed account to the person who looks after it, or unlink it                                           | ✓     |         |               |
| `member.remove`          | Take someone out of the workspace                                                                               | ✓     |         |               |
| `member.set_role`        | Give someone in the workspace another role, of those [their own holds everything of](#giving-roles)             | ✓     |         |               |
| `label.manage`           | Make and change the workspace's labels, put them on people and fill rooms with them                             | ✓     |         |               |
| `support.open`           | Message the workspace's admins                                                                                  | ✓     | ✓       | ✓             |
| `archive.read`           | Read the archive of edited, deleted and expired messages                                                        | ✓     | ✓       |               |
| `room.list`              | See every room of the workspace with its members, labels and newest message                                     | ✓     |         |               |
| `activity.read`          | Read who changed what in the workspace and to its people                                                        | ✓     |         |               |

### A room

Allowed when either the person's workspace role or their role in the room allows it. An admin reads every room, so they need no room role. A manager's room actions apply in the rooms they're in, so they run those as a room admin does.

| Action                      | What it allows                                                 | Admin | Manager | Room admin | Room member |
| --------------------------- | -------------------------------------------------------------- | ----- | ------- | ---------- | ----------- |
| `room.read_all`             | Read every room in the workspace without being in it           | ✓     |         |            |             |
| `room.read`                 | Read the room                                                  | ✓     | ✓       | ✓          | ✓           |
| `room.edit`                 | Change the room's name, description, who posts and auto-delete | ✓     | ✓       | ✓          |             |
| `room.delete`               | Delete the room                                                | ✓     |         |            |             |
| `room.label`                | Put labels for everyone on the room                            | ✓     | ✓       | ✓          |             |
| `room.add_member`           | Add people to the room                                         | ✓     | ✓       | ✓          |             |
| `room.remove_member`        | Take people out of the room                                    | ✓     | ✓       | ✓          |             |
| `room.set_admin`            | Make someone a room admin, or stop them being one              | ✓     | ✓       | ✓          |             |
| `room.leave`                | Leave the room                                                 |       |         | ✓          | ✓           |
| `message.post`              | Post in the room                                               | ✓     | ✓       | ✓          | ✓           |
| `message.post_in_broadcast` | Post in a room where only admins post                          | ✓     | ✓       | ✓          |             |
| `message.mention_all`       | Mention everyone in the room at once                           | ✓     | ✓       | ✓          |             |
| `message.delete_any`        | Delete anyone's message                                        | ✓     | ✓       | ✓          |             |
| `message.react`             | React to messages                                              | ✓     | ✓       | ✓          | ✓           |
| `message.pin`               | Pin messages                                                   | ✓     | ✓       | ✓          |             |
| `message.view_info_any`     | Open Message info on anyone's message                          | ✓     | ✓       | ✓          |             |
| `poll.close_any`            | Close anyone's poll                                            | ✓     | ✓       | ✓          |             |
| `todo.create`               | Send a task                                                    | ✓     | ✓       | ✓          |             |
| `todo.respond`              | Respond to a task sent to you                                  | ✓     | ✓       | ✓          | ✓           |
| `todo.review_any`           | Review anyone's response to a task                             | ✓     | ✓       | ✓          |             |

## Adding an action

1. Add it to `ACTION_TARGETS` in `actions.ts` with its target type.
2. Add it to the roles that may take it in `roleActions.ts`.
3. Add a row for it in `packages/shared/tests/permissions/can.test.ts`. The test fails until every action has a row.
4. Add it to the tables in [Who may do what](#who-may-do-what). A test fails until they match the role tables.
5. Call `assertCan(actor, 'your.action', target)` at the start of the action.

## Queries that depend on a role

A projected table sometimes has to know who holds a role, such as every admin of a workspace. Such a query asks what the role allows rather than naming `admin`. For a workspace role it filters by `membershipAllows('sync.workspace_member.role_actions', 'room.read_all')`, or in TypeScript `actionsOf(row.role_actions).has('room.read_all')`. For an organisation or room role it filters by `getRoomRolesAllowing(...)` or `getOrganisationRolesAllowing(...)`, so it follows the role table.
