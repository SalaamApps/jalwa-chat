---
title: Settings
sidebar_position: 37
---

# Settings

Settings open from your avatar's sheet on any tab (`/settings`, `src/settings/SettingsScreen.tsx`). Under your name, the account switcher lists the other accounts on the phone. They're drawn in the platform's own controls through `SettingsView`, as [room details](room-details.md) are, with a plain grey icon beside each row. Each page is its own screen pushed over the tabs, with `ScreenBar` for its title and back.

## What's there

- **You:** Profile and email (`ProfileScreen`): name, the name you go by and title, saved with `PUT /me/profile`; a managed account's organisation sets these, so it sees them read only, and it has no email to change, so it sees Email for unread messages instead: an address for the digest only, added with a code (`POST /me/digest-email/code`, then `PUT /me/digest-email`) or stopped (`DELETE /me/digest-email`). Both email forms are `EmailCodeForm`; the web's `EmailDialog` does the same with a `purpose`. The page waits for the account, as its fields start from it. Email changes with a code sent to the new address (`POST /me/email/code`, which the backend refuses for a managed account, then `PUT /me/email`), with Use a different email to go back. Your workspaces, with your role in each.
- **Notifications:** what to be told about by default, quiet hours (from and until, on the hour, as the backend takes `HH:MM`; a time set on the web, such as 22:30, shows too), and the daily email of unread messages. Muted rooms lists the open workspace's muted rooms; tapping one unmutes it.
- **Messages:** scheduled messages, quick reactions (up to six, moved up or removed; none follows the app's own), how rooms are grouped, how rooms, saved messages and tasks are sorted (see [List order](../preferences.md#list-order)), hidden people (tap to show again), and changes not saved, the writes the backend refused, with why (tap to dismiss), shown only when there are any.
- **This phone:** App lock, for the open account; see [Accounts and app lock](accounts-and-app-lock.md). Storage: how much room your messages and downloads take, Clear downloads, and **Download photos and videos on Wi-Fi only**.
- **About:** Restart to update or Check for updates, when [updates](updates.md) are on, the server, and the privacy policy when `EXPO_PUBLIC_PRIVACY_URL` is set.
- **Account:** Sign out, Sign out on other devices (`POST /auth/sign-out-others`), each after a confirmation, and Delete your account, which opens `DeleteAccountScreen`: Email me a code (`POST /me/deletion/code`), then the code and Delete my account (`POST /me/deletion`), as in [Deleting an account](../authentication.md#deleting-an-account). Deleting signs out without asking about unsent changes, as the server has ended every session and they can't go. Signing in again within the 30 days, `PendingStepGate` shows `KeepAccountScreen` before anything else. A managed account has no Delete, as only its organisation can; any other refusal, such as for an organisation's last owner, shows the backend's reason. Signing out also clears downloads, so the next person on the phone can't open them. Under the section, the app's version, with the end of the running update's id when it runs one, so support can tell what someone has.

Preferences are one synced row. `updatePreferences` changes only the fields it's given, reading the rest in the same transaction, so two quick changes never undo each other. They sync to the person's other devices.

## Storage and Wi-Fi only

The database's size is its file and SQLite's files beside it (`databaseSizeOf`); downloads are the cache's `files` folder (`downloadsSize`). Clearing them also clears `expo-image`'s cache; both come back when opened.

Wi-Fi only is the phone's own setting, not the account's, kept in secure storage (`settings/mediaDownloads.ts`), which also follows the network with one listener for the app (`expo-network`). With it on, and the phone not on Wi-Fi or a cable, or not yet known to be, `useFileSource` leaves a photo or video that isn't on the phone as its blurred ThumbHash; opening it in the viewer downloads it, and the room's copy then shows it too. Until the setting is read, photos wait, so none slips through on mobile data.
