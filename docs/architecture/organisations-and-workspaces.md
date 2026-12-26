---
title: Organisations and workspaces
sidebar_position: 3
---

# Organisations and workspaces

A person belongs to an organisation, then to some of its workspaces, then to rooms in those workspaces.

| Level        | Roles                                                                                                                                                                                | Table                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| Organisation | `owner`, `member`                                                                                                                                                                    | `sync.organisation_member` |
| Workspace    | The organisation's roles in `app.role`: Admin, Manager, Standard user and any its owners make ([Changing roles](permissions.md#changing-roles)). A guest is anyone with an end date. | `sync.workspace_member`    |

## Owners

An owner is an admin of every workspace in the organisation. The backend writes this as a real `workspace_member` row with the built-in Admin role and `via_ownership = true` in each workspace. An owner's row allows everything an admin starts with, whatever its role says ([Permissions](permissions.md#workspace-roles-are-rows)). Making a workspace adds a row for every owner. Making someone an owner adds a row in every workspace.

An owner can make an owner a member again with `DELETE /organisations/:id/owners/:userId`. They stay an admin of each workspace, where [their role](people.md#changing-someones-role) can then be changed. Nobody can do it to themselves, so there is always an owner. Removing an owner locks the organisation's row, and so does an owner deleting their account, so two at once can't leave it with none.

The rows are real, so PowerSync's streams can find what to send an owner from their own rows. No stream has to know what an owner is.

## Projected tables

Tables in the `sync` schema reach devices. Some of them only the backend writes, worked out from other tables. These are projected tables.

`sync.admin_workspace` has one row for each person who reads every room of a workspace. The admin streams are keyed by it. `projectAdminWorkspaces` recomputes the rows for one workspace and writes only the difference, so running it twice changes nothing. It leaves out suspended members and guests past their end date.

## Creating an organisation

`POST /organisations` creates an organisation, makes the caller its owner and creates its first workspace:

```json
{
  "name": "Greenfield School",
  "handle": "greenfield",
  "workspace": { "name": "North", "timeZone": "Europe/London" }
}
```

The handle is unique across the server. People with managed accounts type it with their username when they sign in. It is 3 to 40 lowercase letters, numbers and dashes. Owners can change it later, which changes what managed accounts type from then on, so their printed slips need the new one.

The route exists only when `SIGNUP=open`, the default. The hosted service sets `SIGNUP=closed` and creates organisations through the provisioning API. `GET /me` says which with `canCreateOrganisation`, so the app offers to start an organisation only where it can.

## Other routes

| Route                                      | Who may call it            | What it does                                                                                                                                                                                                                               |
| ------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /organisations/:id/workspaces`       | Owners                     | Creates a workspace. Every owner is its admin.                                                                                                                                                                                             |
| `POST /organisations/:id/owners`           | Owners                     | Makes a member of the organisation an owner.                                                                                                                                                                                               |
| `DELETE /organisations/:id/owners/:userId` | Owners                     | Makes another owner a member of the organisation.                                                                                                                                                                                          |
| `GET /organisations/:id`                   | Owners                     | Returns the organisation's `name`, `handle` and `archiveRetentionDays`.                                                                                                                                                                    |
| `PATCH /organisations/:id`                 | Owners                     | Renames the organisation or changes its handle, with `name` or `handle`, and sets `archiveRetentionDays`. Managed accounts sign in with a new handle at once, and the old one is free for others.                                          |
| `GET /workspaces/:id`                      | Admins, with `member.list` | The workspace's settings as they are now: name, time zone, quiet hours and whether admins' devices hold every room.                                                                                                                        |
| `PATCH /workspaces/:id`                    | Owners                     | Renames a workspace or changes its time zone, with `{ "name": "South", "timeZone": "Europe/London" }`, either one alone. Apps see a new name the next time they load `/me`. Quiet hours and digests follow the new time zone from then on. |
| `GET /me`                                  | Anyone signed in           | Returns the account, its organisations and its workspaces.                                                                                                                                                                                 |
