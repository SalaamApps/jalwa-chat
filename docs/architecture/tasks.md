---
title: Tasks
sidebar_position: 7.5
---

# Tasks

A task is a message that asks people to do something, such as homework or a form to return. The people it asks mark it done, talk to the sender in a private thread, and the sender or an admin reviews what they sent.

## Making a task

A task belongs to a message, in `sync.todo`. The device writes the message and the task in one local transaction, so they are sent or refused together.

- Room admins and workspace admins can send tasks (`todo.create`). Members cannot.
- A message has one task at most, and a reply in a thread cannot be one. A task made from someone else's message, from its menu or from the composer while replying to it, is a new message of the sender's that quotes it (`reply_to_message_id`), so the task stays the sender's own. Sending it ends the composer's reply.
- A task asks everyone in the room, or the people it names in `chosen_user_ids`, up to 500.
- `due_at` is optional, and the sender can change it.
- `needs_hand_in` makes it a task each person hands in, such as homework, rather than one they tick. It is set when the task is made.
- The sender, the room's admins and the workspace's admins can close a task. Closing keeps who it asked as it was.

## Who a task asks

`sync.todo_recipient` has one row per person an open task asks. `projectTodoRecipients` works it out, and the reconcile runs it whenever membership changes, so someone who joins while a task is open is asked too.

- A task asks only people who can read its message, so someone added from when they joined is never asked by an earlier task.
- A task for everyone asks the room's members who do not run it. It leaves out room admins, people who run the workspace, and anyone there only through a linked account or by posting.
- A task that names people asks those of them in the room, its sender too if named. A sender who names themselves gets their own private thread and answers it as anyone asked does, and reviews their own hand-in.
- Someone who leaves the room stops being asked by an open task. A closed task keeps who it asked.

## Private threads

Every reply in a task's thread is private. Each person the task asks has a thread of their own: replies set `thread_user_id` to that person, and the backend sets `todo_sender_id` to the task's sender. Files and reactions on a private reply copy both.

A private thread is read by:

- the person it is about
- their main account, if theirs is a linked account
- the task's sender, while they are in the room
- the room's admins and the workspace's admins

The backend checks every private reply:

- A reply in a task's thread must name someone the task asks, or it is rejected with `invalid_thread`. It is never made public.
- A reply anywhere else must name nobody.
- Only the people who read the thread may write in it. A member may reply in their own thread even in a broadcast room.
- Once the person leaves the room, their thread is closed: replies, edits, reactions and reviews are refused with `thread_closed`. A delete still goes through. They keep reading the thread while they stay in the workspace.
- A private reply cannot have a poll or a pin, and cannot be forwarded.

## Done and reviewed

- `sync.todo_response` says someone has done a task. The person or their main account writes it, while the task is open. Its id is `makeKeyedId('todo_response', todoId, userId)`, and the later `submitted_at` wins. Deleting it takes it back.
- `sync.todo_review` is what the sender or an admin made of a response: `approved` or `returned`. It needs a response to review. Its id is `makeKeyedId('todo_review', todoId, userId)`, and the later `reviewed_at` wins.

Whatever someone sends with a response, such as a photo of the form, goes in their private thread as a reply with files.

A task that needs handing in is done only by handing it in: writing the response, as for any task. The person sends their work in their thread first, and handing in before they, or their main account, have sent anything there is refused with `not_handed_in`. A reply from the sender or an admin does not count. A reply never hands a task in by itself, so talking in the thread before the work is ready is safe. Taking it back deletes the response, as for any task, and handing it in again after it is sent back writes a newer one. Deleting the work after handing in leaves the task handed in, so the sender can send it back.

Deleting a task's message deletes the task, who it asked, the responses and the reviews. The private replies stay, like any thread's.

The audit log records `todo.set_due` with the due date `from` and `to`, `todo.close`, `todo.review` with its `verdict`, and `todo.remove_response`. A review and a response taken back have the person as their subject. Marking a task done is its own record, and is not logged.

## How threads reach devices

Room content leaves private replies out. Three streams send them, each keyed by a projected row:

| Stream              | Keyed by                     | Projected row                                                                                                            |
| ------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `task_threads`      | The person and the workspace | `thread_reader`: one per workspace member, and one per linked account for its main account                               |
| `task_threads_sent` | The sender and the room      | `task_sender_room`: one per room someone has sent a task in, while they are a member and have no `admin_room` row for it |
| `task_threads_run`  | The room                     | `admin_room`: one per room admin per room                                                                                |

People who run the workspace get every thread through `admin_content`, and have no `task_sender_room` or `admin_room` rows.

`thread_reader` is keyed by person and workspace rather than room, so someone keeps their own thread after leaving the room. It goes when they leave the workspace or are suspended.
