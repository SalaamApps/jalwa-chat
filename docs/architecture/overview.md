---
title: Overview
sidebar_position: 1
---

# Architecture overview

The repository uses npm workspaces.

| Folder            | What it holds                                                                     |
| ----------------- | --------------------------------------------------------------------------------- |
| `apps/backend`    | The Hono server, its migrations, background jobs and tests.                       |
| `apps/mobile`     | The Expo app for iPhone and Android. See [Mobile app](mobile/overview.md).        |
| `packages/shared` | Code the backend and the app both import: permissions, limits and upload schemas. |
| `powersync`       | PowerSync's service config and sync streams, made with the PowerSync CLI.         |
| `docs`            | This documentation.                                                               |

Pages in this section describe what is built.

## How data moves

1. The backend writes every table. Tables in the `app` schema stay on the server. Tables in the `sync` schema are copied to devices.
2. PowerSync reads changes to the `sync` schema from Postgres and sends each device the rows its streams give it. See [Syncing with PowerSync](./sync.md).
3. The app reads and writes its own copy. PowerSync queues each local write and the app sends the queue to the backend's upload endpoint, which applies it through the same actions as the HTTP routes. See [The upload endpoint](./uploads.md).
4. Screens that are rarely needed offline, such as the People screen, read over HTTP.
