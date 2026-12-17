import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

export type UpdateCalendarEventPayload = {
  title: string
  location: string | null
  startsAt: string
  endsAt: string | null
  reminderMinutes: number[]
  remindsEveryone: boolean
  isCancelled: boolean
}

/**
 * Changes an event its author posted, or cancels it, on the device first. Only the fields given change, so the
 * upload names only those.
 */
const updateCalendarEvent = async (
  db: Kysely<Database>,
  eventId: string,
  change: Partial<UpdateCalendarEventPayload>,
) => {
  await db
    .updateTable('calendar_event')
    .set({
      ...(change.title !== undefined ? { title: change.title } : {}),
      ...(change.location !== undefined ? { location: change.location } : {}),
      ...(change.startsAt !== undefined ? { starts_at: change.startsAt } : {}),
      ...(change.endsAt !== undefined ? { ends_at: change.endsAt } : {}),
      ...(change.reminderMinutes !== undefined ? { reminder_minutes: JSON.stringify(change.reminderMinutes) } : {}),
      ...(change.remindsEveryone !== undefined ? { reminds_everyone: change.remindsEveryone ? 1 : 0 } : {}),
      ...(change.isCancelled !== undefined
        ? { cancelled_at: change.isCancelled ? new Date().toISOString() : null }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .where('id', '=', eventId)
    .execute()
}

export default updateCalendarEvent
