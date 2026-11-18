---
title: Overview
sidebar_position: 1
---

# Self-hosting

Jalwa runs as three services, plus file storage and email:

| Service      | What it does                                                          | Built from                         |
| ------------ | --------------------------------------------------------------------- | ---------------------------------- |
| Postgres 18  | Holds everything. PowerSync reads its changes by logical replication. | The official `postgres` image      |
| Backend      | The HTTP API, uploads from devices, and background jobs.              | `apps/backend/Dockerfile`          |
| PowerSync    | Sends each device its rows and keeps them up to date.                 | `powersync/Dockerfile`             |
| File storage | Attachments. Any S3-compatible service.                               | AWS S3, Cloudflare R2, RustFS, ... |
| Email        | Sign-in codes and invites. Any SMTP server.                           | Your email provider                |

PowerSync also needs a database of its own for its buckets. It can be a second Postgres or a second database on the same server.

These pages use [Coolify](https://coolify.io), with each service deployed separately. Any host that runs Docker images works the same way.

1. [Postgres](./postgres.md)
2. [The backend](./backend.md)
3. [PowerSync](./powersync.md)

## Deploy order

The backend runs its migrations when it starts. The migrations also create the Postgres publication PowerSync reads, and add each new synced table to it. So every deploy goes in this order:

1. Deploy the backend, and wait until it is healthy.
2. Deploy PowerSync.

If PowerSync starts first with a sync config that names a table the migrations have not made yet, it fails to load the config. [PowerSync](./powersync.md#deploying-after-the-backend) shows how to have each backend deploy trigger PowerSync's.

## First deploy

1. Create the app database, with logical replication turned on, and PowerSync's storage database.
2. Make the key the backend signs device tokens with.
3. Deploy the backend.
4. Create the PowerSync role in the app database. It needs the `sync` schema the backend's migrations made.
5. Deploy PowerSync.
6. Sign in to the app and create your organisation.

## Updating

Pull the new version and deploy the backend, then PowerSync. A release that changes `powersync/sync-config.yaml` makes every device download all of its data again, so its release notes say so.
