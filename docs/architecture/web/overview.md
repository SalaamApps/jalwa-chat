---
title: Web app
sidebar_position: 40
---

# Web app

`apps/web` is Jalwa in the browser, for teachers on a computer and for admins, at web.jalwachat.com. Its chat follows the phone app's design and does what the phone does, and its manage pages are the strongest place to run a school: imports, bulk changes and the tables only a big screen suits. Several people can share one computer, each with their own account and passcode. [Self-hosting](../../self-hosting/web-app.md) covers deploying it.

It works the way the phone app does: it reads through PowerSync's sync streams into a database in the browser, writes the tables in [the upload endpoint](../uploads.md) on the device for PowerSync to upload, and calls the HTTP routes for everything else. It has no offline support beyond what PowerSync gives and no push notifications. The tab's title counts the rooms with something unread.

## Where things are

| Path              | What it holds                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/router.tsx`  | Every page's address, with TanStack Router. See [Addresses and keys](navigation.md).                             |
| `src/auth/`       | The accounts kept in the browser, signing in and the session. See [Accounts and the lock](accounts-and-lock.md). |
| `src/lock/`       | The lock screen and the idle lock.                                                                               |
| `src/powersync/`  | Each account's encrypted database in the browser, and its sync.                                                  |
| `src/api/`        | Calling the backend's HTTP routes, with the token and unlock proof.                                              |
| `src/shell/`      | The sidebar, the account menu, the room switcher, sign-in, start and the pages around the workspace.             |
| `src/rooms/`      | The room list and making a room.                                                                                 |
| `src/room/`       | A room, its threads, details, composer and files. See [A room](room.md).                                         |
| `src/search/`     | Search. See [Search](search.md).                                                                                 |
| `src/personal/`   | Tasks, Saved and Scheduled.                                                                                      |
| `src/settings/`   | The person's settings.                                                                                           |
| `src/manage/`     | The manage pages. See [Managing a workspace](manage.md).                                                         |
| `src/components/` | Components shared between pages, with shadcn/ui's in `components/ui/`.                                           |
| `tests/`          | Vitest tests for the app's own logic. See [Testing](testing.md).                                                 |
| `e2e/`            | Playwright flows that drive the app in a browser.                                                                |
| `hosting/`        | The container's Caddy config and its checks. See [Self-hosting](../../self-hosting/web-app.md).                  |

Code the phone app could use too does not live here. Queries and writes go in `@jalwa/client` and their hooks in `@jalwa/hooks`, so both apps read the same rows. See [Client packages](../client-packages.md).

## The design it follows

The design was chosen from mockups on 13 December 2026, one of several variations for each screen that sets the pattern: the shell, the people table, the import, the lock screen and a room.

- **One menu at the foot of the sidebar** for accounts and workspaces, as teachers switch accounts more often than workspaces. A Chat and Manage switch swaps what the sidebar lists.
- **A room in bubbles,** as on the phone, with its details opened from the header.
- **A page per person** in the back-office, with the quick fixes on each row of the table too.
- **Built on shadcn/ui,** which copies accessible Radix components into `src/components/ui/`, styled with Tailwind 4. Light and dark follow the computer, with the phone's indigo and greys (`src/index.css`, in step with `apps/mobile/src/theme/useTheme.ts`).
- **Computer first.** Phone-sized screens work, for checking something, while the phone app stays the place for chat.

## What it covers

| Screen                  | What it tries                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start                   | Where someone in no workspace lands, and invite links open: their name if they have none, invites to join, and an organisation of their own, its handle suggested from its name.                                                                                                                                                                                                                                                        |
| Room                    | Messages in bubbles with mentions, hashtags, quote replies, edits, deletes, reactions, pins, saving with reminders, forwarding, reports, message info and hiding people. Threads, files by picking, pasting or dropping, photos and videos in a viewer, voice notes recorded and played, polls, scheduling, and tasks with their private threads: ticked, or handed in and taken back, for yourself or a linked account you look after. |
| Room details            | Your notification level, mute, pin and hide. Media and pinned pages. Editing the room, who can post, forwarding, auto-delete and its deletion day. Labels, members and room admins, adding people or everyone with a label, and leaving. For the room's admins, when it was made and by whom.                                                                                                                                           |
| Search                  | Rooms, people, tasks, messages and files, with tabs, filters, suggested filters, a room's own search and hashtags.                                                                                                                                                                                                                                                                                                                      |
| Tasks, Saved, Scheduled | Your tasks and those of the linked accounts you look after, ticked or opened in their thread. Saved messages under Reminders by day, to tick off or snooze, and Saved by room. Ticking off and unsaving offer Undo for five seconds (`offerUndo`). Scheduled messages, sent now, moved, rewritten or cancelled.                                                                                                                         |
| Settings                | The phone's list: profile, email, notification level, quiet hours, the email of unread messages, muted rooms, scheduled messages, quick reactions, grouping rooms, hidden people, changes not saved, signing out here or elsewhere and deleting the account.                                                                                                                                                                            |
| Manage organisation     | New workspaces, archive retention, blocked words and reported messages.                                                                                                                                                                                                                                                                                                                                                                 |

Changes the backend refused show under Settings, as Changes not saved, with its reason, so a write turned down is easy to spot. The web sends no notifications, so the notification rows set what the phone and email do; the tab's title counts what is unread.

## How it writes

SQLite stores booleans as `1` or `0` and arrays as JSON text. `toUploadData` in `@jalwa/client` turns them back into booleans and arrays before upload, since the upload schemas check real types. Every page reads and writes through the shared queries, writes and hooks in `@jalwa/client` and `@jalwa/hooks`, as the phone app does, so the two never drift. See [Client packages](../client-packages.md).

Keyed rows, such as reactions, votes and read cursors, take their ids from `makeKeyedId` in `@jalwa/shared`, as the backend checks.
