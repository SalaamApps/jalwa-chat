import { suggestedTimes } from '@jalwa/client/dateTime'
import { toMessageContent } from '@jalwa/client/mentionText'
import postMessage from '@jalwa/client/writes/postMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { TODO_CHOSEN_PEOPLE_MAX } from '@jalwa/shared/limits'
import { type SyntheticEvent, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { FieldError } from '../components/ui/field.tsx'
import { Label } from '../components/ui/label.tsx'
import { Switch } from '../components/ui/switch.tsx'
import { Textarea } from '../components/ui/textarea.tsx'
import WhenField from '../components/WhenField.tsx'
import ChosenPeopleField from './ChosenPeopleField.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  // The message a task is made from, which the task's message quotes
  quoting?: { messageId: string; name: string; text: string } | null
  // Once it posts, so a composer replying to the quoted message stops replying
  onSent?: () => void
  onClose: () => void
}

/**
 * A task, as on the phone: what to do, whether people hand something in, when it's due, and whether it asks everyone
 * in the room or chosen people. It posts as a message with its task, together. Made from a message, it quotes that
 * message, as it does made while replying to one.
 */
const TaskDialog = ({ quoting = null, onSent, onClose }: Props) => {
  const db = useClientDatabase()
  const { room, members, userId } = useRoom()
  const [now] = useState(() => new Date())
  const [text, setText] = useState('')
  const [needsHandIn, setNeedsHandIn] = useState(false)
  const [hasDue, setHasDue] = useState(false)
  const [dueAt, setDueAt] = useState<Date | null>(null)
  const [isEveryone, setEveryone] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)

  const handleSend = (event: SyntheticEvent) => {
    event.preventDefault()
    const due = hasDue ? dueAt : null
    let found: string | null = null
    if (!text.trim()) found = 'Say what to do.'
    else if (hasDue && (!due || due <= new Date())) found = 'Pick a due time still to come.'
    else if (!isEveryone && chosen.length === 0) found = 'Pick who it asks.'
    else if (!isEveryone && chosen.length > TODO_CHOSEN_PEOPLE_MAX) {
      found = `Pick up to ${TODO_CHOSEN_PEOPLE_MAX} people, or ask everyone in the room.`
    }
    if (found) {
      setProblem(found)
      return
    }
    postMessage(db, {
      roomId: room.room_id,
      workspaceId: room.workspace_id,
      userId,
      content: toMessageContent(text.trim(), members),
      replyToMessageId: quoting?.messageId ?? null,
      task: { chosenUserIds: isEveryone ? [] : chosen, dueAt: due?.toISOString() ?? null, needsHandIn },
    }).catch((error: unknown) => {
      console.error('[TASK] Could not write it', error)
    })
    onSent?.()
    onClose()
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
          <DialogTitle>{quoting ? 'Make a task' : 'New task'}</DialogTitle>
        </DialogHeader>
        <form className='flex flex-col gap-4' onSubmit={handleSend}>
          {quoting && (
            <blockquote aria-label='Made from' className='border-l-2 border-primary pl-3 text-sm'>
              <p className='font-medium text-primary'>{quoting.name}</p>
              <p className='line-clamp-2 text-muted-foreground'>{quoting.text}</p>
            </blockquote>
          )}
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='task-text'>What to do</Label>
            <Textarea
              id='task-text'
              autoFocus
              rows={3}
              value={text}
              onChange={(event) => {
                setText(event.target.value)
              }}
            />
          </div>
          <label className='flex items-center justify-between gap-2'>
            <span className='font-medium'>People hand something in</span>
            <Switch checked={needsHandIn} onCheckedChange={setNeedsHandIn} />
          </label>
          <div className='flex flex-col gap-2'>
            <label className='flex items-center justify-between gap-2'>
              <span className='font-medium'>Due</span>
              <Switch checked={hasDue} onCheckedChange={setHasDue} />
            </label>
            {hasDue && <WhenField id='task-due' value={dueAt} suggestions={suggestedTimes(now)} onChange={setDueAt} />}
          </div>
          <div className='flex flex-col gap-2'>
            <label className='flex items-center justify-between gap-2'>
              <span className='font-medium'>Everyone in the room</span>
              <Switch checked={isEveryone} onCheckedChange={setEveryone} />
            </label>
            {!isEveryone && <ChosenPeopleField value={chosen} onChange={setChosen} />}
          </div>
          {problem && <FieldError>{problem}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit'>Send task</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default TaskDialog
