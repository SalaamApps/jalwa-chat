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

This starts Postgres, Mailpit, RustFS for file storage, and the backend. The backend runs its migrations when it starts, then listens on http://localhost:3000. Check it with:

```sh
curl http://localhost:3000/health
```

Mailpit catches every email the backend sends, such as sign-in codes. Read them at http://localhost:8025.

RustFS stores uploaded files. Its console is at http://localhost:9001, and the access key and secret are in `compose.yaml`.

## Run the backend on your machine

To restart the backend on every change, run only Postgres in Docker:

```sh
docker compose up -d postgres mailpit storage
cp .env.example apps/backend/.env
npm run dev -w @jalwa/backend
```

`npm run migrate -w @jalwa/backend` runs pending migrations without starting the server.

## Commands

Run these from the repository root.

| Command                | What it does                                                |
| ---------------------- | ----------------------------------------------------------- |
| `npm test`             | Runs every test. See [Testing](../contributing/testing.md). |
| `npm run typecheck`    | Type-checks every package with TypeScript 7.                |
| `npm run lint`         | Runs ESLint over every package.                             |
| `npm run format`       | Formats every file with Prettier.                           |
| `npm run format:check` | Fails if a file is not formatted.                           |
