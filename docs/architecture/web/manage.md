---
title: Managing a workspace
sidebar_position: 45
---

# Managing a workspace

The back-office: the reason the web app exists for admins.

The Manage side of the sidebar lists the pages the person's role allows, checked with `can()` as the backend checks the same. Its pages load apart from chat, as most people never open them. Every serious change asks first and says what it does.

- **People** is a table of everyone in the workspace, read from `GET /workspaces/:id/members` as admins' lists never sync. Search, who to show, a label, whether they get messages and the order all live in the address, so a filtered list can be bookmarked or sent. Each row's menu has the quick fixes: labels, a new password for a managed account, admin and owner, suspending and removing. Ticking people offers to give or take labels and rooms for all of them, with the bulk route's preview first. The change goes in one request, with a spinner on its button, so it is taken whole or not at all. The change runs in a job, so the table reads again a few seconds later.
- **A person's page** has everything else: their labels by group, a managed account's name and title, who looks after it and its other workspaces.
- **Invites and managed accounts** start from the People page. A new managed account, or a reset password, shows its sign-in slip once, to copy or print with its QR. Ticking managed accounts offers new passwords for all of them, one after another, with every slip on one printable sheet.
- **Import** reads a CSV file, or pasted rows, through the backend's preview, and lists every line with the ones to fix first. Bring them in stays off until every line is right, as the backend refuses a file with any problem. The tab that starts an import follows it to the end, shows the new slips once and asks before the page is left meanwhile. It offers a template with only the column names, the export, and the latest imports. See [CSV import and export](../people.md#csv-import-and-export).
- **Rooms** is a table of every room of the workspace, joined or not, from `GET /workspaces/:id/rooms`: how many people, its labels and those that bring people in, who can post, its last message and auto-delete. A name opens the room. New room is here too, and at the foot of the chat list: `NewRoomDialog` takes room labels, labels for people and people by name, from `GET /workspaces/:id/members` (`useWorkspaceNames`, shared with Add people), as the phone's form does.
- **Workspace settings** shows each part to whoever may change it: the name and time zone for owners, quiet hours as they are set now and whether people can message the admins for admins, and for owners whether admins' devices hold every room, with how big each admin's largest phone is and how long its first sync took. Deleting a workspace goes through support, at `VITE_SUPPORT_EMAIL`. The support inbox stays in the room list.
- **Labels** lists the groups with their labels, the labels in no group, then archived ones, from the synced copy, so it stays live. A label or group opens in a dialog to change, archive or delete; what it is for and where it is used are set when it is made. Labels of the whole organisation show to every admin, but only owners can open them. It also sets how everyone's room list is grouped until each person picks their own. It uses the phone's helpers in `@jalwa/client/labelSettings`.
- **Archive** shows what messages said before they were edited, deleted or auto-deleted, newest first, for every room or one, with the files they held. Older entries load a hundred at a time.
- **Activity** lists who invited, removed, suspended or changed whom, and when, from `GET /workspaces/:id/activity`, a hundred at a time. See [Admin screens](../people.md#admin-screens).
- **Organisation**, for owners, has the name and handle, asking first before a new handle as every slip handed out stops working; the workspaces, to make or rename; the owners; how long the archive keeps messages, asking first before a shorter time; and the blocked words, where each change reads the list again so another owner's change stays. **Manage subscription** links to `VITE_BILLING_URL` where it is set.
- **Reported messages**, for owners, lists reports about messages from the people who run a workspace, with what each said and a link to it.
