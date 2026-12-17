import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { FORWARD_ROOMS_MAX } from '@jalwa/shared/limits'
import { RoomKind } from '@jalwa/shared/rooms'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { FieldError } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import messageOf from '../components/messageOf.ts'

type Props = {
  // Oldest first, as each room gets them in this order
  messageIds: string[]
  workspaceId: string
  onClose: () => void
  onForwarded?: () => void
}

/**
 * Forwards a message, or several selected together, to up to five of the person's rooms in the workspace, all at once or none, as on the phone. The
 * server checks they may post in each, and that the message's room allows forwarding.
 */
const ForwardDialog = ({ messageIds, workspaceId, onClose, onForwarded }: Props) => {
  const { rooms } = useWorkspaceRooms({ workspaceId, kind: RoomKind.room, isJoined: true })
  const [chosen, setChosen] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [isSending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shown = rooms.filter((room) => room.name.toLowerCase().includes(search.trim().toLowerCase()))

  const handleForward = async () => {
    setSending(true)
    try {
      await request('/messages/forward', { method: 'POST', body: { messageIds, roomIds: chosen } })
      toast.success(chosen.length === 1 ? 'Forwarded.' : `Forwarded to ${chosen.length} rooms.`)
      onClose()
      onForwarded?.()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSending(false)
    }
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
          <DialogTitle>{messageIds.length > 1 ? `Forward ${messageIds.length} messages to` : 'Forward to'}</DialogTitle>
          <DialogDescription>Pick up to {FORWARD_ROOMS_MAX} rooms.</DialogDescription>
        </DialogHeader>
        <Input
          aria-label='Search rooms'
          placeholder='Search rooms'
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <ul className='-mx-1 flex max-h-80 flex-col overflow-y-auto'>
          {shown.map((room) => {
            const isChosen = chosen.includes(room.room_id)
            const isFull = !isChosen && chosen.length >= FORWARD_ROOMS_MAX
            return (
              <li key={room.room_id}>
                <label className='flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted has-disabled:opacity-50'>
                  <Checkbox
                    checked={isChosen}
                    disabled={isFull}
                    onCheckedChange={() => {
                      setChosen((current) =>
                        isChosen ? current.filter((roomId) => roomId !== room.room_id) : [...current, room.room_id],
                      )
                    }}
                  />
                  <span className='truncate'>{room.name}</span>
                </label>
              </li>
            )
          })}
          {shown.length === 0 && <li className='px-2 py-2 text-muted-foreground'>No rooms match.</li>}
        </ul>
        {error && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={chosen.length === 0 || isSending} onClick={() => void handleForward()}>
            {chosen.length > 1 ? `Forward to ${chosen.length} rooms` : 'Forward'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ForwardDialog
