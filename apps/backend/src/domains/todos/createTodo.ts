import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import AlreadyExistsError from '../../errors/AlreadyExistsError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import PrivateThreadError from '../../errors/PrivateThreadError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'
import lockRoom from '../rooms/lockRoom.ts'
import projectTodoRecipients from './projectTodoRecipients.ts'
import { enqueueTodoDueReminder } from '../../jobs/kinds/remindTodoDueJob.ts'

export type CreateTodo = {
  id: string
  messageId: string
  // Leave out to ask everyone in the room
  chosenUserIds?: string[] | null
  dueAt?: Date | null
}

/**
 * Makes the actor's own message a task, which asks everyone in the room or the people it names. A message has one
 * task at most, and a reply in a thread cannot be one. Sending the same task twice makes it once.
 *
 * Takes the room's lock, so who the task asks is worked out against the same members a grant or a removal sees.
 */
const createTodo = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, messageId, chosenUserIds = null, dueAt = null }: CreateTodo,
  options: CanOptions = {},
) => {
  const existing = await trx.selectFrom('sync.todo').selectAll().where('id', '=', id).executeTakeFirst()
  if (existing) {
    if (existing.message_id === messageId) return existing
    throw new IdConflictError()
  }

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  if (message.thread_user_id) throw new PrivateThreadError()
  assertCan(actor, 'todo.create', target, options)

  const row = await trx
    .selectFrom('sync.message')
    .select(['author_user_id', 'thread_id'])
    .where('id', '=', messageId)
    .executeTakeFirstOrThrow()
  if (row.author_user_id !== actor.userId) throw new ForbiddenError()
  if (row.thread_id) throw new PrivateThreadError()

  await lockRoom(trx, message.room_id)

  const hasTodo = await trx.selectFrom('sync.todo').select('id').where('message_id', '=', messageId).executeTakeFirst()
  if (hasTodo) throw new AlreadyExistsError()

  const todo = await trx
    .insertInto('sync.todo')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      week: message.week,
      sender_user_id: actor.userId,
      chosen_user_ids: chosenUserIds ? JSON.stringify([...new Set(chosenUserIds)]) : null,
      due_at: dueAt,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  await projectTodoRecipients(trx, { roomId: message.room_id, todoIds: [id] })
  await projectTaskAccess(trx, { roomId: message.room_id, userIds: [actor.userId] })
  await enqueueTodoDueReminder(trx, { todoId: id, dueAt: todo.due_at })

  return todo
}

export default createTodo
