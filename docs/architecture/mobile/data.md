---
title: Data on the phone
sidebar_position: 22
---

# Data on the phone

The app reads and writes a SQLite database on the phone. PowerSync keeps it in step with the backend, so screens work the same online and offline. How the streams decide what reaches a phone is in [Syncing with PowerSync](../sync.md).

## One database per account

`src/sync/accountDatabases.ts` opens a separate database for each account, named `jalwa-<userId>.db`:

- **Encrypted with SQLCipher**, through OP-SQLite. SQLCipher is switched on by `"op-sqlite": { "sqlcipher": true }` in the root `package.json`, since npm hoists OP-SQLite to the root `node_modules`. Changing it needs a new native build.
- **A key per account**: 32 random bytes, made the first time the account signs in on the phone and kept in the keychain or keystore with `expo-secure-store`, under `jalwa.databaseKey.<userId>`.
- **Kept between launches.** A later launch opens the same database, so the app shows its rooms straight away, even offline.
- **Deleted only when the session ends**: when the person signs out, or when the backend answers `unauthenticated` (see [Signing in](sign-in.md)). Deleting removes the file and its key. A failed request, a timeout or being offline never deletes anything, since local writes still waiting to upload would be lost. There is no limit on how long a phone may stay offline.

Separate databases are what let several accounts share a phone later, such as a parent's and their children's: switching closes one and opens the other, and no query can see another account's rows.

## Keeping it in sync

`DatabaseProvider` in `src/sync/DatabaseProvider.tsx` wraps every signed-in screen, through the `(app)` route group's layout. It opens the account's database, connects it with `createConnector` from `@jalwa/client`, which the web client uses too, and puts it in PowerSync's `PowerSyncContext`, where the shared hooks in `@jalwa/hooks` find it.

The connector asks `GET /sync/token` for a token that lasts a few minutes, and PowerSync asks again before it runs out. Local writes go up through `POST /sync/upload` in whole transactions, as [The upload endpoint](../uploads.md) describes. Both go through the session's signed-in request, so a revoked session signs the phone out from a sync too.

## The first sync

A new account on the phone has nothing yet, so `FirstSyncScreen` shows how much has arrived, from PowerSync's download progress. The `me` and `my_state` streams have priority 1, so the room list arrives first. The app opens as soon as it has, and messages carry on arriving behind it. `firstSyncOf` in `src/sync/firstSyncOf.ts` makes that call from PowerSync's status, and says when the download is failing, such as offline, so the screen can say it is waiting for a connection.

## Reading and writing

Screens never write SQL. They read through hooks in `@jalwa/hooks` and write through functions in `@jalwa/client/writes`, as [Client packages](../client-packages.md) describes. `react-native-get-random-values`, imported first in `src/app/_layout.tsx`, gives Hermes `crypto.getRandomValues`, which `uuid` needs for the ids of new rows and `accountDatabases` needs for keys.
