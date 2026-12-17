import { type CalendarEvent, eventWhenOf, icsOf, remindersWordsOf } from '@jalwa/client/calendarEvents'
import updateCalendarEvent from '@jalwa/client/writes/updateCalendarEvent'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { cn } from 'cn'
import { Bell, CalendarDays, MapPin } from 'lucide-react'
import { useState } from 'react'

import { useConfirm } from '../components/ConfirmContext.tsx'
import EventDialog from './EventDialog.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  event: CalendarEvent
  isMine: boolean
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[EVENT] Could not ${what}`, error)
}

// Saves the event as a calendar file, which a calendar app opens to add it
const downloadIcs = (event: CalendarEvent, roomName: string) => {
  const blob = new Blob([icsOf(event, { roomName, now: new Date() })], { type: 'text/calendar' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${event.title.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'event'}.ics`
  link.click()
  URL.revokeObjectURL(link.href)
}

/**
 * An event in its message: what, when, where and its reminders, with Add to calendar for everyone. Its author can
 * change it, cancel it, or put it back on.
 */
const EventCard = ({ event, isMine }: Props) => {
  const db = useClientDatabase()
  const confirm = useConfirm()
  const { room, userId } = useRoom()
  const [isChanging, setChanging] = useState(false)
  const isAuthor = event.authorUserId === userId
  const reminders = remindersWordsOf(event.reminderMinutes)

  const handleCancel = async () => {
    const isConfirmed = await confirm({
      title: 'Cancel the event?',
      description: 'It stays in the room marked cancelled, and sends no more reminders.',
      confirmLabel: 'Cancel it',
      isDestructive: true,
    })
    if (isConfirmed) updateCalendarEvent(db, event.id, { isCancelled: true }).catch(logFailure('cancel it'))
  }

  const linkClass = 'font-medium underline-offset-2 hover:underline'

  return (
    <div className='flex w-80 max-w-full flex-col gap-1.5' aria-label={`Event: ${event.title}`} role='group'>
      <p className='flex items-center gap-1.5 text-xs font-medium opacity-75'>
        <CalendarDays className='size-3.5' />
        {event.isCancelled ? 'Event, cancelled' : 'Event'}
      </p>
      <p className={cn('font-semibold', event.isCancelled && 'line-through opacity-75')}>{event.title}</p>
      <p className='text-sm'>{eventWhenOf(event, new Date())}</p>
      {event.location && (
        <p className='flex items-center gap-1.5 text-sm'>
          <MapPin className='size-3.5 shrink-0' />
          {event.location}
        </p>
      )}
      {reminders && !event.isCancelled && (
        <p className={cn('flex items-center gap-1.5 text-xs', isMine ? 'opacity-80' : 'text-muted-foreground')}>
          <Bell className='size-3.5 shrink-0' />
          {event.remindsEveryone ? `Reminds everyone ${reminders.toLowerCase()}` : `Reminds ${reminders.toLowerCase()}`}
        </p>
      )}
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
        {!event.isCancelled && (
          <button
            type='button'
            className={linkClass}
            onClick={() => {
              downloadIcs(event, room.name)
            }}
          >
            Add to calendar
          </button>
        )}
        {isAuthor && !event.isCancelled && (
          <>
            <button
              type='button'
              className={linkClass}
              onClick={() => {
                setChanging(true)
              }}
            >
              Change
            </button>
            <button type='button' className={linkClass} onClick={() => void handleCancel()}>
              Cancel event
            </button>
          </>
        )}
        {isAuthor && event.isCancelled && (
          <button
            type='button'
            className={linkClass}
            onClick={() => {
              updateCalendarEvent(db, event.id, { isCancelled: false }).catch(logFailure('put it back on'))
            }}
          >
            Put it back on
          </button>
        )}
      </div>
      {isChanging && (
        <EventDialog
          event={event}
          onClose={() => {
            setChanging(false)
          }}
        />
      )}
    </div>
  )
}

export default EventCard
