---
title: The upload endpoint
sidebar_position: 14
---

# The upload endpoint

The app writes to the database on the phone. PowerSync queues each local write and hands the queue to the app's `uploadData`, which sends it to the backend. The backend applies each write through the same action an HTTP route would call, so both paths apply the same rules.

## The request

```http
POST /sync/upload
Authorization: Bearer <session token>

{
  "schema_version": 1,
  "client_id": "<PowerSync client id>",
  "crud": [
    { "op_id": 1, "op": "PUT", "type": "message", "id": "<uuid>", "tx_id": 7, "data": { "room_id": "...", "content": "Hi", "client_created_at": "..." } },
    { "op_id": 2, "op": "PUT", "type": "attachment", "id": "<uuid>", "tx_id": 7, "data": { "message_id": "...", "stored_file_id": "...", "position": 0, "kind": "image", "name": "photo.jpg" } }
  ]
}
```

Each entry in `crud` is PowerSync's `CrudEntry.toJSON()`: `op` is `PUT`, `PATCH` or `DELETE`, `type` is the table, `data` holds the columns written, and `tx_id` is the local transaction. A batch holds up to 1,000 entries and 8 MB. A larger request gets `413` with the code `request_too_large`. The app splits its queue into batches under both limits, set in `packages/shared/src/uploads/UploadBatch.ts`. One entry is under 100 KB, so every write fits in a batch.

The response says what happened:

```json
{ "applied": 2, "rejected": 1, "parked": 0 }
```

## How a batch is applied

1. An app below `MIN_UPLOAD_SCHEMA_VERSION` gets `426` with the code `upgrade_required`, and nothing is applied. The app shows an update screen and keeps its queue until it is updated, so no write is dropped. `GET /sync/version` tells the app both versions before it uploads.
2. An app above the backend's current version, as when an app update ships before the backend's, gets `503` with the code `app_newer_than_server`. Nothing is applied, and the device sends the batch again later.
3. Entries from an older schema version are translated to the current shape, one version at a time, by the functions in `apps/backend/src/sync/translations/translations.ts`. An action only ever sees the current shape.
4. The entries are split into their local transactions, in the device's order.
5. Each local transaction runs as one backend transaction. The app writes a message in one local transaction with its files, poll, task, event or forward, so they commit together or are rejected together.

What happens when a local transaction fails depends on why:

| Failure                                                          | What happens                                                                                                                                                                                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It breaks a rule: a permission, a schema check, a missing parent | It rolls back alone. Each of its writes becomes a rejected write. The rest of the batch carries on, and the request succeeds.                                                                                                     |
| The file it attaches has not finished uploading                  | The request fails, and the device sends the batch again later. It is never parked. A file still missing an hour after its upload URL was asked for is rejected with `file_never_uploaded`, so the rest of the queue goes through. |
| Anything unexpected, such as a bug                               | The request fails after the transactions before it committed. The device sends the batch again.                                                                                                                                   |
| It failed unexpectedly 5 times over at least 10 minutes          | It is parked. Each write becomes a rejected write saying "Couldn't send", and the rest goes through.                                                                                                                              |
| The backend could not reach the database or storage              | The request fails, and the failure is not counted towards parking.                                                                                                                                                                |

Failures are counted per person, device and local transaction. The device id comes from the device, so counting it per person stops one person's failures from parking another's writes.

An upload never leaves the device's queue stuck. A write that will never apply is always answered with success sooner or later, so one bad write cannot stop a device receiving messages.

## Rejected writes

`sync.write_rejection` holds one row per refused write, synced to its author's devices:

| Column                              | Meaning                                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table_name`, `row_id`, `operation` | Which write.                                                                                                                                          |
| `reason_code`                       | The named exception's code, such as `forbidden` or `edited_elsewhere`.                                                                                |
| `reason`                            | A sentence the app can show.                                                                                                                          |
| `content`                           | What the device sent, so a refused message shows as "Not sent" with Copy and Try again rather than vanishing when PowerSync rolls the local row back. |

The person dismisses a rejection by deleting its row on the device, which uploads as a `DELETE` of `write_rejection`. Rejections nobody dismissed are removed after 30 days.

## Replays

The device may send the same batch more than once, for example when a response is lost. Every write can be replayed:

- A create uses the device's id, so the second time finds the row. If it is the author's own, it counts as applied. If someone else owns the id, it is rejected with `id_conflict`.
- An edit carries the `edited_at` it sets, so a replay finds its own result and counts as applied.
- A reaction, vote, preference, saved message or read cursor takes its id from its key, and the later write wins, or the cursor only moves forward.
- A delete of something already gone changes nothing.
- A delete of a reaction, vote, saved message, task response or hidden person may carry the device's time it was made, as `data.deleted_at`. One older than the row, which another device set since, changes nothing, so a phone that was offline cannot take back what a tablet did later. An older app sends no time, and its delete applies.
- A refused write is refused again, but its `write_rejection` row is recorded once.

## Tables a device writes

| Table                     | `PUT`                                                          | `PATCH`                                                                   | `DELETE`      |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------- |
| `message`                 | Posts                                                          | `deleted_at` deletes; `content` with `edited_at` and `edit_base_at` edits | Deletes       |
| `attachment`              | Attaches a file                                                | Refused                                                                   | Refused       |
| `message_reaction`        | Sets                                                           | Changes the emoji                                                         | Removes       |
| `poll`                    | Adds, with who it asks to vote, if anyone                      | `closed_at` closes; anything else is refused                              | Refused       |
| `poll_vote`               | Votes                                                          | Changes the vote                                                          | Takes it back |
| `calendar_event`          | Adds an event, with its message in the same transaction        | Its author changes it; `cancelled_at` cancels or puts it back on          | Refused       |
| `todo`                    | Adds a task, with its message in the same transaction          | `due_at` changes the due date; `closed_at` closes                         | Refused       |
| `todo_response`           | Marks it done                                                  | Changes when                                                              | Takes it back |
| `todo_review`             | Reviews                                                        | Changes the verdict                                                       | Refused       |
| `message_pin`             | Pins                                                           | Refused                                                                   | Unpins        |
| `message_acknowledgement` | Acknowledges an @important message                             | Refused                                                                   | Refused       |
| `message_forward`         | Forwards, with the copy as a `message` in the same transaction | Refused                                                                   | Refused       |
| `read_cursor`             | Sets                                                           | Moves forward                                                             | Refused       |
| `room_preference`         | Sets                                                           | Changes                                                                   | Refused       |
| `user_preference`         | Sets                                                           | Changes                                                                   | Refused       |
| `scheduled_message`       | Schedules                                                      | Changes the text or the time                                              | Cancels       |
| `saved_message`           | Saves                                                          | Changes the reminder, or marks it done                                    | Unsaves       |
| `hidden_person`           | Hides                                                          | Refused                                                                   | Shows again   |
| `unheard_voice_note`      | Refused                                                        | Refused                                                                   | Marks heard   |
| `write_rejection`         | Refused                                                        | Refused                                                                   | Dismisses     |

The server alone adds `unheard_voice_note` rows: `addAttachment` adds one for the author of the message an audio file replies to, unless that's the note's own author or someone who left the room (`addUnheardVoiceNote`). The device deletes its person's row when they play the note (`markVoiceNoteHeard`), and only their own. A write to any other table is rejected with `unknown_table`. A refused operation is rejected with `not_allowed`.

Each table's columns are checked against the schemas in `packages/shared/src/uploads/tableSchemas.ts`, which the app imports too. Columns the backend sets, such as `seq`, `week` and `workspace_id`, are ignored if a device sends them.

## A read-only organisation

Uploads pass `via: 'upload'` to every permission check. For seven days after an organisation becomes read-only, uploads are accepted, since a phone may have queued them offline. After that they are rejected.

## Rate limit

One person may upload 5,000 writes a minute. Over that, the request gets `429` and the device tries again later. When a batch stops at a write that is still waiting, such as a file still uploading, the writes it did not reach are not counted, so sending the same batch again costs only what was done.

Each local transaction reads the person's access again, so a write that changes it, such as an admin's first post in a room they had not joined, counts for the writes after it.

## Adding a table

1. Add the table's columns to `packages/shared/src/uploads/tableSchemas.ts`.
2. Write `apps/backend/src/sync/handlers/<table>Handler.ts`, calling the same action an HTTP route would, with `{ via: 'upload' }`.
3. Add it to `TABLE_HANDLERS` in `apps/backend/src/sync/handlers/tableHandlers.ts`.
4. Test every operation the table takes and every one it refuses, in `apps/backend/tests/integration/sync/tables`.

## Changing an upload's shape

The backend accepts every shape sent by an app released in the last 12 months.

1. Raise `CURRENT_UPLOAD_SCHEMA_VERSION` in `packages/shared/src/uploads/uploadSchemaVersion.ts`.
2. Add a translation from the old version in `apps/backend/src/sync/translations/translations.ts`.
3. Raise `MIN_UPLOAD_SCHEMA_VERSION` only when the oldest app still in use is newer than the shape you drop.
