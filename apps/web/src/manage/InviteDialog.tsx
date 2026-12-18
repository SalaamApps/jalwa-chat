import emailListOf from '@jalwa/client/emailListOf'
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
import { Textarea } from '../components/ui/textarea.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import messageOf from '../components/messageOf.ts'
import PeoplePickers from './PeoplePickers.tsx'

type InviteForm = {
  emailText: string
  role: WorkspaceRole
  guestUntil: string
  roomIds: string[]
  labelIds: string[]
}

type Props = {
  onClose: () => void
  onInvited: () => void
}

// Keep in step with the phone's InviteScreen: enough for a class's parents, well inside one admin's daily invites
const INVITES_AT_ONCE_MAX = 50

/**
 * Invites people by email, who join when they sign in with that address. Several addresses can be typed or pasted at
 * once, and each gets the same invite. A guest leaves on the day chosen.
 */
const InviteDialog = ({ onClose, onInvited }: Props) => {
  const { workspace } = useWorkspace()
  const { register, control, handleSubmit, formState, setError, setValue, watch } = useForm<InviteForm>({
    defaultValues: { emailText: '', role: WorkspaceRole.member, guestUntil: '', roomIds: [], labelIds: [] },
  })
  const { emails, invalid } = emailListOf(watch('emailText'))

  // One at a time, so those that went are known when one is refused, and only the rest stay in the field
  const handleInvite = handleSubmit(async ({ emailText, guestUntil, ...values }) => {
    const list = emailListOf(emailText)
    if (list.invalid.length > 0) {
      setError('root', { message: `Check ${list.invalid.join(', ')}: it isn’t an email address.` })
      return
    }
    if (list.emails.length > INVITES_AT_ONCE_MAX) {
      setError('root', { message: `Invite up to ${INVITES_AT_ONCE_MAX} people at once.` })
      return
    }

    const refused: string[] = []
    let firstProblem = ''
    for (const email of list.emails) {
      try {
        await request(`/workspaces/${workspace.id}/invites`, {
          method: 'POST',
          body: {
            ...values,
            email,
            roomHistory: RoomHistory.full,
            // The end of the day chosen, in the admin's time
            memberExpiresAt: guestUntil ? new Date(`${guestUntil}T23:59:59`).toISOString() : null,
          },
        })
      } catch (error) {
        refused.push(email)
        firstProblem ||= messageOf(error)
      }
    }

    const invited = list.emails.filter((email) => !refused.includes(email))
    if (invited.length > 0) {
      toast.success(invited.length === 1 ? `Invited ${invited[0]}` : `Invited ${invited.length} people`)
    }
    if (refused.length === 0) {
      onInvited()
      return
    }
    setValue('emailText', refused.join('\n'))
    const refusedWords = refused.length === 1 ? refused[0] : `${refused.length} of them`
    setError('root', { message: `Couldn’t invite ${refusedWords}: ${firstProblem}` })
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
            <DialogTitle>Invite people</DialogTitle>
            <DialogDescription>They get an email, and join when they sign in with that address.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='invite-email'>Emails</FieldLabel>
            <Textarea id='invite-email' rows={2} required autoFocus {...register('emailText')} />
            <FieldDescription>
              Type or paste one or more, such as a list copied from an email or a spreadsheet.
            </FieldDescription>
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
            <Button type='submit' disabled={formState.isSubmitting || (emails.length === 0 && invalid.length === 0)}>
              {emails.length > 1 ? `Send ${emails.length} invites` : 'Send invite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default InviteDialog
