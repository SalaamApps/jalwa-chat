import type { TaskState } from '@jalwa/client/taskState'
import { TodoReviewVerdict } from '@jalwa/shared/todos'

/** Where someone is with a task, in words: a hand-in task says handed in where a plain one says done. */
const taskStatusOf = (needsHandIn: boolean, state: TaskState) => {
  if (state === TodoReviewVerdict.approved) return 'Approved'
  if (state === TodoReviewVerdict.returned) return 'Sent back'
  if (state === 'done') return needsHandIn ? 'Handed in' : 'Done'
  return needsHandIn ? 'Not handed in' : 'Not done'
}

export default taskStatusOf
