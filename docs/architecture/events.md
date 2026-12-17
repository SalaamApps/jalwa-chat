---
title: Events
sidebar_position: 7.6
---

# Events

An event is a message that says something is happening, such as a parents' evening or a match: its title, when it starts and maybe ends, where, and the reminders it sends. People add it to their own calendar from the message.

## Making an event

An event belongs to a message, in `sync.calendar_event`, one per message. The device writes the message, with no text of its own, and the event in one local transaction (`postMessage` with `event`), so they are sent or refused together. `createCalendarEvent` checks:

- The message is the author's own, not in a task's private thread, and holds nothing else: no text, poll or task.
- They may post in the room (`assertCanPost`), so only admins send one in a broadcast room.
- A title of up to 200 characters (`EVENT_TITLE_MAX_LENGTH`) and a location of up to 200 (`EVENT_LOCATION_MAX_LENGTH`), both censored by the workspace's blocked words.
- A start still to come when the device wrote the message, as one offline for a while uploads it later, and an end, if any, not before it.
- Up to four reminders (`EVENT_REMINDERS_MAX`), each one of the times in `EVENT_REMINDER_MINUTES`: when it starts, or 10 or 30 minutes, 1 or 2 hours, 1 or 2 days or a week before.

A refused event comes back as `invalid_event`. Creating it again with the same id and message does nothing, as uploads can arrive twice.

## Changing and cancelling

Only its author changes an event, while they can still post in the room, with a `PATCH` of any of its fields, checked as when it was made; a new start must still be to come. Setting `cancelled_at` cancels it, with the server's time; `null` puts it back on. A cancelled event stays in the room, struck through, and sends no reminders. Deleting the message deletes the event (`deleteMessageParts`).

An event can't be forwarded: its reminders belong to the room it was sent in.

## Reminders

The person sending it chooses the reminders, and whether they reach everyone (`reminds_everyone`, on by default):

- **Everyone:** everyone who can read the room, even those who muted it or chose mentions only, as an `@important` message does, and on iPhone as time-sensitive.
- **Not everyone:** each person's own notification settings for the room decide, as for a new message.

Either way the author is reminded too, and so are those who read the message already. Quiet hours hold a reminder back.

One `remind_calendar_event` job per event, keyed by its id, sends them. Each run sends the reminder due now, if any, and adds itself again for the next one. A reminder up to 15 minutes late after a restart still goes; a later one is dropped, and so is one whose time came before the event was made or last changed, as its message just told everyone. A new or changed event adds the job again, which keeps the earlier time while it waits; a run that finds nothing due adds itself for the right time. Each run adds the next one before it sends, from the event read under a lock, so a change made during a run is kept. One whose event is cancelled, or whose message or room was deleted, does nothing. `calendarEventRemindersOf` works out what is due and when the next one is, and two reminders due together send one push.

The push's kind is `event`, and its text reads "Coming up: " and the room's name, then "Event: Parents' evening, Thu 7 Jan, 18:00" in the workspace's time zone.

## In the apps

The card in the message shows the title, when (`eventWhenOf`, in the device's time zone), where, and its reminders (`remindersWordsOf`). Its author sees Change, which opens the same form as a new one, and Cancel event, or Put it back on.

Add to calendar puts it in the person's own calendar, with its reminders as the calendar's alerts:

- **Web:** downloads an `.ics` file (`icsOf`), which a calendar app opens.
- **Phone:** opens the phone's own new-event screen, filled in, with expo-calendar's `createEventInCalendarAsync`. It needs no calendar permission: on iPhone the screen runs outside the app, and on Android it is the calendar app's own. The Android calendar permissions the module asks for are blocked in `app.json`.

An event shows as "Event: title" on the room list and in Saved, and search finds it by its title.
