---
title: Background jobs
sidebar_position: 12
---

# Background jobs

Everything the backend does in the background is a row in `app.job`, run by one worker loop. There is no queue library and no Redis. Hosting Jalwa needs only Postgres, PowerSync and file storage.

The reason for Postgres is one property: an action adds a job inside the transaction that makes the change, so the job exists if and only if the change happened. A queue outside the database always has a gap. Adding the job before the commit can run it for a change that rolled back. Adding it after, a crash in between loses it.

## Adding a job

```ts
await enqueue(trx, sendEmailJob, { to, subject, text })
await enqueue(trx, projectRoomReceiptsJob, { roomId }, { key: `project_room_receipts:${roomId}`, dueAt })
```

`enqueue` checks the payload against the kind's schema and adds the row in the caller's transaction.

- `dueAt` delays the job.
- `key` makes the job exist once. Adding a second job with the same key changes nothing while the first waits, which is how many cursor moves in a room cost one receipts update.

## The worker

The worker starts inside the backend process. Every second, each lane takes up to 20 due jobs with `FOR UPDATE SKIP LOCKED`, sets their lease and runs them. Several backend instances can share the table, and each job runs once.

| Lane     | For                                                       |
| -------- | --------------------------------------------------------- |
| `urgent` | Anything a person waits for, such as emails and receipts. |
| `bulk`   | Imports, reconciles, repairs and clean-ups.               |

The lanes take jobs separately, so a large import never holds back an email.

- A job that succeeds is deleted.
- A job that throws runs again after its kind's backoff. Once it runs out of attempts it stays, with `failed_at` and `last_error` set, for someone to look at.
- `locked_until` is a lease. If a worker dies mid-job, another picks the job up once the lease passes.
- A recurring job has one row, keyed by its name. After each run the row moves on to its next time instead of being deleted. A recurring job never runs out of attempts, and the backend adds any recurring row that is missing when it starts, so a failure cannot end the chain.

## Kinds

Each kind is a file in `apps/backend/src/jobs/kinds` and is listed in `jobKinds.ts`. A kind has a name, a lane, a payload schema, a number of attempts, a lease, a backoff and a run function.

| Kind                    | What it does                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `send_email`            | Sends an email, such as an invite.                                                                                                   |
| `project_room_receipts` | Brings a room's receipts in step with its read cursors, a few seconds after the first change.                                        |
| `clean_up`              | Every hour: removes ended rate-limit windows, old sign-in codes, old finished invites, and uploads never attached, with their bytes. |

Never remove a kind while jobs of it may be waiting. A job whose kind is missing fails.

## Adding a kind

1. Write `src/jobs/kinds/yourJob.ts` with `defineJobKind`.
2. Add it to the list in `src/jobs/jobKinds.ts`.
3. Call `enqueue` from the action that needs it, inside the action's transaction.
4. Test the run function, and the action that adds it.

## In tests

`createTestApp` returns `runDueJobs()`, which runs every due job with the test mailer, as the worker would.
