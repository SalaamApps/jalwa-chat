import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { answerActionOf, isAnswered, taskStateOf } from '@jalwa/client/taskState'
import taskAudienceOf from '@jalwa/client/taskAudienceOf'
import taskStatusOf from '@jalwa/client/taskStatusOf'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { cn } from 'cn'
import { ChevronRight, FileUp, SquareCheck } from 'lucide-react'

import formatTime from '../data/formatTime.ts'
import DoneButton from './DoneButton.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  todo: RoomTaskRow
  isMine: boolean
  onShowProgress: () => void
}

/**
 * A task in its message, as on the phone: what kind, who it names, when it's due, and for each person the reader answers for, them
 * and the accounts they look after, their status and their button. Mark as done for a plain task, or their private thread
 * for a hand-in, where Hand in waits. Whoever sent it, and the room's admins, see how many have answered and open it
 * for everyone's; others' devices hold only their own answers, so nobody else sees a count.
 */
const TaskCard = ({ todo, isMine, onShowProgress }: Props) => {
  const db = useClientDatabase()
  const { userId, nameOf, extras, canInRoom, setPanel } = useRoom()
  const recipients = extras.recipientsByTask.get(todo.id) ?? []
  const responses = extras.responsesByTask.get(todo.id) ?? []
  const reviews = extras.reviewsByTask.get(todo.id) ?? []
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)
  const canReview = todo.sender_user_id === userId || canInRoom('todo.review_any')
  const stateOf = (personId: string) =>
    taskStateOf(
      responses.find((response) => response.thread_user_id === personId),
      reviews.find((review) => review.thread_user_id === personId),
    )
  const actsFor = [userId, ...extras.linkedUserIds].filter((personId) =>
    recipients.some((recipient) => recipient.user_id === personId),
  )
  const audience = taskAudienceOf(todo.chosen_user_ids, { userId, nameOf })
  const answered = recipients.filter((recipient) => isAnswered(stateOf(recipient.user_id))).length
  const button = cn(
    'rounded-lg border px-3 py-1 text-sm font-medium',
    isMine ? 'border-white/60 hover:bg-white/15' : 'border-primary text-primary hover:bg-primary/10',
  )
  const filledButton = cn(
    'rounded-lg px-3 py-1 text-sm font-medium',
    isMine ? 'bg-white text-primary hover:bg-white/90' : 'bg-primary text-primary-foreground hover:bg-primary/90',
  )

  return (
    <div className='flex min-w-56 flex-col gap-2'>
      <p className='flex flex-wrap items-center gap-1'>
        {needsHandIn ? <FileUp className='size-4' /> : <SquareCheck className='size-4' />}
        <span className='font-semibold'>{needsHandIn ? 'Hand in' : 'Task'}</span>
        {audience && <span className='opacity-75'>{audience}</span>}
        {todo.due_at && <span className='opacity-75'>· due {formatTime(todo.due_at)}</span>}
        {isClosed && <span className='opacity-75'>· closed</span>}
      </p>
      {canReview && (
        <button
          type='button'
          className='flex items-center gap-0.5 self-start font-semibold underline-offset-2 hover:underline'
          onClick={onShowProgress}
        >
          {answered} of {recipients.length} {needsHandIn ? 'handed in' : 'done'}
          <ChevronRight className='size-4' />
        </button>
      )}
      {actsFor.map((personId) => {
        const state = stateOf(personId)
        const action = isClosed ? null : answerActionOf(needsHandIn, state)
        const who = personId === userId ? 'You' : (nameOf(personId).split(' ')[0] ?? '')
        const isFilled = action === 'hand_in'
        let threadLabel = personId === userId ? 'Your thread' : `${who}’s thread`
        if (isFilled) threadLabel = 'Hand in'
        return (
          <div key={personId} className='flex flex-col gap-1.5'>
            <p>
              {actsFor.length > 1 || personId !== userId ? `${who}: ` : ''}
              {taskStatusOf(needsHandIn, state)}
            </p>
            <div className='flex flex-wrap gap-2'>
              {action && !needsHandIn && (
                <DoneButton
                  who={personId === userId ? undefined : who}
                  isDone={action === 'mark_not_done'}
                  isMine={isMine}
                  onClick={() => {
                    setTaskDone(db, { todo, personId, userId, isDone: action === 'mark_done' }).catch(
                      (error: unknown) => {
                        console.error('[TASK] Could not answer it', error)
                      },
                    )
                  }}
                />
              )}
              <button
                type='button'
                className={isFilled ? filledButton : button}
                onClick={() => {
                  setPanel({ kind: 'thread', rootId: todo.message_id, threadUserId: personId })
                }}
              >
                {threadLabel}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default TaskCard
