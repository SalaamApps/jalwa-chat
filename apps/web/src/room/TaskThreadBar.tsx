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
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[TASK] Could not ${what}`, error)
}

/**
 * Above a private task thread's composer, as on the phone: where its person is with the task, and the button that
 * moves it on. What they send in the thread hands it in, and they can take it back here until it's reviewed. Whoever
 * sent the task approves or sends it back here.
 */
const TaskThreadBar = ({ todo, personId }: Props) => {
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
  // Nobody reviews their own work, but a sender who asked themselves has nobody else to
  const isSender = todo.sender_user_id === userId
  const action = isAnswerer && !isClosed ? answerActionOf(needsHandIn, state) : null
  const canReview = isSender || canInRoom('todo.review_any')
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
        {action === 'hand_in' && <p className='text-xs text-muted-foreground'>Send your work below to hand it in.</p>}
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
      {action === 'take_back' && (
        <Button
          size='sm'
          variant='outline'
          onClick={() => {
            setTaskDone(db, { todo, personId, userId, isDone: false }).catch(logFailure('take it back'))
          }}
        >
          Take it back
        </Button>
      )}
      {canReview && (!isAnswerer || isSender) && hasAnswered && !isClosed && (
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
