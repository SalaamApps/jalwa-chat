---
title: Background jobs
sidebar_position: 12
---

# Background jobs

Everything the backend does in the background is a row in `app.job`, run by one worker loop. There is no queue library and no Redis. Hosting Jalwa needs only Postgres, PowerSync and file storage.

Jobs live in Postgres so that an action can add a job inside the transaction that makes the change. The job then exists if and only if the change happened. A queue outside the database always has a gap. A job added before the commit can run for a change that rolled back. A job added after the commit is lost if the backend crashes in between.

## Adding a job

```ts
await enqueue(trx, sendEmailJob, { to, subject, text })
await enqueue(trx, projectRoomReceiptsJob, { roomId }, { key: `project_room_receipts:${roomId}`, dueAt })
```

`enqueue` checks the payload against the kind's schema and adds the row in the caller's transaction.

- `dueAt` delays the job.
- `key` makes the job exist once. Adding it again while it waits keeps one row, due at the earlier of the two times. That is how many cursor moves in a room cost one receipts update.
- Adding a keyed job again while it runs sets it to run again once it finishes. The run may have read the database before the new change, so it would otherwise miss that change. Adding it again after it failed clears the failure and starts its attempts again.

## The worker

The worker starts inside the backend process. Every second, each lane runs up to 20 due jobs, one after another. It takes each with `FOR UPDATE SKIP LOCKED` just before running it and sets its lease then, so a job waiting behind slow ones is never taken by a second instance. Several backend instances can share the table, and each job runs once.

| Lane          | For                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `urgent`      | Anything a person waits for, such as emails and receipts, and ending guests, which takes away access. |
| `bulk`        | Imports, reconciles and clean-ups.                                                                    |
| `maintenance` | Long work, such as the daily repair.                                                                  |

The lanes take jobs separately: `urgent` for what a person waits for, `bulk` for imports, reconciles and clean-ups, and `maintenance` for long work such as the daily repair. A large import never holds back an email, and the repair never holds back an import.

- A job that succeeds is deleted.
- A job that throws runs again after its kind's backoff. Once it runs out of attempts it stays, with `failed_at` and `last_error` set, for someone to look at.
- `locked_until` is a lease. If a worker dies mid-job, another picks the job up once the lease passes.
- A recurring job has one row, keyed by its name. After each run the row moves on to its next time instead of being deleted. A recurring job never runs out of attempts, and the backend adds any recurring row that is missing when it starts, so a failure cannot end the chain.

## Kinds

Each kind is a file in `apps/backend/src/jobs/kinds` and is listed in `jobKinds.ts`. A kind has a name, a lane, a payload schema, a number of attempts, a lease, a backoff and a run function.

| Kind                      | What it does                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send_email`              | Sends an email, such as an invite.                                                                                                                                                                   |
| `project_room_receipts`   | Brings a room's receipts in step with its read cursors, a few seconds after the first change.                                                                                                        |
| `clean_up`                | Every hour, removes ended rate-limit windows, old sign-in codes, old finished invites, rejected writes older than 30 days, and uploads never attached, with their bytes.                             |
| `end_guests`              | Every 10 seconds, takes guests whose end date has passed out of their workspace, and deletes the account of one left in no organisation (`account.guest_deleted`). See [Guests](./people.md#guests). |
| `move_members_to_period`  | Moves a room's member rows into its current history period after it changes.                                                                                                                         |
| `refresh_label_copies`    | Rewrites the label ids copied onto member rows and room list entries after a label changes.                                                                                                          |
| `refresh_role_holders`    | Brings everyone who has a role in step after an owner changes what it allows or whom it reaches. See [Changing roles](./permissions.md#changing-roles).                                              |
| `send_scheduled_message`  | Posts a scheduled message when it falls due.                                                                                                                                                         |
| `remove_expired_messages` | Every minute, archives and removes messages past their room's auto-delete time.                                                                                                                      |
| `delete_due_rooms`        | Every minute, deletes rooms whose chosen day has come.                                                                                                                                               |
| `remove_room_content`     | Archives and removes a deleted room's messages in batches, then the rest of what it kept.                                                                                                            |

Never remove a kind while jobs of it may be waiting. A job whose kind is missing fails.

## Adding a kind

1. Write `src/jobs/kinds/yourJob.ts` with `defineJobKind`.
2. Add it to the list in `src/jobs/jobKinds.ts`.
3. Call `enqueue` from the action that needs it, inside the action's transaction.
4. Test the run function, and the action that adds it.

## In tests

`createTestApp` returns `runDueJobs()`, which runs every due job with the test mailer, as the worker would.

## Repair and alerts

`repairOrganisation` rebuilds every projected row of one organisation with the same code the actions run: each room's members, readers, summary and support inbox row, each workspace's access rows, and each person's label copies, profile and pending invites. It answers how many synced rows it changed, counted by a Kysely plugin from what each write affected. Projections write only differences, so a clean organisation gives 0. A test runs many kinds of action and asserts the repair then changes nothing.

It works one room per transaction, then each workspace, then the organisation's people, with a short pause between, so nothing holds the organisation and PowerSync keeps up. Data brought in from elsewhere is projected the same way: write the `app` rows, then run the repair for that organisation.

The daily `repair` job runs it for every organisation, then raises an alert:

- when it changed any rows, since that is drift a fix should explain;
- for anyone whose devices sync 800 buckets or more, so the limit in `service.yaml` is raised before they reach PowerSync's 1,000, past which their whole sync fails;
- for any organisation that stored more than 5 GB of files in the last day.

A job that changes who can read what, such as a bulk change, an import, a label refresh, a move to a new history period or removing a deleted room, alerts when it fails for good.

An alert is logged with `[ALERT]` in front, for log-based alerting, and emailed to `ALERT_EMAIL` when it is set.
