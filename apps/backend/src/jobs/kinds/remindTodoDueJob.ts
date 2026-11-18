import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

// How long before a task is due the people who have not answered are reminded
const REMIND_BEFORE_DUE_MS = 24 * 60 * 60 * 1000 // 1 day
const BODY_MAX_LENGTH = 180

/**
 * Reminds the people a task asks, who have not answered yet, a day before it is due. Their quiet hours hold it back.
 * Added when a task gets a due date or a new one. A job that finds the date moved later adds itself again for the
 * new time, and one for a task closed or no longer due does nothing.
 */
const remindTodoDueJob = defineJobKind({
  name: 'remind_todo_due',
  lane: 'urgent',
  schema: z.object({ todoId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { todoId }) => {
    const todo = await db
      .selectFrom('sync.todo')
      .innerJoin('sync.message', 'sync.message.id', 'sync.todo.message_id')
      .innerJoin('app.room', 'app.room.id', 'sync.todo.room_id')
      .select([
        'sync.todo.id',
        'sync.todo.due_at',
        'sync.todo.closed_at',
        'sync.todo.room_id',
        'sync.todo.workspace_id',
        'sync.todo.message_id',
        'sync.message.content',
        'app.room.name as room_name',
      ])
      .where('sync.todo.id', '=', todoId)
      .where('app.room.deleted_at', 'is', null)
      .executeTakeFirst()
    if (!todo?.due_at || todo.closed_at || todo.due_at.getTime() <= Date.now()) return

    const remindAt = new Date(todo.due_at.getTime() - REMIND_BEFORE_DUE_MS)
    if (remindAt.getTime() > Date.now() + 60 * 1000) {
      await db.transaction().execute((trx) => enqueueTodoDueReminder(trx, { todoId, dueAt: todo.due_at }))
      return
    }

    const waiting = await db
      .selectFrom('sync.todo_recipient')
      .select('user_id')
      .where('todo_id', '=', todoId)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('sync.todo_response')
              .select('id')
              .where('todo_id', '=', todoId)
              .whereRef('thread_user_id', '=', 'sync.todo_recipient.user_id'),
          ),
        ),
      )
      .execute()

    const devices = await findPushDevices(db, {
      userIds: waiting.map((row) => row.user_id),
      workspaceId: todo.workspace_id,
      ignoreQuietHours: false,
    })
    const text = todo.content.trim() || 'A task'
    await sendPushes(db, push, devices, {
      title: `Due tomorrow: ${todo.room_name}`,
      body: text.length > BODY_MAX_LENGTH ? `${text.slice(0, BODY_MAX_LENGTH - 1)}…` : text,
      roomId: todo.room_id,
      messageId: todo.message_id,
      important: false,
    })
  },
})

export default remindTodoDueJob

/**
 * Adds the reminder for a task's due date, a day before it, or now when that has passed. One per task.
 */
export const enqueueTodoDueReminder = async (
  trx: Transaction<Database>,
  { todoId, dueAt }: { todoId: string; dueAt: Date | null },
) => {
  if (!dueAt || dueAt.getTime() <= Date.now()) return
  await enqueue(
    trx,
    remindTodoDueJob,
    { todoId },
    {
      key: `remind_todo_due:${todoId}`,
      dueAt: new Date(Math.max(Date.now(), dueAt.getTime() - REMIND_BEFORE_DUE_MS)),
    },
  )
}
