import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { taskStateOf } from '@jalwa/client/taskState'
import taskStatusOf from '@jalwa/client/taskStatusOf'
import closeTask from '@jalwa/client/writes/closeTask'
import reviewTask from '@jalwa/client/writes/reviewTask'
import setTaskDue from '@jalwa/client/writes/setTaskDue'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { TodoReviewVerdict } from '@jalwa/shared/todos'

import { useConfirm } from '../components/ConfirmContext.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Input } from '../components/ui/input.tsx'
import { Label } from '../components/ui/label.tsx'
import toLocalInput from '../data/toLocalInput.ts'
import { useRoom } from './RoomContext.tsx'

type Props = {
  todo: RoomTaskRow
  onClose: () => void
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[TASK] Could not ${what}`, error)
}

/**
 * A task's progress, for whoever sent it and the room's admins, as the phone's sheet: everyone it asks and where they
 * are, Approve or Send back once they've answered, and each one's private thread. The due date and closing it too.
 */
const TaskProgressDialog = ({ todo, onClose }: Props) => {
  const db = useClientDatabase()
  const confirm = useConfirm()
  const { userId, nameOf, extras, setPanel } = useRoom()
  const recipients = extras.recipientsByTask.get(todo.id) ?? []
  const responses = extras.responsesByTask.get(todo.id) ?? []
  const reviews = extras.reviewsByTask.get(todo.id) ?? []
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)

  const handleCloseTask = async () => {
    const isConfirmed = await confirm({
      title: 'Close this task?',
      description: 'Nobody can answer it once it is closed.',
      confirmLabel: 'Close task',
    })
    if (isConfirmed) closeTask(db, todo.id).catch(logFailure('close it'))
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{needsHandIn ? 'Who has handed in' : 'Who has done it'}</DialogTitle>
          <DialogDescription>Approve or send back each answer, or open someone’s thread.</DialogDescription>
        </DialogHeader>
        <ul className='-mx-1 flex max-h-96 flex-col overflow-y-auto'>
          {recipients.map((recipient) => {
            const personId = recipient.user_id
            const state = taskStateOf(
              responses.find((response) => response.thread_user_id === personId),
              reviews.find((review) => review.thread_user_id === personId),
            )
            const hasAnswered = responses.some((response) => response.thread_user_id === personId)
            const name = nameOf(personId)
            return (
              <li key={personId} className='flex items-center gap-3 rounded-lg px-1 py-2'>
                <InitialsAvatar name={name} className='size-8 text-xs' />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='truncate font-medium'>{name}</span>
                  <span className='text-xs text-muted-foreground'>{taskStatusOf(needsHandIn, state)}</span>
                </span>
                {hasAnswered && !isClosed && state !== TodoReviewVerdict.approved && (
                  <Button
                    size='sm'
                    variant='outline'
                    aria-label={`Approve ${name}`}
                    onClick={() => {
                      reviewTask(db, { todo, personId, userId, verdict: TodoReviewVerdict.approved }).catch(
                        logFailure('approve it'),
                      )
                    }}
                  >
                    Approve
                  </Button>
                )}
                {hasAnswered && !isClosed && state !== TodoReviewVerdict.returned && (
                  <Button
                    size='sm'
                    variant='outline'
                    aria-label={`Send ${name}’s back`}
                    onClick={() => {
                      reviewTask(db, { todo, personId, userId, verdict: TodoReviewVerdict.returned }).catch(
                        logFailure('send it back'),
                      )
                    }}
                  >
                    Send back
                  </Button>
                )}
                <Button
                  size='sm'
                  variant='ghost'
                  aria-label={`${name}’s thread`}
                  onClick={() => {
                    onClose()
                    setPanel({ kind: 'thread', rootId: todo.message_id, threadUserId: personId })
                  }}
                >
                  Thread
                </Button>
              </li>
            )
          })}
        </ul>
        {!isClosed && (
          <div className='flex flex-wrap items-end justify-between gap-3 border-t pt-4'>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='task-due'>Due</Label>
              <Input
                id='task-due'
                type='datetime-local'
                className='w-auto'
                defaultValue={toLocalInput(todo.due_at)}
                onChange={(event) => {
                  const { value } = event.target
                  setTaskDue(db, todo.id, value ? new Date(value).toISOString() : null).catch(
                    logFailure('change the due date'),
                  )
                }}
              />
            </div>
            <Button variant='outline' onClick={() => void handleCloseTask()}>
              Close task
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default TaskProgressDialog
