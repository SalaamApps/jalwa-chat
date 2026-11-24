---
title: Web test client
sidebar_position: 2
---

# Web test client

`apps/web` is a small React app for trying every backend feature by hand before the Expo app exists. It is for development only and never ships to customers.

It works the way the Expo app will: it reads through PowerSync's sync streams into a database in the browser, writes the tables in [the upload endpoint](../architecture/uploads.md) on the device for PowerSync to upload, and calls the HTTP routes for everything else. It has no offline support beyond what PowerSync gives, no push notifications, and is meant for one tab at a time.

## Run it

Start the stack, then the app:

```sh
docker compose up -d --build --wait
npm run dev -w @jalwa/web
```

Open http://localhost:5173 and sign in with any email address. The code arrives in Mailpit at http://localhost:8025. Open a private window to sign in as a second person.

The dev server proxies `/api` to the backend and `/storage` to file storage, since neither sends CORS headers. For a stack on other ports, set where they are:

```sh
BACKEND_URL=http://localhost:3100 STORAGE_URL=http://localhost:9100 npm run dev -w @jalwa/web
```

`STORAGE_URL` is the backend's `S3_PUBLIC_ENDPOINT`.

## What it covers

| Screen                  | What it tries                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                    | Your name, invites to accept, and making an organisation.                                                                                                                                                                                                                                                                                 |
| Room                    | Messages with mentions, quote replies, edits, deletes, reactions, pins, saving, forwarding, reports and hiding people. Threads, files with photos, videos and voice notes played in place, polls, scheduling, and tasks with their private threads: ticked, or handed in and taken back, for yourself or a linked account you look after. |
| Room details            | Your pin, mute, notification level and unread mark. Editing the room, auto-delete and deletion. Members, room admins, labels, why each person is in the room, and read receipts.                                                                                                                                                          |
| Tasks, Saved, Scheduled | Your tasks and those of the linked accounts you look after, saved messages with reminders you can mark done, and scheduled messages.                                                                                                                                                                                                      |
| Settings                | Profile, preferences, email change, hidden people, refused writes, a device heartbeat, signing out elsewhere and deleting the account.                                                                                                                                                                                                    |
| Manage workspace        | People with member health, labels, suspension, owners, managed accounts, linking and bulk changes. Invites, labels and groups, member import and export, the archive, the support inbox, quiet hours and what admins' devices hold.                                                                                                       |
| Manage organisation     | New workspaces, archive retention, blocked words and reported messages.                                                                                                                                                                                                                                                                   |

Refused writes show under Settings with the backend's reason, so a write the backend turned down is easy to spot.

## With the mobile app's end-to-end tests

The web client plays the other person in a test of the mobile app. [Seed](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) the stack, sign in on the phone as one seeded person and on the web as another, and they can chat, send and hand in tasks, and review them. For example, Ali signs in on the phone with `greenfield`, `ali` and the seeded password. Tara signs in on the web as `teacher@jalwa.test` and sends a hand-in task, which Ali hands in with a photo.

## How it writes

SQLite stores booleans as `1` or `0` and arrays as JSON text. `toUploadData` in `@jalwa/client` turns them back into booleans and arrays before upload, since the upload schemas check real types. The room list, a room's messages, threads and tasks read through the shared queries and hooks in `@jalwa/client` and `@jalwa/hooks`, as the Expo app will. The rest of the web client still writes its own SQL. See [Client packages](../architecture/client-packages.md).

Keyed rows, such as reactions, votes and read cursors, take their ids from `makeKeyedId` in `@jalwa/shared`, as the backend checks.
