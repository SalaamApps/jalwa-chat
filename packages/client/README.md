# @jalwa/client

What every app needs to work with its device database: the web client, the Expo app, and any Node.js client. It has no React and no platform imports.

- `schema`: the device's tables, as the sync streams send them, and the `Database` type Kysely queries use.
- `takeUploadBatch`: the next `POST /sync/upload` from the device's queue, in whole local transactions.
- `taskState`: where someone is with a task, and which button they get.
- `pollResults`: a poll's vote counts and the person's choice, whether it is closed, and what picking an option does.
- `groupBy` and `parseJsonColumn`: small helpers for rows, as SQLite holds arrays and JSON as text.
- `queries/*`: the queries the apps share, built with Kysely, such as the room list and a room's messages.

Import a module by its path, such as `@jalwa/client/queries/selectRoomList`.
