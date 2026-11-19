import { TodoReviewPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import setTodoReview from '../../domains/todos/setTodoReview.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

// A change names only the columns that changed, so the rest come from the row. Reviewing again with the same verdict
// sends only reviewed_at.
const findRow = ({ trx }: UploadContext, id: string) =>
  trx
    .selectFrom('sync.todo_review')
    .select(['todo_id', 'thread_user_id', 'verdict'])
    .where('id', '=', id)
    .executeTakeFirst()

const write = async ({ trx, actor }: UploadContext, id: string, data: unknown) => {
  const parsed = parseData(TodoReviewPutSchema, data)
  await setTodoReview(
    trx,
    actor,
    {
      id,
      todoId: parsed.todo_id,
      threadUserId: parsed.thread_user_id,
      verdict: parsed.verdict,
      reviewedAt: parsed.reviewed_at,
    },
    { via: 'upload' },
  )
}

const todoReviewHandler: TableHandler = {
  put: (context, entry) => write(context, entry.id, entry.data),
  patch: async (context, entry) => write(context, entry.id, { ...(await findRow(context, entry.id)), ...entry.data }),
}

export default todoReviewHandler
