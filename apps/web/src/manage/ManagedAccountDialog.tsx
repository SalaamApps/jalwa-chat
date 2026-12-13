import { Controller, useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import messageOf from '../components/messageOf.ts'
import PeoplePickers from './PeoplePickers.tsx'
import type { NamedSlip, Slip } from './SlipsDialog.tsx'

type ManagedAccountForm = { name: string; username: string; roomIds: string[]; labelIds: string[] }

type Props = {
  onClose: () => void
  onCreated: (slip: NamedSlip) => void
}

// An account for someone without email, such as a pupil, who signs in with a username and a password on a slip
const ManagedAccountDialog = ({ onClose, onCreated }: Props) => {
  const { workspace } = useNavigation()
  const { register, control, handleSubmit, formState, setError } = useForm<ManagedAccountForm>({
    defaultValues: { name: '', username: '', roomIds: [], labelIds: [] },
  })

  const handleCreate = handleSubmit(async (values) => {
    try {
      const { slip } = await request<{ slip: Slip }>(`/workspaces/${workspace.id}/managed-accounts`, {
        method: 'POST',
        body: values,
      })
      onCreated({ ...slip, name: values.name })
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
      <DialogContent className='sm:max-w-lg'>
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleCreate(event)}>
          <DialogHeader>
            <DialogTitle>New managed account</DialogTitle>
            <DialogDescription>
              For someone without email. They sign in with a username and the password on the slip you hand them.
            </DialogDescription>
          </DialogHeader>
          <div className='grid grid-cols-2 gap-4'>
            <Field>
              <FieldLabel htmlFor='managed-name'>Name</FieldLabel>
              <Input id='managed-name' required autoFocus {...register('name')} />
            </Field>
            <Field>
              <FieldLabel htmlFor='managed-username'>Username</FieldLabel>
              <Input id='managed-username' required autoComplete='off' {...register('username')} />
              <FieldDescription>Unique in the organisation.</FieldDescription>
            </Field>
          </div>
          <Controller
            control={control}
            name='roomIds'
            render={({ field: rooms }) => (
              <Controller
                control={control}
                name='labelIds'
                render={({ field: labels }) => (
                  <PeoplePickers
                    roomIds={rooms.value}
                    labelIds={labels.value}
                    onRoomIdsChange={rooms.onChange}
                    onLabelIdsChange={labels.onChange}
                  />
                )}
              />
            )}
          />
          {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={formState.isSubmitting}>
              Make the account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default ManagedAccountDialog
