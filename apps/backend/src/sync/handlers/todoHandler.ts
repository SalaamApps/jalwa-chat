import { TodoPatchSchema, TodoPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import createTodo from '../../domains/todos/createTodo.ts'
import updateTodo from '../../domains/todos/updateTodo.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const todoHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(TodoPutSchema, entry.data)
    await createTodo(
      trx,
      actor,
      {
        id: entry.id,
        messageId: data.message_id,
        chosenUserIds: data.chosen_user_ids ?? null,
        dueAt: data.due_at ?? null,
        needsHandIn: data.needs_hand_in,
      },
      { via: 'upload' },
    )
  },

  // A device changes the due date, or closes the task by setting closed_at
  patch: async ({ trx, actor }, entry) => {
    const data = parseData(TodoPatchSchema, entry.data)
    await updateTodo(
      trx,
      actor,
      { todoId: entry.id, dueAt: data.due_at, close: Boolean(data.closed_at) },
      { via: 'upload' },
    )
  },
}

export default todoHandler
