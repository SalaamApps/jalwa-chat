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
  onSchedule: (sendAt: Date) => void
  onClose: () => void
}

/** When to send what is in the composer. The server posts it then; until then it waits under Scheduled. */
const ScheduleDialog = ({ onSchedule, onClose }: Props) => {
  const [now] = useState(() => new Date())
  const [sendAt, setSendAt] = useState<Date | null>(null)

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Schedule message</DialogTitle>
          <DialogDescription>
            It waits under Scheduled, where you can change or cancel it, until then.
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
            Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ScheduleDialog
