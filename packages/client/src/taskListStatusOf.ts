import { stripFormatting } from '@jalwa/shared/formatting'

import { toEditableText } from './mentionText.ts'
import type { TaskRow } from './queries/selectTasks.ts'
import type { TaskState } from './taskState.ts'
import taskStatusOf from './taskStatusOf.ts'

// A task's text in a line, with mentions as names and no formatting
export const taskTextOf = (task: TaskRow, nameOf: (userId: string) => string) =>
  stripFormatting(toEditableText(task.content ?? '', nameOf)).trim() || 'A task'

/** What a task's row says under it: how many answered for one sent, else where the person's own is at. */
const taskListStatusOf = (task: TaskRow, state: TaskState | null) => {
  const needsHandIn = Boolean(task.needs_hand_in)
  if (!state) {
    return `${task.answered} of ${task.asked} ${needsHandIn ? 'handed in' : 'done'}${task.closed_at ? ' · Closed' : ''}`
  }
  if (task.closed_at) return `Closed · ${taskStatusOf(needsHandIn, state)}`
  // A task still waiting says only what's unusual about it
  if (state === 'not_done') return needsHandIn ? 'Send your work in your thread, then hand it in' : null
  return taskStatusOf(needsHandIn, state)
}

export default taskListStatusOf
