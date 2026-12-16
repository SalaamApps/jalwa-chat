import { bulkChangeWordsOf } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { BULK_CHANGE_PEOPLE_MAX } from '@jalwa/shared/limits'
import { RoomHistory, RoomKind } from '@jalwa/shared/rooms'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import MultiPicker from '../components/MultiPicker.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Label } from '../components/ui/label.tsx'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.tsx'
import { Spinner } from '../components/ui/spinner.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import messageOf from '../components/messageOf.ts'
import namesOf from './namesOf.ts'

// The radio group gives a string; this turns it back into the enum
const ROOM_HISTORIES = new Map<string, RoomHistory>(Object.values(RoomHistory).map((history) => [history, history]))

type Change = {
  addLabelIds: string[]
  removeLabelIds: string[]
  addRoomIds: string[]
  removeRoomIds: string[]
  roomHistory: RoomHistory
}

type PreviewPerson = { joins: number; leaves: number }

const EMPTY: Change = {
  addLabelIds: [],
  removeLabelIds: [],
  addRoomIds: [],
  removeRoomIds: [],
  roomHistory: RoomHistory.full,
}

type Props = {
  people: { id: string; name: string }[]
  onClose: () => void
  onDone: () => void
}

/**
 * Gives or takes labels and rooms for the people chosen in the table, saying first what it does to their rooms. It
 * goes in one request, so the backend takes the whole change or none of it.
 */
const BulkChangeDialog = ({ people, onClose, onDone }: Props) => {
  const { workspace } = useWorkspace()
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const [change, setChange] = useState<Change>(EMPTY)
  const [preview, setPreview] = useState<string | null>(null)
  const [isApplying, setIsApplying] = useState(false)
  const latestPreview = useRef(0)
  const userIds = people.map((person) => person.id)
  const isEmpty = Object.values(change).every((value) => !Array.isArray(value) || value.length === 0)
  const isTooMany = people.length > BULK_CHANGE_PEOPLE_MAX
  const labelOptions = peopleLabels.map((label) => ({ id: label.id, name: label.name }))
  const roomOptions = rooms.map((room) => ({ id: room.room_id, name: room.name }))

  // What the change would do, read again as it changes. Only the latest answer counts
  const previewKey = JSON.stringify(change)
  useEffect(() => {
    const asked = ++latestPreview.current
    setPreview(null)
    if (isEmpty || isTooMany) return

    request<{ people: PreviewPerson[] }>(`/workspaces/${workspace.id}/members/bulk`, {
      method: 'POST',
      body: { userIds, ...change, preview: true },
    }).then(
      ({ people: previewed }) => {
        if (asked === latestPreview.current) setPreview(`${bulkChangeWordsOf(previewed)}.`)
      },
      (error: unknown) => {
        if (asked === latestPreview.current) setPreview(messageOf(error))
      },
    )
    // The change is in previewKey, and the people don't change while the dialog is open
  }, [previewKey, workspace.id])

  const update = (part: Partial<Change>) => {
    setChange((current) => ({ ...current, ...part }))
  }

  const handleApply = async () => {
    setIsApplying(true)
    try {
      await request(`/workspaces/${workspace.id}/members/bulk`, { method: 'POST', body: { userIds, ...change } })
      toast.success(`Changed ${people.length.toLocaleString()} people`, {
        description: 'Their labels and rooms change in a moment.',
      })
      onDone()
    } catch (error) {
      toast.error('Nobody was changed', { description: messageOf(error) })
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen && !isApplying) onClose()
      }}
    >
      <DialogContent className='sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>Change {people.length.toLocaleString()} people</DialogTitle>
          <DialogDescription>{namesOf(people.map((person) => person.name))}</DialogDescription>
        </DialogHeader>

        <div className='flex flex-col gap-5'>
          <MultiPicker
            label='Give labels'
            addLabel='Add a label'
            options={labelOptions.filter((option) => !change.removeLabelIds.includes(option.id))}
            value={change.addLabelIds}
            onChange={(addLabelIds) => {
              update({ addLabelIds })
            }}
          />
          <MultiPicker
            label='Take labels away'
            addLabel='Add a label'
            options={labelOptions.filter((option) => !change.addLabelIds.includes(option.id))}
            value={change.removeLabelIds}
            onChange={(removeLabelIds) => {
              update({ removeLabelIds })
            }}
          />
          <div className='flex flex-col gap-2'>
            <MultiPicker
              label='Add to rooms'
              addLabel='Add a room'
              options={roomOptions.filter((option) => !change.removeRoomIds.includes(option.id))}
              value={change.addRoomIds}
              onChange={(addRoomIds) => {
                update({ addRoomIds })
              }}
            />
            <RadioGroup
              className='flex flex-wrap gap-4'
              value={change.roomHistory}
              onValueChange={(value) => {
                update({ roomHistory: ROOM_HISTORIES.get(value) ?? RoomHistory.full })
              }}
            >
              <Label className='font-normal'>
                <RadioGroupItem value={RoomHistory.full} />
                They see earlier messages
              </Label>
              <Label className='font-normal'>
                <RadioGroupItem value={RoomHistory.fromJoining} />
                They see messages from now on
              </Label>
            </RadioGroup>
          </div>
          <MultiPicker
            label='Take out of rooms'
            addLabel='Add a room'
            options={roomOptions.filter((option) => !change.addRoomIds.includes(option.id))}
            value={change.removeRoomIds}
            onChange={(removeRoomIds) => {
              update({ removeRoomIds })
            }}
          />
          {isTooMany && (
            <p role='status' className='rounded-lg border bg-muted/50 p-3 text-sm'>
              Choose at most {BULK_CHANGE_PEOPLE_MAX.toLocaleString()} people at once.
            </p>
          )}
          {!isEmpty && !isTooMany && (
            <p role='status' className='rounded-lg border bg-muted/50 p-3 text-sm'>
              {preview ?? 'Checking what it does…'}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant='outline' disabled={isApplying} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={isEmpty || isTooMany || isApplying} onClick={() => void handleApply()}>
            {isApplying ? (
              <>
                <Spinner aria-hidden />
                Changing {people.length.toLocaleString()} people…
              </>
            ) : (
              `Change ${people.length.toLocaleString()} people`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default BulkChangeDialog
