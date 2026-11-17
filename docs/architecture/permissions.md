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

A room action also needs the person to be able to read the room: as a member of it, or through a workspace role that includes `room.read_all`.

## Adding an action

1. Add it to `ACTION_TARGETS` in `actions.ts` with its target type.
2. Add it to the roles that may take it in `roleActions.ts`.
3. Add a row for it in `packages/shared/tests/permissions/can.test.ts`. The test fails until every action has a row.
4. Call `assertCan(actor, 'your.action', target)` at the start of the action.

## Queries that depend on a role

A projected table sometimes has to know who holds a role, such as every admin of a workspace. Such a query filters by `getWorkspaceRolesAllowing('room.read_all')` rather than naming `admin`, so it follows the role table.
