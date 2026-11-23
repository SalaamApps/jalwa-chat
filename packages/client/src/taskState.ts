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
 * The button someone answering a task gets. A hand-in is handed in by a reply in their thread, again after it is sent
 * back, so it never has a tick. A plain task is ticked, and ticked again after it is sent back.
 */
export const answerActionOf = (needsHandIn: boolean, state: TaskState) => {
  if (needsHandIn) return state === 'not_done' || state === TodoReviewVerdict.returned ? 'hand_in' : null
  return state === 'not_done' || state === TodoReviewVerdict.returned ? 'mark_done' : 'mark_not_done'
}

export const isAnswered = (state: TaskState) => state !== 'not_done' && state !== TodoReviewVerdict.returned
