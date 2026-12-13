import { type SyntheticEvent, useState } from 'react'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'

// The name, preferred name and title others see beside the person's messages
const ProfileDialog = ({ onClose }: { onClose: () => void }) => {
  const { me, reloadMe } = useSession()
  const [name, setName] = useState(me?.user.name ?? '')
  const [preferredName, setPreferredName] = useState(me?.user.preferred_name ?? '')
  const [title, setTitle] = useState(me?.user.title ?? '')
  const [isSaving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (event: SyntheticEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await request('/me/profile', {
        method: 'PUT',
        body: { name: name.trim(), preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      await reloadMe()
      onClose()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSaving(false)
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
        <form className='flex flex-col gap-4' onSubmit={(event) => void handleSave(event)}>
          <DialogHeader>
            <DialogTitle>Profile</DialogTitle>
            <DialogDescription>Everyone in your rooms sees these beside your messages.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor='profile-name'>Full name</FieldLabel>
              <Input
                id='profile-name'
                required
                autoComplete='name'
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='profile-preferred-name'>Preferred name</FieldLabel>
              <Input
                id='profile-preferred-name'
                value={preferredName}
                onChange={(event) => {
                  setPreferredName(event.target.value)
                }}
              />
              <FieldDescription>Shown instead of your full name.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor='profile-title'>Title</FieldLabel>
              <Input
                id='profile-title'
                placeholder='Such as Year 4 teacher'
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value)
                }}
              />
            </Field>
          </FieldGroup>
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={!name.trim() || isSaving}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default ProfileDialog
