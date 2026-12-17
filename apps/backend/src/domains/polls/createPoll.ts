import { POLL_OPTIONS_MAX, POLL_OPTIONS_MIN } from '@jalwa/shared/limits'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database, PollOption } from '../../database/types.ts'
import AlreadyExistsError from '../../errors/AlreadyExistsError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import InvalidPollError from '../../errors/InvalidPollError.ts'
import PrivateThreadError from '../../errors/PrivateThreadError.ts'
import { enqueuePollVoteReminder } from '../../jobs/kinds/remindPollVoteJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import lockRoom from '../rooms/lockRoom.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'
import projectPollRecipients from './projectPollRecipients.ts'

export type CreatePoll = {
  id: string
  messageId: string
  question: string
  options: PollOption[]
  allowsMultiple: boolean
  closesAt?: Date | null
  // Asks people to vote: the people named, or everyone in the room when null
  asksVotes?: boolean
  chosenUserIds?: string[] | null
}

/**
 * Adds a poll to the actor's own message. A message has one poll at most. The question and options are censored
 * like a message. One that asks for votes asks everyone in the room or the people named, as a task does, and reminds
 * those who haven't voted, so only those who may set a task may ask. Sending the same poll twice adds it once.
 */
const createPoll = async (
  trx: Transaction<Database>,
  actor: Actor,
  {
    id,
    messageId,
    question,
    options,
    allowsMultiple,
    closesAt = null,
    asksVotes = false,
    chosenUserIds = null,
  }: CreatePoll,
  canOptions: CanOptions = {},
) => {
  const existing = await trx.selectFrom('sync.poll').selectAll().where('id', '=', id).executeTakeFirst()
  if (existing) {
    if (existing.message_id === messageId) return existing
    throw new IdConflictError()
  }

  const optionIds = new Set(options.map((option) => option.id))
  const optionTexts = new Set(options.map((option) => option.text.trim().toLowerCase()))
  const isValid =
    question.trim().length > 0 &&
    options.length >= POLL_OPTIONS_MIN &&
    options.length <= POLL_OPTIONS_MAX &&
    optionIds.size === options.length &&
    optionTexts.size === options.length &&
    !optionTexts.has('')
  if (!isValid) throw new InvalidPollError()

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  if (message.thread_user_id) throw new PrivateThreadError()
  const room = await trx.selectFrom('app.room').selectAll().where('id', '=', message.room_id).executeTakeFirstOrThrow()
  if (message.author_user_id !== actor.userId) throw new ForbiddenError()
  assertCanPost(actor, room, target, canOptions)
  if (asksVotes) {
    assertCan(actor, 'todo.create', target, canOptions)
    // Who it asks is worked out against the same members a grant or removal sees, as for a task
    await lockRoom(trx, message.room_id)
  }

  const hasPoll = await trx.selectFrom('sync.poll').select('id').where('message_id', '=', messageId).executeTakeFirst()
  if (hasPoll) throw new AlreadyExistsError()

  const blockedWords = await loadBlockedWords(trx, room.organisation_id)

  const created = await trx
    .insertInto('sync.poll')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      week: message.week,
      question: censorText(question.trim(), blockedWords),
      options: JSON.stringify(
        options.map((option) => ({ id: option.id, text: censorText(option.text.trim(), blockedWords) })),
      ),
      allows_multiple: allowsMultiple,
      closes_at: closesAt,
      asks_votes: asksVotes,
      chosen_user_ids: asksVotes && chosenUserIds ? JSON.stringify([...new Set(chosenUserIds)]) : null,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  if (asksVotes) {
    await projectPollRecipients(trx, { roomId: message.room_id, pollIds: [id] })
    await enqueuePollVoteReminder(trx, created)
  }
  return created
}

export default createPoll
