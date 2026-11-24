import { TodoReviewVerdict } from '@jalwa/shared/todos'
import reviewTask from '@jalwa/client/writes/reviewTask'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import closeTask from '@jalwa/client/writes/closeTask'
import setTaskDue from '@jalwa/client/writes/setTaskDue'
import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'

import { useRoom } from './RoomContext.tsx'
import { answerActionOf, isAnswered, taskStateOf } from '@jalwa/client/taskState'
import Button from '../../components/Button.tsx'
import { Input } from '../../components/inputs.tsx'
import formatTime from '../../data/formatTime.ts'

type Props = {
  todo: RoomTaskRow
  extras: RoomExtras
}

const VERDICT_LABELS: Record<TodoReviewVerdict, string> = {
  [TodoReviewVerdict.approved]: 'Approved',
  [TodoReviewVerdict.returned]: 'Sent back',
}

const ACTION_LABELS: Record<NonNullable<ReturnType<typeof answerActionOf>>, string> = {
  mark_done: 'Mark done',
  mark_not_done: 'Mark not done',
  hand_in: 'Hand in',
  take_back: 'Take back',
}

const TaskCard = ({ todo, extras }: Props) => {
  const db = useClientDatabase()
  const { userId, nameOf, canInRoom, setPanel } = useRoom()
  const recipients = extras.recipientsByTask.get(todo.id) ?? []
  const responses = extras.responsesByTask.get(todo.id) ?? []
  const reviews = extras.reviewsByTask.get(todo.id) ?? []
  const isSender = todo.sender_user_id === userId
  const canReview = isSender || canInRoom('todo.review_any')
  const isClosed = Boolean(todo.closed_at)
  const threadCounts = extras.threadCountsByRoot.get(todo.message_id) ?? []
  const needsHandIn = Boolean(todo.needs_hand_in)
  // The actor, and the linked accounts they look after, wherever the task asks them
  const actsFor = [userId, ...extras.linkedUserIds].filter((personId) =>
    recipients.some((recipient) => recipient.user_id === personId),
  )

  const responseOf = (personId: string) => responses.find((response) => response.thread_user_id === personId)
  const stateOf = (personId: string) =>
    taskStateOf(
      responseOf(personId),
      reviews.find((review) => review.thread_user_id === personId),
    )
  // Someone sent back has still to answer again
  const answered = recipients.filter((recipient) => isAnswered(stateOf(recipient.user_id))).length
  const statusOf = (personId: string) => {
    const state = stateOf(personId)
    if (state === 'not_done') return needsHandIn ? 'Not handed in' : 'Not done'
    if (state !== 'done') return VERDICT_LABELS[state]
    return `${needsHandIn ? 'Handed in' : 'Done'} ${formatTime(responseOf(personId)?.submitted_at ?? '')}`
  }

  const handleDone = (personId: string, isDone: boolean) => setTaskDone(db, { todo, personId, userId, isDone })

  const handleReview = (personId: string, verdict: TodoReviewVerdict) =>
    reviewTask(db, { todo, personId, userId, verdict })

  const handleDueChange = (value: string) => setTaskDue(db, todo.id, value ? new Date(value).toISOString() : null)

  const handleClose = () => closeTask(db, todo.id)

  return (
    <div className='mt-1 flex max-w-md flex-col gap-2 rounded-lg border border-zinc-200 p-3'>
      <div className='flex items-center justify-between gap-2'>
        <p className='font-medium'>
          {needsHandIn ? 'Hand-in task' : 'Task'}
          {isClosed ? ', closed' : ''}
          {todo.due_at && <span className='font-normal text-zinc-600'>, due {formatTime(todo.due_at)}</span>}
        </p>
        <span className='text-xs text-zinc-600'>
          {answered} of {recipients.length} {needsHandIn ? 'handed in' : 'done'}
        </span>
      </div>

      {actsFor.map((personId) => {
        const action = answerActionOf(needsHandIn, stateOf(personId))
        // The backend counts only work from the person or their main account; any reply is close enough to offer it
        const hasSentWork = threadCounts.some((thread) => thread.thread_user_id === personId)
        const openThread = () => {
          setPanel({ kind: 'thread', rootId: todo.message_id, threadUserId: personId })
        }
        return (
          <div key={personId} className='flex items-center gap-2'>
            <span className='flex-1'>
              {personId === userId ? 'You' : nameOf(personId)}: {statusOf(personId)}
            </span>
            {!isClosed && action !== null && (
              <Button
                disabled={action === 'hand_in' && !hasSentWork}
                title={action === 'hand_in' && !hasSentWork ? 'Send your work in the thread first' : undefined}
                variant={action === 'mark_done' || action === 'hand_in' ? 'primary' : 'secondary'}
                onClick={() => void handleDone(personId, action === 'mark_done' || action === 'hand_in')}
              >
                {ACTION_LABELS[action]}
              </Button>
            )}
            <Button variant='ghost' onClick={openThread}>
              {personId === userId ? 'Your thread' : `${nameOf(personId)}’s thread`}
            </Button>
          </div>
        )
      })}

      {canReview &&
        recipients.map((recipient) => (
          <div key={recipient.user_id} className='flex items-center gap-2 border-t border-zinc-100 pt-2'>
            <span className='flex-1 truncate'>
              {nameOf(recipient.user_id)}: <span className='text-zinc-600'>{statusOf(recipient.user_id)}</span>
            </span>
            {responses.some((response) => response.thread_user_id === recipient.user_id) && !isClosed && (
              <>
                <Button
                  variant='ghost'
                  onClick={() => void handleReview(recipient.user_id, TodoReviewVerdict.approved)}
                >
                  Approve
                </Button>
                <Button
                  variant='ghost'
                  onClick={() => void handleReview(recipient.user_id, TodoReviewVerdict.returned)}
                >
                  Send back
                </Button>
              </>
            )}
            <Button
              variant='ghost'
              onClick={() => {
                setPanel({ kind: 'thread', rootId: todo.message_id, threadUserId: recipient.user_id })
              }}
            >
              Thread
            </Button>
          </div>
        ))}

      {canReview && !isClosed && (
        <div className='flex items-center gap-2 border-t border-zinc-100 pt-2'>
          <label className='flex flex-1 items-center gap-2 text-xs text-zinc-600'>
            Due
            <Input
              type='datetime-local'
              className='w-auto'
              onChange={(event) => void handleDueChange(event.target.value)}
            />
          </label>
          <Button variant='ghost' onClick={() => void handleClose()}>
            Close task
          </Button>
        </div>
      )}
    </div>
  )
}

export default TaskCard
