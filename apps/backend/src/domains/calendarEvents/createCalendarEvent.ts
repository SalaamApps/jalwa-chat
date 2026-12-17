import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import AlreadyExistsError from '../../errors/AlreadyExistsError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import InvalidCalendarEventError from '../../errors/InvalidCalendarEventError.ts'
import PrivateThreadError from '../../errors/PrivateThreadError.ts'
import { enqueueCalendarEventReminder } from '../../jobs/kinds/remindCalendarEventJob.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'

export type CreateCalendarEvent = {
  id: string
  messageId: string
  title: string
  location?: string | null
  startsAt: Date
  endsAt?: Date | null
  reminderMinutes: number[]
  remindsEveryone: boolean
}

// Refuses an event with no title, one ending before it starts, or the same reminder twice
export const assertValidCalendarEvent = ({
  title,
  startsAt,
  endsAt,
  reminderMinutes,
}: Pick<CreateCalendarEvent, 'title' | 'startsAt' | 'endsAt' | 'reminderMinutes'>) => {
  if (!title.trim()) throw new InvalidCalendarEventError()
  if (endsAt && endsAt < startsAt) throw new InvalidCalendarEventError()
  if (new Set(reminderMinutes).size !== reminderMinutes.length) throw new InvalidCalendarEventError()
}

/**
 * Adds an event, such as a meeting, to the actor's own message, as a poll is added. A message has one event at most.
 * Its title and place are censored like a message. Its reminders are scheduled; one whose time has passed is not
 * sent. Sending the same event twice adds it once.
 */
const createCalendarEvent = async (
  trx: Transaction<Database>,
  actor: Actor,
  event: CreateCalendarEvent,
  canOptions: CanOptions = {},
) => {
  const existing = await trx.selectFrom('sync.calendar_event').selectAll().where('id', '=', event.id).executeTakeFirst()
  if (existing) {
    if (existing.message_id === event.messageId) return existing
    throw new IdConflictError()
  }
  const { message, target } = await findReactableMessageOrFail(trx, actor, event.messageId)
  if (message.thread_user_id) throw new PrivateThreadError()
  const room = await trx.selectFrom('app.room').selectAll().where('id', '=', message.room_id).executeTakeFirstOrThrow()
  if (message.author_user_id !== actor.userId) throw new ForbiddenError()
  assertCanPost(actor, room, target, canOptions)
  assertValidCalendarEvent(event)
  // Still to come when the device wrote it, as one offline for a while uploads it later
  if (event.startsAt <= message.client_created_at) throw new InvalidCalendarEventError()

  const hasEvent = await trx
    .selectFrom('sync.calendar_event')
    .select('id')
    .where('message_id', '=', event.messageId)
    .executeTakeFirst()
  if (hasEvent) throw new AlreadyExistsError()
  // An event is the whole message, so one with text, a poll or a task can't take one
  const holdsMore = await trx
    .selectFrom('sync.message')
    .select('id')
    .where('id', '=', event.messageId)
    .where('content', '!=', '')
    .unionAll(trx.selectFrom('sync.poll').select('id').where('message_id', '=', event.messageId))
    .unionAll(trx.selectFrom('sync.todo').select('id').where('message_id', '=', event.messageId))
    .executeTakeFirst()
  if (holdsMore) throw new InvalidCalendarEventError()

  const blockedWords = await loadBlockedWords(trx, room.organisation_id)
  const location = event.location?.trim()

  const created = await trx
    .insertInto('sync.calendar_event')
    .values({
      id: event.id,
      message_id: event.messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      week: message.week,
      author_user_id: actor.userId,
      title: censorText(event.title.trim(), blockedWords),
      location: location ? censorText(location, blockedWords) : null,
      starts_at: event.startsAt,
      ends_at: event.endsAt ?? null,
      reminder_minutes: JSON.stringify(event.reminderMinutes),
      reminds_everyone: event.remindsEveryone,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  await enqueueCalendarEventReminder(trx, created)

  return created
}

export default createCalendarEvent
