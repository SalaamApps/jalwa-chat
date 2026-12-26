import emailListOf from '@jalwa/client/emailListOf'
import { GUEST_DAY_CHOICES, guestDaysWordsOf, guestEndOf } from '@jalwa/client/guestDays'
import { emailListProblemOf, inviteEach, refusalWordsOf } from '@jalwa/client/inviteEach'
import { givableRolesOf } from '@jalwa/client/rolesToGive'
import { RoomHistory } from '@jalwa/shared/rooms'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'

import ApiError from '../api/ApiError.ts'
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
import { useWorkspaceRoles } from './useWorkspaceMembers.ts'

type InviteForm = {
  emailText: string
  // Empty for the default one
  roleId: string
  guestUntil: string
  roomIds: string[]
  labelIds: string[]
}

type Props = {
  onClose: () => void
  onInvited: () => void
}

/**
 * Invites people by email, who join when they sign in with that address. Several addresses can be typed or pasted at
 * once, and each gets the same invite. A guest leaves on the day chosen.
 */
const InviteDialog = ({ onClose, onInvited }: Props) => {
  const { actor, workspace } = useWorkspace()
  const { roles } = useWorkspaceRoles(workspace.id)
  const givable = roles ? givableRolesOf(actor, workspace.id, roles) : []
  // A standard user's when the admin may give it, as the backend gives one without a role
  const defaultRoleId = (givable.find((role) => role.built_in === 'member') ?? givable[0])?.id ?? ''
  const { register, control, handleSubmit, formState, setError, setValue, watch } = useForm<InviteForm>({
    defaultValues: { emailText: '', roleId: '', guestUntil: '', roomIds: [], labelIds: [] },
  })
  const { emails } = emailListOf(watch('emailText'))

  const handleInvite = handleSubmit(async ({ emailText, guestUntil, roleId, ...values }) => {
    const list = emailListOf(emailText)
    const problem = emailListProblemOf(list)
    if (problem) {
      setError('root', { message: problem })
      return
    }

    const send = async (email: string) => {
      await request(`/workspaces/${workspace.id}/invites`, {
        method: 'POST',
        body: {
          ...values,
          email,
          ...((roleId || defaultRoleId) && { roleId: roleId || defaultRoleId }),
          roomHistory: RoomHistory.full,
          // The end of the day chosen, in the admin's time
          memberExpiresAt: guestUntil ? new Date(`${guestUntil}T23:59:59`).toISOString() : null,
        },
      })
    }
    const result = await inviteEach(list.emails, send, {
      // Too many invites today: every address would be refused
      isStopping: (error) => error instanceof ApiError && error.status === 429,
    })

    const { invited, refused } = result
    if (invited.length > 0) {
      toast.success(invited.length === 1 ? `Invited ${invited[0]}` : `Invited ${invited.length} people`)
    }
    if (refused.length === 0) {
      onInvited()
      return
    }
    setValue('emailText', refused.join('\n'))
    setError('root', { message: refusalWordsOf(result, messageOf(result.stopError ?? result.firstError)) })
  })

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        // Not while sending, so every invite sent shows in the list once it closes
        if (!isOpen && !formState.isSubmitting) onClose()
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
                name='roleId'
                render={({ field }) => (
                  <Select value={field.value || defaultRoleId} onValueChange={field.onChange}>
                    <SelectTrigger id='invite-role' className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {givable.map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='invite-guest-until'>Guest until</FieldLabel>
              <Input id='invite-guest-until' type='date' {...register('guestUntil')} />
              <div className='flex gap-1'>
                {GUEST_DAY_CHOICES.map((days) => (
                  <Button
                    key={days}
                    type='button'
                    variant='outline'
                    size='xs'
                    onClick={() => {
                      // The local day, as the date field holds it
                      setValue('guestUntil', guestEndOf(days, new Date()).toLocaleDateString('en-CA'))
                    }}
                  >
                    {guestDaysWordsOf(days)}
                  </Button>
                ))}
              </div>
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
            <Button type='button' variant='outline' disabled={formState.isSubmitting} onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={formState.isSubmitting}>
              {emails.length > 1 ? `Send ${emails.length} invites` : 'Send invite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default InviteDialog
