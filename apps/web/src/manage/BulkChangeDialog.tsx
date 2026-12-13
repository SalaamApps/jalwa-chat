import { bulkChangeWordsOf } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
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
import { useNavigation } from '../screens/NavigationContext.tsx'
import messageOf from '../components/messageOf.ts'
import namesOf from './namesOf.ts'

// The most people one bulk request takes, as the backend's BulkChangeSchema allows
const PEOPLE_PER_REQUEST = 500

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

const partsOf = (userIds: string[]) =>
  Array.from({ length: Math.ceil(userIds.length / PEOPLE_PER_REQUEST) }, (_, index) =>
    userIds.slice(index * PEOPLE_PER_REQUEST, (index + 1) * PEOPLE_PER_REQUEST),
  )

type Props = {
  people: { id: string; name: string }[]
  onClose: () => void
  onDone: () => void
}

/**
 * Gives or takes labels and rooms for the people chosen in the table, saying first what it does to their rooms. A
 * choice of more than 500 goes in parts, one after another, with progress.
 */
const BulkChangeDialog = ({ people, onClose, onDone }: Props) => {
  const { workspace } = useNavigation()
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const [change, setChange] = useState<Change>(EMPTY)
  const [preview, setPreview] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const latestPreview = useRef(0)
  const userIds = people.map((person) => person.id)
  const isEmpty = Object.values(change).every((value) => !Array.isArray(value) || value.length === 0)
  const labelOptions = peopleLabels.map((label) => ({ id: label.id, name: label.name }))
  const roomOptions = rooms.map((room) => ({ id: room.room_id, name: room.name }))

  // What the change would do, read again as it changes. Only the latest answer counts
  const previewKey = JSON.stringify(change)
  useEffect(() => {
    const asked = ++latestPreview.current
    setPreview(null)
    if (isEmpty) return

    const readPreview = async () => {
      const answers: PreviewPerson[] = []
      for (const part of partsOf(userIds)) {
        // A newer choice asks again, so the rest of this one would only be thrown away
        if (asked !== latestPreview.current) break
        const { people: previewed } = await request<{ people: PreviewPerson[] }>(
          `/workspaces/${workspace.id}/members/bulk`,
          { method: 'POST', body: { userIds: part, ...change, preview: true } },
        )
        answers.push(...previewed)
      }
      return answers
    }
    readPreview().then(
      (answers) => {
        if (asked === latestPreview.current) setPreview(`${bulkChangeWordsOf(answers)}.`)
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
    setDone(0)
    try {
      for (const part of partsOf(userIds)) {
        await request(`/workspaces/${workspace.id}/members/bulk`, {
          method: 'POST',
          body: { userIds: part, ...change },
        })
        setDone((current) => (current ?? 0) + part.length)
      }
      toast.success(`Changed ${people.length.toLocaleString()} people`, {
        description: 'Their labels and rooms change in a moment.',
      })
      onDone()
    } catch (error) {
      toast.error('Couldn’t change everyone', { description: messageOf(error) })
    } finally {
      setDone(null)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen && done === null) onClose()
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
          {!isEmpty && (
            <p role='status' className='rounded-lg border bg-muted/50 p-3 text-sm'>
              {preview ?? 'Checking what it does…'}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant='outline' disabled={done !== null} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={isEmpty || done !== null} onClick={() => void handleApply()}>
            {done === null
              ? `Change ${people.length.toLocaleString()} people`
              : `Changing… ${done.toLocaleString()} of ${people.length.toLocaleString()}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default BulkChangeDialog
