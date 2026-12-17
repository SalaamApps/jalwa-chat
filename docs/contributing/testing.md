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
cd apps/backend && npx vitest run tests/integration/domains/rooms   # one folder
```

Integration and e2e tests need Docker. Before they run, the tests start a disposable Postgres container and a disposable RustFS container for file storage, migrate a template database, and stop both at the end. To use servers you already run, as CI does, set `TEST_DATABASE_URL` to an admin connection string and `TEST_S3_ENDPOINT` to an S3-compatible endpoint whose access key is `jalwa-test` and secret is `jalwa-test-secret`.

The web app's Playwright flows are in `apps/web/e2e`. See [Web app](../architecture/web/testing.md#its-own-end-to-end-tests).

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

## Seeding for the app's end-to-end tests

The mobile app's end-to-end tests, written with Maestro, run against a backend holding a known set of people and messages. The seeder makes it:

```sh
docker compose up -d
cp .env.example apps/backend/.env   # once
npm run seed -w @jalwa/backend
```

It empties the database first, so every run starts from the same place, and it runs only on a database at `localhost`, `127.0.0.1`, `[::1]` or Compose's `postgres`, with no `host` or `hostaddr` in the URL's query, never with `NODE_ENV=production`. Apart from making the people and their passwords, it writes through the same actions the app's requests use, so everything a device syncs is as real use would leave it. Files from earlier runs stay in storage, unused. Messages are dated over the last three days and due dates are relative to now, so run it before each test run. `tests/integration/scripts/seedE2eData.test.ts` runs it twice, so a change that breaks it fails there first.

### Who signs in

Email accounts sign in with a code. Mailpit catches it, and a Maestro flow reads the newest email to that address with `http://localhost:8025/api/v1/search?query=to:member@jalwa.test&limit=1`. The newest match comes first, with the code in its `Snippet`. Seeding sends emails too, so a flow reads the email to its own address, after asking for the code, never just the latest message. Managed accounts sign in with the handle `greenfield`, their username and the password `jalwa-e2e-password`. Any other email address signs up as a new person, with no name yet.

| Person        | Signs in with                | Who they are                                                                        |
| ------------- | ---------------------------- | ----------------------------------------------------------------------------------- |
| Olivia Owen   | `owner@jalwa.test`           | Owner of Greenfield School. Gets reports about admins.                              |
| Adam Adeyemi  | `admin@jalwa.test`           | Admin of the North workspace. Answers support. Made every North room.               |
| Tara Thompson | `teacher@jalwa.test`         | Member, labelled Teacher, admin of 7B Parents, 7B Science and Football club.        |
| Priya Khan    | `parent@jalwa.test`          | Parent, the main account of Ali and Maya. Has an unread `@important` in 7B Parents. |
| Mo Rahman     | `member@jalwa.test`          | Member with unread messages, a mention, saves, settings and a refused write.        |
| Gina Garcia   | `guest@jalwa.test`           | Guest whose membership ends in 30 days. In Whole school and Football club.          |
| Sid Shah      | `suspended@jalwa.test`       | Was in Football club, then was suspended, so signing in shows no workspace.         |
| Tom Taylor    | `twoschools@jalwa.test`      | In North and South, and in a second organisation, Riverside Academy.                |
| Rita Reid     | `riverside-owner@jalwa.test` | Owner of Riverside Academy.                                                         |
| Ali Khan      | `greenfield` / `ali`         | Managed pupil linked to Priya, with unread in 7B Science. His hand-in was approved. |
| Maya Khan     | `greenfield` / `maya`        | Managed pupil linked to Priya. Has not handed in the volcano task.                  |
| Sam Patel     | `greenfield` / `sam`         | Managed pupil, not linked, with an admins-only label. His hand-in was sent back.    |
| No account    | `invited@jalwa.test`         | Invited to North and Football club, so the first sign-in offers the invite.         |

### What is there

- **Labels:** people labels in a Role group (Teacher, Parent, Pupil), an admins-only Needs follow-up label, and room labels in a Year group, which groups North's room list, and a Kind group.
- **Whole school:** everyone in North, with an `@all` message.
- **Staff room:** a reply, a message forwarded from 7B Parents, and an @important message from Adam for staff to acknowledge.
- **7B Parents:** a broadcast room, with an `@important` message and a pinned message.
- **7B Science:** formatting and `#tags`, reactions, a thread whose replies Sam has not read, a quoted reply, a poll with votes, a photo, a voice note with its waveform, a pinned PDF, an edited and a deleted message, and a mention of Mo. Its tasks: one closed, one due soon that Mo did and Priya marked done for Ali, one overdue that asks only the pupils, and one people hand in after sending their work in their thread.
- **Football club:** messages delete after 7 days, and a closed poll takes several answers. Mo muted it, marked it unread, hid Gina, and reported Sam's message.
- **Year 8 trip:** deletes itself in 14 days. Mo hid it.
- **Support:** Mo's conversation, with the message Mo reported and a question Adam answered, and Priya's, waiting for an answer. Priya reported Adam's `@all` message, which went to Olivia, since he runs the workspace.
- **Mo's own:** 7B Science pinned, quick reactions, quiet hours from 21:00 to 07:00, a label chip, saved messages with a reminder due, upcoming, done and none, and a scheduled message. Tara has a scheduled message too.
