---
title: Overview
sidebar_position: 1
---

# Architecture overview

The repository uses npm workspaces.

| Folder            | What it holds                                                                     |
| ----------------- | --------------------------------------------------------------------------------- |
| `apps/backend`    | The Hono server, its migrations, background jobs and tests.                       |
| `packages/shared` | Code the backend and the app both import: permissions, limits and upload schemas. |
| `docs`            | This documentation.                                                               |

The [backend rewrite plan](../plans/backend-rewrite-plan.md) explains the design. Pages in this section describe what is built.
