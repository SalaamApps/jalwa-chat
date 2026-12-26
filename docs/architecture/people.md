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

An admin invites an email address to a workspace. The invite can name rooms, a role, labels for people, and an end date that makes the person a guest.

```http
POST /workspaces/:workspaceId/invites
{ "email": "teacher@example.com", "roleId": "...", "roomIds": ["..."], "roomHistory": "full", "labelIds": ["..."], "memberExpiresAt": "2027-07-31T00:00:00Z" }
```

- `roleId` names one of the organisation's roles, from `GET /workspaces/:id/roles`. Without it the person is a standard user. An older app sends `"role": "admin"` or `"member"`, read as that built-in. The inviter's own role has to hold everything the role allows (`mayGiveRole` in `@jalwa/shared`), or the answer is `403`.
- `app.invite.role_id` names the role, and `role` keeps `admin` or `member` for the version from before, which a deploy keeps serving for a moment. An invite it writes has no `role_id`, so `inviteRoleId` reads it as the built-in its `role` names. The person invited sees the role's name in `sync.pending_invite.role_name`.

The backend emails the address. The person signs in with it, sees the invite at `GET /me/invites`, and accepts it with `POST /invites/:id/accept`. Signing in with a code sent to the address proves it is theirs, so the invite carries no secret.

- The rooms an invite names come with their whole history, or from joining when `roomHistory` is `from_joining`. Rooms for the whole workspace always come in full.
- Labels on an invite are a change of access, so sending one takes `label.manage` as well. On accepting, the person gets them and joins the rooms they fill, in every workspace they are in. A label archived since the invite was sent is left out, and so is one from a group that takes one label when the person already has a label from it.
- An invite lasts 30 days and works once.
- A new invite to the same address in the same workspace withdraws the earlier one.
- `DELETE /invites/:id` withdraws an invite. Only admins of its workspace may.
- Inviting someone already in the workspace answers `409` with the code `already_member`.
- Accepting an invite that was used, withdrawn or has expired answers `410` with the code `invite_unavailable`.
- An invite to another address answers `404`, as if it did not exist.
- A workspace can send 500 invites a day, one person 200, and one address can receive 5. The last stops anyone flooding an address with invites from many workspaces.

The invite email is sent after the database change commits. If sending fails, the invite still exists, and the error is logged.

## Managed accounts

A managed account is for someone with no email address, such as a young pupil. An admin makes it, and the organisation owns it.

```http
POST /workspaces/:workspaceId/managed-accounts
{ "name": "Ali Khan", "username": "ali.khan", "roomIds": ["..."] }
```

The response holds a sign-in slip, which the admin prints or passes on:

```json
{ "userId": "...", "slip": { "organisation": "greenfield", "username": "ali.khan", "password": "kq7m-x3dr-ph" } }
```

The backend returns the password only this once. It stores an argon2id hash of it in `app.password_credential`, a table apart from `app.user`, so a password hash is never near a row that reaches a device. An account brought from Maktab Chat keeps the scrypt hash Maktab made until it next signs in, when it is stored as argon2id.

- A username is 3 to 32 letters, numbers, dots, dashes and underscores. It is unique within the organisation, not across the server.
- A password is ten characters with no letters or digits that look alike, such as `0` and `o`.
- The account signs in with `POST /auth/sign-in-with-password` and `{ "organisation", "username", "password" }`. Case does not matter in the organisation or the username.
- A wrong organisation, username or password all give the same `401` with the code `invalid_credentials`, and take the same time, so the response does not reveal which accounts exist.
- An account allows 10 attempts every 15 minutes, and a client address 30. Every attempt counts, right or wrong, so parallel guesses cannot get past the limit. The cost is that someone who knows an organisation's handle and a username can lock that account out for 15 minutes at a time.
- A suspended account cannot sign in.

`POST /organisations/:id/members/:userId/password-reset` gives the account a new password and signs it out on every device. An admin of any workspace the account is in may reset it. If the account is an admin itself, only someone who manages accounts in every workspace it runs may, so an admin of one workspace can't sign in as an admin of another. Renaming a person and giving a managed account an email check the same, in `assertMayManageAccounts`.

A slip's password is one the admin has seen, so the account replaces it at its first sign-in. Making the account and resetting its password set `must_change` on `app.password_credential`. `GET /me` then answers `user.mustChangePassword: true`, and both apps show only **Choose your password** until `PUT /me/password` with `{ "password" }` sets a new one, of 8 to 200 characters.

- It is refused with `same_as_slip_password` when it is the slip's own.
- It clears `must_change` and signs out every other session, keeping this one.
- Once it is clear, the route answers `403`, as nobody changes their password another way yet.

`PUT /organisations/:id/members/:userId/profile` with `{ "name", "preferredName", "title" }` changes the name the account goes by, the same way [changing a name](authentication.md#changing-a-name) does for anyone else. The same admins may do it. The account cannot change its own name.

### Giving it an email

`PUT /organisations/:id/members/:userId/email` with `{ "email" }` turns a managed account into one of the person's own, which signs in with codes sent to the address. The same admins may do it.

- `app.user.email` is set and the digest-only address cleared, `managed` and `username` on the organisation membership are cleared, and the password credential is deleted, so the username and password stop working.
- Every session is revoked, so only whoever has the address signs in from then on. The address gets an email saying so.
- Rooms, messages, labels, role and links stay. Both apps keep **Looked after by** on the page of an account that is still linked, so the link can be changed or ended. Invites already sent to the address show for the account.
- An address another account has answers `409` with `email_taken`, and an account that isn't managed `404`.
- It can't be undone, as the account is the person's now: they can change their name, address, and delete it.
- The audit log records it as `member.add_email`.

### In more than one workspace

The account belongs to the organisation, so one username and password reach every workspace it is in. It has no email address to invite, so an admin puts it in another workspace:

```http
PUT /workspaces/:workspaceId/managed-accounts/:userId
{ "fromWorkspaceId": "..." }
```

- The caller needs `member.manage_accounts` in both workspaces, so nobody can bring in an account they cannot already see.
- It joins as a member, in the workspace's rooms for everyone. A guest stays one until the same day.
- [Links](#linked-accounts) are kept per workspace. The one in `fromWorkspaceId` is made in the new workspace too, and the main account joins if it isn't there yet, all in one transaction.
- If the main account is in neither workspace, or is suspended, the answer is `409` with the code `main_account_unavailable`. An admin links the account to someone else, or unlinks it, first.
- Asking again changes nothing. An account already in the workspace and linked to someone else there, or to nobody, answers `409` with the code `already_member`.
- The audit log records it as `member.add_managed_account`.

## Linked accounts

A linked account is linked to one main account, such as a pupil's account to a parent's. The main account can be a managed account too, for a parent without an email address. The main account is in every room the linked account is in, so a parent can always see what their child sees.

This is a safeguarding rule. A linked account is never in a room without its main account. Code keeps it true, and two database triggers refuse any commit where it is not.

```http
POST /workspaces/:workspaceId/links
{ "linkedUserId": "...", "mainUserId": "..." }

DELETE /workspaces/:workspaceId/links/:linkedUserId
```

How it works:

- A main account gets a `linked` source in each room its linked account is in some other way, one source per linked account. The reconcile works these out, so no action adds or removes them by hand.
- Adding the linked account to a room later adds the main account too, in the same transaction.
- The main account stays in a room while any of its linked accounts is in it, even if its own source goes. Taking it out on its own answers `409` with the code `room_membership_locked`.
- When the linked account leaves a room, the main account leaves too, unless it is there another way or for another linked account.
- A linked account is out of every room while its main account cannot be in the workspace, for example while the main account is suspended.
- Someone who runs the workspace cannot be a linked account, since they read every room whatever the main account can see. Trying answers `409` with the code `invalid_link`.
- Links never chain. A linked account has one main account, and a main account is never linked itself. Breaking either answers `409` with the code `invalid_link`.
- Unlinking takes the main account out of rooms it was in only through the link. The linked account stays where it is.

The triggers are `room_member_linked_account_has_main` and `workspace_member_linked_account_has_main`, in `apps/backend/src/database/triggers`. They are deferred, so they check at the end of the transaction, after the reconcile has written every row.

## Changing someone's role

`PUT /workspaces/:workspaceId/members/:userId/role` with `{ "roleId" }` gives a person another of the organisation's roles in one workspace. An older app sends `{ "role": "admin" }` or `{ "role": "member" }`, read as that built-in. `GET /workspaces/:id/roles` lists the roles, built-ins first, for anyone with `member.list` or `member.invite`. Changing a role needs `member.set_role`, which admins have.

- The caller's own role has to hold everything both the old role and the new one allow, and reach as far for the actions reach limits (`mayGiveRole`), so nobody gives or takes away more than they hold. A manager can't make an admin, or demote one. Otherwise the answer is `403`. The apps offer only those roles, through `rolesToGiveOf` in `@jalwa/client/rolesToGive`.
- Nobody can change their own role, and that gets `403`.
- Owners are admins of every workspace, so changing one answers `409` with the code `cannot_change_owner_role`. As an organisation always has an owner, a workspace always has an admin.
- An account linked in that workspace can't take a role that reads every room, since it would read rooms without its main account. Trying answers `409` with the code `cannot_run_workspace`. The same goes for making one an owner.
- A managed account can have any role, but can't be an owner, as admins can reset its password. Making one an owner answers `409` with `cannot_run_workspace` too.
- Any admin of a workspace a managed account is in could have reset its password and know it. So giving one a role that allows anything its old one didn't also resets its password and signs it out, and the answer is `200` with `{ "slip" }` in place of `204`. The caller needs `member.manage_accounts` in every workspace the account runs then, or gets `403`.
- Someone whose new role doesn't read every room keeps the rooms they joined. They leave the ones they only wrote in as an admin, which have the source `posted`. These include other people's [private conversations with the admins](support.md).
- The audit log records it as `member.set_role`, with the ids of the roles before and after, and the new one's name.

## Leaving a workspace

`DELETE /workspaces/:workspaceId/members/:userId` takes a person out of a workspace and every room in it. Admins of the workspace may call it.

- Their sources in the workspace's rooms are deleted. If they come back, they get only what they are given again.
- Their linked accounts leave the same rooms in the same transaction. The links stay, so an admin can link those accounts to someone else.
- Their organisation membership ends with their last workspace in the organisation, unless they are an owner or suspended.
- Owners are in every workspace, so removing one answers `409` with the code `cannot_remove_owner`.
- Removing a linked account takes its main account out of the rooms it was in only through that link.

## Guests

A guest is a workspace member with an end date, `expires_at`. Permission checks refuse a guest from the moment it passes, and the reconcile treats them as out of every room. Every 10 seconds, the `end_guests` job takes guests whose time is up out of their workspace, as an admin removing them would. Until it runs, the guest's devices still receive their rooms, so access ends on devices within about 10 seconds. Each run takes up to 100 guests, so it never holds up the emails and pushes in its lane for long, and a bigger group ends over the next few runs. A guest the job fails to remove is logged and tried again on the next run, without holding up the others. The audit log records it as `member.guest_ended`, with no actor.

## Suspension

`PUT /organisations/:id/members/:userId/suspension` suspends a person across the organisation, and `DELETE` on the same route lets them back in. Owners may call it, but not on themselves.

An owner cannot be suspended, so two owners can never suspend each other and leave the organisation with none.

A suspended person keeps their messages and their sources, but every projected row they have in the organisation goes: room memberships, reader rows, room list entries and admin rows. Their devices stop receiving the organisation's rooms. Letting them back in rebuilds the rows from the sources. A suspended managed account cannot sign in. Sessions stay, since one person can be in several organisations.

## Admin screens

Admin screens read over HTTP when they open. They are rarely needed offline. Since they are not synced, giving a role one of these permissions changes no stream. A role whose reach is shared rooms gets only the people and rooms it reaches ([Permissions](permissions.md#reach)).

| Route                                         | Who may call it                                                                | What it returns                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /workspaces/:id/members`                 | Roles with `member.list`: admins and managers                                  | Everyone in the workspace the caller's role reaches: a manager gets the people they share a room with, and owners. Name, email, role and its name (`role_name`), guest end date, linked account, managed, username, status, and which of the organisation's workspaces they are in, out of those the caller runs. |
| `GET /workspaces/:id/members/:userId/devices` | Roles with `member.list`: admins and managers, for people they reach           | Each phone the person is signed in on, newest seen first: platform, app version, whether notifications are allowed and it has a push token, when it signed in and was last seen. With `newestVersions`, the newest version anyone in the workspace runs on each platform.                                         |
| `GET /workspaces/:id/invites`                 | Roles with `member.invite`: admins                                             | Pending invites, each with its role's id and name.                                                                                                                                                                                                                                                                |
| `GET /rooms/:id/member-sources`               | Roles with `room.add_member`: admins, managers in their rooms, and room admins | Why each person is in the room: every source, who added it and when.                                                                                                                                                                                                                                              |
| `GET /workspaces/:id/rooms`                   | Roles with `room.list`: admins                                                 | Every room of the workspace, joined or not, with how many people are in it, its labels, the labels that bring people in, and when it last had a message. Support conversations are left out.                                                                                                                      |
| `GET /workspaces/:id/activity?beforeId=`      | Roles with `activity.read`: admins                                             | The activity log: 100 audit events at a time, newest first, made in the workspace or done across the organisation to someone in it, such as a suspension. Each carries the names of who did it and what it was done to, as they are now.                                                                          |

## Member health

The People screen shows whether each person will actually get messages, as `health` on each member from `GET /workspaces/:id/members`. It is read from their [devices](./push.md#devices) on live sessions:

| `status`            | Means                                                        |
| ------------------- | ------------------------------------------------------------ |
| `no_app`            | No device has signed in                                      |
| `notifications_off` | No device can be pushed to: permission off, or no push token |
| `inactive`          | No device has opened the app in 14 days                      |
| `ok`                | At least one device can be pushed to and was used lately     |

It also carries `lastSeenAt` and the `appVersions` their devices run, so an admin can spot someone on an old version, and the largest `firstSyncMs` and `databaseBytes` their devices reported.

A person's page goes further, as a checklist an admin can go down, from `GET /workspaces/:id/members/:userId/devices` and `statusChecklistOf` in `@jalwa/client/memberDevices`, red checks first, then orange:

| Check            | Green                                         | Orange                                                                | Red                              |
| ---------------- | --------------------------------------------- | --------------------------------------------------------------------- | -------------------------------- |
| Has the app      | Signed in on a phone                          |                                                                       | No phone; no phone checks follow |
| Notifications on | A phone can be pushed to                      |                                                                       | None can                         |
| Seen lately      | A phone opened Jalwa within 10 hours          | Within 36 hours                                                       | Longer ago                       |
| App up to date   | Each phone runs its platform's newest version | A phone is behind (`compareAppVersions`, `@jalwa/shared/appVersions`) |                                  |
| Email added      | They have an email address, for the digest    | They have none                                                        |                                  |

The timings are the pilot's, tighter than the 14 days of `inactive` above, which marks someone in the people list. The newest version is the newest any member of the workspace runs, so it needs no list of releases. Each phone is listed with its version, marked older when behind. Room details open the page from a member's menu, See their status, for those with `member.list`.

Delivery receipts come from the same devices: the notification service extension on iPhone, and the app woken by a data message on Android, move the room's received cursor. See [Reading](./messages.md#reading).

## CSV import and export

`GET /workspaces/:id/members.csv` downloads everyone in the workspace, for roles with `member.list`, in the columns an import reads, which `MEMBER_CSV_COLUMNS` in `@jalwa/shared/memberCsv` lists: `name`, `email`, `username`, `role`, `guest_until`, `labels`, `rooms`, `looked_after_by` and `owner`. Labels and rooms are named and separated by `;`. `rooms` holds only the rooms someone was added to themselves, as their labels and linked accounts bring the rest again. `looked_after_by` is the email of whoever looks after a managed account, or the username of a parent with a managed account of their own. Owners are in it, with `owner` set to `yes`, which an import reads past. A field that starts with `=`, `+`, `-` or `@` gets an apostrophe in front, so a spreadsheet does not run it as a formula.

An import takes the same columns, in any order, with `name` required, and up to 1,000 people:

| Route                                   | What it does                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /workspaces/:id/imports/preview`  | Checks each row and says how many rooms each person will join, and what is wrong. Changes nothing.           |
| `POST /workspaces/:id/imports`          | Starts the import and answers `202` with its id. A file with any problem is refused whole, naming each line. |
| `GET /workspaces/:id/imports/:importId` | How far it has got, with each row's result.                                                                  |
| `GET /workspaces/:id/imports`           | The latest 20 imports: who ran each, when, and how many rows went in or were refused. Never their slips.     |

- `role` holds a role's name, ignoring case, or `admin` or `member` from a file made before roles had names. Empty is a standard user. A role the admin may not give is a problem on that line, and so is any role but a standard user's for a managed account, whose role changes on its page afterwards, with its new password. The export writes each person's role by name.
- A row with an email sends an invite. A row with a username makes a managed account, or adds one already in another of the organisation's workspaces, from one the admin runs, with no new slip, giving it the row's labels and rooms in the same step. A row of a managed account can name in `looked_after_by` the email or username of someone already in the workspace, and is linked to them once it is in. Labels and rooms are found by name, ignoring case, `;` between them. Names need not be unique, so a name two rooms or two labels share is a problem on that line, never a guess.
- The `import_members` job does one row per transaction, saving each result with it, so a run that stops picks up at the next row and nothing holds the workspace.
- Invites from an import do not count towards the daily invite limits of the workspace and the inviter. Instead a workspace can start 5 imports a day. The limit of 5 invites a day to one address still applies.
- A row refused while importing, such as a username taken since the preview, is recorded with why, and the rest carry on. Each row acts as the admin who started it, as they can act then.
- The sign-in slips of the managed accounts go to the admin who ran the import, once it has finished, the first time they read it. Then they are wiped, and so are slips nobody read within a week.

## Bulk changes

`POST /workspaces/:id/members/bulk` changes up to 10,000 people (`BULK_CHANGE_PEOPLE_MAX`) at once, so a client sends a whole choice in one request and the backend takes all of it or none: `addLabelIds`, `removeLabelIds`, `addRoomIds` and `removeRoomIds`, with `roomHistory` for the rooms added. With `"preview": true` it changes nothing and says, for each person, how many rooms they would join and leave: "Adds Jane to 12 rooms". Otherwise it answers `202` with the same and hands the change to the `bulk_change` job. The job changes each room 500 people a transaction and each person's labels in a transaction of their own, so a large change never holds everyone at once. A part after the first takes the history period the first started, while it holds no message, so people added from when they join still share one.

- Each room is one transaction for everyone, so adding 30 people from when they join starts one history period.
- Each person's labels are one transaction for them. A label added from a group that takes one replaces the one they had from it.
- Taking a room away leaves anyone who is in it through a label, since a label is a unit.
- Every step can run again without changing more, so a run that stops is simply run again.

Managed accounts can be made with labels too: `POST /workspaces/:id/managed-accounts` takes `labelIds`, which needs `label.manage` as well.
