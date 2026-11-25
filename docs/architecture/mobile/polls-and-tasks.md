---
title: Polls and tasks
sidebar_position: 31
---

# Polls and tasks

A poll or a task is part of its message. Both are written with the message in one local transaction (`postMessage` with `poll` or `task`), so the upload applies them together. See [Tasks](../tasks.md) for the backend's rules.

## Sending one

The composer's ⊕ opens a sheet with Poll, and Task for those with `todo.create`. Polls need only `message.post`. The sheets are in `src/tasks/ComposeSheets.tsx`:

- **Poll:** the question, two to ten answers (`pollProblemOf` checks them, tested in `tests/pollProblemOf.test.ts`), whether people may pick more than one, and when it closes, if ever.
- **Task:** what to do, whether people hand something in (`needs_hand_in`), when it's due, and everyone in the room or chosen people. Due and closing times use the date and time sheet's chips and wheels (`DateTimePicker`), starting at tomorrow 09:00; a time gone by is refused with a sentence.

## A poll in a message

The bubble shows "Poll" and the question in its readable part; `PollCard` (`src/room/PollCard.tsx`) shows the options under it, each with its votes as a bar and the person's own ticked. Tapping votes with `castVote`, using `pickPollOption`: tapping a choice again takes it back, and in a poll of one choice another moves it. Its author, or someone with `poll.close_any`, can close it. A closed poll keeps its results.

## A task in a message

`TaskCard` (`src/tasks/TaskCard.tsx`) shows what kind it is, when it's due, and, for each person the reader answers for (themselves and the accounts they look after), their status (`taskStatusOf`) and their button:

- A plain task: Mark done, or Mark not done, with `setTaskDone`.
- A hand-in task: their private thread. Work is sent there first, then handed in with the bar above that thread's composer (`TaskThreadBar`), which also takes a hand-in back until it's reviewed. The server takes a hand-in only once there's work in the thread.

Only the sender and those with `todo.review_any` see "2 of 4 handed in": others' phones hold only their own answers, so a count would be wrong. Tapping it opens `TaskProgressSheet`: everyone asked, with their status, Approve and Send back once they've answered (`reviewTask`), and each one's private thread. The due date can change there, and the task can be closed.

## Private task threads

Each person's thread on a task is theirs: it opens in `ThreadView` with `threadUserId` set, titled "Task thread with Ali". Its read cursor is keyed by whose thread it is (`makeReadCursorId`), so a teacher reading Ali's thread doesn't mark Sam's read. Nobody sees typing there, and it can't schedule messages.

## Accessibility

A poll's options and a task's buttons are elements of their own, outside the message's single readable element, so screen readers reach them. An option is a radio button, or a checkbox in a poll of several choices.

## Testing it

`.maestro/tasks-pupil.yaml` signs in as Sam, a pupil: he votes, marks a task done, and hands in work that was sent back. `.maestro/tasks-teacher.yaml` signs in as Tara: she sends a poll and a task for chosen pupils, and approves Sam's work from the progress.
