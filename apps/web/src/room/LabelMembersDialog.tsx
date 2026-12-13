import { RoomHistory } from '@jalwa/shared/rooms'
import { Tag } from 'lucide-react'
import { useState } from 'react'

import HistorySwitch from './HistorySwitch.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'

type Label = { id: string; name: string; color: string | null }

type Props = {
  labels: Label[]
  // Whether the room already brings in everyone with the label
  isBroughtIn: (labelId: string) => boolean
  onBringIn: (labelId: string, history: RoomHistory) => void
  onStop: (labelId: string) => void
  onClose: () => void
}

/**
 * Brings everyone with a people label into a room, and whoever gets the label later. Taking the label off takes out
 * those who came only with it.
 */
const LabelMembersDialog = ({ labels, isBroughtIn, onBringIn, onStop, onClose }: Props) => {
  const [history, setHistory] = useState(RoomHistory.full)

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Bring in everyone with a label</DialogTitle>
          <DialogDescription>Whoever gets the label later comes in too.</DialogDescription>
        </DialogHeader>
        <HistorySwitch value={history} onChange={setHistory} />
        <ul className='-mx-1 flex max-h-80 flex-col overflow-y-auto'>
          {labels.map((label) => {
            const isIn = isBroughtIn(label.id)
            return (
              <li key={label.id} className='flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted'>
                <Tag className='size-4 shrink-0' style={{ color: label.color ?? undefined }} />
                <span className='min-w-0 flex-1 truncate text-sm'>{label.name}</span>
                {isIn ? (
                  <Button
                    size='sm'
                    variant='outline'
                    className='text-destructive'
                    onClick={() => {
                      onStop(label.id)
                    }}
                  >
                    Stop bringing in
                  </Button>
                ) : (
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => {
                      onBringIn(label.id, history)
                    }}
                  >
                    Bring in
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default LabelMembersDialog
