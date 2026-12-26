import can from '@jalwa/shared/permissions/can'
import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'
import { nextLabelIdsOf } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { X } from 'lucide-react'
import { type SyntheticEvent, useState } from 'react'

import request from '../api/request.ts'
import messageOf from '../components/messageOf.ts'
import useWorkspaceNames from '../room/useWorkspaceNames.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { Badge } from '../components/ui/badge.tsx'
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
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Label } from '../components/ui/label.tsx'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.tsx'
import { Textarea } from '../components/ui/textarea.tsx'

const AUDIENCES = new Map([
  [RoomAudience.selected, 'People you add'],
  [RoomAudience.workspace, 'Everyone in the workspace'],
])
const POSTERS = new Map([
  [RoomPostPermission.everyone, 'Everyone in it'],
  [RoomPostPermission.admins, 'Room admins only'],
])
// People found by name show this many at a time, so a big workspace stays a short list
const PEOPLE_SHOWN = 6

type Props = {
  organisationId: string
  workspaceId: string
  workspaceName: string
  onCreated: (roomId: string) => void
  onClose: () => void
}

/**
 * A new room in the workspace, as the phone makes one: its name and description, who is in it, who can post and its
 * labels. People join one by one or by a label for people. It lists everyone the person's role lets them see, all of
 * the workspace for an admin.
 */
const NewRoomDialog = ({ organisationId, workspaceId, workspaceName, onCreated, onClose }: Props) => {
  const { actor } = useWorkspace()
  const { roomLabels, peopleLabels, groups } = useLabels({ organisationId, workspaceId })
  const { namesById: knownNamesById } = usePeopleNames(workspaceId)
  const namesById = useWorkspaceNames(workspaceId, { canList: true }) ?? knownNamesById
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [audience, setAudience] = useState(RoomAudience.selected)
  const [postPermission, setPostPermission] = useState(RoomPostPermission.everyone)
  const [labelIds, setLabelIds] = useState<string[]>([])
  const [personLabelIds, setPersonLabelIds] = useState<string[]>([])
  const [memberUserIds, setMemberUserIds] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [isCreating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isSelected = audience === RoomAudience.selected
  // A manager adds only people they can see, so not everyone, nor everyone with a label
  const audiences = reachesWholeWorkspace(actor, workspaceId)
    ? [...AUDIENCES]
    : [...AUDIENCES].filter(([value]) => value === RoomAudience.selected)
  const canBringInByLabel =
    reachesWholeWorkspace(actor, workspaceId) &&
    can(actor, 'label.manage', { type: 'workspace', organisationId, workspaceId })
  const query = search.trim().toLowerCase()
  const found = query
    ? [...namesById]
        .filter(([id, personName]) => !memberUserIds.includes(id) && personName.toLowerCase().includes(query))
        .toSorted(([, a], [, b]) => a.localeCompare(b))
        .slice(0, PEOPLE_SHOWN)
    : []

  const handleCreate = async (event: SyntheticEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    try {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspaceId}/rooms`, {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim() || null,
          audience,
          postPermission,
          labelIds,
          memberUserIds: isSelected ? memberUserIds : [],
          personLabelIds: isSelected ? personLabelIds : [],
        },
      })
      onCreated(room.id)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setCreating(false)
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
        <form className='flex flex-col gap-4' onSubmit={(event) => void handleCreate(event)}>
          <DialogHeader>
            <DialogTitle>New room</DialogTitle>
            <DialogDescription>
              A room in {workspaceName}. You are its admin, and can change all of this later in its details.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor='new-room-name'>Room name</FieldLabel>
              <Input
                id='new-room-name'
                required
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='new-room-description'>Description</FieldLabel>
              <Textarea
                id='new-room-description'
                rows={2}
                placeholder='What the room is for'
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value)
                }}
              />
            </Field>
            <FieldSet>
              <FieldLegend variant='label'>Who is in it</FieldLegend>
              <RadioGroup
                value={audience}
                onValueChange={(value) => {
                  setAudience([...AUDIENCES.keys()].find((each: string) => each === value) ?? RoomAudience.selected)
                }}
              >
                {audiences.map(([value, label]) => (
                  <Label key={value} className='font-normal'>
                    <RadioGroupItem value={value} />
                    {label}
                  </Label>
                ))}
              </RadioGroup>
            </FieldSet>
            {isSelected && canBringInByLabel && peopleLabels.length > 0 && (
              <LabelChecks
                legend='Bring in everyone with'
                labels={peopleLabels}
                checkedIds={personLabelIds}
                onToggle={(labelId, isOn) => {
                  setPersonLabelIds((before) => (isOn ? [...before, labelId] : before.filter((id) => id !== labelId)))
                }}
              />
            )}
            {isSelected && (
              <Field>
                <FieldLabel htmlFor='new-room-people'>Add people</FieldLabel>
                {memberUserIds.length > 0 && (
                  <ul className='flex flex-wrap gap-1.5' aria-label='People added'>
                    {memberUserIds.map((id) => (
                      <li key={id}>
                        <Badge variant='secondary' className='gap-1 pr-1'>
                          {namesById.get(id) ?? 'Someone'}
                          <button
                            type='button'
                            aria-label={`Remove ${namesById.get(id) ?? 'them'}`}
                            className='rounded-full hover:bg-muted-foreground/20'
                            onClick={() => {
                              setMemberUserIds((before) => before.filter((each) => each !== id))
                            }}
                          >
                            <X className='size-3' />
                          </button>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <Input
                  id='new-room-people'
                  placeholder='Type a name'
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                  }}
                />
                {found.length > 0 && (
                  <ul className='flex flex-col'>
                    {found.map(([id, personName]) => (
                      <li key={id}>
                        <button
                          type='button'
                          className='w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted'
                          onClick={() => {
                            setMemberUserIds((before) => [...before, id])
                            setSearch('')
                          }}
                        >
                          Add {personName}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Field>
            )}
            <FieldSet>
              <FieldLegend variant='label'>Who can post</FieldLegend>
              <RadioGroup
                value={postPermission}
                onValueChange={(value) => {
                  setPostPermission(
                    [...POSTERS.keys()].find((each: string) => each === value) ?? RoomPostPermission.everyone,
                  )
                }}
              >
                {[...POSTERS].map(([value, label]) => (
                  <Label key={value} className='font-normal'>
                    <RadioGroupItem value={value} />
                    {label}
                  </Label>
                ))}
              </RadioGroup>
            </FieldSet>
            {roomLabels.length > 0 && (
              <LabelChecks
                legend='Room labels'
                labels={roomLabels}
                checkedIds={labelIds}
                onToggle={(labelId, isOn) => {
                  // Another from a group that takes one replaces the one it had
                  setLabelIds(nextLabelIdsOf(labelIds, { labelId, isOn }, { labels: roomLabels, groups }))
                }}
              />
            )}
          </FieldGroup>
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={!name.trim() || isCreating}>
              Create room
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default NewRoomDialog

type LabelChecksProps = {
  legend: string
  labels: { id: string; name: string }[]
  checkedIds: string[]
  onToggle: (labelId: string, isOn: boolean) => void
}

const LabelChecks = ({ legend, labels, checkedIds, onToggle }: LabelChecksProps) => (
  <FieldSet>
    <FieldLegend variant='label'>{legend}</FieldLegend>
    <div className='flex flex-wrap gap-x-4 gap-y-2'>
      {labels.map((label) => (
        <Label key={label.id} className='font-normal'>
          <Checkbox
            checked={checkedIds.includes(label.id)}
            onCheckedChange={(isChecked) => {
              onToggle(label.id, isChecked === true)
            }}
          />
          {label.name}
        </Label>
      ))}
    </div>
  </FieldSet>
)
