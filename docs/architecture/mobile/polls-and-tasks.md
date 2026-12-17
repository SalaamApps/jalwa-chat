---
title: Polls and tasks
sidebar_position: 31
---

# Polls and tasks

A poll or a task is part of its message. Both are written with the message in one local transaction (`postMessage` with `poll` or `task`), so the upload applies them together. See [Tasks](../tasks.md) for the backend's rules.

## Sending one

The composer's paperclip opens the attachment sheet, which has Poll, and Task for those with `todo.create`, in a room but not in a thread. A poll is a message, so it needs what posting does: `message.post`, or `message.post_in_broadcast` in a broadcast room. A task that chooses people asks at most 500 (`TODO_CHOSEN_PEOPLE_MAX`); more ask everyone. The sheets are in `src/tasks/ComposeSheets.tsx`:

- **Poll:** the question, two to ten answers (`@jalwa/client/pollProblemOf` checks them, shared with the web app), whether people may pick more than one, whether it asks everyone in the room or chosen people to vote, as a task does (see [Polls that ask people to vote](../polls.md)), and when it closes, if ever. Its send button sits below the form, outside the scroll, as the time wheels take the swipes that would scroll down to it.
- **Task:** made from the attach menu, or from a message's Make a task, which quotes that message (`replyToMessageId`), so a task set on someone's voice note or photo is open to the room. What to do, whether people hand something in (`needs_hand_in`), when it's due, and everyone in the room or chosen people. Due and closing times use the date and time sheet's chips and wheels (`DateTimePicker`), starting at tomorrow 09:00; a time gone by is refused with a sentence.

## A poll in a message

The bubble shows "Poll" and the question in its readable part; `PollCard` (`src/room/PollCard.tsx`) shows the options under it, each with its votes as a bar and the person's own ticked. Voting needs `message.react`, so members of a broadcast room vote too. Tapping votes with `castVote`, using `pickPollOption`: tapping a choice again takes it back, and in a poll of one choice another moves it. Once there are votes, See votes opens `PollVotesSheet`, which the room hosts: each option with the names of who chose it, from `voterIds` in `pollResultsOf`. Votes and who cast them already reach everyone in the room, so this shows nothing new; the web's poll card has the same in a popover. A poll that asks people to vote says "You’re asked to vote" to those it waits for, counts "3 of 13 voted" in place of the votes, and See votes adds who hasn't voted yet, from `waitingUserIds`. The summary sits on its own line above See votes and Close poll, as a row beside them would widen the bubble past the screen rather than wrap. Its author, or someone with `poll.close_any`, can close it. A closed poll keeps its results, and one reaching its closing time shows closed then (`useCallAt`).

## A task in a message

`TaskCard` (`src/tasks/TaskCard.tsx`) shows what kind it is, who it names (`taskAudienceOf`: "for Sam Patel and 2 others", nothing for everyone), when it's due, and, for each person the reader answers for (themselves and the accounts they look after), their status (`@jalwa/client/taskStatusOf`, shared with the web app) and their button:

- A plain task: `DoneButton`, a checkbox with `setTaskDone`. It reads Mark as done in grey with an outlined tick, then Done, filled, with "Tap again to undo". The thread bar uses it too. The web app's `DoneButton` matches it.
- A hand-in task: their private thread. Sending work there hands it in: `postMessage` writes the `todo_response` in its own local transaction right after the message's, so a hand-in the server refuses, say on a task closed meanwhile, never takes the work with it. It does so when the author is the person or the main account answering for them, the task is open and the answer isn't already handed in or approved. The server takes a hand-in only once such a message is there (`not_handed_in`), and the upload applies local transactions in order. The bar above that thread's composer (`TaskThreadBar`) says so, and offers Take it back until the work is reviewed; the server itself doesn't check that. Anything sent after taking it back hands it in again.

Only the sender and those with `todo.review_any` see "2 of 4 handed in": others' phones hold only their own answers, so a count would be wrong. Tapping it opens `TaskProgressSheet`: everyone asked, with their status, Approve and Send back once they've answered (`reviewTask`), and each one's private thread. The due date can change there, and the task can be closed. Deleting the task's message withdraws it: the backend removes the task with its recipients, answers and reviews (`deleteMessageParts`), so the confirmation on both apps says Withdraw this task. A room's open tasks are listed in its details.

## Events

The attachment sheet has Event too, in a room but not in a thread. `EventSheet`, in the same file as the other sheets, takes the title, where, when it starts (the date and time chips and wheels, from tomorrow 09:00), an end if any, up to four reminders, and whether they remind everyone. `eventProblemOf`, shared with the web app, checks it before sending. The send button sits below the form rather than in it, as the wheels take the swipes that would scroll down to it. Its author changes the event in the same sheet, given a `key` per event, as its fields start from the event it opens with.

`EventCard` (`src/room/EventCard.tsx`) shows it in the message, with Add to calendar, which opens the phone's own new-event screen (see [Events](../events.md)), and, for its author, Change, Cancel event (asking first) or Put it back on. The bubble's readable part says "Event", its title and when.

## Private task threads

Each person's thread on a task is theirs: it opens in `ThreadView` with `threadUserId` set, titled "Task thread with Ali". Its read cursor is keyed by whose thread it is (`makeReadCursorId`), so a teacher reading Ali's thread doesn't mark Sam's read. Nobody sees typing there, and it can't schedule messages.

## Accessibility

A poll's options and a task's buttons are elements of their own, outside the message's single readable element, so screen readers reach them. An option is a radio button, or a checkbox in a poll of several choices.

## Testing it

`.maestro/compose.yaml` opens the seeded poll's votes and finds Mo. `.maestro/tasks-pupil.yaml` signs in as Sam, a pupil: he votes, marks a task done, and hands in work that was sent back. `.maestro/tasks-teacher.yaml` signs in as Tara: she sends a poll and a task for chosen pupils, and approves Sam's work from the progress. `.maestro/polls.yaml` signs in as Tara: she sees the seeded trip poll count who voted and list Mo as not voted yet, then sends one asking only Mo. `.maestro/events.yaml` signs in as Tara too: she adds the seeded trip briefing to the calendar, changes it, cancels it and puts it back on, then sends another.
