import type { TaskAskedRow, TaskRow } from '@jalwa/client/queries/selectTasks'
import { isAnswered } from '@jalwa/client/taskState'

import { stateOfAsked } from './taskListItemsOf.ts'
import taskStatusOf from '@jalwa/client/taskStatusOf'
import { formatShortWhen } from '@jalwa/client/dateTime'

/** A task in one line, such as "Due Fri 09:00 · Not done", for where it shows beside other messages, and if it waits. */
const taskSummaryOf = (task: TaskAskedRow | TaskRow, now: Date) => {
  const isAsked = 'for_user_id' in task
  const needsHandIn = Boolean(task.needs_hand_in)
  const isOpen = !task.closed_at && !(isAsked && isAnswered(stateOfAsked(task)))
  const status = isAsked
    ? taskStatusOf(needsHandIn, stateOfAsked(task))
    : `${task.answered} of ${task.asked} ${needsHandIn ? 'handed in' : 'done'}`
  return {
    isOpen,
    text: [
      isOpen && task.due_at && `Due ${formatShortWhen(new Date(task.due_at), now)}`,
      task.closed_at && 'Closed',
      status,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}

export default taskSummaryOf
