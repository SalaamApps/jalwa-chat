import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { usePowerSync } from '@powersync/react'

import { useRoom } from './RoomContext.tsx'
import type { RoomExtras, TodoRow } from './useRoomExtras.ts'
import { answerActionOf, isAnswered, taskStateOf } from '@jalwa/client/taskState'
import Button from '../../components/Button.tsx'
import { Input } from '../../components/inputs.tsx'
import formatTime from '../../data/formatTime.ts'
import upsert from '../../data/upsert.ts'

type Props = {
  todo: TodoRow
  extras: RoomExtras
}

const VERDICT_LABELS: Record<TodoReviewVerdict, string> = {
  [TodoReviewVerdict.approved]: 'Approved',
  [TodoReviewVerdict.returned]: 'Sent back',
}

const TaskCard = ({ todo, extras }: Props) => {
  const db = usePowerSync()
  const { room, userId, nameOf, canInRoom, setPanel } = useRoom()
  const recipients = extras.recipientsByTodo.get(todo.id) ?? []
  const responses = extras.responsesByTodo.get(todo.id) ?? []
  const reviews = extras.reviewsByTodo.get(todo.id) ?? []
  const isSender = todo.sender_user_id === userId
  const canReview = isSender || canInRoom('todo.review_any')
  const isClosed = Boolean(todo.closed_at)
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

  const handleDone = async (personId: string, isDone: boolean) => {
    const id = makeKeyedId('todo_response', todo.id, personId)
    if (isDone) {
      await db.execute('DELETE FROM todo_response WHERE id = ?', [id])
      return
    }
    await db.writeTransaction((tx) =>
      upsert(tx, 'todo_response', id, {
        todo_id: todo.id,
        room_id: room.room_id,
        workspace_id: room.workspace_id,
        thread_user_id: personId,
        todo_sender_id: todo.sender_user_id,
        responded_by_user_id: userId,
        submitted_at: new Date().toISOString(),
      }),
    )
  }

  const handleReview = (personId: string, verdict: TodoReviewVerdict) =>
    db.writeTransaction((tx) =>
      upsert(tx, 'todo_review', makeKeyedId('todo_review', todo.id, personId), {
        todo_id: todo.id,
        room_id: room.room_id,
        workspace_id: room.workspace_id,
        thread_user_id: personId,
        todo_sender_id: todo.sender_user_id,
        reviewed_by_user_id: userId,
        verdict,
        reviewed_at: new Date().toISOString(),
      }),
    )

  const handleDueChange = async (value: string) => {
    await db.execute('UPDATE todo SET due_at = ? WHERE id = ?', [value ? new Date(value).toISOString() : null, todo.id])
  }

  const handleClose = async () => {
    await db.execute('UPDATE todo SET closed_at = ? WHERE id = ?', [new Date().toISOString(), todo.id])
  }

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
        const openThread = () => {
          setPanel({ kind: 'thread', rootId: todo.message_id, threadUserId: personId })
        }
        return (
          <div key={personId} className='flex items-center gap-2'>
            <span className='flex-1'>
              {personId === userId ? 'You' : nameOf(personId)}: {statusOf(personId)}
            </span>
            {/* A hand-in is handed in by a reply in the thread, which the backend records */}
            {!isClosed && action === 'hand_in' && <Button onClick={openThread}>Hand in</Button>}
            {!isClosed && (action === 'mark_done' || action === 'mark_not_done') && (
              <Button
                variant={action === 'mark_done' ? 'primary' : 'secondary'}
                onClick={() => void handleDone(personId, action === 'mark_not_done')}
              >
                {action === 'mark_done' ? 'Mark done' : 'Mark not done'}
              </Button>
            )}
            {(isClosed || action !== 'hand_in') && (
              <Button variant='ghost' onClick={openThread}>
                {personId === userId ? 'Your thread' : `${nameOf(personId)}’s thread`}
              </Button>
            )}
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
