# @jalwa/client

What every app needs to work with its device database: the web client, the Expo app, and any Node.js client. It has no React and no platform imports.

- `schema`: the device's tables, as the sync streams send them, and the `Database` type Kysely queries use.
- `queries/*`: every read the apps make, built with Kysely, such as the room list and a room's messages. `@jalwa/hooks` keeps them live.
- `writes/*`: every write the apps make on the device, such as `postMessage`, `setReaction` and `markRead`, named after the backend action they lead to. Each writes the rows of one change in one local transaction, with the ids the backend expects.
- `takeUploadBatch`: the next `POST /sync/upload` from the device's queue, in whole local transactions.
- `createConnector`: how PowerSync gets a sync token and uploads that queue, given the app's signed-in request.
- `taskState`: where someone is with a task, and which button they get.
- `pollResults`: a poll's vote counts and the person's choice, whether it is closed, and what picking an option does.
- `mentionText`: what someone typed as a message's stored text, with mentions as tokens, and back for editing.
- `groupRoomsByLabel`, `attachmentKindOf`, `groupBy` and `parseJsonColumn`: small helpers for rows, as SQLite holds arrays and JSON as text.

Import a module by its path, such as `@jalwa/client/queries/selectRoomList`.

New ids come from `uuid`, which needs `crypto.getRandomValues`. Browsers and Node.js have it; the Expo app imports `react-native-get-random-values` first.
