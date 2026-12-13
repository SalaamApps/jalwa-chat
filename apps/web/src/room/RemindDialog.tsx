import { reminderTimes } from '@jalwa/client/dateTime'
import saveMessage from '@jalwa/client/writes/saveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePreferences from '@jalwa/hooks/usePreferences'
import { useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import WhenField from '../components/WhenField.tsx'

type Props = {
  messageId: string
  roomId: string
  userId: string
  // The reminder it has now, if any
  remindAt: string | null
  onClose: () => void
}

/** Saves a message with a reminder, or moves the reminder, with the phone's quick times. */
const RemindDialog = ({ messageId, roomId, userId, remindAt, onClose }: Props) => {
  const db = useClientDatabase()
  const { preferences } = usePreferences()
  const [now] = useState(() => new Date())
  const [time, setTime] = useState<Date | null>(remindAt ? new Date(remindAt) : null)
  const suggestions = reminderTimes(now, {
    start: preferences?.quiet_hours_start ?? null,
    end: preferences?.quiet_hours_end ?? null,
  })

  const handleSave = () => {
    if (!time) return
    // A reminder saves the message too, and setting it again moves it, as on the phone
    saveMessage(db, { messageId, roomId, userId, remindAt: time.toISOString() }).catch((error: unknown) => {
      console.error('[ROOM] Could not set the reminder', error)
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
          <DialogTitle>{remindAt ? 'Change reminder' : 'Remind me'}</DialogTitle>
          <DialogDescription>It waits under Saved until then, and reminds you on your phone.</DialogDescription>
        </DialogHeader>
        <WhenField id='remind-at' value={time} suggestions={suggestions} onChange={setTime} />
        <DialogFooter>
          <Button variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!time || time <= new Date()} onClick={handleSave}>
            Set reminder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default RemindDialog
