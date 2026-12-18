import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import isSingleEmoji from '@jalwa/shared/isSingleEmoji'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InvalidEmojiError from '../../errors/InvalidEmojiError.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import assertThreadOpen from '../todos/assertThreadOpen.ts'

type SetReaction = {
  id: string
  messageId: string
  emoji: string
  reactedAt: Date
}

/**
 * Sets the actor's one reaction to a message. The later reaction wins, by the device's time capped at when the backend
 * received it, so a phone that was offline cannot undo a newer reaction from a tablet. Sending the same reaction twice
 * changes nothing.
 */
const setReaction = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, messageId, emoji, reactedAt }: SetReaction,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('message_reaction', messageId, actor.userId)) throw new InvalidIdError()
  if (!isSingleEmoji(emoji)) throw new InvalidEmojiError()

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  assertCan(actor, 'message.react', target, options)
  if (message.thread_user_id) {
    await assertThreadOpen(trx, { roomId: message.room_id, threadUserId: message.thread_user_id })
  }

  const previous = await trx.selectFrom('sync.message_reaction').select('emoji').where('id', '=', id).executeTakeFirst()

  const written = await trx
    .insertInto('sync.message_reaction')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      thread_user_id: message.thread_user_id,
      todo_sender_id: message.todo_sender_id,
      week: message.week,
      user_id: actor.userId,
      emoji,
      reacted_at: capClientTime(reactedAt, new Date()),
    })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet((eb) => ({ emoji: eb.ref('excluded.emoji'), reacted_at: eb.ref('excluded.reacted_at') }))
        .whereRef('sync.message_reaction.reacted_at', '<', 'excluded.reacted_at'),
    )
    .returning('emoji')
    .executeTakeFirst()

  // A first reaction is its own record, so only a change is logged
  if (!previous || !written || previous.emoji === written.emoji) return

  await recordAuditEvent(trx, {
    organisationId: target.organisationId,
    workspaceId: target.workspaceId,
    actorUserId: actor.userId,
    action: 'reaction.change',
    subjectType: 'message',
    subjectId: messageId,
    details: { roomId: message.room_id, from: previous.emoji, to: written.emoji },
  })
}

export default setReaction
