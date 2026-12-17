---
title: Polls that ask people to vote
sidebar_position: 7.55
---

# Polls that ask people to vote

A poll can work like a task: it asks people to vote, shows how many of them have, and reminds those who haven't. A teacher asking a class which trip day suits them sees "9 of 13 voted" and who is missing. How a poll works otherwise, its options, votes and closing, is in [Messages](./messages.md#polls).

## Asking

`sync.poll.asks_votes` marks a poll that asks, and `chosen_user_ids` names the people it asks, or is null for everyone in the room. Both are set when the poll is made and never change; a poll that doesn't ask keeps `chosen_user_ids` null whatever the device sent. The device sends them with the poll (`postMessage` with `poll.askedUserIds`: none chosen asks everyone), and the backend checks at most 500 are named (`TODO_CHOSEN_PEOPLE_MAX`), as for a task.

Asking sets people something to do and sends them reminders, so it takes `todo.create`, as setting a task does: the room's admins and those who run the workspace. Anyone else's asking poll is refused with `forbidden`, and both apps show the switch only to those who have it. `createPoll` takes the room's lock before working out who it asks, as `createTodo` does, so a member added or removed at the same moment is counted the same way the membership change counts them.

Who it asks follows a task's rules, in `findAskedMembers`, which both share:

- Only current members who can read the poll's message, so someone added from when they joined is never asked by an earlier one.
- One for everyone asks the room's members, leaving out its sender, the room's admins, those who run the workspace and anyone there only through a linked account or by posting.
- One that names people asks those of them in the room, admins too, but never its sender.

`sync.poll_recipient` has one row per person an open poll asks. `projectPollRecipients` works it out, when the poll is made and, as for tasks, whenever the room's membership or the workspace's access changes (`reconcileRoomMembers`, `refreshWorkspaceAccess`), so someone who joins while it is open is asked too and someone who leaves is no longer counted. A poll that is closed, or past its closing time, keeps who it asked. Deleting the message deletes its rows.

The rows sync like task recipients: in `room_content` to everyone in the room, in `hidden_room_content` only the person's own, and in `admin_content` to those who run the workspace. See [Sync](./sync.md).

## Counting

`selectRoomPolls` reads a poll's recipients with its votes, and `pollResultsOf` gives `askedVotedCount`, how many of those asked hold a vote, and `waitingUserIds`, who hasn't voted. A vote from someone it doesn't ask counts in the results but not in the "of". In a room that hides its members, only its admins see the count, as only they see the results.

A poll asking the person that they haven't voted in counts as something to do in the room list (`waiting_tasks` in `selectRoomList`), until they vote or it closes, with its closing time as its due time. One that passes its closing time leaves the count when the list is next read.

## Reminders

One `remind_poll_vote` job per poll, keyed by its id, reminds those it asks who haven't voted, as push kind `vote`, which reads "Please vote: " and the room's name. `pollVoteRemindersOf` works out the times:

- A poll that closes reminds a day before and 2 hours before it closes, leaving out any that came before it was sent.
- One that never closes reminds once, a day after it was sent.

Each run adds the next one before it sends, so a failed send doesn't skip it. A reminder up to 15 minutes late still goes; a later one is dropped. Quiet hours hold one back. A closed poll, or one whose message or room was deleted, sends nothing. The closing time never changes, so the job needs no lock against a change, unlike an [event's](./events.md#reminders).
