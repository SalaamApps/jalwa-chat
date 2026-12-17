---
title: Tasks, Reminders and Saved
sidebar_position: 32
---

# Tasks, Reminders and Saved

The three tabs after Rooms are lists that cut across rooms. Each is a `SectionedSwipeList` (`src/components/SectionedSwipeList.tsx`): plain section headings over `SwipeRow`s, in Legend List, with the same swipe, tap and long-press rules as [the room list](room-list.md). Each row's body is a `ListItem`: where it's from, a time at the top right, the message, and a line on where it's at. The time is red once it has gone by, grey when nothing waits on it (`toneOf`). Rows are memoised, since locking the scroll during a swipe re-renders the list, and get what they draw from besides their item through `extraData`.

Tapping a row opens its room at the message (`useOpenRoom` with a `RoomPlace`), jumping to it once the first page is in and loading older pages until it's there. A message in a thread opens its thread.

## Tasks

`TasksList` (`src/tasks/TasksList.tsx`) shows the open workspace's tasks, from `useTasks`. Chips at the top choose **Tasks** or **Assignments** (tasks that need handing in), and **Set for you** or **Set by you**; the second pair shows only to someone who has set tasks, so pupils and parents see one row of chips. Tasks and Assignments each say how many wait on the person (`waitingCountsOf`), so work waiting under the other isn't missed. The web's Tasks page has the same as tabs.

- **Set for you**: **To do** (or **To hand in** for assignments) and **Done**, what is asked of the person and the accounts they look after (`selectTasksAsked`). A linked account's rows say "For Ali". Each row carries that person's answer and its review, so `taskStateOf` tells where they are; a task waits until it's answered, or again once it's sent back. A closed task is done.
- **Set by you**: **Open** and **Closed**, what the person sent (`selectTasksSent`), with how many have answered.

`taskListItemsOf` (in `@jalwa/client`, with `taskSummaryOf` and `reminderItemsOf`, as the web app lists them too) builds one chip's sections, keeping the query's order: open first, then the soonest due, so overdue ones lead. Swiping a plain task right ticks it or unticks it (`setTaskDone`, as Mark done does). An assignment has no swipe: tapping it opens the person's private thread, where sending work hands it in. Due times turn red as they pass (`useClock`).

## Reminders

`RemindersList` (`src/saved/RemindersList.tsx`) shows saved messages with a reminder, in every workspace, as Apple Reminders does (`reminderItemsOf`): Overdue for days gone by, Today, Tomorrow, then dates, each soonest first, and Done last, the latest first. Rows under a day show only the time.

- Swipe right for **Done**, or **Not done** on a done one (`setSavedMessageDone`). Done stops the reminder and keeps it in the list, at the bottom. Marking it done offers Undo (`useUndo`, below).
- Swipe left to snooze: **1 hour**, **Tomorrow** at 09:00 or **Next week**, Monday at 09:00 (`setReminder`), counted from when the button is pressed. A new time undoes done, as the backend does.
- Long-press to pick another time in the date and time sheet (`ReminderSheet`), or delete the reminder. A reminder is a `saved_message` row with a time, so deleting it removes the row (`unsaveMessage`).

The tab's badge counts reminders due and not done, from `selectWaitingReminders`, which reads only `saved_message` so the badge doesn't rerun with every message that syncs. `useClock` (`src/components/useClock.ts`) moves the time on as each comes due, at midnight and when the app comes back to the front, so the badge, the red times and Today change then. A screen-reader label says Overdue where the time is red.

## Saved

`SavedList` (`src/saved/SavedList.tsx`) shows every message saved without a reminder, the latest saved first, in every workspace, from `useSavedMessages`. One with a reminder, done or not, is in Reminders only, and the message's menu offers Change reminder rather than Save. Chips above the list narrow it to one room; a room's chip goes once nothing from it is saved. Swipe left to **Unsave**; long-press to add a reminder, which moves it to Reminders.

## Undo

Ticking off a reminder and unsaving offer Undo rather than asking first. `useUndo` (`src/components/useUndo.tsx`) gives a screen `offerUndo(text, onUndo)` and the bar to render: what was done, a five-second countdown, Undo and an X. A new offer replaces the last, so ticking off several stays quick. The bar sits in the view's own bottom safe area, which on a tab takes in the floating tab bar. Undoing an unsave saves it again with its first `saved_at`, so it goes back to its place. The web app's `offerUndo` (`src/components/offerUndo.tsx`) is the same, as a toast.

A row shows the room and who wrote it, or the workspace for one saved in another workspace, as names are known per workspace. Its text is `messagePreviewOf`, as on the room list, from `previewColumnsOf` (`packages/client/src/queries/previewColumns.ts`), which the room list's query uses too. A saved message no longer on the device, such as after leaving its room, says so, and one since deleted says that.
