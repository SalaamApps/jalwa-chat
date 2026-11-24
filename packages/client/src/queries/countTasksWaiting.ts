import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// How many open tasks in a workspace wait on the person's own answer, for a badge
const countTasksWaiting = (db: Kysely<Database>, { userId, workspaceId }: { userId: string; workspaceId: string }) =>
  db
    .selectFrom('todo_recipient')
    .innerJoin('todo', 'todo.id', 'todo_recipient.todo_id')
    .select((eb) => [eb.fn.countAll<number>().as('count'), eb.val(workspaceId).as('workspace_id')])
    .where('todo_recipient.user_id', '=', userId)
    .where('todo.workspace_id', '=', workspaceId)
    .where('todo.closed_at', 'is', null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('todo_response')
            .select('todo_response.id')
            .whereRef('todo_response.todo_id', '=', 'todo.id')
            .whereRef('todo_response.thread_user_id', '=', 'todo_recipient.user_id'),
        ),
      ),
    )

export default countTasksWaiting
