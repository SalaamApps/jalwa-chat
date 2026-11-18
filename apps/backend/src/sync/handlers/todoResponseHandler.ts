import { TodoResponsePutSchema } from '@jalwa/shared/uploads/tableSchemas'

import removeTodoResponse from '../../domains/todos/removeTodoResponse.ts'
import setTodoResponse from '../../domains/todos/setTodoResponse.ts'
import isStaleDelete from '../isStaleDelete.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

// A change names only the columns that changed, so the task and the person come from the row
const findKeys = ({ trx }: UploadContext, id: string) =>
  trx.selectFrom('sync.todo_response').select(['todo_id', 'thread_user_id']).where('id', '=', id).executeTakeFirst()

const write = async ({ trx, actor }: UploadContext, id: string, data: unknown) => {
  const parsed = parseData(TodoResponsePutSchema, data)
  await setTodoResponse(
    trx,
    actor,
    { id, todoId: parsed.todo_id, threadUserId: parsed.thread_user_id, submittedAt: parsed.submitted_at },
    { via: 'upload' },
  )
}

const todoResponseHandler: TableHandler = {
  put: (context, entry) => write(context, entry.id, entry.data),
  patch: async (context, entry) => write(context, entry.id, { ...(await findKeys(context, entry.id)), ...entry.data }),
  delete: async ({ trx, actor }, entry) => {
    const row = await trx
      .selectFrom('sync.todo_response')
      .select('submitted_at')
      .where('id', '=', entry.id)
      .executeTakeFirst()
    if (row && isStaleDelete(entry, row.submitted_at)) return
    await removeTodoResponse(trx, actor, { id: entry.id }, { via: 'upload' })
  },
}

export default todoResponseHandler
