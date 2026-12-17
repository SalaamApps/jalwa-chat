import { type CalendarEvent, endTimesAfter, eventProblemOf } from '@jalwa/client/calendarEvents'
import { suggestedTimes } from '@jalwa/client/dateTime'
import postMessage from '@jalwa/client/writes/postMessage'
import updateCalendarEvent from '@jalwa/client/writes/updateCalendarEvent'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { DEFAULT_EVENT_REMINDERS, EVENT_REMINDER_MINUTES, EVENT_REMINDER_WORDS } from '@jalwa/shared/calendarEvents'
import { EVENT_LOCATION_MAX_LENGTH, EVENT_REMINDERS_MAX, EVENT_TITLE_MAX_LENGTH } from '@jalwa/shared/limits'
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

type Props = {
  // The event to change; none for a new one
  event?: CalendarEvent
  onClose: () => void
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[EVENT] Could not ${what}`, error)
}

/**
 * A new event in the room, such as a meeting, as on the phone, or changes to one the person posted: its title, when it
 * starts and maybe ends, where, and the reminders it sends, to everyone in the room or to those its messages notify.
 */
const EventDialog = ({ event, onClose }: Props) => {
  const db = useClientDatabase()
  const { room, userId } = useRoom()
  const [now] = useState(() => new Date())
  const [title, setTitle] = useState(event?.title ?? '')
  const [startsAt, setStartsAt] = useState<Date | null>(event?.startsAt ?? null)
  const [hasEnd, setHasEnd] = useState(Boolean(event?.endsAt))
  const [endsAt, setEndsAt] = useState<Date | null>(event?.endsAt ?? null)
  const [location, setLocation] = useState(event?.location ?? '')
  const [reminderMinutes, setReminderMinutes] = useState<number[]>(event?.reminderMinutes ?? DEFAULT_EVENT_REMINDERS)
  const [remindsEveryone, setRemindsEveryone] = useState(event?.remindsEveryone ?? true)
  const [problem, setProblem] = useState<string | null>(null)

  const toggleReminder = (minutes: number, isOn: boolean) => {
    setReminderMinutes((current) =>
      isOn ? [...current, minutes].sort((a, b) => b - a) : current.filter((each) => each !== minutes),
    )
  }

  const handleSend = (submitEvent: SyntheticEvent) => {
    submitEvent.preventDefault()
    const ending = hasEnd ? endsAt : null
    const found = startsAt ? eventProblemOf({ title, startsAt, endsAt: ending }, new Date()) : 'Choose when it starts.'
    if (found || !startsAt) {
      setProblem(found)
      return
    }
    const fields = {
      title: title.trim(),
      location: location.trim() || null,
      startsAt: startsAt.toISOString(),
      endsAt: ending?.toISOString() ?? null,
      reminderMinutes,
      remindsEveryone,
    }
    if (event) {
      updateCalendarEvent(db, event.id, fields).catch(logFailure('change it'))
    } else {
      postMessage(db, {
        roomId: room.room_id,
        workspaceId: room.workspace_id,
        userId,
        content: '',
        event: fields,
      }).catch(logFailure('write it'))
    }
    onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{event ? 'Change the event' : 'New event'}</DialogTitle>
        </DialogHeader>
        <form className='flex flex-col gap-4' onSubmit={handleSend}>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='event-title'>What</Label>
            <Input
              id='event-title'
              autoFocus
              placeholder='Such as Parents’ evening'
              maxLength={EVENT_TITLE_MAX_LENGTH}
              value={title}
              onChange={(changeEvent) => {
                setTitle(changeEvent.target.value)
              }}
            />
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='event-starts'>Starts</Label>
            <WhenField id='event-starts' value={startsAt} suggestions={suggestedTimes(now)} onChange={setStartsAt} />
          </div>
          <div className='flex flex-col gap-2'>
            <label className='flex items-center justify-between gap-2'>
              <span className='font-medium'>Ends</span>
              <Switch checked={hasEnd} onCheckedChange={setHasEnd} aria-label='Add an end time' />
            </label>
            {hasEnd && (
              <WhenField
                id='event-ends'
                value={endsAt}
                suggestions={startsAt ? endTimesAfter(startsAt) : []}
                onChange={setEndsAt}
              />
            )}
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='event-location'>Where (optional)</Label>
            <Input
              id='event-location'
              maxLength={EVENT_LOCATION_MAX_LENGTH}
              value={location}
              onChange={(changeEvent) => {
                setLocation(changeEvent.target.value)
              }}
            />
          </div>
          <fieldset className='flex flex-col gap-1.5'>
            <legend className='mb-1.5 text-sm font-medium'>Reminders, up to {EVENT_REMINDERS_MAX}</legend>
            {EVENT_REMINDER_MINUTES.map((minutes) => {
              const isOn = reminderMinutes.includes(minutes)
              return (
                <label key={minutes} className='flex items-center gap-2 text-sm'>
                  <Checkbox
                    checked={isOn}
                    disabled={!isOn && reminderMinutes.length >= EVENT_REMINDERS_MAX}
                    onCheckedChange={(checked) => {
                      toggleReminder(minutes, checked === true)
                    }}
                  />
                  {EVENT_REMINDER_WORDS[minutes]}
                </label>
              )
            })}
          </fieldset>
          <label className='flex items-start justify-between gap-3'>
            <span className='flex flex-col'>
              <span className='font-medium'>Remind everyone</span>
              <span className='text-xs text-muted-foreground'>
                Reminders reach everyone in the room, even those who muted it. Off, they follow each person’s
                notifications.
              </span>
            </span>
            <Switch checked={remindsEveryone} onCheckedChange={setRemindsEveryone} />
          </label>
          {problem && <FieldError>{problem}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit'>{event ? 'Save changes' : 'Send event'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default EventDialog
