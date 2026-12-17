import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * Deletes what hangs from messages: reactions, files, polls with their votes and who they ask, events, pins, acknowledgements, mentions, and tasks with everything about
 * them. Private replies in a task's thread stay, like any thread's. The files stay in storage while the archive points
 * at them.
 */
const deleteMessageParts = async (trx: Transaction<Database>, messageIds: string[]) => {
  if (messageIds.length === 0) return

  await trx.deleteFrom('sync.message_reaction').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.attachment').where('message_id', 'in', messageIds).execute()
  await trx
    .deleteFrom('sync.poll_recipient')
    .where('poll_id', 'in', (eb) => eb.selectFrom('sync.poll').select('id').where('message_id', 'in', messageIds))
    .execute()
  await trx.deleteFrom('sync.poll').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.calendar_event').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.message_pin').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.message_acknowledgement').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('app.mention').where('message_id', 'in', messageIds).execute()

  const todoIds = (await trx.selectFrom('sync.todo').select('id').where('message_id', 'in', messageIds).execute()).map(
    (todo) => todo.id,
  )
  if (todoIds.length > 0) {
    await trx.deleteFrom('sync.todo_review').where('todo_id', 'in', todoIds).execute()
    await trx.deleteFrom('sync.todo_response').where('todo_id', 'in', todoIds).execute()
    await trx.deleteFrom('sync.todo_recipient').where('todo_id', 'in', todoIds).execute()
    await trx.deleteFrom('sync.todo').where('id', 'in', todoIds).execute()
  }
}

export default deleteMessageParts
