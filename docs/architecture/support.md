---
title: Support and reports
sidebar_position: 8.5
---

# Support and reports

## Support conversations

A support conversation is a person's private conversation with their workspace's admins, as a team. It is a room of the kind `support`, with `support_user_id` set to the person.

- `POST /workspaces/:id/support` opens the caller's conversation, making it the first time. There is one per person per workspace.
- Its members are the person and, for a linked account, the main account. Nobody else can be added: adding members, adding a label for people, an invite or a managed account naming it is refused with `409` and the code `support_conversation_private`, or `404` for an invite. `grantRoomAccess` checks it, so every way into a room does.
- The workspace's admins read and answer every one without joining it. An admin who answers is added with the source `posted`, so the member list shows the admins who have answered.
- Anyone in it can mention any of the workspace's admins, whether they have answered or not. Everyone in a workspace gets its admins in the `label_definitions` stream: only the id, workspace and `name` of each `admin_workspace` row, as the device table `workspace_admin`, so nobody else learns an admin's other settings. `useMentionablePeople` in `@jalwa/hooks` adds them to the room's members for the composer in a support conversation, `usePeopleNames`' `nameOf` names them anywhere, and `recordMentions` records them. The lists people are added to rooms from leave them out, as an admin outside a person's rooms isn't someone they may add. `projectAdminWorkspaces` keeps the name, and `writeProfile` changes it when the admin renames themselves.
- It is on the room list of the person and their main account, never on an admin's, even after they answer.
- Nothing can be forwarded out of it.
- A workspace's admins can turn Message the admins off (`PUT /workspaces/:id/support-enabled`, `workspace.edit`). `app.workspace.support_enabled` is copied onto every `sync.workspace_member` row, as `default_grouping` is, so the actor on both sides has `supportEnabled` and `can` refuses `support.open` while it's off. Nobody starts a new conversation then. Those already started stay, so the admins can answer them, and a report still opens the reporter's (`isForReport`), as reports are for safeguarding.

A support message pushes to the workspace's admins, except those whose support pushes are off: a row in `app.support_push_off`, set with `PUT /workspaces/:id/support-pushes/:userId` and `{ "on": false }` (`workspace.edit`). The workspace settings page lists them as `support_pushes_off_user_ids`. Turning off the last admin left on is refused with `409` and the code `last_support_admin`, and turning off someone who isn't an admin with `404`. Should the admins left on all stop being admins, `findPushRecipients` pushes to every admin again, so a message to the admins always reaches someone. It leaves the author out only after choosing, so an admin answering doesn't stand in for the others. An admin who is off still has every conversation in their inbox, and someone who becomes an admin later starts on. A message that mentions an admin by name pushes to them whether they are on or off; `@all` doesn't count. `projectAdminWorkspaces` deletes the row when its admin steps down, so they start on again if they come back, and `deleteAccount` deletes it with the account.

The admins' inbox reads `sync.support_conversation`, one row per conversation, through the `admin_state` stream. `waiting` is true while the person, or their main account, spoke last.

## Report to admins

`POST /messages/:id/report` reports a message the caller can read, with an optional `note`.

- The report goes into the reporter's support conversation, as a copy of the message with a `message_forward` row naming the original. The workspace's admins read it there.
- The copy is not censored again, since the message may predate a word being blocked.
- The note, if any, follows it as a message of its own.
- Deleting the original does not delete the copy, unlike other forwarded copies, so nobody can remove what was reported about them.

A report about someone who runs the workspace goes to the organisation's owners instead, so it never reaches the person it is about:

- It is stored in `app.content_report`, with what the message said.
- Each owner other than the person reported gets an email saying there is a report, without what it is about.
- With no other owner, the email goes to `SUPPORT_EMAIL`.
- Owners read reports with `GET /organisations/:id/reports`, each with the names of the people, room and workspace.
