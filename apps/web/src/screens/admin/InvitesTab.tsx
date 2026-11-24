import { RoomKind } from '@jalwa/shared/rooms'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomHistory } from '@jalwa/shared/rooms'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import CheckboxGroup from '../../components/CheckboxGroup.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Input, Select } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import useRequest from '../../components/useRequest.ts'
import formatTime from '../../data/formatTime.ts'
import { useNavigation } from '../NavigationContext.tsx'

type Invite = {
  id: string
  email: string
  role: string
  member_expires_at: string | null
  expires_at: string
  created_at: string
}

type InviteForm = {
  email: string
  role: WorkspaceRole
  memberExpiresAt: string
  roomIds: string[]
  roomHistory: RoomHistory
  labelIds: string[]
}

const InvitesTab = () => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { data, error: loadError, reload } = useRequest<{ invites: Invite[] }>(`/workspaces/${workspace.id}/invites`)
  const { register, handleSubmit, reset } = useForm<InviteForm>({
    defaultValues: { role: WorkspaceRole.member, roomIds: [], labelIds: [], roomHistory: RoomHistory.full },
  })
  const { run, busy, error } = useAction()

  const handleInvite = handleSubmit((values) =>
    run(async () => {
      await request(`/workspaces/${workspace.id}/invites`, {
        method: 'POST',
        body: {
          ...values,
          memberExpiresAt: values.memberExpiresAt ? new Date(values.memberExpiresAt).toISOString() : null,
        },
      })
      reset()
      reload()
    }),
  )

  const handleRevoke = (inviteId: string) =>
    run(async () => {
      await request(`/invites/${inviteId}`, { method: 'DELETE' })
      reload()
    })

  return (
    <>
      <Section title='Invite someone' description='They get an email, and join when they sign in with that address.'>
        <form className='flex max-w-2xl flex-col gap-3' onSubmit={handleInvite}>
          <div className='grid grid-cols-3 gap-3'>
            <Field label='Email'>
              <Input type='email' required {...register('email')} />
            </Field>
            <Field label='Role'>
              <Select {...register('role')}>
                <option value={WorkspaceRole.member}>Member</option>
                <option value={WorkspaceRole.admin}>Admin</option>
              </Select>
            </Field>
            <Field label='Guest until' hint='Leave empty for a member who stays.'>
              <Input type='datetime-local' {...register('memberExpiresAt')} />
            </Field>
          </div>
          <CheckboxGroup
            label='Rooms'
            options={rooms.map((room) => ({ id: room.room_id, name: room.name }))}
            registration={register('roomIds')}
          />
          <Field label='The rooms show'>
            <Select {...register('roomHistory')}>
              <option value={RoomHistory.full}>The whole history</option>
              <option value={RoomHistory.fromJoining}>Messages from when they join</option>
            </Select>
          </Field>
          <CheckboxGroup label='Labels' options={peopleLabels} registration={register('labelIds')} />
          <ErrorText error={error} />
          <div>
            <Button type='submit' variant='primary' busy={busy}>
              Send invite
            </Button>
          </div>
        </form>
      </Section>
      <Section title='Waiting invites'>
        <ErrorText error={loadError} />
        {data?.invites.length === 0 && <p className='text-zinc-600'>No invites waiting.</p>}
        {data?.invites.map((invite) => (
          <div key={invite.id} className='flex items-center gap-3'>
            <div className='flex-1'>
              <p>{invite.email}</p>
              <p className='text-xs text-zinc-600'>
                {invite.role}, sent {formatTime(invite.created_at)}, ends {formatTime(invite.expires_at)}
                {invite.member_expires_at && `, guest until ${formatTime(invite.member_expires_at)}`}
              </p>
            </div>
            <Button variant='danger' onClick={() => void handleRevoke(invite.id)}>
              Withdraw invite
            </Button>
          </div>
        ))}
      </Section>
    </>
  )
}

export default InvitesTab
