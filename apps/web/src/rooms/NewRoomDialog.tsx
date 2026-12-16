import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { type SyntheticEvent, useState } from 'react'

import request from '../api/request.ts'
import messageOf from '../components/messageOf.ts'
import { Button } from '../components/ui/button.tsx'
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

type Props = {
  workspaceId: string
  workspaceName: string
  onCreated: (roomId: string) => void
  onClose: () => void
}

/**
 * A new room in the workspace, as the phone makes one: its name and description, who is in it and who can post. Its
 * details add people and labels once it's made.
 */
const NewRoomDialog = ({ workspaceId, workspaceName, onCreated, onClose }: Props) => {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [audience, setAudience] = useState(RoomAudience.selected)
  const [postPermission, setPostPermission] = useState(RoomPostPermission.everyone)
  const [isCreating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreate = async (event: SyntheticEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    try {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspaceId}/rooms`, {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() || null, audience, postPermission },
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
              A room in {workspaceName}. You can add people and labels from its details once it’s made.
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
                {[...AUDIENCES].map(([value, label]) => (
                  <Label key={value} className='font-normal'>
                    <RadioGroupItem value={value} />
                    {label}
                  </Label>
                ))}
              </RadioGroup>
            </FieldSet>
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
