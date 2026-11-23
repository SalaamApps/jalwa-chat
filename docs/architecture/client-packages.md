---
title: Client packages
sidebar_position: 15.5
---

# Client packages

The web client and the Expo app read the same device database, so they share the code that reads and writes it.

| Package         | What it holds                                                                                                                                                                                           | Runs in                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `@jalwa/shared` | Code the backend uses too: permissions, limits, mentions, formatting and upload schemas.                                                                                                                | Everywhere                   |
| `@jalwa/client` | The device's tables and their Kysely types, the body of an upload, and the queries the apps share, such as the room list, a room's messages, threads, tasks, reactions, polls, pins and saved messages. | Browsers, phones and Node.js |
| `@jalwa/hooks`  | React hooks that keep those queries live with PowerSync's `useQuery`.                                                                                                                                   | The web client and the app   |

## The device's tables

`@jalwa/client/schema` declares each table the sync streams send, with every column. `tests/integration/sync/clientSchema.test.ts` in the backend fails when a table or column the streams send is missing, or when the schema declares one they do not, so a migration that adds a column fails until the schema has it.

SQLite has no booleans, arrays or dates, so a device holds booleans as `1` or `0`, arrays and JSON as text, and times as ISO text. `toUploadData` turns them back before upload, since the upload schemas check real types. The same test fails when a boolean or array a device uploads is missing from its lists.

`takeUploadBatch` takes the next request's worth of the device's queue for `POST /sync/upload`: whole local transactions, oldest first, up to the backend's limits of 1000 entries and 8 MB, so the backend applies each transaction whole. The app completes them once the request succeeds, and PowerSync calls again while more wait. A failed request sends the same transactions again, which the backend applies once. It reads the queue by calling its iterator's `next` rather than with `for await`, which on Hermes would need polyfills, and measures it with `TextEncoder`, which Hermes has built in.

## Queries

Queries are built with Kysely over the schema's types. On a device, PowerSync's Kysely driver runs them, and `useQuery` in `@jalwa/hooks` keeps them live. The schema indexes the columns they look up by: a room's messages and events by seq, a room's reactions, polls and pins, each poll's votes, and each message's files, poll and task. The schema's types say every column may be null, so a query narrows the columns the backend always sets.

The tests in `packages/client/tests` build each query and run it on Node's own SQLite, against a table for each in the schema, as PowerSync's driver runs it on a device.
