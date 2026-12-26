---
title: Admin
sidebar_position: 40
---

# Admin

Admins run their workspace from the phone, as it's the only app customers get. On the avatar's sheet (`src/shell/AccountSheet.tsx`), each entry shows only when `can()` allows it for the open workspace:

| Entry             | Action                       | Screen                                       |
| ----------------- | ---------------------------- | -------------------------------------------- |
| New room          | `room.create`                | `/manage/new-room`, `NewRoomScreen`          |
| Manage people     | `member.list`                | `/manage/people`, `PeopleScreen`             |
| Labels            | `label.manage`               | `/manage/labels`, `LabelsScreen`             |
| Message archive   | `archive.read`               | `/manage/archive`, `ArchiveScreen`           |
| Organisation      | `organisation.edit`          | `/manage/organisation`, `OrganisationScreen` |
| Reported messages | `organisation.manage_owners` | `/manage/reports`, `ReportsScreen`           |

Standard users never see them. A manager sees New room, Manage people and Message archive, each holding only the people and rooms their role reaches, as the backend answers, and the New room form offers neither a room for everyone nor people by label (`reachesWholeWorkspace`, `label.manage`). `.maestro/manager.yaml` checks it as Hana, the seeded manager. The sheet scrolls, as an owner's entries are taller than a small phone. The screens live in `src/manage/`, with routes in `src/app/(app)/manage/`. The backend checks every action again, so hiding an entry is only a convenience.

## Read over HTTP, not synced

The people list, invites and reports are read with `request` rather than from the database on the phone, as the web does. They are only for admins, and syncing every person's email, health and labels to every admin's phone would cost more than it saves. `useWorkspaceMembers` reads `GET /workspaces/:id/members` (and `GET /workspaces/:id/invites` for someone who can invite) each time the screen comes into view, so a change made on a person's screen shows when you go back. Only the latest answer counts. Rooms and labels for the forms come from the synced database (`useWorkspaceRooms`, `useLabels`), so they work offline and stay live.

Screens never compare a role, as the lint rule says. `workspaceMembers.ts` asks what each person's role allows (`role_actions` including `member.list` for admins, `getOrganisationRolesAllowing('organisation.manage_owners')` for owners), and the pure helpers there are tested in `tests/workspaceMembers.test.ts`: `peopleOf` for the search and chips, `roleWordsOf`, `healthWordsOf` and `labelChangeWordsOf`.

## People

A search field over name, title, email and username (every word must match), then chips: Everyone, Invites with a count, Guests, Suspended, one for each role someone has (`roleChipsOf`, by name, after the fixed chips so those stay in view), and one for each people label. Everyone leaves out suspended people, who have their own chip. Each row has the person's role and anything an admin should know (managed account, linked account, guest, suspended), and a red chip when they may miss messages: No app, Notifications off or Not seen lately, from the backend's member health. Invites shows the waiting invites, each with Withdraw (`DELETE /invites/:id`).

Invite and Make an account sit above the chips, for those who can. The list is a Legend List; it, the chips and the invites let a tap through while the search keyboard is up, so the first tap opens a row rather than only closing the keyboard.

## A person

`PersonScreen` is drawn in the platform's own controls through `SettingsView`, as room details are:

- **Status** and **Phones:** the checklist from `statusChecklistOf` in `@jalwa/client/memberDevices`, each check's icon green, orange or red, then each phone they are signed in on with its version, marked older when it is behind the newest in the workspace, whether it gets notifications, and when it was last opened. **Problems this week** lists what their phones [reported going wrong](../push.md#problems-a-phone-reports), with the phone, version, when and the error. `usePersonStatus` reads `GET /workspaces/:id/members/:userId/devices` each time the screen comes into view. Room details open this screen from a member's sheet with See their status.
- **Labels:** a switch for each people label. Before a label changes, the screen asks `POST /workspaces/:id/members/bulk` with `preview: true` for what it does to their rooms, and says so, such as "Adds Mo Rahman to 3 rooms", with Cancel. Only then does it save with `PUT /workspaces/:id/members/:userId/labels`, which takes the whole set: `nextLabelIdsOf` leaves out archived labels, which the backend refuses, and gives one label at most from a group that takes one, so another from it replaces theirs. The switches show what the server holds, read again after every change, even a refused one. A label can bring someone into many rooms, so this is the plan's "Adds Jane to 12 rooms" first.
- **Name and title** opens `RenameSheet` (`PUT /organisations/:id/members/:userId/profile`) for anyone, managed or not, when the admin may manage accounts, and for an owner only with `organisation.manage_owners`. The backend's `updateMemberProfile` leaves someone with an email who is in another organisation too to change it themselves, and passes a managed account on to `updateManagedProfile`.
- **Managed account:** Reset password (`POST …/password-reset`, which signs them out everywhere and gives a new slip), Add an email address (`AddEmailSheet`, `PUT /organisations/:id/members/:userId/email`, which makes it an account of their own that signs in with codes), and Looked after by, a picker of who can look after it, which links (`POST /workspaces/:id/links`) or unlinks (`DELETE /workspaces/:id/links/:userId`). An account is linked to one person at a time, so a change unlinks the old one first. `mainAccountsOf` offers anyone who isn't suspended or linked themselves, a parent with a managed account of their own included, and whoever looks after it now. Add to another workspace opens `AddToWorkspaceSheet` with the organisation's other workspaces the admin runs and the account isn't in (`PUT /workspaces/:id/managed-accounts/:userId`), and says that whoever looks after it is added too. An account given an email that is still linked keeps Looked after by in a section of its own. Above the sections, "Also in" names the other workspaces the admin runs that the person is in.
- **Role**, a picker of the roles `rolesToGiveOf` offers (`GET /workspaces/:id/roles`, read by `useWorkspaceRoles`; `PUT /workspaces/:id/members/:userId/role` with `{ roleId }`): the person's own and those the admin's role holds everything of, leaving out one that reads every room for a linked or suspended account. It shows when there's another role to give. Choosing one asks first, saying what the role does and whether the password changes. **Make owner** or **Remove as owner** (`POST` and `DELETE /organisations/:id/owners`), for owners. Someone who stops being an owner is still an admin of every workspace, and the confirmation says so. Make owner isn't offered for linked, suspended or managed accounts (`canBeOwner`). An owner has to stop being one before their role in a workspace can change. Giving a managed account a role that allows more answers with a new slip, as its password changes, and `SlipSheet` shows it.
- **Suspend** or **Let back in** (`PUT` and `DELETE …/suspension`), for owners, and **Remove from the workspace**. The backend refuses to suspend an owner or to remove someone who is in the workspace as an owner, so those aren't offered (`canBeSuspended`, `canBeRemoved`).

Each of these asks first, and none shows on your own page, as the backend refuses to let people change their own.

## Labels

`LabelsScreen` is drawn through `SettingsView`, from the synced labels and groups (`useLabels`), so it shows offline and stays live. `labelSectionsOf` in `@jalwa/client/labelSettings` puts them in order: each group with its labels, the labels in no group, then archived groups. Archived labels come last. Labels of the whole organisation show to every admin, but only owners (`label.manage_organisation`) can tap them. **Group rooms by** sets the workspace's default grouping to one group (`PUT /workspaces/:id/default-grouping`); the backend takes three, but the app's room list uses the first.

- **`LabelScreen`** (`/manage/label`, with `labelId` to edit one) makes or changes a label. Editing starts from `GET /labels/:id`, as whether a label shows beside names never syncs. What a label is for and where it's used are set once, as the backend moves it only between groups that match both (`groupsForLabel`). A save sends only what changed (`changedOf`), since the backend brings every copy of a label in step when its audience or group is sent.
- **`LabelGroupScreen`** (`/manage/label-group`, with `groupId`) does the same for a group. Delete shows only once it holds no labels, archived ones included.

A label still in use can't be deleted: the backend's reason shows on the form, and Archive is above Delete. Nothing in the app sets the order of labels or groups, so they sort by name, with numbers in order: Under 9s, then Under 10s (`compareLabels` in `@jalwa/client`).

## Invites, managed accounts and new rooms

These are short forms on `FormPage`, with `TextField`s and `ChipChoice`, chips that wrap, for one choice (a role, how long they stay, who can post) or several (rooms and labels).

- **Invite people** (`POST /workspaces/:id/invites`, once per address, one after another): emails, typed or pasted, which `@jalwa/client/emailListOf` picks out of the text (each once, setting aside anything with an @ that can't be an address, up to 50 at once). `inviteEach` sends them, and stops at a refusal every address would get, such as too many invites today, where the button counts down. Addresses refused stay in the field with the first reason, and the rest are sent. Leaving the screen stops the sending. Then the role, among those `givableRolesOf` allows, shown when there's more than one; Stays or a guest for 1, 3 or 7 days (to the end of that day, from `@jalwa/client/guestDays`) or until a day picked on the [date and time sheet](date-and-time.md), rooms, what the rooms show, and labels.
- **Make an account** (`POST /workspaces/:id/managed-accounts`): name, username, rooms and labels. The answer has the sign-in slip, shown once in `SlipSheet`, as the backend keeps only a hash of the password. Swiped away or closed with Android's back, it asks first, with Show it again. It shows the slip's QR, which the phone that will use the account scans to sign in (see [Links and the sign-in slip QR](links.md)). **Share or print** hands it to the phone's share sheet as text, with the link, to print, AirDrop or message.
- **New room** (`POST /workspaces/:id/rooms`): name, description, who is in it, who can post and its room labels. A room of people you add can start with labels for people (`personLabelIds`, each added as Room details' Bring in everyone with a label does) and people found by name (`memberUserIds`, from `usePeopleNames`, eight matches at a time). Room labels go through `nextLabelIdsOf`, so another from a group that takes one replaces the first, as in Room details. It opens with `router.replace` only once the room has synced to the phone, as the room screen shows rooms the phone holds; until then the button says Opening the room…. After ten seconds, as when the phone is offline, it says the room is made and shows once the phone is back online, with Done. Everything is changed later in [room details](room-details.md).

The support inbox is already on the room list, under Support, for admins (see [room list](room-list.md)).

## Reported messages

Owners see reports about messages from the people who run a workspace (`GET /organisations/:id/reports`), newest first, with who reported whom, where, the message and the note. Reports about anyone else go to the workspace's admins in their support inbox.

## Message archive

`ArchiveScreen` reads `GET /workspaces/:id/archive` (see [the archive](../messages.md#the-archive)), 100 entries at a time, newest first, and the next page as the list nears its end, with `beforeId`. Chips along the top choose Every room or one room of the workspace, which reads the first page again; only the latest request counts, so a slow page for the last choice never lands in the next. Each entry shows the room and author, the text through `MessageText`, so mentions show as names, Open file for each file it had (`GET /workspaces/:id/archive/files/:fileId`, opened in the browser), and what happened (`archiveReasonOf` in `@jalwa/client/archiveEntries`: Edited, Deleted, with who did it when it wasn't the author, Expired or Its room was deleted). The archive is never synced, as only the people who run a workspace may read it.

## Organisation

`OrganisationScreen`, for owners, is drawn through `SettingsView`. Roles are changed on the web only, as they aren't needed on the go; the phone shows and gives them. It reads `GET /organisations/:id` and `GET /organisations/:id/blocked-words` each time it comes into view.

- **Name and handle** (`organisation.edit`) shows both. Tapping either opens `OrganisationNameSheet`, which sends `PATCH /organisations/:id` with both and loads `/me` again, as names and handles come from it. A new handle asks first, as every slip handed out with the old one stops working, as the web's Organisation page does.
- **Workspaces** lists the organisation's workspaces, from `useWorkspace()`. **New workspace** (`workspace.create`) and tapping one to rename it (`workspace.manage`) open `WorkspaceScreen` (`/manage/workspace`, with `workspaceId` to rename). A new one takes the phone's time zone. It opens once the owner's membership has synced, and its name comes from `/me`, asked again after either change. As with a new room, the screen stops waiting after ten seconds (`useIsWaitOver`).
- **Keep for** is a picker of how long the archive keeps messages (`retentionOptionsOf` in `@jalwa/client/organisationSettings`: 30 and 90 days, 6 months, then 1, 2, 5 and 10 years, with the current number of days among them if it's none of those). It saves with `PATCH /organisations/:id` and `archiveRetentionDays`. A shorter time asks first, as the hourly `expire_archive` job then removes what's older, for good.
- **Blocked words** lists the words, as the backend keeps them: each once, lower-cased and sorted. **Block words** opens `AddBlockedWordsSheet`, where spaces, commas and new lines split what's typed into words (`blockedWordsOf`), as the backend takes one word each. Tapping a word asks, then stops blocking it. Each change reads the list again, applies the word added or taken out, so another owner's change since the screen opened isn't lost, and sends the whole list with `PUT /organisations/:id/blocked-words`, then shows what comes back. The screen makes one change at a time, retention included, as two at once could undo each other. See [Safety](../safety.md#word-filter).

## Activity

`ActivityScreen`, from the avatar's sheet for those with `activity.read` (workspace admins), reads `GET /workspaces/:id/activity` a page of 100 at a time (`ACTIVITY_PAGE_SIZE`), the next as the list reaches its end, as the web's Activity page does. Each line comes from `activityWordsOf` in `@jalwa/client/activityWordsOf`, shared with the web app and tested there, such as "Adam Adeyemi suspended Sam Carter". Only the latest request counts. `.maestro/activity.yaml` opens it and finds the seeded invite, taking the help picture `admin-activity`.

## Not in the app yet

Only the [web app](../web/overview.md) has these, decided on 4 December 2026: CSV import and export, as people prepare the file on a computer; bulk changes to many people; the workspace's quiet hours, as each person sets their own; what its admins' devices hold; and renaming the organisation or changing its handle.

No client can delete a workspace or put labels in a chosen order yet.

## Testing it

`.maestro/admin.yaml` signs in as Adam, the seeded admin, and walks the people list's chips and search, a label change with its preview (Cancel, then Give the label), the Manager chip, someone made a manager and a standard user again from the Role row's menu, an invite sent and withdrawn, a managed account and its slip, then made an admin with a new slip and given an email, and a new room made with Tara and a label, which opens with two members. It takes the help pictures `admin-people`, `admin-person`, `admin-change-role`, `admin-invite` and `admin-slip`.

`.maestro/labels.yaml` makes a group and a label in it as Adam, changes the label, archives and deletes it, deletes the group, and groups the room list another way. It takes `admin-new-label` and `admin-labels`. `tests/labels.test.ts` tests the helpers.

`.maestro/organisation.yaml` opens the archive as Adam, who has no Organisation entry, and finds Sam's message as first written and the one he deleted, then filters to 7B Science. As Olivia, the seeded owner, it sets Keep for to 2 years, blocks two words, stops blocking one, makes a workspace and renames it, then adds Ali's account to South and finds Priya there too, then makes Priya an owner and stops it again. It takes `admin-archive`, `admin-organisation`, `admin-new-workspace` and `admin-add-to-workspace`. `tests/archive.test.ts` and `tests/organisationSettings.test.ts` test the helpers.
