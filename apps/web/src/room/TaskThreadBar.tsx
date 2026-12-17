import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { answerActionOf, taskStateOf } from '@jalwa/client/taskState'
import taskStatusOf from '@jalwa/client/taskStatusOf'
import reviewTask from '@jalwa/client/writes/reviewTask'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { TodoReviewVerdict } from '@jalwa/shared/todos'

import { Button } from '../components/ui/button.tsx'
import DoneButton from './DoneButton.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  todo: RoomTaskRow
  // Whose private thread this is
  personId: string
  // The thread's replies, to tell whether there's work to hand in
  replies: { author_user_id: string; deleted_at: string | null }[]
}

const ACTION_LABELS = {
  hand_in: 'Hand in',
  take_back: 'Take it back',
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[TASK] Could not ${what}`, error)
}

/**
 * Above a private task thread's composer, as on the phone: where its person is with the task, and the button that
 * moves it on. They send their work in the thread, then hand it in here, and can take it back until it's reviewed.
 * Whoever sent the task approves or sends it back here.
 */
const TaskThreadBar = ({ todo, personId, replies }: Props) => {
  const db = useClientDatabase()
  const { userId, nameOf, extras, canInRoom } = useRoom()
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)
  const responses = extras.responsesByTask.get(todo.id) ?? []
  const state = taskStateOf(
    responses.find((response) => response.thread_user_id === personId),
    (extras.reviewsByTask.get(todo.id) ?? []).find((review) => review.thread_user_id === personId),
  )
  const isAnswerer = personId === userId || extras.linkedUserIds.includes(personId)
  const action = isAnswerer && !isClosed ? answerActionOf(needsHandIn, state) : null
  // The server takes a hand-in only once the person, or the main account answering for them, sent work in the thread
  const hasSentWork = replies.some(
    (reply) =>
      !reply.deleted_at &&
      (reply.author_user_id === personId || (personId !== userId && reply.author_user_id === userId)),
  )
  const canAct = action !== 'hand_in' || hasSentWork
  const canReview = todo.sender_user_id === userId || canInRoom('todo.review_any')
  const hasAnswered = responses.some((response) => response.thread_user_id === personId)

  const review = (verdict: TodoReviewVerdict) => {
    reviewTask(db, { todo, personId, userId, verdict }).catch(logFailure('review it'))
  }

  return (
    <div className='flex flex-wrap items-center gap-2 border-t bg-background px-4 py-2'>
      <div className='min-w-0 flex-1'>
        <p className='font-medium'>
          {isAnswerer && personId === userId ? '' : `${nameOf(personId)}: `}
          {taskStatusOf(needsHandIn, state)}
        </p>
        {action === 'hand_in' && !hasSentWork && (
          <p className='text-xs text-muted-foreground'>Send your work here first, then hand it in.</p>
        )}
      </div>
      {(action === 'mark_done' || action === 'mark_not_done') && (
        <DoneButton
          who={personId === userId ? undefined : nameOf(personId)}
          isDone={action === 'mark_not_done'}
          onClick={() => {
            setTaskDone(db, { todo, personId, userId, isDone: action === 'mark_done' }).catch(logFailure('answer it'))
          }}
        />
      )}
      {(action === 'hand_in' || action === 'take_back') && (
        <Button
          size='sm'
          variant={action === 'hand_in' ? 'default' : 'outline'}
          disabled={!canAct}
          onClick={() => {
            setTaskDone(db, { todo, personId, userId, isDone: action === 'hand_in' }).catch(logFailure('answer it'))
          }}
        >
          {ACTION_LABELS[action]}
        </Button>
      )}
      {canReview && !isAnswerer && hasAnswered && !isClosed && (
        <>
          {state !== TodoReviewVerdict.approved && (
            <Button
              size='sm'
              onClick={() => {
                review(TodoReviewVerdict.approved)
              }}
            >
              Approve
            </Button>
          )}
          {state !== TodoReviewVerdict.returned && (
            <Button
              size='sm'
              variant='outline'
              onClick={() => {
                review(TodoReviewVerdict.returned)
              }}
            >
              Send back
            </Button>
          )}
        </>
      )}
    </div>
  )
}

export default TaskThreadBar
