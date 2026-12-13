import { type SyntheticEvent, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Field, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Textarea } from '../components/ui/textarea.tsx'

type Props = {
  name: string
  description: string | null
  onSave: (name: string, description: string | null) => void
  onClose: () => void
}

// A room's name and what it is for, which everyone in it sees
const RoomEditDialog = ({ name: initialName, description: initialDescription, onSave, onClose }: Props) => {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription ?? '')

  const handleSubmit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    onSave(name.trim(), description.trim() || null)
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <form className='flex flex-col gap-4' onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Name and description</DialogTitle>
            <DialogDescription>Everyone in the room sees these.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor='room-name'>Name</FieldLabel>
              <Input
                id='room-name'
                required
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='room-description'>Description</FieldLabel>
              <Textarea
                id='room-description'
                rows={3}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value)
                }}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={!name.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default RoomEditDialog
