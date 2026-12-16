---
title: The date and time sheet
sidebar_position: 29
---

# The date and time sheet

`DateTimeSheet` (`src/components/DateTimeSheet.tsx`) picks a time to come, wherever the app asks for one: scheduling a message, Remind me, and moving either. As chosen in the plan's decided design, it has chips for In an hour, This evening (while it's still to come), Tomorrow at 09:00 and Next Monday at 09:00, above day, hour and minute wheels. Remind me has its own chips, `reminderTimes`, passed as `suggestions` from `useReminderTimes`: In 5 minutes, In 30 minutes, In an hour, and Tomorrow as the person's quiet hours end, or at 09:00 without them, as a reminder in quiet hours still comes. It is always 24-hour and the same on both phones. The button says what will happen, as in "Send tomorrow at 09:00". A time that goes by while the sheet is open greys the button and asks for a time still to come (`useCallAt` wakes it then).

The time helpers are in `@jalwa/client/dateTime`, shared with the web app and tested in `packages/client/tests/dateTime.test.ts`. They count days in calendar days, not 24-hour steps, so Today and Tomorrow stay right on the two clock-change days (`packages/client/tests/dateTimeClockChange.test.ts` runs in London time across both). The day wheel runs 60 days ahead, or further for a time set elsewhere further out, such as on the web. The chips work out their time again when tapped, so In an hour means from the tap.

The wheels come from the prototype and keep what took work there:

- A wheel tells the sheet its row only once it has been still for 100 ms. Reporting rows mid-fling makes the answer arrive late and pull the wheel back.
- A chip moves the wheels without them reporting back, so they don't undo it.
- Each wheel is an adjustable control for screen readers, with increment and decrement.
- No `nestedScrollEnabled`: on Android it hands a flick's leftover speed to the sheet, which closes.

## Where it is used

| Where                        | Does                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Holding Send in the composer | `scheduleMessage` in `@jalwa/client`. It syncs like any write; once on the server, it is posted when due, even with the phone off |
| Remind me in the focus view  | `saveMessage` with `remindAt`, which saves the message too, or moves its reminder                                                 |
| Reminders and Saved tabs     | `setReminder`, from a long-press (`ReminderSheet`)                                                                                |
| The Scheduled list           | Change the time, with `updateScheduledMessage`                                                                                    |

## The Scheduled list

`ScheduledScreen` (`src/scheduled/ScheduledScreen.tsx`, the `/scheduled` route) lists the person's messages waiting to be sent, the soonest first, from `useScheduledMessages`. It opens from the account sheet, until Settings comes, and from the schedule sheet's "See scheduled messages". Tapping one offers Send now (its time moves to now), Change the time, Change the message, and Don't send. Each change writes only what changed (`updateScheduledMessage`), so a new time never puts back older text changed on the web since. Change the message shows only once the room's people are on the phone, so names in it become mentions again. A message whose author can no longer post in its room when it falls due is refused, and shows in that room as Not sent with its text.

## Sheets one after another

iOS can't show a sheet while another is still going away, so a sheet that follows another waits for it with `afterSheetCloses`. A sheet also reports that it closed only when its animation ends, which can be after the app has moved on to the next one, so `Sheet` passes `onClose` on only while it is still meant to be open, such as when someone swipes it down.

## Testing it

`.maestro/schedule.yaml` schedules a message as Tom by holding Send, sets a reminder on Adam's message, then changes the scheduled message's time and cancels it from the Scheduled list.
