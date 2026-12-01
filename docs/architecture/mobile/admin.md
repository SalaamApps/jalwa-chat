---
title: Admin
sidebar_position: 40
---

# Admin

Admins manage day-to-day things from the phone, and heavy setup stays on the web. On the avatar's sheet (`src/shell/AccountSheet.tsx`), each entry shows only when `can()` allows it for the open workspace:

| Entry             | Action                       | Screen                              |
| ----------------- | ---------------------------- | ----------------------------------- |
| New room          | `room.create`                | `/manage/new-room`, `NewRoomScreen` |
| Manage people     | `member.list`                | `/manage/people`, `PeopleScreen`    |
| Reported messages | `organisation.manage_owners` | `/manage/reports`, `ReportsScreen`  |

Members never see them. The screens live in `src/manage/`, with routes in `src/app/(app)/manage/`. The backend checks every action again, so hiding an entry is only a convenience.

## Read over HTTP, not synced

The people list, invites and reports are read with `request` rather than from the database on the phone, as the web does. They are only for admins, and syncing every person's email, health and labels to every admin's phone would cost more than it saves. `useWorkspaceMembers` reads `GET /workspaces/:id/members` (and `GET /workspaces/:id/invites` for someone who can invite) each time the screen comes into view, so a change made on a person's screen shows when you go back. Only the latest answer counts. Rooms and labels for the forms come from the synced database (`useWorkspaceRooms`, `useLabels`), so they work offline and stay live.

Screens never compare a role, as the lint rule says. `workspaceMembers.ts` asks the permissions module which roles can do what (`getWorkspaceRolesAllowing('member.list')` for admins, `getOrganisationRolesAllowing('organisation.manage_owners')` for owners), and the pure helpers there are tested in `tests/workspaceMembers.test.ts`: `peopleOf` for the search and chips, `roleWordsOf`, `healthWordsOf` and `labelChangeWordsOf`.

## People

A search field over name, title, email and username (every word must match), then chips: Everyone, Invites with a count, Admins, Guests, Suspended, and one for each people label. Everyone leaves out suspended people, who have their own chip. Each row has the person's role and anything an admin should know (managed account, linked account, guest, suspended), and a red chip when they may miss messages: No app, Notifications off or Not seen lately, from the backend's member health. Invites shows the waiting invites, each with Withdraw (`DELETE /invites/:id`).

Invite and Make an account sit above the chips, for those who can. The list is a Legend List; it, the chips and the invites let a tap through while the search keyboard is up, so the first tap opens a row rather than only closing the keyboard.

## A person

`PersonScreen` is drawn in the platform's own controls through `SettingsView`, as room details are:

- **Labels:** a switch for each people label. Before a label changes, the screen asks `POST /workspaces/:id/members/bulk` with `preview: true` for what it does to their rooms, and says so, such as "Adds Mo Rahman to 3 rooms", with Cancel. Only then does it save with `PUT /workspaces/:id/members/:userId/labels`, which takes the whole set: `nextLabelIdsOf` leaves out archived labels, which the backend refuses, and gives one label at most from a group that takes one, so another from it replaces theirs. The switches show what the server holds, read again after every change, even a refused one. A label can bring someone into many rooms, so this is the plan's "Adds Jane to 12 rooms" first.
- **Managed account:** Name and title (`PUT /organisations/:id/members/:userId/profile`), Reset password (`POST …/password-reset`, which signs them out everywhere and gives a new slip), and Looked after by, a picker of the people who aren't managed accounts, which links (`POST /workspaces/:id/links`) or unlinks (`DELETE /workspaces/:id/links/:userId`). An account is linked to one person at a time, so a change unlinks the old one first. `mainAccountsOf` offers people with their own sign-in who aren't suspended or linked themselves, and whoever looks after it now.
- **Make owner**, for owners, **Suspend** or **Let back in** (`PUT` and `DELETE …/suspension`), and **Remove from the workspace**, each after a confirmation, and never on yourself. The backend refuses to suspend an owner or to remove someone who is in the workspace as an owner, so those aren't offered (`canBeSuspended`, `canBeRemoved`).

Changing someone's workspace role is not on the phone or the web yet; the backend has no route for it.

## Invites, managed accounts and new rooms

These are short forms on `FormPage`, with `TextField`s and `ChipChoice`, chips that wrap, for one choice (a role, how long they stay, who can post) or several (rooms and labels).

- **Invite someone** (`POST /workspaces/:id/invites`): email, Member or Admin, Stays or a guest until a day picked on the [date and time sheet](date-and-time.md), rooms, what the rooms show, and labels.
- **Make an account** (`POST /workspaces/:id/managed-accounts`): name, username, rooms and labels. The answer has the sign-in slip, shown once in `SlipSheet`, as the backend keeps only a hash of the password. Swiped away or closed with Android's back, it asks first, with Show it again. It shows the slip's QR, which the phone that will use the account scans to sign in (see [Links and the sign-in slip QR](links.md)). **Share or print** hands it to the phone's share sheet as text, with the link, to print, AirDrop or message.
- **New room** (`POST /workspaces/:id/rooms`): name, description, who is in it and who can post. It opens with `router.replace` only once the room has synced to the phone, as the room screen shows rooms the phone holds; until then the button says Opening the room…. After ten seconds, as when the phone is offline, it says the room is made and shows once the phone is back online, with Done. People and labels are added in [room details](room-details.md).

The support inbox is already on the room list, under Support, for admins (see [room list](room-list.md)).

## Reported messages

Owners see reports about messages from the people who run a workspace (`GET /organisations/:id/reports`), newest first, with who reported whom, where, the message and the note. Reports about anyone else go to the workspace's admins in their support inbox.

## Kept on the web

CSV import and export, bulk changes to many people, building label groups and labels, the workspace's settings, the archive, and creating an organisation.

## Testing it

`.maestro/admin.yaml` signs in as Adam, the seeded admin, and walks the people list's chips and search, a label change with its preview (Cancel, then Give the label), an invite sent and withdrawn, a managed account and its slip, and a new room opening. It takes the help pictures `admin-people`, `admin-person`, `admin-invite` and `admin-slip`.
