import type { TaskAskedRow, TaskRow } from './queries/selectTasks.ts'
import { isAnswered, type TaskState, taskStateOf } from './taskState.ts'

export type TaskListItem =
  | { type: 'header'; key: string; title: string }
  | { type: 'asked'; key: string; task: TaskAskedRow; state: TaskState }
  | { type: 'sent'; key: string; task: TaskRow }

// Tasks are ticked; assignments are tasks where people hand something in
export type TaskKind = 'tasks' | 'assignments'
// Set for the person, and the accounts they look after, or set by them
export type TaskSide = 'for_you' | 'by_you'

export const stateOfAsked = (task: TaskAskedRow) =>
  taskStateOf(
    task.submitted_at ? { submitted_at: task.submitted_at } : undefined,
    task.verdict && task.reviewed_at ? { verdict: task.verdict, reviewed_at: task.reviewed_at } : undefined,
  )

const isKind = (task: TaskRow, kind: TaskKind) => Boolean(task.needs_hand_in) === (kind === 'assignments')

const sectionsOf = (sections: [string, TaskListItem[]][]): TaskListItem[] =>
  sections.flatMap(([title, items]) =>
    items.length > 0 ? [{ type: 'header' as const, key: `header:${title}`, title }, ...items] : [],
  )

/**
 * One page of the Tasks tab: tasks or assignments, set for the person or by them. Those set for them come under To do
 * (or To hand in) while they wait, then Done; those they set come under Open, then Closed. Each keeps the query's
 * order, open ones first and the soonest due, so overdue ones lead.
 */
const taskListItemsOf = (
  asked: TaskAskedRow[],
  sent: TaskRow[],
  { kind, side }: { kind: TaskKind; side: TaskSide },
): TaskListItem[] => {
  if (side === 'by_you') {
    const rows = sent
      .filter((task) => isKind(task, kind))
      .map((task) => ({ type: 'sent' as const, key: `sent:${task.id}`, task }))
    return sectionsOf([
      ['Open', rows.filter((row) => !row.task.closed_at)],
      ['Closed', rows.filter((row) => Boolean(row.task.closed_at))],
    ])
  }

  const rows = asked
    .filter((task) => isKind(task, kind))
    .map((task) => ({ type: 'asked' as const, key: `${task.id}:${task.for_user_id}`, task, state: stateOfAsked(task) }))
  const isWaiting = (row: (typeof rows)[number]) => !row.task.closed_at && !isAnswered(row.state)
  return sectionsOf([
    [kind === 'assignments' ? 'To hand in' : 'To do', rows.filter(isWaiting)],
    ['Done', rows.filter((row) => !isWaiting(row))],
  ])
}

/** How many tasks and assignments set for the person wait on them, so a tab can say where the waiting work is. */
export const waitingCountsOf = (asked: TaskAskedRow[]): Record<TaskKind, number> => {
  const waiting = asked.filter((task) => !task.closed_at && !isAnswered(stateOfAsked(task)))
  const assignments = waiting.filter((task) => Boolean(task.needs_hand_in)).length
  return { tasks: waiting.length - assignments, assignments }
}

export default taskListItemsOf
