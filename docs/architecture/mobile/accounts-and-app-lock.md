---
title: Accounts and app lock
sidebar_position: 38
---

# Accounts and app lock

Several people can share one phone, each on their own account, such as a parent and the children whose accounts are linked to theirs. A linked account's main account is in every room the linked account is in, so the parent loses nothing by letting a child use the child's own account. The child, though, mustn't open the parent's, which reads the parent's work rooms too. So the lock belongs to the account, not to the app.

## Several accounts

`SessionProvider` (`src/auth/SessionContext.tsx`) keeps every account on the phone in secure storage under `jalwa.accounts` (`src/auth/sessionStorage.ts`): each one's `{ token, userId }`, in the order they were added, and which is open. Each change is written in turn, so an older list never lands after a newer one. The list is read before anything shows: a keychain that can't be read, as when a push wakes the app while the phone is locked, keeps the splash screen up and is read again when the app is next opened, since signing in over a list that couldn't be read would lose every account on it. How the list changes on signing in and out is in `accountList.ts` in `@jalwa/client`, which the web app shares, tested in `packages/client/tests/accounts.test.ts`.

- `session` is the open account. It stays the same object while that account is open, as the database and requests start again when it changes.
- `signIn(session)` adds an account, or signs one in again with a new token, and opens it. It is saved before it opens, so a sign-in is never lost to the app closing straight after.
- `switchAccount(userId)` opens another account.
- `signOut()` signs out the open account and opens the first other one on the phone, or the sign-in screen when it was the last. Signing out deletes that account's database, its cached `GET /me`, its lock and the downloads (see [Signing in](sign-in.md)), each step on its own so one failing doesn't stop the rest. A sign-in waits for that deleting to finish, so signing the same account straight back in can't have its new database or a stale lock caught in it.
- A request answered `unauthenticated` signs out the account whose token it carried, whichever is open.
- At launch, database files and cached `/me` files of accounts no longer in the list are deleted, catching a sign-out the app was closed part way through.

Only the open account's database is open and syncing. Switching changes `session`, and the signed-in layout gives `DatabaseProvider` a new key for each account, so it closes one PowerSync database and opens the other, with no screen ever seeing one account with the other's database. It which then syncs what it missed; background sync for accounts not on screen can come later. While the database opens, the signed-in screens unmount, so switching always starts on the room list, with no screen of the last account left in the stack.

### The switcher

`AccountSwitcher` (`src/shell/AccountSwitcher.tsx`) sits under your name in your avatar's sheet and at the top of Settings. With one account it is only **Add an account**. With more, a **Switch account** row shows the other accounts' faces, with a dot when they have something unread; tapping it opens the list, animating its height, turning the chevron and fading the faces. Each account shows its name, how it signs in (an email, or a managed account's `handle / username`), whether it is linked, whether it is locked, and its rooms with something unread.

An account that isn't open can't be read, so `useAccountSummaries` builds the rows from each account's cached `GET /me`, which now carries each organisation's `username` and each workspace's `linked_to_user_id`, and from `unreadRooms.ts`, a small file of each account's rooms with something unread, which `WorkspaceProvider` updates whenever the open account's total changes. It is apart from the tokens in secure storage, as it changes with every message.

### Adding an account

`/add-account` (`src/auth/AddAccount.tsx`) is the sign-in screen (`src/auth/SignIn.tsx`, shared with Welcome) as a modal, with Cancel. Signing in opens the new account. On adding the second account, if the first has no lock, it first offers to lock it, with a passcode chosen there, so whoever uses the new account can't open the first.

## App lock

`AppLockProvider` (`src/lock/AppLockContext.tsx`) holds each account's lock, read from secure storage under `jalwa.lock.<userId>` (`src/lock/lockStorage.ts`): its passcode, how long the app may be away before it locks again (immediately, 1 minute or 15 minutes, 1 minute by default), whether Face ID or a fingerprint opens it too, and the wrong tries so far. The passcode is kept as typed: it sits in the keychain or keystore, and with a million possible codes a hash would add nothing.

An account with a lock is locked when the app opens, when it is switched to (even if it was unlocked a moment ago), and when the app comes back from the background after its time away, or with the clock set back while away (`isAwayTooLong`). A lock that can't be read counts as locked; checking the passcode reads it again.

`LockGate`, in the signed-in layout, shows `LockView` in place of the signed-in screens while the open account is locked, and a blank screen while its lock is still being read. Nothing of a locked account stays mounted, so no sheet, viewer or screen reader can reach it, though unlocking starts again from the room list. While a locked account is open and the app isn't active, a blur covers it, so the app switcher doesn't show it.

### Unlocking

`LockView` asks for Face ID or a fingerprint straight away (`src/lock/biometrics.ts`, `expo-local-authentication`), then offers the passcode pad (`PasscodePad`). Biometrics never fall back to the phone's own passcode (`disableDeviceFallback`), which a child using the phone may well know, and on Android only class 3 biometrics count, as weak face unlock can take a photo.

After five wrong passcodes in a row, each try waits: 30 seconds, doubling up to an hour (`waitAfter`). `tryPasscode` decides each try, and the wait is saved with the lock, so closing the app doesn't skip it; a clock set back can't stretch it, though one set forward ends it early. Tries run one at a time, so two quick ones can't both count from the same wrong tries. Both are tested in `tests/appLock.test.ts`.

Face ID and fingerprints trust everyone set up on the phone, and anyone who knows the phone's passcode can add their own, so **Unlock with Face ID** can be turned off for an account, and App lock says so.

**Use another account** lists the others on the phone, so a child is never stuck on a parent's lock. **Forgot passcode?** signs the account out after a confirmation: signing in again by email code or slip loses nothing but changes not yet sent from the phone.

### Settings

**App lock**, under This phone in Settings (`LockSettingsScreen`), turns the open account's lock on with a new passcode typed twice, sets how long it may be away, turns Face ID or a fingerprint on or off, and changes the passcode. Changing or turning it off asks for it first (`PasscodeModal`).

## Testing it

`.maestro/accounts.yaml` signs in as Priya, adds her son Ali's account with his slip, locks Priya's on the way, checks the switcher's rows, switches back to Priya's locked account, tries a wrong passcode, escapes to Ali's with Use another account, unlocks Priya's, turns her lock off, and signs both out. `typePasscode` types a passcode on the pad. The Simulator has no Face ID set up, so the flow uses passcodes.
