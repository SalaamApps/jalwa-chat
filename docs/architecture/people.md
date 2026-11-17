---
title: People
sidebar_position: 6
---

# People

A person joins a workspace by accepting an invite. `joinWorkspace` is the one function that puts someone in a workspace, and every way in calls it. It:

1. Adds their organisation membership, if this is their first workspace in the organisation.
2. Adds their workspace membership.
3. Adds them to every room in the workspace whose audience is the whole workspace.
4. Adds them to the rooms they were given.

A person suspended from the organisation cannot join any of its workspaces.

## Invites

An admin invites an email address to a workspace. The invite can name rooms, a role, and an end date that makes the person a guest.

```http
POST /workspaces/:workspaceId/invites
{ "email": "teacher@example.com", "role": "member", "roomIds": ["..."], "memberExpiresAt": "2027-07-31T00:00:00Z" }
```

The backend emails the address. The person signs in with it, sees the invite at `GET /me/invites`, and accepts it with `POST /invites/:id/accept`. Signing in with a code sent to the address proves it is theirs, so the invite carries no secret.

- An invite lasts 30 days and works once.
- A new invite to the same address in the same workspace withdraws the earlier one.
- `DELETE /invites/:id` withdraws an invite. Only admins of its workspace may.
- Inviting someone already in the workspace answers `409` with the code `already_member`.
- Accepting an invite that was used, withdrawn or has expired answers `410` with the code `invite_unavailable`.
- An invite to another address answers `404`, as if it did not exist.
- A workspace can send 500 invites a day.

The invite email is sent after the database change commits. If sending fails, the invite still exists, and the error is logged.
