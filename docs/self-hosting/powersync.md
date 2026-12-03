---
title: PowerSync
sidebar_position: 4
---

# PowerSync

PowerSync runs from `powersync/Dockerfile`, which copies `powersync/service.yaml` and `powersync/sync-config.yaml` into the official image. Settings that differ between servers come from the environment.

## Deploy in Coolify

Add a second application from the repository:

| Setting             | Value         |
| ------------------- | ------------- |
| Build pack          | Dockerfile    |
| Base directory      | `/powersync`  |
| Dockerfile location | `/Dockerfile` |
| Port                | `8080`        |

Give it a domain, such as `https://sync.example.com`, and set the backend's `POWERSYNC_URL` to it.

Turn off automatic deploys for this application. It must deploy after the backend, as [Deploying after the backend](#deploying-after-the-backend) sets up.

## Environment

| Variable                 | Example                                                    | What it is                                                                                             |
| ------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `PS_DATA_SOURCE_URI`     | `postgres://powersync:...@<db host>:5432/jalwa`            | The app database, as the [PowerSync role](./postgres.md#the-powersync-role).                           |
| `PS_DATA_SOURCE_SSLMODE` | `disable`                                                  | `disable` on Coolify's internal network. `verify-full` for a database reached over the internet.       |
| `PS_STORAGE_SOURCE_URI`  | `postgres://postgres:...@<storage db host>:5432/powersync` | [PowerSync's storage database](./postgres.md#powersyncs-storage-database).                             |
| `PS_STORAGE_SSLMODE`     | `disable`                                                  | As above.                                                                                              |
| `PS_JWKS_URI`            | `https://api.example.com/sync/jwks.json`                   | The backend's public key, which PowerSync checks device tokens against.                                |
| `PS_API_TOKEN`           | 64 random characters                                       | For the PowerSync CLI's admin calls. Nothing else uses it, but the service will not start without one. |

## Deploying after the backend

The backend's migrations create the tables and the publication PowerSync reads, so PowerSync deploys after each backend deploy. In Coolify, the backend can trigger it when it is done:

1. In Coolify, under Keys & Tokens, create an API token with only the `deploy` permission.
2. In the PowerSync application's Webhooks, copy the deploy webhook URL.
3. Add both to the backend's environment, as `COOLIFY_DEPLOY_TOKEN` and `POWERSYNC_DEPLOY_WEBHOOK`.
4. Set the backend's post-deployment command:

   ```sh
   until wget -qO- http://localhost:3000/health; do sleep 2; done; wget -qO- --post-data= --header "Authorization: Bearer $COOLIFY_DEPLOY_TOKEN" "$POWERSYNC_DEPLOY_WEBHOOK"
   ```

Coolify runs the command inside the new backend container. It waits until the backend answers `/health`, which happens only after the migrations have run, then asks Coolify to deploy PowerSync.

The token lets anyone who reads the backend's environment deploy your Coolify applications. If you would rather keep it off the server, deploy from CI instead. Call the backend's deploy webhook, wait for that deploy to finish, then call PowerSync's.

Each deploy restarts PowerSync, and devices reconnect within seconds. When the sync config has not changed, nothing is downloaded again.

## Compaction

PowerSync keeps every operation on a bucket until it is compacted. Compacting removes operations that later ones replaced, so a device syncing from scratch downloads less, and the text of a deleted message leaves PowerSync's storage.

Add a scheduled task to the PowerSync application in Coolify, with the schedule `0 * * * *` to run it every hour:

```sh
node service/lib/entry.js compact
```

The local stack in `compose.yaml` does the same with a `powersync-compact` service, which runs it every hour.

## Limits

A device may hold up to 1,000 buckets. A member gets one per room they read, so someone in more than about 990 rooms cannot sync at all. Raise the limits in `powersync/service.yaml` before anyone gets near them:

```yaml
api:
  parameters:
    max_buckets_per_connection: 2000
    max_parameter_query_results: 2000
```

## Check it

```sh
curl https://sync.example.com/probes/liveness
```

PowerSync's logs show `Replicating "sync".…` for each table on its first start, then `Activated new replication stream`.
