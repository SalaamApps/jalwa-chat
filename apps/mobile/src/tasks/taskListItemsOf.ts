import type { TaskAskedRow, TaskRow } from '@jalwa/client/queries/selectTasks'
import { isAnswered, type TaskState, taskStateOf } from '@jalwa/client/taskState'

export type TaskListItem =
  | { type: 'header'; key: string; title: string }
  | { type: 'asked'; key: string; task: TaskAskedRow; state: TaskState }
  | { type: 'sent'; key: string; task: TaskRow }

export const stateOfAsked = (task: TaskAskedRow) =>
  taskStateOf(
    task.submitted_at ? { submitted_at: task.submitted_at } : undefined,
    task.verdict && task.reviewed_at ? { verdict: task.verdict, reviewed_at: task.reviewed_at } : undefined,
  )

/**
 * The Tasks tab: what is asked of the person and the accounts they look after, under To do, To hand in and Done, then
 * what they sent. Each keeps the query's order, open ones first and the soonest due, so overdue ones lead. The search
 * matches a task's text or its room.
 */
const taskListItemsOf = (
  asked: TaskAskedRow[],
  sent: TaskRow[],
  { search, textOf }: { search: string; textOf: (task: TaskRow) => string },
): TaskListItem[] => {
  const query = search.trim().toLowerCase()
  const matches = (task: TaskRow) =>
    !query || textOf(task).toLowerCase().includes(query) || (task.room_name ?? '').toLowerCase().includes(query)
  const rows = asked.filter(matches).map((task) => ({
    type: 'asked' as const,
    key: `${task.id}:${task.for_user_id}`,
    task,
    state: stateOfAsked(task),
  }))
  const isWaiting = (row: (typeof rows)[number]) => !row.task.closed_at && !isAnswered(row.state)
  const sections: [string, TaskListItem[]][] = [
    ['To do', rows.filter((row) => isWaiting(row) && !row.task.needs_hand_in)],
    ['To hand in', rows.filter((row) => isWaiting(row) && Boolean(row.task.needs_hand_in))],
    ['Done', rows.filter((row) => !isWaiting(row))],
    ['You sent', sent.filter(matches).map((task) => ({ type: 'sent' as const, key: `sent:${task.id}`, task }))],
  ]
  return sections.flatMap(([title, items]) =>
    items.length > 0 ? [{ type: 'header' as const, key: `header:${title}`, title }, ...items] : [],
  )
}

export default taskListItemsOf
