import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import messageOf from '../components/messageOf.ts'

type RenameForm = { name: string; preferredName: string; title: string }

type Props = {
  member: WorkspaceMember
  onClose: () => void
  onRenamed: () => void
}

// Someone's name and title, which admins set to the organisation's naming conventions
const RenameDialog = ({ member, onClose, onRenamed }: Props) => {
  const { workspace } = useWorkspace()
  const { register, handleSubmit, formState, setError } = useForm<RenameForm>({
    defaultValues: { name: member.name ?? '', preferredName: member.preferred_name ?? '', title: member.title ?? '' },
  })

  const handleRename = handleSubmit(async ({ name, preferredName, title }) => {
    try {
      await request(`/organisations/${workspace.organisation_id}/members/${member.id}/profile`, {
        method: 'PUT',
        body: { name, preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      onRenamed()
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent>
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleRename(event)}>
          <DialogHeader>
            <DialogTitle>Name and title</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='rename-name'>Name</FieldLabel>
            <Input id='rename-name' required autoFocus {...register('name')} />
          </Field>
          <Field>
            <FieldLabel htmlFor='rename-preferred'>Goes by</FieldLabel>
            <Input id='rename-preferred' {...register('preferredName')} />
            <FieldDescription>What others see, if not their name, such as Auntie Umm Yusuf.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor='rename-title'>Title</FieldLabel>
            <Input id='rename-title' placeholder='Such as Year 7 pupil' {...register('title')} />
          </Field>
          {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={formState.isSubmitting}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default RenameDialog
