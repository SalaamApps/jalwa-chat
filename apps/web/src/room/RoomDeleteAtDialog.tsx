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
  // The day already set, if any
  deleteAt: string | null
  // Null keeps the room
  onSave: (deleteAt: Date | null) => void
  onClose: () => void
}

/** The day a room and everything in it goes, as for a class that ends with the term. */
const RoomDeleteAtDialog = ({ deleteAt, onSave, onClose }: Props) => {
  const [now] = useState(() => new Date())
  const [when, setWhen] = useState<Date | null>(() => {
    const set = deleteAt ? new Date(deleteAt) : null
    return set && set > now ? set : null
  })

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Delete the room</DialogTitle>
          <DialogDescription>On this day the room and all its messages go, for everyone.</DialogDescription>
        </DialogHeader>
        <WhenField id='room-delete-at' value={when} suggestions={suggestedTimes(now)} onChange={setWhen} />
        <DialogFooter>
          {deleteAt && (
            <Button
              variant='outline'
              className='sm:mr-auto'
              onClick={() => {
                onSave(null)
              }}
            >
              Don’t delete it
            </Button>
          )}
          <Button variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant='destructive'
            disabled={!when || when <= new Date()}
            onClick={() => {
              if (when) onSave(when)
            }}
          >
            Delete it then
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default RoomDeleteAtDialog
