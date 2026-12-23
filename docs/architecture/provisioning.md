---
title: Sign-up and provisioning
sidebar_position: 13
---

# Sign-up and provisioning

The same code runs a server someone hosts themselves and the hosted service sold by subscription. Two settings make the difference.

| Setting                | Hosting it yourself                                               | The hosted service                                                        |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `SIGNUP`               | `open`, the default. Anyone signed in can create an organisation. | `closed`. `POST /organisations` does not exist.                           |
| `PROVISIONING_API_KEY` | Unset. The `/provisioning` routes do not exist.                   | Set to a long random string. The routes accept this key and nothing else. |

## The provisioning API

The hosted service's billing service is private and lives outside this repository. It calls these routes with `Authorization: Bearer <PROVISIONING_API_KEY>`. A signed-in person's session is refused, even an owner's. Nothing about plans, prices or payment is in the backend, and none of these routes read messages.

| Route                                                  | What it does                                                                                                                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /provisioning/organisations`                     | Creates `{ name, handle, ownerEmail, timeZone, externalId? }`, with a first workspace of the same name, and emails the owner to sign in. See [Asking twice](#asking-twice).                                   |
| `GET /provisioning/organisations?limit=100&after=<id>` | Lists organisations with their external id, read-only time, member count, workspace count, stored bytes, owners' email addresses and [activity](#activity). Pages by id; `next` is the id to pass as `after`. |
| `GET /provisioning/organisations/:id`                  | The same for one organisation.                                                                                                                                                                                |
| `PUT /provisioning/organisations/:id/read-only`        | Makes it read-only.                                                                                                                                                                                           |
| `DELETE /provisioning/organisations/:id/read-only`     | Makes it writable again.                                                                                                                                                                                      |

### Asking twice

`externalId` is the outside system's id for the organisation, such as the billing subscription's, kept in `app.organisation.external_id`, unique. A second request with the same one answers `200` with the organisation already made, its first workspace and its first owner, rather than `201`, and emails nobody. The workspace and owner are `null` if they're gone by then. So the billing service can retry a request whose answer it never got without making a second organisation, even with another handle. Two requests at the same moment can't both make one: the second fails on the unique index, and the route asks once more, which finds the first one's organisation.

### Activity

Each organisation also comes with counts for the hosted service's own admin pages. None reads a message's content.

| Field                                   | What it counts                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `active_people_7d`, `active_people_30d` | Members with a session used in the last 7 or 30 days, kept to the minute as each request uses one. |
| `last_active_at`                        | The latest of those times, or `null` when no member has ever signed in.                            |
| `messages_30d`                          | Messages sent in its workspaces in the last 30 days, deleted ones too.                             |

A session belongs to a person rather than an organisation, so someone in two organisations counts as active in both.
The message count uses the index `message_workspace_id_created_at`.

Billing is flat, per organisation. A subscribed organisation has no limit on workspaces, people, messages or files, so the counts are information rather than a meter.

## Read-only organisations

`app.organisation.read_only_at` is set while an organisation has not paid.

- Everything can still be read, and nobody is signed out. Nothing new can be written, and nothing is deleted. Clearing it puts everything back as it was.
- HTTP requests that write are refused at once with `403`.
- Uploads from devices are accepted for seven days after `read_only_at`. A phone that was offline when the organisation became read-only may hold messages its owner wrote without knowing. After seven days an upload comes back as a rejected write, so the device's queue never gets stuck. Nothing stops a modified app writing during those seven days.
- Making it read-only again while it already is keeps the first time, since the grace counts from it.
- The time is copied onto each member's own `sync.organisation_member` row, so the app can say why and grey out the composer.
- Scheduled messages, reminders and digests carry on, since their authors wrote them while they could.

The check costs nothing extra, since every write already passes through `can`, which refuses writes in a read-only organisation.
