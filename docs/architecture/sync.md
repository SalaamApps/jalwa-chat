---
title: Syncing with PowerSync
sidebar_position: 15
---

# Syncing with PowerSync

PowerSync copies rows from the database's `sync` schema to each device and keeps them up to date. Devices read from their local copy. They write locally too, and the upload endpoint applies those writes on the server. See [The upload endpoint](./uploads.md).

## The config

PowerSync's config lives in `powersync/`, made with the PowerSync CLI:

| File               | What it holds                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `sync-config.yaml` | The sync streams: which rows each device receives.                                              |
| `service.yaml`     | The service: the app database, PowerSync's own storage, and the key it checks tokens with.      |
| `Dockerfile`       | The official image with both files copied in, so deploying the folder deploys a changed config. |
| `cli.yaml`         | Where the CLI finds the local instance, for `powersync validate`.                               |

## The streams

No stream names a role. Each reads rows the backend projects for the person, such as `room_reader` and `admin_workspace`, and the backend decides who gets those rows. So changing what a role may see changes no stream.

| Stream                                                                                 | Sends                                                                                                                                                                                                                                                                                                               | Buckets                                                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `me`                                                                                   | The person's own profile (`user_profile`), their organisation and workspace memberships, the workspace memberships of the linked accounts they look after, the workspaces they run, the invites they can accept (`pending_invite`), and their room list (`user_room`).                                              | One                                                                                         |
| `my_state`                                                                             | What they write for themselves: read cursors, room and app preferences, saved and scheduled messages, hidden people, private views and refused writes.                                                                                                                                                              | One                                                                                         |
| `room_content`                                                                         | Messages, room events, attachments, reactions, polls, votes, events, pins, forwards, tasks, who tasks and polls ask and member rows of each room they read, leaving out private replies in tasks' threads, through their `room_reader` rows, or their `member_period` rows for someone added from when they joined. | One per room, or one per history period                                                     |
| `admin_content`                                                                        | The same tables for every room of each workspace they run, through their `admin_workspace` rows.                                                                                                                                                                                                                    | One per workspace                                                                           |
| `task_threads`, `task_threads_sent`, `task_threads_run`                                | Private replies in tasks' threads, with their files and reactions, and responses and reviews. See [Tasks](./tasks.md#how-threads-reach-devices).                                                                                                                                                                    | One per workspace, per room someone sent a task in, and per room someone is a room admin of |
| `label_definitions`, `organisation_labels`, `admin_state`, `admin_organisation_labels` | Label groups and labels, who has labels for admins only, and shared views. See [Labels](./labels.md#how-labels-reach-devices).                                                                                                                                                                                      | One per workspace and one per organisation                                                  |
| `admin_summary`                                                                        | One row per room with its newest message, for an admin's room list once a workspace limits what admins hold. Empty in other workspaces.                                                                                                                                                                             | One per workspace                                                                           |
| `room_receipts`                                                                        | How far each member has read a room. Subscribed on demand while the room is open.                                                                                                                                                                                                                                   | One per open room                                                                           |

`me` and `my_state` have priority 1, so the room list arrives before any message.

A device's `workspace_member` holds the person's own rows and those of the linked accounts they look after, so a query for the person's own membership filters by `user_id`.

People who run a workspace have no `room_reader` rows, so their rooms come through `admin_content` alone and nothing reaches their device twice.

Someone added to a room from when they joined has no `room_reader` row for it. They get one bucket per history period they can read, keyed by `room_period_id`, so nothing from before they joined reaches them. The room's member rows always sit in its current period, so they still get the whole member list. See [History from when someone joins](./rooms-and-membership.md#history-from-when-someone-joins).

A broadcast room can hide its members from each other (`app.room.members_hidden`). Everyone but the room's admins and the people who run the workspace then stops seeing the others, and two marks carry that:

- `projectRoomReaders` sets `sees_members` false on their `room_reader` or `member_period` rows. The room then leaves `room_content` for them and comes through `hidden_room_content`, which has no join or leave lines, and of reactions, votes, acknowledgements and task and poll recipients only their own, one more bucket per hidden room. Each room is in one of the two streams, so a person still has one bucket per room. The rows they had drop off their devices.
- `projectMemberVisibility` marks their member rows `hidden_from_members`. `hidden_room_content` leaves those rows out, and `my_state` sends each person their own. A row whose mark changes moves to the room's current period, as every member row write does.

Both follow the same rule, so keep them in step. They run when the room changes, when its members or admins change, and from `refreshWorkspaceAccess` when someone starts or stops running the workspace.

`room_receipts` is the only stream the app subscribes to itself:

```ts
const subscription = await db.syncStream('room_receipts', { room_id: roomId }).subscribe()
// When the room closes
subscription.unsubscribe()
```

It sends a room's receipts to a reader whose `room_reader` or `member_period` row has `sees_receipts`, and to anyone who runs the room's workspace. Every reader has `sees_receipts` except members of a broadcast room who can neither post in it nor see anyone's message info (`message.view_info_any`). Anyone else gets nothing, whatever room id they pass. Each of its lookups names the subscribed room, so it returns at most one row. PowerSync counts the rows lookups return towards a limit of 1,000 per person, for every subscription and for a day after the app lets go, so a lookup returning all of someone's rooms would stop their sync after a few dozen rooms opened.

### Changing the streams

Deploying a changed `sync-config.yaml` makes every device download everything again, so add a table to the config in the same release as the table, and do not add streams in case they are needed later.

A new nullable column on a synced table needs no config change, since the streams select `*`. PowerSync does not replicate the table again. Rows written after the migration carry the column, and older rows show it empty on devices until they are next written. So a new column must mean the same thing empty as it does for existing rows, or the release must touch the config to make devices download everything again.

The integration test `tests/integration/sync/syncConfig.test.ts` checks that every table and column the config names exists, that every table in the `sync` schema is read by some stream, and that each has an `id` column. `npx powersync@0.10.3 validate --validate-only=sync-config` checks the config against a running instance.

### The publication

PowerSync reads changes through a Postgres publication named `powersync`. The backend creates it, or adds any new table in the `sync` schema to it, each time it runs migrations. So the backend must start before PowerSync whenever the schema changes.

## Tokens

A device needs a token to connect to PowerSync. The backend signs it, and PowerSync checks it with the backend's public key.

1. The app calls `GET /sync/token` with its session token.
2. The backend returns a token signed with `POWERSYNC_PRIVATE_KEY`, when it expires, the PowerSync URL, and the key the web app encrypts its database with (see [Authentication](./authentication.md#a-passcode-on-a-web-session)):

   ```json
   {
     "token": "<JWT>",
     "expiresAt": "2026-11-18T10:05:00.000Z",
     "powerSyncUrl": "https://sync.example.com",
     "databaseKey": "<64 hex characters>"
   }
   ```

3. The app connects to PowerSync with the token. PowerSync reads the public key from `GET /sync/jwks.json` and checks the signature, the audience and the expiry.

The token is a JWT signed with EdDSA, using an Ed25519 key. Its `sub` is the user id, which the sync streams use to pick the user's rows. `aud` is `POWERSYNC_AUDIENCE`, `powersync` by default.

A token lasts five minutes. The PowerSync SDK asks the app for a new one before the old one runs out, so a session that is signed out stops syncing within five minutes. `createConnector` gives the same token again for two minutes after fetching it, so connecting again soon after, or asking for one early, costs no request. It times that on the device's own clock rather than by the token's expiry, which a device with the wrong time would misread. Removing someone from a room takes effect at once, because the streams decide access from rows in the database, not from the token.

### Making the key

```sh
npm run generate-powersync-key -w @jalwa/backend
```

This prints a private key as a JWK with a `kid` that includes the date. Set it as `POWERSYNC_PRIVATE_KEY`. Keep it secret. Anyone with it can sign tokens for any user.

Without the key, the backend still starts but logs a warning, and `/sync/token` and `/sync/jwks.json` return 404.

### Changing the key

Set a new `POWERSYNC_PRIVATE_KEY`, restart the backend, then restart PowerSync so it loads the new key set. Connections using a token signed with the old key fail their next check, and the app fetches a new token and reconnects.

## Limiting what an admin's device holds

Admins' devices hold every room of their workspace to start with, through `admin_content`. A workspace that is too much for a phone can limit that, with no change to the sync config, so no device downloads everything again:

```http
PUT /workspaces/:id/admin-devices
{ "holdAll": false }
```

Only owners may, with `organisation.edit`, deciding from what devices report about their first sync and database size.

- Turned off, `admin_workspace.holds_all` is false for the workspace's admins, which stops their workspace bucket. They get reader and task reply rows for the rooms they joined, as members do, and `room_summary` rows for every room, so the room list shows previews.
- `POST /rooms/:id/open` brings a room an admin has not joined onto their devices, through its own bucket with its task replies, until 14 days after they last opened it. The hourly `expire_room_opens` job takes it off again. Only an admin of the room's workspace may open one, so a member added from when they joined cannot read earlier periods this way. Elsewhere the route changes nothing.
- Each room's summary is recomputed when a message is posted, edited, deleted or removed outside a thread, and written only when it changed.
- Turned on again, the summaries and opened rooms go, and the workspace bucket carries every room once more.

## Testing the streams

`npm run test:powersync -w @jalwa/backend` runs the stream tests against the compose stack, with PowerSync and the real sync config. Start it first with `docker compose up -d --build --wait`. CI runs them on every push, since a change to the sync config makes every device download everything again.

- **Parity**: for each person and each message, PowerSync sends the message exactly when `can(actor, 'room.read')` and `canReadPeriod` say they read it, across members, someone added from when they joined, and admins.
- **Private task replies**: a reply reaches the person it is about, the task's sender and admins, and nobody else asked by the task.
- **Buckets**: a member gets one more bucket for each room they join, and someone who runs the workspace reads every room through one.
