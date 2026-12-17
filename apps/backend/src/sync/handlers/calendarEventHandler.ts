import { CalendarEventPatchSchema, CalendarEventPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import createCalendarEvent from '../../domains/calendarEvents/createCalendarEvent.ts'
import updateCalendarEvent from '../../domains/calendarEvents/updateCalendarEvent.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const calendarEventHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(CalendarEventPutSchema, entry.data)
    await createCalendarEvent(
      trx,
      actor,
      {
        id: entry.id,
        messageId: data.message_id,
        title: data.title,
        location: data.location ?? null,
        startsAt: data.starts_at,
        endsAt: data.ends_at ?? null,
        reminderMinutes: data.reminder_minutes,
        remindsEveryone: data.reminds_everyone,
      },
      { via: 'upload' },
    )
  },

  patch: async ({ trx, actor }, entry) => {
    const data = parseData(CalendarEventPatchSchema, entry.data)
    await updateCalendarEvent(
      trx,
      actor,
      {
        eventId: entry.id,
        changes: {
          title: data.title,
          location: data.location,
          startsAt: data.starts_at,
          endsAt: data.ends_at,
          reminderMinutes: data.reminder_minutes,
          remindsEveryone: data.reminds_everyone,
          cancelledAt: data.cancelled_at,
        },
      },
      { via: 'upload' },
    )
  },
}

export default calendarEventHandler
