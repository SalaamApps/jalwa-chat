import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import messageOf from '../components/messageOf.ts'

type AddEmailForm = { email: string }

type Props = {
  member: WorkspaceMember
  onClose: () => void
  onAdded: () => void
}

// Turns a managed account into one that signs in with its own email address, for good
const AddEmailDialog = ({ member, onClose, onAdded }: Props) => {
  const { workspace } = useWorkspace()
  const { register, handleSubmit, formState, setError } = useForm<AddEmailForm>({ defaultValues: { email: '' } })

  const handleAdd = handleSubmit(async ({ email }) => {
    try {
      await request(`/organisations/${workspace.organisation_id}/members/${member.id}/email`, {
        method: 'PUT',
        body: { email: email.trim() },
      })
      onAdded()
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
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleAdd(event)}>
          <DialogHeader>
            <DialogTitle>Add an email address</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='add-email'>Email address</FieldLabel>
            <Input id='add-email' type='email' required autoFocus {...register('email')} />
            <FieldDescription>
              They sign in with this address from now on, and their username and password stop working. They’re signed
              out, and it can’t be undone, as the account becomes theirs.
            </FieldDescription>
          </Field>
          {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={formState.isSubmitting}>
              Add email address
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default AddEmailDialog
