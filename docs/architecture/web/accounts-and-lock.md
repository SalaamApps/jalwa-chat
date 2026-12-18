---
title: Accounts and the lock
sidebar_position: 41
---

# Accounts and the lock

Several people can share one browser, each with their own account, passcode and encrypted database. This page covers how they are kept apart, and how tabs stay in step.

## Accounts on a shared computer

Classroom computers are shared, so several people can stay signed in on one browser and switch between them from the menu at the bottom of the sidebar. The list of accounts lives in `localStorage` under `jalwa.accounts`, where anyone at the computer can read it, tokens included. That is why a session can have a passcode.

- **The passcode.** Adding an account offers to lock the one open with a passcode of 6 to 12 digits, ticked by default, and offers the same for the account being added. The menu also offers it for any account. The backend keeps the passcode's hash on the session and refuses that session's token with `423 session_locked` until it is unlocked. See [Authentication](../authentication.md#a-passcode-on-a-web-session).
- **Unlocking.** The lock screen asks for the passcode. An unlock gives the tab a proof, kept in `sessionStorage`, which every request sends as `X-Unlock-Proof`. A new tab asks the others for it over a `BroadcastChannel`, so opening a tab doesn't ask again. Closing every tab loses it.
- **Locking.** Switching to another account locks the one left, as does Lock now in the menu, or 5 minutes without a key press or click in any tab. Locking in one tab locks them all. The lock screen lists the other accounts to switch to, with a search box once there are 6 or more, and signs out an account whose passcode is forgotten.
- **Its database.** Each sign-in gets its own database file in the browser's private file system, encrypted with a key the backend derives from the session. Only an unlocked session gets the key, so the file is unreadable while locked. Signing in again starts a new file. Tabs share the file of the account open. A file the key won't open is started afresh once; failing again, the app says so rather than trying forever.
- **Signing out.** Signing out, or a session that has ended, deletes the account's database, and the next account opens. Signing out asks first while changes the person made wait to be sent, leaving out read and received positions, as the phone app does (`countUnsentChanges`). The last account signing out leaves a plain sign-in page, so whoever signs in next starts on their own pages. A file left by a tab that closed first is deleted the next time the app starts. Signing in again as someone already here ends their earlier session.

## Several tabs and old tabs

Signing in, out or switching accounts in one tab reaches the others.

A tab can stay open for weeks. Every 10 minutes, and when it comes back into view, it asks the backend for the oldest app version it still takes and the server for `version.json`, which names the newest build. A newer build offers a reload, and one the backend no longer takes asks for one. A file that has gone since a deploy reloads the page.

## Private windows

A private window keeps no files in Safari, so the app can't keep its database there, nor in a browser set to keep no site data. Sign-in says to open Jalwa in a normal window instead, and so does the app if the window changes under it (`canKeepFiles` in `src/powersync/databaseFiles.ts`). `e2e/privateWindow.spec.ts` checks it in WebKit, whose throwaway profiles behave the same.
