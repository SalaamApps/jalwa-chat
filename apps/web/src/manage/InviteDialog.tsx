import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomHistory } from '@jalwa/shared/rooms'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import messageOf from '../components/messageOf.ts'
import PeoplePickers from './PeoplePickers.tsx'

type InviteForm = {
  email: string
  role: WorkspaceRole
  guestUntil: string
  roomIds: string[]
  labelIds: string[]
}

type Props = {
  onClose: () => void
  onInvited: () => void
}

// Invites someone by email, who joins when they sign in with that address. A guest leaves on the day chosen
const InviteDialog = ({ onClose, onInvited }: Props) => {
  const { workspace } = useNavigation()
  const { register, control, handleSubmit, formState, setError } = useForm<InviteForm>({
    defaultValues: { email: '', role: WorkspaceRole.member, guestUntil: '', roomIds: [], labelIds: [] },
  })

  const handleInvite = handleSubmit(async ({ guestUntil, ...values }) => {
    try {
      await request(`/workspaces/${workspace.id}/invites`, {
        method: 'POST',
        body: {
          ...values,
          roomHistory: RoomHistory.full,
          // The end of the day chosen, in the admin's time
          memberExpiresAt: guestUntil ? new Date(`${guestUntil}T23:59:59`).toISOString() : null,
        },
      })
      toast.success(`Invited ${values.email}`)
      onInvited()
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
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleInvite(event)}>
          <DialogHeader>
            <DialogTitle>Invite someone</DialogTitle>
            <DialogDescription>They get an email, and join when they sign in with that address.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='invite-email'>Email</FieldLabel>
            <Input id='invite-email' type='email' required autoFocus {...register('email')} />
          </Field>
          <div className='grid grid-cols-2 gap-4'>
            <Field>
              <FieldLabel htmlFor='invite-role'>Role</FieldLabel>
              <Controller
                control={control}
                name='role'
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id='invite-role' className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={WorkspaceRole.member}>Member</SelectItem>
                      <SelectItem value={WorkspaceRole.admin}>Admin</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='invite-guest-until'>Guest until</FieldLabel>
              <Input id='invite-guest-until' type='date' {...register('guestUntil')} />
              <FieldDescription>Empty for someone who stays.</FieldDescription>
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
              Send invite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default InviteDialog
