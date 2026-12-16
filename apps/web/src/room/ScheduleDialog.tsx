import { suggestedTimes } from '@jalwa/client/dateTime'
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
  // The time it has now, for one already scheduled
  sendAt?: string
  onSchedule: (sendAt: Date) => void
  onClose: () => void
}

/** When to send what is in the composer, or to move one already waiting. The server posts it then; until then it waits under Scheduled. */
const ScheduleDialog = ({ sendAt: current, onSchedule, onClose }: Props) => {
  const [now] = useState(() => new Date())
  const [sendAt, setSendAt] = useState<Date | null>(() => (current ? new Date(current) : null))

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{current ? 'Change the time' : 'Schedule message'}</DialogTitle>
          <DialogDescription>
            {current
              ? 'It sends at the new time instead.'
              : 'It waits under Scheduled, where you can change or cancel it, until then.'}
          </DialogDescription>
        </DialogHeader>
        <WhenField id='schedule-at' value={sendAt} suggestions={suggestedTimes(now)} onChange={setSendAt} />
        <DialogFooter>
          <Button variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!sendAt || sendAt <= new Date()}
            onClick={() => {
              if (sendAt) onSchedule(sendAt)
            }}
          >
            {current ? 'Save' : 'Schedule'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ScheduleDialog
