import { PushKind } from '@jalwa/shared/pushes'
import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import calendarEventRemindersOf from '../../domains/calendarEvents/calendarEventRemindersOf.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import findPushRecipients from '../../domains/push/findPushRecipients.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

type EventTimes = {
  id: string
  starts_at: Date
  reminder_minutes: number[]
  cancelled_at: Date | null
  updated_at: Date
}

const keyOf = (eventId: string) => `remind_calendar_event:${eventId}`

/**
 * Sends an event's reminders, each at its time before the event starts, to whoever its message notifies; or, when it
 * reminds everyone, to all who can read it, past a mute, as @important does. Its author is reminded too, and so are
 * those who read the message already. Quiet hours hold a reminder back. One job per event, which adds itself again
 * for the next reminder, so a changed time or a cancellation needs nothing more than adding it again. A reminder whose
 * time came before the event's last change is never sent.
 */
const remindCalendarEventJob = defineJobKind({
  name: 'remind_calendar_event',
  lane: 'urgent',
  schema: z.object({ eventId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { eventId }) => {
    // The next run is added before this one sends, from the event read under a lock, so a change made meanwhile is
    // never overwritten by a time worked out from before it, and a failed send doesn't send the next one again
    const due = await db.transaction().execute(async (trx) => {
      const event = await trx
        .selectFrom('sync.calendar_event as event')
        .innerJoin('app.room', 'app.room.id', 'event.room_id')
        .innerJoin('sync.message', 'sync.message.id', 'event.message_id')
        .selectAll('event')
        .where('event.id', '=', eventId)
        .where('app.room.deleted_at', 'is', null)
        .where('sync.message.deleted_at', 'is', null)
        .forUpdate('event')
        .executeTakeFirst()
      if (!event || event.cancelled_at) return null

      const { isDue, nextAt } = calendarEventRemindersOf({
        startsAt: event.starts_at,
        reminderMinutes: event.reminder_minutes,
        now: new Date(),
        changedAt: event.updated_at,
      })
      if (nextAt) await enqueue(trx, remindCalendarEventJob, { eventId }, { key: keyOf(eventId), dueAt: nextAt })
      return isDue ? event : null
    })
    if (!due) return

    const message = await db.selectFrom('sync.message').selectAll().where('id', '=', due.message_id).executeTakeFirst()
    if (!message) return
    const { userIds } = await findPushRecipients(db, message, {
      eventReminder: { isForEveryone: due.reminds_everyone },
    })
    const devices = await findPushDevices(db, { userIds, workspaceId: due.workspace_id, ignoreQuietHours: false })
    await sendPushes(db, push, devices, {
      kind: PushKind.event,
      roomId: due.room_id,
      messageId: due.message_id,
      important: due.reminds_everyone,
    })
  },
})

export default remindCalendarEventJob

/**
 * Adds the job for an event's next reminder, if one is still ahead. One per event: adding it again keeps the earlier
 * time, and a run that finds nothing due then adds itself for the right one.
 */
export const enqueueCalendarEventReminder = async (trx: Transaction<Database>, event: EventTimes) => {
  if (event.cancelled_at) return
  const now = new Date()
  const { isDue, nextAt } = calendarEventRemindersOf({
    startsAt: event.starts_at,
    reminderMinutes: event.reminder_minutes,
    now,
    changedAt: event.updated_at,
  })
  const dueAt = isDue ? now : nextAt
  if (!dueAt) return
  await enqueue(trx, remindCalendarEventJob, { eventId: event.id }, { key: keyOf(event.id), dueAt })
}
