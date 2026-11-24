import { TodoReviewVerdict } from '@jalwa/shared/todos'

export type TaskState = 'not_done' | 'done' | TodoReviewVerdict

/**
 * Where someone is with a task: a review counts only if it is newer than their response, since answering again after
 * being sent back starts over.
 *
 * shortcut: compares times from two devices, so a reviewer's clock running ahead can hide an answer sent soon after;
 * have the backend order a person's response and review if that shows up.
 */
export const taskStateOf = (
  response: { submitted_at: string } | undefined,
  review: { verdict: TodoReviewVerdict; reviewed_at: string } | undefined,
): TaskState => {
  if (!response) return 'not_done'
  if (review && review.reviewed_at >= response.submitted_at) return review.verdict
  return 'done'
}

/**
 * The button someone answering a task gets. A hand-in is handed in with its own button once they have sent their work
 * in their thread, which never hands it in by itself, and can be taken back until it is reviewed. A plain task is
 * ticked. Either is answered again after it is sent back.
 */
export const answerActionOf = (needsHandIn: boolean, state: TaskState) => {
  if (state === 'not_done' || state === TodoReviewVerdict.returned) return needsHandIn ? 'hand_in' : 'mark_done'
  if (!needsHandIn) return 'mark_not_done'
  return state === 'done' ? 'take_back' : null
}

export const isAnswered = (state: TaskState) => state !== 'not_done' && state !== TodoReviewVerdict.returned
