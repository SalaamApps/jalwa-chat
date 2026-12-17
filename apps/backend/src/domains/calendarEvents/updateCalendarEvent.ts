import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import InvalidCalendarEventError from '../../errors/InvalidCalendarEventError.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'
import { enqueueCalendarEventReminder } from '../../jobs/kinds/remindCalendarEventJob.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'
import { assertValidCalendarEvent } from './createCalendarEvent.ts'

export type CalendarEventChanges = {
  title?: string
  location?: string | null
  startsAt?: Date
  endsAt?: Date | null
  reminderMinutes?: number[]
  remindsEveryone?: boolean
  // Set to cancel it, null to put it back on
  cancelledAt?: Date | null
}

/**
 * Changes or cancels an event. Only its author may, while they can still post in the room; others can delete its
 * message as they can any. The reminders follow a new time: those still ahead go, those passed don't. Cancelling one
 * stops them.
 */
const updateCalendarEvent = async (
  trx: Transaction<Database>,
  actor: Actor,
  { eventId, changes }: { eventId: string; changes: CalendarEventChanges },
  canOptions: CanOptions = {},
) => {
  const event = await trx
    .selectFrom('sync.calendar_event')
    .selectAll()
    .where('id', '=', eventId)
    .forUpdate()
    .executeTakeFirst()
  if (!event || !canReadPeriod(actor, event.room_id, event.room_period_id)) throw new ParentMissingError()
  const room = await trx
    .selectFrom('app.room')
    .selectAll()
    .where('id', '=', event.room_id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new ParentMissingError()
  if (event.author_user_id !== actor.userId) throw new ForbiddenError()
  const target = {
    type: 'room' as const,
    organisationId: room.organisation_id,
    workspaceId: event.workspace_id,
    roomId: event.room_id,
  }
  assertCanPost(actor, room, target, canOptions)

  const next = {
    title: changes.title ?? event.title,
    startsAt: changes.startsAt ?? event.starts_at,
    endsAt: changes.endsAt === undefined ? event.ends_at : changes.endsAt,
    reminderMinutes: changes.reminderMinutes ?? event.reminder_minutes,
  }
  assertValidCalendarEvent(next)
  // A new start must still be to come; one left as it was may have passed, as its title can change after it
  const isMoved = changes.startsAt !== undefined && changes.startsAt.getTime() !== event.starts_at.getTime()
  if (isMoved && next.startsAt <= new Date()) throw new InvalidCalendarEventError()

  const blockedWords = await loadBlockedWords(trx, room.organisation_id)
  const location = changes.location?.trim()

  const updated = await trx
    .updateTable('sync.calendar_event')
    .set({
      ...(changes.title !== undefined ? { title: censorText(changes.title.trim(), blockedWords) } : {}),
      ...(changes.location !== undefined ? { location: location ? censorText(location, blockedWords) : null } : {}),
      starts_at: next.startsAt,
      ends_at: next.endsAt,
      reminder_minutes: JSON.stringify(next.reminderMinutes),
      ...(changes.remindsEveryone !== undefined ? { reminds_everyone: changes.remindsEveryone } : {}),
      // The server's time, as a device's clock may be wrong
      ...(changes.cancelledAt !== undefined
        ? { cancelled_at: changes.cancelledAt && (event.cancelled_at ?? new Date()) }
        : {}),
      updated_at: new Date(),
    })
    .where('id', '=', eventId)
    .returningAll()
    .executeTakeFirstOrThrow()

  await enqueueCalendarEventReminder(trx, updated)

  return updated
}

export default updateCalendarEvent
