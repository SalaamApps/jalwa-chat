# @jalwa/client

What every app needs to work with its device database: the web client, the Expo app, and any Node.js client. It has no React and no platform imports.

- `schema`: the device's tables, as the sync streams send them, and the `Database` type Kysely queries use.
- `toUploadBatches` and `toUploadData`: the bodies of `POST /sync/upload` for the queue of local writes.
- `taskState`: where someone is with a task, and which button they get.
- `queries/*`: the queries the apps share, built with Kysely, such as the room list and a room's messages.

Import a module by its path, such as `@jalwa/client/queries/selectRoomList`.
