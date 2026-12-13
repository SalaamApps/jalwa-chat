import { RoomKind } from '@jalwa/shared/rooms'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import can from '@jalwa/shared/permissions/can'
import { RoomHistory } from '@jalwa/shared/rooms'
import { slipLinkOf } from '@jalwa/shared/signInSlips'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import QrCode from '../../components/QrCode.tsx'
import CheckboxGroup from '../../components/CheckboxGroup.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import useRequest from '../../components/useRequest.ts'
import formatTime from '../../data/formatTime.ts'
import { LINK_URL } from '../../settings.ts'
import { useNavigation } from '../NavigationContext.tsx'

export type WorkspaceMember = {
  id: string
  name: string | null
  preferred_name: string | null
  title: string | null
  email: string | null
  role: string
  via_ownership: boolean
  linked_to_user_id: string | null
  expires_at: string | null
  organisation_role: string
  managed: boolean
  username: string | null
  status: string
  label_ids: string[]
  health: {
    status: string
    lastSeenAt: string | null
    appVersions: string[]
    firstSyncMs: number | null
    databaseBytes: number | null
  }
}

type Slip = { organisation: string; username: string; password: string }

type BulkForm = {
  addLabelIds: string[]
  removeLabelIds: string[]
  addRoomIds: string[]
  removeRoomIds: string[]
  roomHistory: RoomHistory
}

const HEALTH_LABELS: Record<string, string> = {
  ok: 'Gets messages',
  no_app: 'No app installed',
  notifications_off: 'Notifications off',
  inactive: 'Not seen lately',
}

// A managed account's sign-in, shown once, as the backend keeps only a hash of the password. The QR opens the app with
// it filled in, on the phone that scans it
const SlipCard = ({ slip, onDone }: { slip: Slip; onDone: () => void }) => (
  <div className='flex flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 p-3'>
    <p className='font-medium'>Sign-in slip. Copy or print it now, it is shown once.</p>
    <p>
      Organisation <code>{slip.organisation}</code>, username <code>{slip.username}</code>, password{' '}
      <code>{slip.password}</code>
    </p>
    <QrCode
      className='size-40'
      value={slipLinkOf(slip, LINK_URL)}
      label={`QR code to sign in as ${slip.username}, to scan with the phone they will use`}
    />
    <div>
      <Button variant='ghost' onClick={onDone}>
        Done
      </Button>
    </div>
  </div>
)

const MemberRow = ({
  member,
  selected,
  onSelect,
  onChanged,
}: {
  member: WorkspaceMember
  selected: boolean
  onSelect: (selected: boolean) => void
  onChanged: () => void
}) => {
  const { me, actor, workspace } = useNavigation()
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const [editingLabels, setEditingLabels] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [slip, setSlip] = useState<Slip | null>(null)
  const { register, handleSubmit } = useForm<{ labelIds: string[] }>({ values: { labelIds: member.label_ids } })
  const renameForm = useForm<{ name: string; preferredName: string; title: string }>({
    values: { name: member.name ?? '', preferredName: member.preferred_name ?? '', title: member.title ?? '' },
  })
  const { run, busy, error } = useAction()
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisation_id } as const
  const isMe = member.id === me.user.id
  const isSuspended = member.status === 'suspended'

  const act = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      onChanged()
    })

  const handleSaveLabels = handleSubmit(({ labelIds }) =>
    act(async () => {
      await request(`/workspaces/${workspace.id}/members/${member.id}/labels`, { method: 'PUT', body: { labelIds } })
      setEditingLabels(false)
    }),
  )

  const handleRename = renameForm.handleSubmit(({ name, preferredName, title }) =>
    act(async () => {
      await request(`/organisations/${workspace.organisation_id}/members/${member.id}/profile`, {
        method: 'PUT',
        body: { name, preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      setRenaming(false)
    }),
  )

  const handleResetPassword = () =>
    run(async () => {
      const result = await request<{ slip: Slip }>(
        `/organisations/${workspace.organisation_id}/members/${member.id}/password-reset`,
        { method: 'POST' },
      )
      setSlip(result.slip)
    })

  return (
    <li className='flex flex-col gap-2 border-b border-zinc-200 py-3'>
      <div className='flex items-start gap-3'>
        <input
          type='checkbox'
          className='mt-1 size-4 accent-accent-600'
          aria-label={`Select ${member.name}`}
          checked={selected}
          onChange={(event) => {
            onSelect(event.target.checked)
          }}
        />
        <div className='min-w-0 flex-1'>
          <p className='font-medium'>
            {member.name ?? 'Deleted user'}
            <span className='font-normal text-zinc-600'>
              {' '}
              {member.email ?? (member.username && `@${member.username}`)}
            </span>
          </p>
          <p className='text-xs text-zinc-600'>
            {member.organisation_role === 'owner' ? 'Owner' : `Workspace ${member.role}`}
            {member.managed && ', managed account'}
            {member.linked_to_user_id && ', linked account'}
            {isSuspended && ', suspended'}
            {member.expires_at && `, guest until ${formatTime(member.expires_at)}`}
            {`. ${HEALTH_LABELS[member.health.status] ?? member.health.status}`}
            {member.health.lastSeenAt && `, seen ${formatTime(member.health.lastSeenAt)}`}
            {member.health.appVersions.length > 0 && `, app ${member.health.appVersions.join(', ')}`}
            {member.health.firstSyncMs !== null && `, first sync ${Math.round(member.health.firstSyncMs / 1000)} s`}
            {member.health.databaseBytes !== null && `, ${Math.round(member.health.databaseBytes / 1024)} KB on device`}
          </p>
          <p className='text-xs text-zinc-600'>
            Labels:{' '}
            {peopleLabels
              .filter((label) => member.label_ids.includes(label.id))
              .map((label) => label.name)
              .join(', ') || 'none'}
          </p>
        </div>
        <div className='flex flex-wrap justify-end gap-1'>
          <Button
            variant='ghost'
            onClick={() => {
              setEditingLabels(!editingLabels)
            }}
          >
            Labels
          </Button>
          {member.managed && (
            <>
              <Button
                variant='ghost'
                onClick={() => {
                  setRenaming(!renaming)
                }}
              >
                Rename
              </Button>
              <Button variant='ghost' busy={busy} onClick={() => void handleResetPassword()}>
                Reset password
              </Button>
            </>
          )}
          {!isMe && member.organisation_role !== 'owner' && (
            <Button
              variant='ghost'
              busy={busy}
              onClick={() =>
                void act(() =>
                  request(`/workspaces/${workspace.id}/members/${member.id}/role`, {
                    method: 'PUT',
                    body: { role: member.role === 'admin' ? 'member' : 'admin' },
                  }),
                )
              }
            >
              {member.role === 'admin' ? 'Remove as admin' : 'Make admin'}
            </Button>
          )}
          {!isMe &&
            member.organisation_role === 'owner' &&
            can(actor, 'organisation.manage_owners', organisationTarget) && (
              <Button
                variant='ghost'
                busy={busy}
                onClick={() =>
                  void act(() =>
                    request(`/organisations/${workspace.organisation_id}/owners/${member.id}`, { method: 'DELETE' }),
                  )
                }
              >
                Remove as owner
              </Button>
            )}
          {!isMe &&
            member.organisation_role !== 'owner' &&
            can(actor, 'organisation.manage_owners', organisationTarget) && (
              <Button
                variant='ghost'
                busy={busy}
                onClick={() =>
                  void act(() =>
                    request(`/organisations/${workspace.organisation_id}/owners`, {
                      method: 'POST',
                      body: { userId: member.id },
                    }),
                  )
                }
              >
                Make owner
              </Button>
            )}
          {member.linked_to_user_id && (
            <Button
              variant='ghost'
              busy={busy}
              onClick={() =>
                void act(() => request(`/workspaces/${workspace.id}/links/${member.id}`, { method: 'DELETE' }))
              }
            >
              Unlink
            </Button>
          )}
          {!isMe && can(actor, 'member.suspend', organisationTarget) && (
            <Button
              variant='ghost'
              busy={busy}
              onClick={() =>
                void act(() =>
                  request(`/organisations/${workspace.organisation_id}/members/${member.id}/suspension`, {
                    method: isSuspended ? 'DELETE' : 'PUT',
                  }),
                )
              }
            >
              {isSuspended ? 'Let back in' : 'Suspend'}
            </Button>
          )}
          {!isMe && (
            <Button
              variant='danger'
              busy={busy}
              onClick={() =>
                void act(() => request(`/workspaces/${workspace.id}/members/${member.id}`, { method: 'DELETE' }))
              }
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      {editingLabels && (
        <form className='ml-7 flex flex-col gap-2' onSubmit={handleSaveLabels}>
          <CheckboxGroup
            label='Their labels'
            options={peopleLabels}
            registration={register('labelIds')}
            empty='Make people labels in the Labels tab.'
          />
          <div>
            <Button type='submit' variant='primary' busy={busy}>
              Save labels
            </Button>
          </div>
        </form>
      )}
      {renaming && (
        <form className='ml-7 flex max-w-md flex-col gap-3' onSubmit={handleRename}>
          <Field label='Full name'>
            <Input required {...renameForm.register('name')} />
          </Field>
          <div className='grid grid-cols-2 gap-3'>
            <Field label='Preferred name' hint='Shown instead of their full name.'>
              <Input {...renameForm.register('preferredName')} />
            </Field>
            <Field label='Title'>
              <Input {...renameForm.register('title')} />
            </Field>
          </div>
          <div>
            <Button type='submit' variant='primary' busy={busy}>
              Save name
            </Button>
          </div>
        </form>
      )}
      {slip && (
        <SlipCard
          slip={slip}
          onDone={() => {
            setSlip(null)
          }}
        />
      )}
      <ErrorText error={error} />
    </li>
  )
}

const ManagedAccountForm = ({ onCreated }: { onCreated: () => void }) => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const [slip, setSlip] = useState<Slip | null>(null)
  const { register, handleSubmit, reset } = useForm<{
    name: string
    username: string
    roomIds: string[]
    labelIds: string[]
  }>({
    defaultValues: { roomIds: [], labelIds: [] },
  })
  const { run, busy, error } = useAction()

  const handleCreate = handleSubmit((values) =>
    run(async () => {
      const result = await request<{ slip: Slip }>(`/workspaces/${workspace.id}/managed-accounts`, {
        method: 'POST',
        body: values,
      })
      setSlip(result.slip)
      reset()
      onCreated()
    }),
  )

  return (
    <Section
      title='Make a managed account'
      description='For someone without email. They sign in with a username and password you hand them.'
    >
      {slip && (
        <SlipCard
          slip={slip}
          onDone={() => {
            setSlip(null)
          }}
        />
      )}
      <form className='flex max-w-2xl flex-col gap-3' onSubmit={handleCreate}>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Name'>
            <Input required {...register('name')} />
          </Field>
          <Field label='Username'>
            <Input required {...register('username')} />
          </Field>
        </div>
        <CheckboxGroup
          label='Rooms'
          options={rooms.map((room) => ({ id: room.room_id, name: room.name }))}
          registration={register('roomIds')}
        />
        <CheckboxGroup label='Labels' options={peopleLabels} registration={register('labelIds')} />
        <ErrorText error={error} />
        <div>
          <Button type='submit' variant='primary' busy={busy}>
            Make account
          </Button>
        </div>
      </form>
    </Section>
  )
}

const LinkForm = ({ members, onLinked }: { members: WorkspaceMember[]; onLinked: () => void }) => {
  const { workspace } = useNavigation()
  const { register, handleSubmit } = useForm<{ linkedUserId: string; mainUserId: string }>()
  const { run, busy, error } = useAction()

  const handleLink = handleSubmit((values) =>
    run(async () => {
      await request(`/workspaces/${workspace.id}/links`, { method: 'POST', body: values })
      onLinked()
    }),
  )

  return (
    <Section
      title='Link accounts'
      description='A managed account can be linked to the person who looks after it, who then reads its rooms and threads.'
    >
      <form className='grid max-w-2xl grid-cols-[1fr_1fr_auto] items-end gap-3' onSubmit={handleLink}>
        <Field label='Managed account'>
          <Select required {...register('linkedUserId')}>
            {members
              .filter((member) => member.managed)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label='Looked after by'>
          <Select required {...register('mainUserId')}>
            {members
              .filter((member) => !member.managed)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
          </Select>
        </Field>
        <Button type='submit' busy={busy}>
          Link accounts
        </Button>
      </form>
      <ErrorText error={error} />
    </Section>
  )
}

const BulkChangeForm = ({ userIds, onApplied }: { userIds: string[]; onApplied: () => void }) => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const roomOptions = rooms.map((room) => ({ id: room.room_id, name: room.name }))
  const [preview, setPreview] = useState<{ userId: string; joins: number; leaves: number }[] | null>(null)
  const { register, handleSubmit } = useForm<BulkForm>({
    defaultValues: {
      addLabelIds: [],
      removeLabelIds: [],
      addRoomIds: [],
      removeRoomIds: [],
      roomHistory: RoomHistory.full,
    },
  })
  const { run, busy, error } = useAction()

  const send = (values: BulkForm, isPreview: boolean) =>
    run(async () => {
      const { people } = await request<{ people: { userId: string; joins: number; leaves: number }[] }>(
        `/workspaces/${workspace.id}/members/bulk`,
        {
          method: 'POST',
          body: { userIds, ...values, preview: isPreview },
        },
      )
      setPreview(isPreview ? people : null)
      if (!isPreview) onApplied()
    })

  return (
    <Section
      title={`Change ${userIds.length} people at once`}
      description='Runs in the background. Preview first to see how many rooms each person joins and leaves.'
    >
      <form className='grid max-w-3xl grid-cols-2 gap-3' onSubmit={handleSubmit((values) => send(values, false))}>
        <CheckboxGroup label='Add labels' options={peopleLabels} registration={register('addLabelIds')} />
        <CheckboxGroup label='Take labels off' options={peopleLabels} registration={register('removeLabelIds')} />
        <CheckboxGroup label='Add to rooms' options={roomOptions} registration={register('addRoomIds')} />
        <CheckboxGroup label='Take out of rooms' options={roomOptions} registration={register('removeRoomIds')} />
        <Field label='Rooms they join show'>
          <Select {...register('roomHistory')}>
            <option value={RoomHistory.full}>The whole history</option>
            <option value={RoomHistory.fromJoining}>Messages from when they join</option>
          </Select>
        </Field>
        {preview && (
          <p className='col-span-2 text-zinc-600'>
            {preview.reduce((total, person) => total + person.joins, 0)} joins and{' '}
            {preview.reduce((total, person) => total + person.leaves, 0)} leaves across {preview.length} people.
          </p>
        )}
        <ErrorText error={error} />
        <div className='col-span-2 flex gap-2'>
          <Button busy={busy} onClick={() => void handleSubmit((values) => send(values, true))()}>
            Preview
          </Button>
          <Button type='submit' variant='primary' busy={busy}>
            Apply changes
          </Button>
        </div>
      </form>
    </Section>
  )
}

const MembersTab = () => {
  const { workspace } = useNavigation()
  const { data, error, reload } = useRequest<{ members: WorkspaceMember[] }>(`/workspaces/${workspace.id}/members`)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [showSuspended, setShowSuspended] = useState(true)
  const members = (data?.members ?? []).filter((member) => showSuspended || member.status !== 'suspended')

  const handleSelect = (userId: string, selected: boolean) => {
    setSelectedIds(selected ? [...selectedIds, userId] : selectedIds.filter((id) => id !== userId))
  }

  return (
    <>
      <Section
        title={`People (${members.length})`}
        description='Whether each person will get messages comes from the devices they signed in on.'
        actions={
          <Checkbox
            label='Show suspended'
            checked={showSuspended}
            onChange={(event) => {
              setShowSuspended(event.target.checked)
            }}
          />
        }
      >
        <ErrorText error={error} />
        <ul className='flex flex-col'>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              selected={selectedIds.includes(member.id)}
              onSelect={(selected) => {
                handleSelect(member.id, selected)
              }}
              onChanged={reload}
            />
          ))}
        </ul>
      </Section>
      {selectedIds.length > 0 && (
        <BulkChangeForm
          userIds={selectedIds}
          onApplied={() => {
            setSelectedIds([])
            reload()
          }}
        />
      )}
      <ManagedAccountForm onCreated={reload} />
      <LinkForm members={data?.members ?? []} onLinked={reload} />
    </>
  )
}

export default MembersTab
