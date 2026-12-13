import { suggestedTimes } from '@jalwa/client/dateTime'
import pollProblemOf from '@jalwa/client/pollProblemOf'
import postMessage from '@jalwa/client/writes/postMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { POLL_OPTIONS_MAX } from '@jalwa/shared/limits'
import { Plus, X } from 'lucide-react'
import { type SyntheticEvent, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { FieldError } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Label } from '../components/ui/label.tsx'
import { Switch } from '../components/ui/switch.tsx'
import WhenField from '../components/WhenField.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = { onClose: () => void }

/** A new poll in the room, as on the phone: the question, two to ten answers, more than one pick, and when it closes. */
const PollDialog = ({ onClose }: Props) => {
  const db = useClientDatabase()
  const { room, userId } = useRoom()
  const [now] = useState(() => new Date())
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [allowsMultiple, setAllowsMultiple] = useState(false)
  const [hasClosing, setHasClosing] = useState(false)
  const [closesAt, setClosesAt] = useState<Date | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const handleSend = (event: SyntheticEvent) => {
    event.preventDefault()
    const closing = hasClosing ? closesAt : null
    const found =
      pollProblemOf(question, options) ??
      (hasClosing && (!closing || closing <= new Date()) ? 'Pick a closing time still to come.' : null)
    if (found) {
      setProblem(found)
      return
    }
    postMessage(db, {
      roomId: room.room_id,
      workspaceId: room.workspace_id,
      userId,
      content: '',
      poll: {
        question: question.trim(),
        options: options.map((option) => option.trim()).filter(Boolean),
        allowsMultiple,
        closesAt: closing?.toISOString() ?? null,
      },
    }).catch((error: unknown) => {
      console.error('[POLL] Could not write it', error)
    })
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
          <DialogTitle>New poll</DialogTitle>
        </DialogHeader>
        <form className='flex flex-col gap-4' onSubmit={handleSend}>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='poll-question'>Question</Label>
            <Input
              id='poll-question'
              autoFocus
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value)
              }}
            />
          </div>
          <fieldset className='flex flex-col gap-1.5'>
            <legend className='mb-1.5 text-sm font-medium'>Answers</legend>
            {options.map((option, index) => (
              <div key={index} className='flex items-center gap-1'>
                <Input
                  aria-label={`Answer ${index + 1}`}
                  placeholder={`Answer ${index + 1}`}
                  value={option}
                  onChange={(event) => {
                    const { value } = event.target
                    setOptions((current) => current.map((old, at) => (at === index ? value : old)))
                  }}
                />
                {options.length > 2 && (
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    aria-label={`Remove answer ${index + 1}`}
                    onClick={() => {
                      setOptions((current) => current.filter((_, at) => at !== index))
                    }}
                  >
                    <X />
                  </Button>
                )}
              </div>
            ))}
            {options.length < POLL_OPTIONS_MAX && (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='self-start'
                onClick={() => {
                  setOptions((current) => [...current, ''])
                }}
              >
                <Plus />
                Add an answer
              </Button>
            )}
          </fieldset>
          <label className='flex items-center gap-2'>
            <Checkbox
              checked={allowsMultiple}
              onCheckedChange={(checked) => {
                setAllowsMultiple(checked === true)
              }}
            />
            People can pick more than one
          </label>
          <div className='flex flex-col gap-2'>
            <label className='flex items-center justify-between gap-2'>
              <span className='font-medium'>Closes</span>
              <Switch checked={hasClosing} onCheckedChange={setHasClosing} />
            </label>
            {hasClosing && (
              <WhenField id='poll-closes' value={closesAt} suggestions={suggestedTimes(now)} onChange={setClosesAt} />
            )}
          </div>
          {problem && <FieldError>{problem}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit'>Send poll</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default PollDialog
