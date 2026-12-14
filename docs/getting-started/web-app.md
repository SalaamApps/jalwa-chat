---
title: Web app
sidebar_position: 2
---

# Web app

`apps/web` is Jalwa in the browser, for teachers on a computer and for admins, at web.jalwachat.com. Its chat follows the phone app's design and does what the phone does, and its manage pages are the strongest place to run a school: imports, bulk changes and the tables only a big screen suits. Several people can share one computer, each with their own account and passcode. [Self-hosting](../self-hosting/web-app.md) covers deploying it.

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

| Address                                                                          | Page                                                                         |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `/sign-in`                                                                       | Signing in. `?redirect=` names the page to go on to.                         |
| `/add-account`                                                                   | Signing in another account beside those already here.                        |
| `/`                                                                              | The workspace last open, else the first, else `/start`.                      |
| `/start`, `/invite`                                                              | Invites to accept, or an organisation of your own.                           |
| `/message/:roomId/:messageId`                                                    | A link to a message, the same path the phone app opens. Goes on to the room. |
| `/w/:workspaceId`                                                                | A workspace, with nothing open beside the sidebar.                           |
| `/w/:workspaceId/rooms/:roomId?message=`                                         | A room, scrolled to a message when one is named.                             |
| `/w/:workspaceId/tasks`, `saved`, `scheduled`, `settings`                        | The person's own pages.                                                      |
| `/w/:workspaceId/manage/people?q=&show=&label=&health=&sort=`                    | Everyone in the workspace, searched and filtered as the address says.        |
| `/w/:workspaceId/manage/people/:userId`                                          | A person's own page.                                                         |
| `/w/:workspaceId/manage/labels`, `import`, `archive`, `settings`, `organisation` | The other manage pages.                                                      |

Opened signed out, any page goes to sign-in and back again after. The part after `#` stays behind, as a sign-in slip's link carries its password there.

## Accounts on a shared computer

Classroom computers are shared, so several people can stay signed in on one browser and switch between them from the menu at the bottom of the sidebar. The list of accounts lives in `localStorage` under `jalwa.accounts`, where anyone at the computer can read it, tokens included. That is why a session can have a passcode.

- **The passcode.** Adding an account offers to lock the one open with a passcode of 6 to 12 digits, ticked by default, and offers the same for the account being added. The menu also offers it for any account. The backend keeps the passcode's hash on the session and refuses that session's token with `423 session_locked` until it is unlocked. See [Authentication](../architecture/authentication.md#a-passcode-on-a-web-session).
- **Unlocking.** The lock screen asks for the passcode. An unlock gives the tab a proof, kept in `sessionStorage`, which every request sends as `X-Unlock-Proof`. A new tab asks the others for it over a `BroadcastChannel`, so opening a tab doesn't ask again. Closing every tab loses it.
- **Locking.** Switching to another account locks the one left, as does Lock now in the menu, or 5 minutes without a key press or click in any tab. Locking in one tab locks them all. The lock screen lists the other accounts to switch to, with a search box once there are 6 or more, and signs out an account whose passcode is forgotten.
- **Its database.** Each sign-in gets its own database file in the browser's private file system, encrypted with a key the backend derives from the session. Only an unlocked session gets the key, so the file is unreadable while locked. Signing in again starts a new file. Tabs share the file of the account open. A file the key won't open is started afresh once; failing again, the app says so rather than trying forever.
- **Signing out.** Signing out, or a session that has ended, deletes the account's database, and the next account opens. Signing out asks first while changes wait to be sent. The last account signing out leaves a plain sign-in page, so whoever signs in next starts on their own pages. A file left by a tab that closed first is deleted the next time the app starts. Signing in again as someone already here ends their earlier session.

## Several tabs and old tabs

Signing in, out or switching accounts in one tab reaches the others.

A tab can stay open for weeks. Every 10 minutes, and when it comes back into view, it asks the backend for the oldest app version it still takes and the server for `version.json`, which names the newest build. A newer build offers a reload, and one the backend no longer takes asks for one. A file that has gone since a deploy reloads the page.

## Managing a workspace

The Manage side of the sidebar lists the pages the person's role allows, checked with `can()` as the backend checks the same. Its pages load apart from chat, as most people never open them. Every serious change asks first and says what it does.

- **People** is a table of everyone in the workspace, read from `GET /workspaces/:id/members` as admins' lists never sync. Search, who to show, a label, whether they get messages and the order all live in the address, so a filtered list can be bookmarked or sent. Each row's menu has the quick fixes: labels, a new password for a managed account, admin and owner, suspending and removing. Ticking people offers to give or take labels and rooms for all of them, with the bulk route's preview first; a choice of more than 500 goes in parts. The change runs in a job, so the table reads again a few seconds later.
- **A person's page** has everything else: their labels by group, a managed account's name and title, who looks after it and its other workspaces.
- **Invites and managed accounts** start from the People page. A new managed account, or a reset password, shows its sign-in slip once, to copy or print with its QR. Ticking managed accounts offers new passwords for all of them, one after another, with every slip on one printable sheet.
- **Import** reads a CSV file, or pasted rows, through the backend's preview, and lists every line with the ones to fix first. Bring them in stays off until every line is right, as the backend refuses a file with any problem. The tab that starts an import follows it to the end, shows the new slips once and asks before the page is left meanwhile. It offers a template with only the column names, the export, and the latest imports. See [CSV import and export](../architecture/people.md#csv-import-and-export).
- **Rooms** is a table of every room of the workspace, joined or not, from `GET /workspaces/:id/rooms`: how many people, its labels and those that bring people in, who can post, its last message and auto-delete. A name opens the room. New room is here too.
- **Workspace settings** shows each part to whoever may change it: the name and time zone for owners, quiet hours as they are set now for admins, and for owners whether admins' devices hold every room, with how big each admin's largest phone is and how long its first sync took. Deleting a workspace goes through support, at `VITE_SUPPORT_EMAIL`. The support inbox stays in the room list.
- **Labels** lists the groups with their labels, the labels in no group, then archived ones, from the synced copy, so it stays live. A label or group opens in a dialog to change, archive or delete; what it is for and where it is used are set when it is made. Labels of the whole organisation show to every admin, but only owners can open them. It also sets how everyone's room list is grouped until each person picks their own. It uses the phone's helpers in `@jalwa/client/labelSettings`.
- **Archive** shows what messages said before they were edited, deleted or auto-deleted, newest first, for every room or one, with the files they held. Older entries load a hundred at a time.
- **Activity** lists who invited, removed, suspended or changed whom, and when, from `GET /workspaces/:id/activity`, a hundred at a time. See [Admin screens](../architecture/people.md#admin-screens).
- **Organisation**, for owners, has the name and handle, asking first before a new handle as every slip handed out stops working; the workspaces, to make or rename; the owners; how long the archive keeps messages, asking first before a shorter time; and the blocked words, where each change reads the list again so another owner's change stays. **Manage subscription** links to `VITE_BILLING_URL` where it is set.
- **Reported messages**, for owners, lists reports about messages from the people who run a workspace, with what each said and a link to it.

## A room

A room looks as it does on the phone: bubbles in runs, with the author's name in their colour at the top of a run and their avatar at its foot, the person's own on the right with their ticks, a line for each day and a "New messages" line where they stopped reading when the room opened. It reads through the same shared helpers as the phone (`timelineOf`, `tickOf`, `messageActionsOf`, `notSentOf` and the rest in `@jalwa/client`), so the two apps show and offer the same things.

- **Messages.** Hovering a message shows quick reactions, Reply, Reply in thread and its menu, which right-click opens too. The menu offers only what the person may do. Clicking a reply's quote, a pinned message or the mentions chip scrolls to the message, bringing in older pages until it is shown.
- **The composer.** Enter sends and Shift+Enter starts a new line. Typing @ offers the room's people and # the workspace's tags, picked with the arrow keys and Enter or Tab. Escape stops replying or editing. What is written stays as a draft on the device, as on the phone. Editing happens in the composer. The + menu adds photos or files, a poll, a task or a scheduled time.
- **Files.** Photos and files come from the + menu, a paste or a drop onto the room or a thread, up to 10 at once. They upload before the message is written, as a closed tab would lose files still waiting. Photos and videos show as an album that opens in a viewer, where the arrow keys move between them. A file just sent can take a moment to show, as its link works once its message reaches the backend.
- **Voice notes.** With the field empty, the microphone records one. The browser records `audio/mp4` where it can, which the phone plays, and WebM otherwise. Its waveform is read from the recording with `waveformOf`, as on the phone. One note plays at a time, then the room's later ones.
- **Not sent.** A message or edit the backend refused shows at the foot of the room with its reason, to copy, send again or delete.
- **Beside the room.** A thread, or a task's private thread with the bar that hands it in or approves it, opens beside the room, as do the room's details. Escape closes it.
- **Room details.** The phone's settings list, beside the room: the person's notification level, mute, pin and hide; the room's photos, files and voice notes, and its pinned messages, each a page of the panel. Admins change the name and description in a dialog, who can post, forwarding, auto-delete and the day the room goes, its labels, and who is in it, admins first and 50 at a time, with why each person is there (`whyHereOf` in `@jalwa/client`). A workspace admin adds from everyone in the workspace, read from the backend; a room admin from the people they share a room with. Someone who came with a label, the workspace or a link isn't offered for removal. Read receipts are in a message's info.

## Search

Search, at the top of the sidebar, is the phone's global search on a page of its own (`src/search/SearchPage.tsx`): rooms and people by name, and tasks, messages and files by their words, from what the browser has synced, so it works offline. It reads through the same shared pieces as the phone: `useSearchResults` in `@jalwa/hooks`, and `searchItemsOf`, `suggestionsOf`, `resultTextOf` and the filters in `@jalwa/client`. See [Search](../architecture/mobile/search.md) for how they find things.

- **Messages** are found with SQLite's FTS5, which PowerSync's web build has. `setupMessageSearch` makes and fills the index when the account's database opens, as on the phone.
- **The words, the kind and the filters live in the address** (`?q=volc&kind=files&room=…`), so a search can be bookmarked or sent, and Back returns to it. Typing replaces the address once it pauses, so the history doesn't fill with letters.
- **Filters** are pills under the box: From, In, Has, Date, Label and Only, with a searchable list for people and rooms. Names and dates typed are offered as filters, as on the phone, and a person's result shows everything they sent.
- **Ways in:** the sidebar's Search, the search button in a room's header, which starts in that room, and a clicked hashtag, which searches for the tag in its room. A result opens its room at the message.
- **Not on the web:** the phone's recent searches, as a shared computer shouldn't keep what someone searched for.

## The keyboard

- **Ctrl+K**, or **⌘K** on a Mac, jumps to a room by name from anywhere in the workspace (`src/shell/RoomSwitcher.tsx`). Hidden rooms are there too, and the last choice searches everything for what was typed.
- **Alt+↑ and Alt+↓** open the room above or below in the sidebar's order, as in other chat apps. With no room open, Alt+↓ opens the first. They do nothing in a dialog, or in text of more than one line, where Option+↑ and Option+↓ move between paragraphs on a Mac.
- **↑** in an empty composer edits the person's newest message above it, as in Slack: in the room, or in the thread when typing there. When that message can't be edited, such as a photo without words, a poll, a task or a forwarded copy, ↑ does nothing rather than reach back to an older one. The rule is the message menu's Edit (`isEditable` in `messageActionsOf.ts`). With anything written, a file added or a reply being quoted, ↑ only moves in the text. Escape stops editing.
- **Escape** closes a thread or the room details, or a dialog, a menu or the room switcher.
- **Enter** sends and **Shift+Enter** starts a new line. See [A room](#a-room).

## Phone-sized screens

Under 768 pixels wide (Tailwind's `md`), the app stacks rather than sits side by side. The sidebar is the workspace's first page (`/w/:workspaceId`), a room has a back arrow to it, and every other page has a menu button that opens the sidebar over it (`MenuButton`, with `openMenu` in `WorkspaceContext`). The menu closes on any link, and when the window grows past phone size. The sidebar is mounted only where it shows (`useIsPhone`), so its live queries never run twice. A thread or the room details cover the room, which is inert behind them. A room that isn't on the device has an All rooms button. The People, Rooms, invites and past imports tables drop their side columns and say the main ones under each name instead, so they read as lists. The import's preview of the lines keeps its columns and scrolls sideways. The phone app stays the place for chat; this is for checking something in a phone's browser.

## What it covers

| Screen                  | What it tries                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start                   | Where someone in no workspace lands, and invite links open: their name if they have none, invites to join, and an organisation of their own, its handle suggested from its name.                                                                                                                                                                                                                                                        |
| Room                    | Messages in bubbles with mentions, hashtags, quote replies, edits, deletes, reactions, pins, saving with reminders, forwarding, reports, message info and hiding people. Threads, files by picking, pasting or dropping, photos and videos in a viewer, voice notes recorded and played, polls, scheduling, and tasks with their private threads: ticked, or handed in and taken back, for yourself or a linked account you look after. |
| Room details            | Your notification level, mute, pin and hide. Media and pinned pages. Editing the room, who can post, forwarding, auto-delete and its deletion day. Labels, members and room admins, adding people or everyone with a label, and leaving.                                                                                                                                                                                                |
| Search                  | Rooms, people, tasks, messages and files, with tabs, filters, suggested filters, a room's own search and hashtags.                                                                                                                                                                                                                                                                                                                      |
| Tasks, Saved, Scheduled | Your tasks and those of the linked accounts you look after, ticked or opened in their thread. Saved messages under Reminders by day, to tick off or snooze, and Saved by room. Scheduled messages, sent now, moved, rewritten or cancelled.                                                                                                                                                                                             |
| Settings                | The phone's list: profile, email, notification level, quiet hours, the email of unread messages, muted rooms, scheduled messages, quick reactions, grouping rooms, hidden people, changes not saved, signing out here or elsewhere and deleting the account.                                                                                                                                                                            |
| Manage organisation     | New workspaces, archive retention, blocked words and reported messages.                                                                                                                                                                                                                                                                                                                                                                 |

Changes the backend refused show under Settings, as Changes not saved, with its reason, so a write turned down is easy to spot. The web sends no notifications, so the notification rows set what the phone and email do; the tab's title counts what is unread.

## What keeps it safe

- People's text is only ever React text, never HTML: nothing in `apps/web/src` sets `innerHTML`. Formatting comes from the shared rules in `packages/shared/src/formatting.ts`, and only text starting `http://` or `https://` becomes a link, which opens in a new tab with `rel='noopener noreferrer'`. So `javascript:` text stays text.
- Files download from storage rather than open, and storage's address is not the web app's (see [Files](../architecture/files.md#downloading-a-file)).
- The container's headers, its Content Security Policy above all, are in [the web app's hosting page](../self-hosting/web-app.md#what-the-container-sends).
- `e2e/hostileText.spec.ts` sends markup and scripts as messages, a file name and a room name, and checks that they show as written and that none of them runs.

An attack on a running copy by someone outside the project is still to be booked before customers use it.

## Accessibility

The app aims at WCAG 2.2 level AA. `e2e/accessibility.spec.ts` runs [axe](https://github.com/dequelabs/axe-core) in light and dark mode on every page, a room with its details, a message's menu, a person's page, signing in, the account menu, the new room and passcode dialogs, and the lock screen. It waits for menus to finish fading in, as their colours are pale until then. With a menu or dialog open it leaves out `aria-hidden-focus`: Radix hides the page from screen readers and keeps focus inside, and axe can't see the second part.

- Colours that come from people's or labels' colours lean on the text colour, so any colour stays readable: initials take 35% of it on a solid wash (`InitialsAvatar`), and names over messages 70% of a person's colour (`readableColorOf`).
- The muted grey is `#62626e` in light mode, in step with the phone app's `textMuted`, so muted text passes on the sidebar's selected row.
- Controls that show on hover, such as a message's toolbar, also show when they get focus, and `e2e/keyboard.spec.ts` reaches a message's actions and picks one with keys alone. Radix gives every menu arrow keys and typing to jump to an item.

## Its own unit tests

Vitest covers the web app's own logic in `apps/web/tests`: the activity log's words, bulk changes split into parts of `BULK_CHANGE_PEOPLE_MAX`, the search's address, the accounts kept in the browser, and small helpers such as handles, emoji, quiet hours and times. Times run in London's zone, so its clock change is covered. Logic both apps share lives in `@jalwa/client`, with its own tests.

```sh
npm run test -w @jalwa/web
```

## Its own end-to-end tests

Playwright flows in `apps/web/e2e` drive the app in Chromium, WebKit and Firefox against a running stack: signing in, the shell's addresses, signing out every tab, deleting the database, adding and switching accounts, the lock and the idle lock, the manage pages, and a room: sending, editing, files, polls, threads, ticks between two people, changing it and who is in it from its details, search, the room switcher and its keys, ↑ to edit, markup in people's text, axe in both modes, Saved, Tasks, Scheduled and Settings, and a phone-sized screen. Each flow signs up new people through Mailpit, so it never needs the seeder and never touches another flow's rows.

```sh
docker compose up -d --build --wait
npx playwright install chromium webkit firefox
npm run test:e2e -w @jalwa/web -- --project=chromium
```

`E2E_API_URL` and `E2E_MAILPIT_URL` point the flows at a backend and a Mailpit on other ports. The dev server Playwright starts is built against `E2E_API_URL`. CI runs each browser in its own job.

### Browsers

The app is for the latest two versions of Chrome, Edge, Safari and Firefox, and Chromebooks. Playwright ships the newest engine of each, so the flows cover the latest version: Chromium for Chrome, Edge and Chromebooks, and WebKit for Safari. Older versions, a real Chromebook and Safari itself are checked by hand before a release.

- **WebKit** runs each flow in a browser profile kept on disk (`e2e/test.ts`, with `openOtherPerson` for a second person's own profile), as its throwaway profiles behave like Safari's private windows and keep no files. Those kept profiles share one private file system, so one flow's sweep at start could delete another's database: the project runs one flow at a time.
- **Firefox** from Playwright doesn't start on macOS 27. There it runs in Docker, on the host's network, against a backend and dev server running on the Mac:

  ```sh
  # Once: an image with Playwright's Firefox
  printf 'FROM node:24-bookworm-slim\nRUN npx -y playwright@1.66.0 install --with-deps firefox\n' | docker build -t jalwa-pw-firefox -
  # With the backend on :3000 and `npm run dev -w @jalwa/web` on :5173
  docker run --rm --network host -v "$PWD":/repo -w /repo/apps/web jalwa-pw-firefox npx playwright test --project=firefox --workers=2
  ```

A private window keeps no files in Safari, so the app can't keep its database there. Sign-in says to open Jalwa in a normal window instead, and so does the app if the window changes under it (`canKeepFiles`); `e2e/privateWindow.spec.ts` checks it in WebKit.

## With the mobile app's end-to-end tests

The web app plays the other person in a test of the mobile app. [Seed](../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) the stack, sign in on the phone as one seeded person and on the web as another, and they can chat, send and hand in tasks, and review them. For example, Ali signs in on the phone with `greenfield`, `ali` and the seeded password. Tara signs in on the web as `teacher@jalwa.test` and sends a hand-in task, which Ali hands in with a photo.

## How it writes

SQLite stores booleans as `1` or `0` and arrays as JSON text. `toUploadData` in `@jalwa/client` turns them back into booleans and arrays before upload, since the upload schemas check real types. Every page reads and writes through the shared queries, writes and hooks in `@jalwa/client` and `@jalwa/hooks`, as the phone app does, so the two never drift. See [Client packages](../architecture/client-packages.md).

Keyed rows, such as reactions, votes and read cursors, take their ids from `makeKeyedId` in `@jalwa/shared`, as the backend checks.
