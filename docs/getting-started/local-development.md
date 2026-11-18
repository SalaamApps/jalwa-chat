---
title: Local development
sidebar_position: 1
---

# Local development

## Requirements

- Node.js, at the version in `.nvmrc`. With nvm, run `nvm install` in the repository root.
- Docker with Compose v2.20 or later.

## Install

```sh
nvm install
npm install
```

## Run everything in Docker

```sh
docker compose up --build
```

This starts Postgres, Mailpit, RustFS for file storage, the backend and PowerSync. The backend runs its migrations when it starts, then listens on http://localhost:3000. Check it with:

```sh
curl http://localhost:3000/health
```

Mailpit catches every email the backend sends, such as sign-in codes. Read them at http://localhost:8025.

RustFS stores uploaded files. Its console is at http://localhost:9001, and the access key and secret are in `compose.yaml`.

PowerSync listens on http://localhost:8080. It starts once the backend is healthy, since the backend's migrations create the publication PowerSync reads. It keeps its buckets in a second Postgres, `powersync-storage`. The backend signs device tokens with a key that is in `compose.yaml` and `.env.example` for local use only.

After changing `powersync/sync-config.yaml`, rebuild PowerSync and check the config against it:

```sh
docker compose up -d --build powersync
npx powersync@0.10.3 validate --validate-only=sync-config
```

`validate` only warns about an unknown column. The integration test `tests/integration/sync/syncConfig.test.ts` fails on one, and on any table in the `sync` schema the config does not read.

## Run the backend on your machine

To restart the backend on every change, run the other services in Docker and the backend on your machine:

```sh
docker compose up -d postgres mailpit storage
cp .env.example apps/backend/.env
npm run dev -w @jalwa/backend
```

`npm run migrate -w @jalwa/backend` runs pending migrations without starting the server.

PowerSync is left out above, since by default it fetches the backend's key from the backend container. To run it against the backend on your machine:

```sh
PS_JWKS_URI=http://host.docker.internal:3000/sync/jwks.json docker compose up -d --no-deps powersync powersync-storage
```

## Commands

Run these from the repository root.

| Command                | What it does                                                |
| ---------------------- | ----------------------------------------------------------- |
| `npm test`             | Runs every test. See [Testing](../contributing/testing.md). |
| `npm run typecheck`    | Type-checks every package with TypeScript 7.                |
| `npm run lint`         | Runs ESLint over every package.                             |
| `npm run format`       | Formats every file with Prettier.                           |
| `npm run format:check` | Fails if a file is not formatted.                           |
