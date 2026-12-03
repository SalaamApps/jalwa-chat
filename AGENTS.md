# Jalwa

A local-first messaging app for schools and other organisations: a Hono backend, PowerSync, and an Expo app. This file is for anyone working in the repository, people and AI agents alike. The full docs are in [`docs/`](docs/index.md).

## Layout

| Folder            | What it holds                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `apps/backend`    | The Hono server, migrations, background jobs, the E2E seeder and the backend's tests.              |
| `apps/mobile`     | The Expo app for iPhone and Android.                                                               |
| `apps/web`        | A small web client for trying backend features by hand. Never ships to customers.                  |
| `packages/shared` | Code the backend and the apps share: permissions, limits, mentions, formatting and upload schemas. |
| `packages/client` | The device database's schema, and every query and local write the apps make.                       |
| `packages/hooks`  | React hooks that keep those queries live.                                                          |
| `powersync`       | PowerSync's service config and sync streams.                                                       |
| `docs`            | Developer docs, ready for Docusaurus.                                                              |
| `help`            | Help articles for the people using the app.                                                        |

## Commands

```sh
npm install                       # once, at the root
cp .env.example apps/backend/.env # once, for the seeder
docker compose up -d              # Postgres, Mailpit, file storage, the backend and PowerSync
npm run seed -w @jalwa/backend    # the people and rooms the app's Maestro flows sign in as
npm test                          # every workspace's tests
npm run typecheck && npm run lint && npm run format:check
cd apps/mobile && npx expo run:ios     # or run:android; see docs/getting-started/mobile.md
```

## Rules that matter most

- **Screens write no SQL.** Every read is a Kysely query in `@jalwa/client/queries` with a hook in `@jalwa/hooks`; every write is a function in `@jalwa/client/writes`. See [Client packages](docs/architecture/client-packages.md).
- **Permissions come from `can()`** in `@jalwa/shared/permissions`. Never compare a role; ESLint refuses it. Hiding a button is a convenience; the backend checks again.
- **The mobile prototype never goes on `main`.** It lives on the `prototype` branch in `prototypes/mobile`, as a design reference to copy from.
- **Every mobile feature ships with** Vitest tests for its logic, a Maestro flow run on the iPhone simulator and the Android emulator, its developer docs in `docs/`, and its help article in `help/`.
- **Native packages in `apps/mobile` go in with `npx expo install`**, so they match the Expo SDK.
- **Commits** are a short imperative subject line with no body and no trailers, such as `Add rooms table`.
- **Changes reach `main` by pull request once Jalwa is deployed**, and merge only when the checks pass, since a merge deploys. Until the first deployment, commit to `main`.
- **British spelling** in docs, help articles and the app's words.

## Where to read next

- [Mobile app: getting started](docs/getting-started/mobile.md) and [its architecture](docs/architecture/mobile/overview.md).
- [Conventions](docs/contributing/conventions.md), [testing](docs/contributing/testing.md) and [mobile conventions](docs/contributing/mobile.md).
- [Writing help articles](docs/contributing/help-articles.md).
