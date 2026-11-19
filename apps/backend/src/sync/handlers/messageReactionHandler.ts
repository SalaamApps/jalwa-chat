import { MessageReactionPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import removeReaction from '../../domains/reactions/removeReaction.ts'
import setReaction from '../../domains/reactions/setReaction.ts'
import isStaleDelete from '../isStaleDelete.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

const findRow = ({ trx, actor }: UploadContext, id: string) =>
  trx
    .selectFrom('sync.message_reaction')
    .select(['message_id', 'emoji', 'reacted_at'])
    .where('id', '=', id)
    .where('user_id', '=', actor.userId)
    .executeTakeFirst()

const messageReactionHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(MessageReactionPutSchema, entry.data)
    await setReaction(
      trx,
      actor,
      { id: entry.id, messageId: data.message_id, emoji: data.emoji, reactedAt: data.reacted_at },
      { via: 'upload' },
    )
  },

  // A change names only the columns that changed, so the rest come from the row
  patch: async (context, entry) => {
    const row = await findRow(context, entry.id)
    const data = parseData(MessageReactionPutSchema, { message_id: row?.message_id, emoji: row?.emoji, ...entry.data })
    await setReaction(
      context.trx,
      context.actor,
      { id: entry.id, messageId: data.message_id, emoji: data.emoji, reactedAt: data.reacted_at },
      { via: 'upload' },
    )
  },

  // Removing a reaction that is not there, or that another device set since, changes nothing
  delete: async (context, entry) => {
    const row = await findRow(context, entry.id)
    if (row && !isStaleDelete(entry, row.reacted_at)) {
      await removeReaction(context.trx, context.actor, { messageId: row.message_id })
    }
  },
}

export default messageReactionHandler
