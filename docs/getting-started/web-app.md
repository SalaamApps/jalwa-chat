---
title: Web app
sidebar_position: 2
---

# Web app

`apps/web` is Jalwa in the browser, for teachers on a computer and for admins. It is being rebuilt from the test client it started as: the shell, its addresses and hosting are new, and the screens inside still come from the test client until each is replaced. Until then it is not for customers. [Self-hosting](../self-hosting/web-app.md) covers deploying it.

It works the way the phone app does: it reads through PowerSync's sync streams into a database in the browser, writes the tables in [the upload endpoint](../architecture/uploads.md) on the device for PowerSync to upload, and calls the HTTP routes for everything else. It has no offline support beyond what PowerSync gives and no push notifications. The tab's title counts the rooms with something unread.

## Run it

Start the stack, then the app:

```sh
docker compose up -d --build --wait
npm run dev -w @jalwa/web
```

Open http://localhost:5173 and sign in with any email address. The code arrives in Mailpit at http://localhost:8025. Open a private window to sign in as a second person.

The app calls the backend at its own address, which lets it in because `compose.yaml` sets the backend's `WEB_ORIGIN` to `http://localhost:5173`. The backend also lets that address upload to local storage when it creates the bucket. For a backend on another port, copy `apps/web/.env.example` to `apps/web/.env.local` and set `VITE_API_URL`, and set that backend's `WEB_ORIGIN` to the app's address.

The dev server always runs on port 5173, as the backend lets in only one address.

## Addresses

Every page has its own address, so it can be bookmarked, reloaded or opened in another tab:

| Address                                                   | Page                                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `/sign-in`                                                | Signing in. `?redirect=` names the page to go on to.                         |
| `/`                                                       | The workspace last open, else the first, else `/start`.                      |
| `/start`, `/invite`                                       | Invites to accept, or an organisation of your own.                           |
| `/message/:roomId/:messageId`                             | A link to a message, the same path the phone app opens. Goes on to the room. |
| `/w/:workspaceId`                                         | A workspace, with nothing open beside the sidebar.                           |
| `/w/:workspaceId/rooms/:roomId?message=`                  | A room, scrolled to a message when one is named.                             |
| `/w/:workspaceId/tasks`, `saved`, `scheduled`, `settings` | The person's own pages.                                                      |
| `/w/:workspaceId/manage`, `manage/organisation`           | Managing the workspace and the organisation.                                 |

Opened signed out, any page goes to sign-in and back again after. The part after `#` stays behind, as a sign-in slip's link carries its password there.

## Several tabs and old tabs

Tabs share one database per account in the browser's private file system. Signing in or out in one tab reaches the others. Signing out, or a session that has ended, deletes the account's rows from the browser, as classroom computers are shared. Signing out asks first while changes wait to be sent, and leaves a plain sign-in page, so whoever signs in next starts on their own pages.

A tab can stay open for weeks. Every 10 minutes, and when it comes back into view, it asks the backend for the oldest app version it still takes and the server for `version.json`, which names the newest build. A newer build offers a reload, and one the backend no longer takes asks for one. A file that has gone since a deploy reloads the page.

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

The web app plays the other person in a test of the mobile app. [Seed](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) the stack, sign in on the phone as one seeded person and on the web as another, and they can chat, send and hand in tasks, and review them. For example, Ali signs in on the phone with `greenfield`, `ali` and the seeded password. Tara signs in on the web as `teacher@jalwa.test` and sends a hand-in task, which Ali hands in with a photo.

## How it writes

SQLite stores booleans as `1` or `0` and arrays as JSON text. `toUploadData` in `@jalwa/client` turns them back into booleans and arrays before upload, since the upload schemas check real types. The room list, a room's messages, threads and tasks read through the shared queries and hooks in `@jalwa/client` and `@jalwa/hooks`, as the Expo app will. The rest of the test client's screens still write their own SQL. See [Client packages](../architecture/client-packages.md).

Keyed rows, such as reactions, votes and read cursors, take their ids from `makeKeyedId` in `@jalwa/shared`, as the backend checks.
