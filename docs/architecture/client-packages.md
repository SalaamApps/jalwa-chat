---
title: Client packages
sidebar_position: 15.5
---

# Client packages

The web client and the Expo app read the same device database, so they share the code that reads and writes it.

| Package         | What it holds                                                                                                     | Runs in                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `@jalwa/shared` | Code the backend uses too: permissions, limits, mentions, formatting and upload schemas.                          | Everywhere                   |
| `@jalwa/client` | The device's tables and their Kysely types, the body of an upload, and every query and local write the apps make. | Browsers, phones and Node.js |
| `@jalwa/hooks`  | React hooks that keep those queries live with PowerSync's `useQuery`.                                             | The web client and the app   |

## The device's tables

`@jalwa/client/schema` declares each table the sync streams send, with every column. `tests/integration/sync/clientSchema.test.ts` in the backend fails when a table or column the streams send is missing, or when the schema declares one they do not, so a migration that adds a column fails until the schema has it.

SQLite has no booleans, arrays or dates, so a device holds booleans as `1` or `0`, arrays and JSON as text, and times as ISO text. `toUploadData` turns them back before upload, since the upload schemas check real types. The same test fails when a boolean or array a device uploads is missing from its lists.

`takeUploadBatch` takes the next request's worth of the device's queue for `POST /sync/upload`: whole local transactions, oldest first, up to the backend's limits of 1000 entries and 8 MB, so the backend applies each transaction whole. The app completes them once the request succeeds, and PowerSync calls again while more wait. A failed request sends the same transactions again, which the backend applies once. It reads the queue by calling its iterator's `next` rather than with `for await`, which on Hermes would need polyfills, and measures it with `TextEncoder`, which Hermes has built in.

## Queries and writes

The apps hold no SQL of their own. Every read is a Kysely query in `@jalwa/client/queries`, kept live by a hook in `@jalwa/hooks`, and every write is a function in `@jalwa/client/writes`, so the web client and the Expo app read the same rows and make the same local writes. On a device, PowerSync's Kysely driver runs them. The schema's types say every column may be null, so a query narrows the columns the backend always sets, and types a status column as its enum.

A write keeps the rows of one change in one local transaction, so the upload applies them together, such as a message with its files, poll and task. A row that is one per person per thing, such as a reaction or a read cursor, gets its id from `makeKeyedId`, as the backend expects. PowerSync's tables are views, which take no `ON CONFLICT`, so such a write updates the row when the device holds it and inserts it otherwise. The backend refuses such a row under any other id, and makes its own the same way, so the device finds, replaces and deletes it by that id alone. New ids come from `uuid`, which needs `crypto.getRandomValues`, so the Expo app imports `react-native-get-random-values` first.

A hook whose query takes a room or workspace leaves out rows of the last one, which `useQuery` keeps while the new query runs, so a screen never shows another room's rows for a moment. The schema indexes the columns the queries look up by: a room's messages and events by seq, the rows hung off a room's messages by room, each poll's votes, each task's answers, and room members by room and by person.

The tests in `packages/client/tests` run the queries and writes with Kysely on Node's own SQLite, against a view for each table in the schema written through `INSTEAD OF` triggers, as PowerSync's tables are, so a write a view refuses fails there too.
