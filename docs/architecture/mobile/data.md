---
title: Data on the phone
sidebar_position: 22
---

# Data on the phone

The app reads and writes a SQLite database on the phone. PowerSync keeps it in step with the backend, so screens work the same online and offline. How the streams decide what reaches a phone is in [Syncing with PowerSync](../sync.md).

## One database per account

`src/sync/accountDatabases.ts` opens a separate database for each account, named `jalwa-<userId>.db`:

- **Encrypted with SQLCipher**, through OP-SQLite. SQLCipher and FTS5, which search needs, are switched on by `"op-sqlite": { "sqlcipher": true, "fts5": true }` in two places, kept the same: the root `package.json`, which the iOS build reads, as npm hoists OP-SQLite to the root `node_modules`, and `apps/mobile/package.json`, which the Android build reads, as it looks beside the Android project. Missing from the second, Android builds without either, unencrypted and with no message search, as the Android pass found. Changing them needs a new native build.
- **A key per account**: 32 random bytes, made the first time the account signs in on the phone and kept in the keychain or keystore with `expo-secure-store`, under `jalwa.databaseKey.<userId>`.
- **Kept between launches.** A later launch opens the same database, so the app shows its rooms straight away, even offline.
- **Deleted only when the session ends**: when the person signs out, or when the backend answers `unauthenticated` (see [Signing in](sign-in.md)). Deleting closes the database, then removes the file, SQLite's files beside it and the key. A failed request, a timeout or being offline never deletes anything, since local writes still waiting to upload would be lost. There is no limit on how long a phone may stay offline.
- **Sign-out asks first when writes are waiting.** `useSignOut` in `src/sync/useSignOut.ts` counts PowerSync's upload queue with `countUnsentChanges` from `@jalwa/client`, and when something the person made hasn't been sent, asks before deleting it. Read and received positions (`read_cursor`) don't count: the app moves them by itself a few seconds after sign-in, and one lost only shows a message as unread again. Use it for every Sign out button inside the app; the session's own `signOut` is only for the first-sync screen, where nothing has been written yet.
- **Nothing is left behind.** The stored session is cleared last, so if the app is closed part way through signing out, the next launch is still signed in and the backend's `unauthenticated` answer finishes the job. At launch, `deleteAccountDatabasesExcept` also removes any database file whose account is no longer signed in on the phone.
- **Unreadable files start again.** A file whose key is missing, as after restoring a backup to a new phone where the keychain doesn't follow, or one SQLCipher can't open, is deleted and synced again from the server. If even that fails, the first-sync screen says so and offers Sign out.

Opening, closing and deleting an account's database go through one promise per account in `accountDatabases.ts`, so a delete waits for an open or close still under way. `tests/accountDatabases.test.ts` covers the key, the files and those races with the native modules faked.

Separate databases are what let several accounts share a phone later, such as a parent's and their children's: switching closes one and opens the other, and no query can see another account's rows.

## Keeping it in sync

`DatabaseProvider` in `src/sync/DatabaseProvider.tsx` wraps every signed-in screen, through the `(app)` route group's layout. It opens the account's database, connects it with `createConnector` from `@jalwa/client`, which the web app uses too, and puts it in PowerSync's `PowerSyncContext`, where the shared hooks in `@jalwa/hooks` find it.

Syncing runs while the app is open. The connector asks `GET /sync/token` for a token that lasts a few minutes, and PowerSync asks again before it runs out. Local writes go up through `POST /sync/upload` in whole transactions, as [The upload endpoint](../uploads.md) describes. Both go through the session's signed-in request, so a revoked session signs the phone out from a sync too.

### Staying connected

A phone's connection often dies while it sleeps, and PowerSync on its own is slow to notice. A stream that dies without an error, as when the mobile network drops it, waits for good while the app still says it is connected. One that ends with an error is tried again after 5 s, with a token that may have run out meanwhile, which PowerSync refuses, then 5 s more. So the app restarts the stream itself, through `src/sync/screenSync.ts`, which holds the account the screens sync:

- **Back from the background.** After 10 s or more in the background, as when a notification is opened, `DatabaseProvider` starts a fresh stream at once.
- **On a push.** `syncForPush` in `src/sync/syncForPush.ts` gives the screens' stream 3 s to bring the pushed message, and restarts it if it hasn't, unless it is still catching up from a restart already, as in a busy room. On Android, whose pushes wake the app even when it is closed, a push for an account no screen syncs, because the app is closed or another account is open, opens that account's database and syncs it until the message arrives, for up to 20 s, then closes it again, or deletes it if the account was signed out meanwhile. The message is then on the phone by the time the notification is opened. An iPhone's pushes don't wake the app, so this is Android only.
- **The token while the database opens.** `DatabaseProvider` asks for the token before opening the database rather than after, and `createConnector` gives the same token again for two minutes, so a restart costs no extra request.

PowerSync applies nothing it downloads while the phone has writes waiting to upload. Opening a room writes its read position, which would hold back the very message the room was opened for until the write had gone up and come back, several round trips on a slow connection. So from each connect or restart until PowerSync applies its next checkpoint, or 10 s at most so reading offline still counts, `useIsSyncCatchingUp` tells the room and thread screens to hold their read position back.

## The first sync

Opening the database takes a moment on every launch, and nothing shows meanwhile, unless it fails to open. A new account on the phone has nothing yet, so `FirstSyncScreen` shows how much has arrived, from PowerSync's download progress, with a Sign out button so nobody is stuck there. The `me` and `my_state` streams have priority 1, so the room list arrives first. The app opens as soon as it has, and messages carry on arriving behind it. `firstSyncOf` in `src/sync/firstSyncOf.ts` makes that call from PowerSync's status, and says when the download is failing, such as offline, so the screen can say it is waiting for a connection.

`timeFirstSync` times it, from the first data until everything is on the phone, counting only while data is coming in and the app isn't in the background. The time goes to the backend with the account's [device](../push.md#devices), straight away or with the next heartbeat if that fails. A first sync the app was closed in the middle of, once the room list had arrived, isn't timed.

## Reading and writing

Screens never write SQL. They read through hooks in `@jalwa/hooks` and write through functions in `@jalwa/client/writes`, as [Client packages](../client-packages.md) describes. `react-native-get-random-values`, imported first in `index.ts`, so the Android push task has it too, gives Hermes `crypto.getRandomValues`, which `uuid` needs for the ids of new rows and `accountDatabases` needs for keys.
