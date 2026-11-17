---
title: Testing
sidebar_position: 2
---

# Testing

The backend's tests live in `apps/backend/tests`, apart from the code they test.

| Folder         | What it tests                                                               | Database |
| -------------- | --------------------------------------------------------------------------- | -------- |
| `unit/`        | Pure functions, such as permission checks and parsing. No I/O.              | None     |
| `integration/` | Actions and the upload layer against a real Postgres. Mirrors `src/`.       | Real     |
| `e2e/`         | Whole requests through the HTTP app, from signing in to reading the result. | Real     |
| `harness/`     | Code the tests share: database setup and factories. It holds no tests.      |          |

## Running them

```sh
npm test                                         # everything
npm run test:unit -w @jalwa/backend              # one project
npx vitest run tests/integration/rooms -w ...    # one folder, from apps/backend
```

Integration and e2e tests need Docker. Before they run, the tests start a disposable Postgres container, migrate a template database and stop the container at the end. Set `TEST_DATABASE_URL` to an admin connection string to use a Postgres you already run instead, as CI does.

## A database per test file

Each test file calls `setupTestDatabase()`, which copies the template database into a new one for that file and drops it when the file finishes. Copying a template takes a few milliseconds, so files run in parallel and never see each other's rows.

```ts
const testDatabase = setupTestDatabase()

it('should ...', async () => {
  const users = await testDatabase.db.selectFrom('app.user').selectAll().execute()
})
```

## What to test

- Name each test after the scenario it guards against, as `it('should ...')`.
- Test the rejection paths, not only the success path.
- Test retries and replays: a request that arrives twice must do the work once.
- Mock as little as possible. Tests run against real Postgres.
